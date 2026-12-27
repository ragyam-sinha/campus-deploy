import React, { useEffect, useRef } from "react";
import { Terminal, Copy } from "lucide-react";
import { toast } from "sonner";
import { deployApi } from "../api/client.js";
import { useAppStore } from "../store/useAppStore.js";

const statusBadge = {
  queued: "bg-violet-500/25 text-violet-200 ring-1 ring-violet-400/30",
  building: "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/30",
  ready: "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30",
  failed: "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/30",
  sleeping: "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30"
};

export default function LiveLogViewer({ deploymentId, onStatusChange }) {
  const scrollRef = useRef(null);
  const onStatusChangeRef = useRef(onStatusChange);
  const { liveLogs, liveStatus, setLogSnapshot, appendLogChunk } = useAppStore();

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    if (!deploymentId) return;

    let cancelled = false;
    const syncFromDb = async () => {
      try {
        const dep = await deployApi.get(deploymentId);
        if (cancelled || !dep) return;
        setLogSnapshot({
          chunk: dep.raw_logs || "",
          status: dep.status,
          ragDiagnosis: dep.rag_diagnosis_json
        });
        if (onStatusChangeRef.current) {
          onStatusChangeRef.current(dep);
        }
        return dep.status;
      } catch {
        return null;
      }
    };

    const es = new EventSource(deployApi.streamUrl(deploymentId), {
      withCredentials: true
    });

    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.type === "snapshot") {
          setLogSnapshot({
            chunk: data.chunk,
            status: data.status,
            ragDiagnosis: data.rag_diagnosis_json
          });
        } else {
          appendLogChunk(data.chunk, data.status, data.rag_diagnosis_json);
        }
        if (data.status && onStatusChangeRef.current) {
          onStatusChangeRef.current(data);
        }
      } catch {
        // ignore heartbeat/malformed line
      }
    };

    es.onerror = () => {
      // Browser auto-reconnects SSE; DB polling below keeps UI fresh
    };

    // Fallback DB poll every 3s so status & logs always update even when
    // GitHub Actions callbacks land on another API instance (e.g. Render vs local)
    const poll = setInterval(async () => {
      const currentStatus = useAppStore.getState().liveStatus;
      if (currentStatus === "ready" || currentStatus === "failed") return;
      await syncFromDb();
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      es.close();
    };
  }, [deploymentId, setLogSnapshot, appendLogChunk]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [liveLogs]);

  const copyLogs = () => {
    navigator.clipboard.writeText(liveLogs || "");
    toast.success("Logs copied");
  };

  if (!deploymentId) {
    return (
      <div className="surface-card border-dashed p-10 text-center text-sm text-[#6e6588]">
        Select a deployment or trigger a new build to view live SSE logs.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-violet-300/60 bg-[#1b1433] shadow-card">
      <div className="flex items-center justify-between border-b border-violet-300/15 bg-[#231b40] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
          </div>
          <div className="flex items-center gap-2 border-l border-violet-300/15 pl-3">
            <Terminal className="h-3.5 w-3.5 text-violet-300" />
            <span className="text-xs font-semibold text-violet-100">Live Build Terminal</span>
            {liveStatus && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  statusBadge[liveStatus] || statusBadge.queued
                }`}
              >
                {liveStatus}
              </span>
            )}
          </div>
        </div>
        <button
          onClick={copyLogs}
          className="inline-flex items-center gap-1 rounded-lg border border-violet-300/20 bg-white/5 px-2.5 py-1 text-xs text-violet-200 transition hover:bg-white/10"
        >
          <Copy className="h-3 w-3" />
          Copy
        </button>
      </div>
      <pre
        ref={scrollRef}
        className="terminal-scroll max-h-96 min-h-48 overflow-auto whitespace-pre-wrap p-5 font-mono text-xs leading-relaxed text-[#ece7ff]"
      >
        {liveLogs || "Waiting for build logs..."}
      </pre>
    </div>
  );
}
