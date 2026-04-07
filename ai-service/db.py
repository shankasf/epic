"""
Postgres + pgvector helpers.

We use psycopg directly (not Prisma) because Prisma's Python client doesn't
exist for this stack and pgvector is most ergonomic via raw SQL with the
`vector` cast. The connection is a single AsyncConnection wrapped in a
small lock so concurrent requests don't trample each other.
"""

from __future__ import annotations

import asyncio
from typing import List, Optional, Tuple

import psycopg
from psycopg.rows import dict_row
from pgvector.psycopg import register_vector_async

from config import settings

_conn: Optional[psycopg.AsyncConnection] = None
_conn_lock = asyncio.Lock()


def _normalize_dsn(url: str) -> str:
    """Strip Prisma-style query params (?schema=public) that psycopg rejects."""
    if "?" in url:
        url = url.split("?", 1)[0]
    # psycopg accepts both postgres:// and postgresql://; leave as-is.
    return url


async def get_conn() -> psycopg.AsyncConnection:
    global _conn
    if _conn is None or _conn.closed:
        async with _conn_lock:
            if _conn is None or _conn.closed:
                if not settings.DATABASE_URL:
                    raise RuntimeError("DATABASE_URL not configured")
                _conn = await psycopg.AsyncConnection.connect(
                    _normalize_dsn(settings.DATABASE_URL),
                    autocommit=True,
                )
                await register_vector_async(_conn)
    return _conn


async def close_conn() -> None:
    global _conn
    if _conn and not _conn.closed:
        await _conn.close()
    _conn = None


async def fetch_all_entries() -> List[dict]:
    """Pull every FaqEntry row, used by the reindex job."""
    conn = await get_conn()
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(
            'SELECT "id", "section", "title", "url", "question", "answer" '
            'FROM "FaqEntry" ORDER BY "id"'
        )
        return await cur.fetchall()


async def write_embedding(entry_id: str, vector: List[float]) -> None:
    """Persist a single embedding vector to the FaqEntry table."""
    conn = await get_conn()
    async with conn.cursor() as cur:
        await cur.execute(
            'UPDATE "FaqEntry" SET "embedding" = %s::vector, "updatedAt" = NOW() '
            'WHERE "id" = %s',
            (vector, entry_id),
        )


async def search_similar(
    query_vector: List[float],
    top_k: int,
) -> List[Tuple[dict, float]]:
    """
    Cosine-similarity search on the FaqEntry table. Returns rows ordered by
    distance ASC (lower = more similar) along with the cosine distance.
    """
    conn = await get_conn()
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(
            'SELECT "id", "section", "title", "url", "question", "answer", '
            '       "embedding" <=> %s::vector AS distance '
            'FROM "FaqEntry" '
            'WHERE "embedding" IS NOT NULL '
            'ORDER BY "embedding" <=> %s::vector '
            'LIMIT %s',
            (query_vector, query_vector, top_k),
        )
        rows = await cur.fetchall()
    results: List[Tuple[dict, float]] = []
    for row in rows:
        distance = float(row.pop("distance"))
        results.append((row, distance))
    return results
