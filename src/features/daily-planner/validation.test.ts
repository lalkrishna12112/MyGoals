import { describe, expect, it } from "vitest";
import { PlannerProfileSchema, TaskDraftSchema } from "./validation";

describe("daily planner validation", () => {
  it("trims and validates mission input", () => {
    expect(
      TaskDraftSchema.parse({
        title: "  Read  ",
        description: "",
        pillar: "Career",
        estimatedMinutes: "15",
        scheduledDate: "2026-12-25",
      }),
    ).toMatchObject({ title: "Read", estimatedMinutes: 15 });
  });

  it("rejects invalid dates and unavailable time budgets", () => {
    expect(
      TaskDraftSchema.safeParse({
        title: "Task",
        description: "",
        pillar: "Career",
        estimatedMinutes: 10,
        scheduledDate: "2026-13-40",
      }).success,
    ).toBe(false);
    expect(
      PlannerProfileSchema.safeParse({
        availableMinutesWorkday: 5,
        availableMinutesWeekend: 60,
        developmentLevel: 1,
        timezone: "UTC",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid IANA time zones", () => {
    expect(
      PlannerProfileSchema.safeParse({
        availableMinutesWorkday: 45,
        availableMinutesWeekend: 60,
        developmentLevel: 1,
        timezone: "not/a-zone",
      }).success,
    ).toBe(false);
  });
});
