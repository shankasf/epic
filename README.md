# Epic Vendor Services FAQ Support Copilot

An internal support copilot that answers Epic Vendor Services questions
using a curated FAQ knowledge base, short-term conversation memory, and
source-grounded retrieval over **pgvector**.

Live deployment: **https://epic.callsphere.tech**

---

## What it does

- Stores ~16 hand-curated Q&A entries about Epic Vendor Services (sign-in,
  account registration, support channels, APIs/sandboxes, Showroom, billing,
  privacy, events) as a real `vector(1536)` column in Postgres — **not** as a
  JSON blob — so retrieval uses pgvector's `<=>` cosine operator and an
  IVFFlat index.
- Provides a chat UI and an Express API. Each conversation is a `Session`,
  each turn is a `Message`, and the AI service sees the prior turns as
  short-term memory.
- Grounds every answer: the assistant message is rendered with **source
  chips** that link to the original Vendor Services URL, plus a "Memory
  used" badge when prior turns informed the answer and a "Clarifying
  question" badge when the copilot asked instead of guessing.
- Routes access/password questions to the correct admin path
  (`vendorservices@epic.com`, Epic UserWeb recovery, Sherlock) instead of
  inventing reset steps.
- Asks a focused clarifying question when retrieval misses or the question
  is ambiguous, instead of fabricating an answer.

## Architecture

```
Frontend (Vite/React)   Backend (Express/Prisma)   AI Service (FastAPI)
    :5173       --->       :3001            --->        :8084
                              |                            |
                              v                            v
                    Postgres + pgvector            OpenAI Embeddings + Agents SDK
                    (sessions, messages,           (search_faq tool, grounding)
                     citations, FaqEntry)
```

- **Postgres + pgvector** holds everything. The `FaqEntry.embedding`
  column is `vector(1536)`, indexed with IVFFlat for cosine similarity.
- **Backend** (Express + Prisma) owns sessions, messages, and citations.
  It is intentionally thin: it persists turns and forwards conversation
  history to the AI service.
- **AI Service** (FastAPI + OpenAI Agents SDK) owns retrieval and the
  agent. The agent has one tool, `search_faq`, which embeds the query
  with `text-embedding-3-small` and runs `embedding <=> $1::vector` in
  pgvector. The agent's system prompt enforces routing rules,
  clarifying-question rules, and grounding discipline.
- **Frontend** (Vite + React + Tailwind) is a chat UI adapted from the
  internal `small_migration` codebase, with file upload / voice input /
  generated-output features removed and source-chip + memory-badge UI
  added.

## Why pgvector and not JSON

- `<=>` (cosine), `<->` (L2), and `<#>` (inner product) operators are
  computed in the database, not deserialized into the app.
- IVFFlat / HNSW indexes give sub-millisecond ANN even at millions of
  rows. JSON cannot be indexed for similarity.
- Vector type is strongly sized (`vector(1536)`), so a dimension mismatch
  fails at insert time instead of silently scoring nonsense.

## Project layout

```
epic_vendor_faq_copilot/
├── SEED_DATA/
│   └── epic_vendor_faq.json        # 16 hand-curated Q&A entries
├── backend/                        # Express + Prisma + pgvector
│   ├── prisma/
│   │   ├── schema.prisma           # Session, Message, FaqEntry, MessageCitation
│   │   └── migrations/0001_init/   # raw SQL: CREATE EXTENSION vector + IVFFlat
│   └── src/
│       ├── index.ts
│       ├── routes/                 # sessions.ts, chat.ts, faq.ts
│       ├── services/aiService.ts
│       └── scripts/seedFaq.ts      # loads SEED_DATA + triggers /ai/reindex
├── ai-service/                     # FastAPI + OpenAI Agents SDK
│   ├── main.py
│   ├── config.py
│   ├── db.py                       # psycopg + pgvector helpers
│   ├── embeddings.py               # OpenAI embeddings client
│   └── routes/faq.py               # /ai/chat, /ai/reindex, /ai/health
├── frontend/                       # Vite + React + Tailwind
│   └── src/
│       ├── App.tsx
│       ├── pages/ChatPage.tsx
│       └── components/             # Sidebar, ChatArea, MessageBubble,
│                                   # CitationChips, MetadataChips, ChatInput
├── kubernetes/                     # k3s manifests + deploy.sh (epic.callsphere.tech)
├── tests/
│   ├── backend/                    # Vitest + supertest
│   └── ai-service/                 # pytest (no API calls — fully mocked)
├── start-dev.sh                    # one-shot local dev launcher
├── .env.example
├── README.md
├── AI_USAGE.md
└── TESTING.md
```

## Local setup (from a fresh machine)

> Target: clone -> running app in **under 10 minutes**.

### Prerequisites

- Node 20+
- Python 3.12+
- Postgres 14+ with the `vector` extension available (`apt install
  postgresql-16-pgvector` on Ubuntu, or use the official `pgvector/pgvector`
  Docker image)
- An OpenAI API key

### 1. Clone and configure environment

```bash
cd epic_vendor_faq_copilot
cp .env.example .env
# edit .env and set DATABASE_URL + OPENAI_API_KEY
```

### 2. Create the database

```bash
# Replace credentials to match your local Postgres.
psql -U postgres -c "CREATE DATABASE epic_faq_copilot;"
psql -U postgres -d epic_faq_copilot -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

### 3. Install dependencies

```bash
# Backend
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
cd ..

# Frontend
cd frontend
npm install
cd ..

# AI service
cd ai-service
python3 -m venv venv
./venv/bin/pip install -r requirements.txt
cd ..
```

### 4. Start everything

```bash
./start-dev.sh
```

`start-dev.sh` will:
1. Apply Prisma migrations
2. Boot the AI service on `:8084`
3. Wait for `/ai/health` to come up
4. Run the seed loader (`backend/src/scripts/seedFaq.ts`), which inserts
   the 16 FAQ rows and asks the AI service to compute and write
   embeddings via `/ai/reindex`
5. Boot the backend on `:3001` and the frontend on `:5173`

Visit **http://localhost:5173**.

### Run tests

```bash
# Backend (Vitest + supertest, hits the configured DATABASE_URL)
cd backend && npm test

# AI service (pytest, no external calls — embeddings + DB are mocked)
cd ai-service && ./venv/bin/pytest -q ../tests/ai-service
```

See **TESTING.md** for the full test plan.

## API reference

### Backend (`:3001`)

| Method | Endpoint                       | Purpose                                  |
|--------|--------------------------------|------------------------------------------|
| GET    | `/api/health`                  | Liveness + DB reachability               |
| POST   | `/api/sessions`                | Create a new chat session                |
| GET    | `/api/sessions`                | List sessions (newest first)             |
| GET    | `/api/sessions/:id`            | Get session with messages + citations    |
| PATCH  | `/api/sessions/:id`            | Rename session                           |
| DELETE | `/api/sessions/:id`            | Delete session                           |
| POST   | `/api/chat/:sessionId/messages`| Send a message; returns assistant reply  |
| GET    | `/api/chat/:sessionId/messages`| List all messages with citations         |
| GET    | `/api/faq`                     | List all curated FAQ entries             |
| GET    | `/api/faq/:id`                 | Single FAQ entry                         |

### AI service (`:8084`)

| Method | Endpoint            | Purpose                                |
|--------|---------------------|----------------------------------------|
| GET    | `/ai/health`        | Reports model + agents-SDK status      |
| POST   | `/ai/chat`          | Run a turn; returns answer + citations |
| POST   | `/ai/reindex`       | Re-embed every FaqEntry row            |
| POST   | `/ai/reset/:id`     | Drop the in-memory agent for a session |

## Domain behavior contract

The system prompt + retrieval logic guarantee:

| Scenario                                  | Behavior                                                                                                              |
|-------------------------------------------|-----------------------------------------------------------------------------------------------------------------------|
| User asks for password / login help       | Routes to UserWeb recovery, security Q&A, or `vendorservices@epic.com`. Never invents reset steps.                    |
| User asks an ambiguous question           | Asks ONE focused clarifying question, marked with the "Clarifying question" badge.                                    |
| Retrieval misses (all results below threshold) | Surfaces a "No strong match" badge, asks a clarifying question, and points to `vendorservices@epic.com` as fallback. |
| User asks the same thing twice            | Reuses prior turns (memory_used badge appears) — does not re-ask context the user already gave.                       |
| User asks something off-topic             | Politely declines and redirects toward Vendor Services scope.                                                         |

## Stack rationale

- **Postgres + pgvector**: a single store for chat state AND vectors, with
  proper SQL semantics, real indexes, and no extra infra. The cluster
  already runs Postgres 18 with pgvector 0.8.2 available.
- **Prisma + raw SQL hybrid**: Prisma's typed client is great for the
  CRUD parts (Session, Message, MessageCitation). The vector column is
  declared `Unsupported("vector(1536)")` and queried via raw SQL — the
  pattern documented for Prisma + pgvector. We pay zero runtime cost for
  the unsupported field while keeping all the type safety on everything else.
- **OpenAI Agents SDK**: matches the pattern used in the related
  `small_migration` app, gives us per-session agent caching and tool
  function calling for free, and lets us swap models without touching the
  retrieval code.
- **FastAPI + psycopg + pgvector**: keeping retrieval Pythonic means the
  embedding model lives in the same process as the agent, so dimension
  mismatches fail loudly at boot instead of silently degrading.
- **Vite/React/Tailwind**: chosen because the existing internal chat UI
  in `small_migration` already uses it, so visual + interaction patterns
  stay consistent across internal tools.

## Production deployment

This app is deployed alongside the other internal tools on a k3s cluster
behind Traefik + cert-manager. See `kubernetes/deployment.yaml` and
`kubernetes/deploy.sh`. The production URL is **https://epic.callsphere.tech**.
