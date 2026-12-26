import React from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ExternalLink, Code2, UserX, ArrowLeft } from "lucide-react";
import { publicApi } from "../api/client.js";

export default function StudentProfile() {
  const { handle } = useParams();
  const username = (handle || "").replace(/^@/, "");

  const { data, isLoading, error } = useQuery({
    queryKey: ["public", "user", username],
    queryFn: () => publicApi.profile(username),
    enabled: Boolean(username)
  });

  if (isLoading) {
    return (
      <div className="surface-card p-10 text-center text-sm text-[#6e6588]">
        Loading portfolio...
      </div>
    );
  }

  if (error || !data?.user) {
    return (
      <div className="surface-card mx-auto max-w-lg p-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-lavender-100 text-violet-600">
          <UserX className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-lavender-950">Profile not found</h2>
        <p className="mt-1 text-sm text-[#5c5476]">
          Student profile{" "}
          <span className="rounded bg-lavender-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-violet-700">
            @{username}
          </span>{" "}
          could not be found.
        </p>
        <Link to="/showcase" className="btn-secondary mt-5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Showcase
        </Link>
      </div>
    );
  }

  const { user, projects } = data;

  return (
    <div className="space-y-8">
      <div className="surface-card relative flex flex-wrap items-center gap-5 overflow-hidden p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-violet-200/45 blur-3xl" />
        {user.avatar_url && (
          <img
            src={user.avatar_url}
            alt={user.username}
            className="h-16 w-16 rounded-2xl border-2 border-violet-200 shadow-soft"
          />
        )}
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-lavender-950">
              {user.display_name || user.username}
            </h1>
            {user.college_verified && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-lavender-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
                <BadgeCheck className="h-3.5 w-3.5" />
                Verified Student
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-violet-600">@{user.username}</p>
          {user.bio && <p className="mt-1.5 max-w-xl text-sm text-[#5c5476]">{user.bio}</p>}
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-lg font-bold tracking-tight text-lavender-950">
          Public Projects ({projects.length})
        </h2>
        {projects.length === 0 ? (
          <div className="surface-card border-dashed p-10 text-center text-sm text-[#6e6588]">
            No public projects published yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div
                key={p.id}
                className="surface-card-interactive flex flex-col justify-between p-5"
              >
                <div>
                  <h3 className="font-semibold text-lavender-950">{p.name}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5c5476]">
                    {p.description || "Deployed on CampusDeploy AI"}
                  </p>
                  {p.tech_stack?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {p.tech_stack.map((t) => (
                        <span
                          key={t}
                          className="rounded-lg border border-violet-200/70 bg-lavender-50 px-2 py-0.5 text-[11px] font-medium text-violet-700"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="mt-4 flex items-center gap-4 border-t border-violet-100 pt-3 text-xs font-medium">
                  {p.live_url && (
                    <a
                      href={p.live_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-violet-600 hover:text-violet-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Live Demo
                    </a>
                  )}
                  <a
                    href={`https://github.com/${p.repo_full_name}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#6e6588] hover:text-lavender-950"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    GitHub
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
