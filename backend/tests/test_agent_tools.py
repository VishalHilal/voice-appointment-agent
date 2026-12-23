from __future__ import annotations

import asyncio
import uuid
from unittest.mock import MagicMock

from app.agent import AppointmentAgent
from app.session_state import CallerSession


def test_identity_gate_blocks_booking_tools_before_confirmation() -> None:
    state = CallerSession(room_name="room-test-gate")
    agent = AppointmentAgent(room=None, caller_session=state)
    ctx = MagicMock()

    res = asyncio.run(agent.book(ctx, slot_id=str(uuid.uuid4())))
    assert res["status"] == "error"
    assert res["error_code"] == "IDENTITY_REQUIRED"

    res_list = asyncio.run(agent.list_appointments(ctx))
    assert res_list["status"] == "error"
    assert res_list["error_code"] == "IDENTITY_REQUIRED"


def test_submit_identity_stages_spoken_digits_and_masks_phone() -> None:
    state = CallerSession(room_name="room-test-id")
    agent = AppointmentAgent(room=None, caller_session=state)
    ctx = MagicMock()

    res = asyncio.run(agent.submit_identity(ctx, name="Vishal", phone_phrase="Double three, triple one"))
    assert res["status"] == "ok"
    assert res["digit_readback"] == "3 3 1 1 1"
    assert res["masked_phone"] == "*3111"
    assert state.pending_phone == "33111"
    assert state.identity_confirmed is False
    assert state.caller_id is None


def test_get_free_slots_rejects_out_of_window_and_flags_ambiguous_time() -> None:
    state = CallerSession(room_name="room-test-slots")
    agent = AppointmentAgent(room=None, caller_session=state)
    ctx = MagicMock()

    past = asyncio.run(agent.get_free_slots(ctx, date_query="yesterday"))
    assert past["status"] == "error"
    assert past["error_code"] == "OUT_OF_WINDOW"

    ambig = asyncio.run(agent.get_free_slots(ctx, date_query="at 5"))
    assert ambig["status"] == "error"
    assert ambig["error_code"] == "AMBIGUOUS_TIME"
