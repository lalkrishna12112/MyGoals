import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { localDb } from "../daily-planner/database";
import {
  createDailyTask,
  loadDailyPlan,
  setDailyTaskStatus,
} from "../daily-planner/repository";
import type { GoalInput } from "./model";
import {
  createGoal,
  createMilestone,
  getGoalMissionCandidates,
  goalProgress,
  isMilestoneOverdue,
  listGoals,
  listMilestones,
  listPillars,
  setGoalStatus,
  setPillarEnabled,
} from "./repository";

const userId = "goal-user-1";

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

const goalInput = (
  pillarId: string,
  override: Partial<GoalInput> = {},
): GoalInput => ({
  pillarId,
  title: "Build a portfolio",
  description: "Create work samples that show my skills.",
  priority: 4,
  targetDate: "2027-06-30",
  targetValue: null,
  progressValue: null,
  targetUnit: null,
  nextAction: "Improve one project section",
  nextActionMinutes: 15,
  notes: "",
  ...override,
});

describe("goals and milestones", () => {
  it("seeds seven editable life pillars and preserves goals when a pillar is disabled", async () => {
    const pillars = await listPillars(userId);
    expect(pillars.map(({ name }) => name)).toEqual([
      "Wealth",
      "Career",
      "Business",
      "Health",
      "Communication",
      "Relationships",
      "Travel",
    ]);
    const goal = await createGoal(userId, goalInput(pillars[1]!.id));
    await setPillarEnabled(userId, pillars[1]!.id, false);
    expect(
      (await listGoals(userId)).find(({ id }) => id === goal.id),
    ).toBeDefined();
    expect(await getGoalMissionCandidates(userId)).toHaveLength(0);
  });

  it("tracks measurable progress and milestone-based progress centrally", async () => {
    const pillar = (await listPillars(userId))[0]!;
    const measurable = await createGoal(
      userId,
      goalInput(pillar.id, { targetValue: 20, progressValue: 5 }),
    );
    expect(goalProgress(measurable, [])).toBe(25);
    const milestoneGoal = await createGoal(
      userId,
      goalInput(pillar.id, { targetValue: null, progressValue: null }),
    );
    const first = await createMilestone(userId, milestoneGoal.id, {
      title: "First checkpoint",
      description: "",
      targetDate: "2026-12-20",
    });
    await createMilestone(userId, milestoneGoal.id, {
      title: "Second checkpoint",
      description: "",
      targetDate: null,
    });
    const milestones = await listMilestones(userId, milestoneGoal.id);
    expect(goalProgress(milestoneGoal, milestones)).toBe(0);
    expect(isMilestoneOverdue(first, "2026-12-25")).toBe(true);
  });

  it("links daily missions to active goals and milestone checkpoints", async () => {
    const pillar = (await listPillars(userId)).find(
      ({ name }) => name === "Career",
    )!;
    const goal = await createGoal(userId, goalInput(pillar.id));
    const milestone = await createMilestone(userId, goal.id, {
      title: "Publish one project",
      description: "Share a first draft.",
      targetDate: "2026-12-26",
    });
    const candidates = await getGoalMissionCandidates(userId);
    expect(candidates).toHaveLength(2);
    expect(candidates.every(({ goalId }) => goalId === goal.id)).toBe(true);
    const { tasks } = await loadDailyPlan(
      userId,
      new Date("2026-12-25T12:00:00.000Z"),
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      goalId: goal.id,
      milestoneId: milestone.id,
    });
  });

  it("keeps archived goals out of mission generation and enforces local ownership", async () => {
    const pillar = (await listPillars(userId))[0]!;
    const goal = await createGoal(userId, goalInput(pillar.id));
    await setGoalStatus(userId, goal.id, "archived");
    expect(await getGoalMissionCandidates(userId)).toEqual([]);
    await expect(
      setGoalStatus("another-user", goal.id, "completed"),
    ).rejects.toThrow("unavailable");
  });

  it("keeps task completion history intact when goals are added afterward", async () => {
    const pillar = (await listPillars(userId))[0]!;
    const task = await createDailyTask(userId, {
      title: "Keep one promise",
      description: "",
      pillar: "Health",
      estimatedMinutes: 10,
      scheduledDate: "2026-12-25",
    });
    await setDailyTaskStatus(userId, task.id, "completed");
    const goal = await createGoal(userId, goalInput(pillar.id));
    expect((await localDb.tasks.get(task.id))?.status).toBe("completed");
    expect((await getGoalMissionCandidates(userId))[0]?.goalId).toBe(goal.id);
  });

  it("seeds pillars safely when several calls happen concurrently", async () => {
    const [first, second] = await Promise.all([
      listPillars(userId),
      listPillars(userId),
    ]);
    expect(first).toHaveLength(7);
    expect(second).toHaveLength(7);
    expect(await localDb.pillars.where("userId").equals(userId).count()).toBe(7);
  });
});
