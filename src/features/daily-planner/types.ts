export const LIFE_PILLARS = [
  "Wealth",
  "Career",
  "Business",
  "Health",
  "Communication",
  "Relationships",
  "Travel",
] as const;

export type LifePillar = (typeof LIFE_PILLARS)[number];
export type TaskStatus = "pending" | "completed" | "skipped";
export type TaskSource = "rule_engine" | "user_created" | "ai_suggestion";
export type TaskEventType = "completed" | "skipped";
export type DayType = "workday" | "weekend";

export type PlannerProfile = {
  userId: string;
  availableMinutesWorkday: number;
  availableMinutesWeekend: number;
  developmentLevel: 1 | 2 | 3 | 4 | 5;
  timezone: string;
  updatedAt: string;
};

export type DailyPlan = {
  id: string;
  userId: string;
  localDate: string;
  timezone: string;
  availableMinutes: number;
  reflection: string;
  createdAt: string;
  updatedAt: string;
};

export type DailyMission = {
  id: string;
  userId: string;
  planId: string;
  goalId: string | null;
  milestoneId: string | null;
  templateId: string | null;
  title: string;
  description: string;
  pillar: LifePillar;
  estimatedMinutes: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  scheduledDate: string;
  status: TaskStatus;
  completedAt: string | null;
  source: TaskSource;
  manuallyEdited: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TaskEvent = {
  idempotencyKey: string;
  userId: string;
  taskId: string;
  localDate: string;
  eventType: TaskEventType;
  occurredAt: string;
};

export type PendingMutation = {
  idempotencyKey: string;
  userId: string;
  entityId: string;
  type:
    | "plan.create"
    | "plan.reflection"
    | "task.create"
    | "task.update"
    | "task.complete"
    | "task.skip"
    | "task.reschedule"
    | "profile.update"
    | "pillar.upsert"
    | "goal.upsert"
    | "goal.archive"
    | "milestone.upsert"
    | "habit.upsert"
    | "habit.log"
    | "weekly_review.upsert"
    | "financial_entry.upsert"
    | "financial_entry.delete"
    | "asset.upsert"
    | "asset.delete"
    | "liability.upsert"
    | "liability.delete"
    | "life_pillar_log.upsert"
    | "life_pillar_log.delete";
  payload: string;
  createdAt: string;
  status: "pending" | "failed" | "conflict";
  lastError?: string;
};

export type MissionCandidate = {
  id: string;
  goalId: string | null;
  milestoneId: string | null;
  title: string;
  description: string;
  pillar: LifePillar;
  estimatedMinutes: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  priority: number;
  dueDate: string | null;
};

export type RecentActivity = {
  completionRate: number | null;
  completedByPillar: Partial<Record<LifePillar, number>>;
  missedByPillar: Partial<Record<LifePillar, number>>;
};

export type MissionDraft = Omit<
  DailyMission,
  "createdAt" | "updatedAt" | "status" | "completedAt" | "manuallyEdited"
>;
