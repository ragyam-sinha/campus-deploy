import fs from "fs/promises";
import path from "path";
import mime from "mime-types";
import { query, supabase } from "../config/db.js";
import { env } from "../config/env.js";

function sanitizeRelativePath(rawPath) {
  const cleaned = path.posix.normalize("/" + (rawPath || "")).replace(/^\/+/, "");
  if (cleaned.includes("..")) return "index.html";
  return cleaned || "index.html";
}

function sendAsset(res, requested, buffer) {
  const contentType = mime.lookup(requested) || "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  if (requested.includes("assets/")) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else {
    res.setHeader("Cache-Control", "no-cache");
  }
  return res.status(200).send(buffer);
}

async function tryReadLocalSite(storagePath, requested) {
  if (!env.localSitesDir) return null;
  const baseDir = path.resolve(env.localSitesDir, storagePath);
  const resolvedBase = path.resolve(env.localSitesDir);
  if (!baseDir.startsWith(resolvedBase + path.sep) && baseDir !== resolvedBase) {
    return null;
  }

  const target = path.resolve(baseDir, requested);
  if (!target.startsWith(baseDir + path.sep) && target !== baseDir) {
    return null;
  }

  try {
    const stat = await fs.stat(target);
    if (stat.isFile()) {
      const buffer = await fs.readFile(target);
      return { requested, buffer };
    }
  } catch {
    // Fall through to SPA fallback
  }

  if (!path.posix.extname(requested)) {
    const spaFile = path.resolve(baseDir, "index.html");
    try {
      const buffer = await fs.readFile(spaFile);
      return { requested: "index.html", buffer };
    } catch {
      return null;
    }
  }
  return null;
}

export async function handleStaticSiteProxy(req, res) {
  const { slug } = req.params;
  const wildcard = req.params[0] || "";

  // Ensure trailing slash on site root so relative asset/router paths resolve cleanly
  if (req.path === `/sites/${slug}`) {
    return res.redirect(301, `/sites/${slug}/`);
  }

  if (!supabase && !env.localSitesDir) {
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

    // 1. Self-hosted local disk storage (shared Docker volume)
    if (env.localSitesDir) {
      const localAsset = await tryReadLocalSite(project.storage_path, requested);
      if (localAsset) {
        return sendAsset(res, localAsset.requested, localAsset.buffer);
      }
      if (!supabase) {
        return res.status(404).send(`Asset not found: ${requested}`);
      }
    }

    // 2. Supabase Storage fallback / primary when configured
    const objectPath = `${project.storage_path}/${requested}`;
    let download = await supabase.storage.from(env.supabaseBucket).download(objectPath);

    // SPA fallback: if no extension and file missing, serve index.html
    if (download.error && !path.posix.extname(requested)) {
      const spaPath = `${project.storage_path}/index.html`;
      download = await supabase.storage.from(env.supabaseBucket).download(spaPath);
      if (!download.error) {
        const buffer = Buffer.from(await download.data.arrayBuffer());
        return sendAsset(res, "index.html", buffer);
      }
    }

    if (download.error) {
      return res.status(404).send(`Asset not found: ${requested}`);
    }

    const buffer = Buffer.from(await download.data.arrayBuffer());
    return sendAsset(res, requested, buffer);
  } catch (err) {
    console.error("[proxy] error:", err.message);
    return res.status(500).send("Internal error serving site.");
  }
}
