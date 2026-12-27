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
    const line = msg.endsWith("\n") ? msg : `${msg}\n`;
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

    const appDir = path.join(workDir, "app");
    const buildContext = path.resolve(appDir, rootDir || ".");
    if (buildContext !== path.resolve(appDir) && !buildContext.startsWith(path.resolve(appDir) + path.sep)) {
      throw new Error(`Unsafe rootDir outside repository: ${rootDir}`);
    }

    const dockerfilePath = path.join(buildContext, "Dockerfile");
    const hasDockerfile = await fs
      .stat(dockerfilePath)
      .then((s) => s.isFile())
      .catch(() => false);

    let buildOut;
    if (hasDockerfile) {
      record(`Detected Dockerfile — building OCI image ${imageTag} via docker build...`);
      buildOut = await execFileAsync(
        "docker",
        ["build", "-t", imageTag, "-f", dockerfilePath, buildContext],
        { cwd: buildContext, timeout: BUILD_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }
      );
    } else {
      record(`Building OCI image ${imageTag} via Railpack (timeout ${BUILD_TIMEOUT_MS / 1000}s)...`);
      buildOut = await execFileAsync(
        "railpack",
        ["build", buildContext, "--name", imageTag],
        { cwd: buildContext, timeout: BUILD_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }
      );
    }

    if (buildOut.stdout) record(buildOut.stdout);
    if (buildOut.stderr) record(buildOut.stderr);

    const shaOut = await execFileAsync("git", ["-C", appDir, "rev-parse", "--short", "HEAD"]);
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
