import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { env } from "./env.js";

const { Pool } = pg;

export const pool = env.databaseUrl
  ? new Pool({
      connectionString: env.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30000,
      ssl:
        env.databaseUrl.includes("localhost") || env.databaseUrl.includes("127.0.0.1")
          ? false
          : { rejectUnauthorized: false }
    })
  : null;

export const supabase =
  env.supabaseUrl && env.supabaseServiceKey
    ? createClient(env.supabaseUrl, env.supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      })
    : null;

// Read-only client backed by the Supabase publishable key (RLS enforced; public showcase only).
export const supabasePublic =
  env.supabaseUrl && env.supabasePublishableKey
    ? createClient(env.supabaseUrl, env.supabasePublishableKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      })
    : null;

export async function query(text, params = []) {
  if (!pool) {
    const err = new Error("DATABASE_URL is not configured. Add it to apps/api/.env.");
    err.statusCode = 503;
    throw err;
  }
  return pool.query(text, params);
}

export async function checkDbHealth() {
  if (pool) {
    try {
      await pool.query("SELECT 1");
      return { ok: true, mode: "postgres-pool" };
    } catch (error) {
      return { ok: false, mode: "postgres-pool", reason: error.message };
    }
  }

  if (supabasePublic) {
    try {
      const { error } = await supabasePublic
        .from("projects")
        .select("id")
        .eq("is_public", true)
        .limit(1);
      if (error) {
        return { ok: false, mode: "supabase-rest", reason: error.message };
      }
      return { ok: true, mode: "supabase-rest-readonly" };
    } catch (error) {
      return { ok: false, mode: "supabase-rest", reason: error.message };
    }
  }

  return { ok: false, reason: "DATABASE_URL missing" };
}
