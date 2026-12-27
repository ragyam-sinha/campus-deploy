import express from "express";
import { query } from "../config/db.js";
import { env } from "../config/env.js";
import { decryptSecret, maskSecrets } from "../config/crypto.js";
import { requireInternalSecret } from "../middleware/auth.js";
import { verifyWebhook } from "../middleware/verifyWebhook.js";
import { dispatchBuild } from "../services/dispatcher.service.js";
import { publishLog } from "../services/logBus.service.js";
import {
  diagnoseBuildWithRag,
  indexProjectInRag
} from "../services/ragClient.service.js";

const router = express.Router();

// POST /api/webhooks/github -> Auto-deploy on git push
router.post("/webhooks/github", verifyWebhook, async (req, res) => {
  const event = req.headers["x-github-event"];
  if (event !== "push") {
    return res.json({ ignored: true, event });
  }

  const repoFullName = req.body?.repository?.full_name;
  const ref = req.body?.ref || "";
  const branch = ref.replace("refs/heads/", "");
  const commitSha = req.body?.after?.slice(0, 7) || null;
  const commitMessage = req.body?.head_commit?.message?.slice(0, 180) || "Push commit";

  if (!repoFullName) {
    return res.status(400).json({ error: "Missing repository.full_name" });
  }

  try {
    const projects = await query(
      `SELECT * FROM projects WHERE repo_full_name = $1 AND branch = $2`,
      [repoFullName, branch]
    );
    const triggered = [];

    for (const project of projects.rows) {
      const deployRes = await query(
        `INSERT INTO deployments (project_id, commit_sha, commit_message, triggered_by, status, raw_logs, started_at)
         VALUES ($1, $2, $3, 'push', 'queued', $4, NOW())
         RETURNING *`,
        [project.id, commitSha, commitMessage, `Push webhook received (${commitSha}).\n`]
      );
      const deployment = deployRes.rows[0];
      await dispatchBuild({ project, deployment });
      triggered.push(deployment.id);
    }

    return res.json({ ok: true, triggered });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /api/internal/build-callback -> CI runner / Docker worker reports progress & results
router.post("/internal/build-callback", requireInternalSecret, async (req, res) => {
  const {
    deployment_id,
    project_id,
    status,
    log_chunk,
    raw_logs,
    commit_sha,
    storage_path,
    live_url,
    container_id,
    port,
    readme,
    stage
  } = req.body || {};

  if (!deployment_id || !project_id || !status) {
    return res.status(400).json({ error: "deployment_id, project_id, and status are required" });
  }

  try {
    // Load project + env var values so we can redact secrets before storing/streaming
    const projRes = await query(
      `SELECT p.*, u.username AS owner_username
       FROM projects p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1`,
      [project_id]
    );
    if (projRes.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    const project = projRes.rows[0];

    const envRes = await query(
      `SELECT encrypted_val, iv, auth_tag FROM env_vars WHERE project_id = $1`,
      [project_id]
    );
    const secretValues = envRes.rows.map((r) =>
      decryptSecret({ encryptedVal: r.encrypted_val, iv: r.iv, authTag: r.auth_tag })
    );

    const safeChunk = log_chunk ? maskSecrets(log_chunk, secretValues) : "";
    const safeFullLogs = raw_logs ? maskSecrets(raw_logs, secretValues) : null;

    if (status === "building") {
      await query(
        `UPDATE deployments
         SET status = 'building',
             raw_logs = raw_logs || $1
         WHERE id = $2`,
        [safeChunk, deployment_id]
      );
      publishLog(deployment_id, { type: "log", status: "building", chunk: safeChunk });
      return res.json({ ok: true });
    }

    const computedLiveUrl =
      live_url ||
      (project.type === "backend" && env.baseDomain
        ? `https://${project.slug}.${env.baseDomain}`
        : `${env.publicApiUrl}/sites/${project.slug}/`);

    let ragDiagnosis = null;
    if (status === "failed") {
      ragDiagnosis = await diagnoseBuildWithRag({
        deployment_id,
        framework: project.framework || "unknown",
        raw_logs: safeFullLogs || safeChunk,
        stage: stage || "build"
      });
    }

    await query(
      `UPDATE deployments
       SET status = $1,
           commit_sha = COALESCE($2, commit_sha),
           storage_path = COALESCE($3, storage_path),
           live_url = CASE WHEN $1 = 'ready' THEN $4 ELSE live_url END,
           container_id = COALESCE($5, container_id),
           port = COALESCE($6, port),
           raw_logs = COALESCE($7, raw_logs || $8),
           rag_diagnosis_json = COALESCE($9, rag_diagnosis_json),
           finished_at = NOW(),
           build_duration_ms = EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, created_at))) * 1000
       WHERE id = $10`,
      [
        status,
        commit_sha || null,
        storage_path || null,
        computedLiveUrl,
        container_id || null,
        port || null,
        safeFullLogs,
        safeChunk,
        ragDiagnosis ? JSON.stringify(ragDiagnosis) : null,
        deployment_id
      ]
    );

    if (status === "ready") {
      await query(
        `UPDATE projects SET active_deploy_id = $1, live_url = $2 WHERE id = $3`,
        [deployment_id, computedLiveUrl, project_id]
      );

      if (project.is_public) {
        indexProjectInRag({
          project_id: project.id,
          title: project.name,
          owner_username: project.owner_username,
          description: project.description || "",
          readme: readme || "",
          tech_stack: project.tech_stack || [],
          live_url: computedLiveUrl
        }).catch(() => {});
      }
    }

    publishLog(deployment_id, {
      type: "status",
      status,
      chunk: safeFullLogs || safeChunk,
      live_url: status === "ready" ? computedLiveUrl : null,
      rag_diagnosis_json: ragDiagnosis
    });

    return res.json({ ok: true, status, rag_diagnosis_included: Boolean(ragDiagnosis) });
  } catch (err) {
    console.error("[internal callback] error:", err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

export default router;
