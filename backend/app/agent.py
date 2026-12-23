import json
import logging
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path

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

_backend_env = Path(__file__).resolve().parents[1] / ".env"
_root_env = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(_backend_env, override=False)
load_dotenv(_root_env, override=False)

logger = logging.getLogger("appointment-agent-poc")
logging.basicConfig(level=logging.INFO)

TOOL_EVENTS_TOPIC = "tool_events"


async def publish_tool_event(
    room: rtc.Room,
    event_id: str,
    tool: str,
    status: str,
    detail: str,
) -> None:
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


class PocAppointmentAgent(Agent):
    def __init__(self, room: rtc.Room) -> None:
        super().__init__(
            instructions=(
                "You are a concise, friendly appointment-booking voice assistant "
                "running a Phase 0 proof of concept. Keep every reply to 1-2 short "
                "sentences. Whenever the caller asks about available times or slots, "
                "always call the ping_slots tool first and read back only the slots "
                "it returns."
            ),
        )
        self._room = room

    @function_tool(
        name="ping_slots",
        description="Look up sample available appointment slots for a requested date.",
    )
    async def ping_slots(
        self,
        context: RunContext,
        date_query: str,
    ) -> dict:
        event_id = str(uuid.uuid4())
        await publish_tool_event(
            self._room,
            event_id,
            "ping_slots",
            "running",
            f"Checking sample slots for '{date_query}'",
        )
        try:
            slots = [
                {"slot_id": "poc-1", "time": "10:00 AM", "label": f"{date_query} 10:00 AM"},
                {"slot_id": "poc-2", "time": "2:30 PM", "label": f"{date_query} 2:30 PM"},
            ]
            await publish_tool_event(
                self._room,
                event_id,
                "ping_slots",
                "succeeded",
                f"Returned {len(slots)} sample slots for '{date_query}'",
            )
            return {"status": "ok", "date_query": date_query, "slots": slots}
        except Exception as exc:  # noqa: BLE001 — tool boundary must return error to LLM
            await publish_tool_event(
                self._room,
                event_id,
                "ping_slots",
                "failed",
                str(exc),
            )
            return {"status": "error", "message": "Could not fetch slots right now."}


server = AgentServer()


@server.rtc_session()
async def entrypoint(ctx: JobContext) -> None:
    model_name = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.8-live")
    logger.info("Starting Phase 0 PoC session in room %s using %s", ctx.room.name, model_name)

    session = AgentSession(
        llm=google.realtime.RealtimeModel(
            model=model_name,
            voice="Puck",
            tool_behavior=types.Behavior.BLOCKING,
        ),
    )

    await session.start(
        agent=PocAppointmentAgent(room=ctx.room),
        room=ctx.room,
    )

    await session.generate_reply(
        instructions="Greet the caller briefly and invite them to test checking available slots for tomorrow."
    )


if __name__ == "__main__":
    cli.run_app(server)
