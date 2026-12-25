import {
  LIFE_PILLARS,
  type LifePillar,
  type MissionCandidate,
} from "../daily-planner/types";
import { localDb } from "../daily-planner/database";
import type {
  Goal,
  GoalInput,
  GoalStatus,
  Milestone,
  MilestoneInput,
  MilestoneStatus,
  PillarRecord,
} from "./model";
import { GoalInputSchema, MilestoneInputSchema } from "./validation";
import { reconcilePillarDuplicates } from "./pillarIntegrity";

const nowIso = () => new Date().toISOString();
const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const slugFor = (name: LifePillar) => name.toLowerCase();
export const pillarSeedMutationKey = (userId: string, slug: string) =>
  `pillar.seed:${userId}:${slug}`;

const activePillarLoads = new Map<string, Promise<PillarRecord[]>>();

async function queue(
  userId: string,
  type: "pillar.upsert" | "goal.upsert" | "goal.archive" | "milestone.upsert",
  entityId: string,
  payload: unknown,
  idempotencyKey?: string,
) {
  const createdAt = nowIso();
  await localDb.pendingMutations.put({
    idempotencyKey: idempotencyKey ?? `${type}:${entityId}:${createdAt}`,
    userId,
    entityId,
    type,
    payload: JSON.stringify(payload),
    createdAt,
    status: "pending",
  });
}

export function listPillars(userId: string): Promise<PillarRecord[]> {
  const inFlight = activePillarLoads.get(userId);
  if (inFlight) return inFlight;
  const load = listPillarsOnce(userId).finally(() => {
    if (activePillarLoads.get(userId) === load)
      activePillarLoads.delete(userId);
  });
  activePillarLoads.set(userId, load);
  return load;
}

async function listPillarsOnce(userId: string): Promise<PillarRecord[]> {
  return localDb.transaction(
    "rw",
    localDb.pillars,
    localDb.goals,
    localDb.habits,
    localDb.pendingMutations,
    async (transaction) => {
      const bySlug = await reconcilePillarDuplicates(transaction, userId);
      const timestamp = nowIso();
      for (const [sortOrder, name] of LIFE_PILLARS.entries()) {
        const slug = slugFor(name);
        if (bySlug.has(slug)) continue;
        const pillar: PillarRecord = {
          id: makeId(),
          userId,
          slug,
          name,
          sortOrder,
          enabled: true,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        await localDb.pillars.put(pillar);
        await queue(
          userId,
          "pillar.upsert",
          pillar.id,
          pillar,
          pillarSeedMutationKey(userId, slug),
        );
        bySlug.set(slug, pillar);
      }
      return [...bySlug.values()].sort((a, b) => a.sortOrder - b.sortOrder);
    },
  );
}

/** Pull cloud pillars into the local cache using the user's (userId, slug) key. */
export async function cacheCloudPillars(
  userId: string,
  cloudPillars: PillarRecord[],
): Promise<Map<string, string>> {
  return localDb.transaction(
    "rw",
    localDb.pillars,
    localDb.goals,
    localDb.habits,
    localDb.pendingMutations,
    async (transaction) => {
      const bySlug = await reconcilePillarDuplicates(transaction, userId);
      const mutations = await localDb.pendingMutations
        .where("userId")
        .equals(userId)
        .toArray();
      const cloudIdToLocalId = new Map<string, string>();
      const referenceRemap = new Map<string, string>();
      const obsoleteSeedKeys: string[] = [];

      // Defensively collapse duplicate slugs within the incoming cloud payload,
      // keeping the newest record for each slug.
      const dedupedCloudBySlug = new Map<string, PillarRecord>();
      for (const row of cloudPillars) {
        const prev = dedupedCloudBySlug.get(row.slug);
        if (
          !prev ||
          row.updatedAt.localeCompare(prev.updatedAt) >= 0
        ) {
          dedupedCloudBySlug.set(row.slug, row);
        }
      }

      // Identify unsynced real user edits (non-seed pillar.upsert mutations) so
      // cloud pulls do not overwrite newer local user changes before syncOutbox.
      const newestUserEditBySlug = new Map<string, string>();
      for (const mutation of mutations) {
        if (mutation.type !== "pillar.upsert") continue;
        if (mutation.idempotencyKey.startsWith(`pillar.seed:${userId}:`))
          continue;
        let payload: unknown;
        try {
          payload = JSON.parse(mutation.payload);
        } catch {
          continue;
        }
        if (!payload || typeof payload !== "object" || Array.isArray(payload))
          continue;
        const record = payload as Record<string, unknown>;
        const slug = typeof record.slug === "string" ? record.slug : "";
        const updatedAt =
          typeof record.updatedAt === "string"
            ? record.updatedAt
            : mutation.createdAt;
        if (!slug) continue;
        const prev = newestUserEditBySlug.get(slug);
        if (!prev || updatedAt.localeCompare(prev) > 0)
          newestUserEditBySlug.set(slug, updatedAt);
      }

      for (const cloudPillar of dedupedCloudBySlug.values()) {
        const existing = bySlug.get(cloudPillar.slug);
        const idCollision = await localDb.pillars.get(cloudPillar.id);
        const canUseCloudId =
          !idCollision ||
          (idCollision.userId === userId &&
            idCollision.slug === cloudPillar.slug);
        const id = existing?.id ?? (canUseCloudId ? cloudPillar.id : makeId());

        // Supabase already owns this (user_id, slug) row, so remove any
        // auto-seed mutation to ensure defaults never overwrite cloud data.
        const seedKey = pillarSeedMutationKey(userId, cloudPillar.slug);
        if (mutations.some((m) => m.idempotencyKey === seedKey))
          obsoleteSeedKeys.push(seedKey);

        const localEditAt = newestUserEditBySlug.get(cloudPillar.slug);
        const keepLocalEdits =
          Boolean(existing && localEditAt) &&
          Date.parse(localEditAt!) > Date.parse(cloudPillar.updatedAt);

        const cached: PillarRecord = keepLocalEdits
          ? existing!
          : {
              ...cloudPillar,
              id,
              userId,
              createdAt: existing?.createdAt ?? cloudPillar.createdAt,
            };
        await localDb.pillars.put(cached);
        bySlug.set(cached.slug, cached);
        cloudIdToLocalId.set(cloudPillar.id, id);
        if (id !== cloudPillar.id && canUseCloudId)
          referenceRemap.set(cloudPillar.id, id);
      }

      if (obsoleteSeedKeys.length)
        await localDb.pendingMutations.bulkDelete(obsoleteSeedKeys);

      // Map any duplicate cloud IDs with the same slug to the chosen local ID.
      for (const cloudPillar of cloudPillars) {
        const local = bySlug.get(cloudPillar.slug);
        if (local && !cloudIdToLocalId.has(cloudPillar.id))
          cloudIdToLocalId.set(cloudPillar.id, local.id);
      }

      if (referenceRemap.size > 0) {
        const [goals, habits, remainingMutations] = await Promise.all([
          localDb.goals.where("userId").equals(userId).toArray(),
          localDb.habits.where("userId").equals(userId).toArray(),
          localDb.pendingMutations.where("userId").equals(userId).toArray(),
        ]);
        const updatedGoals = goals.flatMap((goal) => {
          const pillarId = referenceRemap.get(goal.pillarId);
          return pillarId ? [{ ...goal, pillarId }] : [];
        });
        const updatedHabits = habits.flatMap((habit) => {
          const pillarId = referenceRemap.get(habit.pillarId);
          return pillarId ? [{ ...habit, pillarId }] : [];
        });
        const updatedMutations = [];
        for (const mutation of remainingMutations) {
          let payload: unknown;
          try {
            payload = JSON.parse(mutation.payload);
          } catch {
            continue;
          }
          if (!payload || typeof payload !== "object" || Array.isArray(payload))
            continue;
          const record = payload as Record<string, unknown>;
          const remappedPillarId =
            typeof record.pillarId === "string"
              ? referenceRemap.get(record.pillarId)
              : undefined;
          let changed = false;
          let entityId = mutation.entityId;
          if (remappedPillarId) {
            record.pillarId = remappedPillarId;
            changed = true;
          }
          if (
            mutation.type === "pillar.upsert" &&
            typeof record.id === "string"
          ) {
            const localId = referenceRemap.get(record.id);
            if (localId) {
              const pillar = [...bySlug.values()].find(
                (candidate) => candidate.slug === record.slug,
              );
              if (pillar) payload = pillar;
              entityId = localId;
              changed = true;
            }
          }
          if (changed)
            updatedMutations.push({
              ...mutation,
              entityId,
              payload: JSON.stringify(payload),
            });
        }
        if (updatedGoals.length) await localDb.goals.bulkPut(updatedGoals);
        if (updatedHabits.length) await localDb.habits.bulkPut(updatedHabits);
        if (updatedMutations.length)
          await localDb.pendingMutations.bulkPut(updatedMutations);
      }
      return cloudIdToLocalId;
    },
  );
}

export async function setPillarEnabled(
  userId: string,
  pillarId: string,
  enabled: boolean,
): Promise<void> {
  await localDb.transaction(
    "rw",
    localDb.pillars,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.pillars.get(pillarId);
      if (!current || current.userId !== userId)
        throw new Error("This life pillar is unavailable.");
      const updated = { ...current, enabled, updatedAt: nowIso() };
      await localDb.pillars.put(updated);
      await queue(userId, "pillar.upsert", updated.id, updated);
    },
  );
}

export async function listGoals(userId: string): Promise<Goal[]> {
  await listPillars(userId);
  return localDb.goals
    .where("userId")
    .equals(userId)
    .sortBy("updatedAt")
    .then((goals) => goals.reverse());
}

export async function getGoal(
  userId: string,
  goalId: string,
): Promise<Goal | undefined> {
  const goal = await localDb.goals.get(goalId);
  return goal?.userId === userId ? goal : undefined;
}

export async function listMilestones(
  userId: string,
  goalId: string,
): Promise<Milestone[]> {
  return (
    await localDb.milestones
      .where("[userId+goalId]")
      .equals([userId, goalId])
      .toArray()
  ).sort((a, b) =>
    (a.targetDate ?? "9999-12-31").localeCompare(b.targetDate ?? "9999-12-31"),
  );
}

function goalRecord(
  userId: string,
  input: GoalInput,
  id: string,
  createdAt: string,
): Goal {
  const parsed = GoalInputSchema.parse(input);
  return {
    ...parsed,
    id,
    userId,
    status: "active",
    createdAt,
    updatedAt: nowIso(),
  };
}

export async function createGoal(
  userId: string,
  input: GoalInput,
): Promise<Goal> {
  const parsed = GoalInputSchema.parse(input);
  const pillar = await localDb.pillars.get(parsed.pillarId);
  if (!pillar || pillar.userId !== userId || !pillar.enabled)
    throw new Error("Choose an enabled life pillar.");
  const timestamp = nowIso();
  const goal = goalRecord(userId, parsed, makeId(), timestamp);
  await localDb.transaction(
    "rw",
    localDb.goals,
    localDb.pendingMutations,
    async () => {
      await localDb.goals.add(goal);
      await queue(userId, "goal.upsert", goal.id, goal);
    },
  );
  return goal;
}

export async function updateGoal(
  userId: string,
  goalId: string,
  input: GoalInput,
): Promise<Goal> {
  const parsed = GoalInputSchema.parse(input);
  const [current, pillar] = await Promise.all([
    localDb.goals.get(goalId),
    localDb.pillars.get(parsed.pillarId),
  ]);
  if (!current || current.userId !== userId)
    throw new Error("This goal is unavailable.");
  if (!pillar || pillar.userId !== userId)
    throw new Error("Choose one of your life pillars.");
  const updated: Goal = { ...current, ...parsed, updatedAt: nowIso() };
  await localDb.transaction(
    "rw",
    localDb.goals,
    localDb.pendingMutations,
    async () => {
      await localDb.goals.put(updated);
      await queue(userId, "goal.upsert", updated.id, updated);
    },
  );
  return updated;
}

export async function setGoalStatus(
  userId: string,
  goalId: string,
  status: GoalStatus,
): Promise<void> {
  await localDb.transaction(
    "rw",
    localDb.goals,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.goals.get(goalId);
      if (!current || current.userId !== userId)
        throw new Error("This goal is unavailable.");
      const updated = { ...current, status, updatedAt: nowIso() };
      await localDb.goals.put(updated);
      await queue(
        userId,
        status === "archived" ? "goal.archive" : "goal.upsert",
        updated.id,
        updated,
      );
    },
  );
}

export async function createMilestone(
  userId: string,
  goalId: string,
  input: MilestoneInput,
): Promise<Milestone> {
  const parsed = MilestoneInputSchema.parse(input);
  const goal = await getGoal(userId, goalId);
  if (!goal) throw new Error("This goal is unavailable.");
  const timestamp = nowIso();
  const milestone: Milestone = {
    id: makeId(),
    userId,
    goalId,
    ...parsed,
    status: "pending",
    completedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.transaction(
    "rw",
    localDb.milestones,
    localDb.pendingMutations,
    async () => {
      await localDb.milestones.add(milestone);
      await queue(userId, "milestone.upsert", milestone.id, milestone);
    },
  );
  return milestone;
}

export async function updateMilestone(
  userId: string,
  milestoneId: string,
  input: MilestoneInput,
): Promise<void> {
  const parsed = MilestoneInputSchema.parse(input);
  await localDb.transaction(
    "rw",
    localDb.milestones,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.milestones.get(milestoneId);
      if (!current || current.userId !== userId)
        throw new Error("This milestone is unavailable.");
      const updated = { ...current, ...parsed, updatedAt: nowIso() };
      await localDb.milestones.put(updated);
      await queue(userId, "milestone.upsert", updated.id, updated);
    },
  );
}

export async function setMilestoneStatus(
  userId: string,
  milestoneId: string,
  status: MilestoneStatus,
): Promise<void> {
  await localDb.transaction(
    "rw",
    localDb.milestones,
    localDb.pendingMutations,
    async () => {
      const current = await localDb.milestones.get(milestoneId);
      if (!current || current.userId !== userId)
        throw new Error("This milestone is unavailable.");
      const updated = {
        ...current,
        status,
        completedAt: status === "completed" ? nowIso() : null,
        updatedAt: nowIso(),
      };
      await localDb.milestones.put(updated);
      await queue(userId, "milestone.upsert", updated.id, updated);
    },
  );
}

export async function getGoalMissionCandidates(
  userId: string,
): Promise<MissionCandidate[]> {
  const [pillars, goals] = await Promise.all([
    listPillars(userId),
    localDb.goals.where("[userId+status]").equals([userId, "active"]).toArray(),
  ]);
  const enabledPillars = new Map(
    pillars
      .filter((pillar) => pillar.enabled)
      .map((pillar) => [pillar.id, pillar.name]),
  );
  const candidates: MissionCandidate[] = [];
  for (const goal of goals) {
    const pillar = enabledPillars.get(goal.pillarId);
    if (!pillar) continue;
    if (goal.nextAction.trim()) {
      candidates.push({
        id: `goal-action:${goal.id}`,
        goalId: goal.id,
        milestoneId: null,
        title: goal.nextAction,
        description: goal.title,
        pillar,
        estimatedMinutes: goal.nextActionMinutes,
        difficulty: 1,
        priority: goal.priority,
        dueDate: goal.targetDate,
      });
    }
    const milestones = await localDb.milestones
      .where("[userId+goalId]")
      .equals([userId, goal.id])
      .toArray();
    for (const milestone of milestones.filter(
      (item) => item.status === "pending",
    )) {
      candidates.push({
        id: `milestone:${milestone.id}`,
        goalId: goal.id,
        milestoneId: milestone.id,
        title: milestone.title,
        description: milestone.description || goal.title,
        pillar,
        estimatedMinutes: goal.nextActionMinutes,
        difficulty: 1,
        priority: goal.priority + 1,
        dueDate: milestone.targetDate,
      });
    }
  }
  return candidates;
}

export function goalProgress(
  goal: Goal,
  milestones: Milestone[],
): number | null {
  if (
    goal.targetValue !== null &&
    goal.progressValue !== null &&
    goal.targetValue > 0
  ) {
    return Math.max(
      0,
      Math.min(100, Math.round((goal.progressValue / goal.targetValue) * 100)),
    );
  }
  const eligible = milestones.filter(
    (milestone) => milestone.status !== "cancelled",
  );
  if (eligible.length === 0) return null;
  return Math.round(
    (eligible.filter((milestone) => milestone.status === "completed").length /
      eligible.length) *
      100,
  );
}

export function isMilestoneOverdue(
  milestone: Milestone,
  today: string,
): boolean {
  return (
    milestone.status === "pending" &&
    milestone.targetDate !== null &&
    milestone.targetDate < today
  );
}
