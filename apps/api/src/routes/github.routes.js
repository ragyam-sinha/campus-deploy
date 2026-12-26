import express from "express";
import { query } from "../config/db.js";
import { unpackToken } from "../config/crypto.js";
import { requireAuth } from "../middleware/auth.js";
import { validateRepoWithRag } from "../services/ragClient.service.js";

const router = express.Router();

async function getGithubHeaders(userId) {
  const res = await query(`SELECT github_token_enc FROM users WHERE id = $1`, [userId]);
  const enc = res.rows[0]?.github_token_enc;
  const token = unpackToken(enc);
  if (!token) {
    const err = new Error("GitHub access token missing. Please sign in again.");
    err.statusCode = 401;
    throw err;
  }
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

async function fetchRepoFile(owner, repo, filePath, ref, headers) {
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(ref)}`;
  const res = await fetch(url, { headers });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.content) return null;
  return Buffer.from(data.content, "base64").toString("utf8");
}

// GET /api/github/repos
router.get("/repos", requireAuth, async (req, res) => {
  try {
    const headers = await getGithubHeaders(req.user.id);
    const ghRes = await fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator",
      { headers }
    );
    if (!ghRes.ok) {
      return res.status(ghRes.status).json({ error: "Failed to fetch GitHub repositories" });
    }
    const repos = await ghRes.json();
    const formatted = repos.map((r) => ({
      id: r.id,
      name: r.name,
      full_name: r.full_name,
      default_branch: r.default_branch,
      private: r.private,
      language: r.language,
      description: r.description,
      updated_at: r.updated_at,
      html_url: r.html_url
    }));
    return res.json({ repos: formatted });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/github/repos/:owner/:repo/branches
router.get("/repos/:owner/:repo/branches", requireAuth, async (req, res) => {
  const { owner, repo } = req.params;
  try {
    const headers = await getGithubHeaders(req.user.id);
    const ghRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/branches?per_page=30`,
      { headers }
    );
    if (!ghRes.ok) {
      return res.status(ghRes.status).json({ error: "Failed to fetch branches" });
    }
    const branches = await ghRes.json();
    return res.json({ branches: branches.map((b) => b.name) });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// GET /api/github/repos/:owner/:repo/config?branch=main -> Reads config files & runs RAG pre-build check
router.get("/repos/:owner/:repo/config", requireAuth, async (req, res) => {
  const { owner, repo } = req.params;
  const branch = req.query.branch || "main";
  try {
    const headers = await getGithubHeaders(req.user.id);
    const [packageJson, requirementsTxt, viteConfig, readme] = await Promise.all([
      fetchRepoFile(owner, repo, "package.json", branch, headers),
      fetchRepoFile(owner, repo, "requirements.txt", branch, headers),
      fetchRepoFile(owner, repo, "vite.config.js", branch, headers).then(
        (f) => f || fetchRepoFile(owner, repo, "vite.config.ts", branch, headers)
      ),
      fetchRepoFile(owner, repo, "README.md", branch, headers)
    ]);

    const files = {};
    if (packageJson) files["package.json"] = packageJson;
    if (requirementsTxt) files["requirements.txt"] = requirementsTxt;
    if (viteConfig) files["vite.config.js"] = viteConfig;
    if (readme) files["README.md"] = readme;

    const validation = await validateRepoWithRag({
      repo_full_name: `${owner}/${repo}`,
      branch,
      files
    });

    return res.json({ files_found: Object.keys(files), validation });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

export default router;
