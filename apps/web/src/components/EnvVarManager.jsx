import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { projectApi } from "../api/client.js";

export default function EnvVarManager({ projectId }) {
  const qc = useQueryClient();
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");

  const { data: vars = [] } = useQuery({
    queryKey: ["projects", projectId, "env"],
    queryFn: () => projectApi.listEnv(projectId)
  });

  const saveMutation = useMutation({
    mutationFn: () => projectApi.saveEnv(projectId, [{ key: key.trim(), value }]),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects", projectId, "env"] });
      setKey("");
      setValue("");
      toast.success("Encrypted environment variable saved");
    },
    onError: (err) => toast.error(err.response?.data?.error || "Failed to save env var")
  });

  const deleteMutation = useMutation({
    mutationFn: (k) => projectApi.deleteEnv(projectId, k),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects", projectId, "env"] });
      toast.success("Environment variable removed");
    }
  });

  const handleAdd = (e) => {
    e.preventDefault();
    if (!key.trim() || !value) return;
    saveMutation.mutate();
  };

  return (
    <div className="surface-card space-y-4 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-lavender-950">
          <ShieldCheck className="h-4 w-4 text-violet-600" />
          Environment Variables
        </div>
        <span className="rounded-full bg-lavender-100 px-2.5 py-0.5 text-[11px] font-medium text-violet-700">
          AES-256-GCM
        </span>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <input
          value={key}
          onChange={(e) => setKey(e.target.value.toUpperCase())}
          placeholder="VITE_API_URL"
          className="input-soft py-2 font-mono text-xs sm:col-span-4"
        />
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Secret value (hidden after save)"
          className="input-soft py-2 font-mono text-xs sm:col-span-6"
        />
        <button
          type="submit"
          disabled={saveMutation.isPending}
          className="btn-primary py-2 text-xs sm:col-span-2"
        >
          <Plus className="h-3.5 w-3.5" />
          Save
        </button>
      </form>

      <div className="divide-y divide-violet-100 rounded-xl border border-violet-200/75 bg-lavender-50/50">
        {vars.length === 0 ? (
          <p className="p-3.5 text-xs text-[#6e6588]">No environment variables configured yet.</p>
        ) : (
          vars.map((v) => (
            <div key={v.id} className="flex items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold text-violet-700">{v.key}</span>
                <span className="font-mono text-xs text-[#948bac]">••••••••••••</span>
              </div>
              <button
                onClick={() => deleteMutation.mutate(v.key)}
                className="rounded-lg p-1.5 text-[#857c9e] transition hover:bg-rose-50 hover:text-rose-600"
                title="Delete variable"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
