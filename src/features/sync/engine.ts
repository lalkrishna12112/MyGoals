import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import type { Database } from "../../lib/database.types";
import { localDb } from "../daily-planner/database";
import type {
  DailyMission,
  DailyPlan,
  PendingMutation,
  PlannerProfile,
  TaskEventType,
} from "../daily-planner/types";
import type {
  Goal,
  Habit,
  HabitLog,
  Milestone,
  PillarRecord,
  WeeklyReview,
} from "../goals/model";
import { useSyncStore } from "./store";

type VersionStamp = { id: string; updated_at: string; version: number };
type DbError = { message: string; code?: string } | null;
type ReadResult = { data: VersionStamp | null; error: DbError };
type WriteResult = { data: { id: string } | null; error: DbError };
type JsonRecord = Record<string, unknown>;

export class SyncConflictError extends Error {
  constructor(
    message = "A newer cloud version exists. Review the conflict before choosing which version to keep.",
  ) {
    super(message);
    this.name = "SyncConflictError";
  }
}

function parsePayload(payload: string): JsonRecord {
  const parsed: unknown = JSON.parse(payload);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("The queued change is malformed.");
  return parsed as JsonRecord;
}

function asError(error: DbError): Error | null {
  return error ? new Error(error.message) : null;
}

async function writeVersioned(
  row: JsonRecord,
  updatedAt: string,
  read: () => Promise<ReadResult>,
  insert: () => Promise<WriteResult>,
  update: (version: number) => Promise<WriteResult>,
): Promise<void> {
  const existing = await read();
  const readError = asError(existing.error);
  if (readError) throw readError;
  if (existing.data) {
    const serverTime = Date.parse(existing.data.updated_at);
    const clientTime = Date.parse(updatedAt);
    if (
      Number.isFinite(serverTime) &&
      Number.isFinite(clientTime) &&
      serverTime > clientTime
    )
      throw new SyncConflictError();
    if (serverTime === clientTime) return;
    const result = await update(existing.data.version);
    const updateError = asError(result.error);
    if (updateError) throw updateError;
    if (!result.data)
      throw new SyncConflictError(
        "Another device updated this record during synchronization.",
      );
    return;
  }
  const result = await insert();
  const insertError = asError(result.error);
  if (insertError) throw insertError;
  if (!result.data) throw new Error("The server did not confirm the write.");
  void row;
}

function mutationOrder(type: PendingMutation["type"]): number {
  if (type === "profile.update") return 0;
  if (type === "pillar.upsert") return 1;
  if (
    type === "goal.upsert" ||
    type === "goal.archive" ||
    type === "milestone.upsert"
  )
    return 2;
  if (type === "plan.create" || type === "plan.reflection") return 3;
  if (type.startsWith("task."))
    return type === "task.create" ||
      type === "task.update" ||
      type === "task.reschedule"
      ? 4
      : 5;
  if (type === "habit.upsert" || type === "habit.log") return 6;
  return 7;
}

async function syncProfile(userId: string, value: JsonRecord) {
  const profile = value as unknown as PlannerProfile;
  if (profile.userId !== userId)
    throw new Error("The profile owner does not match the signed-in user.");
  const row = {
    user_id: userId,
    level: profile.developmentLevel,
    available_minutes: profile.availableMinutesWorkday,
    available_minutes_weekday: profile.availableMinutesWorkday,
    available_minutes_weekend: profile.availableMinutesWeekend,
    timezone: profile.timezone,
    updated_at: profile.updatedAt,
  };
  await writeVersioned(
    row,
    profile.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("profiles")
        .select("id,updated_at,version")
        .eq("user_id", userId)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("profiles")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data, error } = await supabase!
        .from("profiles")
        .update(row)
        .eq("user_id", userId)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function syncPillar(userId: string, value: JsonRecord) {
  const pillar = value as unknown as PillarRecord;
  if (pillar.userId !== userId)
    throw new Error("The pillar owner does not match the signed-in user.");
  const row = {
    id: pillar.id,
    user_id: userId,
    slug: pillar.slug,
    name: pillar.name,
    sort_order: pillar.sortOrder,
    enabled: pillar.enabled,
    updated_at: pillar.updatedAt,
  };
  await writeVersioned(
    row,
    pillar.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("life_pillars")
        .select("id,updated_at,version")
        .eq("user_id", userId)
        .eq("slug", pillar.slug)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("life_pillars")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data: existing } = await supabase!
        .from("life_pillars")
        .select("id")
        .eq("user_id", userId)
        .eq("slug", pillar.slug)
        .maybeSingle();
      if (!existing) return { data: null, error: null };
      const { data, error } = await supabase!
        .from("life_pillars")
        .update({ ...row, version })
        .eq("id", existing.id)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function syncGoal(userId: string, value: JsonRecord) {
  const goal = value as unknown as Goal;
  if (goal.userId !== userId)
    throw new Error("The goal owner does not match the signed-in user.");
  const row = {
    id: goal.id,
    user_id: userId,
    pillar_id: goal.pillarId,
    title: goal.title,
    description: goal.description,
    status: goal.status,
    priority: goal.priority,
    target_date: goal.targetDate,
    target_value: goal.targetValue,
    progress_value: goal.progressValue,
    target_unit: goal.targetUnit,
    next_action: goal.nextAction,
    next_action_minutes: goal.nextActionMinutes,
    notes: goal.notes,
    updated_at: goal.updatedAt,
  };
  await writeVersioned(
    row,
    goal.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("goals")
        .select("id,updated_at,version")
        .eq("id", goal.id)
        .eq("user_id", userId)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("goals")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data, error } = await supabase!
        .from("goals")
        .update({ ...row, version })
        .eq("id", goal.id)
        .eq("user_id", userId)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function syncMilestone(userId: string, value: JsonRecord) {
  const item = value as unknown as Milestone;
  if (item.userId !== userId)
    throw new Error("The milestone owner does not match the signed-in user.");
  const row = {
    id: item.id,
    user_id: userId,
    goal_id: item.goalId,
    title: item.title,
    description: item.description,
    target_date: item.targetDate,
    status: item.status,
    completed_at: item.completedAt,
    updated_at: item.updatedAt,
  };
  await writeVersioned(
    row,
    item.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("milestones")
        .select("id,updated_at,version")
        .eq("id", item.id)
        .eq("user_id", userId)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("milestones")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data, error } = await supabase!
        .from("milestones")
        .update({ ...row, version })
        .eq("id", item.id)
        .eq("user_id", userId)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function syncPlan(userId: string, value: JsonRecord) {
  const plan = value as unknown as DailyPlan;
  if (plan.userId !== userId)
    throw new Error("The plan owner does not match the signed-in user.");
  const row = {
    id: plan.id,
    user_id: userId,
    local_date: plan.localDate,
    timezone: plan.timezone,
    available_minutes: plan.availableMinutes,
    reflection: plan.reflection,
    created_at: plan.createdAt,
    updated_at: plan.updatedAt,
  };
  await writeVersioned(
    row,
    plan.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("daily_plans")
        .select("id,updated_at,version")
        .eq("user_id", userId)
        .eq("local_date", plan.localDate)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("daily_plans")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data: existing } = await supabase!
        .from("daily_plans")
        .select("id")
        .eq("user_id", userId)
        .eq("local_date", plan.localDate)
        .maybeSingle();
      if (!existing) return { data: null, error: null };
      const { data, error } = await supabase!
        .from("daily_plans")
        .update({ ...row, version })
        .eq("id", existing.id)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function syncTask(
  userId: string,
  value: JsonRecord,
  eventType?: TaskEventType,
) {
  const task = value as unknown as DailyMission;
  if (task.userId !== userId)
    throw new Error("The task owner does not match the signed-in user.");
  const row = {
    id: task.id,
    user_id: userId,
    plan_id: task.planId,
    goal_id: task.goalId,
    milestone_id: task.milestoneId,
    template_id: task.templateId,
    title: task.title,
    description: task.description,
    pillar: task.pillar,
    estimated_minutes: task.estimatedMinutes,
    difficulty: task.difficulty,
    scheduled_date: task.scheduledDate,
    status: task.status,
    completed_at: task.completedAt,
    source: task.source,
    manually_edited: task.manuallyEdited,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
  };
  await writeVersioned(
    row,
    task.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("tasks")
        .select("id,updated_at,version")
        .eq("id", task.id)
        .eq("user_id", userId)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("tasks")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data, error } = await supabase!
        .from("tasks")
        .update({ ...row, version })
        .eq("id", task.id)
        .eq("user_id", userId)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
  if (eventType) {
    const event = {
      user_id: userId,
      task_id: task.id,
      idempotency_key: `${task.id}:${task.scheduledDate}:${eventType}`,
      local_date: task.scheduledDate,
      event_type: eventType,
      occurred_at: task.completedAt ?? new Date().toISOString(),
    };
    const { error } = await supabase!
      .from("task_logs")
      .upsert(event, { onConflict: "user_id,idempotency_key" });
    if (error) throw new Error(error.message);
  }
}

async function syncHabit(userId: string, value: JsonRecord) {
  const habit = value as unknown as Habit;
  if (habit.userId !== userId)
    throw new Error("The habit owner does not match the signed-in user.");
  const row = {
    id: habit.id,
    user_id: userId,
    pillar_id: habit.pillarId,
    title: habit.title,
    target_per_week: habit.targetPerWeek,
    scheduled_days: habit.scheduledDays,
    active: habit.active,
    created_at: habit.createdAt,
    updated_at: habit.updatedAt,
  };
  await writeVersioned(
    row,
    habit.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("habits")
        .select("id,updated_at,version")
        .eq("id", habit.id)
        .eq("user_id", userId)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("habits")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data, error } = await supabase!
        .from("habits")
        .update({ ...row, version })
        .eq("id", habit.id)
        .eq("user_id", userId)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function syncHabitLog(userId: string, value: JsonRecord) {
  const log = value as unknown as HabitLog;
  if (log.userId !== userId)
    throw new Error("The habit log owner does not match the signed-in user.");
  const row = {
    idempotency_key: log.idempotencyKey,
    user_id: userId,
    habit_id: log.habitId,
    local_date: log.localDate,
    completed_at: log.completedAt,
    reflection: log.reflection,
  };
  const { error } = await supabase!
    .from("habit_logs")
    .upsert(row, { onConflict: "idempotency_key" });
  if (error) throw new Error(error.message);
}

async function syncReview(userId: string, value: JsonRecord) {
  const review = value as unknown as WeeklyReview;
  if (review.userId !== userId)
    throw new Error("The review owner does not match the signed-in user.");
  const row = {
    id: review.id,
    user_id: userId,
    week_start: review.weekStart,
    completion_rate: review.completionRate,
    completed_count: review.completedCount,
    eligible_count: review.eligibleCount,
    missed_count: review.missedCount,
    most_consistent_pillar: review.mostConsistentPillar,
    least_active_pillar: review.leastActivePillar,
    goals_moved: review.goalsMoved,
    obstacles: review.obstacles,
    recommendations: review.recommendations,
    next_week_focus: review.nextWeekFocus,
    generated_at: review.generatedAt,
    created_at: review.generatedAt,
    updated_at: review.updatedAt,
  };
  await writeVersioned(
    row,
    review.updatedAt,
    async () => {
      const { data, error } = await supabase!
        .from("weekly_reviews")
        .select("id,updated_at,version")
        .eq("user_id", userId)
        .eq("week_start", review.weekStart)
        .maybeSingle();
      return { data: data as VersionStamp | null, error };
    },
    async () => {
      const { data, error } = await supabase!
        .from("weekly_reviews")
        .insert(row)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
    async (version) => {
      const { data: existing } = await supabase!
        .from("weekly_reviews")
        .select("id")
        .eq("user_id", userId)
        .eq("week_start", review.weekStart)
        .maybeSingle();
      if (!existing) return { data: null, error: null };
      const { data, error } = await supabase!
        .from("weekly_reviews")
        .update({ ...row, version })
        .eq("id", existing.id)
        .eq("version", version)
        .select("id")
        .maybeSingle();
      return { data, error };
    },
  );
}

async function applyMutation(
  userId: string,
  mutation: PendingMutation,
): Promise<void> {
  const value = parsePayload(mutation.payload);
  if (value.userId !== userId)
    throw new Error("A queued change belongs to another account.");
  if (mutation.type === "profile.update") return syncProfile(userId, value);
  if (mutation.type === "pillar.upsert") return syncPillar(userId, value);
  if (mutation.type === "goal.upsert" || mutation.type === "goal.archive")
    return syncGoal(userId, value);
  if (mutation.type === "milestone.upsert") return syncMilestone(userId, value);
  if (mutation.type === "plan.create" || mutation.type === "plan.reflection")
    return syncPlan(userId, value);
  if (
    mutation.type === "task.create" ||
    mutation.type === "task.update" ||
    mutation.type === "task.reschedule"
  )
    return syncTask(userId, value);
  if (mutation.type === "task.complete")
    return syncTask(userId, value, "completed");
  if (mutation.type === "task.skip") return syncTask(userId, value, "skipped");
  if (mutation.type === "habit.upsert") return syncHabit(userId, value);
  if (mutation.type === "habit.log") return syncHabitLog(userId, value);
  if (mutation.type === "weekly_review.upsert")
    return syncReview(userId, value);
  throw new Error(`Unsupported queued mutation: ${mutation.type}`);
}

function orderMutations(items: PendingMutation[]) {
  return items.sort(
    (a, b) =>
      mutationOrder(a.type) - mutationOrder(b.type) ||
      a.createdAt.localeCompare(b.createdAt),
  );
}

export async function getSyncSummary(userId: string) {
  const items = await localDb.pendingMutations
    .where("userId")
    .equals(userId)
    .toArray();
  return {
    pending: items.filter((item) => item.status === "pending").length,
    failed: items.filter((item) => item.status === "failed").length,
    conflicts: items.filter((item) => item.status === "conflict").length,
    conflictItems: items.filter((item) => item.status === "conflict"),
  };
}

let activeSync: Promise<{
  synced: number;
  remaining: number;
  conflicts: number;
}> | null = null;

export async function syncOutbox(
  userId: string,
): Promise<{ synced: number; remaining: number; conflicts: number }> {
  if (activeSync) return activeSync;
  activeSync = (async () => {
    const setState = useSyncStore.getState().setSyncState;
    if (!supabase) throw new Error("Supabase is not configured.");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setState({
        phase: "offline",
        message: "Offline changes are saved on this device.",
      });
      const summary = await getSyncSummary(userId);
      return {
        synced: 0,
        remaining: summary.pending + summary.failed,
        conflicts: summary.conflicts,
      };
    }
    setState({ phase: "syncing", message: "Syncing saved changes…" });
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.id !== userId)
      throw new Error("Sign in again to sync this account's changes.");
    let synced = 0;
    const queue = orderMutations(
      (
        await localDb.pendingMutations.where("userId").equals(userId).toArray()
      ).filter((item) => item.status !== "conflict"),
    );
    for (const mutation of queue) {
      try {
        await applyMutation(userId, mutation);
        await localDb.pendingMutations.delete(mutation.idempotencyKey);
        synced += 1;
      } catch (reason) {
        const conflict = reason instanceof SyncConflictError;
        await localDb.pendingMutations.update(mutation.idempotencyKey, {
          status: conflict ? "conflict" : "failed",
          lastError:
            reason instanceof Error
              ? reason.message
              : "Unknown synchronization error.",
        });
        if (
          conflict ||
          (reason instanceof Error &&
            /fetch|network|timeout/i.test(reason.message))
        )
          break;
      }
    }
    const summary = await getSyncSummary(userId);
    const remaining = summary.pending + summary.failed;
    setState({
      phase: summary.failed ? "error" : summary.conflicts ? "error" : "synced",
      pending: summary.pending,
      failed: summary.failed,
      conflicts: summary.conflicts,
      lastSyncedAt: synced
        ? new Date().toISOString()
        : useSyncStore.getState().lastSyncedAt,
      message: summary.conflicts
        ? "A newer cloud change needs your review."
        : summary.failed
          ? "Some changes could not sync. Retry when you are online."
          : synced
            ? "Changes synchronized."
            : "Everything is up to date.",
    });
    return { synced, remaining, conflicts: summary.conflicts };
  })().finally(() => {
    activeSync = null;
  });
  return activeSync;
}

async function localRecordForMutation(
  userId: string,
  mutation: PendingMutation,
): Promise<JsonRecord | undefined> {
  if (mutation.type === "profile.update")
    return (await localDb.plannerProfiles.get(userId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type === "pillar.upsert")
    return (await localDb.pillars.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type === "goal.upsert" || mutation.type === "goal.archive")
    return (await localDb.goals.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type === "milestone.upsert")
    return (await localDb.milestones.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type === "plan.create" || mutation.type === "plan.reflection")
    return (await localDb.dailyPlans.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type.startsWith("task."))
    return (await localDb.tasks.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type === "habit.upsert")
    return (await localDb.habits.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  if (mutation.type === "weekly_review.upsert")
    return (await localDb.weeklyReviews.get(mutation.entityId)) as unknown as
      | JsonRecord
      | undefined;
  return undefined;
}

async function updateLocalRecord(
  userId: string,
  mutation: PendingMutation,
  row: JsonRecord | undefined,
) {
  if (!row) return;
  if (mutation.type === "profile.update")
    await localDb.plannerProfiles.put(row as unknown as PlannerProfile);
  else if (mutation.type === "pillar.upsert")
    await localDb.pillars.put(row as unknown as PillarRecord);
  else if (mutation.type === "goal.upsert" || mutation.type === "goal.archive")
    await localDb.goals.put(row as unknown as Goal);
  else if (mutation.type === "milestone.upsert")
    await localDb.milestones.put(row as unknown as Milestone);
  else if (
    mutation.type === "plan.create" ||
    mutation.type === "plan.reflection"
  )
    await localDb.dailyPlans.put(row as unknown as DailyPlan);
  else if (mutation.type.startsWith("task."))
    await localDb.tasks.put(row as unknown as DailyMission);
  else if (mutation.type === "habit.upsert")
    await localDb.habits.put(row as unknown as Habit);
  else if (mutation.type === "weekly_review.upsert")
    await localDb.weeklyReviews.put(row as unknown as WeeklyReview);
  void userId;
}

export async function resolveSyncConflict(
  userId: string,
  idempotencyKey: string,
  choice: "keep_local" | "keep_cloud",
): Promise<void> {
  const mutation = await localDb.pendingMutations.get(idempotencyKey);
  if (!mutation || mutation.userId !== userId || mutation.status !== "conflict")
    throw new Error("This conflict is no longer available.");
  if (choice === "keep_local") {
    const local = await localRecordForMutation(userId, mutation);
    if (!local) throw new Error("The local version is no longer available.");
    const updatedAt = new Date().toISOString();
    const next = { ...local, updatedAt };
    await updateLocalRecord(userId, mutation, next);
    await localDb.pendingMutations.update(idempotencyKey, {
      payload: JSON.stringify(next),
      createdAt: updatedAt,
      status: "pending",
      lastError: undefined,
    });
    return;
  }

  const client = supabase as unknown as SupabaseClient<Database>;
  const payload = parsePayload(mutation.payload);
  let cloud: JsonRecord | null = null;
  if (mutation.type === "profile.update") {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (mutation.type === "pillar.upsert") {
    const { data, error } = await client
      .from("life_pillars")
      .select("*")
      .eq("user_id", userId)
      .eq("slug", String(payload.slug))
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (
    mutation.type === "goal.upsert" ||
    mutation.type === "goal.archive"
  ) {
    const { data, error } = await client
      .from("goals")
      .select("*")
      .eq("id", mutation.entityId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (mutation.type === "milestone.upsert") {
    const { data, error } = await client
      .from("milestones")
      .select("*")
      .eq("id", mutation.entityId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (
    mutation.type === "plan.create" ||
    mutation.type === "plan.reflection"
  ) {
    const { data, error } = await client
      .from("daily_plans")
      .select("*")
      .eq("user_id", userId)
      .eq("local_date", String(payload.localDate))
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (mutation.type.startsWith("task.")) {
    const { data, error } = await client
      .from("tasks")
      .select("*")
      .eq("id", mutation.entityId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (mutation.type === "habit.upsert") {
    const { data, error } = await client
      .from("habits")
      .select("*")
      .eq("id", mutation.entityId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  } else if (mutation.type === "weekly_review.upsert") {
    const { data, error } = await client
      .from("weekly_reviews")
      .select("*")
      .eq("user_id", userId)
      .eq("week_start", String(payload.weekStart))
      .maybeSingle();
    if (error) throw new Error(error.message);
    cloud = data as unknown as JsonRecord | null;
  }

  if (cloud) {
    let local: JsonRecord;
    if (mutation.type === "profile.update")
      local = {
        userId,
        developmentLevel: cloud.level,
        availableMinutesWorkday: cloud.available_minutes_weekday,
        availableMinutesWeekend: cloud.available_minutes_weekend,
        timezone: cloud.timezone,
        updatedAt: cloud.updated_at,
      };
    else if (mutation.type === "pillar.upsert")
      local = {
        id: cloud.id,
        userId,
        slug: cloud.slug,
        name: cloud.name,
        sortOrder: cloud.sort_order,
        enabled: cloud.enabled,
        createdAt: cloud.created_at,
        updatedAt: cloud.updated_at,
      };
    else if (
      mutation.type === "goal.upsert" ||
      mutation.type === "goal.archive"
    )
      local = {
        id: cloud.id,
        userId,
        pillarId: cloud.pillar_id,
        title: cloud.title,
        description: cloud.description,
        status: cloud.status,
        priority: cloud.priority,
        targetDate: cloud.target_date,
        targetValue: cloud.target_value,
        progressValue: cloud.progress_value,
        targetUnit: cloud.target_unit,
        nextAction: cloud.next_action,
        nextActionMinutes: cloud.next_action_minutes,
        notes: cloud.notes,
        createdAt: cloud.created_at,
        updatedAt: cloud.updated_at,
      };
    else if (mutation.type === "milestone.upsert")
      local = {
        id: cloud.id,
        userId,
        goalId: cloud.goal_id,
        title: cloud.title,
        description: cloud.description,
        targetDate: cloud.target_date,
        status: cloud.status,
        completedAt: cloud.completed_at,
        createdAt: cloud.created_at,
        updatedAt: cloud.updated_at,
      };
    else if (
      mutation.type === "plan.create" ||
      mutation.type === "plan.reflection"
    )
      local = {
        id: cloud.id,
        userId,
        localDate: cloud.local_date,
        timezone: cloud.timezone,
        availableMinutes: cloud.available_minutes,
        reflection: cloud.reflection,
        createdAt: cloud.created_at,
        updatedAt: cloud.updated_at,
      };
    else if (mutation.type.startsWith("task."))
      local = {
        id: cloud.id,
        userId,
        planId: cloud.plan_id,
        goalId: cloud.goal_id,
        milestoneId: cloud.milestone_id,
        templateId: cloud.template_id,
        title: cloud.title,
        description: cloud.description,
        pillar: cloud.pillar,
        estimatedMinutes: cloud.estimated_minutes,
        difficulty: cloud.difficulty,
        scheduledDate: cloud.scheduled_date,
        status: cloud.status,
        completedAt: cloud.completed_at,
        source: cloud.source,
        manuallyEdited: cloud.manually_edited,
        createdAt: cloud.created_at,
        updatedAt: cloud.updated_at,
      };
    else if (mutation.type === "habit.upsert")
      local = {
        id: cloud.id,
        userId,
        pillarId: cloud.pillar_id,
        title: cloud.title,
        targetPerWeek: cloud.target_per_week,
        scheduledDays: cloud.scheduled_days,
        active: cloud.active,
        createdAt: cloud.created_at,
        updatedAt: cloud.updated_at,
      };
    else
      local = {
        id: cloud.id,
        userId,
        weekStart: cloud.week_start,
        completionRate: cloud.completion_rate,
        completedCount: cloud.completed_count,
        eligibleCount: cloud.eligible_count,
        missedCount: cloud.missed_count,
        mostConsistentPillar: cloud.most_consistent_pillar,
        leastActivePillar: cloud.least_active_pillar,
        goalsMoved: cloud.goals_moved,
        obstacles: cloud.obstacles,
        recommendations: cloud.recommendations,
        nextWeekFocus: cloud.next_week_focus,
        generatedAt: cloud.generated_at,
        updatedAt: cloud.updated_at,
      };
    await updateLocalRecord(userId, mutation, local);
  }
  await localDb.pendingMutations.delete(idempotencyKey);
}
