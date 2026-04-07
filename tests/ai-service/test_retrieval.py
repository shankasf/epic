"""
Tests for the FAQ retrieval and routing logic.

These tests do NOT call the OpenAI API. They patch `embed_text` so that
each query returns a deterministic vector built from the seed corpus, and
they use the deterministic `_fallback_answer` path inside routes.faq so
the agent SDK is never required.

Run from the project root:
    cd ai-service && ./venv/bin/pytest -q ../tests/ai-service
"""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

import pytest

# Make the ai-service package importable when pytest is run from the
# project root.
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-service"))

# Force the fallback path so we never try to import openai-agents during
# the unit tests. The route module checks AGENTS_AVAILABLE at import time.
os.environ.setdefault("OPENAI_API_KEY", "test-key")

from routes import faq as faq_module  # noqa: E402
from routes.faq import ChatRequest, _fallback_answer  # noqa: E402


@pytest.fixture
def mock_embeddings(monkeypatch):
    """Replace embed_text with a deterministic stub.

    The stub maps known query keywords to a one-hot vector that matches a
    specific seed entry's stub embedding (also installed below).
    """
    keyword_to_vec = {
        "sign in": [1.0] + [0.0] * 1535,
        "password": [0.0, 1.0] + [0.0] * 1534,
        "weather": [0.0] * 1535 + [1.0],  # nothing in the corpus matches
    }

    async def fake_embed_text(text: str):
        lowered = text.lower()
        for k, v in keyword_to_vec.items():
            if k in lowered:
                return v
        # Generic vector that matches nothing strongly.
        return [0.5] * 1536

    monkeypatch.setattr(faq_module, "embed_text", fake_embed_text)
    return fake_embed_text


@pytest.fixture
def mock_search(monkeypatch):
    """Replace search_similar with an in-memory deterministic version."""

    corpus = [
        (
            {
                "id": "vs-001",
                "section": "Sign-In and Access",
                "title": "How do I sign in to Epic Vendor Services?",
                "url": "https://vendorservices.epic.com/",
                "question": "How do I sign in?",
                "answer": "Use Epic UserWeb or your Vendor Services account.",
            },
            [1.0] + [0.0] * 1535,
        ),
        (
            {
                "id": "vs-002",
                "section": "Sign-In and Access",
                "title": "I forgot my password — how do I reset it?",
                "url": "https://vendorservices.epic.com/",
                "question": "Password reset?",
                "answer": "Use UserWeb recovery, security Q&A, or vendorservices@epic.com.",
            },
            [0.0, 1.0] + [0.0] * 1534,
        ),
    ]

    def cosine(a, b):
        # Both inputs are unit-length one-hot vectors so dot product == cosine sim.
        return sum(x * y for x, y in zip(a, b))

    async def fake_search_similar(query_vec, top_k: int):
        scored = []
        for row, emb in corpus:
            sim = cosine(query_vec, emb)
            distance = 1.0 - sim  # convert similarity -> cosine distance
            scored.append((row, distance))
        scored.sort(key=lambda x: x[1])
        return scored[:top_k]

    monkeypatch.setattr(faq_module, "search_similar", fake_search_similar)
    return fake_search_similar


@pytest.mark.asyncio
async def test_signin_query_returns_signin_entry(mock_embeddings, mock_search):
    req = ChatRequest(
        session_id="t1",
        message="How do I sign in to my Vendor Services account?",
        history=[],
    )
    resp = await _fallback_answer(req.message, req.session_id)
    assert resp.retrieval_miss is False
    assert resp.clarifying is False
    assert resp.citations, "expected at least one citation"
    assert resp.citations[0].faq_id == "vs-001"
    assert "UserWeb" in resp.response or "Vendor Services account" in resp.response


@pytest.mark.asyncio
async def test_password_query_routes_to_recovery(mock_embeddings, mock_search):
    req = ChatRequest(
        session_id="t2",
        message="I forgot my password, what do I do?",
        history=[],
    )
    resp = await _fallback_answer(req.message, req.session_id)
    assert resp.retrieval_miss is False
    assert resp.citations[0].faq_id == "vs-002"
    # The answer must NOT invent reset steps; it must route the user.
    assert "vendorservices@epic.com" in resp.response or "UserWeb" in resp.response


@pytest.mark.asyncio
async def test_offtopic_query_triggers_clarification(mock_embeddings, mock_search):
    req = ChatRequest(
        session_id="t3",
        message="What's the weather like in Verona?",
        history=[],
    )
    resp = await _fallback_answer(req.message, req.session_id)
    assert resp.retrieval_miss is True
    assert resp.clarifying is True
    assert "?" in resp.response, "clarifying answer should ask a question"


@pytest.mark.asyncio
async def test_empty_message_is_rejected_in_route(monkeypatch, mock_embeddings, mock_search):
    """The /ai/chat route raises 400 when the message is blank."""
    from fastapi import HTTPException
    from routes.faq import chat

    with pytest.raises(HTTPException) as exc:
        await chat(ChatRequest(session_id="t4", message="   ", history=[]))
    assert exc.value.status_code == 400
