# Implementation Plan

## Architecture Overview

```text
Browser (Next.js + LiveKit React)
   │  ├── WebRTC Audio + Data Channel (captions, live tool events) ──► LiveKit Cloud ──► Python Agent (backend/)
   │  └── HTTPS REST (/api/token, /api/calls/[room])                                          │
   └──────────────────────────────────────────────────────────────────────────────────► PostgreSQL 16 (Docker)
```

- **`frontend/`**: Next.js 15+ (App Router, TypeScript, Tailwind CSS, `@livekit/components-react`).
- **`backend/`**: Python 3.12+ (`livekit-agents`, `livekit-plugins-google`, `psycopg` / `SQLAlchemy`, `alembic`, `pytest`).
- **`docker-compose.yml`**: `postgres` (with healthcheck), `backend`, and `frontend`.

---

## Phased Delivery Plan

### Phase 0: Voice Proof of Concept
- Minimal `frontend/` + `backend/` connecting to LiveKit Cloud (`appointment-booking` project) with `gemini-3.8-live`.
- Verify live browser audio, barge-in, and 1 blocking tool call.
- **Decision gate:** Confirm Gemini Live audio + tool-calling reliability (or switch to STT + LLM + TTS fallback early).

### Phase 1: Repository, Docker & CI Foundation
- Set up `frontend/` and `backend/` project structures, `Dockerfile`s, and `docker-compose.yml`.
- Configure GitHub Actions CI (`.github/workflows/ci.yml`): Python `ruff` + `pytest` against Postgres service, Next.js `lint` + `typecheck` + `build`.

### Phase 2: Database Schema & Booking Core (`backend/`)
- Alembic migrations: `callers`, `slots`, `appointments` (partial unique index on `slot_id` where `status = 'booked'`), `calls`.
- Seed script for realistic sample slots over the next 14 days.
- `parsers.py`: Spoken phone parser (`"double three, triple one"` → `"33111"`) + fuzzy date/time & 14-day window validator.
- `booking_service.py`: Atomic `book`, `list_appointments`, `reschedule`, `cancel`, `get_free_slots`, `upsert_caller`.
- `pytest` suite against real PostgreSQL covering concurrency, date window, spoken phones, ownership, and atomic reschedule.

### Phase 3: LiveKit Voice Agent (`backend/`)
- Session-scoped `CallerSession` holding `caller_id` and `identity_confirmed`.
- Blocking tools: `submit_identity`, `confirm_identity`, `get_free_slots`, `book`, `list_appointments`, `reschedule`, `cancel`.
- System prompt enforcing natural confirmation, concise voice responses, and explicit error handling.
- Live tool-event publishing over LiveKit data channel (`running`, `succeeded`, `failed`).

### Phase 4: Next.js Frontend & API Routes (`frontend/`)
- `/api/token`: Mints LiveKit room token + creates/tracks call room.
- `/api/calls/[roomId]`: Returns call summary, DB-verified bookings, preferences, and estimated cost.
- UI: Join/Leave, Mute, Captions toggle, Live Tool Activity panel, and End-of-Call Summary view.

### Phase 5: Failure Handling, Summary & Cost Estimation
- Handle abrupt disconnects (`participant_disconnected` / room close) and tool errors cleanly.
- `summary.py`: LLM summary + preferences + token/audio cost estimate, with deterministic DB-backed fallback if LLM fails.

### Phase 6: Final Polish, Clean-Clone Test & Submission
- Comprehensive `README.md` (setup, architecture, design decisions, tradeoffs, future improvements).
- Clean-clone verification via `docker compose up --build` and `pytest`.
- Record 3–5 minute demo video (booking + rescheduling + live tool feed + summary).
