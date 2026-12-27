import express from "express";
import crypto from "crypto";
import { env } from "../config/env.js";
import { query } from "../config/db.js";
import { packToken } from "../config/crypto.js";
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  signSessionToken
} from "../middleware/auth.js";

const router = express.Router();
const OAUTH_STATE_COOKIE = "campus_oauth_state";

function setOAuthStateCookie(res, state) {
  res.cookie(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.cookieSecure,
    maxAge: 10 * 60 * 1000,
    path: "/auth"
  });
}

function makeUsernameFromEmail(email, googleSub) {
  const base = String(email || "student")
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const suffix = crypto.createHash("sha1").update(String(googleSub)).digest("hex").slice(0, 4);
  return `${base || "student"}-${suffix}`;
}

function isCollegeEmail(email) {
  return Boolean(email && /\.(edu|ac\.[a-z]{2,})$/i.test(email));
}

function getCallbackHost(callbackUrl) {
  try {
    return new URL(callbackUrl).host.toLowerCase();
  } catch {
    return "";
  }
}

function getRequestHost(req) {
  return String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
}

function getPostAuthFrontendUrl(callbackUrl) {
  // In single-host mode (when FRONTEND_URL == PUBLIC_API_URL), redirect to the
  // callback's own origin so the HTTP-only session cookie is always present.
  try {
    const fe = new URL(env.frontendUrl);
    const api = new URL(env.publicApiUrl);
    if (fe.origin === api.origin) {
      return new URL(callbackUrl).origin;
    }
  } catch {
    // Fall back to FRONTEND_URL
  }
  return env.frontendUrl;
}

// =========================================================
// GitHub OAuth 2.0
// =========================================================

// GET /auth/github -> Redirect student to GitHub OAuth
router.get("/github", (req, res) => {
  if (!env.githubClientId || !env.githubClientSecret) {
    return res.status(503).json({
      error: "GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET."
    });
  }
  const reqHost = getRequestHost(req);
  const cbHost = getCallbackHost(env.githubCallbackUrl);
  if (reqHost && cbHost && reqHost !== cbHost) {
    return res.redirect(`${env.frontendUrl}/login?error=oauth_origin_mismatch`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  setOAuthStateCookie(res, state);
  const params = new URLSearchParams({
    client_id: env.githubClientId,
    redirect_uri: env.githubCallbackUrl,
    scope: "read:user user:email repo",
    state
  });
  return res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// GET /auth/github/callback -> Verify state, exchange code, upsert user, set HTTP-only JWT cookie
router.get("/github/callback", async (req, res) => {
  const { code, state } = req.query;
  const savedState = req.cookies?.[OAUTH_STATE_COOKIE];
  const feUrl = getPostAuthFrontendUrl(env.githubCallbackUrl);
  console.log("[auth] github callback:", {
    host: getRequestHost(req),
    hasCode: Boolean(code),
    hasState: Boolean(state),
    hasSavedCookie: Boolean(savedState),
    stateMatches: Boolean(state && savedState && state === savedState)
  });
  if (!code) {
    return res.redirect(`${feUrl}/login?error=missing_code`);
  }
  if (!state || !savedState || state !== savedState) {
    return res.redirect(`${feUrl}/login?error=invalid_oauth_state`);
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: env.githubClientId,
        client_secret: env.githubClientSecret,
        code,
        redirect_uri: env.githubCallbackUrl
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      console.warn("[auth] github token exchange failed:", tokenData.error || "no_token");
      return res.redirect(`${feUrl}/login?error=oauth_exchange_failed`);
    }

    const accessToken = tokenData.access_token;
    const ghHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };

    const userRes = await fetch("https://api.github.com/user", { headers: ghHeaders });
    const ghUser = await userRes.json();

    let email = ghUser.email;
    if (!email) {
      const emailsRes = await fetch("https://api.github.com/user/emails", { headers: ghHeaders });
      const emails = await emailsRes.json();
      if (Array.isArray(emails)) {
        email = (emails.find((e) => e.primary) || emails[0])?.email || null;
      }
    }

    const encryptedToken = packToken(accessToken);
    const collegeVerified = isCollegeEmail(email);

    // Match existing account by github_id OR username OR verified email so seeded/Google accounts merge cleanly
    const existingRes = await query(
      `SELECT id FROM users
       WHERE github_id = $1
          OR lower(username) = lower($2)
          OR ($3::text IS NOT NULL AND lower(email) = lower($3))
       LIMIT 1`,
      [ghUser.id, ghUser.login, email]
    );

    let user;
    if (existingRes.rows.length > 0) {
      const updated = await query(
        `UPDATE users
         SET github_id = $1,
             username = $2,
             display_name = $3,
             email = COALESCE($4, email),
             avatar_url = $5,
             bio = COALESCE(NULLIF($6, ''), bio),
             github_token_enc = $7,
             college_verified = college_verified OR $8
         WHERE id = $9
         RETURNING id, github_id, google_id, username, display_name, email, avatar_url, college_verified, auth_provider`,
        [
          ghUser.id,
          ghUser.login,
          ghUser.name || ghUser.login,
          email,
          ghUser.avatar_url,
          ghUser.bio || "",
          encryptedToken,
          collegeVerified,
          existingRes.rows[0].id
        ]
      );
      user = updated.rows[0];
    } else {
      const inserted = await query(
        `INSERT INTO users (github_id, username, display_name, email, avatar_url, bio, github_token_enc, college_verified, auth_provider)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'github')
         RETURNING id, github_id, google_id, username, display_name, email, avatar_url, college_verified, auth_provider`,
        [
          ghUser.id,
          ghUser.login,
          ghUser.name || ghUser.login,
          email,
          ghUser.avatar_url,
          ghUser.bio || "",
          encryptedToken,
          collegeVerified
        ]
      );
      user = inserted.rows[0];
    }

    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/auth" });
    setSessionCookie(res, signSessionToken(user));
    return res.redirect(`${feUrl}/dashboard`);
  } catch (err) {
    console.error("[auth] github callback error:", err.message);
    return res.redirect(`${feUrl}/login?error=server_error`);
  }
});

// =========================================================
// Google OAuth 2.0
// =========================================================

// GET /auth/google -> Redirect student to Google OAuth 2.0 consent screen
router.get("/google", (req, res) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    return res.status(503).json({
      error: "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."
    });
  }
  const reqHost = getRequestHost(req);
  const cbHost = getCallbackHost(env.googleCallbackUrl);
  if (reqHost && cbHost && reqHost !== cbHost) {
    return res.redirect(`${env.frontendUrl}/login?error=oauth_origin_mismatch`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  setOAuthStateCookie(res, state);
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: env.googleCallbackUrl,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state
  });
  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

// GET /auth/google/callback -> Verify state, exchange code, upsert user, set HTTP-only JWT cookie
router.get("/google/callback", async (req, res) => {
  const { code, state } = req.query;
  const savedState = req.cookies?.[OAUTH_STATE_COOKIE];
  const feUrl = getPostAuthFrontendUrl(env.googleCallbackUrl);

  if (!code) {
    return res.redirect(`${feUrl}/login?error=missing_code`);
  }
  if (!state || !savedState || state !== savedState) {
    return res.redirect(`${feUrl}/login?error=invalid_oauth_state`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: env.googleCallbackUrl,
        grant_type: "authorization_code"
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      return res.redirect(`${env.frontendUrl}/login?error=google_exchange_failed`);
    }

    const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await userInfoRes.json();
    if (!profile?.sub) {
      return res.redirect(`${env.frontendUrl}/login?error=google_profile_failed`);
    }

    const email = profile.email || null;
    const collegeVerified = Boolean(profile.email_verified && isCollegeEmail(email));

    // 1. Link to existing account if google_id matches or verified email matches
    const existingRes = await query(
      `SELECT id, github_id, google_id, username, display_name, email, avatar_url, college_verified, auth_provider
       FROM users
       WHERE google_id = $1 OR ($2::text IS NOT NULL AND $3::boolean = TRUE AND lower(email) = lower($2))
       LIMIT 1`,
      [profile.sub, email, Boolean(profile.email_verified)]
    );

    let user;
    if (existingRes.rows.length > 0) {
      const updated = await query(
        `UPDATE users
         SET google_id = COALESCE(google_id, $1),
             display_name = COALESCE(display_name, $2),
             avatar_url = COALESCE(avatar_url, $3),
             email = COALESCE(email, $4),
             college_verified = college_verified OR $5
         WHERE id = $6
         RETURNING id, github_id, google_id, username, display_name, email, avatar_url, college_verified, auth_provider`,
        [
          profile.sub,
          profile.name || null,
          profile.picture || null,
          email,
          collegeVerified,
          existingRes.rows[0].id
        ]
      );
      user = updated.rows[0];
    } else {
      const username = makeUsernameFromEmail(email, profile.sub);
      const inserted = await query(
        `INSERT INTO users (google_id, username, display_name, email, avatar_url, bio, college_verified, auth_provider)
         VALUES ($1, $2, $3, $4, $5, '', $6, 'google')
         RETURNING id, github_id, google_id, username, display_name, email, avatar_url, college_verified, auth_provider`,
        [profile.sub, username, profile.name || username, email, profile.picture || null, collegeVerified]
      );
      user = inserted.rows[0];
    }

    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/auth" });
    setSessionCookie(res, signSessionToken(user));
    return res.redirect(`${feUrl}/dashboard`);
  } catch (err) {
    console.error("[auth] google callback error:", err.message);
    return res.redirect(`${feUrl}/login?error=server_error`);
  }
});

// =========================================================
// Session Endpoints
// =========================================================

// GET /auth/me
router.get("/me", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT id, github_id, google_id, username, display_name, email, avatar_url, bio, college_verified, auth_provider, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    return res.json({ user: result.rows[0] });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /auth/logout
router.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  return res.json({ ok: true });
});

export default router;
