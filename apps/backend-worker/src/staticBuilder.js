import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const BUILD_TIMEOUT_MS = Number(process.env.BUILD_TIMEOUT_MS || 300000);
const LOCAL_SITES_DIR = (process.env.LOCAL_SITES_DIR || "").trim();
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const SUPABASE_STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "deployments";

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const SAFE_REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

const MIME_MAP = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8"
};

function resolveInside(baseDir, relPath) {
  const target = path.resolve(baseDir, relPath || ".");
  const base = path.resolve(baseDir);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error(`Unsafe path outside build directory: ${relPath}`);
  }
  return target;
}

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walkFiles(full) : Promise.resolve([full]);
    })
  );
  return nested.flat();
}

async function copyToLocalSites(outDir, storagePath, record) {
  const destDir = resolveInside(LOCAL_SITES_DIR, storagePath);
  await fs.rm(destDir, { recursive: true, force: true }).catch(() => {});
  await fs.mkdir(destDir, { recursive: true });
  await fs.cp(outDir, destDir, { recursive: true });
  record(`Stored static build locally at ${destDir}`);
}

async function uploadToSupabaseStorage(outDir, storagePath, record) {
  const files = await walkFiles(outDir);
  record(`Uploading ${files.length} files to ${SUPABASE_STORAGE_BUCKET}/${storagePath}/...`);
  for (const file of files) {
    const rel = path.relative(outDir, file).replace(/\\/g, "/");
    const contentType = MIME_MAP[path.extname(file).toLowerCase()] || "application/octet-stream";
    const body = await fs.readFile(file);
    const url = `${SUPABASE_URL}/storage/v1/object/${SUPABASE_STORAGE_BUCKET}/${storagePath}/${rel}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": contentType,
        "x-upsert": "true"
      },
      body
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase Storage upload failed for ${rel} (${res.status}): ${errText}`);
    }
  }
  record("Supabase Storage upload complete.");
}

export async function buildStaticSiteLocally({
  repoFullName,
  branch = "main",
  rootDir = ".",
  slug,
  deploymentId,
  framework = "vite",
  installCmd = "npm install",
  buildCmd = "npm run build",
  outputDir = "dist",
  onLog = () => {}
}) {
  if (!SAFE_SLUG_RE.test(slug || "")) {
    throw new Error(`Invalid project slug: ${slug}`);
  }
  if (!SAFE_REPO_RE.test(repoFullName || "")) {
    throw new Error(`Invalid repository name: ${repoFullName}`);
  }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `campus-static-${slug}-`));
  const logs = [];
  const record = (msg) => {
    const line = msg.endsWith("\n") ? msg : `${msg}\n`;
    logs.push(line);
    onLog(line);
  };

  try {
    record(`Self-hosted builder cloning https://github.com/${repoFullName}.git@${branch}...`);
    const cloneOut = await execFileAsync(
      "git",
      ["clone", "--depth", "1", "--branch", branch, `https://github.com/${repoFullName}.git`, "app"],
      { cwd: workDir, timeout: 120000 }
    );
    if (cloneOut.stdout) record(cloneOut.stdout);

    const appDir = path.join(workDir, "app");
    const buildContext = resolveInside(appDir, rootDir);
    const shaOut = await execFileAsync("git", ["-C", appDir, "rev-parse", "--short", "HEAD"]);
    const commitSha = shaOut.stdout.trim();

    const buildEnv = {
      ...process.env,
      CI: "true",
      VITE_BASE: `/sites/${slug}/`
    };

    let effectiveInstallCmd = installCmd;
    if (effectiveInstallCmd === "npm install") {
      const hasPnpmLock = await fs
        .stat(path.join(buildContext, "pnpm-lock.yaml"))
        .then((s) => s.isFile())
        .catch(() => false);
      if (hasPnpmLock) {
        effectiveInstallCmd = "pnpm install";
      }
    }

    record(`>>> Running install: ${effectiveInstallCmd}`);
    const installOut = await execFileAsync("sh", ["-c", effectiveInstallCmd], {
      cwd: buildContext,
      env: buildEnv,
      timeout: BUILD_TIMEOUT_MS,
      maxBuffer: 10 * 1024 * 1024
    });
    if (installOut.stdout) record(installOut.stdout);
    if (installOut.stderr) record(installOut.stderr);

    const effectiveBuildCmd =
      framework === "vite" && !buildCmd.includes("--base")
        ? `npx vite build --base="/sites/${slug}/"`
        : buildCmd;
    record(`>>> Running build: ${effectiveBuildCmd}`);
    const buildOut = await execFileAsync("sh", ["-c", effectiveBuildCmd], {
      cwd: buildContext,
      env: buildEnv,
      timeout: BUILD_TIMEOUT_MS,
      maxBuffer: 10 * 1024 * 1024
    });
    if (buildOut.stdout) record(buildOut.stdout);
    if (buildOut.stderr) record(buildOut.stderr);

    const outDir = resolveInside(buildContext, outputDir);
    const stat = await fs.stat(outDir).catch(() => null);
    if (!stat || !stat.isDirectory()) {
      throw new Error(`Build output directory not found: ${outputDir}`);
    }

    const storagePath = `${slug}/${deploymentId}`;
    let stored = false;

    if (LOCAL_SITES_DIR) {
      await copyToLocalSites(outDir, storagePath, record);
      stored = true;
    }

    if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      await uploadToSupabaseStorage(outDir, storagePath, record);
      stored = true;
    }

    if (!stored) {
      throw new Error(
        "No static storage configured. Set LOCAL_SITES_DIR or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY."
      );
    }

    let readme = "";
    try {
      readme = (await fs.readFile(path.join(appDir, "README.md"), "utf8")).slice(0, 15000);
    } catch {
      // optional
    }

    return { storagePath, commitSha, readme, logs: logs.join("") };
  } catch (err) {
    record(`BUILD ERROR: ${err.stderr || err.message}`);
    const error = new Error(err.message);
    error.logs = logs.join("");
    throw error;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
