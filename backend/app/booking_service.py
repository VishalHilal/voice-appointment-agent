from __future__ import annotations

import os
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import and_, exists, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models import Appointment, Caller, Slot


@dataclass(frozen=True)
class BookingResult:
    ok: bool
    appointment: dict[str, Any] | None = None
    alternatives: list[dict[str, Any]] = field(default_factory=list)
    error_code: str | None = None
    message: str | None = None


def _get_tz(tz_name: str | None = None) -> ZoneInfo:
    return ZoneInfo(tz_name or os.getenv("BOOKING_TIMEZONE", "Asia/Kolkata"))


def _get_window_days(window_days: int | None = None) -> int:
    return window_days if window_days is not None else int(os.getenv("BOOKING_WINDOW_DAYS", "14"))


def serialize_slot(slot: Slot, *, tz: ZoneInfo) -> dict[str, Any]:
    local_start = slot.starts_at.astimezone(tz)
    local_end = slot.ends_at.astimezone(tz)
    return {
        "slot_id": str(slot.id),
        "starts_at": local_start.isoformat(),
        "ends_at": local_end.isoformat(),
        "display": local_start.strftime("%a %b %d, %I:%M %p"),
        "provider_name": slot.provider_name,
        "service_type": slot.service_type,
    }


def serialize_appointment(appt: Appointment, *, tz: ZoneInfo) -> dict[str, Any]:
    local_start = appt.slot.starts_at.astimezone(tz)
    local_end = appt.slot.ends_at.astimezone(tz)
    return {
        "appointment_id": str(appt.id),
        "slot_id": str(appt.slot_id),
        "status": appt.status,
        "starts_at": local_start.isoformat(),
        "ends_at": local_end.isoformat(),
        "display": local_start.strftime("%a %b %d, %I:%M %p"),
        "provider_name": appt.slot.provider_name,
        "service_type": appt.slot.service_type,
        "notes": appt.notes,
    }


def upsert_caller(session: Session, *, name: str, phone: str) -> Caller:
    """Create or update a caller record keyed by normalized phone digits."""
    clean_name = name.strip()
    clean_phone = phone.strip()
    existing = session.scalar(select(Caller).where(Caller.phone == clean_phone))
    if existing is not None:
        if clean_name and existing.name != clean_name:
            existing.name = clean_name
            session.flush()
        return existing

    caller = Caller(name=clean_name, phone=clean_phone)
    session.add(caller)
    session.flush()
    return caller


def get_free_slots(
    session: Session,
    *,
    start_date: date,
    end_date: date,
    preferred_time: time | None = None,
    now: datetime | None = None,
    tz_name: str | None = None,
    limit: int = 8,
) -> list[dict[str, Any]]:
    """Return unbooked active slots in [start_date, end_date]."""
    tz = _get_tz(tz_name)
    current = (now or datetime.now(tz)).astimezone(tz)

    range_start = max(datetime.combine(start_date, time.min, tzinfo=tz), current)
    range_end = datetime.combine(end_date, time.max, tzinfo=tz)

    active_booking_exists = exists().where(
        and_(
            Appointment.slot_id == Slot.id,
            Appointment.status == "booked",
        )
    )

    stmt = (
        select(Slot)
        .where(
            Slot.is_active.is_(True),
            Slot.starts_at >= range_start,
            Slot.starts_at <= range_end,
            ~active_booking_exists,
        )
        .order_by(Slot.starts_at.asc())
    )
    slots = list(session.scalars(stmt).all())

    if preferred_time is not None and slots:
        pref_minutes = preferred_time.hour * 60 + preferred_time.minute
        slots.sort(
            key=lambda s: (
                abs(
                    (s.starts_at.astimezone(tz).hour * 60 + s.starts_at.astimezone(tz).minute)
                    - pref_minutes
                ),
                s.starts_at,
            )
        )

    return [serialize_slot(s, tz=tz) for s in slots[:limit]]


def _find_alternative_slots(
    session: Session,
    *,
    around: datetime,
    now: datetime,
    tz: ZoneInfo,
    window_days: int,
    limit: int = 3,
) -> list[dict[str, Any]]:
    today = now.astimezone(tz).date()
    max_end = datetime.combine(today + timedelta(days=window_days), time.max, tzinfo=tz)

    active_booking_exists = exists().where(
        and_(
            Appointment.slot_id == Slot.id,
            Appointment.status == "booked",
        )
    )

    stmt = (
        select(Slot)
        .where(
            Slot.is_active.is_(True),
            Slot.starts_at >= max(now, around - timedelta(days=1)),
            Slot.starts_at <= max_end,
            ~active_booking_exists,
        )
        .order_by(Slot.starts_at.asc())
        .limit(limit)
    )
    return [serialize_slot(s, tz=tz) for s in session.scalars(stmt).all()]


def _validate_slot_for_booking(
    slot: Slot | None,
    *,
    now: datetime,
    tz: ZoneInfo,
    window_days: int,
) -> BookingResult | None:
    if slot is None or not slot.is_active:
        return BookingResult(
            ok=False,
            error_code="SLOT_NOT_FOUND",
            message="That appointment slot does not exist or is no longer available.",
        )

    local_start = slot.starts_at.astimezone(tz)
    today = now.astimezone(tz).date()
    max_date = today + timedelta(days=window_days)

    if local_start <= now or local_start.date() > max_date:
        return BookingResult(
            ok=False,
            error_code="OUT_OF_WINDOW",
            message="That slot is outside the allowed 14-day booking window.",
        )
    return None


def book_appointment(
    session: Session,
    *,
    caller_id: uuid.UUID,
    slot_id: uuid.UUID,
    notes: str | None = None,
    now: datetime | None = None,
    tz_name: str | None = None,
    window_days: int | None = None,
) -> BookingResult:
    """Book a slot for caller_id; enforces single active booking via DB unique index."""
    tz = _get_tz(tz_name)
    days = _get_window_days(window_days)
    current = (now or datetime.now(tz)).astimezone(tz)

    slot = session.get(Slot, slot_id)
    err = _validate_slot_for_booking(slot, now=current, tz=tz, window_days=days)
    if err is not None:
        return err
    assert slot is not None

    appt = Appointment(
        slot_id=slot.id,
        caller_id=caller_id,
        status="booked",
        notes=notes,
    )
    try:
        with session.begin_nested():
            session.add(appt)
            session.flush()
    except IntegrityError:
        alternatives = _find_alternative_slots(
            session, around=slot.starts_at, now=current, tz=tz, window_days=days
        )
        return BookingResult(
            ok=False,
            error_code="SLOT_TAKEN",
            message="That slot was just booked by someone else.",
            alternatives=alternatives,
        )

    session.refresh(appt)
    appt.slot = slot
    return BookingResult(
        ok=True,
        appointment=serialize_appointment(appt, tz=tz),
        message="Appointment booked.",
    )


def list_appointments(
    session: Session,
    *,
    caller_id: uuid.UUID,
    include_cancelled: bool = False,
    tz_name: str | None = None,
) -> list[dict[str, Any]]:
    """List appointments owned strictly by caller_id."""
    tz = _get_tz(tz_name)
    stmt = (
        select(Appointment)
        .options(joinedload(Appointment.slot))
        .join(Slot, Appointment.slot_id == Slot.id)
        .where(Appointment.caller_id == caller_id)
    )
    if not include_cancelled:
        stmt = stmt.where(Appointment.status == "booked")
    stmt = stmt.order_by(Slot.starts_at.asc())

    rows = session.scalars(stmt).all()
    return [serialize_appointment(appt, tz=tz) for appt in rows]


def reschedule_appointment(
    session: Session,
    *,
    caller_id: uuid.UUID,
    appointment_id: uuid.UUID,
    new_slot_id: uuid.UUID,
    now: datetime | None = None,
    tz_name: str | None = None,
    window_days: int | None = None,
) -> BookingResult:
    """Atomically move a caller's booked appointment to new_slot_id.

    If new_slot_id is taken or invalid, the original appointment remains booked.
    """
    tz = _get_tz(tz_name)
    days = _get_window_days(window_days)
    current = (now or datetime.now(tz)).astimezone(tz)

    appt = session.scalar(
        select(Appointment)
        .options(joinedload(Appointment.slot))
        .where(Appointment.id == appointment_id)
    )
    if appt is None:
        return BookingResult(
            ok=False,
            error_code="NOT_FOUND",
            message="Appointment not found.",
        )

    if appt.caller_id != caller_id:
        return BookingResult(
            ok=False,
            error_code="UNAUTHORIZED",
            message="You do not have permission to modify this appointment.",
        )

    if appt.status != "booked":
        return BookingResult(
            ok=False,
            error_code="INVALID_STATE",
            message="Only active booked appointments can be rescheduled.",
        )

    if appt.slot_id == new_slot_id:
        return BookingResult(
            ok=False,
            error_code="SAME_SLOT",
            message="The appointment is already scheduled for that slot.",
        )

    new_slot = session.get(Slot, new_slot_id)
    err = _validate_slot_for_booking(new_slot, now=current, tz=tz, window_days=days)
    if err is not None:
        return err
    assert new_slot is not None

    try:
        with session.begin_nested():
            appt.status = "cancelled"
            session.flush()
            new_appt = Appointment(
                slot_id=new_slot.id,
                caller_id=caller_id,
                status="booked",
                notes=appt.notes,
            )
            session.add(new_appt)
            session.flush()
    except IntegrityError:
        session.expire(appt)
        alternatives = _find_alternative_slots(
            session, around=new_slot.starts_at, now=current, tz=tz, window_days=days
        )
        return BookingResult(
            ok=False,
            error_code="SLOT_TAKEN",
            message="The requested new slot is already taken; your existing appointment was kept.",
            alternatives=alternatives,
        )

    session.refresh(new_appt)
    new_appt.slot = new_slot
    return BookingResult(
        ok=True,
        appointment=serialize_appointment(new_appt, tz=tz),
        message="Appointment rescheduled.",
    )


def cancel_appointment(
    session: Session,
    *,
    caller_id: uuid.UUID,
    appointment_id: uuid.UUID,
    tz_name: str | None = None,
) -> BookingResult:
    """Cancel an appointment owned by caller_id."""
    tz = _get_tz(tz_name)
    appt = session.scalar(
        select(Appointment)
        .options(joinedload(Appointment.slot))
        .where(Appointment.id == appointment_id)
    )
    if appt is None:
        return BookingResult(
            ok=False,
            error_code="NOT_FOUND",
            message="Appointment not found.",
        )

    if appt.caller_id != caller_id:
        return BookingResult(
            ok=False,
            error_code="UNAUTHORIZED",
            message="You do not have permission to cancel this appointment.",
        )

    if appt.status == "cancelled":
        return BookingResult(
            ok=False,
            error_code="INVALID_STATE",
            message="This appointment is already cancelled.",
        )

    appt.status = "cancelled"
    session.flush()
    return BookingResult(
        ok=True,
        appointment=serialize_appointment(appt, tz=tz),
        message="Appointment cancelled.",
    )
