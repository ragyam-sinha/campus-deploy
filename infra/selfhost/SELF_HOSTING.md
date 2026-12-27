# Self-Hosting CampusDeploy AI ($0 Stack — No Vercel, No Render)

This guide runs the **entire CampusDeploy AI platform** — frontend dashboard, Control Plane API, FastAPI RAG service, static & backend build worker, and wildcard HTTPS reverse proxy — on **one free Linux server**.

Once running, CampusDeploy replaces both Vercel and Render:
- **Platform Dashboard + API:** `https://<subdomain>.duckdns.org` (same origin — clean `SameSite=Lax` cookies)
- **Static Student Sites:** `https://<subdomain>.duckdns.org/sites/<slug>/` (served from shared Docker volume `sites_data`, with optional Supabase Storage mirror)
- **Backend Student Apps:** `https://<slug>.<subdomain>.duckdns.org` (auto-routed by `backend-worker` via Caddy Admin API over `campus-net`)
- **Static Builds:** Run directly on `backend-worker` (`static-build-job`) — GitHub Actions is completely optional!

---

## Free Resources Needed ($0/month)

| Component | Free Service | Cost |
| :--- | :--- | :--- |
| **Single Host VM** | [Oracle Cloud Always Free](https://www.oracle.com/cloud/free/) (ARM Ampere A1: up to 4 OCPU / 24 GB RAM) — or any free Linux VM / home server | **$0** |
| **Domain + Wildcard DNS** | [DuckDNS](https://www.duckdns.org/) (free subdomain + DNS-01 token for `*.yourapp.duckdns.org`) | **$0** |
| **TLS Certificates** | Caddy + Let's Encrypt automatic HTTPS | **$0** |
| **Database & `pgvector`** | Existing [Supabase Free Tier](https://supabase.com/) project (`DATABASE_URL`) | **$0** |
| **AI / Embeddings** | [Google AI Studio Free Tier](https://aistudio.google.com/apikey) (`GEMINI_API_KEY`) | **$0** |

---

## 1. Provision the Free Linux VM

1. Create an **Ubuntu 22.04/24.04** VM (Oracle Cloud Always Free Ampere A1 recommended — plenty of RAM/CPU for Docker + Railpack builds).
2. Open inbound firewall ports **80 (HTTP)** and **443 (HTTPS)** in both your cloud security list and the VM firewall (`ufw`/`iptables`):
   ```bash
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 443/udp
   ```
3. Install Docker Engine + Compose plugin:
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker "$USER"
   newgrp docker
   ```

---

## 2. Create Your Free DuckDNS Domain

1. Sign in at https://www.duckdns.org/.
2. Create a subdomain (e.g., `mycampus` → `mycampus.duckdns.org`).
3. Point it to your VM's **public IPv4 address**.
4. Copy your **DuckDNS token**.

*(DuckDNS resolves both `mycampus.duckdns.org` and `*.mycampus.duckdns.org` to your VM automatically!)*

---

## 3. Configure & Launch (Turnkey Script)

```bash
git clone https://github.com/ragyam-sinha/campus-deploy.git
cd campus-deploy
bash infra/selfhost/setup.sh
```

On the first run, `setup.sh` installs Docker (if missing), opens ports `80`/`443` in `ufw`, creates `.env.selfhost` from `.env.selfhost.example` (pre-filled with your public Supabase project ref `hwsaxavbjoegxyytuxbv`), and **auto-generates all 4 random 32-byte secrets** (`JWT_SECRET`, `ENCRYPTION_KEY`, `INTERNAL_WEBHOOK_SECRET`, `GITHUB_WEBHOOK_SECRET`).

Edit `.env.selfhost` and fill in the remaining values:
- `BASE_DOMAIN=mycampus.duckdns.org`
- `DUCKDNS_TOKEN=<your-token>`
- `FRONTEND_URL=https://mycampus.duckdns.org`
- `PUBLIC_API_URL=https://mycampus.duckdns.org`
- `GITHUB_CALLBACK_URL=https://mycampus.duckdns.org/auth/github/callback`
- `GOOGLE_CALLBACK_URL=https://mycampus.duckdns.org/auth/google/callback`
- `DATABASE_URL` password, `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_CLIENT_*`, `GOOGLE_CLIENT_*`, and `GEMINI_API_KEY`.
- Leave `GITHUB_BUILDER_REPO` and `GITHUB_BUILDER_PAT` **empty** so static sites build right on your own `backend-worker`!

*(Note: `apps/backend-worker` automatically builds repos containing a `Dockerfile` via `docker build`, or falls back to Railpack when no `Dockerfile` is present.)*

---

## 4. Update Your OAuth Callback URLs

Point your existing OAuth apps to the single self-hosted URL:
- **GitHub OAuth App** (`https://github.com/settings/developers`):
  - Homepage URL: `https://mycampus.duckdns.org`
  - Callback URL: `https://mycampus.duckdns.org/auth/github/callback`
- **Google OAuth 2.0 Client** (`https://console.cloud.google.com/auth/clients`):
  - Authorized JS origin: `https://mycampus.duckdns.org`
  - Authorized redirect URI: `https://mycampus.duckdns.org/auth/google/callback`

---

## 5. Start the Entire Platform

```bash
bash infra/selfhost/setup.sh
```

That builds all 5 containers (`caddy`, `web`, `api`, `rag-service`, `backend-worker`), starts the stack, and seeds the `pgvector` troubleshooting knowledge base automatically.

Verify health:
```bash
curl https://mycampus.duckdns.org/health
```

Now open `https://mycampus.duckdns.org` — your frontend, API, RAG service, static builder, and backend container worker are all running from **your own single platform**!

---

## Local Testing (No Domain / No DuckDNS)

If you have Docker Desktop installed locally:
```bash
cp .env.selfhost.example .env.selfhost
# Uncomment the CADDYFILE=./infra/caddy/Caddyfile.local block in .env.selfhost
docker compose --env-file .env.selfhost up -d --build
```
Then open `http://localhost`.

---

## Updating / Self-Deploying Future Pushes

Run on your VM anytime you push new commits:
```bash
bash infra/selfhost/deploy.sh main
```
Once verified, you can safely pause or delete the old Vercel project and Render services.
