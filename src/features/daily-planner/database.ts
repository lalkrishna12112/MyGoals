import Dexie, { type EntityTable, type PromiseExtended } from "dexie";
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
import { reconcileAllPillarDuplicates } from "../goals/pillarIntegrity";

const PILLAR_REPAIR_SCHEMA = {
  dailyPlans: "&id,&[userId+localDate],userId,localDate,updatedAt",
  tasks:
    "&id,userId,planId,scheduledDate,status,goalId,milestoneId,[userId+scheduledDate],[userId+planId]",
  taskEvents:
    "&idempotencyKey,userId,taskId,localDate,[userId+taskId+localDate+eventType]",
  pendingMutations: "&idempotencyKey,userId,status,createdAt",
  plannerProfiles: "&userId",
  pillars: "&id,userId,[userId+slug],slug,sortOrder,enabled",
  goals:
    "&id,userId,pillarId,status,targetDate,priority,[userId+status],[userId+pillarId]",
  milestones: "&id,userId,goalId,status,targetDate,[userId+goalId]",
  habits: "&id,userId,pillarId,active",
  habitLogs: "&idempotencyKey,userId,habitId,localDate,[userId+localDate]",
  weeklyReviews: "&id,userId,&[userId+weekStart],weekStart",
  assets: "&id,userId,assetType,currency,valuedOn",
  liabilities: "&id,userId,liabilityType,currency,valuedOn",
  financialEntries:
    "&id,userId,entryType,amount,currency,occurredOn,[userId+entryType],[userId+occurredOn]",
  lifePillarLogs:
    "&id,userId,type,occurredOn,status,[userId+type],[userId+type+occurredOn]",
};

const PILLAR_REPAIR_VERSION = 7;
const CURRENT_SCHEMA_VERSION = 8;

type IndexedDbInspection = {
  version: number;
  hasPillars: boolean;
  hasUniqueSlugIndex: boolean;
};

function findDuplicatePillarKeys(
  pillars: Array<{ userId: string; slug: string }>,
): Array<[string, string]> {
  const keys = new Set<string>();
  const repeated: Array<[string, string]> = [];
  for (const pillar of pillars) {
    const key = JSON.stringify([pillar.userId, pillar.slug]);
    if (keys.has(key)) repeated.push([pillar.userId, pillar.slug]);
    else keys.add(key);
  }
  return repeated;
}

export class LifeOsDatabase extends Dexie {
  private repairAwareOpen: PromiseExtended<this> | null = null;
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
    // Stage unique-index repair: v5 permits duplicate slugs long enough to
    // remap their references, then v6 rebuilds the unique compound index.
    this.version(5)
      .stores(PILLAR_REPAIR_SCHEMA)
      .upgrade((transaction) => reconcileAllPillarDuplicates(transaction));
    this.version(6).stores({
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
      assets: "&id,userId,assetType,currency,valuedOn",
      liabilities: "&id,userId,liabilityType,currency,valuedOn",
      financialEntries:
        "&id,userId,entryType,amount,currency,occurredOn,[userId+entryType],[userId+occurredOn]",
      lifePillarLogs:
        "&id,userId,type,occurredOn,status,[userId+type],[userId+type+occurredOn]",
    });
    // Recheck databases whose version-6 schema may have drifted from source.
    this.version(7)
      .stores(PILLAR_REPAIR_SCHEMA)
      .upgrade((transaction) => reconcileAllPillarDuplicates(transaction));
    this.version(8).stores({
      ...PILLAR_REPAIR_SCHEMA,
      pillars: "&id,userId,&[userId+slug],slug,sortOrder,enabled",
    });
  }

  override open(): PromiseExtended<this> {
    if (this.isOpen()) return Dexie.Promise.resolve(this);
    if (this.repairAwareOpen) return this.repairAwareOpen;
    this.repairAwareOpen = Dexie.Promise.resolve(
      this.openAfterPillarRepair(),
    ).finally(() => {
      this.repairAwareOpen = null;
    });
    return this.repairAwareOpen;
  }

  private async openAfterPillarRepair(): Promise<this> {
    const info = await this.inspectIndexedDb();
    if (info.version > 0 && info.version < CURRENT_SCHEMA_VERSION) {
      // Dexie applies schema changes in one native versionchange event. Open
      // the non-unique repair schema separately so duplicates are consolidated
      // before the application creates the unique index.
      await this.runPillarRepair(
        PILLAR_REPAIR_VERSION,
        info.version < PILLAR_REPAIR_VERSION,
      );
    } else if (
      info.version >= CURRENT_SCHEMA_VERSION &&
      info.hasPillars &&
      !info.hasUniqueSlugIndex
    ) {
      // If a database reached the current version with a drifted non-unique
      // index, consolidate duplicates in place without dropping user data.
      await this.runPillarRepair(info.version, false);
    }
    await super.open();
    return this;
  }

  private async runPillarRepair(
    targetVersion: number,
    allowUpgradeSchema: boolean,
  ): Promise<void> {
    const repairDb = new Dexie(this.name);
    if (allowUpgradeSchema) {
      repairDb
        .version(targetVersion)
        .stores(PILLAR_REPAIR_SCHEMA)
        .upgrade((transaction) => reconcileAllPillarDuplicates(transaction));
    }
    try {
      await repairDb.open();
      // Always reconcile inside a regular rw transaction as well so databases
      // already at targetVersion (where .upgrade() does not fire) are repaired.
      const storeNames = repairDb.backendDB().objectStoreNames;
      if (
        storeNames.contains("pillars") &&
        storeNames.contains("goals") &&
        storeNames.contains("habits") &&
        storeNames.contains("pendingMutations")
      ) {
        await repairDb.transaction(
          "rw",
          repairDb.table("pillars"),
          repairDb.table("goals"),
          repairDb.table("habits"),
          repairDb.table("pendingMutations"),
          (transaction) => reconcileAllPillarDuplicates(transaction),
        );
      }
      const repaired = await repairDb
        .table<{ userId: string; slug: string }, string>("pillars")
        .toArray();
      const repeated = findDuplicatePillarKeys(repaired);
      if (repeated.length) {
        throw new Error(
          `Repair left duplicate pillar keys: ${JSON.stringify(repeated)}`,
        );
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name === "VersionError") {
        // Another tab upgraded past targetVersion concurrently; verify state.
        const latest = await this.inspectIndexedDb();
        if (latest.version >= CURRENT_SCHEMA_VERSION) return;
      }
      throw new Error("Could not repair local life-pillar records.", {
        cause: reason,
      });
    } finally {
      repairDb.close();
    }
  }

  private inspectIndexedDb(): Promise<IndexedDbInspection> {
    return new Promise((resolve, reject) => {
      let abortedNewDb = false;
      const request = indexedDB.open(this.name);
      request.onupgradeneeded = (event) => {
        if (event.oldVersion === 0) {
          abortedNewDb = true;
          request.transaction?.abort();
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        const rawVersion = db.version;
        // Dexie stores logical version N as native IndexedDB version N * 10.
        const version = rawVersion >= 10 ? rawVersion / 10 : rawVersion;
        let hasPillars = false;
        let hasUniqueSlugIndex = false;
        if (db.objectStoreNames.contains("pillars")) {
          hasPillars = true;
          try {
            const tx = db.transaction("pillars", "readonly");
            const store = tx.objectStore("pillars");
            if (store.indexNames.contains("[userId+slug]")) {
              hasUniqueSlugIndex = store.index("[userId+slug]").unique;
            }
          } catch {
            hasUniqueSlugIndex = false;
          }
        }
        db.close();
        resolve({ version, hasPillars, hasUniqueSlugIndex });
      };
      request.onerror = () => {
        if (abortedNewDb) {
          resolve({
            version: 0,
            hasPillars: false,
            hasUniqueSlugIndex: false,
          });
          return;
        }
        reject(request.error);
      };
    });
  }
}

export const localDb = new LifeOsDatabase();
