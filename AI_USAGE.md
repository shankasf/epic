# AI Usage

This document records how AI assistance was used while building this
project, in keeping with the assignment's guidance that "AI assistance is
allowed and encouraged" but "no copy/paste of code examples from internet
sources."

## Tools used

- **Claude Code (Opus 4.6)** as a pair-programming assistant in the
  terminal: scaffolding files, drafting routes and React components,
  reviewing the system prompt for the agent, and writing tests. Every
  file was authored interactively in this repository — nothing was
  pasted in from blogs, Stack Overflow, or public GitHub repos.
- **OpenAI APIs** at runtime: `text-embedding-3-small` for FAQ
  embeddings and a tool-capable chat model (default `gpt-4o-mini`) for
  the agent's reasoning and tool calling.

## What AI assistance helped with

| Area                                  | How AI helped                                                                                                              |
|---------------------------------------|----------------------------------------------------------------------------------------------------------------------------|
| Project scaffolding                   | Suggested the directory layout (frontend/backend/ai-service/SEED_DATA/tests) by analogy with the existing internal pattern.|
| Prisma + pgvector schema              | Drafted the `Unsupported("vector(1536)")` column + the raw-SQL migration that runs `CREATE EXTENSION vector` and the IVFFlat index, since Prisma can't emit those itself. |
| Agent system prompt                   | Iterated on the routing rules for sign-in/password help, the clarifying-question rule, and the grounding discipline rule.  |
| Pgvector cosine SQL                   | Verified the right operator (`<=>` for cosine distance) and the casting syntax (`%s::vector`).                             |
| React component structure             | Adapted MessageBubble / ChatArea / Sidebar from the internal `small_migration` chat code (same author) and stripped out features unrelated to the assignment (file uploads, STT, generated outputs, realtime logs). |
| Test patterns                         | Drafted the supertest setup for the Express routes and the pytest monkeypatch pattern for stubbing `embed_text` + `search_similar` so unit tests don't need API keys or a live DB. |

## What AI was NOT used for

- **No code copied from internet sources.** No snippets from blogs, Stack
  Overflow, public repos, or "how to build a RAG app" tutorials. The AI
  assistant was explicitly instructed not to copy code from third-party
  sources, only to author code from first principles based on the
  installed library APIs.
- **No reliance on AI to invent Epic facts.** The seed dataset is
  hand-curated from the actual public pages on
  `vendorservices.epic.com` (which were fetched and read), and every
  entry's `url` field points to the page the fact came from. The
  `/FAQ/Index` page itself is currently empty ("There are no questions
  available. Please check back later."), so the entries were authored
  from the Vendor Services landing page, the Privacy/Resources page, and
  the public navigation links — all of which were fetched live and
  documented in the seed file's `source_note` field.
- **No private data used.** No real Epic vendor data, no PHI, no real
  credentials. The system prompt explicitly tells the agent to refuse
  password/security-answer disclosure.

## Verification practice

After every AI-suggested change:

1. The change was read in full before being saved.
2. For non-trivial logic, a corresponding test was added (see
   `backend/tests/sessions.test.ts` and `tests/ai-service/test_retrieval.py`).
3. Domain rules (access/password routing, clarifying-question behavior,
   grounding) were spot-checked manually by running the chat UI and
   asking representative questions before declaring the feature done.

## Provenance of the seed data

The 16 entries in `SEED_DATA/epic_vendor_faq.json` were authored by hand
based on facts visible on:

- `https://vendorservices.epic.com/` (landing page, navigation, footer)
- `https://vendorservices.epic.com/Resources/Privacy` (account, data,
  Sherlock support platform)
- `https://vendorservices.epic.com/FAQ/Index` (currently empty — noted
  in the seed file's `source_note`)
- `https://vendorservices.epic.com/OpenEpicAPIs` (referenced from
  navigation)
- `https://showroom.epic.com/` (where Vendor Services' Showroom link
  redirects to)

Each entry's `url` field points back to the page the fact was drawn
from, so a reviewer can verify groundedness by clicking the citation in
the chat UI.
