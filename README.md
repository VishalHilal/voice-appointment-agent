# AI Appointment-Booking Voice Agent

A browser-based AI voice agent that lets callers **book, view, reschedule, and cancel** clinic appointments through natural speech, stream live tool activity in real time, and receive a persisted call summary with estimated cost when the call ends.

---

## Architecture

```text
Browser (Next.js + LiveKit React)
  ├── WebRTC Audio + Data Channel (live captions, tool_events) ──► LiveKit Cloud ──► Python Agent (backend/)
  └── HTTPS REST (/api/token, /api/calls/[roomName], /api/health)                        │
        └─────────────────────────────────────────────────────────────────────────► PostgreSQL 16 (Docker)
```

| Layer | Technology | Responsibility |
|---|---|---|
| **Frontend** | Next.js 16, TypeScript, Tailwind CSS, `@livekit/components-react` | Join/Leave call, Mute/Unmute mic, Live Captions toggle, real-time Tool Activity feed, End-of-Call Summary view |
| **Web API** | Next.js Route Handlers (`pg`) | Mints LiveKit room tokens (`/api/token`), health check (`/api/health`), fetches persisted summaries + DB-verified bookings (`/api/calls/[roomName]`) |
| **Voice Agent** | Python 3.12, `livekit-agents`, `livekit-plugins-google` (`gemini-3.8-live`) | Speech-to-speech conversation with barge-in and **blocking** DB-backed tools |
| **Database** | PostgreSQL 16, SQLAlchemy 2, Alembic | `callers`, `slots`, `appointments` (partial unique index), and `calls` |

---

## Quick Start (Local Development)

### Prerequisites
- Docker Desktop (for PostgreSQL 16)
- Node.js 22+ & npm
- Python 3.12+ & [`uv`](https://docs.astral.sh/uv/)
- A **LiveKit Cloud** project (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`)
- A **Google AI Studio** API key (`GOOGLE_API_KEY`)

### 1. Configure Environment
```bash
cp .env.example .env
cp .env.example backend/.env
cp .env.example frontend/.env
```
Fill in `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `GOOGLE_API_KEY` in `backend/.env` (and the LiveKit + `DATABASE_URL` values in `frontend/.env`).
> **Note:** If you already have a local PostgreSQL running on port `5432`, set `POSTGRES_PORT=5433` in root `.env` and use port `5433` in `DATABASE_URL`.

### 2. Start PostgreSQL, Migrate & Seed Sample Slots
```bash
docker compose up -d postgres
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.seed
cd ..
```

### 3. Run the Python Voice Agent & Next.js Frontend
**Terminal 1 — Python Agent:**
```bash
cd backend
uv run python -m app.agent dev
```

**Terminal 2 — Next.js App:**
```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Join Call**.

---

## Full-Stack Docker Compose (One Command)
```bash
docker compose up --build
```
The `backend` container automatically waits for PostgreSQL to be healthy, runs `alembic upgrade head`, seeds the 14-day sample slots idempotently (`python -m app.seed`), and starts the LiveKit voice agent alongside the Next.js frontend at [http://localhost:3000](http://localhost:3000).

---

## Automated Tests (No Live Call Required)
All booking, concurrency, ownership, date/phone parsing, agent-tool gate, and summary fallback tests run via `pytest` against PostgreSQL:

```bash
docker compose up -d postgres
cd backend
uv run alembic upgrade head
uv run ruff check .
uv run pytest -v
```

Frontend checks:
```bash
cd frontend
npx next typegen
npx tsc --noEmit
npm run lint
npm run build
```

---

## Main Design Decisions
1. **No LLM-invented availability or ownership:** All slots come from PostgreSQL (`get_free_slots`). After caller verification (`submit_identity` → digit-by-digit readback → `confirm_identity`), `caller_id` is stored strictly in server-side `CallerSession` and never accepted as an LLM tool parameter.
2. **DB-enforced concurrency safety:** `appointments` uses a partial unique index `UNIQUE (slot_id) WHERE status = 'booked'`. Simultaneous bookings for the same slot let one succeed and return `SLOT_TAKEN` with alternative slots to the second caller.
3. **Atomic rescheduling:** `reschedule_appointment` executes inside a database savepoint (`begin_nested()`), so a conflict on the target slot keeps the original booking intact.
4. **Deterministic input parsers:** `backend/app/parsers.py` parses spoken phone phrases (`"Double three, triple one"` → `"33111"`), resolves fuzzy dates (`"next week"`, `"at 5"`, `"10/26"`, year boundaries), and enforces the `[today, today + 14 days]` window in `BOOKING_TIMEZONE`.
5. **Blocking tools (`types.Behavior.BLOCKING`):** Prevents Gemini Live from claiming a booking succeeded before the DB transaction commits.
6. **Resilient call close & cost estimate:** On disconnect or summary LLM failure, `finalize_call` idempotently writes a deterministic DB-backed summary and duration-based USD cost estimate.

---

## Open-Source Starting Points & Changes
- Bootstrapped with **`create-next-app`** (Next.js App Router + TypeScript + Tailwind) and **`uv init`**; all call UI (`CallPanel`, `CallSummaryView`), API routes (`/api/token`, `/api/calls/[roomName]`, `/api/health`), PostgreSQL schema/migrations/seed, parsers, booking service, LiveKit agent tools, and summary/cost pipeline were written specifically for this assessment.

---

## What I Would Improve With More Time
- **Real caller authentication:** Replace name + phone readback with SMS/WhatsApp OTP verification.
- **LiveKit Agent Simulations in CI:** Add automated multi-turn audio/text simulation scenarios (`lk agent simulate`) alongside `pytest`.
- **Calendar & multi-provider sync:** Add Google Calendar / clinic EHR webhook sync and per-provider working hours.
- **Production observability:** Export OpenTelemetry traces and per-turn voice latency histograms (`time-to-first-audio`).
