#!/usr/bin/env bash
set -euo pipefail

# Turnkey Ubuntu setup script for CampusDeploy AI ($0 single-host stack).
# Installs Docker (if missing), opens ports 80/443, prepares .env.selfhost with
# generated 32-byte secrets, starts all services, and seeds pgvector KB.
#
# Usage: bash infra/selfhost/setup.sh

ENV_FILE=".env.selfhost"

echo "==> CampusDeploy AI — Single-Host Free Self-Hosting Setup"

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker Engine..."
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker "$USER" || true
  echo "INFO: Docker installed. If you hit permission errors below, re-login or run 'newgrp docker'."
fi

if command -v ufw >/dev/null 2>&1; then
  echo "==> Allowing HTTP (80) and HTTPS (443) through ufw..."
  sudo ufw allow 80/tcp || true
  sudo ufw allow 443/tcp || true
  sudo ufw allow 443/udp || true
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "==> Creating $ENV_FILE from .env.selfhost.example with generated secrets..."
  cp .env.selfhost.example "$ENV_FILE"

  gen_hex() {
    if command -v openssl >/dev/null 2>&1; then
      openssl rand -hex 32
    else
      node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    fi
  }

  JWT_VAL=$(gen_hex)
  ENC_VAL=$(gen_hex)
  INT_VAL=$(gen_hex)
  WH_VAL=$(gen_hex)

  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=${JWT_VAL}|" "$ENV_FILE"
  sed -i "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=${ENC_VAL}|" "$ENV_FILE"
  sed -i "s|^INTERNAL_WEBHOOK_SECRET=.*|INTERNAL_WEBHOOK_SECRET=${INT_VAL}|" "$ENV_FILE"
  sed -i "s|^GITHUB_WEBHOOK_SECRET=.*|GITHUB_WEBHOOK_SECRET=${WH_VAL}|" "$ENV_FILE"

  echo ""
  echo "ACTION REQUIRED: Edit $ENV_FILE and fill in:"
  echo "  - BASE_DOMAIN & DUCKDNS_TOKEN (from https://www.duckdns.org/)"
  echo "  - FRONTEND_URL, PUBLIC_API_URL, GITHUB_CALLBACK_URL, GOOGLE_CALLBACK_URL"
  echo "  - DATABASE_URL password & SUPABASE_SERVICE_ROLE_KEY"
  echo "  - GITHUB_CLIENT_ID / SECRET, GOOGLE_CLIENT_ID / SECRET, GEMINI_API_KEY"
  echo "Then re-run: bash infra/selfhost/setup.sh"
  exit 0
fi

echo "==> Building and launching CampusDeploy AI stack..."
docker compose --env-file "$ENV_FILE" up -d --build

echo "==> Seeding pgvector troubleshooting knowledge base..."
docker compose --env-file "$ENV_FILE" exec -T rag-service python scripts/ingest_kb.py || \
  echo "WARN: KB ingest skipped (check DATABASE_URL and GEMINI_API_KEY in $ENV_FILE)."

echo "==> Stack status:"
docker compose --env-file "$ENV_FILE" ps
