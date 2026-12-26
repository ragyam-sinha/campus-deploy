import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import jwt from "jsonwebtoken";
import { publishLog, subscribeLog } from "../src/services/logBus.service.js";
import {
  validateRepoWithRag,
  diagnoseBuildWithRag,
  searchShowcaseWithRag
} from "../src/services/ragClient.service.js";

const TEST_PORT = 4099;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TEST_JWT_SECRET = "test-jwt-secret-must-be-32-chars-min";
const TEST_INTERNAL_SECRET = "test-internal-webhook-secret-xyz";
const TEST_WEBHOOK_SECRET = "test-github-webhook-secret-abc";

const validJwt = jwt.sign(
  { sub: "00000000-0000-0000-0000-000000000001", username: "student-test", githubId: 42 },
  TEST_JWT_SECRET,
  { expiresIn: "1h" }
);

let serverProc = null;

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
  throw new Error("Test API server did not start in time");
}

test.before(async () => {
  serverProc = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: "test",
      DATABASE_URL: "",
      SUPABASE_URL: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      GITHUB_CLIENT_ID: "",
      GITHUB_CLIENT_SECRET: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      JWT_SECRET: TEST_JWT_SECRET,
      INTERNAL_WEBHOOK_SECRET: TEST_INTERNAL_SECRET,
      GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      RAG_SERVICE_URL: "http://127.0.0.1:19999",
      FRONTEND_URL: "http://localhost:5173"
    },
    stdio: "pipe"
  });
  await waitForServer(BASE_URL);
});

test.after(() => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill("SIGTERM");
  }
});

test("GET /health returns status ok + security headers + CORS", async () => {
  const res = await fetch(`${BASE_URL}/health`, {
    headers: { Origin: "http://localhost:5173" }
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");

  const body = await res.json();
  assert.equal(body.service, "campus-deploy-api");
  assert.equal(body.status, "ok");
  assert.equal(body.db.ok, false);
  assert.equal(body.rag.ok, true);
  assert.equal(body.rag.mode, "embedded-kb");
});

test("Auth guards block unauthenticated & forged JWT requests", async () => {
  const r1 = await fetch(`${BASE_URL}/auth/me`);
  assert.equal(r1.status, 401);

  const r2 = await fetch(`${BASE_URL}/auth/me`, {
    headers: { Cookie: "campus_session=forged.token.value" }
  });
  assert.equal(r2.status, 401);

  const r3 = await fetch(`${BASE_URL}/api/projects`);
  assert.equal(r3.status, 401);

  const r4 = await fetch(`${BASE_URL}/api/projects/abc/deploy`, { method: "POST" });
  assert.equal(r4.status, 401);

  const r5 = await fetch(`${BASE_URL}/api/deployments/abc/logs/stream`);
  assert.equal(r5.status, 401);
});

test("POST /auth/logout clears session cookie", async () => {
  const res = await fetch(`${BASE_URL}/auth/logout`, { method: "POST" });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.match(res.headers.get("set-cookie") || "", /campus_session=/);
});

test("GET /auth/github and GET /auth/google return 503 when OAuth keys are unset", async () => {
  const gh = await fetch(`${BASE_URL}/auth/github`, { redirect: "manual" });
  assert.equal(gh.status, 503);

  const google = await fetch(`${BASE_URL}/auth/google`, { redirect: "manual" });
  assert.equal(google.status, 503);

  const health = await fetch(`${BASE_URL}/health`).then((r) => r.json());
  assert.equal(health.config.googleOAuth, false);
});

test("POST /api/projects validates payload with Zod before hitting DB", async () => {
  const bad = await fetch(`${BASE_URL}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: `campus_session=${validJwt}`
    },
    body: JSON.stringify({
      name: "A",
      slug: "INVALID SLUG!!",
      repo_full_name: "not-a-repo"
    })
  });
  assert.equal(bad.status, 400);
  const body = await bad.json();
  assert.equal(body.error, "Validation failed");
  assert.ok(body.details.fieldErrors.name);
  assert.ok(body.details.fieldErrors.slug);
  assert.ok(body.details.fieldErrors.repo_full_name);
});

test("PUT /api/projects/:id/env rejects invalid env var key format", async () => {
  const res = await fetch(`${BASE_URL}/api/projects/00000000-0000-0000-0000-000000000001/env`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: `campus_session=${validJwt}`
    },
    body: JSON.stringify({
      vars: [{ key: "123-BAD KEY", value: "secret" }]
    })
  });
  assert.equal(res.status, 400);
});

test("POST /api/internal/build-callback enforces x-internal-secret & field validation", async () => {
  const noSecret = await fetch(`${BASE_URL}/api/internal/build-callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deployment_id: "1", project_id: "2", status: "ready" })
  });
  assert.equal(noSecret.status, 401);

  const badSecret = await fetch(`${BASE_URL}/api/internal/build-callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-secret": "wrong" },
    body: JSON.stringify({ deployment_id: "1", project_id: "2", status: "ready" })
  });
  assert.equal(badSecret.status, 401);

  const missingFields = await fetch(`${BASE_URL}/api/internal/build-callback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-secret": TEST_INTERNAL_SECRET
    },
    body: JSON.stringify({})
  });
  assert.equal(missingFields.status, 400);
});

test("POST /api/webhooks/github verifies HMAC SHA-256 signature", async () => {
  const badSig = await fetch(`${BASE_URL}/api/webhooks/github`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-github-event": "push",
      "x-hub-signature-256": "sha256=deadbeef"
    },
    body: JSON.stringify({ ref: "refs/heads/main" })
  });
  assert.equal(badSig.status, 401);

  const crypto = await import("crypto");
  const payload = JSON.stringify({ action: "opened" });
  const sig = "sha256=" + crypto.createHmac("sha256", TEST_WEBHOOK_SECRET).update(payload).digest("hex");
  const ignoredEvent = await fetch(`${BASE_URL}/api/webhooks/github`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-github-event": "ping",
      "x-hub-signature-256": sig
    },
    body: payload
  });
  assert.equal(ignoredEvent.status, 200);
  const body = await ignoredEvent.json();
  assert.equal(body.ignored, true);
});

test("Public, proxy, and 404 routes respond gracefully", async () => {
  const showcase = await fetch(`${BASE_URL}/api/public/showcase`);
  assert.equal(showcase.status, 503);

  const profile = await fetch(`${BASE_URL}/api/public/users/octocat`);
  assert.equal(profile.status, 503);

  const site = await fetch(`${BASE_URL}/sites/demo-app/`);
  assert.equal(site.status, 503);

  const notFound = await fetch(`${BASE_URL}/api/does-not-exist`);
  assert.equal(notFound.status, 404);
});

test("logBus pub/sub delivers events and cleans up on unsubscribe", () => {
  const received = [];
  const unsub = subscribeLog("dep-1", (evt) => received.push(evt));
  publishLog("dep-1", { type: "log", chunk: "Installing...\n" });
  unsub();
  publishLog("dep-1", { type: "log", chunk: "Should not arrive\n" });

  assert.equal(received.length, 1);
  assert.equal(received[0].chunk, "Installing...\n");
  assert.ok(received[0].timestamp);
});

test("ragClient returns valid diagnosis from FastAPI or embedded KB fallback", async () => {
  const val = await validateRepoWithRag({ repo_full_name: "a/b", branch: "main", files: {} });
  assert.equal(val.rag_available, true);
  assert.equal(val.detected.framework, "static");

  const diag = await diagnoseBuildWithRag({ deployment_id: "1", framework: "vite", raw_logs: "ERR! ERESOLVE" });
  assert.ok(diag && diag.root_cause);

  const search = await searchShowcaseWithRag("python ai");
  assert.ok(Array.isArray(search.results));
});
