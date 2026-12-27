<div align="center">

# CampusDeploy AI

**A $0-cost student hosting & deployment platform with built-in RAG error debugging.**

Deploy GitHub projects in one click, debug failed builds with real framework docs, and showcase campus projects with natural-language search — no credit card or custom domain required.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-7c3aed?style=for-the-badge&logo=vercel&logoColor=white)](https://campus-deploy-rose.vercel.app)
[![GitHub Repo](https://img.shields.io/badge/Source-GitHub-1f1a38?style=for-the-badge&logo=github&logoColor=white)](https://github.com/ragyam-sinha/campus-deploy)
[![Supabase](https://img.shields.io/badge/Database-Supabase_pgvector-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/dashboard/project/hwsaxavbjoegxyytuxbv)
[![Render](https://img.shields.io/badge/Backend-Render_Blueprint-46e3b7?style=for-the-badge&logo=render&logoColor=1f1a38)](https://dashboard.render.com/blueprints)

[Live Showcase](https://campus-deploy-rose.vercel.app/showcase) · [Sign In](https://campus-deploy-rose.vercel.app/login) · [Architecture](#how-it-works) · [Local Setup](#running-locally) · [Deploy Your Own](#deploying-for-free)

</div>

---

## Why I Built This

Every hackathon and semester project demo hits the same three walls:

1. **Cloud hosting asks for a credit card.** Students just need a clean HTTPS link to share with professors, judges, and recruiters.
2. **Build errors eat hours.** A missing `PORT` binding, Vite base path mismatch, or `ERESOLVE` conflict can stall a beginner right before a deadline.
3. **Great student work stays buried.** Campus projects sit scattered in private GitHub repos where nobody can find or learn from them.

**CampusDeploy AI** puts all three in one free, open-source platform built on free-tier infrastructure and targeted **Retrieval-Augmented Generation (RAG)**.

---

## Live Links

| What | URL |
| :--- | :--- |
| **Live Website (Vercel Production)** | https://campus-deploy-rose.vercel.app |
| **Public Project Showcase** | https://campus-deploy-rose.vercel.app/showcase |
| **Sign In (Google & GitHub)** | https://campus-deploy-rose.vercel.app/login |
| **Live Control Plane API (Render)** | https://campus-deploy-api.onrender.com/health |
| **Live FastAPI RAG Service (Render)** | https://campus-deploy-rag.onrender.com/health |
| **Public Self-Hosted App (`/sites/` Proxy)** | https://campus-deploy-api.onrender.com/sites/campus-deploy/ |
| **Source Code** | https://github.com/ragyam-sinha/campus-deploy |
| **Database & Vector Store** | https://supabase.com/dashboard/project/hwsaxavbjoegxyytuxbv |

---

## What It Does

- **One-Click GitHub Deployments** — Sign in with **Google OAuth 2.0** or **GitHub OAuth** (accounts link automatically by verified email, with `.edu`/`.ac.*` auto-verification), pick a repo and branch, and deploy straight from your dashboard or on `git push` via HMAC-verified webhooks.
- **Zero-Domain URLs** — Static sites serve cleanly at `/sites/{slug}/` via Supabase Storage; full-stack backends support wildcard HTTPS with DuckDNS + Caddy (`*.yourapp.duckdns.org`).
- **Live Build Logs** — Stream build output in real time over Server-Sent Events (SSE) with automatic secret masking.
- **RAG "Fix My Build" Debugger** — Instead of dumping a raw 500-line error log on you, the pipeline strips noise and ANSI codes, searches curated troubleshooting guides + past fixes in `pgvector`, and returns a structured fix card with root cause, explanation, and copyable command.
- **Pre-Build Repo Validator** — Checks `package.json`, `requirements.txt`, and `vite.config.js` right after you pick a repo to catch missing start scripts, base paths, and env variable keys *before* you hit deploy.
- **Semantic Campus Showcase & Portfolios** — Every student gets a public portfolio page (`/@username`), and public projects are indexed so visitors can search naturally (e.g., *"AI apps built with Python"*).
- **Scale-to-Zero Backend Worker** *(Phase 3–4)* — Auto-containerizes Node, Python, and Java apps with Railpack, puts idle containers to sleep after 15 minutes with a wake splash screen, and forwards runtime crashes straight to the RAG debugger.

---

## How It Works

```text
  Student Browser (apps/web — React + Vite on Vercel)
           │
           │  REST + HTTP-only JWT cookie + SSE logs
           ▼
  Control Plane API (apps/api — Node/Express on Render)
           │
           ├──► Supabase Postgres + pgvector + Storage
           │      • Users, projects, encrypted env vars, deployments
           │      • pg-boss job queue (no Redis required)
           │      • Private `deployments` bucket for static builds
           │
           ├──► GitHub Actions (static-builder.yml)
           │      • Clones student repo → builds dist/ → uploads to Supabase
           │      • Calls back POST /api/internal/build-callback
           │
           ├──► RAG Service (apps/rag-service — FastAPI on Render)
           │      • Log pruner + hybrid search (pgvector cosine + Postgres FTS)
           │      • Gemini API for structured Fix Cards & 768-dim embeddings
           │      • Built-in Node KB fallback when FastAPI is offline
           │
           └──► Backend Worker (apps/backend-worker — Docker + Railpack + Caddy)
                  • Resource-capped containers (512 MB RAM, 0.5 CPU, 64 PIDs)
                  • 15-min auto-sleep + crash watcher → RAG debugger
```

---

## Tech Stack

| Layer | Built With | Free Host |
| :--- | :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Zustand, TanStack Query | Vercel Hobby |
| **Control Plane API** | Node.js 22, Express, `pg`, `pg-boss`, Zod, Helmet | Render Free |
| **RAG Service** | Python 3.12, FastAPI, `psycopg`, `pgvector`, `google-genai` | Render Free |
| **Database & Storage** | PostgreSQL 17, `pgvector` (768-dim HNSW + GIN FTS), Storage | Supabase Free |
| **Static Builds** | GitHub Actions (`repository_dispatch`) | GitHub Free |
| **Backend Hosting** *(optional)* | Docker, Railpack, Caddy (`caddy-dns/duckdns`) | Local / Oracle Free |

---

## Project Layout

```text
campus-deploy/
├── apps/
│   ├── web/                # React + Vite dashboard (Vercel)
│   ├── api/                # Express Control Plane, OAuth, SSE, static proxy, embedded RAG
│   ├── rag-service/        # FastAPI RAG microservice + knowledge-base ingest script
│   └── backend-worker/     # Railpack + Docker runner, auto-sleep, crash watcher
├── knowledge-base/         # Curated Markdown troubleshooting guides (23 sections)
├── infra/
│   ├── supabase/           # SQL migrations (001_core_tables → 006_google_oauth)
│   └── caddy/              # Custom Caddy Dockerfile & wildcard Caddyfile
├── .github/workflows/      # static-builder.yml & keep-supabase-alive.yml
├── render.yaml             # Render Blueprint (API + RAG service)
├── .env.example            # Full environment variable reference
└── package.json            # Root helper scripts
```

---

## Running Locally

### Prerequisites
- **Node.js 20+** and **npm**
- **Python 3.11+** *(optional — `apps/api` falls back to its built-in knowledge-base RAG engine if FastAPI isn't running)*
- **Docker Desktop** *(optional — only needed for `apps/backend-worker`)*
- Free accounts on [Supabase](https://supabase.com) and [GitHub](https://github.com/settings/developers) *(plus [Google AI Studio](https://aistudio.google.com/apikey) for Gemini embeddings/prose)*

### 1. Clone & install

```bash
git clone https://github.com/ragyam-sinha/campus-deploy.git
cd campus-deploy

npm run install:api
npm run install:web
npm run install:worker
```

### 2. Set up Supabase

Run the SQL migrations in order inside your Supabase **SQL Editor**:
1. `infra/supabase/001_core_tables.sql`
2. `infra/supabase/002_pgvector_rag.sql`
3. `infra/supabase/003_storage_buckets.sql`
4. `infra/supabase/004_enable_rls_security.sql`
5. `infra/supabase/005_public_showcase_read.sql`
6. `infra/supabase/006_google_oauth.sql`

### 3. Configure environment variables

Copy the relevant keys from `.env.example` into:
- `apps/api/.env`
- `apps/rag-service/.env`
- `apps/backend-worker/.env` *(optional)*

Generate 32-byte secrets quickly with Node:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

For **GitHub OAuth**, register a local app at https://github.com/settings/applications/new with:
- **Homepage URL:** `http://localhost:5173`
- **Callback URL:** `http://localhost:4000/auth/github/callback`

For **Google OAuth 2.0**, create a Web application client at https://console.cloud.google.com/auth/clients with:
- **Authorized JavaScript origins:** `http://localhost:4000`, `http://localhost:5173`
- **Authorized redirect URI:** `http://localhost:4000/auth/google/callback`

### 4. Start the services

Open three terminals:

```bash
# 1. Control Plane API (http://localhost:4000)
npm run dev:api

# 2. Frontend Dashboard (http://localhost:5173)
npm run dev:web

# 3. FastAPI RAG Service (http://localhost:8000)
cd apps/rag-service
python -m venv .venv
.venv\Scripts\activate      # or: source .venv/bin/activate
pip install -r requirements.txt
python scripts/ingest_kb.py # seeds all 23 troubleshooting chunks into pgvector
uvicorn app.main:app --reload --port 8000
```

### 5. Run the checks

```bash
npm test --prefix apps/api      # 20 unit & integration tests
npm run build --prefix apps/web # Production Vite build check
```

---

## Deploying for Free

### Option A — Single-Host Self-Hosting (Recommended — No Vercel, No Render)
Run the entire platform (`web`, `api`, `rag-service`, `backend-worker`, and wildcard HTTPS Caddy) on **one free Linux VM** (e.g., Oracle Cloud Always Free + DuckDNS):
```bash
cp .env.selfhost.example .env.selfhost
bash infra/selfhost/deploy.sh main
```
See [infra/selfhost/SELF_HOSTING.md](infra/selfhost/SELF_HOSTING.md) for the full step-by-step $0 setup guide.

### Option B — Split Free-Tier PaaS (Legacy)
1. **Frontend (Vercel Hobby):** Import `ragyam-sinha/campus-deploy`, set **Root Directory** to `apps/web`, and add `VITE_API_URL` pointing to your deployed API. (`apps/web/vercel.json` handles SPA rewrites.)
2. **Backend API & RAG (Render Free):** Open https://dashboard.render.com/blueprints, connect this repo, and let `render.yaml` create both `campus-deploy-api` and `campus-deploy-rag`.
3. **GitHub Actions Secrets:** In *Settings → Secrets and variables → Actions*, add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CALLBACK_URL`, and `INTERNAL_WEBHOOK_SECRET` so `static-builder.yml` and the 5-day `keep-supabase-alive.yml` cron work automatically.

---

## Security & Sandboxing

- **Encrypted secrets at rest:** Student env vars and GitHub tokens use **AES-256-GCM** with random IVs and auth tags.
- **Log redaction:** Secret values are scrubbed (`***REDACTED***`) before streaming over SSE or persisting to Postgres.
- **Signed callbacks & webhooks:** GitHub webhooks verify HMAC SHA-256 (`timingSafeEqual`); internal CI callbacks require `x-internal-secret`.
- **Locked-down database:** Row Level Security (RLS) is enabled across all 7 tables. Public reads expose only non-sensitive metadata for `is_public = true` projects.
- **Container limits:** Runtime containers run non-root with `--memory="512m"`, `--cpus="0.5"`, `--pids-limit=64`, and no privileged mode or Docker socket mount.

---

## Contributing

Contributions are always welcome — especially new troubleshooting guides inside `knowledge-base/`!

1. Fork the repository and create a branch (`git checkout -b fix/my-improvement`).
2. Make your changes and run `npm test --prefix apps/api` + `npm run build --prefix apps/web`.
3. Open a pull request describing what you changed and why.

## License

MIT — feel free to use, modify, and build on it for your college or hackathon.
