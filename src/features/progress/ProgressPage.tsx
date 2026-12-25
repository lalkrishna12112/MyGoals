import { useCallback, useEffect, useState } from "react";
import { Screen } from "../../ui/Screen";
import { listPillars } from "../goals/repository";
import type { PillarRecord, WeeklyReview } from "../goals/model";
import {
  archiveHabit,
  checkInHabit,
  createHabit,
  createOrRefreshWeeklyReview,
  getProgressSnapshot,
  listWeeklyReviews,
  saveWeeklyReviewEdits,
  type ProgressSnapshot,
} from "./repository";
import { HabitInputSchema } from "./validation";
import { requestCoach } from "../ai/coach";

type Props = { userId: string };

export function ProgressPage({ userId }: Props) {
  const [snapshot, setSnapshot] = useState<ProgressSnapshot | null>(null);
  const [pillars, setPillars] = useState<PillarRecord[]>([]);
  const [reviews, setReviews] = useState<WeeklyReview[]>([]);
  const [review, setReview] = useState<WeeklyReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [habitFormOpen, setHabitFormOpen] = useState(false);
  const [habitTitle, setHabitTitle] = useState("");
  const [habitPillar, setHabitPillar] = useState("");
  const [habitTarget, setHabitTarget] = useState("3");
  const [obstacles, setObstacles] = useState("");
  const [nextFocus, setNextFocus] = useState("");
  const [editingReview, setEditingReview] = useState(false);
  const [coachMessage, setCoachMessage] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [nextSnapshot, nextPillars, nextReviews] = await Promise.all([
        getProgressSnapshot(userId),
        listPillars(userId),
        listWeeklyReviews(userId),
      ]);
      setSnapshot(nextSnapshot);
      setPillars(nextPillars);
      setReviews(nextReviews);
      const currentReview =
        nextReviews.find((item) => item.weekStart === nextSnapshot.weekStart) ??
        null;
      setReview(currentReview);
      if (currentReview) {
        setObstacles(currentReview.obstacles);
        setNextFocus(currentReview.nextWeekFocus);
      }
      if (!habitPillar && nextPillars.find((item) => item.enabled))
        setHabitPillar(nextPillars.find((item) => item.enabled)?.id ?? "");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not load your progress.",
      );
    } finally {
      setLoading(false);
    }
  }, [userId, habitPillar]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function addHabit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = HabitInputSchema.safeParse({
      pillarId: habitPillar,
      title: habitTitle,
      targetPerWeek: Number(habitTarget),
      scheduledDays: [],
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the habit details.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await createHabit(userId, parsed.data);
      setHabitTitle("");
      setHabitFormOpen(false);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not add this habit.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function mutate(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save your progress.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function requestAiCoach() {
    if (!snapshot) return;
    setBusy(true);
    setCoachMessage("");
    setError("");
    try {
      await requestCoach({
        reviewType: "weekly",
        completionRate: snapshot.completionRate,
        completedCount: snapshot.completedCount,
        eligibleCount: snapshot.eligibleCount,
        mostConsistentPillar: snapshot.mostConsistentPillar,
        leastActivePillar: snapshot.leastActivePillar,
        obstacle: obstacles,
      });
      setCoachMessage(
        "AI guidance was saved as pending. Review and approve it before it changes any task or goal.",
      );
    } catch (reason) {
      setCoachMessage(
        reason instanceof Error
          ? reason.message
          : "AI guidance is temporarily unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function generateReview() {
    setBusy(true);
    setError("");
    try {
      const updated = await createOrRefreshWeeklyReview(
        userId,
        obstacles,
        nextFocus,
      );
      setReview(updated);
      setObstacles(updated.obstacles);
      setNextFocus(updated.nextWeekFocus);
      setEditingReview(true);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not create the weekly review.",
      );
    } finally {
      setBusy(false);
    }
  }

  function editRecommendation(
    index: number,
    patch: Partial<WeeklyReview["recommendations"][number]>,
  ) {
    setReview((current) =>
      current
        ? {
            ...current,
            recommendations: current.recommendations.map((item, itemIndex) =>
              itemIndex === index ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
  }

  async function saveReview() {
    if (!review) return;
    await mutate(async () => {
      const updated = await saveWeeklyReviewEdits(userId, review.id, {
        obstacles,
        nextWeekFocus: nextFocus,
        recommendations: review.recommendations,
      });
      setReview(updated);
      setEditingReview(false);
    });
  }

  if (loading)
    return (
      <Screen title="Progress">
        <div className="loading-panel" role="status">
          Loading your progress…
        </div>
      </Screen>
    );

  return (
    <Screen title="Progress">
      <p className="page-lede">
        Activity shows what you practiced. It does not claim that a real-world
        outcome is complete.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!snapshot ? (
        <div className="error-panel">
          <button className="secondary-button" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <section className="metric-grid" aria-label="This week's activity">
            <article className="metric-card panel">
              <span>Eligible missions</span>
              <strong>{snapshot.eligibleCount}</strong>
              <small>scheduled this week so far</small>
            </article>
            <article className="metric-card panel">
              <span>Completed</span>
              <strong>{snapshot.completionRate}%</strong>
              <small>
                {snapshot.completedCount} of {snapshot.eligibleCount} eligible
              </small>
            </article>
            <article className="metric-card panel">
              <span>Missed before today</span>
              <strong>{snapshot.missedCount}</strong>
              <small>skipped tasks are not counted</small>
            </article>
            <article className="metric-card panel">
              <span>Habit check-ins</span>
              <strong>{snapshot.habitCheckins}</strong>
              <small>this week</small>
            </article>
          </section>

          <section className="pillar-activity-panel panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">A SIMPLE BREAKDOWN</span>
                <h2>Activity by pillar</h2>
              </div>
            </div>
            {snapshot.pillarActivity.length === 0 ? (
              <p className="supporting-copy">
                Pillar activity will appear when missions are scheduled.
              </p>
            ) : (
              <ul className="pillar-activity-list">
                {snapshot.pillarActivity.map((item) => (
                  <li key={item.name}>
                    <div>
                      <span>{item.name}</span>
                      <small>
                        {item.completed} completed · {item.eligible} eligible
                      </small>
                    </div>
                    <progress
                      value={
                        item.eligible
                          ? (item.completed / item.eligible) * 100
                          : 0
                      }
                      max={100}
                      aria-label={`${item.name}: ${item.completed} of ${item.eligible}`}
                    />
                  </li>
                ))}
              </ul>
            )}
            <p className="supporting-copy">
              Most active:{" "}
              {snapshot.mostConsistentPillar ?? "Not enough activity yet"} ·
              Least active: {snapshot.leastActivePillar ?? "No enabled pillars"}
            </p>
          </section>

          <section className="habits-panel panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">SMALL REPEATED ACTIONS</span>
                <h2>Habits</h2>
              </div>
              <button
                className="secondary-button"
                onClick={() => setHabitFormOpen((open) => !open)}
              >
                {habitFormOpen ? "Close" : "Add habit"}
              </button>
            </div>
            {habitFormOpen && (
              <form
                className="habit-form"
                onSubmit={(event) => void addHabit(event)}
              >
                <label>
                  Habit
                  <input
                    value={habitTitle}
                    onChange={(event) => setHabitTitle(event.target.value)}
                    maxLength={100}
                    required
                    placeholder="A small repeatable practice"
                  />
                </label>
                <div className="form-row">
                  <label>
                    Pillar
                    <select
                      value={habitPillar}
                      onChange={(event) => setHabitPillar(event.target.value)}
                      required
                    >
                      {pillars
                        .filter((item) => item.enabled)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Weekly target
                    <input
                      type="number"
                      min={1}
                      max={7}
                      value={habitTarget}
                      onChange={(event) => setHabitTarget(event.target.value)}
                    />
                  </label>
                </div>
                <button className="primary" disabled={busy}>
                  Save habit
                </button>
              </form>
            )}
            {snapshot.activeHabits.length === 0 ? (
              <div className="empty-panel">
                <h3>No habits yet</h3>
                <p>Track only the routines that are useful to you right now.</p>
              </div>
            ) : (
              <ul className="habit-list">
                {snapshot.activeHabits.map((habit) => {
                  const pillar = pillars.find(
                    (item) => item.id === habit.pillarId,
                  );
                  const checked = snapshot.checkedInHabitIds.includes(habit.id);
                  return (
                    <li key={habit.id}>
                      <div>
                        <strong>{habit.title}</strong>
                        <small>
                          {pillar?.name ?? "Pillar"} · target{" "}
                          {habit.targetPerWeek}× a week
                        </small>
                      </div>
                      <div className="habit-actions">
                        <button
                          className={
                            checked ? "habit-checked" : "secondary-button"
                          }
                          disabled={checked || busy}
                          onClick={() =>
                            void mutate(() =>
                              checkInHabit(userId, habit.id, snapshot.today),
                            )
                          }
                        >
                          {checked ? "Checked in" : "Check in"}
                        </button>
                        <button
                          aria-label={`Archive ${habit.title}`}
                          disabled={busy}
                          onClick={() =>
                            void mutate(() => archiveHabit(userId, habit.id))
                          }
                        >
                          Archive
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="weekly-review-panel panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  WEEK STARTING {snapshot.weekStart}
                </span>
                <h2>Weekly review</h2>
              </div>
              <div>
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void requestAiCoach()}
                >
                  Ask AI coach
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void generateReview()}
                >
                  {review ? "Refresh review" : "Create review"}
                </button>
              </div>
            </div>
            {coachMessage && (
              <p className="supporting-copy" role="status">
                {coachMessage}
              </p>
            )}
            {!review ? (
              <p className="supporting-copy">
                Create a practical, rule-based summary. It works without AI.
              </p>
            ) : (
              <>
                <div className="review-summary">
                  <strong>{review.completionRate}% task completion</strong>
                  <span>
                    {review.completedCount} completed · {review.missedCount}{" "}
                    missed before today
                  </span>
                </div>
                <p>
                  {review.mostConsistentPillar
                    ? `Most consistent pillar: ${review.mostConsistentPillar}.`
                    : "There is not enough activity for a pillar trend yet."}{" "}
                  {review.goalsMoved.length
                    ? `${review.goalsMoved.length} goal${review.goalsMoved.length === 1 ? "" : "s"} moved forward.`
                    : "No milestone was marked complete; small steps still matter."}
                </p>
                {editingReview ? (
                  <div className="review-edit-form">
                    <label>
                      What got in the way?{" "}
                      <span className="optional">(optional)</span>
                      <textarea
                        value={obstacles}
                        maxLength={1000}
                        rows={2}
                        onChange={(event) => setObstacles(event.target.value)}
                      />
                    </label>
                    <label>
                      Next week's focus
                      <input
                        value={nextFocus}
                        maxLength={160}
                        onChange={(event) => setNextFocus(event.target.value)}
                        placeholder="Choose a focus or leave blank"
                      />
                    </label>
                    {review.recommendations.map((recommendation, index) => (
                      <article
                        className={`recommendation-card ${recommendation.dismissed ? "is-dismissed" : ""}`}
                        key={`${recommendation.title}-${index}`}
                      >
                        <label>
                          Recommendation
                          <input
                            value={recommendation.title}
                            maxLength={100}
                            onChange={(event) =>
                              editRecommendation(index, {
                                title: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Suggested action
                          <input
                            value={recommendation.suggestedAction}
                            maxLength={180}
                            onChange={(event) =>
                              editRecommendation(index, {
                                suggestedAction: event.target.value,
                              })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            editRecommendation(index, {
                              dismissed: !recommendation.dismissed,
                            })
                          }
                        >
                          {recommendation.dismissed ? "Restore" : "Dismiss"}
                        </button>
                      </article>
                    ))}
                    <button
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => void saveReview()}
                    >
                      Save review edits
                    </button>
                  </div>
                ) : (
                  <>
                    <h3>Practical suggestions</h3>
                    <ul className="recommendation-list">
                      {review.recommendations
                        .filter((item) => !item.dismissed)
                        .map((item, index) => (
                          <li key={`${item.title}-${index}`}>
                            <strong>{item.title}</strong>
                            <span>{item.suggestedAction}</span>
                          </li>
                        ))}
                    </ul>
                    <p className="supporting-copy">
                      Suggestions are optional; nothing changes unless you
                      choose to act.
                    </p>
                    <button onClick={() => setEditingReview(true)}>
                      Edit or dismiss suggestions
                    </button>
                  </>
                )}
              </>
            )}
          </section>

          {reviews.length > 0 && (
            <section className="review-history">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">PAST NOTES</span>
                  <h2>Review history</h2>
                </div>
              </div>
              <ul>
                {reviews.map((item) => (
                  <li key={item.id}>
                    <strong>Week of {item.weekStart}</strong>
                    <span>
                      {item.completionRate}% · {item.completedCount} completed
                    </span>
                    {item.nextWeekFocus && (
                      <small>Focus: {item.nextWeekFocus}</small>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Screen>
  );
}
