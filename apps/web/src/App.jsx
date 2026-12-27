import React from "react";
import { Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Rocket, Compass, LayoutDashboard, LogOut, Github, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { authApi } from "./api/client.js";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import ProjectDetail from "./pages/ProjectDetail.jsx";
import Showcase from "./pages/Showcase.jsx";
import StudentProfile from "./pages/StudentProfile.jsx";

function Navbar({ user }) {
  const location = useLocation();
  const qc = useQueryClient();

  const logoutMutation = useMutation({
    mutationFn: authApi.logout,
    onSuccess: () => {
      qc.setQueryData(["auth", "me"], null);
      toast.success("Signed out");
    }
  });

  const navClass = (path) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-medium transition-all ${
      location.pathname.startsWith(path)
        ? "bg-white text-violet-700 shadow-soft ring-1 ring-violet-200/80"
        : "text-[#5c5476] hover:bg-lavender-100/70 hover:text-lavender-900"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-violet-200/60 bg-[#faf8ff]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="group flex items-center gap-2.5 font-bold tracking-tight text-lavender-950">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-glow transition-transform duration-200 group-hover:scale-105">
            <Rocket className="h-4 w-4" />
          </span>
          <span className="text-[15px]">
            CampusDeploy{" "}
            <span className="rounded-md bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700 align-middle">
              AI
            </span>
          </span>
        </Link>

        <nav className="flex shrink-0 items-center gap-1 rounded-2xl border border-violet-200/60 bg-lavender-50/75 p-1">
          <Link to="/showcase" className={`${navClass("/showcase")} whitespace-nowrap`}>
            <Compass className="h-4 w-4 shrink-0" />
            Showcase
          </Link>
          {user && (
            <Link to="/dashboard" className={`${navClass("/dashboard")} whitespace-nowrap`}>
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              Dashboard
            </Link>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <Link
                to={`/@${user.username}`}
                className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-violet-200 bg-white px-2.5 py-1 text-xs font-medium text-lavender-900 shadow-soft transition hover:border-violet-300"
              >
                {user.avatar_url && (
                  <img src={user.avatar_url} alt={user.username} className="h-5 w-5 rounded-full ring-1 ring-violet-200" />
                )}
                <span>@{user.username}</span>
              </Link>
              <button
                onClick={() => logoutMutation.mutate()}
                className="shrink-0 rounded-xl p-2 text-[#6e6588] transition hover:bg-lavender-100 hover:text-violet-700"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <Link to="/login" className="btn-primary shrink-0 whitespace-nowrap py-2">
              <Github className="h-4 w-4" />
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-16 border-t border-violet-200/60 bg-white/50">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#6e6588] sm:px-6">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-violet-500" />
          <span>
            <strong className="font-semibold text-lavender-900">CampusDeploy AI</strong> — Free student hosting powered by RAG &amp; pgvector.
          </span>
        </div>
        <div className="flex items-center gap-4">
          <Link to="/showcase" className="hover:text-violet-700">Showcase</Link>
          <Link to="/login" className="hover:text-violet-700">Sign in</Link>
          <span className="rounded-full bg-lavender-100 px-2.5 py-0.5 font-mono text-[11px] text-violet-700">
            $0 Free Tier
          </span>
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  const { data: user, isLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: authApi.me,
    retry: false
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-[#6e6588]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600" />
        <span>Loading CampusDeploy AI...</span>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <Routes>
          <Route path="/" element={<Navigate to={user ? "/dashboard" : "/showcase"} replace />} />
          <Route path="/login" element={<Login user={user} />} />
          <Route path="/showcase" element={<Showcase />} />
          <Route
            path="/dashboard"
            element={user ? <Dashboard user={user} /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/projects/:id"
            element={user ? <ProjectDetail /> : <Navigate to="/login" replace />}
          />
          <Route path="/:handle" element={<StudentProfile />} />
          <Route path="*" element={<Navigate to="/showcase" replace />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
