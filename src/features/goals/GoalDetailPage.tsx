import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Screen } from "../../ui/Screen";
import { localDb } from "../daily-planner/database";
import { localDateKey } from "../../lib/local-date";
import { GoalForm } from "./GoalForm";
import { MilestoneInputSchema } from "./validation";
import {
  createMilestone,
  getGoal,
  goalProgress,
  isMilestoneOverdue,
  listMilestones,
  listPillars,
  setGoalStatus,
  setMilestoneStatus,
  updateGoal,
  updateMilestone,
} from "./repository";
import type { DailyMission } from "../daily-planner/types";
import type { Goal, GoalInput, Milestone, PillarRecord } from "./model";

type Props = { userId: string };

export function GoalDetailPage({ userId }: Props) {
  const { goalId = "" } = useParams();
  const navigate = useNavigate();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [pillars, setPillars] = useState<PillarRecord[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [linkedTasks, setLinkedTasks] = useState<DailyMission[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingGoal, setEditingGoal] = useState(false);
  const [addingMilestone, setAddingMilestone] = useState(false);
  const [editMilestoneId, setEditMilestoneId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDescription, setMilestoneDescription] = useState("");
  const [milestoneDate, setMilestoneDate] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDate, setEditDate] = useState("");
  const [today, setToday] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [nextGoal, nextPillars, nextMilestones, nextTasks] =
        await Promise.all([
          getGoal(userId, goalId),
          listPillars(userId),
          listMilestones(userId, goalId),
          localDb.tasks.where("goalId").equals(goalId).toArray(),
        ]);
      if (!nextGoal) {
        setGoal(null);
        setLoading(false);
        return;
      }
      setGoal(nextGoal);
      setPillars(nextPillars);
      setMilestones(nextMilestones);
      setLinkedTasks(
        nextTasks
          .filter((task) => task.userId === userId)
          .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate)),
      );
      const profile = await localDb.plannerProfiles.get(userId);
      setToday(localDateKey(new Date(), profile?.timezone ?? "UTC"));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not open this goal.",
      );
    } finally {
      setLoading(false);
    }
  }, [goalId, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveGoal(input: GoalInput) {
    await updateGoal(userId, goalId, input);
    setEditingGoal(false);
    await refresh();
  }

  async function submitMilestone(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = MilestoneInputSchema.safeParse({
      title: milestoneTitle,
      description: milestoneDescription,
      targetDate: milestoneDate || null,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check the milestone details.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await createMilestone(userId, goalId, parsed.data);
      setMilestoneTitle("");
      setMilestoneDescription("");
      setMilestoneDate("");
      setAddingMilestone(false);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not add this milestone.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveMilestone(milestone: Milestone) {
    const parsed = MilestoneInputSchema.safeParse({
      title: editTitle,
      description: editDescription,
      targetDate: editDate || null,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check the milestone details.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await updateMilestone(userId, milestone.id, parsed.data);
      setEditMilestoneId(null);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not update this milestone.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not update this goal.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <Screen title="Goal">
        <div className="loading-panel" role="status">
          Loading goal…
        </div>
      </Screen>
    );
  if (!goal)
    return (
      <Screen title="Goal">
        <div className="empty-panel">
          <h2>Goal not found</h2>
          <p>It may have been removed from this device.</p>
          <button
            className="secondary-button"
            onClick={() => navigate("/goals")}
          >
            Back to goals
          </button>
        </div>
      </Screen>
    );

  const pillar = pillars.find((item) => item.id === goal.pillarId);
  const progress = goalProgress(goal, milestones);

  return (
    <Screen title={goal.title}>
      <Link className="back-link" to="/goals">
        ← All goals
      </Link>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="goal-detail-summary panel">
        <div className="goal-card__top">
          <span className="pillar-tag">{pillar?.name ?? "Life pillar"}</span>
          <span className={`goal-status goal-status--${goal.status}`}>
            {goal.status}
          </span>
        </div>
        {goal.description && <p>{goal.description}</p>}
        <p>
          Priority {goal.priority}/5
          {goal.targetDate ? ` · Target ${goal.targetDate}` : ""}
        </p>
        {progress !== null && (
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
        )}
        <div className="mission-actions">
          <button onClick={() => setEditingGoal((value) => !value)}>
            {editingGoal ? "Close edit" : "Edit goal"}
          </button>
          {goal.status === "active" ? (
            <button
              disabled={busy}
              onClick={() =>
                void changeStatus(() =>
                  setGoalStatus(userId, goal.id, "paused"),
                )
              }
            >
              Pause
            </button>
          ) : (
            goal.status === "paused" && (
              <button
                disabled={busy}
                onClick={() =>
                  void changeStatus(() =>
                    setGoalStatus(userId, goal.id, "active"),
                  )
                }
              >
                Resume
              </button>
            )
          )}
          {goal.status !== "completed" && (
            <button
              disabled={busy}
              onClick={() =>
                void changeStatus(() =>
                  setGoalStatus(userId, goal.id, "completed"),
                )
              }
            >
              Mark complete
            </button>
          )}
          {goal.status !== "archived" && (
            <button
              disabled={busy}
              onClick={() =>
                void changeStatus(() =>
                  setGoalStatus(userId, goal.id, "archived"),
                )
              }
            >
              Archive
            </button>
          )}
        </div>
      </section>
      {editingGoal && (
        <GoalForm
          pillars={pillars}
          initial={goal}
          onSave={saveGoal}
          onCancel={() => setEditingGoal(false)}
        />
      )}

      <section className="milestones-section">
        <div className="goals-heading">
          <div>
            <span className="eyebrow">SMALLER CHECKPOINTS</span>
            <h2>Milestones</h2>
          </div>
          <button
            className="secondary-button"
            onClick={() => setAddingMilestone((value) => !value)}
          >
            {addingMilestone ? "Close" : "Add milestone"}
          </button>
        </div>
        {addingMilestone && (
          <form
            className="milestone-form panel"
            onSubmit={(event) => void submitMilestone(event)}
          >
            <label>
              Milestone title
              <input
                value={milestoneTitle}
                onChange={(event) => setMilestoneTitle(event.target.value)}
                maxLength={100}
                required
              />
            </label>
            <label>
              Details <span className="optional">(optional)</span>
              <textarea
                value={milestoneDescription}
                onChange={(event) =>
                  setMilestoneDescription(event.target.value)
                }
                maxLength={500}
                rows={2}
              />
            </label>
            <label>
              Target date <span className="optional">(optional)</span>
              <input
                type="date"
                value={milestoneDate}
                onChange={(event) => setMilestoneDate(event.target.value)}
              />
            </label>
            <div className="mission-actions">
              <button className="primary" disabled={busy}>
                Add milestone
              </button>
              <button type="button" onClick={() => setAddingMilestone(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {milestones.length === 0 ? (
          <div className="empty-panel">
            <h3>No milestones yet</h3>
            <p>
              Break the goal into a few dated checkpoints when that would help.
            </p>
          </div>
        ) : (
          <div className="milestone-list">
            {milestones.map((milestone) => (
              <article className="milestone-card panel" key={milestone.id}>
                {editMilestoneId === milestone.id ? (
                  <div className="milestone-edit">
                    <label>
                      Title
                      <input
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        maxLength={100}
                      />
                    </label>
                    <label>
                      Details
                      <textarea
                        value={editDescription}
                        onChange={(event) =>
                          setEditDescription(event.target.value)
                        }
                        maxLength={500}
                        rows={2}
                      />
                    </label>
                    <label>
                      Target date
                      <input
                        type="date"
                        value={editDate}
                        onChange={(event) => setEditDate(event.target.value)}
                      />
                    </label>
                    <div className="mission-actions">
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => void saveMilestone(milestone)}
                      >
                        Save
                      </button>
                      <button onClick={() => setEditMilestoneId(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="milestone-card__top">
                      <h3>{milestone.title}</h3>
                      <span
                        className={`goal-status goal-status--${milestone.status}`}
                      >
                        {milestone.status}
                      </span>
                    </div>
                    {milestone.description && <p>{milestone.description}</p>}
                    <p
                      className={
                        isMilestoneOverdue(milestone, today)
                          ? "overdue-note"
                          : "supporting-copy"
                      }
                    >
                      {milestone.targetDate
                        ? isMilestoneOverdue(milestone, today)
                          ? `Needs a new date · ${milestone.targetDate}`
                          : `Target · ${milestone.targetDate}`
                        : "No target date"}
                    </p>
                    <div className="mission-actions">
                      {milestone.status !== "completed" && (
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            void changeStatus(() =>
                              setMilestoneStatus(
                                userId,
                                milestone.id,
                                "completed",
                              ),
                            )
                          }
                        >
                          Complete
                        </button>
                      )}
                      {milestone.status === "completed" && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void changeStatus(() =>
                              setMilestoneStatus(
                                userId,
                                milestone.id,
                                "pending",
                              ),
                            )
                          }
                        >
                          Reopen
                        </button>
                      )}
                      {milestone.status !== "cancelled" && (
                        <button
                          onClick={() => {
                            setEditMilestoneId(milestone.id);
                            setEditTitle(milestone.title);
                            setEditDescription(milestone.description);
                            setEditDate(milestone.targetDate ?? "");
                          }}
                        >
                          Edit / replan
                        </button>
                      )}
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="linked-tasks-section">
        <div className="goals-heading">
          <div>
            <span className="eyebrow">DAILY EXECUTION</span>
            <h2>Linked missions</h2>
          </div>
        </div>
        {linkedTasks.length === 0 ? (
          <p className="supporting-copy">
            Goal actions will appear here as missions are scheduled.
          </p>
        ) : (
          <ul className="linked-task-list">
            {linkedTasks.map((task) => (
              <li key={task.id}>
                <span>
                  {task.title}
                  <small>
                    {task.scheduledDate}
                    {task.milestoneId ? ` · milestone` : ""}
                  </small>
                </span>
                <span className={`goal-status goal-status--${task.status}`}>
                  {task.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {goal.notes && (
        <details className="settings-panel">
          <summary>Private notes</summary>
          <p>{goal.notes}</p>
        </details>
      )}
    </Screen>
  );
}
