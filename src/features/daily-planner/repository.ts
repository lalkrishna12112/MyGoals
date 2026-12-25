import {
  localDateKey,
  isWeekendDate,
  shiftDateKey,
} from "../../lib/local-date";
import { generateMissions } from "./engine";
import { localDb } from "./database";
import { getGoalMissionCandidates } from "../goals/repository";
import {
  TaskDraftSchema,
  MissionContentSchema,
  PlannerProfileSchema,
  type ValidTaskDraft,
} from "./validation";
import type {
  DailyMission,
  DailyPlan,
  PendingMutation,
  PlannerProfile,
  RecentActivity,
  TaskEventType,
} from "./types";

const nowIso = () => new Date().toISOString();
const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;

function defaultProfile(userId: string): PlannerProfile {
  return {
    userId,
    availableMinutesWorkday: 45,
    availableMinutesWeekend: 60,
    developmentLevel: 1,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    updatedAt: nowIso(),
  };
}

function dayBudget(profile: PlannerProfile, date: string): number {
  return isWeekendDate(date)
    ? profile.availableMinutesWeekend
    : profile.availableMinutesWorkday;
}

async function addMutation(
  mutation: Omit<PendingMutation, "createdAt" | "status">,
) {
  await localDb.pendingMutations.put({
    ...mutation,
    createdAt: nowIso(),
    status: "pending",
  });
}

async function ensurePlan(
  userId: string,
  localDate: string,
  profile: PlannerProfile,
): Promise<DailyPlan> {
  const existing = await localDb.dailyPlans
    .where("[userId+localDate]")
    .equals([userId, localDate])
    .first();
  if (existing) return existing;
  const timestamp = nowIso();
  const plan: DailyPlan = {
    id: makeId(),
    userId,
    localDate,
    timezone: profile.timezone,
    availableMinutes: dayBudget(profile, localDate),
    reflection: "",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.dailyPlans.add(plan);
  await addMutation({
    idempotencyKey: `plan.create:${plan.id}`,
    userId,
    entityId: plan.id,
    type: "plan.create",
    payload: JSON.stringify(plan),
  });
  return plan;
}

export async function getPlannerProfile(
  userId: string,
): Promise<PlannerProfile> {
  return localDb.transaction(
    "rw",
    localDb.plannerProfiles,
    localDb.pendingMutations,
    async () => {
      const profile = await localDb.plannerProfiles.get(userId);
      if (profile) return profile;
      const initial = defaultProfile(userId);
      await localDb.plannerProfiles.add(initial);
      await addMutation({
        idempotencyKey: `profile.create:${userId}`,
        userId,
        entityId: userId,
        type: "profile.update",
        payload: JSON.stringify(initial),
      });
      return initial;
    },
  );
}

export async function savePlannerProfile(
  userId: string,
  update: Pick<
    PlannerProfile,
    | "availableMinutesWorkday"
    | "availableMinutesWeekend"
    | "developmentLevel"
    | "timezone"
  >,
): Promise<PlannerProfile> {
  const parsed = PlannerProfileSchema.parse(update);
  const profile: PlannerProfile = { userId, ...parsed, updatedAt: nowIso() };
  await localDb.transaction(
    "rw",
    localDb.plannerProfiles,
    localDb.pendingMutations,
    async () => {
      await localDb.plannerProfiles.put(profile);
      await addMutation({
        idempotencyKey: `profile:${userId}:${profile.updatedAt}`,
        userId,
        entityId: userId,
        type: "profile.update",
        payload: JSON.stringify(profile),
      });
    },
  );
  return profile;
}

export async function recentActivity(
  userId: string,
  localDate: string,
): Promise<RecentActivity> {
  const startDate = shiftDateKey(localDate, -7);
  const endDate = shiftDateKey(localDate, -1);
  const pastTasks = await localDb.tasks
    .where("[userId+scheduledDate]")
    .between([userId, startDate], [userId, endDate], true, true)
    .toArray();
  const eligibleTasks = pastTasks.filter((task) => task.status !== "skipped");
  if (eligibleTasks.length === 0)
    return { completionRate: null, completedByPillar: {}, missedByPillar: {} };

  const completedByPillar: RecentActivity["completedByPillar"] = {};
  const missedByPillar: RecentActivity["missedByPillar"] = {};
  let completedCount = 0;
  for (const task of eligibleTasks) {
    if (task.status === "completed") {
      completedCount += 1;
      completedByPillar[task.pillar] =
        (completedByPillar[task.pillar] ?? 0) + 1;
    } else {
      missedByPillar[task.pillar] = (missedByPillar[task.pillar] ?? 0) + 1;
    }
  }
  return {
    completionRate: completedCount / eligibleTasks.length,
    completedByPillar,
    missedByPillar,
  };
}

export async function loadDailyPlan(userId: string, now = new Date()) {
  const profile = await getPlannerProfile(userId);
  const localDate = localDateKey(now, profile.timezone);
  const activeGoalCandidates = await getGoalMissionCandidates(userId);
  let result!: { plan: DailyPlan; tasks: DailyMission[] };

  await localDb.transaction(
    "rw",
    localDb.dailyPlans,
    localDb.tasks,
    localDb.pendingMutations,
    async () => {
      let plan = await localDb.dailyPlans
        .where("[userId+localDate]")
        .equals([userId, localDate])
        .first();
      if (!plan) {
        const activity = await recentActivity(userId, localDate);
        const timestamp = nowIso();
        plan = {
          id: makeId(),
          userId,
          localDate,
          timezone: profile.timezone,
          availableMinutes: dayBudget(profile, localDate),
          reflection: "",
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        const drafts = generateMissions({
          userId,
          planId: plan.id,
          localDate,
          profile,
          recentActivity: activity,
          activeGoalCandidates,
        });
        await localDb.dailyPlans.add(plan);
        await localDb.tasks.bulkAdd(
          drafts.map((draft) => ({
            ...draft,
            status: "pending" as const,
            completedAt: null,
            manuallyEdited: false,
            createdAt: timestamp,
            updatedAt: timestamp,
          })),
        );
        await addMutation({
          idempotencyKey: `plan.create:${plan.id}`,
          userId,
          entityId: plan.id,
          type: "plan.create",
          payload: JSON.stringify(plan),
        });
        await localDb.pendingMutations.bulkPut(
          drafts.map((draft) => {
            const task = {
              ...draft,
              status: "pending" as const,
              completedAt: null,
              manuallyEdited: false,
              createdAt: timestamp,
              updatedAt: timestamp,
            };
            return {
              idempotencyKey: `task.create:${task.id}`,
              userId,
              entityId: task.id,
              type: "task.create" as const,
              payload: JSON.stringify(task),
              createdAt: timestamp,
              status: "pending" as const,
            };
          }),
        );
      }
      const tasks = await localDb.tasks
        .where("planId")
        .equals(plan.id)
        .sortBy("createdAt");
      result = { plan, tasks };
    },
  );

  const pendingCount = await localDb.pendingMutations
    .where("userId")
    .equals(userId)
    .count();
  const activity = await recentActivity(userId, localDate);
  return { ...result, profile, pendingCount, recentActivity: activity };
}

export async function createDailyTask(
  userId: string,
  draftInput: unknown,
): Promise<DailyMission> {
  const draft: ValidTaskDraft = TaskDraftSchema.parse(draftInput);
  const profile = await getPlannerProfile(userId);
  let task!: DailyMission;
  await localDb.transaction(
    "rw",
    localDb.dailyPlans,
    localDb.tasks,
    localDb.pendingMutations,
    async () => {
      const plan = await ensurePlan(userId, draft.scheduledDate, profile);
      const timestamp = nowIso();
      task = {
        id: makeId(),
        userId,
        planId: plan.id,
        goalId: null,
        milestoneId: null,
        templateId: null,
        title: draft.title,
        description: draft.description,
        pillar: draft.pillar,
        estimatedMinutes: draft.estimatedMinutes,
        difficulty: profile.developmentLevel,
        scheduledDate: draft.scheduledDate,
        status: "pending",
        completedAt: null,
        source: "user_created",
        manuallyEdited: false,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await localDb.tasks.add(task);
      await addMutation({
        idempotencyKey: `task.create:${task.id}`,
        userId,
        entityId: task.id,
        type: "task.create",
        payload: JSON.stringify(task),
      });
    },
  );
  return task;
}

export async function updateDailyTask(
  userId: string,
  taskId: string,
  update: Pick<DailyMission, "title" | "description" | "estimatedMinutes">,
): Promise<void> {
  const draft = MissionContentSchema.parse(update);
  await localDb.transaction(
    "rw",
    localDb.tasks,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.tasks.get(taskId);
      if (!current || current.userId !== userId)
        throw new Error("This mission is no longer available.");
      const task = {
        ...current,
        title: draft.title,
        description: draft.description,
        estimatedMinutes: draft.estimatedMinutes,
        manuallyEdited: true,
        updatedAt: nowIso(),
      };
      await localDb.tasks.put(task);
      await addMutation({
        idempotencyKey: `task.update:${task.id}:${task.updatedAt}`,
        userId,
        entityId: task.id,
        type: "task.update",
        payload: JSON.stringify(task),
      });
    },
  );
}

export async function setDailyTaskStatus(
  userId: string,
  taskId: string,
  status: "pending" | TaskEventType,
): Promise<void> {
  await localDb.transaction(
    "rw",
    localDb.tasks,
    localDb.taskEvents,
    localDb.pendingMutations,
    async () => {
      const task = await localDb.tasks.get(taskId);
      if (!task || task.userId !== userId)
        throw new Error("This mission is no longer available.");
      if (task.status === status) return;
      if (task.status === "completed" && status !== "pending") return;
      const occurredAt = nowIso();
      const updated: DailyMission = {
        ...task,
        status,
        completedAt: status === "completed" ? occurredAt : null,
        updatedAt: occurredAt,
      };
      await localDb.tasks.put(updated);
      if (status === "completed" || status === "skipped") {
        const idempotencyKey = `${task.id}:${task.scheduledDate}:${status}`;
        await localDb.taskEvents.put({
          idempotencyKey,
          userId,
          taskId,
          localDate: task.scheduledDate,
          eventType: status,
          occurredAt,
        });
        await addMutation({
          idempotencyKey: `task.${status}:${idempotencyKey}`,
          userId,
          entityId: task.id,
          type: status === "completed" ? "task.complete" : "task.skip",
          payload: JSON.stringify(updated),
        });
      } else {
        await addMutation({
          idempotencyKey: `task.restore:${task.id}:${occurredAt}`,
          userId,
          entityId: task.id,
          type: "task.update",
          payload: JSON.stringify(updated),
        });
      }
    },
  );
}

export async function rescheduleDailyTask(
  userId: string,
  taskId: string,
  newDateInput: string,
): Promise<void> {
  const parsedDate = TaskDraftSchema.shape.scheduledDate.parse(newDateInput);
  const profile = await getPlannerProfile(userId);
  await localDb.transaction(
    "rw",
    localDb.dailyPlans,
    localDb.tasks,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.tasks.get(taskId);
      if (!current || current.userId !== userId)
        throw new Error("This mission is no longer available.");
      const targetPlan = await ensurePlan(userId, parsedDate, profile);
      const updated: DailyMission = {
        ...current,
        planId: targetPlan.id,
        scheduledDate: parsedDate,
        status: "pending",
        completedAt: null,
        updatedAt: nowIso(),
      };
      await localDb.tasks.put(updated);
      await addMutation({
        idempotencyKey: `task.reschedule:${updated.id}:${parsedDate}:${updated.updatedAt}`,
        userId,
        entityId: updated.id,
        type: "task.reschedule",
        payload: JSON.stringify(updated),
      });
    },
  );
}

export async function saveDailyReflection(
  userId: string,
  localDate: string,
  reflectionInput: string,
): Promise<void> {
  const reflection = reflectionInput.trim().slice(0, 1000);
  const profile = await getPlannerProfile(userId);
  await localDb.transaction(
    "rw",
    localDb.dailyPlans,
    localDb.pendingMutations,
    async () => {
      const plan = await ensurePlan(userId, localDate, profile);
      const updated = { ...plan, reflection, updatedAt: nowIso() };
      await localDb.dailyPlans.put(updated);
      await addMutation({
        idempotencyKey: `plan.reflection:${plan.id}:${updated.updatedAt}`,
        userId,
        entityId: plan.id,
        type: "plan.reflection",
        payload: JSON.stringify(updated),
      });
    },
  );
}

export async function pendingMutationCount(userId: string): Promise<number> {
  return localDb.pendingMutations.where("userId").equals(userId).count();
}

export async function clearLocalPlannerData(userId: string): Promise<void> {
  await localDb.transaction(
    "rw",
    localDb.dailyPlans,
    localDb.tasks,
    localDb.taskEvents,
    localDb.pendingMutations,
    localDb.plannerProfiles,
    async () => {
      const plans = await localDb.dailyPlans
        .where("userId")
        .equals(userId)
        .primaryKeys();
      await localDb.dailyPlans.bulkDelete(plans);
      const tasks = await localDb.tasks
        .where("userId")
        .equals(userId)
        .primaryKeys();
      await localDb.tasks.bulkDelete(tasks);
      await localDb.taskEvents.where("userId").equals(userId).delete();
      await localDb.pendingMutations.where("userId").equals(userId).delete();
      await localDb.plannerProfiles.delete(userId);
    },
  );
}
