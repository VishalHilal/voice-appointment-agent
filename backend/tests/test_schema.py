from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.exc import IntegrityError, OperationalError

from app.db import create_db_engine, get_database_url
from app.models import Appointment, Caller, Slot
from app.seed import generate_sample_slots, seed_slots


def test_get_database_url_normalizes_driver() -> None:
    assert (
        get_database_url("postgres://u:p@host:5432/db")
        == "postgresql+psycopg://u:p@host:5432/db"
    )
    assert (
        get_database_url("postgresql://u:p@host:5432/db")
        == "postgresql+psycopg://u:p@host:5432/db"
    )
    assert (
        get_database_url("postgresql+psycopg://u:p@host:5432/db")
        == "postgresql+psycopg://u:p@host:5432/db"
    )


def test_generate_sample_slots_handles_year_boundary() -> None:
    tz = ZoneInfo("Asia/Kolkata")
    now = datetime(2026, 12, 23, 12, 0, tzinfo=tz)
    rows = generate_sample_slots(tz_name="Asia/Kolkata", window_days=14, now=now)

    assert len(rows) > 0
    for row in rows:
        starts_at = row["starts_at"]
        assert isinstance(starts_at, datetime)
        assert starts_at > now
        assert starts_at.weekday() != 6  # No Sundays
        assert (starts_at.date() - now.date()).days <= 14

    dates = {row["starts_at"].date() for row in rows if isinstance(row["starts_at"], datetime)}
    assert any(d.year == 2027 and d.month == 1 for d in dates)


def test_partial_unique_index_and_idempotent_seed() -> None:
    from sqlalchemy.orm import Session

    engine = create_db_engine()
    try:
        with engine.connect():
            pass
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable at DATABASE_URL")

    with Session(engine) as session:
        first_insert = seed_slots(session)
        session.commit()
        second_insert = seed_slots(session)
        session.commit()
        assert first_insert >= 0
        assert second_insert == 0

        slot = session.query(Slot).first()
        assert slot is not None

        caller_a = Caller(name="Alice Test", phone="9990001111")
        caller_b = Caller(name="Bob Test", phone="9990002222")
        session.add_all([caller_a, caller_b])
        session.flush()

        # First active booking succeeds.
        appt_a = Appointment(slot_id=slot.id, caller_id=caller_a.id, status="booked")
        session.add(appt_a)
        session.flush()

        # Second active booking on the same slot MUST fail at the DB layer.
        with session.begin_nested(), pytest.raises(IntegrityError):
            session.add(Appointment(slot_id=slot.id, caller_id=caller_b.id, status="booked"))
            session.flush()

        # Once cancelled, the slot can be booked again.
        appt_a.status = "cancelled"
        session.flush()
        appt_b = Appointment(slot_id=slot.id, caller_id=caller_b.id, status="booked")
        session.add(appt_b)
        session.flush()

        # Always roll back test records so the DB stays clean.
        session.rollback()
