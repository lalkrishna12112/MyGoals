import type { Transaction } from "dexie";
import type { Habit, Goal, PillarRecord } from "./model";
import type { PendingMutation } from "../daily-planner/types";

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

const compareStrings = (a: unknown, b: unknown): number =>
  asString(a).localeCompare(asString(b));

/**
 * Consolidate legacy duplicate (userId, slug) records without dropping linked
 * user data. The caller must include pillars, goals, habits, and
 * pendingMutations in the read-write transaction.
 */
export async function reconcilePillarDuplicates(
  transaction: Transaction,
  userId: string,
): Promise<Map<string, PillarRecord>> {
  const pillarsTable = transaction.table<PillarRecord, string>("pillars");
  const goalsTable = transaction.table<Goal, string>("goals");
  const habitsTable = transaction.table<Habit, string>("habits");
  const mutationsTable = transaction.table<PendingMutation, string>(
    "pendingMutations",
  );

  const [pillars, goals, habits, mutations] = await Promise.all([
    pillarsTable.where("userId").equals(userId).toArray(),
    goalsTable.where("userId").equals(userId).toArray(),
    habitsTable.where("userId").equals(userId).toArray(),
    mutationsTable.where("userId").equals(userId).toArray(),
  ]);
  const groups = new Map<string, PillarRecord[]>();
  for (const pillar of pillars) {
    const slug = asString(pillar.slug);
    if (!slug) continue;
    const group = groups.get(slug) ?? [];
    group.push(pillar);
    groups.set(slug, group);
  }

  const idRemap = new Map<string, string>();
  const canonicalBySlug = new Map<string, PillarRecord>();
  const duplicateSlugs = new Set<string>();
  const duplicates: string[] = [];
  const updatedGoals = new Map<string, Goal>();
  const updatedHabits = new Map<string, Habit>();
  const updatedMutations = new Map<string, PendingMutation>();

  for (const [slug, group] of groups) {
    const referenceCount = (id: string) =>
      goals.filter((goal) => goal.pillarId === id).length +
      habits.filter((habit) => habit.pillarId === id).length;
    const canonical = [...group].sort(
      (a, b) =>
        referenceCount(b.id) - referenceCount(a.id) ||
        compareStrings(a.createdAt, b.createdAt) ||
        compareStrings(a.id, b.id),
    )[0]!;
    const newest = [...group].sort(
      (a, b) =>
        compareStrings(b.updatedAt, a.updatedAt) || compareStrings(a.id, b.id),
    )[0]!;
    const createdDates = group
      .map((pillar) => asString(pillar.createdAt))
      .filter(Boolean)
      .sort();
    const updatedDates = group
      .map((pillar) => asString(pillar.updatedAt))
      .filter(Boolean)
      .sort();
    const fallbackTimestamp = new Date().toISOString();
    const merged: PillarRecord = {
      ...newest,
      id: canonical.id,
      userId,
      slug,
      createdAt: createdDates[0] ?? fallbackTimestamp,
      updatedAt: updatedDates.at(-1) ?? createdDates[0] ?? fallbackTimestamp,
    };
    canonicalBySlug.set(slug, merged);
    if (group.length > 1) duplicateSlugs.add(slug);

    for (const duplicate of group) {
      if (duplicate.id === canonical.id) continue;
      idRemap.set(duplicate.id, canonical.id);
      duplicates.push(duplicate.id);
    }

    if (
      group.length > 1 ||
      canonical.id !== newest.id ||
      asString(canonical.createdAt) === "" ||
      asString(canonical.updatedAt) === ""
    )
      await pillarsTable.put(merged);
  }

  if (idRemap.size > 0) {
    for (const goal of goals) {
      const pillarId = idRemap.get(goal.pillarId);
      if (pillarId) updatedGoals.set(goal.id, { ...goal, pillarId });
    }
    for (const habit of habits) {
      const pillarId = idRemap.get(habit.pillarId);
      if (pillarId) updatedHabits.set(habit.id, { ...habit, pillarId });
    }

    for (const mutation of mutations) {
      let changed = false;
      let payload: unknown;
      try {
        payload = JSON.parse(mutation.payload);
      } catch {
        continue;
      }
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        continue;
      const record = payload as Record<string, unknown>;
      if (mutation.type === "pillar.upsert" && typeof record.id === "string") {
        const slug = typeof record.slug === "string" ? record.slug : "";
        const canonical = duplicateSlugs.has(slug)
          ? canonicalBySlug.get(slug)
          : undefined;
        const canonicalId = canonical?.id ?? idRemap.get(record.id);
        if (canonicalId) {
          if (canonical) payload = canonical;
          updatedMutations.set(mutation.idempotencyKey, {
            ...mutation,
            entityId: canonicalId,
            payload: JSON.stringify(payload),
          });
          continue;
        }
      }
      if (typeof record.pillarId === "string") {
        const canonicalId = idRemap.get(record.pillarId);
        if (canonicalId) {
          record.pillarId = canonicalId;
          changed = true;
        }
      }
      if (changed)
        updatedMutations.set(mutation.idempotencyKey, {
          ...mutation,
          payload: JSON.stringify(payload),
        });
    }

    if (updatedGoals.size) await goalsTable.bulkPut([...updatedGoals.values()]);
    if (updatedHabits.size)
      await habitsTable.bulkPut([...updatedHabits.values()]);
    if (updatedMutations.size)
      await mutationsTable.bulkPut([...updatedMutations.values()]);
    if (duplicates.length) await pillarsTable.bulkDelete(duplicates);
  }

  return canonicalBySlug;
}

export async function reconcileAllPillarDuplicates(
  transaction: Transaction,
): Promise<void> {
  const pillars = await transaction
    .table<PillarRecord, string>("pillars")
    .toArray();
  const userIds = new Set(
    pillars
      .map((pillar) => pillar.userId)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  for (const userId of userIds)
    await reconcilePillarDuplicates(transaction, userId);
}
