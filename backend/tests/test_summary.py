from __future__ import annotations

import uuid
from decimal import Decimal
from unittest.mock import patch

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.booking_service import upsert_caller
from app.db import create_db_engine
from app.models import Call, Caller
from app.session_state import CallerSession
from app.summary import build_fallback_summary, estimate_call_cost_usd, finalize_call


def test_estimate_call_cost_usd() -> None:
    cost_with_summary = estimate_call_cost_usd(60.0, used_llm_summary=True)
    cost_without_summary = estimate_call_cost_usd(60.0, used_llm_summary=False)
    assert isinstance(cost_with_summary, Decimal)
    assert cost_with_summary == Decimal("0.019500")
    assert cost_without_summary == Decimal("0.019000")


def test_build_fallback_summary_handles_disconnect_and_appointments() -> None:
    text = build_fallback_summary(
        caller_name="Vishal",
        appointments=[{"display": "Thu Dec 24, 10:00 AM", "provider_name": "Dr. Mehta"}],
        preferences={"preferred_time": "10:00"},
        status="disconnected",
    )
    assert "Vishal" in text
    assert "disconnection" in text
    assert "Thu Dec 24, 10:00 AM" in text
    assert "preferred_time=10:00" in text


def test_finalize_call_uses_fallback_on_llm_error_and_is_idempotent() -> None:
    engine = create_db_engine()
    try:
        with engine.connect():
            pass
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable at DATABASE_URL")

    room_name = f"test-room-{uuid.uuid4().hex[:8]}"
    with Session(engine) as session:
        caller = upsert_caller(session, name="Fallback Tester", phone=f"7770{uuid.uuid4().hex[:6]}")
        state = CallerSession(room_name=room_name)
        state.confirm(caller_id=caller.id, name=caller.name)
        state.record_preference("preferred_time", "14:00")
        state.append_turn("user", "Book me at 2 PM tomorrow.")

        with patch("app.summary.generate_llm_summary", side_effect=RuntimeError("LLM down")):
            first = finalize_call(state, status="disconnected", db_session=session)
            second = finalize_call(state, status="completed", db_session=session)

        assert first["used_llm_summary"] is False
        assert first["status"] == "disconnected"
        assert first["estimated_cost_usd"] > 0
        assert second == {"already_finalized": True}

        row = session.scalar(select(Call).where(Call.room_name == room_name))
        assert row is not None
        assert row.status == "disconnected"
        assert row.summary is not None
        assert "Fallback Tester" in row.summary
        assert row.estimated_cost_usd is not None

        session.rollback()
        # Clean up if caller was only flushed
        session.query(Caller).filter(Caller.id == caller.id).delete()
