from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any


@dataclass
class CallerSession:
    """Server-side session state for a single LiveKit voice call.

    `caller_id` is stored strictly in this server object and is never accepted
    as a parameter from the LLM.
    """

    room_name: str
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    pending_name: str | None = None
    pending_phone: str | None = None
    pending_phone_masked: str | None = None
    caller_id: uuid.UUID | None = None
    caller_name: str | None = None
    identity_confirmed: bool = False
    preferences: dict[str, Any] = field(default_factory=dict)
    transcript: list[dict[str, str]] = field(default_factory=list)
    tool_calls_count: int = 0
    finalized: bool = False

    def set_pending_identity(self, *, name: str, phone_digits: str, masked: str) -> None:
        self.pending_name = name.strip()
        self.pending_phone = phone_digits
        self.pending_phone_masked = masked
        self.identity_confirmed = False
        self.caller_id = None

    def confirm(self, *, caller_id: uuid.UUID, name: str) -> None:
        self.caller_id = caller_id
        self.caller_name = name
        self.identity_confirmed = True

    def reset_pending(self) -> None:
        self.pending_name = None
        self.pending_phone = None
        self.pending_phone_masked = None
        self.identity_confirmed = False
        self.caller_id = None

    def record_preference(self, key: str, value: Any) -> None:
        if value is not None:
            self.preferences[key] = value

    def append_turn(self, role: str, text: str) -> None:
        clean = text.strip()
        if clean:
            self.transcript.append({"role": role, "text": clean})
