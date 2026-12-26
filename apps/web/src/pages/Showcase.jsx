import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, Sparkles, ExternalLink, Code2, Info, ArrowUpRight } from "lucide-react";
import { publicApi } from "../api/client.js";

const SAMPLE_QUERIES = [
  "AI apps built with Python",
  "Real-time WebSocket chat",
  "React & Vite dashboards",
  "Hackathon demo tools"
];

export default function Showcase() {
  const [input, setInput] = useState("");
  const [queryText, setQueryText] = useState("");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["showcase", queryText],
    queryFn: () => publicApi.showcase(queryText)
  });

  const results = data?.results || [];

  const runQuery = (q) => {
    setInput(q);
    setQueryText(q.trim());
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setQueryText(input.trim());
  };

  return (
    <div className="space-y-8">
      <section className="surface-card relative overflow-hidden px-6 py-12 text-center sm:px-10 sm:py-16">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-65" />
        <div className="pointer-events-none absolute -top-28 left-1/2 h-64 w-[520px] -translate-x-1/2 rounded-full bg-gradient-to-r from-violet-300/40 via-fuchsia-200/40 to-indigo-200/40 blur-3xl" />

        <div className="relative mx-auto max-w-2xl">
          <div className="badge-lavender mb-4">
            <Sparkles className="h-3.5 w-3.5 text-violet-600" />
            Semantic Campus Discovery · pgvector + Gemini
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-lavender-950 sm:text-5xl sm:leading-[1.1]">
            Explore Student-Built{" "}
            <span className="bg-gradient-to-r from-violet-600 via-purple-500 to-indigo-500 bg-clip-text text-transparent">
              Projects
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#5c5476] sm:text-base">
            Search live campus deployments in plain English — discover AI tools, APIs, and
            hackathon winners built by your peers.
          </p>

          <form onSubmit={handleSubmit} className="mx-auto mt-7 flex max-w-xl flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-violet-400" />
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Search campus projects semantically..."
                className="input-soft rounded-2xl py-3 pl-10 pr-4"
              />
            </div>
            <button type="submit" className="btn-primary rounded-2xl px-6 py-3">
              Search
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="text-[11px] font-medium text-[#857c9e]">Try:</span>
            {SAMPLE_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => runQuery(q)}
                className="rounded-full border border-violet-200/80 bg-white/90 px-3 py-1 text-[11px] font-medium text-[#5c5476] shadow-soft transition hover:border-violet-300 hover:bg-lavender-50 hover:text-violet-700"
              >
                {q}
              </button>
            ))}
          </div>

          {data?.mode && (
            <div className="mt-5">
              <span className="rounded-full bg-lavender-100/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-violet-700">
                search mode: {data.mode}
              </span>
            </div>
          )}
        </div>
      </section>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card h-44 animate-pulse p-5">
              <div className="h-4 w-2/3 rounded-md bg-lavender-100" />
              <div className="mt-3 h-3 w-1/3 rounded-md bg-lavender-100" />
              <div className="mt-5 h-3 w-full rounded-md bg-lavender-50" />
              <div className="mt-2 h-3 w-4/5 rounded-md bg-lavender-50" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="surface-card mx-auto flex max-w-2xl items-start gap-3 border-violet-200 bg-gradient-to-r from-lavender-50 to-white p-5 text-left">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
            <Info className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-lavender-950">Database connection pending</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#5c5476]">
              {error?.response?.data?.error ||
                "Could not reach the CampusDeploy API. Ensure apps/api is running and DATABASE_URL is configured."}
            </p>
            <p className="mt-2 text-[11px] text-[#857c9e]">
              Once you add your Supabase credentials to{" "}
              <code className="rounded bg-lavender-100 px-1.5 py-0.5 font-mono text-violet-700">
                apps/api/.env
              </code>
              , public campus deployments will appear here automatically.
            </p>
          </div>
        </div>
      ) : results.length === 0 ? (
        <div className="surface-card border-dashed p-12 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-violet-400" />
          <h3 className="mt-3 text-sm font-semibold text-lavender-950">No public projects yet</h3>
          <p className="mt-1 text-xs text-[#6e6588]">
            Deploy a public project from your dashboard to get indexed in campus semantic search.
          </p>
          <Link to="/login" className="btn-secondary mt-4 text-xs">
            Deploy your first project
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {results.map((item, idx) => (
            <div
              key={item.id || item.project_id || idx}
              className="surface-card-interactive flex flex-col justify-between p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-lavender-950">{item.name || item.title}</h3>
                  {item.similarity != null && (
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
                      {Math.round(item.similarity * 100)}% match
                    </span>
                  )}
                </div>
                {item.owner_username && (
                  <Link
                    to={`/@${item.owner_username}`}
                    className="mt-1 inline-block text-xs font-medium text-violet-600 hover:underline"
                  >
                    @{item.owner_username}
                  </Link>
                )}
                <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-[#5c5476]">
                  {item.description || item.chunk_text || "No description provided."}
                </p>
                {Array.isArray(item.tech_stack) && item.tech_stack.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {item.tech_stack.slice(0, 5).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-lg border border-violet-200/70 bg-lavender-50 px-2 py-0.5 text-[11px] font-medium text-violet-700"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center gap-4 border-t border-violet-100 pt-3.5 text-xs font-medium">
                {item.live_url && (
                  <a
                    href={item.live_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-violet-600 hover:text-violet-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Live Demo
                  </a>
                )}
                {item.repo_full_name && (
                  <a
                    href={`https://github.com/${item.repo_full_name}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#6e6588] hover:text-lavender-950"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    Source
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
