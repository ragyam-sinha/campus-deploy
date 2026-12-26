# CampusDeploy AI Platform Limits & Troubleshooting

## Container Resource Guardrails
Every student backend container runs with strict isolation limits to keep the free tier fair:
- **RAM:** `512 MB` (`--memory="512m"`) — Exit code `137` indicates an Out-of-Memory (OOM) kill.
- **CPU:** `0.5 vCPU` (`--cpus="0.5"`)
- **PIDs:** `64` processes (`--pids-limit=64`) — Prevents fork bombs and runaway worker pools.
- **Build Timeout:** `5 minutes` (300 seconds) for both GitHub Actions static builds and Railpack backend builds.

## Auto-Sleep (Scale-to-Zero)
Idle backend containers automatically stop after **15 minutes** without traffic. The first incoming HTTP request shows a *"Waking up student server..."* splash page and restarts the container.

## Static Artifact Limits
- Maximum uploaded bundle size per deployment: **50 MB**
- Only upload built output directories (`dist`, `build`, `out`), never `node_modules/`.
- Projects are capped at **10 projects per student** and **20 deployments per hour**.

## Secret Handling
- All student environment variables are encrypted at rest with **AES-256-GCM**.
- Decrypted secret values are automatically masked (`***REDACTED***`) in live SSE logs and saved build logs.
- Never print `process.env` or `os.environ` inside build scripts.

## Fixing Exit Code 137 (OOM Killed)
If your build or container exits with code `137`:
1. Set `NODE_OPTIONS=--max-old-space-size=384` for Node/Vite builds.
2. Reduce concurrent Gunicorn/Uvicorn workers to `--workers 1`.
3. Remove unused heavy dependencies or large image assets from the bundle.
