import React from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Github, Rocket, Sparkles, ShieldCheck, Globe, ArrowRight, CheckCircle2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { authApi, systemApi } from "../api/client.js";

function GoogleIcon({ className = "h-4 w-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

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
            Sign in with Google or GitHub, get a free live URL without a credit card, and resolve
            cryptic build failures instantly with Retrieval-Augmented Generation.
          </p>

          {error && (
            <div className="mx-auto mt-6 max-w-md rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              {error === "oauth_origin_mismatch" ? (
                <span>
                  OAuth callback is configured for a different host. Sign in from the configured
                  host (e.g. <code className="font-mono font-semibold">http://localhost:4000/login</code>)
                  or update your OAuth callback URLs.
                </span>
              ) : error === "invalid_oauth_state" ? (
                <span>
                  Sign-in session expired or started on a different URL. Please try again on the
                  same domain.
                </span>
              ) : (
                <>
                  Sign-in error: <span className="font-mono font-semibold">{error}</span>
                </>
              )}
            </div>
          )}

          <div className="mx-auto mt-8 flex max-w-sm flex-col items-stretch gap-3">
            <a href={authApi.loginUrl} className="btn-primary w-full px-6 py-3 text-sm">
              <Github className="h-5 w-5" />
              Continue with GitHub
              <ArrowRight className="h-4 w-4" />
            </a>

            <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-[#857c9e]">
              <span className="h-px flex-1 bg-violet-200/80" />
              or
              <span className="h-px flex-1 bg-violet-200/80" />
            </div>

            <a href={authApi.googleLoginUrl} className="btn-secondary w-full px-6 py-3 text-sm">
              <GoogleIcon className="h-4 w-4" />
              Continue with Google
            </a>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#6e6588]">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-violet-500" />
              No credit card required
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-violet-500" />
              .edu / .ac auto-verification
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-violet-500" />
              Google OAuth 2.0 &amp; GitHub
            </span>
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
            Ship immediately on{" "}
            <code className="rounded bg-lavender-100 px-1 py-0.5 font-mono text-[11px] text-violet-700">
              /sites/slug/
            </code>{" "}
            or DuckDNS wildcard HTTPS.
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
              <StatusPill
                label="Google OAuth"
                state={health.config?.googleOAuth ? "ready" : "pending .env"}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
