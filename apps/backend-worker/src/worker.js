import dotenv from "dotenv";
import PgBoss from "pg-boss";
import { buildImageWithRailpack } from "./builder.js";
import { buildStaticSiteLocally } from "./staticBuilder.js";
import { startContainer } from "./runner.js";
import { waitForHealthy } from "./healthCheck.js";
import { isAlwaysOnSlug, registerContainer, startAutoSleepMonitor } from "./autoSleep.js";
import { syncCaddyRoute } from "./caddyClient.js";
import { startCrashWatcher } from "./crashWatcher.js";

dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL;
const API_INTERNAL_URL = (process.env.API_INTERNAL_URL || "http://localhost:4000").replace(/\/+$/, "");
const PUBLIC_API_URL = (process.env.PUBLIC_API_URL || API_INTERNAL_URL).replace(/\/+$/, "");
const INTERNAL_WEBHOOK_SECRET = process.env.INTERNAL_WEBHOOK_SECRET || "dev-internal-secret";
const BASE_DOMAIN = (process.env.BASE_DOMAIN || "").trim().toLowerCase();

async function sendCallback(payload) {
  try {
    await fetch(`${API_INTERNAL_URL}/api/internal/build-callback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": INTERNAL_WEBHOOK_SECRET
      },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.error("[worker] callback failed:", err.message);
  }
}

async function handleBackendBuild(job) {
  const data = job.data;
  console.log(`[worker] building backend ${data.slug} (${data.deployment_id})`);

  await sendCallback({
    deployment_id: data.deployment_id,
    project_id: data.project_id,
    status: "building",
    log_chunk: `Starting Railpack build for ${data.repo_full_name}@${data.branch}...\n`
  });

  try {
    const { imageTag, commitSha, logs } = await buildImageWithRailpack({
      repoFullName: data.repo_full_name,
      branch: data.branch,
      rootDir: data.root_dir || ".",
      slug: data.slug,
      deploymentId: data.deployment_id
    });

    const alwaysOn = isAlwaysOnSlug(data.slug);
    const { containerId, port, upstream } = await startContainer({
      slug: data.slug,
      deploymentId: data.deployment_id,
      projectId: data.project_id,
      imageTag,
      envVars: data.envVars || {},
      alwaysOn
    });

    const health = await waitForHealthy(upstream || port);
    if (!health.healthy) {
      throw new Error(`Container started (${upstream}) but failed health check within 45s.`);
    }

    let routeNote = "";
    try {
      const route = await syncCaddyRoute({ slug: data.slug, upstream });
      if (route.synced) {
        routeNote = `Caddy route ${route.action}: https://${route.host} -> ${route.upstream}\n`;
      }
    } catch (routeErr) {
      routeNote = `WARN: Caddy route sync skipped (${routeErr.message})\n`;
      console.warn("[worker] caddy sync failed:", routeErr.message);
    }

    registerContainer({ slug: data.slug, containerId, port, upstream, alwaysOn });
    const liveUrl = BASE_DOMAIN
      ? `https://${data.slug}.${BASE_DOMAIN}`
      : `http://127.0.0.1:${port}`;

    await sendCallback({
      deployment_id: data.deployment_id,
      project_id: data.project_id,
      status: "ready",
      commit_sha: commitSha,
      container_id: containerId,
      port,
      live_url: liveUrl,
      raw_logs: logs + routeNote + `\nContainer healthy at ${liveUrl}\n`
    });
  } catch (err) {
    await sendCallback({
      deployment_id: data.deployment_id,
      project_id: data.project_id,
      status: "failed",
      stage: "build",
      raw_logs: (err.logs || "") + `\nERROR: ${err.message}\n`
    });
  }
}

async function handleStaticBuild(job) {
  const data = job.data;
  console.log(`[worker] building static site ${data.slug} (${data.deployment_id})`);

  await sendCallback({
    deployment_id: data.deployment_id,
    project_id: data.project_id,
    status: "building",
    log_chunk: `Self-hosted worker building static site ${data.repo_full_name}@${data.branch}...\n`
  });

  try {
    const { storagePath, commitSha, readme, logs } = await buildStaticSiteLocally({
      repoFullName: data.repo_full_name,
      branch: data.branch,
      rootDir: data.root_dir || ".",
      slug: data.slug,
      deploymentId: data.deployment_id,
      framework: data.framework || "vite",
      installCmd: data.install_cmd || "npm install",
      buildCmd: data.build_cmd || "npm run build",
      outputDir: data.output_dir || "dist"
    });

    const liveUrl = `${PUBLIC_API_URL}/sites/${data.slug}/`;
    await sendCallback({
      deployment_id: data.deployment_id,
      project_id: data.project_id,
      status: "ready",
      commit_sha: commitSha,
      storage_path: storagePath,
      live_url: liveUrl,
      raw_logs: logs + `\nStatic site live at ${liveUrl}\n`,
      readme
    });
  } catch (err) {
    await sendCallback({
      deployment_id: data.deployment_id,
      project_id: data.project_id,
      status: "failed",
      stage: "build",
      raw_logs: (err.logs || "") + `\nERROR: ${err.message}\n`
    });
  }
}

async function main() {
  if (!DATABASE_URL) {
    console.error("DATABASE_URL is required to run apps/backend-worker.");
    process.exit(1);
  }

  startAutoSleepMonitor();
  await startCrashWatcher({
    onCrash: async (crash) => {
      console.warn(`[worker] container crashed: ${crash.slug} (exit=${crash.exitCode})`);
      await sendCallback({
        deployment_id: crash.deploymentId,
        project_id: crash.projectId,
        status: "failed",
        stage: "runtime",
        raw_logs: `Runtime crash detected (${crash.action}, exit code ${crash.exitCode}):\n${crash.logs}`
      });
    }
  }).catch((err) => {
    console.warn("[crashWatcher] Docker socket unavailable:", err.message);
  });

  const boss = new PgBoss({
    connectionString: DATABASE_URL,
    schema: "pgboss",
    ssl: DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
  });
  await boss.start();
  await boss.createQueue("backend-build-job");
  await boss.createQueue("static-build-job");
  await boss.work("backend-build-job", { teamSize: 2, teamConcurrency: 1 }, async (jobs) => {
    for (const job of jobs) {
      await handleBackendBuild(job);
    }
  });
  await boss.work("static-build-job", { teamSize: 2, teamConcurrency: 1 }, async (jobs) => {
    for (const job of jobs) {
      await handleStaticBuild(job);
    }
  });
  console.log("[backend-worker] ready and listening for backend-build-job + static-build-job");
}

main().catch((err) => {
  console.error("[backend-worker] fatal error:", err);
  process.exit(1);
});
