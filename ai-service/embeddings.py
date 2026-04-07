"""Thin async wrapper around the OpenAI embeddings endpoint."""

from typing import List

from openai import AsyncOpenAI

from config import settings

_client: AsyncOpenAI | None = None


def _get_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        if not settings.OPENAI_API_KEY:
            raise RuntimeError("OPENAI_API_KEY not configured")
        _client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
    return _client


async def embed_text(text: str) -> List[float]:
    """Embed a single string. Used for query-time retrieval."""
    client = _get_client()
    res = await client.embeddings.create(
        model=settings.EMBEDDING_MODEL,
        input=text,
    )
    return res.data[0].embedding


async def embed_texts(texts: List[str]) -> List[List[float]]:
    """Batch embed. Used for the reindex job."""
    if not texts:
        return []
    client = _get_client()
    res = await client.embeddings.create(
        model=settings.EMBEDDING_MODEL,
        input=texts,
    )
    return [d.embedding for d in res.data]
