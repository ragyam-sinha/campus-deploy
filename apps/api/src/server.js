import express from "express";
import fs from "fs";
import path from "path";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env, getConfigStatus } from "./config/env.js";
import { checkDbHealth, pool, query, supabasePublic } from "./config/db.js";
import { startQueue, stopQueue } from "./config/queue.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { handleStaticSiteProxy } from "./services/proxy.service.js";
import { checkRagHealth, searchShowcaseWithRag } from "./services/ragClient.service.js";

import authRoutes from "./routes/auth.routes.js";
import githubRoutes from "./routes/github.routes.js";
import projectRoutes from "./routes/project.routes.js";
import deployRoutes from "./routes/deploy.routes.js";
import webhookRoutes from "./routes/webhook.routes.js";

const app = express();

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "img-src": ["'self'", "data:", "https:"],
        "style-src": ["'self'", "'unsafe-inline'", "https:"],
        "font-src": ["'self'", "data:", "https:"],
        "upgrade-insecure-requests": env.isProd && /^https:\/\//i.test(env.publicApiUrl) ? [] : null
      }
    }
  })
);
app.use(
  cors({
    origin: env.frontendUrl,
    credentials: true
  })
);
app.use(cookieParser());

// Preserve raw body strictly for GitHub webhook HMAC verification
app.use(
  express.json({
    limit: "5mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    }
  })
);

// Health & config readiness
app.get("/health", async (_req, res) => {
  const [db, rag] = await Promise.all([checkDbHealth(), checkRagHealth()]);
  return res.json({
    service: "campus-deploy-api",
    status: "ok",
    db,
    rag,
    config: getConfigStatus()
  });
});

// Zero-domain static site proxy: /sites/:slug/*
app.get("/sites/:slug", handleStaticSiteProxy);
app.get("/sites/:slug/*", handleStaticSiteProxy);

// Wildcard subdomain fallback from Caddy when a backend route isn't active yet
app.use((req, res, next) => {
  const fwdHost = String(req.headers["x-forwarded-host"] || "").toLowerCase();
  const baseDomain = env.baseDomain.toLowerCase();
  if (!baseDomain || !fwdHost || fwdHost === baseDomain || !fwdHost.endsWith(`.${baseDomain}`)) {
    return next();
  }
  const slug = fwdHost.slice(0, -(baseDomain.length + 1)).split(".")[0];
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    return next();
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(503).send(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta http-equiv="refresh" content="5"/><title>${slug} — Starting</title><style>body{font-family:system-ui,sans-serif;background:#faf8ff;color:#1f1a38;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}div{text-align:center;max-width:420px;padding:32px;background:#fff;border:1px solid #ddd6fe;border-radius:16px}h1{margin:0 0 8px;font-size:20px}p{margin:0;color:#5c5476;font-size:14px;line-height:1.5}</style></head><body><div><h1>${slug} is starting up</h1><p>This app is hosted on CampusDeploy AI. Refreshing automatically in 5 seconds&hellip;</p></div></body></html>`
  );
});

// Public campus showcase & student portfolio routes
app.get("/api/public/showcase", async (req, res) => {
  const q = String(req.query.q || "").trim();
  try {
    if (q) {
      const semantic = await searchShowcaseWithRag(q, 18);
      if (semantic.rag_available !== false && Array.isArray(semantic.results)) {
        return res.json({ mode: "semantic", results: semantic.results });
      }
    }

    // Direct Postgres pool query when DATABASE_URL is configured
    if (pool) {
      const params = [];
      let where = "WHERE p.is_public = TRUE";
      if (q) {
        const terms = q
          .split(/\s+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 6);
        const clauses = terms.map((term) => {
          params.push(`%${term}%`);
          const idx = params.length;
          return `(p.name ILIKE $${idx} OR p.description ILIKE $${idx} OR p.framework ILIKE $${idx} OR array_to_string(p.tech_stack, ' ') ILIKE $${idx})`;
        });
        if (clauses.length > 0) {
          where += ` AND (${clauses.join(" AND ")})`;
        }
      }
      const result = await query(
        `SELECT p.id, p.name, p.slug, p.description, p.framework, p.tech_stack, p.live_url, p.repo_full_name,
                u.username AS owner_username, u.avatar_url AS owner_avatar
         FROM projects p
         JOIN users u ON u.id = p.user_id
         ${where}
         ORDER BY p.updated_at DESC
         LIMIT 24`,
        params
      );
      return res.json({ mode: q ? "keyword" : "latest", results: result.rows });
    }

    // Read-only fallback via live Supabase REST API (publishable key + RLS)
    if (supabasePublic) {
      let builder = supabasePublic
        .from("projects")
        .select("id, name, slug, description, framework, tech_stack, live_url, repo_full_name, updated_at")
        .eq("is_public", true)
        .order("updated_at", { ascending: false })
        .limit(24);

      if (q) {
        const pattern = `%${q}%`;
        builder = builder.or(
          `name.ilike.${pattern},description.ilike.${pattern},framework.ilike.${pattern}`
        );
      }

      const { data, error } = await builder;
      if (error) {
        return res.status(502).json({ error: error.message });
      }
      return res.json({
        mode: q ? "supabase-keyword" : "supabase-live",
        results: data || []
      });
    }

    const err = new Error("DATABASE_URL is not configured. Add it to apps/api/.env.");
    err.statusCode = 503;
    throw err;
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.get("/api/public/users/:username", async (req, res) => {
  try {
    const userRes = await query(
      `SELECT id, username, display_name, avatar_url, bio, college_verified, created_at
       FROM users WHERE username = $1 LIMIT 1`,
      [req.params.username]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: "Student profile not found" });
    }
    const user = userRes.rows[0];
    const projectsRes = await query(
      `SELECT id, name, slug, description, framework, tech_stack, live_url, repo_full_name, updated_at
       FROM projects WHERE user_id = $1 AND is_public = TRUE ORDER BY updated_at DESC`,
      [user.id]
    );
    return res.json({ user, projects: projectsRes.rows });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// Core API routes
app.use("/auth", authRoutes);
app.use("/api", apiLimiter);
app.use("/api/github", githubRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api", deployRoutes);
app.use("/api", webhookRoutes);

// Unified self-hosted mode: serve built apps/web/dist from this same server (no Vercel needed)
if (env.webDistDir && fs.existsSync(path.join(env.webDistDir, "index.html"))) {
  app.use(
    "/assets",
    express.static(path.join(env.webDistDir, "assets"), {
      maxAge: "1y",
      immutable: true
    })
  );
  app.use(express.static(env.webDistDir, { index: false }));
  app.get("*", (req, res, next) => {
    if (
      req.path.startsWith("/api/") ||
      req.path.startsWith("/auth/") ||
      req.path.startsWith("/sites/") ||
      req.path === "/health"
    ) {
      return next();
    }
    res.setHeader("Cache-Control", "no-cache");
    return res.sendFile(path.join(env.webDistDir, "index.html"));
  });
}

// 404 & error handler
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.use((err, _req, res, _next) => {
  console.error("[api] unhandled error:", err);
  res.status(err.statusCode || 500).json({ error: err.message || "Internal server error" });
});

const server = app.listen(env.port, async () => {
  console.log(`[campus-deploy-api] listening on http://localhost:${env.port}`);
  try {
    await startQueue();
  } catch (err) {
    console.warn("[pg-boss] skipped startup:", err.message);
  }
});

async function shutdown() {
  await stopQueue();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
