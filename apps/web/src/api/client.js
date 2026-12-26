import axios from "axios";

export const API_BASE = import.meta.env.VITE_API_URL || "";

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json"
  }
});

export const authApi = {
  me: () => api.get("/auth/me").then((r) => r.data.user),
  logout: () => api.post("/auth/logout").then((r) => r.data),
  loginUrl: `${API_BASE}/auth/github`,
  googleLoginUrl: `${API_BASE}/auth/google`
};

export const systemApi = {
  health: () => api.get("/health").then((r) => r.data)
};

export const githubApi = {
  repos: () => api.get("/api/github/repos").then((r) => r.data.repos),
  branches: (owner, repo) =>
    api.get(`/api/github/repos/${owner}/${repo}/branches`).then((r) => r.data.branches),
  inspectConfig: (owner, repo, branch) =>
    api
      .get(`/api/github/repos/${owner}/${repo}/config`, { params: { branch } })
      .then((r) => r.data)
};

export const projectApi = {
  list: () => api.get("/api/projects").then((r) => r.data.projects),
  get: (id) => api.get(`/api/projects/${id}`).then((r) => r.data.project),
  create: (payload) => api.post("/api/projects", payload).then((r) => r.data.project),
  update: (id, payload) => api.patch(`/api/projects/${id}`, payload).then((r) => r.data.project),
  remove: (id) => api.delete(`/api/projects/${id}`).then((r) => r.data),
  listEnv: (id) => api.get(`/api/projects/${id}/env`).then((r) => r.data.env_vars),
  saveEnv: (id, vars) => api.put(`/api/projects/${id}/env`, { vars }).then((r) => r.data.env_vars),
  deleteEnv: (id, key) => api.delete(`/api/projects/${id}/env/${key}`).then((r) => r.data)
};

export const deployApi = {
  trigger: (projectId, body = {}) =>
    api.post(`/api/projects/${projectId}/deploy`, body).then((r) => r.data),
  listForProject: (projectId) =>
    api.get(`/api/projects/${projectId}/deployments`).then((r) => r.data.deployments),
  get: (deployId) => api.get(`/api/deployments/${deployId}`).then((r) => r.data.deployment),
  rollback: (deployId) => api.post(`/api/deployments/${deployId}/rollback`).then((r) => r.data),
  diagnose: (deployId) => api.post(`/api/deployments/${deployId}/diagnose`).then((r) => r.data),
  feedback: (deployId, payload) =>
    api.post(`/api/deployments/${deployId}/feedback`, payload).then((r) => r.data),
  streamUrl: (deployId) => `${API_BASE}/api/deployments/${deployId}/logs/stream`
};

export const publicApi = {
  showcase: (q = "") =>
    api.get("/api/public/showcase", { params: q ? { q } : {} }).then((r) => r.data),
  profile: (username) => api.get(`/api/public/users/${username}`).then((r) => r.data)
};
