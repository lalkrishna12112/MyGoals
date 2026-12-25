import { supabase } from "../../lib/supabase";
import { localDb } from "../daily-planner/database";
import type { DailyMission, PlannerProfile } from "../daily-planner/types";
import type { PillarRecord, WeeklyReview } from "../goals/model";
import { cacheCloudPillars } from "../goals/repository";

const activePulls = new Map<string, Promise<void>>();

export function pullCloudData(userId: string): Promise<void> {
  const active = activePulls.get(userId);
  if (active) return active;
  const pull = pullCloudDataOnce(userId).finally(() => {
    if (activePulls.get(userId) === pull) activePulls.delete(userId);
  });
  activePulls.set(userId, pull);
  return pull;
}

async function pullCloudDataOnce(userId: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");

  // Protect unsynced local user edits from being overwritten by older cloud
  // rows when pullCloudData runs before syncOutbox.
  const pendingMutations = await localDb.pendingMutations
    .where("userId")
    .equals(userId)
    .toArray();
  const hasPendingProfile = pendingMutations.some(
    (m) => m.type === "profile.update",
  );
  const pendingGoalIds = new Set(
    pendingMutations
      .filter((m) => m.type === "goal.upsert" || m.type === "goal.archive")
      .map((m) => m.entityId),
  );
  const pendingMilestoneIds = new Set(
    pendingMutations
      .filter((m) => m.type === "milestone.upsert")
      .map((m) => m.entityId),
  );
  const pendingPlanIds = new Set(
    pendingMutations
      .filter((m) => m.type === "plan.create" || m.type === "plan.reflection")
      .map((m) => m.entityId),
  );
  const pendingTaskIds = new Set(
    pendingMutations
      .filter((m) => m.type.startsWith("task."))
      .map((m) => m.entityId),
  );
  const pendingHabitIds = new Set(
    pendingMutations
      .filter((m) => m.type === "habit.upsert")
      .map((m) => m.entityId),
  );
  const pendingHabitLogKeys = new Set(
    pendingMutations
      .filter((m) => m.type === "habit.log")
      .map((m) => m.entityId),
  );
  const pendingReviewIds = new Set(
    pendingMutations
      .filter((m) => m.type === "weekly_review.upsert")
      .map((m) => m.entityId),
  );
  const pendingFinancialIds = new Set(
    pendingMutations
      .filter(
        (m) =>
          m.type === "financial_entry.upsert" ||
          m.type === "financial_entry.delete",
      )
      .map((m) => m.entityId),
  );
  const pendingAssetIds = new Set(
    pendingMutations
      .filter((m) => m.type === "asset.upsert" || m.type === "asset.delete")
      .map((m) => m.entityId),
  );
  const pendingLiabilityIds = new Set(
    pendingMutations
      .filter(
        (m) => m.type === "liability.upsert" || m.type === "liability.delete",
      )
      .map((m) => m.entityId),
  );

  const profile = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (profile.error) throw new Error(profile.error.message);
  if (profile.data && !hasPendingProfile) {
    await localDb.plannerProfiles.put({
      userId,
      availableMinutesWorkday:
        profile.data.available_minutes_weekday ??
        profile.data.available_minutes,
      availableMinutesWeekend: profile.data.available_minutes_weekend,
      developmentLevel: profile.data
        .level as PlannerProfile["developmentLevel"],
      timezone: profile.data.timezone,
      updatedAt: profile.data.updated_at,
    });
  }

  const pillars = await supabase
    .from("life_pillars")
    .select("*")
    .eq("user_id", userId);
  if (pillars.error) throw new Error(pillars.error.message);
  const cloudPillars: PillarRecord[] = (pillars.data ?? []).map((row) => ({
    id: row.id,
    userId,
    slug: row.slug,
    name: row.name as PillarRecord["name"],
    sortOrder: row.sort_order,
    enabled: row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
  const cloudPillarIdToLocalId = await cacheCloudPillars(userId, cloudPillars);

  const goals = await supabase.from("goals").select("*").eq("user_id", userId);
  if (goals.error) throw new Error(goals.error.message);
  for (const row of goals.data ?? []) {
    if (pendingGoalIds.has(row.id)) continue;
    await localDb.goals.put({
      id: row.id,
      userId,
      pillarId: cloudPillarIdToLocalId.get(row.pillar_id) ?? row.pillar_id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      targetDate: row.target_date,
      targetValue: row.target_value,
      progressValue: row.progress_value,
      targetUnit: row.target_unit,
      nextAction: row.next_action,
      nextActionMinutes: row.next_action_minutes,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const milestones = await supabase
    .from("milestones")
    .select("*")
    .eq("user_id", userId);
  if (milestones.error) throw new Error(milestones.error.message);
  for (const row of milestones.data ?? []) {
    if (pendingMilestoneIds.has(row.id)) continue;
    await localDb.milestones.put({
      id: row.id,
      userId,
      goalId: row.goal_id,
      title: row.title,
      description: row.description,
      targetDate: row.target_date,
      status: row.status,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const plans = await supabase
    .from("daily_plans")
    .select("*")
    .eq("user_id", userId);
  if (plans.error) throw new Error(plans.error.message);
  for (const row of plans.data ?? []) {
    if (pendingPlanIds.has(row.id)) continue;
    const existingByDate = await localDb.dailyPlans
      .where("[userId+localDate]")
      .equals([userId, row.local_date])
      .first();
    if (
      existingByDate &&
      (pendingPlanIds.has(existingByDate.id) || existingByDate.id !== row.id)
    ) {
      continue;
    }
    await localDb.dailyPlans.put({
      id: row.id,
      userId,
      localDate: row.local_date,
      timezone: row.timezone,
      availableMinutes: row.available_minutes,
      reflection: row.reflection,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const tasks = await supabase.from("tasks").select("*").eq("user_id", userId);
  if (tasks.error) throw new Error(tasks.error.message);
  for (const row of tasks.data ?? []) {
    if (pendingTaskIds.has(row.id)) continue;
    await localDb.tasks.put({
      id: row.id,
      userId,
      planId: row.plan_id,
      goalId: row.goal_id,
      milestoneId: row.milestone_id,
      templateId: row.template_id,
      title: row.title,
      description: row.description,
      pillar: row.pillar as DailyMission["pillar"],
      estimatedMinutes: row.estimated_minutes,
      difficulty: row.difficulty as DailyMission["difficulty"],
      scheduledDate: row.scheduled_date,
      status: row.status,
      completedAt: row.completed_at,
      source: row.source as DailyMission["source"],
      manuallyEdited: row.manually_edited,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const habits = await supabase
    .from("habits")
    .select("*")
    .eq("user_id", userId);
  if (habits.error) throw new Error(habits.error.message);
  for (const row of habits.data ?? []) {
    if (pendingHabitIds.has(row.id)) continue;
    await localDb.habits.put({
      id: row.id,
      userId,
      pillarId: cloudPillarIdToLocalId.get(row.pillar_id) ?? row.pillar_id,
      title: row.title,
      targetPerWeek: row.target_per_week,
      scheduledDays: row.scheduled_days,
      active: row.active,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const habitLogs = await supabase
    .from("habit_logs")
    .select("*")
    .eq("user_id", userId);
  if (habitLogs.error) throw new Error(habitLogs.error.message);
  for (const row of habitLogs.data ?? []) {
    if (pendingHabitLogKeys.has(row.idempotency_key)) continue;
    await localDb.habitLogs.put({
      idempotencyKey: row.idempotency_key,
      userId,
      habitId: row.habit_id,
      localDate: row.local_date,
      completedAt: row.completed_at,
      reflection: row.reflection,
    });
  }

  const reviews = await supabase
    .from("weekly_reviews")
    .select("*")
    .eq("user_id", userId);
  if (reviews.error) throw new Error(reviews.error.message);
  for (const row of reviews.data ?? []) {
    if (pendingReviewIds.has(row.id)) continue;
    const existingByWeek = await localDb.weeklyReviews
      .where("[userId+weekStart]")
      .equals([userId, row.week_start])
      .first();
    if (
      existingByWeek &&
      (pendingReviewIds.has(existingByWeek.id) ||
        existingByWeek.id !== row.id)
    ) {
      continue;
    }
    await localDb.weeklyReviews.put({
      id: row.id,
      userId,
      weekStart: row.week_start,
      completionRate: row.completion_rate,
      completedCount: row.completed_count,
      eligibleCount: row.eligible_count,
      missedCount: row.missed_count,
      mostConsistentPillar:
        row.most_consistent_pillar as WeeklyReview["mostConsistentPillar"],
      leastActivePillar:
        row.least_active_pillar as WeeklyReview["leastActivePillar"],
      goalsMoved: row.goals_moved,
      obstacles: row.obstacles,
      recommendations:
        row.recommendations as unknown as WeeklyReview["recommendations"],
      nextWeekFocus: row.next_week_focus,
      generatedAt: row.generated_at,
      updatedAt: row.updated_at,
    });
  }

  const entries = await supabase
    .from("financial_entries")
    .select("*")
    .eq("user_id", userId);
  if (entries.error) throw new Error(entries.error.message);
  for (const row of entries.data ?? []) {
    if (pendingFinancialIds.has(row.id)) continue;
    await localDb.financialEntries.put({
      id: row.id,
      userId,
      entryType: row.entry_type,
      amount: Number(row.amount),
      currency: row.currency,
      category: row.category,
      description: row.description,
      occurredOn: row.occurred_on,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const assets = await supabase
    .from("assets")
    .select("*")
    .eq("user_id", userId);
  if (assets.error) throw new Error(assets.error.message);
  for (const row of assets.data ?? []) {
    if (pendingAssetIds.has(row.id)) continue;
    const valuations = await supabase
      .from("asset_valuations")
      .select("*")
      .eq("asset_id", row.id)
      .eq("user_id", userId);
    if (valuations.error) throw new Error(valuations.error.message);
    const latest = (valuations.data ?? []).sort((a, b) =>
      b.valued_on.localeCompare(a.valued_on),
    )[0];
    await localDb.assets.put({
      id: row.id,
      userId,
      name: row.name,
      assetType: row.asset_type,
      currency: latest?.currency ?? row.currency,
      notes: row.notes,
      currentValue: latest ? Number(latest.value) : 0,
      valuedOn: latest?.valued_on ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const liabilities = await supabase
    .from("liabilities")
    .select("*")
    .eq("user_id", userId);
  if (liabilities.error) throw new Error(liabilities.error.message);
  for (const row of liabilities.data ?? []) {
    if (pendingLiabilityIds.has(row.id)) continue;
    const balances = await supabase
      .from("liability_balances")
      .select("*")
      .eq("liability_id", row.id)
      .eq("user_id", userId);
    if (balances.error) throw new Error(balances.error.message);
    const latest = (balances.data ?? []).sort((a, b) =>
      b.valued_on.localeCompare(a.valued_on),
    )[0];
    await localDb.liabilities.put({
      id: row.id,
      userId,
      name: row.name,
      liabilityType: row.liability_type,
      currency: latest?.currency ?? row.currency,
      notes: row.notes,
      currentBalance: latest ? Number(latest.balance) : 0,
      valuedOn: latest?.valued_on ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
}
