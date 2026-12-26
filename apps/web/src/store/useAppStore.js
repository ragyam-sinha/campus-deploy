import { create } from "zustand";

export const useAppStore = create((set) => ({
  user: null,
  activeProjectId: null,
  activeDeploymentId: null,
  liveLogs: "",
  liveStatus: null,
  ragDiagnosis: null,

  setUser: (user) => set({ user }),
  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
  setActiveDeployment: (activeDeploymentId) =>
    set({ activeDeploymentId, liveLogs: "", liveStatus: "queued", ragDiagnosis: null }),
  setLogSnapshot: ({ chunk, status, ragDiagnosis }) =>
    set({
      liveLogs: chunk || "",
      liveStatus: status || null,
      ragDiagnosis: ragDiagnosis || null
    }),
  appendLogChunk: (chunk, status, ragDiagnosis) =>
    set((state) => ({
      liveLogs: state.liveLogs + (chunk || ""),
      liveStatus: status || state.liveStatus,
      ragDiagnosis: ragDiagnosis || state.ragDiagnosis
    })),
  clearLogs: () => set({ liveLogs: "", liveStatus: null, ragDiagnosis: null })
}));
