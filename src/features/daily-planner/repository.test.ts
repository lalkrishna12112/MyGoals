import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { localDb } from "./database";
import {
  clearLocalPlannerData,
  createDailyTask,
  loadDailyPlan,
  pendingMutationCount,
  recentActivity,
  rescheduleDailyTask,
  setDailyTaskStatus,
} from "./repository";

const userId = "offline-user-1";
const fixedNow = new Date("2026-12-25T12:00:00.000Z");

beforeEach(async () => {
  await clearLocalPlannerData(userId);
});

describe("daily planner IndexedDB repository", () => {
  it("creates one durable plan per user and local date", async () => {
    const [first, second] = await Promise.all([
      loadDailyPlan(userId, fixedNow),
      loadDailyPlan(userId, fixedNow),
    ]);
    expect(first.plan.id).toBe(second.plan.id);
    expect(first.tasks.map(({ id }) => id)).toEqual(
      second.tasks.map(({ id }) => id),
    );
    expect(
      await localDb.dailyPlans.where("userId").equals(userId).count(),
    ).toBe(1);
    expect(first.tasks.length).toBeGreaterThan(0);
    expect(first.pendingCount).toBeGreaterThan(0);
  });

  it("completes offline and records a single idempotent event", async () => {
    const { tasks } = await loadDailyPlan(userId, fixedNow);
    const task = tasks[0];
    if (!task) throw new Error("Expected a generated mission.");
    await setDailyTaskStatus(userId, task.id, "completed");
    await setDailyTaskStatus(userId, task.id, "completed");
    expect((await localDb.tasks.get(task.id))?.status).toBe("completed");
    expect(await localDb.taskEvents.count()).toBe(1);
    expect(
      (await localDb.pendingMutations.toArray()).filter(
        ({ type }) => type === "task.complete",
      ),
    ).toHaveLength(1);
  });

  it("creates user tasks from validated input and queues their mutation", async () => {
    const task = await createDailyTask(userId, {
      title: "Read one chapter",
      description: "Stop after one section.",
      pillar: "Career",
      estimatedMinutes: "15",
      scheduledDate: "2026-12-25",
    });
    expect(task).toMatchObject({
      title: "Read one chapter",
      estimatedMinutes: 15,
      source: "user_created",
    });
    expect(await pendingMutationCount(userId)).toBeGreaterThan(0);
    await expect(
      createDailyTask(userId, {
        title: "Invalid date",
        description: "",
        pillar: "Career",
        estimatedMinutes: 10,
        scheduledDate: "2026-02-30",
      }),
    ).rejects.toThrow("real calendar date");
  });

  it("reschedules a mission into a local plan on the destination date", async () => {
    const { tasks } = await loadDailyPlan(userId, fixedNow);
    const task = tasks[0];
    if (!task) throw new Error("Expected a generated mission.");
    await rescheduleDailyTask(userId, task.id, "2026-12-27");
    const moved = await localDb.tasks.get(task.id);
    expect(moved).toMatchObject({
      scheduledDate: "2026-12-27",
      status: "pending",
    });
    expect(moved?.planId).not.toBe(task.planId);
    expect(
      await localDb.dailyPlans
        .where("[userId+localDate]")
        .equals([userId, "2026-12-27"])
        .count(),
    ).toBe(1);
  });

  it("does not count intentional skips as missed work in the rolling completion rate", async () => {
    const skipped = await createDailyTask(userId, {
      title: "Optional task",
      description: "",
      pillar: "Travel",
      estimatedMinutes: 10,
      scheduledDate: "2026-12-24",
    });
    const completed = await createDailyTask(userId, {
      title: "Completed task",
      description: "",
      pillar: "Career",
      estimatedMinutes: 10,
      scheduledDate: "2026-12-24",
    });
    await setDailyTaskStatus(userId, skipped.id, "skipped");
    await setDailyTaskStatus(userId, completed.id, "completed");
    const activity = await recentActivity(userId, "2026-12-25");
    expect(activity.completionRate).toBe(1);
    expect(activity.missedByPillar).toEqual({});
  });
});
