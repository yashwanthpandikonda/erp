import datetime as dt

import pytest

from backend.app.services.dashboard_periods import (
    IST,
    available_month_periods,
    period_window,
    recent_month_starts,
)


def frozen(year: int, month: int, day: int = 15) -> dt.datetime:
    return dt.datetime(year, month, day, 12, 0, tzinfo=IST)


def test_november_2026_current_and_previous_month_bounds():
    current = period_window("THIS_MONTH", frozen(2026, 11))
    assert current.start == dt.datetime(2026, 11, 1, tzinfo=IST)
    assert current.end == dt.datetime(2026, 12, 1, tzinfo=IST)
    assert current.comparison_start == dt.datetime(2026, 10, 1, tzinfo=IST)
    assert current.comparison_label == "Oct 2026"

    previous = period_window("LAST_MONTH", frozen(2026, 11))
    assert previous.start == dt.datetime(2026, 10, 1, tzinfo=IST)
    assert previous.end == dt.datetime(2026, 11, 1, tzinfo=IST)
    assert previous.comparison_label == "Sep 2026"


def test_december_to_january_rollover():
    december = period_window("THIS_MONTH", frozen(2026, 12))
    assert december.start == dt.datetime(2026, 12, 1, tzinfo=IST)
    assert december.end == dt.datetime(2027, 1, 1, tzinfo=IST)
    assert december.comparison_label == "Nov 2026"

    january = period_window("THIS_MONTH", frozen(2027, 1))
    assert january.start == dt.datetime(2027, 1, 1, tzinfo=IST)
    assert january.end == dt.datetime(2027, 2, 1, tzinfo=IST)
    assert january.comparison_label == "Dec 2026"


def test_historical_month_is_not_limited_to_current_year():
    historical = period_window("2026-12", frozen(2027, 1))
    assert historical.start == dt.datetime(2026, 12, 1, tzinfo=IST)
    assert historical.end == dt.datetime(2027, 1, 1, tzinfo=IST)
    assert historical.comparison_start == dt.datetime(2026, 11, 1, tzinfo=IST)


def test_non_leap_february_boundary():
    february = period_window("THIS_MONTH", frozen(2027, 2))
    assert february.start == dt.datetime(2027, 2, 1, tzinfo=IST)
    assert february.end == dt.datetime(2027, 3, 1, tzinfo=IST)
    assert (february.end - february.start).days == 28


def test_leap_year_february_boundary_includes_february_29():
    february = period_window("2028-02", frozen(2028, 2))
    assert february.start == dt.datetime(2028, 2, 1, tzinfo=IST)
    assert february.end == dt.datetime(2028, 3, 1, tzinfo=IST)
    assert (february.end - february.start).days == 29
    assert february.start <= dt.datetime(2028, 2, 29, 23, 59, tzinfo=IST) < february.end


def test_current_year_window_rolls_on_january_boundary():
    year = period_window("THIS_YEAR", frozen(2028, 2))
    assert year.start == dt.datetime(2028, 1, 1, tzinfo=IST)
    assert year.end == dt.datetime(2029, 1, 1, tzinfo=IST)
    assert year.comparison_start == dt.datetime(2027, 1, 1, tzinfo=IST)
    assert year.comparison_end == dt.datetime(2028, 1, 1, tzinfo=IST)
    assert year.comparison_label == "2027"


def test_available_and_trend_months_roll_across_year_boundary():
    now = frozen(2027, 1)
    assert available_month_periods(now, count=3) == ["ALL", "2027-01", "2026-12", "2026-11"]
    assert [month.strftime("%Y-%m") for month in recent_month_starts(now, count=3)] == [
        "2026-11", "2026-12", "2027-01"
    ]


@pytest.mark.parametrize("value", ["2026-00", "2026-13", "2026-1", "2026-02-extra", "Q3_2026"])
def test_invalid_period_is_rejected(value):
    with pytest.raises(ValueError, match="period must be"):
        period_window(value, frozen(2026, 11))
