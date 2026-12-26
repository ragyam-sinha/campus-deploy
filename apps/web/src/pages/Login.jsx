import React from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Github, Rocket, Sparkles, ShieldCheck, Globe, ArrowRight, CheckCircle2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { authApi, systemApi } from "../api/client.js";

function StatusPill({ label, state }) {
  const styles =
    state === "online" || state === "connected" || state === "ready"
      ? {
          wrap: "border-emerald-200 bg-emerald-50 text-emerald-700",
          dot: "bg-emerald-500"
        }
      : state === "offline"
      ? {
          wrap: "border-rose-200 bg-rose-50 text-rose-700",
          dot: "bg-rose-400"
        }
      : {
          wrap: "border-amber-200 bg-amber-50 text-amber-700",
          dot: "bg-amber-400"
        };

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${styles.wrap}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${styles.dot}`} />
      <span className="text-[#5c5476]">{label}:</span>
      <span className="font-mono font-semibold">{state}</span>
    </span>
  );
}

export default function Login({ user }) {
  const [params] = useSearchParams();
  const error = params.get("error");

  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: systemApi.health,
    retry: false
  });

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="mx-auto max-w-4xl py-6">
      <div className="surface-card relative overflow-hidden p-8 text-center sm:p-12">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[420px] -translate-x-1/2 rounded-full bg-violet-300/35 blur-3xl" />

        <div className="relative">
          <div className="badge-lavender mb-5">
            <Sparkles className="h-3.5 w-3.5 text-violet-600" />
            $0-Cost Student PaaS with RAG Debugging
          </div>

          <h1 className="mx-auto max-w-2xl text-4xl font-extrabold tracking-tight text-lavender-950 sm:text-5xl sm:leading-[1.1]">
            Deploy campus projects in{" "}
            <span className="bg-gradient-to-r from-violet-600 via-purple-500 to-indigo-500 bg-clip-text text-transparent">
              one click
            </span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#5c5476]">
            Connect your GitHub repository, get a free live HTTPS URL without a credit card, and
            resolve cryptic build failures instantly with Retrieval-Augmented Generation.
          </p>

          {error && (
            <div className="mx-auto mt-6 max-w-md rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              GitHub sign-in error: <span className="font-mono font-semibold">{error}</span>
            </div>
          )}

          <div className="mt-8 flex flex-col items-center gap-3">
            <a href={authApi.loginUrl} className="btn-primary px-7 py-3 text-sm">
              <Github className="h-5 w-5" />
              Continue with GitHub
              <ArrowRight className="h-4 w-4" />
            </a>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#6e6588]">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-violet-500" />
                No credit card required
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-violet-500" />
                HTTPS included
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-violet-500" />
                Auto-sleep backend containers
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-card-interactive p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
            <Rocket className="h-5 w-5" />
          </div>
          <h3 className="mt-3.5 text-sm font-semibold text-lavender-950">One-Click Deploys</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c5476]">
            Static builds via GitHub Actions and zero-Dockerfile full-stack Docker via Railpack.
          </p>
        </div>

        <div className="surface-card-interactive p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-100 text-fuchsia-600">
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="mt-3.5 text-sm font-semibold text-lavender-950">RAG Fix My Build</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c5476]">
            Prunes noisy logs and returns structured root-cause fixes grounded in real docs.
          </p>
        </div>

        <div className="surface-card-interactive p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
            <Globe className="h-5 w-5" />
          </div>
          <h3 className="mt-3.5 text-sm font-semibold text-lavender-950">Zero-Domain URLs</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c5476]">
            Ship immediately on <code className="rounded bg-lavender-100 px-1 py-0.5 font-mono text-[11px] text-violet-700">/sites/slug/</code> or DuckDNS wildcard HTTPS.
          </p>
        </div>
      </div>

      {health && (
        <div className="surface-card mt-6 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-lavender-900">
              <ShieldCheck className="h-4 w-4 text-violet-600" />
              Local Service Status
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusPill label="API" state="online" />
              <StatusPill label="DB" state={health.db?.ok ? "connected" : "pending .env"} />
              <StatusPill label="RAG" state={health.rag?.ok ? "online" : "offline"} />
              <StatusPill
                label="GitHub OAuth"
                state={health.config?.githubOAuth ? "ready" : "pending .env"}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
