import express from "express";
import { z } from "zod";
import { query } from "../config/db.js";
import { encryptSecret } from "../config/crypto.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

const createProjectSchema = z.object({
  name: z.string().min(2).max(60),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Slug can only contain lowercase letters, numbers, and hyphens")
    .optional(),
  repo_full_name: z.string().regex(/^[^/]+\/[^/]+$/),
  branch: z.string().min(1).default("main"),
  type: z.enum(["static", "backend"]).default("static"),
  framework: z.string().default("vite"),
  install_cmd: z.string().default("npm install"),
  build_cmd: z.string().default("npm run build"),
  output_dir: z.string().default("dist"),
  start_cmd: z.string().nullable().optional(),
  root_dir: z.string().default("."),
  is_public: z.boolean().default(true),
  description: z.string().max(400).default(""),
  tech_stack: z.array(z.string()).default([])
});

const updateProjectSchema = createProjectSchema.partial().omit({ repo_full_name: true });

const envVarSchema = z.object({
  vars: z.array(
    z.object({
      key: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
      value: z.string()
    })
  )
});

function toSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

// GET /api/projects
router.get("/", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT p.*, d.status AS latest_status, d.created_at AS latest_deploy_at, d.live_url AS active_live_url
       FROM projects p
       LEFT JOIN LATERAL (
         SELECT status, created_at, live_url
         FROM deployments
         WHERE project_id = p.id
         ORDER BY created_at DESC
         LIMIT 1
       ) d ON TRUE
       WHERE p.user_id = $1
       ORDER BY p.updated_at DESC`,
      [req.user.id]
    );
    return res.json({ projects: result.rows });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /api/projects
router.post("/", requireAuth, async (req, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
  }
  const d = parsed.data;
  const slug = d.slug || `${toSlug(d.name)}-${Math.random().toString(36).slice(2, 6)}`;

  try {
    // Enforce cap of 10 projects per student on free tier
    const countRes = await query(`SELECT COUNT(*)::int AS cnt FROM projects WHERE user_id = $1`, [
      req.user.id
    ]);
    if (countRes.rows[0].cnt >= 10) {
      return res.status(403).json({ error: "Project limit reached (10 projects per student)." });
    }

    const result = await query(
      `INSERT INTO projects
       (user_id, name, slug, repo_full_name, branch, type, framework, install_cmd, build_cmd, output_dir, start_cmd, root_dir, is_public, description, tech_stack)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        req.user.id,
        d.name,
        slug,
        d.repo_full_name,
        d.branch,
        d.type,
        d.framework,
        d.install_cmd,
        d.build_cmd,
        d.output_dir,
        d.start_cmd || null,
        d.root_dir,
        d.is_public,
        d.description,
        d.tech_stack
      ]
    );
    return res.status(201).json({ project: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "A project with that slug already exists." });
    }
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/projects/:id
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT * FROM projects WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    return res.json({ project: result.rows[0] });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// PATCH /api/projects/:id
router.patch("/:id", requireAuth, async (req, res) => {
  const parsed = updateProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
  }
  const fields = Object.entries(parsed.data);
  if (fields.length === 0) {
    return res.status(400).json({ error: "No fields provided to update" });
  }

  const sets = fields.map(([key], idx) => `${key} = $${idx + 3}`).join(", ");
  const values = fields.map(([, val]) => val);

  try {
    const result = await query(
      `UPDATE projects SET ${sets} WHERE id = $1 AND user_id = $2 RETURNING *`,
      [req.params.id, req.user.id, ...values]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    return res.json({ project: result.rows[0] });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// DELETE /api/projects/:id
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `DELETE FROM projects WHERE id = $1 AND user_id = $2 RETURNING id`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    return res.json({ ok: true, id: req.params.id });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/projects/:id/env -> returns keys only (values are NEVER exposed after save)
router.get("/:id/env", requireAuth, async (req, res) => {
  try {
    const ownerCheck = await query(
      `SELECT id FROM projects WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    const result = await query(
      `SELECT id, key, updated_at FROM env_vars WHERE project_id = $1 ORDER BY key ASC`,
      [req.params.id]
    );
    return res.json({ env_vars: result.rows });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// PUT /api/projects/:id/env -> upsert encrypted env vars
router.put("/:id/env", requireAuth, async (req, res) => {
  const parsed = envVarSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
  }
  try {
    const ownerCheck = await query(
      `SELECT id FROM projects WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }

    for (const item of parsed.data.vars) {
      const { encryptedVal, iv, authTag } = encryptSecret(item.value);
      await query(
        `INSERT INTO env_vars (project_id, key, encrypted_val, iv, auth_tag)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (project_id, key) DO UPDATE SET
           encrypted_val = EXCLUDED.encrypted_val,
           iv = EXCLUDED.iv,
           auth_tag = EXCLUDED.auth_tag`,
        [req.params.id, item.key, encryptedVal, iv, authTag]
      );
    }

    const updated = await query(
      `SELECT id, key, updated_at FROM env_vars WHERE project_id = $1 ORDER BY key ASC`,
      [req.params.id]
    );
    return res.json({ env_vars: updated.rows });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// DELETE /api/projects/:id/env/:key
router.delete("/:id/env/:key", requireAuth, async (req, res) => {
  try {
    const ownerCheck = await query(
      `SELECT id FROM projects WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ error: "Project not found" });
    }
    await query(`DELETE FROM env_vars WHERE project_id = $1 AND key = $2`, [
      req.params.id,
      req.params.key
    ]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

export default router;
