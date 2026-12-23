from __future__ import annotations

import os
import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

_WORD_DIGITS: dict[str, str] = {
    "0": "0",
    "zero": "0",
    "oh": "0",
    "o": "0",
    "1": "1",
    "one": "1",
    "2": "2",
    "two": "2",
    "3": "3",
    "three": "3",
    "4": "4",
    "four": "4",
    "5": "5",
    "five": "5",
    "6": "6",
    "six": "6",
    "7": "7",
    "seven": "7",
    "8": "8",
    "eight": "8",
    "9": "9",
    "nine": "9",
}

_MULTIPLIERS: dict[str, int] = {
    "double": 2,
    "triple": 3,
    "quad": 4,
    "quadruple": 4,
}

_FILLER_WORDS: set[str] = {
    "and",
    "dash",
    "hyphen",
    "comma",
    "space",
    "number",
    "phone",
    "is",
    "my",
    "it",
    "plus",
}

_WEEKDAYS: dict[str, int] = {
    "monday": 0,
    "mon": 0,
    "tuesday": 1,
    "tue": 1,
    "tues": 1,
    "wednesday": 2,
    "wed": 2,
    "thursday": 3,
    "thu": 3,
    "thur": 3,
    "thurs": 3,
    "friday": 4,
    "fri": 4,
    "saturday": 5,
    "sat": 5,
    "sunday": 6,
    "sun": 6,
}

_MONTHS: dict[str, int] = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}


@dataclass(frozen=True)
class PhoneParseResult:
    ok: bool
    digits: str | None = None
    masked: str | None = None
    error_code: str | None = None
    message: str | None = None


@dataclass(frozen=True)
class DateParseResult:
    ok: bool
    start_date: date | None = None
    end_date: date | None = None
    preferred_time: time | None = None
    needs_time_clarification: bool = False
    error_code: str | None = None
    message: str | None = None


def mask_phone(phone: str) -> str:
    """Mask all but the last 4 digits of a phone number for safe logging."""
    digits = re.sub(r"\D", "", phone)
    if len(digits) <= 4:
        return "*" * len(digits)
    return ("*" * (len(digits) - 4)) + digits[-4:]


def parse_spoken_phone(
    phrase: str,
    *,
    min_digits: int = 5,
    max_digits: int = 15,
) -> PhoneParseResult:
    """Parse spoken or numeric phone phrases such as 'Double three, triple one' -> '33111'."""
    if not phrase or not phrase.strip():
        return PhoneParseResult(
            ok=False,
            error_code="INVALID_PHONE",
            message="Please provide a phone number.",
        )

    cleaned = re.sub(r"[,.;:!?()\-+/]+", " ", phrase.lower())
    tokens = cleaned.split()

    digits_out: list[str] = []
    pending_repeat = 1

    for token in tokens:
        if token in _FILLER_WORDS:
            continue

        if token in _MULTIPLIERS:
            pending_repeat = _MULTIPLIERS[token]
            continue

        if token in _WORD_DIGITS:
            digits_out.append(_WORD_DIGITS[token] * pending_repeat)
            pending_repeat = 1
            continue

        if token.isdigit():
            if pending_repeat > 1 and len(token) == 1:
                digits_out.append(token * pending_repeat)
            elif pending_repeat > 1:
                digits_out.append(token[0] * pending_repeat + token[1:])
            else:
                digits_out.append(token)
            pending_repeat = 1
            continue

        return PhoneParseResult(
            ok=False,
            error_code="INVALID_PHONE",
            message=f"Could not understand '{token}' as part of a phone number.",
        )

    if pending_repeat > 1:
        return PhoneParseResult(
            ok=False,
            error_code="INVALID_PHONE",
            message="Incomplete repeated digit at the end of the phone number.",
        )

    digits = "".join(digits_out)
    if len(digits) < min_digits or len(digits) > max_digits:
        return PhoneParseResult(
            ok=False,
            error_code="INVALID_PHONE",
            message=(
                f"Phone number must have between {min_digits} and {max_digits} digits "
                f"(got {len(digits)})."
            ),
        )

    return PhoneParseResult(ok=True, digits=digits, masked=mask_phone(digits))


def extract_time_hint(phrase: str) -> tuple[time | None, bool]:
    """Extract an explicit or ambiguous time hint from a phrase.

    Returns (preferred_time, needs_clarification).
    Example: 'at 5' -> (None, True) because AM vs PM is ambiguous.
    Example: '5 pm' or '17:00' -> (time(17, 0), False).
    """
    text = phrase.lower().strip()

    # 1. Explicit am/pm or HH:MM time (avoids matching calendar day numbers like "Jan 5").
    explicit = re.search(
        r"\b(\d{1,2})(?::(\d{2}))\s*(am|pm|a\.m\.|p\.m\.)?\b"
        r"|\b(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)\b",
        text,
    )
    if explicit:
        if explicit.group(1) is not None:
            hour = int(explicit.group(1))
            minute = int(explicit.group(2))
            meridiem = (explicit.group(3) or "").replace(".", "")
        else:
            hour = int(explicit.group(4))
            minute = 0
            meridiem = explicit.group(5).replace(".", "")

        if minute > 59 or hour > 23:
            return None, False

        if meridiem:
            if hour < 1 or hour > 12:
                return None, False
            if meridiem == "pm" and hour != 12:
                hour += 12
            elif meridiem == "am" and hour == 12:
                hour = 0
            return time(hour, minute), False

        if hour >= 13:
            return time(hour, minute), False

        return None, True

    # 2. Bare "at 5", "around 5", "for 5", or standalone "5"
    bare = re.search(r"(?:\b(?:at|around|for)\s+|^)(\d{1,2})\b$", text)
    if bare:
        hour = int(bare.group(1))
        if 1 <= hour <= 12:
            return None, True
        if 13 <= hour <= 23:
            return time(hour, 0), False

    return None, False


def _validate_window(
    start: date,
    end: date,
    *,
    today: date,
    window_days: int,
) -> DateParseResult:
    max_date = today + timedelta(days=window_days)

    if end < today:
        return DateParseResult(
            ok=False,
            error_code="OUT_OF_WINDOW",
            message=f"{start.isoformat()} is in the past. Please choose a date from today onward.",
        )

    if start > max_date:
        return DateParseResult(
            ok=False,
            error_code="OUT_OF_WINDOW",
            message=(
                f"{start.isoformat()} is more than {window_days} days ahead "
                f"(latest allowed is {max_date.isoformat()})."
            ),
        )

    clamped_start = max(start, today)
    clamped_end = min(end, max_date)
    return DateParseResult(ok=True, start_date=clamped_start, end_date=clamped_end)


def _resolve_month_day(month: int, day: int, *, today: date, window_days: int) -> date | None:
    """Resolve MM/DD across year boundary when appropriate."""
    try:
        same_year = date(today.year, month, day)
    except ValueError:
        return None

    # If today is late Dec and caller asks for early Jan (e.g., 01/05), pick next year.
    if same_year < today and (today - same_year).days > 180:
        try:
            next_year = date(today.year + 1, month, day)
        except ValueError:
            return None
        if (next_year - today).days <= window_days + 30:
            return next_year

    return same_year


def parse_date_query(
    query: str,
    *,
    now: datetime | None = None,
    tz_name: str | None = None,
    window_days: int | None = None,
) -> DateParseResult:
    """Resolve natural/fuzzy date phrases and enforce [today, today + window_days]."""
    tz = ZoneInfo(tz_name or os.getenv("BOOKING_TIMEZONE", "Asia/Kolkata"))
    days = window_days if window_days is not None else int(os.getenv("BOOKING_WINDOW_DAYS", "14"))
    current = (now or datetime.now(tz)).astimezone(tz)
    today = current.date()

    raw = (query or "").strip()
    if not raw:
        return DateParseResult(
            ok=False,
            error_code="UNCLEAR_DATE",
            message="Please specify a date or say 'today', 'tomorrow', or 'next week'.",
        )

    lower = raw.lower()
    pref_time, needs_time_clarification = extract_time_hint(lower)

    def _with_time(res: DateParseResult) -> DateParseResult:
        if not res.ok:
            return res
        return DateParseResult(
            ok=True,
            start_date=res.start_date,
            end_date=res.end_date,
            preferred_time=pref_time,
            needs_time_clarification=needs_time_clarification,
        )

    # 1. Relative day keywords
    if "day after tomorrow" in lower:
        target = today + timedelta(days=2)
        return _with_time(_validate_window(target, target, today=today, window_days=days))

    if re.search(r"\btomorrow\b|\btmrw\b", lower):
        target = today + timedelta(days=1)
        return _with_time(_validate_window(target, target, today=today, window_days=days))

    if re.search(r"\btoday\b|\btonight\b", lower):
        return _with_time(_validate_window(today, today, today=today, window_days=days))

    if "yesterday" in lower:
        target = today - timedelta(days=1)
        return _validate_window(target, target, today=today, window_days=days)

    # 2. Week ranges
    if "next week" in lower:
        days_until_next_monday = (7 - today.weekday()) % 7 or 7
        next_monday = today + timedelta(days=days_until_next_monday)
        next_sunday = next_monday + timedelta(days=6)
        return _with_time(_validate_window(next_monday, next_sunday, today=today, window_days=days))

    if "this week" in lower:
        end_of_week = today + timedelta(days=(6 - today.weekday()))
        return _with_time(_validate_window(today, end_of_week, today=today, window_days=days))

    # 3. ISO YYYY-MM-DD
    iso_match = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", lower)
    if iso_match:
        try:
            target = date(int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3)))
        except ValueError:
            return DateParseResult(
                ok=False, error_code="UNCLEAR_DATE", message=f"'{raw}' is not a valid calendar date."
            )
        return _with_time(_validate_window(target, target, today=today, window_days=days))

    # 4. Month/Day numeric: MM/DD or MM-DD (e.g., "10/26")
    md_match = re.search(r"\b(\d{1,2})[/-](\d{1,2})\b", lower)
    if md_match:
        month, day = int(md_match.group(1)), int(md_match.group(2))
        target = _resolve_month_day(month, day, today=today, window_days=days)
        if target is None:
            return DateParseResult(
                ok=False, error_code="UNCLEAR_DATE", message=f"'{raw}' is not a valid date."
            )
        return _with_time(_validate_window(target, target, today=today, window_days=days))

    # 5. Month name + day ("Dec 28", "28 December", "Jan 5")
    month_pattern = "|".join(_MONTHS.keys())
    m1 = re.search(rf"\b({month_pattern})\s+(\d{{1,2}})\b", lower)
    m2 = re.search(rf"\b(\d{{1,2}})\s+({month_pattern})\b", lower)
    if m1 or m2:
        if m1:
            month = _MONTHS[m1.group(1)]
            day = int(m1.group(2))
        else:
            assert m2 is not None
            day = int(m2.group(1))
            month = _MONTHS[m2.group(2)]
        target = _resolve_month_day(month, day, today=today, window_days=days)
        if target is None:
            return DateParseResult(
                ok=False, error_code="UNCLEAR_DATE", message=f"'{raw}' is not a valid date."
            )
        return _with_time(_validate_window(target, target, today=today, window_days=days))

    # 6. Weekday names ("monday", "next friday", "this wednesday")
    wd_pattern = "|".join(_WEEKDAYS.keys())
    wd_match = re.search(rf"\b(?:(this|next)\s+)?({wd_pattern})\b", lower)
    if wd_match:
        modifier = wd_match.group(1)
        target_wd = _WEEKDAYS[wd_match.group(2)]
        delta = (target_wd - today.weekday()) % 7
        if modifier == "next":
            delta = delta + 7 if delta == 0 else (delta if delta > (6 - today.weekday()) else delta + 7)
        target = today + timedelta(days=delta)
        return _with_time(_validate_window(target, target, today=today, window_days=days))

    # 7. Time-only query ("at 5", "5 pm") -> defaults to today..window or asks clarification
    if pref_time is not None or needs_time_clarification:
        return DateParseResult(
            ok=True,
            start_date=today,
            end_date=today + timedelta(days=days),
            preferred_time=pref_time,
            needs_time_clarification=needs_time_clarification,
        )

    return DateParseResult(
        ok=False,
        error_code="UNCLEAR_DATE",
        message=f"Could not understand date '{raw}'. Try a date like 'tomorrow', 'next Monday', or 'Dec 26'.",
    )
