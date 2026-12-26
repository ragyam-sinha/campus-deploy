import { env } from "../config/env.js";
import { verifyGithubSignature } from "../config/crypto.js";

export function verifyWebhook(req, res, next) {
  const signature = req.headers["x-hub-signature-256"];
  if (!env.githubWebhookSecret) {
    return res.status(503).json({ error: "GITHUB_WEBHOOK_SECRET not configured" });
  }
  if (!verifyGithubSignature(req.rawBody, signature, env.githubWebhookSecret)) {
    return res.status(401).json({ error: "Invalid GitHub webhook signature" });
  }
  return next();
}
