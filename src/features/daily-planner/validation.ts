import { z } from "zod";
import { LIFE_PILLARS } from "./types";

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid calendar date.")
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
  }, "Use a real calendar date.");

export const MissionContentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Add a short mission title.")
    .max(100, "Keep the title under 100 characters."),
  description: z
    .string()
    .trim()
    .max(300, "Keep the description under 300 characters.")
    .default(""),
  estimatedMinutes: z.coerce.number().int().min(5).max(120),
});

export const TaskDraftSchema = z.object({
  ...MissionContentSchema.shape,
  pillar: z.enum(LIFE_PILLARS),
  estimatedMinutes: z.coerce.number().int().min(5).max(120),
  scheduledDate: dateKeySchema,
});

export const PlannerProfileSchema = z.object({
  availableMinutesWorkday: z.number().int().min(10).max(240),
  availableMinutesWeekend: z.number().int().min(10).max(240),
  developmentLevel: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
  ]),
  timezone: z
    .string()
    .min(1)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "Enter a valid IANA time zone."),
});

export type TaskDraftInput = z.input<typeof TaskDraftSchema>;
export type ValidTaskDraft = z.output<typeof TaskDraftSchema>;
