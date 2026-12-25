import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock3, Wifi, WifiOff } from "lucide-react";
import { localDateKey } from "../../lib/local-date";
import { Screen } from "../../ui/Screen";
import { MissionCard, type MissionEdit } from "./MissionCard";
import { TaskComposer } from "./TaskComposer";
import {
  createDailyTask,
  loadDailyPlan,
  rescheduleDailyTask,
  saveDailyReflection,
  savePlannerProfile,
  setDailyTaskStatus,
  updateDailyTask,
} from "./repository";
import type { DailyMission, PlannerProfile } from "./types";
import type { TaskDraftInput } from "./validation";

type Snapshot = Awaited<ReturnType<typeof loadDailyPlan>>;

type Props = { userId: string };

function dateLabel(dateKey: string, timeZone: string) {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone,
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function PlannerSettings({
  profile,
  onSave,
}: {
  profile: PlannerProfile;
  onSave: (
    values: Omit<PlannerProfile, "userId" | "updatedAt">,
  ) => Promise<void>;
}) {
  const [workday, setWorkday] = useState(
    String(profile.availableMinutesWorkday),
  );
  const [weekend, setWeekend] = useState(
    String(profile.availableMinutesWeekend),
  );
  const [level, setLevel] = useState(String(profile.developmentLevel));
  const [timezone, setTimezone] = useState(profile.timezone);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setWorkday(String(profile.availableMinutesWorkday));
    setWeekend(String(profile.availableMinutesWeekend));
    setLevel(String(profile.developmentLevel));
    setTimezone(profile.timezone);
  }, [profile]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await onSave({
        availableMinutesWorkday: Number(workday),
        availableMinutesWeekend: Number(weekend),
        developmentLevel: Number(level) as PlannerProfile["developmentLevel"],
        timezone,
      });
      setMessage("Plan settings saved on this device.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save your settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="settings-panel">
      <summary>Plan settings</summary>
      <p className="supporting-copy">
        Set a time budget that feels realistic. Your level will not increase
        automatically.
      </p>
      <form onSubmit={(event) => void submit(event)}>
        <div className="form-row">
          <label>
            Weekday minutes
            <input
              type="number"
              min={10}
              max={240}
              step={5}
              value={workday}
              onChange={(event) => setWorkday(event.target.value)}
              required
            />
          </label>
          <label>
            Weekend minutes
            <input
              type="number"
              min={10}
              max={240}
              step={5}
              value={weekend}
              onChange={(event) => setWeekend(event.target.value)}
              required
            />
          </label>
        </div>
        <div className="form-row">
          <label>
            Current level
            <select
              value={level}
              onChange={(event) => setLevel(event.target.value)}
            >
              {[1, 2, 3, 4, 5].map((item) => (
                <option key={item} value={item}>
                  Level {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            Time zone
            <input
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              required
            />
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="success-message" role="status">
            {message}
          </p>
        )}
        <button className="secondary-button" disabled={saving}>
          {saving ? "Saving…" : "Save plan settings"}
        </button>
      </form>
    </details>
  );
}

export function Today({ userId }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  const [reflection, setReflection] = useState("");
  const [reflectionSaved, setReflectionSaved] = useState(false);

  const refresh = useCallback(
    async (background = false) => {
      if (background) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const next = await loadDailyPlan(userId);
        setSnapshot(next);
        setReflection(next.plan.reflection);
      } catch (reason) {
        setError(
          reason instanceof Error
            ? reason.message
            : "Your offline plan could not be opened.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);

  const missions = snapshot?.tasks ?? [];
  const eligibleMissions = useMemo(
    () => missions.filter((mission) => mission.status !== "skipped"),
    [missions],
  );
  const completedCount = eligibleMissions.filter(
    (mission) => mission.status === "completed",
  ).length;
  const completionPercent = eligibleMissions.length
    ? Math.round((completedCount / eligibleMissions.length) * 100)
    : 0;
  const today =
    snapshot?.plan.localDate ??
    localDateKey(
      new Date(),
      snapshot?.profile.timezone ??
        (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    );

  async function runTaskAction(taskId: string, action: () => Promise<void>) {
    setBusyTaskId(taskId);
    setActionError("");
    try {
      await action();
      await refresh(true);
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : "Could not update this mission.",
      );
    } finally {
      setBusyTaskId(null);
    }
  }

  async function addTask(draft: TaskDraftInput) {
    await createDailyTask(userId, draft);
    await refresh(true);
  }

  async function saveReflection() {
    if (!snapshot) return;
    setActionError("");
    try {
      await saveDailyReflection(userId, snapshot.plan.localDate, reflection);
      setReflectionSaved(true);
      await refresh(true);
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : "Could not save your reflection.",
      );
    }
  }

  async function saveProfile(
    values: Omit<PlannerProfile, "userId" | "updatedAt">,
  ) {
    await savePlannerProfile(userId, {
      ...values,
      timezone: values.timezone.trim(),
    });
    // Existing plans remain stable; the new schedule applies to plans created from now on.
    await refresh(true);
  }

  if (loading)
    return (
      <Screen title="Today">
        <div className="loading-panel" role="status">
          Loading your saved plan…
        </div>
      </Screen>
    );
  if (error && !snapshot)
    return (
      <Screen title="Today">
        <div className="error-panel" role="alert">
          <p>{error}</p>
          <button className="secondary-button" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      </Screen>
    );
  if (!snapshot)
    return (
      <Screen title="Today">
        <p className="error" role="alert">
          Your plan is unavailable.
        </p>
      </Screen>
    );

  return (
    <Screen title="Today">
      <section className="today-intro">
        <p className="today-date">
          {dateLabel(snapshot.plan.localDate, snapshot.plan.timezone)}
        </p>
        <p className="today-lede">
          A steady day is built one practical step at a time.
        </p>
        <div
          className={`connection-status ${isOnline ? "is-online" : "is-offline"}`}
          role="status"
        >
          {isOnline ? (
            <Wifi size={16} aria-hidden />
          ) : (
            <WifiOff size={16} aria-hidden />
          )}
          <span>{isOnline ? "Online" : "Offline"} · saved on this device</span>
        </div>
      </section>

      {Object.values(snapshot.recentActivity.missedByPillar).some(
        (count) => (count ?? 0) > 0,
      ) && (
        <p className="recovery-note" role="status">
          Welcome back. Missed missions are information, not a setback—choose
          one manageable step for today.
        </p>
      )}

      <section
        className="daily-progress panel"
        aria-label="Today's mission progress"
      >
        <div className="progress-copy">
          <div>
            <span className="eyebrow">TODAY'S PLAN</span>
            <strong>
              {completedCount} of {eligibleMissions.length} complete
            </strong>
          </div>
          <span className="progress-percent">{completionPercent}%</span>
        </div>
        <progress
          value={completionPercent}
          max={100}
          aria-label={`${completionPercent}% of eligible missions complete`}
        />
        <div className="plan-meta">
          <span>
            <Clock3 size={15} aria-hidden />
            {missions.reduce(
              (total, mission) =>
                total +
                (mission.status === "skipped" ? 0 : mission.estimatedMinutes),
              0,
            )}{" "}
            min planned
          </span>
          <span>
            {snapshot.pendingCount} change
            {snapshot.pendingCount === 1 ? "" : "s"} waiting for cloud sync
          </span>
        </div>
      </section>

      <div className="missions-heading">
        <div>
          <span className="eyebrow">YOUR NEXT STEPS</span>
          <h2>Missions</h2>
        </div>
        <button
          className="quiet-button"
          onClick={() => void refresh(true)}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      {missions.length === 0 ? (
        <div className="empty-panel">
          <h3>No missions yet</h3>
          <p>Add a small action that supports one of your priorities.</p>
        </div>
      ) : (
        <div className="mission-list">
          {missions.map((mission: DailyMission) => (
            <MissionCard
              key={mission.id}
              mission={mission}
              saving={busyTaskId === mission.id}
              onComplete={() =>
                void runTaskAction(mission.id, () =>
                  setDailyTaskStatus(userId, mission.id, "completed"),
                )
              }
              onSkip={() =>
                void runTaskAction(mission.id, () =>
                  setDailyTaskStatus(userId, mission.id, "skipped"),
                )
              }
              onRestore={() =>
                void runTaskAction(mission.id, () =>
                  setDailyTaskStatus(userId, mission.id, "pending"),
                )
              }
              onEdit={(edit: MissionEdit) =>
                runTaskAction(mission.id, () =>
                  updateDailyTask(userId, mission.id, edit),
                )
              }
              onReschedule={(date) =>
                runTaskAction(mission.id, () =>
                  rescheduleDailyTask(userId, mission.id, date),
                )
              }
            />
          ))}
        </div>
      )}

      <TaskComposer today={today} onCreate={addTask} />

      <section className="reflection-panel panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CLOSE THE DAY</span>
            <h2>Reflection</h2>
          </div>
        </div>
        <label htmlFor="daily-reflection">
          What helped today feel manageable?
        </label>
        <textarea
          id="daily-reflection"
          value={reflection}
          maxLength={1000}
          rows={3}
          onChange={(event) => {
            setReflection(event.target.value);
            setReflectionSaved(false);
          }}
          placeholder="A few words are enough. This stays on this device for now."
        />
        <div className="reflection-footer">
          <span>{reflection.length}/1000</span>
          <button
            className="secondary-button"
            onClick={() => void saveReflection()}
            disabled={reflectionSaved}
          >
            {reflectionSaved ? (
              <>
                <Check size={17} />
                Saved
              </>
            ) : (
              "Save reflection"
            )}
          </button>
        </div>
      </section>

      <PlannerSettings profile={snapshot.profile} onSave={saveProfile} />
      <p className="sync-note">
        Your plan is stored locally. Cloud synchronization will be enabled in
        the sync phase; this screen does not report local changes as uploaded.
      </p>
    </Screen>
  );
}
