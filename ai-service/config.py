"""Settings for the Epic FAQ Copilot AI service."""

import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    # Chat model used by the Agent. Default is a current production model;
    # override via env var if you want a different one.
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    # Embedding model. text-embedding-3-small is 1536-dim and matches the
    # vector(1536) column in the Prisma schema. If you change this you MUST
    # also change the schema and re-run the migration.
    EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "text-embedding-3-small")
    EMBEDDING_DIM: int = int(os.getenv("EMBEDDING_DIM", "1536"))

    # Postgres connection. Same database the backend connects to via Prisma.
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")

    PORT: int = int(os.getenv("PORT", "8084"))

    # How many FAQ entries to retrieve per query.
    TOP_K: int = int(os.getenv("TOP_K", "4"))
    # Cosine distance above which we treat the result as a "miss".
    # pgvector cosine distance is in [0, 2]; lower = more similar.
    # For text-embedding-3-small, paraphrased on-topic queries usually
    # land 0.30-0.65, so 0.70 catches all reasonable matches while
    # still rejecting truly off-topic questions.
    MAX_DISTANCE: float = float(os.getenv("MAX_DISTANCE", "0.70"))


settings = Settings()
