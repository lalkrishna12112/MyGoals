import { create } from "zustand";

export type SyncPhase = "idle" | "syncing" | "synced" | "offline" | "error";

export type SyncState = {
  phase: SyncPhase;
  pending: number;
  failed: number;
  conflicts: number;
  lastSyncedAt: string | null;
  message: string;
  setSyncState: (state: Partial<Omit<SyncState, "setSyncState">>) => void;
};

export const useSyncStore = create<SyncState>((set) => ({
  phase:
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "idle",
  pending: 0,
  failed: 0,
  conflicts: 0,
  lastSyncedAt: null,
  message: "",
  setSyncState: (state) => set(state),
}));
