"""Canonical phone normalization for Indian employee login identifiers."""

import re


def normalize_indian_mobile(value: str) -> str:
    """Return a 10-digit Indian mobile number, accepting an optional +91/91 prefix."""
    candidate = value.strip()
    if not candidate or not re.fullmatch(r"\+?[0-9\s().-]+", candidate):
        raise ValueError("Mobile number must contain only digits and standard phone punctuation.")

    digits = re.sub(r"\D", "", candidate)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) != 10 or digits[0] not in "6789":
        raise ValueError("Mobile number must be a valid 10-digit Indian number starting with 6, 7, 8, or 9.")
    return digits
