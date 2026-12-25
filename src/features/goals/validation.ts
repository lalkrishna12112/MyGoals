import { z } from "zod";

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(5, 7));
    const day = Number(value.slice(8, 10));
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Choose a real calendar date.");

export const GoalInputSchema = z
  .object({
    pillarId: z.string().min(1),
    title: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).default(""),
    priority: z.number().int().min(1).max(5),
    targetDate: dateKeySchema.nullable(),
    targetValue: z.number().finite().positive().nullable(),
    progressValue: z.number().finite().min(0).nullable(),
    targetUnit: z.string().trim().max(24).nullable(),
    nextAction: z.string().trim().max(120).default(""),
    nextActionMinutes: z.number().int().min(5).max(120),
    notes: z.string().trim().max(2000).default(""),
  })
  .refine(
    (goal) =>
      goal.targetValue === null ||
      goal.progressValue === null ||
      goal.progressValue <= goal.targetValue,
    {
      path: ["progressValue"],
      message: "Progress cannot be greater than the target.",
    },
  );

export const MilestoneInputSchema = z.object({
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).default(""),
  targetDate: dateKeySchema.nullable(),
});

export type ValidGoalInput = z.output<typeof GoalInputSchema>;
export type ValidMilestoneInput = z.output<typeof MilestoneInputSchema>;
