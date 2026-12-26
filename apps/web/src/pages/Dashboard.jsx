import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, ExternalLink, GitBranch, X, Loader2, Rocket, Layers } from "lucide-react";
import { toast } from "sonner";
import { githubApi, projectApi } from "../api/client.js";
import RepoPicker from "../components/RepoPicker.jsx";
import PreBuildCheck from "../components/PreBuildCheck.jsx";

const statusStyle = {
  ready: "border-emerald-200 bg-emerald-50 text-emerald-700",
  building: "border-amber-200 bg-amber-50 text-amber-700",
  failed: "border-rose-200 bg-rose-50 text-rose-700",
  queued: "border-violet-200 bg-lavender-50 text-violet-700",
  sleeping: "border-indigo-200 bg-indigo-50 text-indigo-700"
};

export default function Dashboard({ user }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showImport, setShowImport] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState(null);
  const [validation, setValidation] = useState(null);
  const [validating, setValidating] = useState(false);
  const [form, setForm] = useState({
    name: "",
    branch: "main",
    type: "static",
    framework: "vite",
    install_cmd: "npm install",
    build_cmd: "npm run build",
    output_dir: "dist",
    is_public: true,
    description: ""
  });

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: projectApi.list
  });

  const createMutation = useMutation({
    mutationFn: () =>
      projectApi.create({
        ...form,
        repo_full_name: selectedRepo.full_name,
        tech_stack: validation?.detected?.tech_stack || [form.framework]
      }),
    onSuccess: (project) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      setShowImport(false);
      setSelectedRepo(null);
      setValidation(null);
      toast.success("Project imported!");
      navigate(`/projects/${project.id}`);
    },
    onError: (err) => toast.error(err.response?.data?.error || "Failed to import project")
  });

  const handleSelectRepo = async (repo) => {
    setSelectedRepo(repo);
    setForm((prev) => ({
      ...prev,
      name: repo.name,
      branch: repo.default_branch || "main",
      description: repo.description || ""
    }));

    const [owner, name] = repo.full_name.split("/");
    setValidating(true);
    try {
      const res = await githubApi.inspectConfig(owner, name, repo.default_branch || "main");
      setValidation(res.validation);
      const d = res.validation?.detected;
      if (d) {
        setForm((prev) => ({
          ...prev,
          framework: d.framework || prev.framework,
          type: d.type || prev.type,
          install_cmd: d.install_cmd || prev.install_cmd,
          build_cmd: d.build_cmd || prev.build_cmd,
          output_dir: d.output_dir || prev.output_dir
        }));
      }
    } catch {
      setValidation(null);
    } finally {
      setValidating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-lavender-950">Your Projects</h1>
          <p className="mt-0.5 text-sm text-[#5c5476]">
            Welcome back, <span className="font-semibold text-violet-600">@{user.username}</span>.
            Import a repository to deploy free.
          </p>
        </div>
        <button
          onClick={() => {
            setShowImport(true);
            setSelectedRepo(null);
            setValidation(null);
          }}
          className="btn-primary"
        >
          <Plus className="h-4 w-4" />
          New Project
        </button>
      </div>

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-lavender-950/35 p-4 backdrop-blur-sm">
          <div className="soft-scroll max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-violet-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-lavender-950">
                  {selectedRepo ? `Configure ${selectedRepo.full_name}` : "Import GitHub Repository"}
                </h2>
                <p className="text-xs text-[#6e6588]">
                  {selectedRepo
                    ? "Review RAG-detected build settings before importing."
                    : "Choose any repository to auto-detect framework and pitfalls."}
                </p>
              </div>
              <button
                onClick={() => setShowImport(false)}
                className="rounded-xl p-1.5 text-[#6e6588] transition hover:bg-lavender-100 hover:text-violet-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!selectedRepo ? (
              <RepoPicker onSelect={handleSelectRepo} />
            ) : (
              <div className="space-y-4">
                <PreBuildCheck validation={validation} loading={validating} />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-[#5c5476]">
                    Project Name
                    <input
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="input-soft mt-1 py-2"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#5c5476]">
                    Branch
                    <input
                      value={form.branch}
                      onChange={(e) => setForm({ ...form, branch: e.target.value })}
                      className="input-soft mt-1 py-2"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#5c5476]">
                    Deployment Type
                    <select
                      value={form.type}
                      onChange={(e) => setForm({ ...form, type: e.target.value })}
                      className="input-soft mt-1 py-2"
                    >
                      <option value="static">Static Site (GitHub Actions)</option>
                      <option value="backend">Full-Stack Backend (Docker + Railpack)</option>
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-[#5c5476]">
                    Framework
                    <input
                      value={form.framework}
                      onChange={(e) => setForm({ ...form, framework: e.target.value })}
                      className="input-soft mt-1 py-2"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#5c5476]">
                    Build Command
                    <input
                      value={form.build_cmd}
                      onChange={(e) => setForm({ ...form, build_cmd: e.target.value })}
                      className="input-soft mt-1 py-2 font-mono text-xs"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#5c5476]">
                    Output Directory
                    <input
                      value={form.output_dir}
                      onChange={(e) => setForm({ ...form, output_dir: e.target.value })}
                      className="input-soft mt-1 py-2 font-mono text-xs"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 rounded-xl border border-violet-100 bg-lavender-50/70 px-3 py-2.5 text-xs font-medium text-lavender-900">
                  <input
                    type="checkbox"
                    checked={form.is_public}
                    onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
                    className="h-4 w-4 rounded border-violet-300 text-violet-600 focus:ring-violet-400"
                  />
                  List in Public Campus Showcase (indexed in semantic search)
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRepo(null)}
                    className="btn-secondary py-2 text-xs"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={createMutation.isPending}
                    onClick={() => createMutation.mutate()}
                    className="btn-primary py-2 text-xs"
                  >
                    {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Create Project
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card h-36 animate-pulse p-5" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="surface-card border-dashed p-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-lavender-100 text-violet-600">
            <Rocket className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-lavender-950">No projects deployed yet</h3>
          <p className="mt-1 text-sm text-[#6e6588]">
            Import a Vite, React, Node.js, or Python repo from GitHub to get started.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const st = p.latest_status || "queued";
            return (
              <Link key={p.id} to={`/projects/${p.id}`} className="surface-card-interactive group p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-lavender-950 group-hover:text-violet-700">
                      {p.name}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-[#6e6588]">{p.repo_full_name}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-lavender-100 px-2.5 py-0.5 text-[11px] font-medium text-violet-700">
                    <Layers className="h-3 w-3" />
                    {p.type}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-[#5c5476]">
                    <GitBranch className="h-3.5 w-3.5 text-violet-400" />
                    {p.branch}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      statusStyle[st] || statusStyle.queued
                    }`}
                  >
                    {p.latest_status || "idle"}
                  </span>
                </div>

                {p.live_url && (
                  <div className="mt-3.5 flex items-center gap-1.5 truncate border-t border-violet-100 pt-3 text-xs font-medium text-violet-600">
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{p.live_url}</span>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
