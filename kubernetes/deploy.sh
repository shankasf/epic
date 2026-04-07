#!/usr/bin/env bash
# Deploy Epic FAQ Copilot to k3s.
#
# Reads the project-root .env, creates a ConfigMap (non-secret) and a
# Secret (sensitive), then applies the deployment manifest.
#
# Usage:
#   ./kubernetes/deploy.sh           # apply manifests, leave pods as-is
#   ./kubernetes/deploy.sh --restart  # apply manifests, then rollout-restart pods

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_DIR/.env"

if [ ! -f "$ENV_FILE" ]; then
    echo "Error: .env file not found at $ENV_FILE"
    exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

# Make sure namespace exists before creating configmap/secret in it.
kubectl get ns epic-faq-copilot >/dev/null 2>&1 || kubectl create ns epic-faq-copilot

echo "Creating ConfigMap..."
kubectl create configmap epic-faq-copilot-config \
    --namespace=epic-faq-copilot \
    --from-literal=PORT="${PORT:-3001}" \
    --from-literal=AI_SERVICE_URL="${AI_SERVICE_URL:-http://ai-service:8084}" \
    --from-literal=CORS_ORIGIN="${CORS_ORIGIN:-https://epic.callsphere.tech}" \
    --from-literal=OPENAI_MODEL="${OPENAI_MODEL:-gpt-4o-mini}" \
    --from-literal=EMBEDDING_MODEL="${EMBEDDING_MODEL:-text-embedding-3-small}" \
    --from-literal=TOP_K="${TOP_K:-4}" \
    --from-literal=MAX_DISTANCE="${MAX_DISTANCE:-0.55}" \
    --dry-run=client -o yaml | kubectl apply -f -

echo "Creating Secret..."
kubectl create secret generic epic-faq-copilot-secret \
    --namespace=epic-faq-copilot \
    --from-literal=DATABASE_URL="${DATABASE_URL}" \
    --from-literal=OPENAI_API_KEY="${OPENAI_API_KEY}" \
    --dry-run=client -o yaml | kubectl apply -f -

echo "Applying deployment manifest..."
kubectl apply -f "$SCRIPT_DIR/deployment.yaml"

if [ "${1:-}" == "--restart" ]; then
    echo "Restarting deployments..."
    kubectl rollout restart deployment/ai-service -n epic-faq-copilot
    kubectl rollout restart deployment/backend    -n epic-faq-copilot
    kubectl rollout restart deployment/frontend   -n epic-faq-copilot
fi

echo "Deploy complete. Watching pods..."
kubectl get pods -n epic-faq-copilot
