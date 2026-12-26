import { env } from "../config/env.js";
import {
  getLocalRagHealth,
  localDiagnoseBuild,
  localValidateRepo
} from "./localRag.service.js";

async function postRag(path, body, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${env.ragServiceUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`RAG ${path} failed (${res.status}): ${text}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function validateRepoWithRag(payload) {
  try {
    return await postRag("/rag/validate-repo", payload, 15000);
  } catch {
    return localValidateRepo(payload);
  }
}

export async function diagnoseBuildWithRag(payload) {
  try {
    return await postRag("/rag/diagnose-build", payload, 30000);
  } catch {
    return localDiagnoseBuild(payload);
  }
}

export async function submitRagFeedback(payload) {
  return postRag("/rag/feedback", payload, 10000);
}

export async function indexProjectInRag(payload) {
  try {
    return await postRag("/rag/index-project", payload, 20000);
  } catch {
    return null;
  }
}

export async function searchShowcaseWithRag(queryText, limit = 12) {
  try {
    return await postRag("/rag/search", { query: queryText, limit }, 12000);
  } catch {
    return { results: [], rag_available: false };
  }
}

export async function checkRagHealth() {
  try {
    const res = await fetch(`${env.ragServiceUrl}/health`, {
      signal: AbortSignal.timeout(1500)
    });
    if (res.ok) {
      return { ok: true, mode: "fastapi" };
    }
  } catch {
    // FastAPI service isn't running — fall back to the built-in knowledge-base RAG engine
  }
  return getLocalRagHealth();
}
