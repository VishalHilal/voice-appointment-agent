from __future__ import annotations

import threading
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.booking_service import (
    book_appointment,
    cancel_appointment,
    get_free_slots,
    list_appointments,
    reschedule_appointment,
    upsert_caller,
)
from app.db import create_db_engine
from app.models import Appointment, Caller, Slot
from app.seed import seed_slots

TZ = ZoneInfo("Asia/Kolkata")


def _get_engine_or_skip():
    engine = create_db_engine()
    try:
        with engine.connect():
            pass
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable at DATABASE_URL")
    return engine


def test_concurrent_booking_allows_only_one_winner() -> None:
    """Two callers racing for the same slot: exactly 1 succeeds, 1 gets SLOT_TAKEN + alternatives."""
    engine = _get_engine_or_skip()

    with Session(engine) as setup:
        seed_slots(setup)
        setup.commit()

        # Create a dedicated future slot for this concurrency test so we don't touch seed slots.
        test_start = datetime.now(TZ).replace(microsecond=0) + timedelta(days=3, hours=1)
        slot = Slot(
            starts_at=test_start,
            ends_at=test_start + timedelta(minutes=30),
            provider_name="Dr. Concurrency",
            service_type="Test",
            is_active=True,
        )
        caller_a = upsert_caller(setup, name="Race A", phone=f"9000{uuid.uuid4().hex[:6]}")
        caller_b = upsert_caller(setup, name="Race B", phone=f"9001{uuid.uuid4().hex[:6]}")
        setup.add(slot)
        setup.commit()
        slot_id = slot.id
        caller_a_id = caller_a.id
        caller_b_id = caller_b.id

    barrier = threading.Barrier(2)
    results = []
    lock = threading.Lock()

    def _worker(cid: uuid.UUID) -> None:
        with Session(engine) as session:
            barrier.wait(timeout=5)
            res = book_appointment(session, caller_id=cid, slot_id=slot_id)
            session.commit()
            with lock:
                results.append(res)

    t1 = threading.Thread(target=_worker, args=(caller_a_id,))
    t2 = threading.Thread(target=_worker, args=(caller_b_id,))
    t1.start()
    t2.start()
    t1.join(timeout=10)
    t2.join(timeout=10)

    try:
        assert len(results) == 2
        winners = [r for r in results if r.ok]
        losers = [r for r in results if not r.ok]
        assert len(winners) == 1
        assert len(losers) == 1
        assert losers[0].error_code == "SLOT_TAKEN"
        assert len(losers[0].alternatives) >= 1
    finally:
        with Session(engine) as cleanup:
            cleanup.query(Appointment).filter(Appointment.slot_id == slot_id).delete()
            cleanup.query(Slot).filter(Slot.id == slot_id).delete()
            cleanup.query(Caller).filter(Caller.id.in_([caller_a_id, caller_b_id])).delete()
            cleanup.commit()


def test_ownership_enforcement_and_atomic_reschedule() -> None:
    """Callers cannot view, reschedule, or cancel another caller's appointment."""
    engine = _get_engine_or_skip()

    with Session(engine) as session:
        seed_slots(session)
        session.commit()

        now = datetime.now(TZ)
        free = get_free_slots(
            session,
            start_date=now.date(),
            end_date=now.date() + timedelta(days=14),
            now=now,
            limit=5,
        )
        assert len(free) >= 2
        slot_1_id = uuid.UUID(free[0]["slot_id"])
        slot_2_id = uuid.UUID(free[1]["slot_id"])

        alice = upsert_caller(session, name="Alice", phone=f"8111{uuid.uuid4().hex[:6]}")
        bob = upsert_caller(session, name="Bob", phone=f"8222{uuid.uuid4().hex[:6]}")

        # Alice books slot_1; Bob books slot_2.
        res_a = book_appointment(session, caller_id=alice.id, slot_id=slot_1_id, now=now)
        res_b = book_appointment(session, caller_id=bob.id, slot_id=slot_2_id, now=now)
        assert res_a.ok and res_a.appointment is not None
        assert res_b.ok and res_b.appointment is not None
        appt_a_id = uuid.UUID(res_a.appointment["appointment_id"])

        # Bob only sees his own appointment, never Alice's.
        bob_appts = list_appointments(session, caller_id=bob.id)
        assert all(a["appointment_id"] != str(appt_a_id) for a in bob_appts)

        # Bob cannot cancel or reschedule Alice's appointment.
        bad_cancel = cancel_appointment(session, caller_id=bob.id, appointment_id=appt_a_id)
        assert bad_cancel.ok is False
        assert bad_cancel.error_code == "UNAUTHORIZED"

        bad_resched = reschedule_appointment(
            session,
            caller_id=bob.id,
            appointment_id=appt_a_id,
            new_slot_id=slot_2_id,
            now=now,
        )
        assert bad_resched.ok is False
        assert bad_resched.error_code == "UNAUTHORIZED"

        # Atomic reschedule failure: Alice tries to reschedule onto Bob's taken slot_2.
        taken_resched = reschedule_appointment(
            session,
            caller_id=alice.id,
            appointment_id=appt_a_id,
            new_slot_id=slot_2_id,
            now=now,
        )
        assert taken_resched.ok is False
        assert taken_resched.error_code == "SLOT_TAKEN"

        # Alice's original appointment on slot_1 MUST still be booked!
        still_booked = session.scalar(select(Appointment).where(Appointment.id == appt_a_id))
        assert still_booked is not None
        assert still_booked.status == "booked"

        # Clean up via rollback so DB stays untouched.
        session.rollback()
