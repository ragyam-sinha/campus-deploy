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

// GET /auth/github -> Redirect student to GitHub OAuth
router.get("/github", (req, res) => {
  if (!env.githubClientId || !env.githubClientSecret) {
    return res.status(503).json({
      error: "GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET."
    });
  }
  const state = crypto.randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    client_id: env.githubClientId,
    redirect_uri: env.githubCallbackUrl,
    scope: "read:user user:email repo",
    state
  });
  return res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// GET /auth/github/callback -> Exchange code, upsert user, set HTTP-only JWT cookie
router.get("/github/callback", async (req, res) => {
  const { code } = req.query;
  if (!code) {
    return res.redirect(`${env.frontendUrl}/login?error=missing_code`);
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
      return res.redirect(`${env.frontendUrl}/login?error=oauth_exchange_failed`);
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
    const collegeVerified = Boolean(
      email && /\.(edu|ac\.[a-z]{2,})$/i.test(email)
    );

    const dbRes = await query(
      `INSERT INTO users (github_id, username, display_name, email, avatar_url, bio, github_token_enc, college_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (github_id) DO UPDATE SET
         username = EXCLUDED.username,
         display_name = EXCLUDED.display_name,
         email = COALESCE(EXCLUDED.email, users.email),
         avatar_url = EXCLUDED.avatar_url,
         bio = EXCLUDED.bio,
         github_token_enc = EXCLUDED.github_token_enc,
         college_verified = users.college_verified OR EXCLUDED.college_verified
       RETURNING id, github_id, username, display_name, email, avatar_url, college_verified`,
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

    const user = dbRes.rows[0];
    const jwtToken = signSessionToken(user);
    setSessionCookie(res, jwtToken);
    return res.redirect(`${env.frontendUrl}/dashboard`);
  } catch (err) {
    console.error("[auth] callback error:", err.message);
    return res.redirect(`${env.frontendUrl}/login?error=server_error`);
  }
});

// GET /auth/me
router.get("/me", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT id, github_id, username, display_name, email, avatar_url, bio, college_verified, created_at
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
router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  return res.json({ ok: true });
});

export default router;
