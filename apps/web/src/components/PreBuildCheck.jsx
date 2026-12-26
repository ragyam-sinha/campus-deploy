import React from "react";
import { AlertTriangle, CheckCircle2, Sparkles, KeyRound } from "lucide-react";

export default function PreBuildCheck({ validation, loading }) {
  if (loading) {
    return (
      <div className="rounded-xl border border-violet-200 bg-lavender-50 p-4 text-sm text-[#5c5476]">
        Running RAG pre-build validator on repository configs...
      </div>
    );
  }

  if (!validation) return null;

  const warnings = validation.warnings || [];
  const missingEnv = validation.missing_env_keys || [];
  const detected = validation.detected || {};

  return (
    <div className="space-y-3 rounded-2xl border border-violet-200 bg-lavender-50/80 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-lavender-950">
          <Sparkles className="h-4 w-4 text-violet-600" />
          RAG Pre-Build Validation
        </div>
        {detected.framework && (
          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-violet-700 ring-1 ring-violet-200">
            Detected: {detected.framework}
          </span>
        )}
      </div>

      {warnings.length === 0 && missingEnv.length === 0 ? (
        <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {validation.message || "No common deployment pitfalls detected."}
        </div>
      ) : (
        <div className="space-y-2">
          {warnings.map((w, i) => (
            <div
              key={i}
              className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">{w.title || w.code}</p>
                <p className="mt-0.5 text-amber-700">{w.message}</p>
                {w.fix && (
                  <code className="mt-1.5 block rounded-lg bg-[#1b1433] px-2.5 py-1.5 font-mono text-[11px] text-violet-200">
                    {w.fix}
                  </code>
                )}
              </div>
            </div>
          ))}

          {missingEnv.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800">
              <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold">Potential Environment Variables Found</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {missingEnv.map((k) => (
                    <span
                      key={k}
                      className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200"
                    >
                      {k}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
