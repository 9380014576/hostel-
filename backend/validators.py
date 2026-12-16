"""Input validation helpers implementing SRS Chapter 7.2 Validation Rules."""

from __future__ import annotations

import re

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^\d{10}$")
USN_RE = re.compile(r"^[A-Z0-9]{3,10}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

VALID_PRIORITIES = ("Low", "Medium", "High")
VALID_ROLES = ("Student", "Staff", "Admin")
STAFF_UPDATE_STATUSES = ("In Progress", "Resolved", "Not Resolved")


def clean_str(val: object, max_len: int) -> str:
    if not isinstance(val, str):
        return ""
    return val.strip()[:max_len]


def validate_email(email: str) -> str | None:
    if not email:
        return "Email is required."
    if len(email) > 50:
        return "Email must be 50 characters or fewer."
    if not EMAIL_RE.match(email):
        return "Please enter a valid email address."
    return None


def validate_phone(phone: str) -> str | None:
    if not phone:
        return "Phone number is required."
    if not PHONE_RE.match(phone):
        return "Phone number must be exactly 10 digits."
    return None


def validate_usn(usn: str) -> str | None:
    if not usn:
        return "USN is required for students."
    if not USN_RE.match(usn.upper()):
        return "USN must be 3 to 10 alphanumeric characters."
    return None


def validate_password(password: str) -> str | None:
    if not password:
        return "Password is required."
    if len(password) < 6:
        return "Password must be at least 6 characters."
    if len(password) > 72:
        return "Password must be 72 characters or fewer."
    return None
