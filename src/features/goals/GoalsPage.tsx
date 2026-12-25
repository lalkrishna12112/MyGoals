import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { GoalForm } from "./GoalForm";
import {
  goalProgress,
  listGoals,
  listMilestones,
  listPillars,
  setGoalStatus,
  setPillarEnabled,
  createGoal,
} from "./repository";
import { Screen } from "../../ui/Screen";
import type { Goal, GoalInput, Milestone, PillarRecord } from "./model";

type Props = { userId: string };
type GoalMap = Record<string, Milestone[]>;

export function GoalsPage({ userId }: Props) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [pillars, setPillars] = useState<PillarRecord[]>([]);
  const [milestones, setMilestones] = useState<GoalMap>({});
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [nextPillars, nextGoals] = await Promise.all([
        listPillars(userId),
        listGoals(userId),
      ]);
      const entries = await Promise.all(
        nextGoals.map(
          async (goal) =>
            [goal.id, await listMilestones(userId, goal.id)] as const,
        ),
      );
      setPillars(nextPillars);
      setGoals(nextGoals);
      setMilestones(Object.fromEntries(entries));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not open your goals.",
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveGoal(input: GoalInput) {
    await createGoal(userId, input);
    setShowForm(false);
    await refresh();
  }

  async function changeStatus(goalId: string, status: Goal["status"]) {
    setBusyId(goalId);
    setError("");
    try {
      await setGoalStatus(userId, goalId, status);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not update this goal.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function togglePillar(pillar: PillarRecord) {
    setBusyId(pillar.id);
    setError("");
    try {
      await setPillarEnabled(userId, pillar.id, !pillar.enabled);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not update this life pillar.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const pillarNames = new Map(
    pillars.map((pillar) => [pillar.id, pillar.name]),
  );

  if (loading)
    return (
      <Screen title="Goals">
        <div className="loading-panel" role="status">
          Loading your goals…
        </div>
      </Screen>
    );

  return (
    <Screen title="Goals">
      <p className="page-lede">
        Choose outcomes that matter. Daily activity is a step toward them—not
        proof that the outcome is complete.
      </p>
      {error && (
        <div className="error-panel" role="alert">
          <p>{error}</p>
          <button className="secondary-button" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      )}

      <section className="pillar-panel panel" aria-labelledby="pillar-title">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR LIFE AREAS</span>
            <h2 id="pillar-title">Pillars</h2>
          </div>
        </div>
        <p>
          Turn pillars off when you are not tracking that area. Existing goals
          remain saved.
        </p>
        <div className="pillar-list">
          {pillars.map((pillar) => (
            <button
              key={pillar.id}
              className={`pillar-toggle ${pillar.enabled ? "is-enabled" : ""}`}
              role="switch"
              aria-checked={pillar.enabled}
              disabled={busyId === pillar.id}
              onClick={() => void togglePillar(pillar)}
            >
              <span>{pillar.name}</span>
              <span>{pillar.enabled ? "On" : "Off"}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="goals-heading">
        <div>
          <span className="eyebrow">LONG-TERM OUTCOMES</span>
          <h2>Active goals</h2>
        </div>
        <button
          className="primary"
          onClick={() => setShowForm((open) => !open)}
        >
          {showForm ? "Close" : "Add goal"}
        </button>
      </div>
      {showForm && (
        <GoalForm
          pillars={pillars.filter((pillar) => pillar.enabled)}
          onSave={saveGoal}
          onCancel={() => setShowForm(false)}
        />
      )}

      {goals.length === 0 ? (
        <div className="empty-panel">
          <h3>No goals yet</h3>
          <p>
            Start with one outcome that feels important and achievable to work
            toward.
          </p>
          {!showForm && (
            <button
              className="secondary-button"
              onClick={() => setShowForm(true)}
            >
              Create your first goal
            </button>
          )}
        </div>
      ) : (
        <div className="goal-list">
          {goals
            .filter((goal) => goal.status !== "archived")
            .map((goal) => {
              const goalMilestones = milestones[goal.id] ?? [];
              const progress = goalProgress(goal, goalMilestones);
              return (
                <article className="goal-card panel" key={goal.id}>
                  <div className="goal-card__top">
                    <div>
                      <span className="pillar-tag">
                        {pillarNames.get(goal.pillarId) ?? "Life pillar"}
                      </span>
                      <span
                        className={`goal-status goal-status--${goal.status}`}
                      >
                        {goal.status}
                      </span>
                    </div>
                    <span className="goal-priority">
                      Priority {goal.priority}/5
                    </span>
                  </div>
                  <h3>{goal.title}</h3>
                  {goal.description && <p>{goal.description}</p>}
                  {goal.targetDate && (
                    <p className="goal-target">Target · {goal.targetDate}</p>
                  )}
                  {progress !== null ? (
                    <div className="goal-progress">
                      <div>
                        <span>Tracked progress</span>
                        <strong>{progress}%</strong>
                      </div>
                      <progress
                        value={progress}
                        max={100}
                        aria-label={`${progress}% goal progress`}
                      />
                    </div>
                  ) : (
                    <p className="supporting-copy">
                      Add milestones or a measurable target to track progress.
                    </p>
                  )}
                  <p className="milestone-count">
                    {
                      goalMilestones.filter(
                        (item) => item.status === "completed",
                      ).length
                    }{" "}
                    of{" "}
                    {
                      goalMilestones.filter(
                        (item) => item.status !== "cancelled",
                      ).length
                    }{" "}
                    milestones complete
                  </p>
                  <div className="mission-actions">
                    <Link
                      className="button-link primary"
                      to={`/goals/${goal.id}`}
                    >
                      Open goal
                    </Link>
                    {goal.status === "active" ? (
                      <button
                        disabled={busyId === goal.id}
                        onClick={() => void changeStatus(goal.id, "paused")}
                      >
                        Pause
                      </button>
                    ) : goal.status === "paused" ? (
                      <button
                        disabled={busyId === goal.id}
                        onClick={() => void changeStatus(goal.id, "active")}
                      >
                        Resume
                      </button>
                    ) : null}
                    {goal.status !== "completed" && (
                      <button
                        disabled={busyId === goal.id}
                        onClick={() => void changeStatus(goal.id, "completed")}
                      >
                        Mark complete
                      </button>
                    )}
                    {goal.status !== "archived" && (
                      <button
                        disabled={busyId === goal.id}
                        onClick={() => void changeStatus(goal.id, "archived")}
                      >
                        Archive
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
        </div>
      )}
      {goals.some((goal) => goal.status === "archived") && (
        <details className="settings-panel">
          <summary>Archived goals</summary>
          <ul className="archived-list">
            {goals
              .filter((goal) => goal.status === "archived")
              .map((goal) => (
                <li key={goal.id}>
                  <Link to={`/goals/${goal.id}`}>{goal.title}</Link> ·{" "}
                  {pillarNames.get(goal.pillarId) ?? "Pillar"}
                </li>
              ))}
          </ul>
        </details>
      )}
    </Screen>
  );
}
