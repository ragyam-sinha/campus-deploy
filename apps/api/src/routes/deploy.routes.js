import express from "express";
import { query } from "../config/db.js";
import { decryptSecret } from "../config/crypto.js";
import { requireAuth } from "../middleware/auth.js";
import { deployLimiter, ragLimiter } from "../middleware/rateLimit.js";
import { dispatchBuild } from "../services/dispatcher.service.js";
import { subscribeLog } from "../services/logBus.service.js";
import {
  diagnoseBuildWithRag,
  submitRagFeedback
} from "../services/ragClient.service.js";

const router = express.Router();

// POST /api/projects/:id/deploy
router.post("/projects/:id/deploy", requireAuth, deployLimiter, async (req, res) => {
  try {
    const projRes = await query(
      `SELECT * FROM projects WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (projRes.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    const project = projRes.rows[0];

    const deployRes = await query(
      `INSERT INTO deployments (project_id, status, triggered_by, commit_message, raw_logs, started_at)
       VALUES ($1, 'queued', $2, $3, $4, NOW())
       RETURNING *`,
      [
        project.id,
        req.body?.triggered_by || "manual",
        req.body?.commit_message || "Manual deployment",
        "Deployment queued...\n"
      ]
    );
    const deployment = deployRes.rows[0];

    const envRes = await query(
      `SELECT key, encrypted_val, iv, auth_tag FROM env_vars WHERE project_id = $1`,
      [project.id]
    );
    const envVars = {};
    for (const row of envRes.rows) {
      envVars[row.key] = decryptSecret({
        encryptedVal: row.encrypted_val,
        iv: row.iv,
        authTag: row.auth_tag
      });
    }

    const dispatchInfo = await dispatchBuild({ project, deployment, envVars });
    return res.status(202).json({ deployment, dispatch: dispatchInfo });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/projects/:id/deployments
router.get("/projects/:id/deployments", requireAuth, async (req, res) => {
  try {
    const projRes = await query(
      `SELECT id FROM projects WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (projRes.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    const result = await query(
      `SELECT id, project_id, commit_sha, commit_message, triggered_by, status, live_url, storage_path,
              rag_diagnosis_json, build_duration_ms, started_at, finished_at, created_at
       FROM deployments
       WHERE project_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.params.id]
    );
    return res.json({ deployments: result.rows });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/deployments/:id
router.get("/deployments/:id", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT d.*, p.slug, p.name AS project_name, p.framework
       FROM deployments d
       JOIN projects p ON p.id = d.project_id
       WHERE d.id = $1 AND p.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Deployment not found" });
    }
    return res.json({ deployment: result.rows[0] });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/deployments/:id/logs/stream -> Server-Sent Events live build log viewer
router.get("/deployments/:id/logs/stream", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT d.id, d.status, d.raw_logs, d.rag_diagnosis_json, d.live_url
       FROM deployments d
       JOIN projects p ON p.id = d.project_id
       WHERE d.id = $1 AND p.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Deployment not found" });
    }

    const deployment = result.rows[0];
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (data) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({
      type: "snapshot",
      status: deployment.status,
      chunk: deployment.raw_logs || "",
      live_url: deployment.live_url,
      rag_diagnosis_json: deployment.rag_diagnosis_json
    });

    const unsubscribe = subscribeLog(deployment.id, (evt) => {
      sendEvent(evt);
    });

    const keepAlive = setInterval(() => {
      res.write(": ping\n\n");
    }, 15000);

    req.on("close", () => {
      clearInterval(keepAlive);
      unsubscribe();
      res.end();
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /api/deployments/:id/rollback
router.post("/deployments/:id/rollback", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT d.*, p.id AS proj_id, p.user_id
       FROM deployments d
       JOIN projects p ON p.id = d.project_id
       WHERE d.id = $1 AND p.user_id = $2 AND d.status = 'ready'`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Ready deployment not found for rollback" });
    }
    const target = result.rows[0];
    await query(
      `UPDATE projects SET active_deploy_id = $1, live_url = $2 WHERE id = $3`,
      [target.id, target.live_url, target.proj_id]
    );
    return res.json({ ok: true, active_deploy_id: target.id, live_url: target.live_url });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /api/deployments/:id/diagnose -> Manually trigger/re-run RAG Fix My Build
router.post("/deployments/:id/diagnose", requireAuth, ragLimiter, async (req, res) => {
  try {
    const result = await query(
      `SELECT d.*, p.framework
       FROM deployments d
       JOIN projects p ON p.id = d.project_id
       WHERE d.id = $1 AND p.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Deployment not found" });
    }
    const deployment = result.rows[0];
    const diagnosis = await diagnoseBuildWithRag({
      deployment_id: deployment.id,
      framework: deployment.framework || "unknown",
      raw_logs: deployment.raw_logs || "",
      stage: "build"
    });
    if (!diagnosis) {
      return res.status(503).json({
        error: "RAG debugger service is offline. Ensure apps/rag-service is running on port 8000."
      });
    }
    await query(`UPDATE deployments SET rag_diagnosis_json = $1 WHERE id = $2`, [
      JSON.stringify(diagnosis),
      deployment.id
    ]);
    return res.json({ diagnosis });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /api/deployments/:id/feedback -> Upvote/downvote a RAG fix card
router.post("/deployments/:id/feedback", requireAuth, async (req, res) => {
  try {
    const { helpful, error_signature, fix_json, framework } = req.body || {};
    const data = await submitRagFeedback({
      deployment_id: req.params.id,
      helpful: Boolean(helpful),
      error_signature: error_signature || `deploy-${req.params.id}`,
      fix_json: fix_json || {},
      framework: framework || "unknown"
    });
    return res.json(data);
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

export default router;
