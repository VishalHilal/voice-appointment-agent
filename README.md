<div align="center">

<img src="frontend/public/logo.svg" alt="Clinic Voice Desk logo" width="120" />

# Clinic Voice Desk

**Real-time browser voice agent for booking, viewing, rescheduling, and cancelling clinic appointments—backed by PostgreSQL, LiveKit, and Gemini Live.**

[![CI](https://img.shields.io/github/actions/workflow/status/VishalHilal/voice-appointment-agent/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/VishalHilal/voice-appointment-agent/actions)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12+-3776AB?style=flat-square&logo=python&logoColor=white)
![LiveKit](https://img.shields.io/badge/LiveKit-Agents-000000?style=flat-square)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)

[Features](#-features) ·
[Edge Cases Handled](#-edge-cases-handled) ·
[Architecture](#-architecture) ·
[Quickstart](#-quickstart) ·
[Testing](#-testing) ·
[Design Decisions](#-design-decisions) ·
[Roadmap](#-roadmap)

</div>

---

## ✨ Features

| | Feature | What it does |
| :-: | :--- | :--- |
| 🎙️ | **Browser Voice Call & Barge-In** | Join/leave calls, mute/unmute mic, toggle live captions, and interrupt the agent mid-sentence naturally over WebRTC. |
| 🪪 | **Spoken Identity Verification** | Collects caller name and spoken phone phrases (*"double three, triple one"* → `33111`), reads digits back one-by-one, and requires confirmation before unlocking appointment tools. |
| 📅 | **DB-Backed Slot Lookup** | Fetches open 30-minute clinic slots strictly from PostgreSQL (`get_free_slots`)—availability is never guessed or invented by the LLM. |
| ⚡ | **Live Tool Activity Feed** | Streams every tool call (`running` → `succeeded` / `failed` + latency) to the browser UI in real time over LiveKit data channels. |
| 📝 | **End-of-Call Summary & Cost** | Generates and persists a call summary, DB-verified active appointments, caller preferences, and an estimated USD call cost—with a deterministic DB fallback if the summary LLM fails. |
| 🔐 | **Auth, RBAC & User Portal** | Email/password Sign Up & Sign In (HTTP-only signed JWT cookies), `CALLER` / `ADMIN` roles, manual `/appointments` booking/rescheduling/cancelling, and isolated `/history` call logs. |
| 🛠️ | **Admin Portal, Rate Limiting & Audit Logs** | `/admin` slot management (create/enable/disable slots), immutable `audit_logs` for auth & booking mutations, and sliding-window rate limiting (`429`) on `/api/token` & `/api/auth/*`. |

---

## 👤 Demo Accounts (Seeded Automatically)

Run `python -m app.seed` (or `docker compose up --build`) to seed sample slots and two test accounts, or click **Demo Caller** / **Demo Admin** on `/login`:

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| `CALLER` | `caller@clinic.demo` | `CallerDemo123!` | Voice Desk, own `/appointments` (book/reschedule/cancel), isolated `/history` |
| `ADMIN` | `admin@clinic.demo` | `AdminDemo123!` | All `CALLER` features + toggle to view all clinic bookings & call logs |

---

## 🛡️ Edge Cases Handled

| Case | How the backend handles it |
| :--- | :--- |
| **Slot already taken (concurrency)** | PostgreSQL partial unique index `uq_appointments_active_slot` (`UNIQUE (slot_id) WHERE status = 'booked'`) guarantees at most one winner; the second caller receives `SLOT_TAKEN` plus up to 3 alternative free slots. |
| **Unclear dates, times & 14-day window** | `parsers.py` resolves `"today"`, `"tomorrow"`, `"next week"`, `"at 5"` (flags AM/PM clarification), `"10/26"`, and year boundaries, while rejecting past dates and dates `> 14` days ahead (`OUT_OF_WINDOW`). |
| **Spoken phone numbers** | `parse_spoken_phone` converts phrases like `"Double three, triple one"` → `"33111"`, validates length, and masks digits (`*3111`) in application logs. |
| **Other people's bookings** | `caller_id` is stored strictly in server-side `CallerSession` after confirmation and is **never** accepted as an LLM tool parameter. Ownership checks return `UNAUTHORIZED` on mismatch. |
| **Failures & abrupt disconnects** | `reschedule_appointment` runs inside an atomic savepoint; `finalize_call` is idempotent on `participant_disconnected` and falls back to a deterministic DB summary if Gemini summarization fails. |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    B["Browser (Next.js 16 + LiveKit React)"]
    LK["LiveKit Cloud (WebRTC Audio + Data Channel)"]
    AG["Python Agent (LiveKit Agents + Gemini 3.8 Live)"]
    API["Next.js API (/api/token, /api/calls/[roomName], /api/health)"]
    DB[("PostgreSQL 16 (callers, slots, appointments, calls)")]

    B <-->|WebRTC Audio & tool_events| LK
    LK <-->|AgentSession + BLOCKING tools| AG
    B -->|HTTPS| API
    API -->|pg Pool| DB
    AG -->|SQLAlchemy + psycopg| DB
```

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend & Web API** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, `@livekit/components-react`, `livekit-server-sdk`, `pg` |
| **Voice Agent & Core** | Python 3.12+, `uv`, `livekit-agents`, `livekit-plugins-google` (`gemini-3.8-live`), `google-genai`, SQLAlchemy 2, Alembic, `psycopg`, Ruff, Pytest |
| **Infrastructure & CI** | PostgreSQL 16 (Docker), multi-stage Dockerfiles, Docker Compose, GitHub Actions CI |

---

## 🚀 Quickstart

### Prerequisites
- Docker Desktop
- A **LiveKit Cloud** project (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`)
- A **Google AI Studio** API key (`GOOGLE_API_KEY`)

### Option A: One-Command Docker Compose (Recommended)

```bash
git clone https://github.com/VishalHilal/voice-appointment-agent.git
cd voice-appointment-agent

cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# Add LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and GOOGLE_API_KEY

docker compose up --build
```

The `backend` container waits for `postgres` to be healthy, automatically runs `alembic upgrade head`, seeds 14 days of sample clinic slots (`python -m app.seed`), and starts the voice agent alongside the Next.js app at **http://localhost:3000**.

<details>
<summary><b>Option B: Local Development (Hot Reload)</b></summary>

<br />

> **Windows note:** If a local PostgreSQL already uses port `5432`, set `POSTGRES_PORT=5433` in root `.env` and use port `5433` in `DATABASE_URL`. For the voice worker on Windows, running `docker compose up --build backend` avoids a known `livekit==1.2.1` `soxr-sys` assertion in `livekit_ffi.dll`.

**1. Start PostgreSQL, migrate & seed:**
```bash
docker compose up -d postgres
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.seed
cd ..
```

**2. Run Python Voice Agent:**
```bash
cd backend
uv run python -m app.agent dev
```

**3. Run Next.js Frontend:**
```bash
cd frontend
npm ci
npm run dev
```

</details>

---

## 🧪 Testing

All booking, concurrency, ownership, date/phone parsing, agent tool-gate, and summary fallback tests run **without a live voice call** against PostgreSQL 16 (and run automatically on every PR in [GitHub Actions CI](.github/workflows/ci.yml)):

```bash
# Backend lint & tests
docker compose up -d postgres
cd backend
uv run alembic upgrade head
uv run ruff check .
uv run pytest -v
cd ..

# Frontend typecheck, lint & build
cd frontend
npx next typegen
npx tsc --noEmit
npm run lint
npm run build
```

| Test Suite | Coverage |
| :--- | :--- |
| `tests/test_schema.py` | DB URL normalization, year-boundary slot seeding, idempotency, partial unique index |
| `tests/test_parsers.py` | Spoken phone phrases (`"Double three, triple one"`), fuzzy dates, AM/PM ambiguity, 14-day window |
| `tests/test_booking_service.py` | Concurrent 2-thread booking race (`SLOT_TAKEN` + alternatives), caller ownership, atomic reschedule |
| `tests/test_agent_tools.py` | Server-side identity gate before booking tools, masked phone logging, date/time validation |
| `tests/test_summary.py` | Cost estimation, deterministic fallback summary, idempotent call close on LLM failure |

---

## 🧠 Design Decisions

1. **Deterministic Python & SQL over prompt rules:** Phone parsing, 14-day window validation, concurrency locking, and caller ownership are enforced in Python and PostgreSQL rather than relying on LLM prompt compliance.
2. **`types.Behavior.BLOCKING` tools:** Gemini Live waits for each database transaction to commit or return an explicit error code (`SLOT_TAKEN`, `OUT_OF_WINDOW`, `UNAUTHORIZED`) before speaking to the caller.
3. **Server-side identity state:** Once confirmed, `caller_id` lives only in `CallerSession`; appointment tools never accept `caller_id` or `phone` as arguments from the model.
4. **Open-source starting points:** Bootstrapped with `create-next-app` and `uv init`. All UI components (`AppShell`, `CallPanel`, `CallSummaryView`, `Icons`), Next.js API routes, PostgreSQL schema/migrations/seed, parsers, booking service, LiveKit agent tools, and summary/cost pipeline were built specifically for this project.

---

## 🗺️ Roadmap (Future Improvements)

- [x] Browser voice call (join/leave, mute, live captions, barge-in)
- [x] Spoken phone & fuzzy date/14-day window parsers
- [x] Atomic booking, reschedule, cancel, and concurrency-safe DB constraints
- [x] Live tool activity feed, resilient call summary, and USD cost estimator
- [ ] SMS / WhatsApp OTP verification for real caller authentication
- [ ] Rate limiting on `/api/token` and RBAC for clinic staff views
- [ ] Automated multi-turn voice simulations (`lk agent simulate`) in CI
- [ ] Two-way calendar sync (Google Calendar / clinic EHR) and latency histograms

---

## 📄 License

Released under the [MIT License](LICENSE).

---

<div align="center">

Built by [Vishal](https://github.com/VishalHilal)

</div>
