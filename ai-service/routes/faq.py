"""
FAQ Copilot agent routes.

Endpoints:
  POST /ai/chat       run a turn (uses pgvector retrieval + memory)
  POST /ai/reindex    re-embed every FaqEntry row
  GET  /ai/health     liveness probe
  POST /ai/reset/:id  drop the cached agent for a session

The agent itself is built with the OpenAI Agents SDK and given a single
function tool, `search_faq`, which performs the pgvector similarity search.
The system prompt enforces:
  * Domain-correct routing for sign-in / password / access questions —
    we never invent reset steps; we point the user at the right channel.
  * A clarifying-question rule: if the question is too vague or
    retrieval misses, ask before answering.
  * Grounding discipline: every factual claim should come from a
    retrieved entry, and the agent should list which entries it used.
"""

from __future__ import annotations

import json
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from config import settings
from db import fetch_all_entries, search_similar, write_embedding
from embeddings import embed_text, embed_texts

# Import the OpenAI Agents SDK lazily so the service still boots if the
# package isn't available (we fall back to a deterministic answer path).
try:
    from agents import Agent, Runner, function_tool, ModelSettings  # type: ignore

    AGENTS_AVAILABLE = True
except ImportError:
    AGENTS_AVAILABLE = False
    print("[WARN] openai-agents SDK not available — using fallback path")


router = APIRouter()


# ---------- Request / response models ----------


class HistoryTurn(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    session_id: str
    message: str
    history: Optional[List[HistoryTurn]] = None


class Citation(BaseModel):
    faq_id: str
    title: str
    section: str
    url: str
    score: float
    rank: int


class ChatResponse(BaseModel):
    response: str
    citations: List[Citation] = []
    memory_used: bool = False
    clarifying: bool = False
    retrieval_miss: bool = False


# ---------- Per-session state ----------
#
# We cache one Agent per session so the SDK can keep its own internal state
# (matches the small_migration pattern). We also stash the citations the
# tool produced for the current turn so the route can attach them to the
# response without re-running retrieval.
session_agents: Dict[str, "Agent"] = {}
session_last_access: Dict[str, float] = {}
turn_citations: Dict[str, List[dict]] = {}
turn_retrieval_miss: Dict[str, bool] = {}

SESSION_TTL = 3600
SESSION_MAX = 50


def _evict_stale() -> None:
    now = time.time()
    expired = [s for s, ts in session_last_access.items() if now - ts > SESSION_TTL]
    for sid in expired:
        session_agents.pop(sid, None)
        session_last_access.pop(sid, None)
        turn_citations.pop(sid, None)
        turn_retrieval_miss.pop(sid, None)
    if len(session_last_access) > SESSION_MAX:
        ordered = sorted(session_last_access.items(), key=lambda kv: kv[1])
        for sid, _ in ordered[: len(session_last_access) - SESSION_MAX]:
            session_agents.pop(sid, None)
            session_last_access.pop(sid, None)
            turn_citations.pop(sid, None)
            turn_retrieval_miss.pop(sid, None)


# ---------- Agent system prompt ----------
#
# Hard rules in order of priority:
#  1. Sign-in / password / access requests are NEVER answered with invented
#     reset steps — they get routed to UserWeb / Sherlock / vendorservices@.
#  2. If retrieval misses or the question is ambiguous, ask one focused
#     clarifying question instead of guessing.
#  3. Every claim must be traceable to a retrieved FAQ entry. If you can't
#     ground it, say so out loud.
INSTRUCTIONS = """You are an internal support copilot for Epic Vendor Services. \
Your audience is internal support agents who need to answer vendor questions \
using the curated Vendor Services FAQ knowledge base.

## HARD RULES

1. ACCESS, PASSWORD, AND SIGN-IN ROUTING.
   If the user asks about logging in, signing in, password resets, locked
   accounts, MFA, account recovery, or "how do I get access to X", you MUST:
   - Never invent reset steps or click paths.
   - Route them to the correct admin/support channel based on the FAQ:
     UserWeb credentials -> Epic UserWeb account recovery.
     Vendor Services account -> the security question/answer flow, then
     vendorservices@epic.com if that fails.
     Technical access entitlements -> Sherlock (if entitled) or
     vendorservices@epic.com.
   - Never ask the user to share their current password, MFA seed, or
     security answer in chat.

2. CLARIFY BEFORE GUESSING.
   If the user's question is ambiguous, missing key context, or your
   `search_faq` results are weak (the tool will tell you when results are
   below the relevance threshold), STOP and ask exactly ONE focused
   clarifying question. Do not produce a definitive answer in the same
   turn as the clarifying question. Examples of when to clarify:
   - "How do I get access?" -> ask which system (UserWeb, Sandbox, Sherlock).
   - "It says my login failed" -> ask which login (UserWeb vs VS account).
   - "Where is the doc?" -> ask which doc (Technology Guidance, open.epic, etc).

3. GROUND EVERY CLAIM.
   Always call `search_faq` first. Compose your answer from the retrieved
   entries. Do not introduce facts that aren't in the retrieved text. If
   the retrieved entries don't cover the question, say so and ask a
   clarifying question or point the user to vendorservices@epic.com.

4. USE CONVERSATION MEMORY.
   You will see prior turns in this session. Use them — if the user
   already told you which login system they use, don't ask again. When
   you reuse a fact from earlier in the conversation, briefly acknowledge
   it (e.g., "Since you mentioned you're using UserWeb...").

## OUTPUT STYLE

- Be concise and direct. Internal agents are reading this fast.
- When you use a FAQ entry, mention its title in passing so the agent can
  cross-reference it. The UI will render the citation chip separately.
- For clarifying questions, just ask the question — no preamble.
- Never apologize for limitations; just route or clarify.
"""


# ---------- Tool factory ----------


def _build_search_tool(session_id: str):
    """Create a session-scoped search_faq function tool.

    The tool runs the pgvector similarity query, stores the citations on
    `turn_citations[session_id]` so the route handler can return them, and
    sets `turn_retrieval_miss[session_id]` if every result is below the
    relevance threshold (so the agent knows it should clarify).
    """

    if not AGENTS_AVAILABLE:
        return None

    @function_tool
    async def search_faq(query: str) -> str:
        """Search the Epic Vendor Services FAQ knowledge base.

        Args:
            query: A natural-language question or phrase to look up.

        Returns a JSON array of the top matching FAQ entries with their
        title, section, url, question, answer, and similarity score. Use
        these to ground your answer. If the array is empty or every score
        is marked as 'low_confidence', you should ask the user a
        clarifying question instead of fabricating an answer.
        """
        try:
            qvec = await embed_text(query)
        except Exception as e:
            return json.dumps({"error": f"embedding failed: {e}", "results": []})

        rows = await search_similar(qvec, top_k=settings.TOP_K)

        results: List[dict] = []
        all_miss = True
        for rank, (row, distance) in enumerate(rows):
            confidence = "high" if distance <= settings.MAX_DISTANCE else "low_confidence"
            if confidence == "high":
                all_miss = False
            results.append(
                {
                    "rank": rank,
                    "id": row["id"],
                    "section": row["section"],
                    "title": row["title"],
                    "url": row["url"],
                    "question": row["question"],
                    "answer": row["answer"],
                    "distance": round(distance, 4),
                    "confidence": confidence,
                }
            )

        # Stash citations on the session so the route can read them after
        # the agent run completes. Only the high-confidence results become
        # citations the user sees.
        cited = [r for r in results if r["confidence"] == "high"] or results[:1]
        turn_citations[session_id] = [
            {
                "faq_id": r["id"],
                "title": r["title"],
                "section": r["section"],
                "url": r["url"],
                "score": round(1.0 - r["distance"], 4),
                "rank": r["rank"],
            }
            for r in cited
        ]
        turn_retrieval_miss[session_id] = bool(all_miss or not rows)

        return json.dumps({"results": results}, ensure_ascii=False)

    return search_faq


def _get_or_create_agent(session_id: str) -> Optional["Agent"]:
    if not AGENTS_AVAILABLE:
        return None
    _evict_stale()
    session_last_access[session_id] = time.time()
    if session_id in session_agents:
        return session_agents[session_id]

    tool = _build_search_tool(session_id)
    agent = Agent(
        name="EpicFaqCopilot",
        instructions=INSTRUCTIONS,
        model=settings.OPENAI_MODEL,
        tools=[tool] if tool else [],
        model_settings=ModelSettings(max_tokens=1500),
    )
    session_agents[session_id] = agent
    return agent


# ---------- Fallback path (no Agents SDK) ----------


async def _fallback_answer(message: str, session_id: str) -> ChatResponse:
    """Deterministic retrieval-only fallback when the Agents SDK is missing.

    Embeds the user's question, runs pgvector search, and returns the top
    answer verbatim with the citation. Useful for tests and for graceful
    degradation if the Agents SDK install fails.
    """
    try:
        qvec = await embed_text(message)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"embedding failed: {e}")

    rows = await search_similar(qvec, top_k=settings.TOP_K)
    if not rows:
        return ChatResponse(
            response=(
                "I couldn't find any FAQ entries that match your question. "
                "Could you tell me which Epic Vendor Services topic you're "
                "asking about (sign-in, account, APIs, billing, Showroom, "
                "or something else)?"
            ),
            citations=[],
            memory_used=False,
            clarifying=True,
            retrieval_miss=True,
        )

    top_row, top_dist = rows[0]
    miss = top_dist > settings.MAX_DISTANCE

    citations = [
        Citation(
            faq_id=row["id"],
            title=row["title"],
            section=row["section"],
            url=row["url"],
            score=round(1.0 - dist, 4),
            rank=rank,
        )
        for rank, (row, dist) in enumerate(rows[: 3 if not miss else 1])
    ]

    if miss:
        body = (
            f"I'm not confident any FAQ entry directly answers that. The "
            f"closest match is '{top_row['title']}' in the {top_row['section']} "
            f"section. Could you clarify which Vendor Services area you mean "
            f"so I can route you correctly?"
        )
        return ChatResponse(
            response=body,
            citations=citations,
            memory_used=False,
            clarifying=True,
            retrieval_miss=True,
        )

    body = f"{top_row['answer']}\n\n(Source: {top_row['title']})"
    return ChatResponse(
        response=body,
        citations=citations,
        memory_used=False,
        clarifying=False,
        retrieval_miss=False,
    )


# ---------- Routes ----------


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="message is required")

    # Reset per-turn citation state for this session.
    turn_citations[req.session_id] = []
    turn_retrieval_miss[req.session_id] = False

    history_turns = req.history or []
    memory_used = len(history_turns) > 1  # >1 because the new user msg is in history

    if not AGENTS_AVAILABLE:
        return await _fallback_answer(req.message, req.session_id)

    agent = _get_or_create_agent(req.session_id)

    # Build the message list for the Runner.
    messages: List[Dict[str, str]] = []
    for h in history_turns:
        messages.append({"role": h.role, "content": h.content})
    if not messages or messages[-1].get("content") != req.message:
        messages.append({"role": "user", "content": req.message})

    try:
        result = Runner.run_streamed(agent, messages)
        async for _ in result.stream_events():
            pass
        answer_text = result.final_output or ""
    except Exception as e:
        print(f"[chat] agent run failed: {e}")
        # Fall back to deterministic path so the user still gets *something*.
        return await _fallback_answer(req.message, req.session_id)

    citations = [
        Citation(**c) for c in turn_citations.get(req.session_id, [])
    ]
    retrieval_miss = turn_retrieval_miss.get(req.session_id, False)

    # Heuristic: a clarifying turn is one that ends with a question mark
    # AND has no high-confidence citations, OR retrieval missed.
    clarifying = retrieval_miss or (
        answer_text.strip().endswith("?") and not citations
    )

    return ChatResponse(
        response=answer_text,
        citations=citations,
        memory_used=memory_used,
        clarifying=clarifying,
        retrieval_miss=retrieval_miss,
    )


@router.post("/reindex")
async def reindex():
    """Re-embed every FaqEntry row. Idempotent. Called by the seed script."""
    rows = await fetch_all_entries()
    if not rows:
        return {"reindexed": 0, "note": "no rows in FaqEntry"}

    payload = [
        f"Title: {r['title']}\nSection: {r['section']}\nQuestion: {r['question']}\nAnswer: {r['answer']}"
        for r in rows
    ]
    vectors = await embed_texts(payload)
    for row, vec in zip(rows, vectors):
        await write_embedding(row["id"], vec)
    return {"reindexed": len(rows), "model": settings.EMBEDDING_MODEL}


@router.get("/health")
async def health():
    return {
        "status": "healthy",
        "agents_sdk": AGENTS_AVAILABLE,
        "model": settings.OPENAI_MODEL,
        "embedding_model": settings.EMBEDDING_MODEL,
    }


@router.post("/reset/{session_id}")
async def reset(session_id: str):
    session_agents.pop(session_id, None)
    session_last_access.pop(session_id, None)
    turn_citations.pop(session_id, None)
    turn_retrieval_miss.pop(session_id, None)
    return {"reset": True}
