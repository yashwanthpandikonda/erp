#!/usr/bin/env python3
"""
CLI tool to create the initial Super Admin account for Callers ERP.
Protected initialization:
- Refuses if a Super Admin already exists in the database.
- Prompts for password securely using getpass (or reads SUPERADMIN_PASSWORD env var).
- Never accepts password via command-line arguments (protecting shell history/process tables).
- Enforces strong enterprise password policy (min 8 chars, uppercase, lowercase, digit, special char).
- Hashes password with Argon2id.
- Writes an immutable audit log entry.
"""

import os
import sys
import getpass
import argparse
from typing import Optional
from datetime import datetime, timezone
from sqlalchemy import text

# Ensure project root is in path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.app.core.database import SessionLocal
from backend.app.models.all_models import User, AuditLog
from backend.app.core.security import hash_password, validate_password_policy


def create_superadmin(
    name: str,
    email: str,
    phone: str,
    password: Optional[str] = None,
    employee_code: str = "EMP-SA-001",
):
    clean_name = name.strip()
    clean_email = email.strip().lower()
    clean_phone = "".join(filter(str.isdigit, phone))
    if len(clean_phone) > 10 and clean_phone.startswith("91"):
        clean_phone = clean_phone[2:]

    if not clean_name:
        raise ValueError("Error: Full name is required.")
    if not clean_email or "@" not in clean_email:
        raise ValueError("Error: Valid email address is required.")
    if len(clean_phone) != 10:
        raise ValueError("Error: Phone number must be exactly 10 digits.")

    # 1. Acquire password from argument, environment variable, or interactive getpass prompt
    if not password:
        password = os.environ.get("SUPERADMIN_PASSWORD")

    if not password:
        if sys.stdin.isatty():
            p1 = getpass.getpass("Enter Super Admin password: ")
            p2 = getpass.getpass("Confirm Super Admin password: ")
            if p1 != p2:
                print("Error: Passwords do not match.", file=sys.stderr)
                sys.exit(1)
            password = p1
        else:
            raise ValueError("Error: Password not provided. Set SUPERADMIN_PASSWORD environment variable or run interactively.")

    # 2. Strict password strength validation
    validate_password_policy(password)

    db = SessionLocal()
    try:
        # Ensure canonical roles exist
        db.execute(text("""
            INSERT INTO roles (code, name, rank) VALUES
              ('SUPER_ADMIN',  'Super Admin',  5),
              ('BRANCH_ADMIN', 'Branch Admin', 4),
              ('MANAGER',      'Manager',      3),
              ('TEAM_LEADER',  'Team Leader',  2),
              ('CALLER',       'Caller',       1)
            ON CONFLICT (code) DO NOTHING;
        """))
        db.commit()

        # Refuse duplicate initialization if any Super Admin exists
        existing_sa = db.query(User).filter(User.role_code == "SUPER_ADMIN").first()
        if existing_sa:
            err_msg = f"A Super Admin already exists ('{existing_sa.full_name}' - {existing_sa.phone}). Duplicate initialization is strictly refused."
            print(f"Error: {err_msg}", file=sys.stderr)
            raise ValueError(err_msg)

        # Refuse if phone or email already in use
        conflict = db.query(User).filter(
            (User.phone == clean_phone) | (User.email == clean_email)
        ).first()
        if conflict:
            err_msg = f"An account with phone {clean_phone} or email {clean_email} already exists."
            print(f"Error: {err_msg}", file=sys.stderr)
            raise ValueError(err_msg)

        pw_hash = hash_password(password)

        new_sa = User(
            employee_code=employee_code,
            full_name=clean_name,
            phone=clean_phone,
            email=clean_email,
            password_hash=pw_hash,
            role_code="SUPER_ADMIN",
            home_branch_id=None,
            active=True,
            must_change_password=False,
        )
        db.add(new_sa)
        db.flush()

        audit = AuditLog(
            actor_user_id=new_sa.id,
            actor_role="SUPER_ADMIN",
            action="SUPER_ADMIN_INITIALIZED",
            entity_type="USER",
            entity_id=str(new_sa.id),
            after_values={"name": clean_name, "email": clean_email, "phone": clean_phone, "role": "SUPER_ADMIN"},
        )
        db.add(audit)
        db.commit()

        print(f"Super Admin created successfully!")
        print(f"  ID: {new_sa.id}")
        print(f"  Employee Code: {new_sa.employee_code}")
        print(f"  Name: {new_sa.full_name}")
        print(f"  Phone: {new_sa.phone}")
        print(f"  Email: {new_sa.email}")
        print(f"  Role: {new_sa.role_code}")
        return new_sa
    finally:
        db.close()


# Alias for backward-compatibility in tests
initialize_super_admin = create_superadmin


def main():
    parser = argparse.ArgumentParser(description="Create initial Super Admin account for Callers ERP")
    parser.add_argument("--name", default="QA Person 066", help="Full name")
    parser.add_argument("--email", default="qa-contact-060@example.invalid", help="Email address")
    parser.add_argument("--phone", default="7009100026", help="10-digit mobile number")
    parser.add_argument("--code", default="EMP-SA-001", help="Employee Code")

    args = parser.parse_args()
    try:
        create_superadmin(name=args.name, email=args.email, phone=args.phone, employee_code=args.code)
    except Exception as e:
        print(f"Initialization Failed: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
