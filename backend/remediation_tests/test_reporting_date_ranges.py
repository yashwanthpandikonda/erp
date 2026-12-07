from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from backend.app.api.v1.incentives import parse_date_range
from backend.app.api.v1.incentives import REPORTING_TZ


def test_incentive_period_boundaries_use_ist_for_november_2026():
    start, end = parse_date_range("THIS_MONTH", now=datetime(2026, 11, 25, 10, tzinfo=REPORTING_TZ))
    assert start == datetime(2026, 10, 31, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2026, 11, 30, 18, 29, 59, 999999, tzinfo=timezone.utc)


def test_incentive_current_month_crosses_december_to_january():
    start, end = parse_date_range("THIS_MONTH", now=datetime(2026, 12, 31, 23, tzinfo=REPORTING_TZ))
    assert start == datetime(2026, 11, 30, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 31, 18, 29, 59, 999999, tzinfo=timezone.utc)


def test_incentive_last_month_crosses_january_to_december():
    start, end = parse_date_range("LAST_MONTH", now=datetime(2027, 1, 2, tzinfo=REPORTING_TZ))
    assert start == datetime(2026, 11, 30, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 31, 18, 29, 59, 999999, tzinfo=timezone.utc)


def test_incentive_this_year_uses_ist_calendar_year():
    start, end = parse_date_range("THIS_YEAR", now=datetime(2027, 1, 1, tzinfo=REPORTING_TZ))
    assert start == datetime(2026, 12, 31, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2027, 12, 31, 18, 29, 59, 999999, tzinfo=timezone.utc)


def test_custom_date_includes_full_ist_day_and_leap_day():
    start, end = parse_date_range("CUSTOM", "2028-02-29", "2028-02-29")
    assert start == datetime(2028, 2, 28, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2028, 2, 29, 18, 29, 59, 999999, tzinfo=timezone.utc)


def test_custom_naive_timestamps_are_interpreted_in_ist():
    start, end = parse_date_range("CUSTOM", "2026-11-01T00:00:00", "2026-11-01T23:59:59")
    assert start == datetime(2026, 10, 31, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2026, 11, 1, 18, 29, 59, tzinfo=timezone.utc)


def test_custom_range_rejects_start_after_end():
    with pytest.raises(HTTPException, match="start_date must be"):
        parse_date_range("CUSTOM", "2026-12-02", "2026-12-01")
