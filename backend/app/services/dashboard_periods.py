"""Calendar-period helpers for dashboard reporting.

Dashboard period boundaries follow the documented India Standard Time (IST)
calendar. PostgreSQL TIMESTAMPTZ comparisons remain correct when given these
aware boundaries, regardless of the server's local timezone.
"""

from __future__ import annotations

import datetime as dt
import re
from dataclasses import dataclass
from zoneinfo import ZoneInfo


IST = ZoneInfo("Asia/Kolkata")
UTC = dt.timezone.utc
MONTH_PERIOD = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")


@dataclass(frozen=True)
class PeriodWindow:
    start: dt.datetime | None
    end: dt.datetime | None
    comparison_start: dt.datetime
    comparison_end: dt.datetime
    comparison_label: str


def _month_start(year: int, month: int) -> dt.datetime:
    return dt.datetime(year, month, 1, tzinfo=IST)


def _shift_month(start: dt.datetime, offset: int) -> dt.datetime:
    absolute_month = start.year * 12 + (start.month - 1) + offset
    year, month_zero_based = divmod(absolute_month, 12)
    return _month_start(year, month_zero_based + 1)


def _month_label(start: dt.datetime) -> str:
    return start.strftime("%b %Y")


def period_window(period: str | None, now: dt.datetime | None = None) -> PeriodWindow:
    """Return selected and comparison bounds; reject unsupported periods."""
    current = now or dt.datetime.now(IST)
    if current.tzinfo is None:
        current = current.replace(tzinfo=IST)
    current = current.astimezone(IST)
    this_month = _month_start(current.year, current.month)
    previous_month = _shift_month(this_month, -1)
    previous_previous_month = _shift_month(this_month, -2)
    key = (period or "ALL").strip().upper()

    if key == "ALL":
        return PeriodWindow(None, None, previous_month, this_month, _month_label(previous_month))
    if key == "THIS_MONTH":
        return PeriodWindow(this_month, _shift_month(this_month, 1), previous_month, this_month, _month_label(previous_month))
    if key == "LAST_MONTH":
        return PeriodWindow(previous_month, this_month, previous_previous_month, previous_month, _month_label(previous_previous_month))
    if key == "THIS_YEAR":
        start = dt.datetime(current.year, 1, 1, tzinfo=IST)
        end = dt.datetime(current.year + 1, 1, 1, tzinfo=IST)
        return PeriodWindow(
            start,
            end,
            dt.datetime(current.year - 1, 1, 1, tzinfo=IST),
            dt.datetime(current.year, 1, 1, tzinfo=IST),
            str(current.year - 1),
        )

    match = MONTH_PERIOD.fullmatch(key)
    if not match:
        raise ValueError("period must be ALL, THIS_MONTH, LAST_MONTH, THIS_YEAR, or YYYY-MM")
    start = _month_start(int(match.group(1)), int(match.group(2)))
    prior = _shift_month(start, -1)
    return PeriodWindow(start, _shift_month(start, 1), prior, start, _month_label(prior))


def available_month_periods(now: dt.datetime | None = None, count: int = 12) -> list[str]:
    """Return ALL and the current month plus prior calendar months."""
    if count < 1:
        raise ValueError("count must be positive")
    current = now or dt.datetime.now(IST)
    if current.tzinfo is None:
        current = current.replace(tzinfo=IST)
    start = _month_start(current.astimezone(IST).year, current.astimezone(IST).month)
    return ["ALL", *[_shift_month(start, -offset).strftime("%Y-%m") for offset in range(count)]]


def recent_month_starts(now: dt.datetime | None = None, count: int = 6) -> list[dt.datetime]:
    """Return month starts oldest first, including the current month."""
    if count < 1:
        raise ValueError("count must be positive")
    current = now or dt.datetime.now(IST)
    if current.tzinfo is None:
        current = current.replace(tzinfo=IST)
    start = _month_start(current.astimezone(IST).year, current.astimezone(IST).month)
    return [_shift_month(start, offset) for offset in range(-(count - 1), 1)]
