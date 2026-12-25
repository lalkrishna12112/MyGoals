import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { clearLocalPlannerData } from "../daily-planner/repository";
import { localDb } from "../daily-planner/database";
import { Screen } from "../../ui/Screen";
import { PasswordReset } from "../auth/PasswordReset";

export function ProfilePage({
  userId,
  email,
}: {
  userId: string;
  email: string;
}) {
  const [resetOpen, setResetOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function exportData() {
    setError("");
    setMessage("");
    try {
      const data = {
        exportedAt: new Date().toISOString(),
        plans: await localDb.dailyPlans
          .where("userId")
          .equals(userId)
          .toArray(),
        tasks: await localDb.tasks.where("userId").equals(userId).toArray(),
        goals: await localDb.goals.where("userId").equals(userId).toArray(),
        milestones: await localDb.milestones
          .where("userId")
          .equals(userId)
          .toArray(),
        habits: await localDb.habits.where("userId").equals(userId).toArray(),
        habitLogs: await localDb.habitLogs
          .where("userId")
          .equals(userId)
          .toArray(),
        weeklyReviews: await localDb.weeklyReviews
          .where("userId")
          .equals(userId)
          .toArray(),
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `my-life-os-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage("A local data export was downloaded.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not export your data.",
      );
    }
  }

  async function requestDeletion() {
    if (
      !window.confirm(
        "This cannot be undone. Request deletion and erase saved data on this device?",
      )
    )
      return;
    setDeleting(true);
    setError("");
    setMessage("");
    try {
      await clearLocalPlannerData(userId);
      if (supabase) {
        const session = await supabase.auth.getSession();
        const token = session.data.session?.access_token;
        if (token) {
          const { error: deleteError } = await supabase.functions.invoke(
            "delete-account",
            {
              headers: { Authorization: `Bearer ${token}` },
            },
          );
          if (deleteError)
            throw new Error(
              deleteError.message || "Cloud account deletion failed.",
            );
        }
      }
      setMessage(
        "Local data and the cloud account deletion request completed. You will be signed out.",
      );
      await supabase?.auth.signOut();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not erase local data.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen title="Profile">
      <p className="page-lede">
        Signed in as <strong>{email}</strong>
      </p>
      <section className="settings-panel">
        <h2>Personal modules</h2>
        <div className="mission-actions">
          <Link className="button-link" to="/life-pillars">
            Career and life modules
          </Link>
          <Link className="button-link" to="/settings/notifications">
            Notification settings
          </Link>
        </div>
      </section>
      <section className="settings-panel">
        <h2>Account</h2>
        <div className="mission-actions">
          <button onClick={() => setResetOpen((open) => !open)}>
            Reset password
          </button>
          <button onClick={() => void supabase?.auth.signOut()}>
            Sign out
          </button>
        </div>
        {resetOpen && <PasswordReset onCancel={() => setResetOpen(false)} />}
      </section>
      <section className="settings-panel">
        <h2>Data</h2>
        <p>Export a readable copy of your local life-plan data.</p>
        <button className="secondary-button" onClick={() => void exportData()}>
          <Download size={17} />
          Export local data
        </button>
      </section>
      <section className="settings-panel danger-panel">
        <h2>Delete local data</h2>
        <p>
          Cloud deletion should only be completed through a privileged
          authenticated server workflow.
        </p>
        <button
          className="danger-button"
          disabled={deleting}
          onClick={() => void requestDeletion()}
        >
          <Trash2 size={17} />
          {deleting ? "Erasing…" : "Erase local data"}
        </button>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="success-message" role="status">
        {message}
      </p>
    </Screen>
  );
}
