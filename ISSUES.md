# GitHub Issues Plan

> Each issue maps 1:1 to a row in [TRACKER.md](./TRACKER.md) and follows the workflow:
> **1 Issue → 1 Branch (`feat/issue-<n>-<slug>`) → 1 PR (`Closes #n`) → CI Green → Merge to `main`**

---

## Issue #1 — Repo Initialization, Planning Docs & Env Template
- **Phase:** 0
- **Labels:** `chore`, `documentation`
- **Branch:** `main` (initial commit)
- **Description:** Initialize Git repository, `.gitignore`, `.env.example`, `REQUIREMENTS.md`, `IMPLEMENTATION_PLAN.md`, `ISSUES.md`, and `TRACKER.md`.
- **Acceptance Criteria:**
  - [x] `.gitignore` excludes `.env*`, `node_modules`, `.venv`, `__pycache__`, `.next`.
  - [x] `.env.example` documents all required keys without real secrets.
  - [x] `REQUIREMENTS.md`, `IMPLEMENTATION_PLAN.md`, `ISSUES.md`, and `TRACKER.md` are committed on `main`.

---

## Issue #2 — Voice Proof of Concept (LiveKit + Gemini Live + 1 Blocking Tool)
- **Phase:** 0 (Decision Gate)
- **Labels:** `poc`, `voice`, `backend`, `frontend`
- **Branch:** `feat/issue-2-voice-poc`
- **Description:** Build a minimal end-to-end browser voice call using Next.js (`frontend/`) and Python LiveKit Agent (`backend/`) with `gemini-3.8-live` and one blocking dummy tool (`ping_slots`).
- **Acceptance Criteria:**
  - [ ] Browser joins a LiveKit room and talks to the Python agent with live audio.
  - [ ] Caller can interrupt the agent mid-sentence (barge-in works).
  - [ ] Agent invokes a `BLOCKING` tool and waits for the result before speaking.
  - [ ] **Decision Gate:** Confirm `gemini-3.8-live` audio + tool calling is reliable; otherwise switch to STT + LLM + TTS pipeline before Phase 3.

---

## Issue #3 — Dockerfiles, Docker Compose & GitHub Actions CI
- **Phase:** 1
- **Labels:** `infra`, `ci/cd`, `docker`
- **Branch:** `feat/issue-3-docker-ci`
- **Description:** Add `frontend/Dockerfile`, `backend/Dockerfile`, root `docker-compose.yml` (PostgreSQL 16 + healthcheck + `backend` + `frontend`), and `.github/workflows/ci.yml`.
- **Acceptance Criteria:**
  - [ ] `docker compose up -d postgres` starts PostgreSQL 16 cleanly with a healthcheck.
  - [ ] `frontend/Dockerfile` and `backend/Dockerfile` build cleanly.
  - [ ] GitHub Actions CI runs Python lint (`ruff`), `pytest` against a Postgres service container, and Next.js lint/typecheck/build on every PR.

---

## Issue #4 — PostgreSQL Schema, Alembic Migrations & Sample Slot Seed
- **Phase:** 2
- **Labels:** `database`, `backend`
- **Branch:** `feat/issue-4-db-schema`
- **Description:** Create Alembic migrations for `callers`, `slots`, `appointments`, and `calls`, plus an idempotent seed script generating sample slots for the next 14 days.
- **Acceptance Criteria:**
  - [ ] `appointments` has a partial unique index `UNIQUE (slot_id) WHERE status = 'booked'`.
  - [ ] `calls` stores `room_name`, `caller_id`, `started_at`, `ended_at`, `summary`, `preferences`, `estimated_cost_usd`, and `status`.
  - [ ] `alembic upgrade head` and `python -m app.seed` run idempotently against Docker Postgres.

---

## Issue #11 — Spoken Phone & Fuzzy Date / 14-Day Window Parsers
- **Phase:** 2
- **Labels:** `backend`, `testing`
- **Branch:** `feat/issue-11-parsers`
- **Description:** Implement deterministic Python parsers for spoken phone phrases (`"double three, triple one"` → `"33111"`) and unclear/relative dates (`"next week"`, `"at 5"`, `"10/26"`), enforcing `[today, today + 14 days]` in `BOOKING_TIMEZONE`.
- **Acceptance Criteria:**
  - [ ] Spoken phone parser handles `double`, `triple`, `oh`/`zero`, spaces, and rejects invalid lengths.
  - [ ] Date parser resolves relative dates, handles year boundaries, and rejects past dates or dates `> 14` days ahead with `OUT_OF_WINDOW`.
  - [ ] Unit tests cover all edge cases without needing a live call.

---

## Issue #5 — Booking Service (Book, List, Reschedule, Cancel & Ownership)
- **Phase:** 2
- **Labels:** `backend`, `database`, `testing`
- **Branch:** `feat/issue-5-booking-core`
- **Description:** Implement `booking_service.py` with atomic DB transactions for `upsert_caller`, `get_free_slots`, `book_appointment`, `list_appointments`, `reschedule_appointment`, and `cancel_appointment`.
- **Acceptance Criteria:**
  - [ ] Concurrent `book_appointment` calls for the same `slot_id`: exactly 1 succeeds, the other returns `SLOT_TAKEN` with alternative free slots.
  - [ ] `reschedule_appointment` runs in a single transaction; if the new slot is taken, the original booking remains intact.
  - [ ] Ownership is enforced by `caller_id` on every read/mutate operation (`UNAUTHORIZED` / `NOT_FOUND` for other callers' bookings).
  - [ ] `pytest` integration tests run against real PostgreSQL and pass in CI.

---

## Issue #6 — Python LiveKit Voice Agent & Blocking Tools
- **Phase:** 3
- **Labels:** `agent`, `voice`, `backend`
- **Branch:** `feat/issue-6-voice-agent`
- **Description:** Build the full LiveKit voice agent with session-scoped `CallerSession` (`caller_id`, `identity_confirmed`), blocking tools (`submit_identity`, `confirm_identity`, `get_free_slots`, `book`, `list_appointments`, `reschedule`, `cancel`), masked phone logging, and live tool-event publishing over the LiveKit data channel.
- **Acceptance Criteria:**
  - [ ] Agent asks for name + phone, reads back digit-by-digit, and requires confirmation before unlocking appointment tools.
  - [ ] Appointment tools never accept `caller_id` or `phone` from the LLM.
  - [ ] Every tool invocation publishes `{ id, tool, status: "running" | "succeeded" | "failed", detail, timestamp }` to the room data channel.
  - [ ] Phone numbers are masked in logs (e.g., `***1234`).

---

## Issue #7 — Next.js API Routes (`/api/token`, `/api/calls/[id]`, `/api/health`)
- **Phase:** 4
- **Labels:** `frontend`, `api`
- **Branch:** `feat/issue-7-nextjs-api`
- **Description:** Implement Next.js route handlers to mint LiveKit room tokens, create initial `calls` rows, and return persisted call summaries + DB-verified bookings + estimated cost.
- **Acceptance Criteria:**
  - [ ] `POST /api/token` returns `{ token, serverUrl, roomName }` with server-side `LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET`.
  - [ ] `GET /api/calls/[roomName]` returns call metadata, summary, preferences, estimated cost, and DB-verified appointments.
  - [ ] `GET /api/health` verifies DB connectivity.

---

## Issue #8 — Next.js Voice Call UI, Live Captions, Tool Feed & Summary Screen
- **Phase:** 4
- **Labels:** `frontend`, `ui`
- **Branch:** `feat/issue-8-nextjs-ui`
- **Description:** Build the browser call experience: Join/Leave call, Mute/Unmute mic, Live Captions toggle, real-time Tool Activity panel, and End-of-Call Summary view.
- **Acceptance Criteria:**
  - [ ] Caller can join/leave a call, mute/unmute mic, and toggle live captions on/off.
  - [ ] Live tool activity panel updates in real time as `running`, `succeeded`, or `failed`.
  - [ ] When the call ends, the UI polls/fetches `/api/calls/[roomName]` and renders the summary, appointments, preferences, and estimated cost.

---

## Issue #9 — Disconnect Handling, Summary Fallback & Cost Estimator
- **Phase:** 5
- **Labels:** `reliability`, `backend`
- **Branch:** `feat/issue-9-resilience`
- **Description:** Handle abrupt caller disconnects, tool failures, and summary LLM failures cleanly; compute estimated call cost from session duration / token usage.
- **Acceptance Criteria:**
  - [ ] On `participant_disconnected` or session close, call record is finalized idempotently without corrupting saved bookings.
  - [ ] If Gemini summary generation fails or times out, a deterministic DB-backed summary is saved and returned.
  - [ ] Estimated cost (USD) is calculated and stored on the `calls` row.

---

## Issue #10 — README, Clean-Clone Docker Verification & Demo Recording
- **Phase:** 6
- **Labels:** `documentation`, `release`
- **Branch:** `feat/issue-10-docs-release`
- **Description:** Write `README.md` (setup, architecture, design decisions, measured latency, limitations, future improvements), verify a clean-clone `docker compose up --build` + `pytest`, and record the 3–5 minute demo video.
- **Acceptance Criteria:**
  - [ ] `README.md` covers all required assessment sections clearly.
  - [ ] Clean-clone test passes (`docker compose up --build`, migrations, seed, `pytest`).
  - [ ] 3–5 minute screen recording demonstrates booking + rescheduling + live tool activity + end-of-call summary.
