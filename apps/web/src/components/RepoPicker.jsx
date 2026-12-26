import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GitBranch, Lock, Globe, Search, Loader2 } from "lucide-react";
import { githubApi } from "../api/client.js";

export default function RepoPicker({ onSelect }) {
  const [search, setSearch] = useState("");
  const { data: repos = [], isLoading, error } = useQuery({
    queryKey: ["github", "repos"],
    queryFn: githubApi.repos
  });

  const filtered = repos.filter((r) =>
    r.full_name.toLowerCase().includes(search.toLowerCase())
  );

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-violet-200 bg-lavender-50 p-6 text-sm text-[#5c5476]">
        <Loader2 className="h-4 w-4 animate-spin text-violet-600" />
        Loading your GitHub repositories...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        Could not load repositories: {error.response?.data?.error || error.message}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-violet-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your GitHub repositories..."
          className="input-soft pl-10"
        />
      </div>

      <div className="soft-scroll max-h-72 space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#857c9e]">No repositories matched.</p>
        ) : (
          filtered.map((repo) => (
            <button
              key={repo.id}
              type="button"
              onClick={() => onSelect(repo)}
              className="flex w-full items-center justify-between rounded-xl border border-violet-200/80 bg-white px-3.5 py-2.5 text-left shadow-soft transition hover:border-violet-300 hover:bg-lavender-50"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {repo.private ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                  )}
                  <span className="truncate text-sm font-medium text-lavender-950">
                    {repo.full_name}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-[#6e6588]">
                  <span className="inline-flex items-center gap-1">
                    <GitBranch className="h-3 w-3 text-violet-400" />
                    {repo.default_branch}
                  </span>
                  {repo.language && <span>{repo.language}</span>}
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-700">
                Import
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
