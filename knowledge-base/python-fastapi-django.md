# Python, FastAPI & Django Deployment Pitfalls

## `uvicorn` Host & Port Binding
Running `uvicorn app.main:app` with default settings binds to `127.0.0.1:8000`, which is unreachable from outside a container.
**Fix:** Start with:
```bash
uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
```

## Missing `requirements.txt` or Unpinned Dependencies
Python auto-builders (Railpack) require `requirements.txt` (or `pyproject.toml`) at the project root.
**Fix:** Run `pip freeze > requirements.txt` inside your virtual environment and commit it to GitHub.

## `ModuleNotFoundError` for Local Packages
FastAPI apps with nested `app/` folders fail if `app/__init__.py` is missing or the start command uses the wrong module path.
**Fix:** Add empty `__init__.py` files inside package directories and verify `uvicorn app.main:app` runs from the repository root.

## Django `ALLOWED_HOSTS` & Static Files
Django rejects requests with `DisallowedHost` when accessed via `*.duckdns.org`, `*.sslip.io`, or `*.trycloudflare.com`.
**Fix:** Read `ALLOWED_HOSTS` from an environment variable (e.g. `os.getenv("ALLOWED_HOSTS", "*").split(",")`) and add `whitenoise` for serving static assets.

## Out-of-Memory (OOM) Installing Heavy ML Wheels
Free-tier containers have a 512 MB RAM cap. Installing full CUDA `torch` builds overflows memory and disk limits.
**Fix:** Use CPU-only wheels (`--extra-index-url https://download.pytorch.org/whl/cpu`) or call hosted free APIs like Gemini Developer API instead of bundling large local weights.

## Missing `DATABASE_URL` SSL Mode on Supabase
Connecting `psycopg` or SQLAlchemy to Supabase Postgres without SSL may fail or be rejected.
**Fix:** Append `?sslmode=require` to your `DATABASE_URL` in production.
