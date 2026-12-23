from __future__ import annotations

import logging
import os
import uuid
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Slot

logger = logging.getLogger(__name__)

DEFAULT_TIMES: tuple[time, ...] = (
    time(9, 0),
    time(10, 0),
    time(11, 30),
    time(14, 0),
    time(15, 30),
    time(17, 0),
)
SLOT_DURATION = timedelta(minutes=30)


def generate_sample_slots(
    *,
    tz_name: str | None = None,
    window_days: int | None = None,
    now: datetime | None = None,
) -> list[dict[str, object]]:
    """Build deterministic 30-min slot rows for [today, today + window_days]."""
    tz = ZoneInfo(tz_name or os.getenv("BOOKING_TIMEZONE", "Asia/Kolkata"))
    days = window_days if window_days is not None else int(os.getenv("BOOKING_WINDOW_DAYS", "14"))
    current = (now or datetime.now(tz)).astimezone(tz)
    today = current.date()

    rows: list[dict[str, object]] = []
    for offset in range(days + 1):
        day = today + timedelta(days=offset)
        # Skip Sundays (weekday() == 6) for realistic clinic hours.
        if day.weekday() == 6:
            continue
        for slot_time in DEFAULT_TIMES:
            starts_at = datetime.combine(day, slot_time, tzinfo=tz)
            if starts_at <= current:
                continue
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "starts_at": starts_at,
                    "ends_at": starts_at + SLOT_DURATION,
                    "provider_name": "Dr. Mehta",
                    "service_type": "General Consultation",
                    "is_active": True,
                }
            )
    return rows


def seed_slots(session: Session, *, tz_name: str | None = None, window_days: int | None = None) -> int:
    """Idempotently insert sample slots; returns number of newly inserted rows."""
    rows = generate_sample_slots(tz_name=tz_name, window_days=window_days)
    if not rows:
        return 0
    stmt = (
        insert(Slot)
        .values(rows)
        .on_conflict_do_nothing(index_elements=["starts_at"])
        .returning(Slot.id)
    )
    inserted_ids = session.execute(stmt).scalars().all()
    return len(inserted_ids)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    with get_db() as session:
        inserted = seed_slots(session)
    logger.info("Seed complete: inserted %d new slot(s).", inserted)


if __name__ == "__main__":
    main()
