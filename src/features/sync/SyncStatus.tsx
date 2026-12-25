import { useEffect, useState } from "react";
import { Cloud, CloudOff, LoaderCircle, TriangleAlert } from "lucide-react";
import { getSyncSummary, resolveSyncConflict, syncOutbox } from "./engine";
import { useSyncStore } from "./store";
import { pullCloudData } from "./cloudPull";

export function SyncStatus({ userId }: { userId: string }) {
  const state = useSyncStore();
  const [conflicts, setConflicts] = useState<
    Array<{ idempotencyKey: string; lastError?: string }>
  >([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    const summary = await getSyncSummary(userId);
    setConflicts(
      summary.conflictItems.map((item) => ({
        idempotencyKey: item.idempotencyKey,
        lastError: item.lastError,
      })),
    );
  }

  useEffect(() => {
    void refresh();
    if (!navigator.onLine) {
      useSyncStore
        .getState()
        .setSyncState({
          phase: "offline",
          message: "Offline changes are saved on this device.",
        });
      return;
    }
    void syncOutbox(userId)
      .then(async () => {
        await pullCloudData(userId);
        await refresh();
      })
      .catch((reason) => {
        setError(
          reason instanceof Error ? reason.message : "Could not synchronize.",
        );
      });
  }, [userId]);

  useEffect(() => {
    const online = () => {
      void syncOutbox(userId)
        .then(async () => {
          await pullCloudData(userId);
          await refresh();
        })
        .catch((reason) =>
          setError(
            reason instanceof Error ? reason.message : "Could not synchronize.",
          ),
        );
    };
    const offline = () =>
      useSyncStore
        .getState()
        .setSyncState({
          phase: "offline",
          pending: state.pending,
          message: "Offline changes are saved on this device.",
        });
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [state.pending, userId]);

  async function resolve(
    idempotencyKey: string,
    choice: "keep_local" | "keep_cloud",
  ) {
    setBusyKey(idempotencyKey);
    setError("");
    try {
      await resolveSyncConflict(userId, idempotencyKey, choice);
      await syncOutbox(userId);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not resolve the conflict.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  const Icon =
    state.phase === "offline"
      ? CloudOff
      : state.phase === "syncing"
        ? LoaderCircle
        : state.phase === "error"
          ? TriangleAlert
          : Cloud;

  return (
    <section className="sync-status" aria-label="Cloud synchronization status">
      <div className="sync-status__line">
        <Icon size={16} aria-hidden />
        <span>{state.message || "Cloud sync status unavailable"}</span>
        {state.pending > 0 && <small>{state.pending} pending</small>}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {conflicts.length > 0 && (
        <div className="conflict-list">
          {conflicts.map((conflict) => (
            <article key={conflict.idempotencyKey}>
              <strong>Cloud change conflicts with a saved local change</strong>
              {conflict.lastError && <p>{conflict.lastError}</p>}
              <div className="mission-actions">
                <button
                  disabled={busyKey === conflict.idempotencyKey}
                  onClick={() =>
                    void resolve(conflict.idempotencyKey, "keep_cloud")
                  }
                >
                  Keep cloud
                </button>
                <button
                  className="primary"
                  disabled={busyKey === conflict.idempotencyKey}
                  onClick={() =>
                    void resolve(conflict.idempotencyKey, "keep_local")
                  }
                >
                  Keep local and retry
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
