#!/usr/bin/env bash
set -euo pipefail

# One-command self-host deploy / update script for CampusDeploy AI.
# Usage: bash infra/selfhost/deploy.sh [branch]

BRANCH="${1:-main}"
ENV_FILE=".env.selfhost"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: $ENV_FILE not found."
  echo "Copy .env.selfhost.example to .env.selfhost and fill in your secrets first."
  exit 1
fi

echo "==> Pulling latest code from origin/${BRANCH}..."
git pull --ff-only origin "$BRANCH"

echo "==> Building and starting CampusDeploy AI stack..."
docker compose --env-file "$ENV_FILE" up -d --build

echo "==> Checking container status..."
docker compose --env-file "$ENV_FILE" ps

PUBLIC_URL=$(grep -E '^PUBLIC_API_URL=' "$ENV_FILE" | head -n1 | cut -d'=' -f2-)
if [ -n "$PUBLIC_URL" ]; then
  echo "==> Probing ${PUBLIC_URL}/health ..."
  for i in $(seq 1 15); do
    if curl -fsS "${PUBLIC_URL}/health" >/dev/null 2>&1; then
      echo "==> CampusDeploy AI is healthy at ${PUBLIC_URL}"
      exit 0
    fi
    sleep 2
  done
  echo "WARN: Health check did not respond yet. Run: docker compose --env-file $ENV_FILE logs -f api caddy"
fi
