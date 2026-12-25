import { localDateKey, shiftDateKey } from "../../lib/local-date";
import { localDb } from "../daily-planner/database";
import { listPillars } from "../goals/repository";
import type {
  Habit,
  HabitLog,
  PillarRecord,
  WeeklyRecommendation,
  WeeklyReview,
} from "../goals/model";
import {
  HabitInputSchema,
  ReviewEditsSchema,
  type HabitInput,
} from "./validation";

const nowIso = () => new Date().toISOString();
const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;

type PillarActivity = { name: string; completed: number; eligible: number };
export type ProgressSnapshot = {
  today: string;
  weekStart: string;
  weekEnd: string;
  completedCount: number;
  eligibleCount: number;
  missedCount: number;
  completionRate: number;
  mostConsistentPillar: string | null;
  leastActivePillar: string | null;
  pillarActivity: PillarActivity[];
  goalsMoved: string[];
  activeHabits: Habit[];
  habitCheckins: number;
  checkedInHabitIds: string[];
};

async function enqueue(
  userId: string,
  type: "habit.upsert" | "habit.log" | "weekly_review.upsert",
  entityId: string,
  key: string,
  payload: unknown,
) {
  const createdAt = nowIso();
  await localDb.pendingMutations.put({
    idempotencyKey: key,
    userId,
    entityId,
    type,
    payload: JSON.stringify(payload),
    createdAt,
    status: "pending",
  });
}

function mondayOf(dateKey: string): string {
  const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return shiftDateKey(dateKey, -((weekday + 6) % 7));
}

export function completionRate(completed: number, eligible: number): number {
  if (eligible <= 0) return 0;
  return Math.round((completed / eligible) * 100);
}

export async function listHabits(userId: string): Promise<Habit[]> {
  await listPillars(userId);
  return localDb.habits
    .where("userId")
    .equals(userId)
    .toArray()
    .then((items) =>
      items
        .filter((habit) => habit.active)
        .sort((a, b) => a.title.localeCompare(b.title)),
    );
}

export async function createHabit(
  userId: string,
  input: HabitInput,
): Promise<Habit> {
  const parsed = HabitInputSchema.parse(input);
  const pillar = await localDb.pillars.get(parsed.pillarId);
  if (!pillar || pillar.userId !== userId || !pillar.enabled)
    throw new Error("Choose an enabled life pillar.");
  const timestamp = nowIso();
  const habit: Habit = {
    id: makeId(),
    userId,
    ...parsed,
    active: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.transaction(
    "rw",
    localDb.habits,
    localDb.pendingMutations,
    async () => {
      await localDb.habits.add(habit);
      await enqueue(
        userId,
        "habit.upsert",
        habit.id,
        `habit.upsert:${habit.id}:${timestamp}`,
        habit,
      );
    },
  );
  return habit;
}

export async function archiveHabit(
  userId: string,
  habitId: string,
): Promise<void> {
  await localDb.transaction(
    "rw",
    localDb.habits,
    localDb.pendingMutations,
    async () => {
      const habit = await localDb.habits.get(habitId);
      if (!habit || habit.userId !== userId)
        throw new Error("This habit is unavailable.");
      const updated = { ...habit, active: false, updatedAt: nowIso() };
      await localDb.habits.put(updated);
      await enqueue(
        userId,
        "habit.upsert",
        updated.id,
        `habit.upsert:${updated.id}:${updated.updatedAt}`,
        updated,
      );
    },
  );
}

export async function checkInHabit(
  userId: string,
  habitId: string,
  localDate: string,
  reflection = "",
): Promise<HabitLog> {
  const habit = await localDb.habits.get(habitId);
  if (!habit || habit.userId !== userId || !habit.active)
    throw new Error("This habit is unavailable.");
  const idempotencyKey = `${habitId}:${localDate}`;
  return localDb.transaction(
    "rw",
    localDb.habitLogs,
    localDb.pendingMutations,
    async () => {
      const previous = await localDb.habitLogs.get(idempotencyKey);
      if (previous) return previous;
      const log: HabitLog = {
        idempotencyKey,
        userId,
        habitId,
        localDate,
        completedAt: nowIso(),
        reflection: reflection.trim().slice(0, 300),
      };
      await localDb.habitLogs.add(log);
      await enqueue(
        userId,
        "habit.log",
        habitId,
        `habit.log:${idempotencyKey}`,
        log,
      );
      return log;
    },
  );
}

export async function getProgressSnapshot(
  userId: string,
  now = new Date(),
): Promise<ProgressSnapshot> {
  const profile = await localDb.plannerProfiles.get(userId);
  const today = localDateKey(now, profile?.timezone ?? "UTC");
  const weekStart = mondayOf(today);
  const weekEnd = shiftDateKey(weekStart, 6);
  const tasks = await localDb.tasks
    .where("[userId+scheduledDate]")
    .between([userId, weekStart], [userId, today], true, true)
    .toArray();
  const eligibleTasks = tasks.filter((task) => task.status !== "skipped");
  const completedTasks = eligibleTasks.filter(
    (task) => task.status === "completed",
  );
  const missedCount = eligibleTasks.filter(
    (task) => task.status === "pending" && task.scheduledDate < today,
  ).length;
  const pillars = await listPillars(userId);
  const enabledPillars = pillars.filter((pillar) => pillar.enabled);
  const activityById = new Map<string, PillarActivity>();
  for (const pillar of enabledPillars)
    activityById.set(pillar.id, {
      name: pillar.name,
      completed: 0,
      eligible: 0,
    });
  const pillarById = new Map(pillars.map((pillar) => [pillar.name, pillar]));
  for (const task of eligibleTasks) {
    const pillar = pillarById.get(task.pillar);
    if (!pillar) continue;
    const activity = activityById.get(pillar.id) ?? {
      name: pillar.name,
      completed: 0,
      eligible: 0,
    };
    activity.eligible += 1;
    if (task.status === "completed") activity.completed += 1;
    activityById.set(pillar.id, activity);
  }
  const pillarActivity = [...activityById.values()].sort(
    (a, b) => b.completed - a.completed || a.name.localeCompare(b.name),
  );
  const activePillars = pillarActivity.filter((item) => item.eligible > 0);
  const mostConsistentPillar =
    activePillars.sort((a, b) => b.completed - a.completed)[0]?.name ?? null;
  const leastActivePillar =
    [...pillarActivity].sort(
      (a, b) => a.completed - b.completed || a.eligible - b.eligible,
    )[0]?.name ?? null;

  const milestones = await localDb.milestones
    .where("userId")
    .equals(userId)
    .toArray();
  const movedMilestones = milestones.filter(
    (item) =>
      item.status === "completed" &&
      item.completedAt !== null &&
      item.completedAt.slice(0, 10) >= weekStart &&
      item.completedAt.slice(0, 10) <= today,
  );
  const goalsMoved = [...new Set(movedMilestones.map((item) => item.goalId))];
  const activeHabits = await listHabits(userId);
  const logs = await localDb.habitLogs
    .where("[userId+localDate]")
    .between([userId, weekStart], [userId, today], true, true)
    .toArray();

  return {
    today,
    weekStart,
    weekEnd,
    completedCount: completedTasks.length,
    eligibleCount: eligibleTasks.length,
    missedCount,
    completionRate: completionRate(completedTasks.length, eligibleTasks.length),
    mostConsistentPillar,
    leastActivePillar,
    pillarActivity,
    goalsMoved,
    activeHabits,
    habitCheckins: logs.length,
    checkedInHabitIds: logs
      .filter((log) => log.localDate === today)
      .map((log) => log.habitId),
  };
}

function weeklyRecommendations(
  snapshot: ProgressSnapshot,
  pillars: PillarRecord[],
): WeeklyRecommendation[] {
  const recommendations: WeeklyRecommendation[] = [];
  if (snapshot.eligibleCount === 0) {
    recommendations.push({
      title: "Start with a small plan",
      rationale: "There is not enough task history for a weekly trend yet.",
      suggestedAction:
        "Choose one practical action for the first day of next week.",
      pillar: null,
      estimatedMinutes: 10,
      dismissed: false,
    });
  } else if (snapshot.completionRate < 40) {
    recommendations.push({
      title: "Make next week lighter",
      rationale: "A smaller plan can make consistency easier to rebuild.",
      suggestedAction: "Choose one 10-minute action on your busiest day.",
      pillar: snapshot.leastActivePillar as WeeklyRecommendation["pillar"],
      estimatedMinutes: 10,
      dismissed: false,
    });
  } else if (snapshot.completionRate >= 85) {
    recommendations.push({
      title: "Consider a small increase",
      rationale: "Your recent completion is high; progression is optional.",
      suggestedAction:
        "If your schedule still feels comfortable, add one short action next week.",
      pillar: snapshot.mostConsistentPillar as WeeklyRecommendation["pillar"],
      estimatedMinutes: 10,
      dismissed: false,
    });
  } else {
    recommendations.push({
      title: "Keep the current rhythm",
      rationale:
        "Your recent activity supports maintaining a manageable workload.",
      suggestedAction:
        "Keep the same time budget and protect one focused block.",
      pillar: snapshot.mostConsistentPillar as WeeklyRecommendation["pillar"],
      estimatedMinutes: 15,
      dismissed: false,
    });
  }
  const leastPillar = pillars.find(
    (pillar) => pillar.enabled && pillar.name === snapshot.leastActivePillar,
  );
  if (leastPillar && recommendations.length < 3)
    recommendations.push({
      title: `Give ${leastPillar.name.toLowerCase()} a little attention`,
      rationale: "This area had less activity in the current week.",
      suggestedAction:
        "Pick one small action for this pillar; skip it if it is not a current priority.",
      pillar: leastPillar.name,
      estimatedMinutes: 10,
      dismissed: false,
    });
  if (snapshot.goalsMoved.length === 0 && recommendations.length < 3)
    recommendations.push({
      title: "Name the next checkpoint",
      rationale:
        "No milestone was marked complete this week; progress can still be happening in smaller steps.",
      suggestedAction: "Choose or re-plan one milestone for an active goal.",
      pillar: null,
      estimatedMinutes: 15,
      dismissed: false,
    });
  return recommendations.slice(0, 3);
}

export async function createOrRefreshWeeklyReview(
  userId: string,
  obstacles = "",
  nextWeekFocus = "",
): Promise<WeeklyReview> {
  const snapshot = await getProgressSnapshot(userId);
  const pillars = await listPillars(userId);
  const previous = await localDb.weeklyReviews
    .where("[userId+weekStart]")
    .equals([userId, snapshot.weekStart])
    .first();
  const recommendations =
    previous?.recommendations ?? weeklyRecommendations(snapshot, pillars);
  const review: WeeklyReview = {
    id: previous?.id ?? makeId(),
    userId,
    weekStart: snapshot.weekStart,
    completionRate: snapshot.completionRate,
    completedCount: snapshot.completedCount,
    eligibleCount: snapshot.eligibleCount,
    missedCount: snapshot.missedCount,
    mostConsistentPillar:
      snapshot.mostConsistentPillar as WeeklyReview["mostConsistentPillar"],
    leastActivePillar:
      snapshot.leastActivePillar as WeeklyReview["leastActivePillar"],
    goalsMoved: snapshot.goalsMoved,
    obstacles: obstacles.trim().slice(0, 1000),
    recommendations,
    nextWeekFocus: nextWeekFocus.trim().slice(0, 160),
    generatedAt: previous?.generatedAt ?? nowIso(),
    updatedAt: nowIso(),
  };
  await localDb.transaction(
    "rw",
    localDb.weeklyReviews,
    localDb.pendingMutations,
    async () => {
      await localDb.weeklyReviews.put(review);
      await enqueue(
        userId,
        "weekly_review.upsert",
        review.id,
        `weekly_review.upsert:${review.id}:${review.updatedAt}`,
        review,
      );
    },
  );
  return review;
}

export async function saveWeeklyReviewEdits(
  userId: string,
  reviewId: string,
  edits: unknown,
): Promise<WeeklyReview> {
  const parsed = ReviewEditsSchema.parse(edits);
  await localDb.transaction(
    "rw",
    localDb.weeklyReviews,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.weeklyReviews.get(reviewId);
      if (!current || current.userId !== userId)
        throw new Error("This review is unavailable.");
      const updated: WeeklyReview = {
        ...current,
        ...parsed,
        recommendations: parsed.recommendations as WeeklyRecommendation[],
        updatedAt: nowIso(),
      };
      await localDb.weeklyReviews.put(updated);
      await enqueue(
        userId,
        "weekly_review.upsert",
        updated.id,
        `weekly_review.upsert:${updated.id}:${updated.updatedAt}`,
        updated,
      );
    },
  );
  const saved = await localDb.weeklyReviews.get(reviewId);
  if (!saved) throw new Error("The review could not be saved.");
  return saved;
}

export async function listWeeklyReviews(
  userId: string,
): Promise<WeeklyReview[]> {
  return localDb.weeklyReviews
    .where("userId")
    .equals(userId)
    .toArray()
    .then((items) =>
      items.sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
    );
}
