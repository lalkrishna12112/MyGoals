import type { LifePillar } from "../daily-planner/types";

export type PillarRecord = {
  id: string;
  userId: string;
  slug: string;
  name: LifePillar;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type GoalStatus = "active" | "paused" | "completed" | "archived";

export type Goal = {
  id: string;
  userId: string;
  pillarId: string;
  title: string;
  description: string;
  status: GoalStatus;
  priority: number;
  targetDate: string | null;
  targetValue: number | null;
  progressValue: number | null;
  targetUnit: string | null;
  nextAction: string;
  nextActionMinutes: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type MilestoneStatus = "pending" | "completed" | "cancelled";

export type Milestone = {
  id: string;
  userId: string;
  goalId: string;
  title: string;
  description: string;
  targetDate: string | null;
  status: MilestoneStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Habit = {
  id: string;
  userId: string;
  pillarId: string;
  title: string;
  targetPerWeek: number;
  scheduledDays: number[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type HabitLog = {
  idempotencyKey: string;
  userId: string;
  habitId: string;
  localDate: string;
  completedAt: string;
  reflection: string;
};

export type WeeklyRecommendation = {
  title: string;
  rationale: string;
  suggestedAction: string;
  pillar: LifePillar | null;
  estimatedMinutes: number;
  dismissed: boolean;
};

export type WeeklyReview = {
  id: string;
  userId: string;
  weekStart: string;
  completionRate: number;
  completedCount: number;
  eligibleCount: number;
  missedCount: number;
  mostConsistentPillar: LifePillar | null;
  leastActivePillar: LifePillar | null;
  goalsMoved: string[];
  obstacles: string;
  recommendations: WeeklyRecommendation[];
  nextWeekFocus: string;
  generatedAt: string;
  updatedAt: string;
};

export type GoalInput = {
  pillarId: string;
  title: string;
  description: string;
  priority: number;
  targetDate: string | null;
  targetValue: number | null;
  progressValue: number | null;
  targetUnit: string | null;
  nextAction: string;
  nextActionMinutes: number;
  notes: string;
};

export type MilestoneInput = {
  title: string;
  description: string;
  targetDate: string | null;
};
