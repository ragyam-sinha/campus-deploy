import React, { useState } from "react";
import { Sparkles, Copy, ThumbsUp, ThumbsDown, BookOpen, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { deployApi } from "../api/client.js";

export default function FixMyBuildCard({ deploymentId, framework, diagnosis, onRegenerate }) {
  const [voted, setVoted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleRunDiagnosis = async () => {
    setLoading(true);
    try {
      const res = await deployApi.diagnose(deploymentId);
      if (res.diagnosis && onRegenerate) onRegenerate(res.diagnosis);
      toast.success("RAG diagnosis updated");
    } catch (err) {
      toast.error(err.response?.data?.error || "RAG debugger unavailable");
    } finally {
      setLoading(false);
    }
  };

  const handleVote = async (helpful) => {
    try {
      await deployApi.feedback(deploymentId, {
        helpful,
        error_signature: diagnosis?.error_signature || diagnosis?.root_cause?.slice(0, 80),
        fix_json: diagnosis,
        framework
      });
      setVoted(true);
      toast.success(helpful ? "Saved to campus fix knowledge base!" : "Thanks for the feedback");
    } catch {
      toast.error("Could not send feedback");
    }
  };

  if (!diagnosis) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 to-white p-5 shadow-card">
        <div>
          <p className="text-sm font-semibold text-rose-800">Build Failed — Need Help Debugging?</p>
          <p className="mt-0.5 text-xs text-rose-600">
            Run the RAG Fix My Build analyzer to prune logs and retrieve matching framework fixes.
          </p>
        </div>
        <button
          onClick={handleRunDiagnosis}
          disabled={loading}
          className="btn-primary py-2 text-xs"
        >
          {loading ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          Fix My Build
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-violet-300/80 bg-gradient-to-br from-lavender-50 via-white to-fuchsia-50/40 p-6 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-soft">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-lavender-950">Fix My Build — RAG Diagnosis</h3>
            <p className="text-[11px] font-medium text-violet-600">
              Grounded in framework docs &amp; historical campus fixes
            </p>
          </div>
        </div>
        <button
          onClick={handleRunDiagnosis}
          disabled={loading}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          Re-analyze
        </button>
      </div>

      <div className="space-y-3 text-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-violet-600">
            Root Cause
          </span>
          <p className="mt-1 font-medium text-lavender-950">{diagnosis.root_cause}</p>
        </div>

        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6e6588]">
            Explanation
          </span>
          <p className="mt-1 text-xs leading-relaxed text-[#5c5476]">{diagnosis.explanation}</p>
        </div>

        {diagnosis.suggested_fix && (
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                Suggested Fix
              </span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(diagnosis.suggested_fix);
                  toast.success("Fix copied");
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 hover:text-violet-800 hover:underline"
              >
                <Copy className="h-3 w-3" />
                Copy fix
              </button>
            </div>
            <pre className="mt-1.5 overflow-x-auto rounded-xl border border-violet-200 bg-[#1b1433] p-3.5 font-mono text-xs text-violet-100">
              {diagnosis.suggested_fix}
            </pre>
          </div>
        )}

        {diagnosis.docs_reference && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-violet-700">
            <BookOpen className="h-3.5 w-3.5 text-violet-500" />
            <span>Reference: {diagnosis.docs_reference}</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-violet-100 pt-3">
        <span className="text-xs text-[#6e6588]">
          {voted ? "Feedback recorded — thank you!" : "Did this fix your build?"}
        </span>
        {!voted && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => handleVote(true)}
              className="btn-secondary px-2.5 py-1 text-xs text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50"
            >
              <ThumbsUp className="h-3 w-3" />
              Yes
            </button>
            <button
              onClick={() => handleVote(false)}
              className="btn-secondary px-2.5 py-1 text-xs text-rose-600 hover:border-rose-300 hover:bg-rose-50"
            >
              <ThumbsDown className="h-3 w-3" />
              No
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
