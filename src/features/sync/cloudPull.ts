import { supabase } from "../../lib/supabase";
import { localDb } from "../daily-planner/database";
import type { DailyMission, PlannerProfile } from "../daily-planner/types";
import type { PillarRecord, WeeklyReview } from "../goals/model";

export async function pullCloudData(userId: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");

  const profile = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (profile.error) throw new Error(profile.error.message);
  if (profile.data) {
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
  const cloudPillarIdToLocalId = new Map<string, string>();
  for (const row of pillars.data ?? []) {
    const matches = await localDb.pillars
      .where("[userId+slug]")
      .equals([userId, row.slug])
      .toArray();
    const canonicalId = matches[0]?.id ?? row.id;
    for (const duplicate of matches) {
      if (duplicate.id !== canonicalId) await localDb.pillars.delete(duplicate.id);
    }
    cloudPillarIdToLocalId.set(row.id, canonicalId);
    await localDb.pillars.put({
      id: canonicalId,
      userId,
      slug: row.slug,
      name: row.name as PillarRecord["name"],
      sortOrder: row.sort_order,
      enabled: row.enabled,
      createdAt: matches[0]?.createdAt ?? row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const goals = await supabase.from("goals").select("*").eq("user_id", userId);
  if (goals.error) throw new Error(goals.error.message);
  for (const row of goals.data ?? []) {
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
    await localDb.habits.put({
      id: row.id,
      userId,
      pillarId: row.pillar_id,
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
