import pytest

from backend.app.services.phone_numbers import normalize_indian_mobile


@pytest.mark.parametrize(
    "value,expected",
    [
        ("9876543210", "9876543210"),
        ("+91 98765-43210", "9876543210"),
        ("91 (98765) 43210", "9876543210"),
    ],
)
def test_indian_mobile_forms_normalize_to_the_same_ten_digit_value(value, expected):
    assert normalize_indian_mobile(value) == expected


@pytest.mark.parametrize(
    "value",
    ["", "abc9876543210", "1234567890", "987654321", "09876543210", "+1 9876543210", "++919876543210"],
)
def test_invalid_indian_mobile_forms_are_rejected(value):
    with pytest.raises(ValueError):
        normalize_indian_mobile(value)
