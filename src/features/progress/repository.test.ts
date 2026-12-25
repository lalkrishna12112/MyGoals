import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { localDb } from "../daily-planner/database";
import {
  createDailyTask,
  setDailyTaskStatus,
} from "../daily-planner/repository";
import { listPillars } from "../goals/repository";
import {
  checkInHabit,
  createHabit,
  createOrRefreshWeeklyReview,
  completionRate,
  getProgressSnapshot,
  listWeeklyReviews,
  saveWeeklyReviewEdits,
} from "./repository";

const userId = "progress-user-1";

beforeEach(async () => {
  await Promise.all([
    localDb.dailyPlans.where("userId").equals(userId).delete(),
    localDb.tasks.where("userId").equals(userId).delete(),
    localDb.taskEvents.where("userId").equals(userId).delete(),
    localDb.pendingMutations.where("userId").equals(userId).delete(),
    localDb.plannerProfiles.where("userId").equals(userId).delete(),
    localDb.pillars.where("userId").equals(userId).delete(),
    localDb.goals.where("userId").equals(userId).delete(),
    localDb.milestones.where("userId").equals(userId).delete(),
    localDb.habits.where("userId").equals(userId).delete(),
    localDb.habitLogs.where("userId").equals(userId).delete(),
    localDb.weeklyReviews.where("userId").equals(userId).delete(),
  ]);
});

describe("progress tracking", () => {
  it("calculates rates safely when no eligible work exists", () => {
    expect(completionRate(0, 0)).toBe(0);
    expect(completionRate(3, 4)).toBe(75);
  });

  it("records at most one habit check-in per habit and local date", async () => {
    const pillar = (await listPillars(userId)).find(
      ({ name }) => name === "Health",
    )!;
    const habit = await createHabit(userId, {
      pillarId: pillar.id,
      title: "Walk after lunch",
      targetPerWeek: 4,
      scheduledDays: [],
    });
    const first = await checkInHabit(
      userId,
      habit.id,
      "2026-12-25",
      "Felt good",
    );
    const repeated = await checkInHabit(
      userId,
      habit.id,
      "2026-12-25",
      "Repeated tap",
    );
    expect(first.idempotencyKey).toBe(repeated.idempotencyKey);
    expect(
      await localDb.habitLogs.where("habitId").equals(habit.id).count(),
    ).toBe(1);
    expect(
      (await localDb.pendingMutations.toArray()).filter(
        ({ type }) => type === "habit.log",
      ),
    ).toHaveLength(1);
  });

  it("builds a weekly summary and saves user-edited recommendations", async () => {
    const task = await createDailyTask(userId, {
      title: "Finish one practice set",
      description: "",
      pillar: "Career",
      estimatedMinutes: 10,
      scheduledDate: "2026-12-25",
    });
    await setDailyTaskStatus(userId, task.id, "completed");
    const profile = await localDb.plannerProfiles.get(userId);
    if (profile)
      await localDb.plannerProfiles.put({ ...profile, timezone: "UTC" });
    const snapshot = await getProgressSnapshot(
      userId,
      new Date("2026-12-25T12:00:00.000Z"),
    );
    expect(snapshot.completedCount).toBe(1);
    expect(snapshot.completionRate).toBe(100);
    const review = await createOrRefreshWeeklyReview(
      userId,
      "Travel made the schedule difficult",
      "Keep weekday tasks short",
    );
    expect(review.recommendations.length).toBeGreaterThan(0);
    const firstRecommendation = review.recommendations[0]!;
    const saved = await saveWeeklyReviewEdits(userId, review.id, {
      obstacles: review.obstacles,
      nextWeekFocus: review.nextWeekFocus,
      recommendations: [{ ...firstRecommendation, dismissed: true }],
    });
    expect(saved.recommendations[0]?.dismissed).toBe(true);
    expect(await listWeeklyReviews(userId)).toHaveLength(1);
  });

  it("reports current pillar activity without presenting it as outcome progress", async () => {
    const pillar = (await listPillars(userId)).find(
      ({ name }) => name === "Career",
    )!;
    const task = await createDailyTask(userId, {
      title: "Study a skill",
      description: "",
      pillar: "Career",
      estimatedMinutes: 10,
      scheduledDate: "2026-12-25",
    });
    await setDailyTaskStatus(userId, task.id, "completed");
    const snapshot = await getProgressSnapshot(
      userId,
      new Date("2026-12-25T12:00:00.000Z"),
    );
    expect(
      snapshot.pillarActivity.find(({ name }) => name === "Career")?.completed,
    ).toBe(1);
    expect(snapshot.leastActivePillar).toBeDefined();
    expect(pillar.name).toBe("Career");
  });
});
