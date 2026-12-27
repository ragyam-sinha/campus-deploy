import React, { useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Rocket,
  ExternalLink,
  RotateCcw,
  Trash2,
  GitBranch,
  Loader2,
  History
} from "lucide-react";
import { toast } from "sonner";
import { projectApi, deployApi } from "../api/client.js";
import LiveLogViewer from "../components/LiveLogViewer.jsx";
import FixMyBuildCard from "../components/FixMyBuildCard.jsx";
import EnvVarManager from "../components/EnvVarManager.jsx";
import { useAppStore } from "../store/useAppStore.js";

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [selectedDeployId, setSelectedDeployId] = useState(null);
  const { ragDiagnosis, setLogSnapshot } = useAppStore();

  const { data: project, isLoading } = useQuery({
    queryKey: ["projects", id],
    queryFn: () => projectApi.get(id)
  });

  const { data: deployments = [] } = useQuery({
    queryKey: ["projects", id, "deployments"],
    queryFn: () => deployApi.listForProject(id),
    refetchInterval: (query) => {
      const list = query.state.data || [];
      const hasActive = list.some((d) => d.status === "queued" || d.status === "building");
      return hasActive ? 3000 : 10000;
    }
  });

  const activeDeployId = selectedDeployId || deployments[0]?.id || null;
  const activeDeploy = deployments.find((d) => d.id === activeDeployId) || null;

  const deployMutation = useMutation({
    mutationFn: () => deployApi.trigger(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["projects", id, "deployments"] });
      setSelectedDeployId(res.deployment.id);
      toast.success("Deployment triggered!");
    },
    onError: (err) => toast.error(err.response?.data?.error || "Deploy failed")
  });

  const rollbackMutation = useMutation({
    mutationFn: (deployId) => deployApi.rollback(deployId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects", id] });
      toast.success("Rolled back active deployment!");
    }
  });

  const deleteMutation = useMutation({
    mutationFn: () => projectApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project deleted");
      navigate("/dashboard");
    }
  });

  if (isLoading || !project) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[#6e6588]">
        Loading project details...
      </div>
    );
  }

  const displayedDiagnosis = ragDiagnosis || activeDeploy?.rag_diagnosis_json || null;

  return (
    <div className="space-y-6">
      <div className="surface-card flex flex-wrap items-start justify-between gap-4 p-6">
        <div>
          <Link
            to="/dashboard"
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-[#6e6588] transition hover:text-violet-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to dashboard
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-lavender-950">{project.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-[#5c5476]">
            <span className="font-mono">{project.repo_full_name}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-lavender-100 px-2 py-0.5 text-lavender-900">
              <GitBranch className="h-3 w-3 text-violet-500" />
              {project.branch}
            </span>
            <span className="rounded-full border border-violet-200 bg-white px-2.5 py-0.5 font-medium text-violet-700">
              {project.framework}
            </span>
            {project.live_url && (
              <a
                href={project.live_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-violet-600 hover:text-violet-800 hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                Open Live Site
              </a>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => deployMutation.mutate()}
            disabled={deployMutation.isPending}
            className="btn-primary"
          >
            {deployMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Rocket className="h-4 w-4" />
            )}
            Deploy Now
          </button>
          <button
            onClick={() => {
              if (window.confirm(`Delete "${project.name}"?`)) {
                deleteMutation.mutate();
              }
            }}
            className="rounded-xl border border-rose-200 bg-white p-2.5 text-rose-500 shadow-soft transition hover:bg-rose-50"
            title="Delete project"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {activeDeploy?.status === "failed" && (
        <FixMyBuildCard
          deploymentId={activeDeploy.id}
          framework={project.framework}
          diagnosis={displayedDiagnosis}
          onRegenerate={(diag) =>
            setLogSnapshot({
              chunk: useAppStore.getState().liveLogs,
              status: "failed",
              ragDiagnosis: diag
            })
          }
        />
      )}

      <LiveLogViewer
        deploymentId={activeDeployId}
        onStatusChange={(data) => {
          if (data.status === "ready" || data.status === "failed") {
            qc.invalidateQueries({ queryKey: ["projects", id] });
            qc.invalidateQueries({ queryKey: ["projects", id, "deployments"] });
          }
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="surface-card space-y-3 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-lavender-950">
            <History className="h-4 w-4 text-violet-600" />
            Deployment History
          </div>
          {deployments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-violet-200 bg-lavender-50/50 p-4 text-xs text-[#6e6588]">
              No deployments yet. Click Deploy Now to trigger your first build.
            </p>
          ) : (
            <div className="divide-y divide-violet-100">
              {deployments.map((d) => (
                <div
                  key={d.id}
                  onClick={() => setSelectedDeployId(d.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition ${
                    activeDeployId === d.id
                      ? "bg-lavender-100/80 ring-1 ring-violet-200"
                      : "hover:bg-lavender-50"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`font-semibold uppercase ${
                          d.status === "ready"
                            ? "text-emerald-600"
                            : d.status === "failed"
                            ? "text-rose-600"
                            : "text-amber-600"
                        }`}
                      >
                        {d.status}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#5c5476] ring-1 ring-violet-100">
                        {d.commit_sha || "head"}
                      </span>
                      <span className="text-[#857c9e]">{d.triggered_by}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#5c5476]">
                      {d.commit_message || "Deployment"}
                    </p>
                  </div>
                  {d.status === "ready" && project.active_deploy_id !== d.id && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        rollbackMutation.mutate(d.id);
                      }}
                      className="btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Rollback
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <EnvVarManager projectId={id} />
      </div>
    </div>
  );
}
