# Project Tracker

> **Workflow:** 1 Issue → 1 Branch (`feat/issue-<n>-slug`) → 1 PR (`Closes #n`) → CI Green → Merge to `main`.

| # | Issue / Task | Phase | Status | Branch / PR | Notes |
|---|---|---|---|---|---|
| 1 | Repo init, planning docs & `.env.example` | 0 | Done | `main` | [ISSUES.md](./ISSUES.md#issue-1--repo-initialization-planning-docs--env-template) |
| 2 | Voice proof-of-concept (LiveKit + Gemini Live + 1 tool) | 0 | Done | `feat/issue-2-voice-poc` | Verified Gemini 3.8 Live + `ping_slots` |
| 3 | Dockerfiles, `docker-compose.yml` & GitHub Actions CI | 1 | Done | `feat/issue-3-docker-ci` | Postgres 16 + CI pipeline |
| 4 | PostgreSQL schema, Alembic migrations & sample slot seed | 2 | Done | `feat/issue-4-db-schema` | Partial unique index on `slot_id` |
| 11 | Spoken phone & fuzzy date/14-day window parsers | 2 | Done | `feat/issue-11-parsers` | Unit tests included |
| 5 | Booking service (book, list, reschedule, cancel, ownership) | 2 | Done | `feat/issue-5-booking-core` | Atomic transactions + concurrency tests |
| 6 | Python LiveKit voice agent & blocking tools | 3 | Done | `feat/issue-6-voice-agent` | Session-scoped identity + data events |
| 7 | Next.js API routes (`/api/token`, `/api/calls/[id]`) | 4 | Done | `feat/issue-7-nextjs-api` | Token minting + summary fetch |
| 8 | Next.js UI (call controls, captions, tool feed, summary) | 4 | Done | `feat/issue-8-nextjs-ui` | LiveKit React components |
| 9 | Disconnect handling, summary fallback & cost estimator | 5 | Done | `feat/issue-9-resilience` | Resilient call close |
| 10 | README, clean-clone Docker test & 3–5 min demo recording | 6 | Done | `feat/issue-10-docs-release` | Final submission |
| 27 | Auth (Sign Up/In/Out), RBAC & seeded demo accounts (P0) | 7 | Done | `feat/issue-27-auth-rbac` | Email/password + JWT + CALLER/ADMIN |
| 29 | Manual appointments portal & isolated call history (P1) | 8 | Done | `feat/issue-27-auth-rbac` | `/appointments` + `/history` |
| 28 | Admin slot-management portal (`/admin`) (P2) | 9 | Done | `feat/issue-28-30-admin-ratelimit-audit` | Create/toggle slots + audit viewer |
| 30 | API rate limiting & immutable `audit_logs` (P2) | 9 | Done | `feat/issue-28-30-admin-ratelimit-audit` | `429` sliding window + DB audit trail |
