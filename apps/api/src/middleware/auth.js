import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { verifyInternalSecret } from "../config/crypto.js";

export const SESSION_COOKIE_NAME = "campus_session";

export function signSessionToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      githubId: user.github_id
    },
    env.jwtSecret,
    { expiresIn: "7d" }
  );
}

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: env.isProd ? "none" : "lax",
    secure: env.isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/"
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: env.isProd ? "none" : "lax",
    secure: env.isProd,
    path: "/"
  });
}

export function requireAuth(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.user = {
      id: payload.sub,
      username: payload.username,
      githubId: payload.githubId
    };
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}

export function requireInternalSecret(req, res, next) {
  const headerSecret = req.headers["x-internal-secret"];
  if (!verifyInternalSecret(headerSecret, env.internalWebhookSecret)) {
    return res.status(401).json({ error: "Invalid internal secret" });
  }
  return next();
}
