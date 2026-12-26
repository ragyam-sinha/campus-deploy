# CampusDeploy AI

Free student hosting & deployment platform with **Retrieval-Augmented Generation (RAG)** for automated build-error debugging (`Fix My Build`), pre-build validation, and semantic campus project showcase.

## Live Links

| Resource | Link |
| :--- | :--- |
| **Live App (Vercel Production)** | https://campus-deploy-rose.vercel.app |
| **Public Showcase** | https://campus-deploy-rose.vercel.app/showcase |
| **Sign In** | https://campus-deploy-rose.vercel.app/login |
| **GitHub Repository** | https://github.com/ragyam-sinha/campus-deploy |
| **Supabase Project Dashboard** | https://supabase.com/dashboard/project/hwsaxavbjoegxyytuxbv |
| **Deploy Backend on Render** | https://dashboard.render.com/blueprints *(select `ragyam-sinha/campus-deploy` — uses `render.yaml`)* |

> **Local dev URLs:** Web `http://localhost:5173` · Control Plane API `http://localhost:4000` · RAG FastAPI `http://localhost:8000`

## Monorepo Structure

- `apps/web` — React + Vite + Tailwind + Zustand + TanStack Query dashboard (**Vercel Free**)
- `apps/api` — Node.js/Express Control Plane, GitHub OAuth, SSE log streaming, static proxy (`/sites/:slug/*`), `pg-boss` queue, embedded KB RAG fallback (**Render Free**)
- `apps/rag-service` — Python 3.12/FastAPI RAG microservice with Gemini 768-dim embeddings & hybrid `pgvector` + FTS retrieval (**Render Free**)
- `apps/backend-worker` — Phase 3–4 Docker + Railpack full-stack runner with 15-min auto-sleep & crash watcher (Oracle Free / Local Docker)
- `knowledge-base/` — Curated Markdown troubleshooting guides seeded into `pgvector` (23 sections)
- `infra/supabase/` — SQL migrations (`001_core_tables.sql`–`005_public_showcase_read.sql`)
- `infra/caddy/` — Custom Caddy build (`caddy-dns/duckdns`) for wildcard HTTPS subdomains
- `.github/workflows/` — Isolated `static-builder.yml` & `keep-supabase-alive.yml`
- `render.yaml` — One-click Render Blueprint for `campus-deploy-api` & `campus-deploy-rag`

## Quick Start (Local Development)

1. Copy env templates from `.env.example` into `apps/api/.env`, `apps/rag-service/.env`, and `apps/backend-worker/.env`.
2. Run the SQL files in `infra/supabase/` inside your Supabase SQL Editor in order (`001`–`005`).
3. Install dependencies:
   ```bash
   npm run install:api
   npm run install:web
   npm run install:worker
   ```
4. Start all 3 services:
   ```bash
   # Terminal 1: Control Plane API
   npm run dev:api

   # Terminal 2: Student Dashboard
   npm run dev:web

   # Terminal 3: RAG Service (Python 3.12)
   cd apps/rag-service
   python -m venv .venv
   .venv/Scripts/pip install -r requirements.txt
   .venv/Scripts/python scripts/ingest_kb.py
   .venv/Scripts/uvicorn app.main:app --reload --port 8000
   ```

## Tests

```bash
npm test --prefix apps/api   # 20 unit & integration tests
npm run build --prefix apps/web
```

## Security Notes

- Generate secrets via:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- Student environment variables are encrypted at rest using AES-256-GCM and redacted from all logs.
- `POST /api/internal/build-callback` requires the `x-internal-secret` header matching `INTERNAL_WEBHOOK_SECRET`.
- Backend containers run non-root with `--memory="512m"`, `--cpus="0.5"`, and `--pids-limit=64`.
- All `.env` files and secrets are excluded by `.gitignore`.
