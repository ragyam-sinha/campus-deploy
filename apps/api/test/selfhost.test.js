import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const TEST_PORT = 4101;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

let serverProc = null;
let tmpSitesDir = null;

async function waitForServer(url, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${url}/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Selfhost test API server did not start in time");
}

test.before(async () => {
  tmpSitesDir = await fs.mkdtemp(path.join(os.tmpdir(), "campus-sites-test-"));
  serverProc = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: "production",
      DATABASE_URL: "",
      SUPABASE_URL: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      LOCAL_SITES_DIR: tmpSitesDir,
      SERVE_WEB_DIST: "false",
      BASE_DOMAIN: "mycampus.duckdns.org",
      FRONTEND_URL: "https://mycampus.duckdns.org",
      PUBLIC_API_URL: "https://mycampus.duckdns.org",
      JWT_SECRET: "test-jwt-secret-must-be-32-chars-min",
      INTERNAL_WEBHOOK_SECRET: "test-internal-secret"
    },
    stdio: "pipe"
  });
  await waitForServer(BASE_URL);
});

test.after(async () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill("SIGTERM");
  }
  if (tmpSitesDir) {
    await fs.rm(tmpSitesDir, { recursive: true, force: true }).catch(() => {});
  }
});

test("same-origin production mode uses SameSite=Lax and reports localSitesStorage", async () => {
  const health = await fetch(`${BASE_URL}/health`).then((r) => r.json());
  assert.equal(health.config.localSitesStorage, true);

  const logout = await fetch(`${BASE_URL}/auth/logout`, { method: "POST" });
  const cookie = logout.headers.get("set-cookie") || "";
  assert.match(cookie, /SameSite=Lax/i);
  assert.match(cookie, /Secure/i);
});

test("wildcard X-Forwarded-Host fallback renders starting splash page", async () => {
  const res = await fetch(`${BASE_URL}/`, {
    headers: { "X-Forwarded-Host": "demo-backend.mycampus.duckdns.org" }
  });
  assert.equal(res.status, 503);
  const html = await res.text();
  assert.match(html, /demo-backend is starting up/);
});

test("root domain requests do not trigger wildcard splash page", async () => {
  const res = await fetch(`${BASE_URL}/does-not-exist`, {
    headers: { "X-Forwarded-Host": "mycampus.duckdns.org" }
  });
  assert.equal(res.status, 404);
});
