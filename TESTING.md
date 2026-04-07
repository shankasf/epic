# Testing Plan

This document describes the test strategy and the specific scenarios
covered, plus how to run them locally.

## Layers under test

| Layer       | Tooling                  | Lives in                          |
|-------------|--------------------------|-----------------------------------|
| Backend API | Vitest + supertest       | `backend/tests/`                  |
| Retrieval & agent routing | pytest (mocked OpenAI + DB) | `tests/ai-service/`     |
| End-to-end domain behavior | Manual checklist        | This file (see below)             |

## Running the automated tests

```bash
# Backend (boots an Express app against the configured DATABASE_URL).
# Requires the migration + seed to have been run first, OR the test
# database to already contain the FaqEntry rows.
cd backend
npm install
npm run prisma:migrate
npm run seed              # only needed once
npm test

# AI service (no external calls — embeddings + pgvector are mocked).
cd ai-service
python3 -m venv venv
./venv/bin/pip install -r requirements.txt
./venv/bin/pytest -q ../tests/ai-service
```

## Backend test scenarios (`backend/tests/sessions.test.ts`)

| # | Scenario                                            | Asserts                                                                  |
|---|-----------------------------------------------------|--------------------------------------------------------------------------|
| 1 | `POST /api/sessions` with empty body                | Returns 201 with default name `New Chat`                                 |
| 2 | `POST /api/sessions` with custom name               | Returns 201 with the supplied name                                       |
| 3 | `GET /api/sessions`                                  | Returns the list and includes the sessions just created                  |
| 4 | `GET /api/sessions/:id` with unknown id              | Returns 404                                                              |
| 5 | `GET /api/sessions/:id` with a fresh session         | Returns the session and an empty `messages` array                        |
| 6 | `GET /api/faq`                                       | Returns the seeded entries (>=12) with the expected schema               |
| 7 | `GET /api/faq/:id` with unknown id                   | Returns 404                                                              |

Test rows are tracked in `createdSessionIds` and torn down in
`afterAll`, so the suite is safe to re-run against a populated DB.

## AI service test scenarios (`tests/ai-service/test_retrieval.py`)

These tests patch `embed_text` and `search_similar` so the deterministic
fallback path can be exercised without an OpenAI key or a live database.

| # | Scenario                                                | Asserts                                                                                |
|---|---------------------------------------------------------|----------------------------------------------------------------------------------------|
| 1 | "How do I sign in?" query                                | Top citation is the sign-in entry; not flagged as a retrieval miss; not clarifying     |
| 2 | "I forgot my password" query                             | Routes to the password-reset entry; response mentions UserWeb / vendorservices@epic.com (does NOT invent reset steps) |
| 3 | Off-topic query ("weather in Verona")                    | `retrieval_miss=True`, `clarifying=True`, response ends in a question mark             |
| 4 | Empty / whitespace-only message                          | `chat()` raises HTTPException 400                                                      |

## Manual end-to-end checklist

Run through these in the chat UI after `./start-dev.sh`:

### Memory persistence
1. Start a new chat. Ask: *"How do I get access?"*
2. The copilot should ask a clarifying question (which system: UserWeb,
   Sandbox, Sherlock, etc). The "Clarifying question" badge should appear.
3. Reply: *"UserWeb."*
4. The copilot should answer using the prior turn — the **"Memory used"**
   badge should now appear on the assistant message.

### Source grounding
1. Ask: *"What is Sherlock?"*
2. The assistant message should render with at least one **source chip**
   showing the entry title, the section, and an external-link icon.
3. Click the chip — it should open the source URL (e.g.
   `https://vendorservices.epic.com/Resources/Privacy`) in a new tab.

### Domain-correct password routing
1. Ask: *"How do I reset my password?"*
2. The answer must NOT include invented reset steps.
3. The answer MUST mention at least one of:
   `vendorservices@epic.com`, Epic UserWeb, security question/answer.
4. The answer MUST NOT ask the user to share their current password.

### Retrieval miss
1. Ask something off-topic, e.g. *"What is the weather in Verona, WI?"*
2. The "No strong match" badge should appear.
3. The copilot should ask a clarifying question rather than fabricate.

### Empty input handling
1. Press Enter in the input box with no text. Nothing should be sent.
2. Send a message with only whitespace via the API directly: should
   return HTTP 400.

### Session reload
1. Send a few messages. Refresh the page.
2. The session should still be in the sidebar; clicking it should
   re-hydrate all messages, citations, and metadata badges from the DB.

### Health check
1. `curl http://localhost:3001/api/health` → `{"status":"ok","db":"reachable",...}`
2. `curl http://localhost:8084/ai/health` → reports model + embedding
   model + agents-sdk status.

## Known gaps / future work

- No load testing — the IVFFlat index is configured for `lists=100`,
  which is sized for the current ~16-row corpus. If the corpus grows
  past a few thousand entries, rebuild with a larger `lists` value.
- The Vitest backend tests need a populated DB. A docker-compose with
  Postgres + pgvector + an automatic seed step would let the suite run
  against an ephemeral DB; left as a follow-up.
- No frontend unit tests — manual checklist covers the UX paths.
