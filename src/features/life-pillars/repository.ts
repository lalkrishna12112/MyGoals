import { z } from "zod";
import { localDb } from "../daily-planner/database";
import type { LifePillarLog, LifePillarLogType } from "./model";

export const LifePillarLogSchema = z.object({
  title: z.string().trim().min(2).max(120),
  details: z.string().trim().max(1000).default(""),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minutes: z.number().int().min(1).max(600).nullable(),
  targetAmount: z.number().finite().min(0).nullable(),
  confidence: z.number().int().min(1).max(5).nullable(),
  status: z.string().trim().max(40).default("active"),
});

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `pillar-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export async function listLifePillarLogs(
  userId: string,
  type: LifePillarLogType,
): Promise<LifePillarLog[]> {
  return localDb.lifePillarLogs
    .where("[userId+type]")
    .equals([userId, type])
    .toArray()
    .then((items) =>
      items.sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)),
    );
}

export async function createLifePillarLog(
  userId: string,
  type: LifePillarLogType,
  input: unknown,
): Promise<LifePillarLog> {
  const data = LifePillarLogSchema.parse(input);
  const timestamp = new Date().toISOString();
  const log: LifePillarLog = {
    id: makeId(),
    userId,
    type,
    ...data,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.transaction(
    "rw",
    localDb.lifePillarLogs,
    localDb.pendingMutations,
    async () => {
      await localDb.lifePillarLogs.add(log);
      await localDb.pendingMutations.put({
        idempotencyKey: `life_pillar_log.upsert:${log.id}`,
        userId,
        entityId: log.id,
        type: "life_pillar_log.upsert",
        payload: JSON.stringify(log),
        createdAt: timestamp,
        status: "pending",
      });
    },
  );
  return log;
}

export async function deleteLifePillarLog(
  userId: string,
  id: string,
): Promise<void> {
  const log = await localDb.lifePillarLogs.get(id);
  if (!log || log.userId !== userId)
    throw new Error("This record is unavailable.");
  await localDb.transaction(
    "rw",
    localDb.lifePillarLogs,
    localDb.pendingMutations,
    async () => {
      await localDb.lifePillarLogs.delete(id);
      const timestamp = new Date().toISOString();
      await localDb.pendingMutations.put({
        idempotencyKey: `life_pillar_log.delete:${id}:${timestamp}`,
        userId,
        entityId: id,
        type: "life_pillar_log.delete",
        payload: JSON.stringify({ id, userId }),
        createdAt: timestamp,
        status: "pending",
      });
    },
  );
}
