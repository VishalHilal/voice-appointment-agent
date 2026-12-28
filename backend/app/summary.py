from __future__ import annotations

import logging
import os
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from google import genai
from google.genai import types
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import booking_service
from app.db import get_db
from app.models import Call
from app.session_state import CallerSession

logger = logging.getLogger("appointment-agent.summary")

# Estimated per-minute rates for transparent cost reporting:
# Gemini Live audio (~$0.015/min) + LiveKit WebRTC (~$0.004/min) + summary (~$0.0005/call).
GEMINI_LIVE_USD_PER_MIN = Decimal("0.015")
LIVEKIT_USD_PER_MIN = Decimal("0.004")
SUMMARY_FLAT_USD = Decimal("0.0005")


def estimate_call_cost_usd(
    duration_seconds: float,
    *,
    used_llm_summary: bool = True,
) -> Decimal:
    """Compute a transparent USD cost estimate from call duration."""
    minutes = Decimal(str(max(duration_seconds, 1.0))) / Decimal(60)
    total = minutes * (GEMINI_LIVE_USD_PER_MIN + LIVEKIT_USD_PER_MIN)
    if used_llm_summary:
        total += SUMMARY_FLAT_USD
    return total.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


def build_fallback_summary(
    *,
    caller_name: str | None,
    appointments: list[dict[str, Any]],
    preferences: dict[str, Any],
    status: str,
) -> str:
    """Deterministic DB-backed summary used if LLM summarization fails or transcript is empty."""
    who = caller_name or "Unverified caller"
    if status == "disconnected":
        lead = f"Call with {who} ended due to disconnection."
    else:
        lead = f"Call completed with {who}."

    if appointments:
        formatted = "; ".join(
            f"{a['display']} ({a['provider_name']})" for a in appointments
        )
        appt_part = f" Active appointment(s) on file: {formatted}."
    else:
        appt_part = " No active appointments are currently booked."

    pref_part = ""
    if preferences:
        prefs = ", ".join(f"{k}={v}" for k, v in preferences.items())
        pref_part = f" Preferences noted: {prefs}."

    return f"{lead}{appt_part}{pref_part}"


def generate_llm_summary(
    *,
    transcript: list[dict[str, str]],
    caller_name: str | None,
    appointments: list[dict[str, Any]],
    preferences: dict[str, Any],
) -> str:
    """Summarize the call using Gemini text model; raises if API key missing or call fails."""
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("GOOGLE_API_KEY is not set")

    transcript_text = "\n".join(
        f"{turn['role']}: {turn['text']}" for turn in transcript[-40:]
    )
    if not transcript_text:
        raise ValueError("Transcript is empty")

    prompt = (
        "Write a concise 2-3 sentence summary of this clinic appointment voice call. "
        "Only state appointments that appear in the verified database list below.\n\n"
        f"Caller: {caller_name or 'Unverified'}\n"
        f"Verified Active Appointments: {appointments}\n"
        f"Preferences: {preferences}\n\n"
        f"Transcript:\n{transcript_text}"
    )

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=5000),
    )
    model = os.getenv("GEMINI_SUMMARY_MODEL", "gemini-2.5-flash")
    response = client.models.generate_content(model=model, contents=prompt)
    text = (response.text or "").strip()
    if not text:
        raise ValueError("Empty summary from Gemini")
    return text


def finalize_call(
    state: CallerSession,
    *,
    status: str = "completed",
    db_session: Session | None = None,
) -> dict[str, Any]:
    """Idempotently persist call summary, preferences, and estimated cost to PostgreSQL."""
    if state.finalized:
        return {"already_finalized": True}

    ended_at = datetime.now(UTC)
    duration_seconds = max((ended_at - state.started_at).total_seconds(), 1.0)

    def _persist(session: Session) -> dict[str, Any]:
        appointments: list[dict[str, Any]] = []
        if state.caller_id is not None:
            appointments = booking_service.list_appointments(
                session, caller_id=state.caller_id
            )

        used_llm = False
        try:
            summary_text = generate_llm_summary(
                transcript=state.transcript,
                caller_name=state.caller_name,
                appointments=appointments,
                preferences=state.preferences,
            )
            used_llm = True
        except Exception as exc:  # noqa: BLE001 — fallback summary must handle any LLM/network failure
            logger.warning("Using deterministic fallback summary (%s)", exc)
            summary_text = build_fallback_summary(
                caller_name=state.caller_name,
                appointments=appointments,
                preferences=state.preferences,
                status=status,
            )

        cost = estimate_call_cost_usd(duration_seconds, used_llm_summary=used_llm)

        call = session.scalar(select(Call).where(Call.room_name == state.room_name))
        if call is None:
            call = Call(
                room_name=state.room_name,
                caller_id=state.caller_id,
                started_at=state.started_at,
            )
            session.add(call)

        call.caller_id = state.caller_id or call.caller_id
        call.status = status
        call.ended_at = ended_at
        call.summary = summary_text
        call.preferences = dict(state.preferences)
        call.transcript = list(state.transcript)
        call.estimated_cost_usd = cost
        session.flush()
        state.finalized = True

        return {
            "room_name": state.room_name,
            "status": status,
            "summary": summary_text,
            "estimated_cost_usd": float(cost),
            "used_llm_summary": used_llm,
        }

    if db_session is not None:
        return _persist(db_session)

    with get_db() as session:
        return _persist(session)
