import { z } from "zod";

export const HabitInputSchema = z.object({
  pillarId: z.string().min(1),
  title: z.string().trim().min(2).max(100),
  targetPerWeek: z.number().int().min(1).max(7),
  scheduledDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
});

export type HabitInput = z.output<typeof HabitInputSchema>;

export const ReviewEditsSchema = z.object({
  obstacles: z.string().trim().max(1000),
  nextWeekFocus: z.string().trim().max(160),
  recommendations: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(100),
        rationale: z.string().trim().max(300),
        suggestedAction: z.string().trim().min(2).max(180),
        pillar: z.string().nullable(),
        estimatedMinutes: z.number().int().min(1).max(120),
        dismissed: z.boolean(),
      }),
    )
    .max(3),
});
