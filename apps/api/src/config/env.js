import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_WEB_DIST = path.resolve(__dirname, "../../../web/dist");

const DEFAULT_PUBLIC_API_URL = (
  process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 4000}`
).replace(/\/+$/, "");

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production",
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5173",
  publicApiUrl: (process.env.PUBLIC_API_URL || DEFAULT_PUBLIC_API_URL).replace(/\/+$/, ""),

  databaseUrl: process.env.DATABASE_URL || "",
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || "",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  supabaseBucket: process.env.SUPABASE_STORAGE_BUCKET || "deployments",

  queueDriver: process.env.QUEUE_DRIVER || "pg-boss",
  redisUrl: process.env.REDIS_URL || "",

  githubClientId: process.env.GITHUB_CLIENT_ID || "",
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET || "",
  githubCallbackUrl:
    process.env.GITHUB_CALLBACK_URL ||
    `${(process.env.PUBLIC_API_URL || DEFAULT_PUBLIC_API_URL).replace(/\/+$/, "")}/auth/github/callback`,
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  googleCallbackUrl:
    process.env.GOOGLE_CALLBACK_URL ||
    `${(process.env.PUBLIC_API_URL || DEFAULT_PUBLIC_API_URL).replace(/\/+$/, "")}/auth/google/callback`,
  githubWebhookSecret: process.env.GITHUB_WEBHOOK_SECRET || "",
  githubBuilderRepo: process.env.GITHUB_BUILDER_REPO || "",
  githubBuilderPat: process.env.GITHUB_BUILDER_PAT || "",

  jwtSecret: process.env.JWT_SECRET || "dev-only-jwt-secret-change-in-production-32chars",
  encryptionKey: process.env.ENCRYPTION_KEY || "",
  internalWebhookSecret: process.env.INTERNAL_WEBHOOK_SECRET || "dev-internal-secret",

  ragServiceUrl: (() => {
    const raw = (process.env.RAG_SERVICE_URL || "http://localhost:8000").trim().replace(/\/+$/, "");
    return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  })(),
  baseDomain: process.env.BASE_DOMAIN || "",
  localSitesDir: process.env.LOCAL_SITES_DIR || "",
  webDistDir: (() => {
    if (process.env.SERVE_WEB_DIST === "false") return "";
    const custom = (process.env.WEB_DIST_DIR || "").trim();
    if (custom) return fs.existsSync(custom) ? custom : "";
    return fs.existsSync(DEFAULT_WEB_DIST) ? DEFAULT_WEB_DIST : "";
  })(),
  cookieSameSite: (() => {
    const explicit = (process.env.COOKIE_SAME_SITE || "").trim().toLowerCase();
    if (explicit === "lax" || explicit === "strict" || explicit === "none") return explicit;
    if (process.env.NODE_ENV !== "production") return "lax";
    try {
      const feOrigin = new URL(process.env.FRONTEND_URL || "http://localhost:5173").origin;
      const apiOrigin = new URL(
        process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 4000}`
      ).origin;
      return feOrigin === apiOrigin ? "lax" : "none";
    } catch {
      return "lax";
    }
  })(),
  cookieSecure: (() => {
    if (process.env.COOKIE_SECURE === "false") return false;
    if (process.env.COOKIE_SECURE === "true") return true;
    return (
      process.env.NODE_ENV === "production" &&
      /^https:\/\//i.test(process.env.PUBLIC_API_URL || "")
    );
  })()
};

export function getConfigStatus() {
  return {
    database: Boolean(env.databaseUrl),
    supabaseRest: Boolean(env.supabaseUrl && env.supabasePublishableKey),
    supabaseStorage: Boolean(env.supabaseUrl && env.supabaseServiceKey),
    localSitesStorage: Boolean(env.localSitesDir),
    servingWebDist: Boolean(env.webDistDir),
    githubOAuth: Boolean(env.githubClientId && env.githubClientSecret),
    googleOAuth: Boolean(env.googleClientId && env.googleClientSecret),
    githubBuilder: Boolean(env.githubBuilderRepo && env.githubBuilderPat),
    encryptionKeyConfigured: env.encryptionKey.length === 64,
    ragServiceUrl: env.ragServiceUrl,
    queueDriver: env.queueDriver
  };
}
