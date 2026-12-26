import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const BUILD_TIMEOUT_MS = Number(process.env.BUILD_TIMEOUT_MS || 300000); // 5 minutes

export async function buildImageWithRailpack({
  repoFullName,
  branch = "main",
  rootDir = ".",
  slug,
  deploymentId,
  onLog = () => {}
}) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `campus-build-${slug}-`));
  const imageTag = `campusdeploy/${slug}:${deploymentId.slice(0, 8)}`;
  const logs = [];

  const record = (msg) => {
    const line = `${msg}\n`;
    logs.push(line);
    onLog(line);
  };

  try {
    record(`Cloning https://github.com/${repoFullName}.git@${branch}...`);
    const cloneOut = await execFileAsync(
      "git",
      ["clone", "--depth", "1", "--branch", branch, `https://github.com/${repoFullName}.git`, "app"],
      { cwd: workDir, timeout: 120000 }
    );
    if (cloneOut.stdout) record(cloneOut.stdout);

    const buildContext = path.join(workDir, "app", rootDir);
    record(`Building OCI image ${imageTag} via Railpack (timeout ${BUILD_TIMEOUT_MS / 1000}s)...`);

    const buildOut = await execFileAsync(
      "railpack",
      ["build", buildContext, "--name", imageTag],
      { cwd: buildContext, timeout: BUILD_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }
    );
    if (buildOut.stdout) record(buildOut.stdout);
    if (buildOut.stderr) record(buildOut.stderr);

    const shaOut = await execFileAsync("git", ["-C", path.join(workDir, "app"), "rev-parse", "--short", "HEAD"]);
    const commitSha = shaOut.stdout.trim();

    record(`Image built successfully: ${imageTag} (${commitSha})`);
    return { imageTag, commitSha, logs: logs.join("") };
  } catch (err) {
    record(`BUILD ERROR: ${err.stderr || err.message}`);
    const error = new Error(err.message);
    error.logs = logs.join("");
    throw error;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
