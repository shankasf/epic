"""Epic Vendor Services FAQ Copilot — FastAPI entrypoint."""

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from db import close_conn, get_conn
from routes.faq import router as faq_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    print(
        f"AI Service starting on port {settings.PORT} "
        f"(model={settings.OPENAI_MODEL}, embed={settings.EMBEDDING_MODEL})"
    )
    # Eagerly open the DB connection so failures show up at boot, not on
    # the first chat request.
    try:
        await get_conn()
        print("Postgres + pgvector connection ready")
    except Exception as e:
        print(f"[WARN] DB connection failed at startup: {e}")
    yield
    await close_conn()
    print("AI Service shutting down")


app = FastAPI(
    title="Epic FAQ Copilot AI Service",
    description="Retrieval + agent backend for the Epic Vendor Services FAQ copilot",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(faq_router, prefix="/ai", tags=["FAQ Copilot"])


@app.get("/")
async def root():
    return {"service": "epic-faq-copilot-ai", "version": "1.0.0"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=settings.PORT)
