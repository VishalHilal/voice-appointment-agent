from __future__ import annotations

from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from app.parsers import mask_phone, parse_date_query, parse_spoken_phone

TZ = ZoneInfo("Asia/Kolkata")
NOW = datetime(2026, 12, 23, 11, 30, tzinfo=TZ)


def test_parse_spoken_phone_double_and_triple() -> None:
    res = parse_spoken_phone("Double three, triple one")
    assert res.ok is True
    assert res.digits == "33111"
    assert res.masked == "*3111"


def test_parse_spoken_phone_ten_digits_with_oh_and_fillers() -> None:
    res = parse_spoken_phone("my number is nine eight double seven, oh six five four three two")
    assert res.ok is True
    assert res.digits == "9877065432"
    assert res.masked == "******5432"


def test_parse_spoken_phone_mixed_digits_and_multipliers() -> None:
    res = parse_spoken_phone("double 3 triple 1 zero 9")
    assert res.ok is True
    assert res.digits == "3311109"


def test_parse_spoken_phone_rejects_invalid_inputs() -> None:
    assert parse_spoken_phone("").ok is False
    assert parse_spoken_phone("one two three").ok is False  # < 5 digits
    assert parse_spoken_phone("nine eight banana").ok is False
    assert parse_spoken_phone("nine eight double").ok is False
    assert mask_phone("9876543210") == "******3210"


def test_parse_date_query_relative_and_next_week() -> None:
    today_res = parse_date_query("today", now=NOW)
    assert today_res.ok is True
    assert today_res.start_date == date(2026, 12, 23)
    assert today_res.end_date == date(2026, 12, 23)

    tmrw_res = parse_date_query("tomorrow at 5 pm", now=NOW)
    assert tmrw_res.ok is True
    assert tmrw_res.start_date == date(2026, 12, 24)
    assert tmrw_res.preferred_time == time(17, 0)
    assert tmrw_res.needs_time_clarification is False

    next_week = parse_date_query("next week", now=NOW)
    assert next_week.ok is True
    assert next_week.start_date == date(2026, 12, 28)
    assert next_week.end_date == date(2027, 1, 3)


def test_parse_date_query_ambiguous_time_flags_clarification() -> None:
    res = parse_date_query("at 5", now=NOW)
    assert res.ok is True
    assert res.preferred_time is None
    assert res.needs_time_clarification is True


def test_parse_date_query_rejects_past_and_beyond_14_days() -> None:
    past = parse_date_query("10/26", now=NOW)
    assert past.ok is False
    assert past.error_code == "OUT_OF_WINDOW"

    yesterday = parse_date_query("yesterday", now=NOW)
    assert yesterday.ok is False
    assert yesterday.error_code == "OUT_OF_WINDOW"

    too_far = parse_date_query("2027-01-10", now=NOW)
    assert too_far.ok is False
    assert too_far.error_code == "OUT_OF_WINDOW"


def test_parse_date_query_handles_year_boundary() -> None:
    jan_5 = parse_date_query("01/05", now=NOW)
    assert jan_5.ok is True
    assert jan_5.start_date == date(2027, 1, 5)
    assert jan_5.end_date == date(2027, 1, 5)

    jan_5_words = parse_date_query("Jan 5 at 10:30 am", now=NOW)
    assert jan_5_words.ok is True
    assert jan_5_words.start_date == date(2027, 1, 5)
    assert jan_5_words.preferred_time == time(10, 30)
