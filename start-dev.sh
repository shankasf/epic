#!/usr/bin/env bash
# Start backend, AI service, and frontend together for local development.
# Ctrl+C stops all three.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ ! -f "$ROOT/.env" ]; then
  echo "ERROR: $ROOT/.env not found. Copy .env.example to .env and fill in values."
  exit 1
fi

# Export everything in .env so child processes inherit it.
set -a
# shellcheck disable=SC1091
source "$ROOT/.env"
set +a

cleanup() {
  echo ""
  echo "Stopping services..."
  kill 0
}
trap cleanup EXIT INT TERM

# Make sure DB schema is up to date.
echo "[1/4] Applying Prisma migrations..."
(cd "$ROOT/backend" && npx prisma migrate deploy)

# AI service first so the seed step can call it.
echo "[2/4] Starting AI service on :8084 ..."
(
  cd "$ROOT/ai-service"
  if [ ! -d venv ]; then
    python3 -m venv venv
    ./venv/bin/pip install -q -r requirements.txt
  fi
  ./venv/bin/uvicorn main:app --host 0.0.0.0 --port 8084 --reload
) &

# Wait for AI service to be ready (up to ~30s).
for i in {1..30}; do
  if curl -sf http://localhost:8084/ai/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

# Seed (idempotent).
echo "[3/4] Seeding FAQ data + embeddings..."
(cd "$ROOT/backend" && npm run seed) || echo "Seed failed — continuing anyway."

# Backend.
echo "[4/4] Starting backend on :3001 and frontend on :5173 ..."
(cd "$ROOT/backend" && npm run dev) &
(cd "$ROOT/frontend" && npm run dev) &

wait
