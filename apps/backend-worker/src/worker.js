import dotenv from "dotenv";
import PgBoss from "pg-boss";
import { buildImageWithRailpack } from "./builder.js";
import { startContainer } from "./runner.js";
import { waitForHealthy } from "./healthCheck.js";
import { registerContainer, startAutoSleepMonitor } from "./autoSleep.js";
import { startCrashWatcher } from "./crashWatcher.js";

dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL;
const API_INTERNAL_URL = process.env.API_INTERNAL_URL || "http://localhost:4000";
const INTERNAL_WEBHOOK_SECRET = process.env.INTERNAL_WEBHOOK_SECRET || "dev-internal-secret";
const BASE_DOMAIN = process.env.BASE_DOMAIN || "";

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

    const { containerId, port } = await startContainer({
      slug: data.slug,
      deploymentId: data.deployment_id,
      projectId: data.project_id,
      imageTag,
      envVars: data.envVars || {}
    });

    const health = await waitForHealthy(port);
    if (!health.healthy) {
      throw new Error(`Container started on port ${port} but failed health check within 45s.`);
    }

    registerContainer({ slug: data.slug, containerId, port });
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
      raw_logs: logs + `\nContainer healthy at ${liveUrl}\n`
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
  await boss.work("backend-build-job", { teamSize: 2, teamConcurrency: 1 }, async (jobs) => {
    for (const job of jobs) {
      await handleBackendBuild(job);
    }
  });
  console.log("[backend-worker] ready and listening for backend-build-job");
}

main().catch((err) => {
  console.error("[backend-worker] fatal error:", err);
  process.exit(1);
});
