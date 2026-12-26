import { env } from "../config/env.js";
import { enqueueJob, QUEUE_NAMES } from "../config/queue.js";
import { publishLog } from "./logBus.service.js";

export async function dispatchBuild({ project, deployment, envVars = {} }) {
  const payload = {
    project_id: project.id,
    deployment_id: deployment.id,
    slug: project.slug,
    repo_full_name: project.repo_full_name,
    branch: project.branch,
    root_dir: project.root_dir || ".",
    framework: project.framework || "vite",
    install_cmd: project.install_cmd || "npm install",
    build_cmd: project.build_cmd || "npm run build",
    output_dir: project.output_dir || "dist",
    start_cmd: project.start_cmd || null
  };

  if (project.type === "backend") {
    const jobId = await enqueueJob(QUEUE_NAMES.BACKEND_BUILD, { ...payload, envVars });
    publishLog(deployment.id, {
      type: "log",
      status: "queued",
      chunk: `Enqueued backend container build job${jobId ? ` (#${jobId})` : ""}.\n`
    });
    return { mode: "docker-worker", jobId };
  }

  // Static build path: trigger GitHub Actions repository_dispatch
  // Note: GitHub caps client_payload at 10 top-level properties max!
  const staticPayload = {
    project_id: payload.project_id,
    deployment_id: payload.deployment_id,
    slug: payload.slug,
    repo_full_name: payload.repo_full_name,
    branch: payload.branch,
    root_dir: payload.root_dir,
    framework: payload.framework,
    install_cmd: payload.install_cmd,
    build_cmd: payload.build_cmd,
    output_dir: payload.output_dir
  };

  if (env.githubBuilderRepo && env.githubBuilderPat) {
    const url = `https://api.github.com/repos/${env.githubBuilderRepo}/dispatches`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${env.githubBuilderPat}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      body: JSON.stringify({
        event_type: "deploy_static",
        client_payload: staticPayload
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to dispatch GitHub Actions build (${res.status}): ${errText}`);
    }

    publishLog(deployment.id, {
      type: "log",
      status: "queued",
      chunk: `Dispatched static build to GitHub Actions (${env.githubBuilderRepo}).\n`
    });
    return { mode: "github-actions" };
  }

  // Fallback when builder repo isn't configured yet: queue inside pg-boss
  const jobId = await enqueueJob(QUEUE_NAMES.STATIC_BUILD, payload);
  publishLog(deployment.id, {
    type: "log",
    status: "queued",
    chunk:
      "GITHUB_BUILDER_REPO / GITHUB_BUILDER_PAT not configured. Queued build in local pg-boss queue.\n"
  });
  return { mode: "queued-fallback", jobId };
}
