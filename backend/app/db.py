from __future__ import annotations

import os
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

_backend_env = Path(__file__).resolve().parents[1] / ".env"
_root_env = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(_backend_env, override=False)
load_dotenv(_root_env, override=False)

DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/appointments"


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


def get_database_url(raw_url: str | None = None) -> str:
    """Return a SQLAlchemy-compatible psycopg v3 PostgreSQL URL."""
    url = raw_url or os.getenv("DATABASE_URL") or DEFAULT_DATABASE_URL
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def create_db_engine(raw_url: str | None = None) -> Engine:
    return create_engine(get_database_url(raw_url), pool_pre_ping=True, future=True)


engine = create_db_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


@contextmanager
def get_db() -> Generator[Session, None, None]:
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
