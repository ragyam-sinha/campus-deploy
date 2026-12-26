# CampusDeploy AI

Free student hosting & deployment platform with **Retrieval-Augmented Generation (RAG)** for automated build-error debugging (`Fix My Build`), pre-build validation, and semantic campus project showcase.

## Monorepo Structure

- `apps/web` — React + Vite + Tailwind + Zustand + TanStack Query dashboard (Vercel Free)
- `apps/api` — Node.js/Express Control Plane, GitHub OAuth, SSE log streaming, static proxy (`/sites/:slug/*`), `pg-boss` queue (Render Free)
- `apps/rag-service` — Python/FastAPI RAG microservice with Gemini 768-dim embeddings & hybrid `pgvector` + FTS retrieval (Render Free)
- `apps/backend-worker` — Phase 3–4 Docker + Railpack full-stack runner with 15-min auto-sleep & crash watcher (Oracle Free / Local Docker)
- `knowledge-base/` — Curated Markdown troubleshooting guides seeded into `pgvector`
- `infra/supabase/` — SQL migrations (`001_core_tables.sql`, `002_pgvector_rag.sql`, `003_storage_buckets.sql`)
- `infra/caddy/` — Custom Caddy build (`caddy-dns/duckdns`) for wildcard HTTPS subdomains
- `.github/workflows/` — Isolated `static-builder.yml` & `keep-supabase-alive.yml`

## Quick Start

1. Copy env templates from `.env.example` into `apps/api/.env`, `apps/rag-service/.env`, and `apps/web/.env`.
2. Run the SQL files in `infra/supabase/` inside your Supabase SQL Editor in order (`001`, `002`, `003`).
3. Install dependencies:
   ```bash
   npm run install:api
   npm run install:web
   npm run install:worker
   ```
4. Start services:
   ```bash
   # Terminal 1: Control Plane API
   npm run dev:api

   # Terminal 2: Student Dashboard
   npm run dev:web

   # Terminal 3: RAG Service (requires Python 3.11+)
   cd apps/rag-service
   pip install -r requirements.txt
   python scripts/ingest_kb.py
   uvicorn app.main:app --reload --port 8000
   ```

## Security Notes

- Generate secrets via:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- Student environment variables are encrypted at rest using AES-256-GCM and redacted from all logs.
- `POST /api/internal/build-callback` requires the `x-internal-secret` header matching `INTERNAL_WEBHOOK_SECRET`.
- Backend containers run non-root with `--memory="512m"`, `--cpus="0.5"`, and `--pids-limit=64`.
