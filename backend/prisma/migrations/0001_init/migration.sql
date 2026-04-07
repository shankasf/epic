-- Enable pgvector before any other tables are created.
CREATE EXTENSION IF NOT EXISTS vector;

-- Session
CREATE TABLE "Session" (
    "id"        TEXT PRIMARY KEY,
    "name"      TEXT NOT NULL DEFAULT 'New Chat',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- Message
CREATE TABLE "Message" (
    "id"        TEXT PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "role"      TEXT NOT NULL,
    "content"   TEXT NOT NULL,
    "metadata"  JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_sessionId_fkey"
        FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE
);
CREATE INDEX "Message_sessionId_idx" ON "Message"("sessionId");

-- FaqEntry — embedding is a real pgvector column, NOT json.
CREATE TABLE "FaqEntry" (
    "id"        TEXT PRIMARY KEY,
    "section"   TEXT NOT NULL,
    "title"     TEXT NOT NULL,
    "url"       TEXT NOT NULL,
    "question"  TEXT NOT NULL,
    "answer"    TEXT NOT NULL,
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "FaqEntry_section_idx" ON "FaqEntry"("section");

-- NOTE on the embedding index:
-- For the curated 16-entry seed corpus, a sequential scan on the
-- vector column is microseconds and an IVFFlat index would suffer
-- from "little data" recall problems (pgvector even warns about it
-- explicitly). When the corpus grows past a few hundred rows, create
-- the index AFTER you have populated embeddings, e.g.:
--
--   CREATE INDEX "FaqEntry_embedding_idx"
--     ON "FaqEntry" USING ivfflat ("embedding" vector_cosine_ops)
--     WITH (lists = 100);
--
-- (or use HNSW for better recall on small/medium corpora.)

-- MessageCitation
CREATE TABLE "MessageCitation" (
    "id"         TEXT PRIMARY KEY,
    "messageId"  TEXT NOT NULL,
    "faqEntryId" TEXT NOT NULL,
    "score"      DOUBLE PRECISION NOT NULL,
    "rank"       INTEGER NOT NULL,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MessageCitation_messageId_fkey"
        FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE,
    CONSTRAINT "MessageCitation_faqEntryId_fkey"
        FOREIGN KEY ("faqEntryId") REFERENCES "FaqEntry"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "MessageCitation_messageId_faqEntryId_key"
    ON "MessageCitation"("messageId", "faqEntryId");
CREATE INDEX "MessageCitation_messageId_idx"
    ON "MessageCitation"("messageId");
