# Functional & Non-Functional Requirements

## 1. Problem Statement
Build a browser-based AI Appointment-Booking Voice Agent where a caller can book, view, reschedule, and cancel appointments through natural voice conversation, see live tool activity during the call, and receive a persisted written summary (with bookings, preferences, and estimated cost) when the call ends.

---

## 2. Functional Requirements

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| **FR-1** | **Browser Voice Call Controls** | Caller can join/leave a call, mute/unmute the microphone, and toggle live captions on/off. |
| **FR-2** | **Barge-In / Interruptions** | Caller can interrupt the agent mid-sentence; agent stops speaking and processes the new input. |
| **FR-3** | **Caller Identification** | Agent asks for the caller's name and phone number, repeats them back digit-by-digit for confirmation, and locks `caller_id` in server session state. |
| **FR-4** | **Database-Backed Slot Lookup** | Agent fetches free slots strictly from PostgreSQL (`get_free_slots`); never invents or guesses availability. |
| **FR-5** | **Appointment Lifecycle Tools** | Agent supports `book`, `list_appointments`, `reschedule`, and `cancel` via blocking tool calls. |
| **FR-6** | **Live Tool Activity Feed** | Frontend displays each tool call in real time with its status (`running`, `succeeded`, `failed`) and concise outcome. |
| **FR-7** | **Call Summary & Cost** | On call end, backend generates and stores a short summary, DB-verified appointments booked/changed, caller preferences, and estimated call cost; frontend displays it. |

---

## 3. Required Edge Cases

| ID | Case | Required Behavior |
|---|---|---|
| **EC-1** | **Slot Already Taken (Concurrency)** | Two callers select the same slot concurrently. Exactly one booking succeeds (enforced by PostgreSQL partial unique index); the second receives `SLOT_TAKEN` plus alternative free slots. |
| **EC-2** | **Unclear Dates & Times** | Phrases like *"next week"*, *"at 5"*, or *"10/26"* are resolved deterministically or clarified. Past dates and dates `> 14` days ahead are rejected (`OUT_OF_WINDOW`). |
| **EC-3** | **Spoken Phone Numbers** | Phrases like *"double three, triple one"* are parsed to `33111` and validated before confirmation. |
| **EC-4** | **Ownership / Authorization** | A caller cannot view, reschedule, or cancel another caller's appointment. Enforced in backend session state (`caller_id` never accepted from LLM parameters). |
| **EC-5** | **In-Call Failures & Disconnects** | Tool failures, summary LLM failure, or abrupt caller disconnects leave saved bookings consistent, close the call record cleanly, and provide a DB-backed fallback summary. |

---

## 4. Non-Functional Requirements

- **Correctness:** Zero double-booking under concurrent requests (DB constraint + atomic transactions).
- **Security:** API keys stay server-side; phone numbers are masked in application logs; caller ownership enforced in backend code.
- **Reliability:** Graceful degradation if Gemini summary generation fails; idempotent call close.
- **Latency:** Target ~1.5s first-response latency via Gemini Live speech-to-speech (`gemini-3.8-live` or fallback STT/LLM/TTS).
- **Maintainability:** Strict separation of `frontend/` (Next.js/TS) and `backend/` (Python agent + booking service), Dockerfiles + `docker-compose.yml`, Alembic migrations, and automated `pytest` + CI checks.
