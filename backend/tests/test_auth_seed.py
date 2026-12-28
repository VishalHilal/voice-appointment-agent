from __future__ import annotations

import hashlib

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db import create_db_engine
from app.models import User
from app.seed import hash_password, seed_demo_users


def test_scrypt_hash_format_and_verification() -> None:
    hashed = hash_password("CallerDemo123!")
    parts = hashed.split("$")
    assert len(parts) == 3
    assert parts[0] == "scrypt"
    salt = bytes.fromhex(parts[1])
    expected = bytes.fromhex(parts[2])
    derived = hashlib.scrypt(b"CallerDemo123!", salt=salt, n=16384, r=8, p=1, dklen=32)
    assert derived == expected


def test_seed_demo_users_is_idempotent() -> None:
    engine = create_db_engine()
    try:
        with engine.connect():
            pass
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable at DATABASE_URL")

    with Session(engine) as session:
        seed_demo_users(session)
        session.commit()
        second = seed_demo_users(session)
        session.commit()
        assert second == 0

        caller = session.scalar(select(User).where(User.email == "caller@clinic.demo"))
        admin = session.scalar(select(User).where(User.email == "admin@clinic.demo"))
        assert caller is not None and caller.role == "CALLER" and caller.caller_id is not None
        assert admin is not None and admin.role == "ADMIN" and admin.caller_id is not None
