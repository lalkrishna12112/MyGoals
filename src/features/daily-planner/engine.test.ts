import { describe, expect, it } from "vitest";
import { generateMissions } from "./engine";
import type { MissionCandidate, PlannerProfile, RecentActivity } from "./types";

const profile: PlannerProfile = {
  userId: "user-1",
  availableMinutesWorkday: 45,
  availableMinutesWeekend: 60,
  developmentLevel: 2,
  timezone: "UTC",
  updatedAt: "2026-12-25T00:00:00.000Z",
};
const emptyActivity: RecentActivity = {
  completionRate: null,
  completedByPillar: {},
  missedByPillar: {},
};
const input = (
  overrides: Partial<Parameters<typeof generateMissions>[0]> = {},
) => ({
  userId: "user-1",
  planId: "plan-1",
  localDate: "2026-12-25",
  profile,
  recentActivity: emptyActivity,
  idFactory: (() => {
    let id = 0;
    return () => `mission-${++id}`;
  })(),
  ...overrides,
});

describe("generateMissions", () => {
  it("creates a manageable, repeatable 4–6 mission plan within the available time", () => {
    const generated = generateMissions(input());
    expect(generated).toHaveLength(4);
    expect(
      generated.reduce((total, task) => total + task.estimatedMinutes, 0),
    ).toBeLessThanOrEqual(45);
    expect(new Set(generated.map(({ pillar }) => pillar)).size).toBe(4);
    expect(
      generated.every(
        ({ scheduledDate, source }) =>
          scheduledDate === "2026-12-25" && source === "rule_engine",
      ),
    ).toBe(true);
  });

  it("uses the weekend time budget and returns more tasks only when the budget allows", () => {
    const generated = generateMissions(input({ localDate: "2026-12-26" }));
    expect(generated).toHaveLength(6);
    expect(
      generated.reduce((total, task) => total + task.estimatedMinutes, 0),
    ).toBeLessThanOrEqual(60);
  });

  it("reduces the target count when recent completion is below 40 percent", () => {
    const generated = generateMissions(
      input({
        profile: { ...profile, availableMinutesWeekend: 60 },
        localDate: "2026-12-26",
        recentActivity: { ...emptyActivity, completionRate: 0.39 },
      }),
    );
    expect(generated).toHaveLength(5);
  });

  it("softens repeated missed-pillar work without increasing the development level", () => {
    const generated = generateMissions(
      input({
        profile: { ...profile, developmentLevel: 3 },
        recentActivity: {
          ...emptyActivity,
          missedByPillar: { Wealth: 2, Career: 2, Business: 2, Health: 2 },
        },
      }),
    );
    expect(generated[0]?.estimatedMinutes).toBe(5);
    expect(generated[0]?.difficulty).toBe(2);
  });

  it("does not automatically increase difficulty on a high-completion day", () => {
    const generated = generateMissions(
      input({
        profile: { ...profile, developmentLevel: 1 },
        recentActivity: { ...emptyActivity, completionRate: 1 },
      }),
    );
    expect(generated.every(({ difficulty }) => difficulty === 1)).toBe(true);
  });

  it("prefers active goal actions and keeps their goal and milestone links", () => {
    const goalCandidate: MissionCandidate = {
      id: "goal-action-1",
      goalId: "goal-1",
      milestoneId: "milestone-1",
      title: "Review portfolio draft",
      description: "Make one focused improvement.",
      pillar: "Career",
      estimatedMinutes: 10,
      difficulty: 2,
      priority: 5,
      dueDate: "2026-12-26",
    };
    const generated = generateMissions(
      input({ activeGoalCandidates: [goalCandidate] }),
    );
    expect(generated).toHaveLength(1);
    expect(generated[0]).toMatchObject({
      goalId: "goal-1",
      milestoneId: "milestone-1",
      templateId: "goal-action-1",
    });
  });

  it("does not regenerate an existing template for the same day", () => {
    const first = generateMissions(input());
    const second = generateMissions(input({ existingTasks: first }));
    expect(second).toHaveLength(3);
    expect(second.map(({ templateId }) => templateId)).not.toContain(
      first[0]?.templateId,
    );
  });
});
