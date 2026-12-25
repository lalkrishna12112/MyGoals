import Dexie, { type EntityTable } from "dexie";
import type {
  DailyMission,
  DailyPlan,
  PendingMutation,
  PlannerProfile,
  TaskEvent,
} from "./types";
import type {
  Goal,
  Habit,
  HabitLog,
  Milestone,
  PillarRecord,
  WeeklyReview,
} from "../goals/model";
import type { Asset, FinancialEntry, Liability } from "../wealth/model";
import type { LifePillarLog } from "../life-pillars/model";

export class LifeOsDatabase extends Dexie {
  dailyPlans!: EntityTable<DailyPlan, "id">;
  tasks!: EntityTable<DailyMission, "id">;
  taskEvents!: EntityTable<TaskEvent, "idempotencyKey">;
  pendingMutations!: EntityTable<PendingMutation, "idempotencyKey">;
  plannerProfiles!: EntityTable<PlannerProfile, "userId">;
  pillars!: EntityTable<PillarRecord, "id">;
  goals!: EntityTable<Goal, "id">;
  milestones!: EntityTable<Milestone, "id">;
  habits!: EntityTable<Habit, "id">;
  habitLogs!: EntityTable<HabitLog, "idempotencyKey">;
  weeklyReviews!: EntityTable<WeeklyReview, "id">;
  assets!: EntityTable<Asset, "id">;
  liabilities!: EntityTable<Liability, "id">;
  financialEntries!: EntityTable<FinancialEntry, "id">;
  lifePillarLogs!: EntityTable<LifePillarLog, "id">;

  constructor(name = "2030-my-life-os") {
    super(name);
    this.version(1).stores({
      dailyPlans: "&id,&[userId+localDate],userId,localDate,updatedAt",
      tasks:
        "&id,userId,planId,scheduledDate,status,[userId+scheduledDate],[userId+planId]",
      taskEvents:
        "&idempotencyKey,userId,taskId,localDate,[userId+taskId+localDate+eventType]",
      pendingMutations: "&idempotencyKey,userId,status,createdAt",
      plannerProfiles: "&userId",
    });
    this.version(2).stores({
      dailyPlans: "&id,&[userId+localDate],userId,localDate,updatedAt",
      tasks:
        "&id,userId,planId,scheduledDate,status,goalId,milestoneId,[userId+scheduledDate],[userId+planId]",
      taskEvents:
        "&idempotencyKey,userId,taskId,localDate,[userId+taskId+localDate+eventType]",
      pendingMutations: "&idempotencyKey,userId,status,createdAt",
      plannerProfiles: "&userId",
      pillars: "&id,userId,&[userId+slug],slug,sortOrder,enabled",
      goals:
        "&id,userId,pillarId,status,targetDate,priority,[userId+status],[userId+pillarId]",
      milestones: "&id,userId,goalId,status,targetDate,[userId+goalId]",
      habits: "&id,userId,pillarId,active",
      habitLogs: "&idempotencyKey,userId,habitId,localDate,[userId+localDate]",
      weeklyReviews: "&id,userId,&[userId+weekStart],weekStart",
    });
    this.version(3).stores({
      assets: "&id,userId,assetType,currency,valuedOn",
      liabilities: "&id,userId,liabilityType,currency,valuedOn",
      financialEntries:
        "&id,userId,entryType,amount,currency,occurredOn,[userId+entryType],[userId+occurredOn]",
    });
    this.version(4).stores({
      lifePillarLogs:
        "&id,userId,type,occurredOn,status,[userId+type],[userId+type+occurredOn]",
    });
  }
}

export const localDb = new LifeOsDatabase();
