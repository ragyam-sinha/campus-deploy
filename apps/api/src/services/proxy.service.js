import path from "path";
import mime from "mime-types";
import { query, supabase } from "../config/db.js";
import { env } from "../config/env.js";

function sanitizeRelativePath(rawPath) {
  const cleaned = path.posix.normalize("/" + (rawPath || "")).replace(/^\/+/, "");
  if (cleaned.includes("..")) return "index.html";
  return cleaned || "index.html";
}

export async function handleStaticSiteProxy(req, res) {
  const { slug } = req.params;
  const wildcard = req.params[0] || "";

  if (!supabase) {
    return res.status(503).send("Supabase Storage is not configured in apps/api/.env.");
  }

  try {
    const result = await query(
      `SELECT p.id, p.type, p.slug, d.storage_path, d.port, d.status
       FROM projects p
       LEFT JOIN deployments d ON d.id = p.active_deploy_id
       WHERE p.slug = $1
       LIMIT 1`,
      [slug]
    );

    if (result.rows.length === 0) {
      return res.status(404).send(`Project "${slug}" not found.`);
    }

    const project = result.rows[0];
    if (!project.storage_path) {
      return res.status(404).send(`Project "${slug}" has no active deployment yet.`);
    }

    // Track last access timestamp asynchronously (used for auto-sleep & analytics)
    query(`UPDATE projects SET last_accessed_at = NOW() WHERE id = $1`, [project.id]).catch(
      () => {}
    );

    const requested = sanitizeRelativePath(wildcard);
    const objectPath = `${project.storage_path}/${requested}`;

    let download = await supabase.storage.from(env.supabaseBucket).download(objectPath);

    // SPA fallback: if no extension and file missing, serve index.html
    if (download.error && !path.posix.extname(requested)) {
      const spaPath = `${project.storage_path}/index.html`;
      download = await supabase.storage.from(env.supabaseBucket).download(spaPath);
      if (!download.error) {
        const buffer = Buffer.from(await download.data.arrayBuffer());
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        return res.status(200).send(buffer);
      }
    }

    if (download.error) {
      return res.status(404).send(`Asset not found: ${requested}`);
    }

    const contentType = mime.lookup(requested) || "application/octet-stream";
    const buffer = Buffer.from(await download.data.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    if (requested.includes("assets/")) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      res.setHeader("Cache-Control", "no-cache");
    }
    return res.status(200).send(buffer);
  } catch (err) {
    console.error("[proxy] error:", err.message);
    return res.status(500).send("Internal error serving site.");
  }
}
