from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from google.genai import types
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    RunContext,
    cli,
    function_tool,
)
from livekit.plugins import google
from sqlalchemy import select

from app import booking_service
from app.db import get_db
from app.models import Call
from app.parsers import parse_date_query, parse_spoken_phone
from app.session_state import CallerSession
from app.summary import finalize_call

# Load backend/.env first, then fall back to root .env if present (keys are never committed).
_backend_env = Path(__file__).resolve().parents[1] / ".env"
_root_env = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(_backend_env, override=False)
load_dotenv(_root_env, override=False)

logger = logging.getLogger("appointment-agent")
logging.basicConfig(level=logging.INFO)

TOOL_EVENTS_TOPIC = "tool_events"

SYSTEM_INSTRUCTIONS = """\
You are a helpful, natural, and concise clinic appointment-booking voice assistant.
Keep spoken responses brief (1-2 short sentences) so the conversation feels natural.

Strict rules:
1. Caller identification comes FIRST before booking, listing, rescheduling, or cancelling:
   - Ask for the caller's full name and phone number.
   - Call `submit_identity` with their name and phone phrase.
   - Repeat the caller's name and the parsed digits back ONE DIGIT AT A TIME (e.g., "3 3 1 1 1") and ask them to confirm.
   - Only after they say yes, call `confirm_identity(confirmed=True)`. If they say no, call `confirm_identity(confirmed=False)` and ask again.
2. Availability ALWAYS comes from the database:
   - Always call `get_free_slots` to check availability. Never invent or guess slots.
   - If `get_free_slots` says `needs_time_clarification` is true (e.g. "at 5"), ask whether they mean morning or evening.
   - If `get_free_slots` returns `OUT_OF_WINDOW`, politely explain we only book from today up to 14 days ahead.
3. Booking, listing, rescheduling, and cancelling:
   - Never claim an appointment is booked, rescheduled, or cancelled unless the tool returns `status: "ok"`.
   - If `book` or `reschedule` returns `SLOT_TAKEN`, apologize briefly and offer the alternative slots returned by the tool.
   - Read back the confirmed date, time, and provider clearly after any booking or change.
"""


async def publish_tool_event(
    room: rtc.Room | None,
    event_id: str,
    tool: str,
    status: str,
    detail: str,
) -> None:
    if room is None:
        return
    payload = json.dumps(
        {
            "id": event_id,
            "tool": tool,
            "status": status,
            "detail": detail,
            "timestamp": datetime.now(UTC).isoformat(),
        }
    ).encode("utf-8")
    try:
        await room.local_participant.publish_data(
            payload,
            reliable=True,
            topic=TOOL_EVENTS_TOPIC,
        )
    except Exception:
        logger.exception("Failed to publish tool event for %s", tool)


def _ensure_call_started(room_name: str) -> None:
    try:
        with get_db() as session:
            existing = session.scalar(select(Call).where(Call.room_name == room_name))
            if existing is None:
                session.add(Call(room_name=room_name, status="active"))
    except Exception:
        logger.exception("Could not record Call start for room %s", room_name)


def _link_call_caller(room_name: str, caller_id: uuid.UUID) -> None:
    with get_db() as session:
        call = session.scalar(select(Call).where(Call.room_name == room_name))
        if call is None:
            session.add(Call(room_name=room_name, caller_id=caller_id, status="active"))
        else:
            call.caller_id = caller_id


class AppointmentAgent(Agent):
    """Voice agent with blocking DB-backed appointment tools."""

    def __init__(self, room: rtc.Room | None, caller_session: CallerSession) -> None:
        super().__init__(instructions=SYSTEM_INSTRUCTIONS)
        self._room = room
        self._state = caller_session

    async def _execute_tool(
        self,
        tool_name: str,
        running_detail: str,
        fn: Callable[[], dict[str, Any]],
    ) -> dict[str, Any]:
        event_id = str(uuid.uuid4())
        self._state.tool_calls_count += 1
        started = time.perf_counter()
        await publish_tool_event(self._room, event_id, tool_name, "running", running_detail)
        try:
            result = fn()
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            ok = result.get("status") == "ok"
            status = "succeeded" if ok else "failed"
            detail = str(result.get("summary_detail") or result.get("message") or status)
            await publish_tool_event(
                self._room,
                event_id,
                tool_name,
                status,
                f"{detail} ({elapsed_ms}ms)",
            )
            return result
        except Exception as exc:
            logger.exception("Tool %s failed unexpectedly", tool_name)
            await publish_tool_event(
                self._room,
                event_id,
                tool_name,
                "failed",
                f"Unexpected error: {exc}",
            )
            return {
                "status": "error",
                "error_code": "INTERNAL_ERROR",
                "message": "Something went wrong while accessing the booking system. Please try again.",
            }

    @function_tool(
        name="submit_identity",
        description=(
            "Parse and stage the caller's name and spoken phone number for readback confirmation."
        ),
    )
    async def submit_identity(
        self,
        context: RunContext,
        name: str,
        phone_phrase: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            clean_name = (name or "").strip()
            if not clean_name:
                return {
                    "status": "error",
                    "error_code": "INVALID_NAME",
                    "message": "Please ask for the caller's name.",
                }
            parsed = parse_spoken_phone(phone_phrase)
            if not parsed.ok or not parsed.digits or not parsed.masked:
                return {
                    "status": "error",
                    "error_code": parsed.error_code or "INVALID_PHONE",
                    "message": parsed.message or "Could not validate the phone number.",
                }
            self._state.set_pending_identity(
                name=clean_name,
                phone_digits=parsed.digits,
                masked=parsed.masked,
            )
            logger.info(
                "Staged caller identity room=%s name=%s phone=%s",
                self._state.room_name,
                clean_name,
                parsed.masked,
            )
            digit_readback = " ".join(parsed.digits)
            return {
                "status": "ok",
                "name": clean_name,
                "digit_readback": digit_readback,
                "masked_phone": parsed.masked,
                "summary_detail": f"Parsed phone {parsed.masked} for {clean_name}",
                "message": (
                    f"Repeat back name '{clean_name}' and digits '{digit_readback}' "
                    "and ask the caller to confirm."
                ),
            }

        return await self._execute_tool(
            "submit_identity",
            f"Validating identity for '{name}'",
            _run,
        )

    @function_tool(
        name="confirm_identity",
        description="Confirm or reject the staged caller name and phone number.",
    )
    async def confirm_identity(
        self,
        context: RunContext,
        confirmed: bool,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            if not confirmed:
                self._state.reset_pending()
                return {
                    "status": "ok",
                    "confirmed": False,
                    "summary_detail": "Caller asked to re-enter details",
                    "message": "Cleared pending identity. Ask the caller for their name and phone again.",
                }

            if not self._state.pending_name or not self._state.pending_phone:
                return {
                    "status": "error",
                    "error_code": "NO_PENDING_IDENTITY",
                    "message": "No name and phone number are staged yet. Ask for them first.",
                }

            with get_db() as session:
                caller = booking_service.upsert_caller(
                    session,
                    name=self._state.pending_name,
                    phone=self._state.pending_phone,
                )
                caller_id = caller.id
                caller_name = caller.name

            self._state.confirm(caller_id=caller_id, name=caller_name)
            _link_call_caller(self._state.room_name, caller_id)
            logger.info(
                "Confirmed caller room=%s caller_id=%s phone=%s",
                self._state.room_name,
                caller_id,
                self._state.pending_phone_masked,
            )
            return {
                "status": "ok",
                "confirmed": True,
                "caller_name": caller_name,
                "summary_detail": f"Verified {caller_name} ({self._state.pending_phone_masked})",
                "message": f"Identity confirmed for {caller_name}. You can now manage their appointments.",
            }

        return await self._execute_tool(
            "confirm_identity",
            "Confirming caller identity",
            _run,
        )

    @function_tool(
        name="get_free_slots",
        description=(
            "Fetch available appointment slots from the database for a date or phrase "
            "(e.g. 'tomorrow', 'next week', 'Dec 28', 'Jan 5 at 10:30 am')."
        ),
    )
    async def get_free_slots(
        self,
        context: RunContext,
        date_query: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            parsed = parse_date_query(date_query)
            if not parsed.ok or parsed.start_date is None or parsed.end_date is None:
                return {
                    "status": "error",
                    "error_code": parsed.error_code or "UNCLEAR_DATE",
                    "message": parsed.message or "Could not understand the requested date.",
                }

            self._state.record_preference("last_date_query", date_query)
            if parsed.preferred_time is not None:
                self._state.record_preference(
                    "preferred_time", parsed.preferred_time.strftime("%H:%M")
                )

            if parsed.needs_time_clarification:
                return {
                    "status": "error",
                    "error_code": "AMBIGUOUS_TIME",
                    "start_date": parsed.start_date.isoformat(),
                    "end_date": parsed.end_date.isoformat(),
                    "message": (
                        "The time is ambiguous (e.g. 5 AM vs 5 PM). "
                        "Ask the caller whether they prefer morning or afternoon/evening."
                    ),
                }

            with get_db() as session:
                slots = booking_service.get_free_slots(
                    session,
                    start_date=parsed.start_date,
                    end_date=parsed.end_date,
                    preferred_time=parsed.preferred_time,
                )

            return {
                "status": "ok",
                "start_date": parsed.start_date.isoformat(),
                "end_date": parsed.end_date.isoformat(),
                "slots": slots,
                "summary_detail": f"Found {len(slots)} open slot(s) for '{date_query}'",
                "message": (
                    f"Found {len(slots)} open slots."
                    if slots
                    else "No free slots found for that date range. Offer to check another day."
                ),
            }

        return await self._execute_tool(
            "get_free_slots",
            f"Checking free slots for '{date_query}'",
            _run,
        )

    def _require_confirmed_caller(self) -> uuid.UUID | None:
        if not self._state.identity_confirmed or self._state.caller_id is None:
            return None
        return self._state.caller_id

    @function_tool(
        name="book",
        description="Book an available appointment slot by its slot_id for the verified caller.",
    )
    async def book(
        self,
        context: RunContext,
        slot_id: str,
        notes: str = "",
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            caller_id = self._require_confirmed_caller()
            if caller_id is None:
                return {
                    "status": "error",
                    "error_code": "IDENTITY_REQUIRED",
                    "message": "Verify the caller's name and phone number first.",
                }
            try:
                parsed_slot_id = uuid.UUID(slot_id)
            except ValueError:
                return {
                    "status": "error",
                    "error_code": "INVALID_SLOT_ID",
                    "message": "Invalid slot_id. Fetch slots again using get_free_slots.",
                }

            clean_notes = notes.strip() or None
            if clean_notes:
                self._state.record_preference("notes", clean_notes)

            with get_db() as session:
                res = booking_service.book_appointment(
                    session,
                    caller_id=caller_id,
                    slot_id=parsed_slot_id,
                    notes=clean_notes,
                )

            if not res.ok:
                return {
                    "status": "error",
                    "error_code": res.error_code,
                    "message": res.message,
                    "alternatives": res.alternatives,
                }

            assert res.appointment is not None
            return {
                "status": "ok",
                "appointment": res.appointment,
                "summary_detail": f"Booked {res.appointment['display']}",
                "message": f"Booked appointment for {res.appointment['display']}.",
            }

        return await self._execute_tool("book", f"Booking slot {slot_id}", _run)

    @function_tool(
        name="list_appointments",
        description="List all active upcoming appointments for the verified caller.",
    )
    async def list_appointments(self, context: RunContext) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            caller_id = self._require_confirmed_caller()
            if caller_id is None:
                return {
                    "status": "error",
                    "error_code": "IDENTITY_REQUIRED",
                    "message": "Verify the caller's name and phone number first.",
                }

            with get_db() as session:
                appts = booking_service.list_appointments(session, caller_id=caller_id)

            return {
                "status": "ok",
                "appointments": appts,
                "summary_detail": f"Found {len(appts)} active appointment(s)",
                "message": (
                    f"Caller has {len(appts)} active appointment(s)."
                    if appts
                    else "Caller has no active appointments."
                ),
            }

        return await self._execute_tool(
            "list_appointments",
            "Fetching caller's appointments",
            _run,
        )

    @function_tool(
        name="reschedule",
        description="Reschedule one of the verified caller's appointments to a new slot_id.",
    )
    async def reschedule(
        self,
        context: RunContext,
        appointment_id: str,
        new_slot_id: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            caller_id = self._require_confirmed_caller()
            if caller_id is None:
                return {
                    "status": "error",
                    "error_code": "IDENTITY_REQUIRED",
                    "message": "Verify the caller's name and phone number first.",
                }
            try:
                appt_uuid = uuid.UUID(appointment_id)
                slot_uuid = uuid.UUID(new_slot_id)
            except ValueError:
                return {
                    "status": "error",
                    "error_code": "INVALID_ID",
                    "message": "Invalid appointment_id or new_slot_id.",
                }

            with get_db() as session:
                res = booking_service.reschedule_appointment(
                    session,
                    caller_id=caller_id,
                    appointment_id=appt_uuid,
                    new_slot_id=slot_uuid,
                )

            if not res.ok:
                return {
                    "status": "error",
                    "error_code": res.error_code,
                    "message": res.message,
                    "alternatives": res.alternatives,
                }

            assert res.appointment is not None
            return {
                "status": "ok",
                "appointment": res.appointment,
                "summary_detail": f"Rescheduled to {res.appointment['display']}",
                "message": f"Rescheduled appointment to {res.appointment['display']}.",
            }

        return await self._execute_tool(
            "reschedule",
            f"Rescheduling appointment {appointment_id}",
            _run,
        )

    @function_tool(
        name="cancel",
        description="Cancel one of the verified caller's appointments by appointment_id.",
    )
    async def cancel(
        self,
        context: RunContext,
        appointment_id: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            caller_id = self._require_confirmed_caller()
            if caller_id is None:
                return {
                    "status": "error",
                    "error_code": "IDENTITY_REQUIRED",
                    "message": "Verify the caller's name and phone number first.",
                }
            try:
                appt_uuid = uuid.UUID(appointment_id)
            except ValueError:
                return {
                    "status": "error",
                    "error_code": "INVALID_ID",
                    "message": "Invalid appointment_id.",
                }

            with get_db() as session:
                res = booking_service.cancel_appointment(
                    session,
                    caller_id=caller_id,
                    appointment_id=appt_uuid,
                )

            if not res.ok:
                return {
                    "status": "error",
                    "error_code": res.error_code,
                    "message": res.message,
                }

            return {
                "status": "ok",
                "appointment": res.appointment,
                "summary_detail": "Cancelled appointment",
                "message": "Your appointment has been cancelled.",
            }

        return await self._execute_tool(
            "cancel",
            f"Cancelling appointment {appointment_id}",
            _run,
        )


server = AgentServer()


@server.rtc_session()
async def entrypoint(ctx: JobContext) -> None:
    model_name = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.8-live")
    caller_session = CallerSession(room_name=ctx.room.name)
    _ensure_call_started(ctx.room.name)

    logger.info("Starting appointment agent in room %s using %s", ctx.room.name, model_name)

    session = AgentSession(
        llm=google.realtime.RealtimeModel(
            model=model_name,
            voice="Puck",
            tool_behavior=types.Behavior.BLOCKING,
        ),
    )

    @session.on("conversation_item_added")
    def _on_conversation_item(event: Any) -> None:
        try:
            item = getattr(event, "item", None)
            role = str(getattr(item, "role", "unknown"))
            text_content = getattr(item, "text_content", None)
            if callable(text_content):
                text = text_content() or ""
            else:
                text = str(getattr(item, "content", "") or "")
            caller_session.append_turn(role, text)
        except Exception:
            logger.debug("Could not capture conversation item", exc_info=True)

    disconnect_reason = {"status": "completed"}
    call_ended = asyncio.Event()
    finalize_lock = asyncio.Lock()

    async def _finalize_once(reason: str) -> None:
        async with finalize_lock:
            if not caller_session.finalized:
                logger.info("Finalizing call room=%s status=%s", ctx.room.name, reason)
                await asyncio.to_thread(finalize_call, caller_session, status=reason)

    @ctx.room.on("participant_disconnected")
    def _on_participant_disconnected(_participant: rtc.RemoteParticipant) -> None:
        disconnect_reason["status"] = "disconnected"
        call_ended.set()

    @session.on("close")
    def _on_session_close(_event: Any) -> None:
        call_ended.set()

    async def _on_shutdown(_reason: str = "") -> None:
        call_ended.set()
        await _finalize_once(disconnect_reason["status"])

    ctx.add_shutdown_callback(_on_shutdown)

    await session.start(
        agent=AppointmentAgent(room=ctx.room, caller_session=caller_session),
        room=ctx.room,
    )

    await session.generate_reply(
        instructions=(
            "Greet the caller warmly in one short sentence and ask for their full name "
            "and phone number so you can help with their appointment."
        )
    )

    # Keep entrypoint alive until the caller leaves or the session closes,
    # then await finalization so the summary is guaranteed to flush to PostgreSQL.
    await call_ended.wait()
    await _finalize_once(disconnect_reason["status"])


if __name__ == "__main__":
    cli.run_app(server)
