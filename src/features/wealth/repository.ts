import { z } from "zod";
import { localDb } from "../daily-planner/database";
import type { Asset, FinancialEntry, Liability } from "./model";
import { AssetSchema, FinancialEntrySchema, LiabilitySchema } from "./wealth";

const nowIso = () => new Date().toISOString();
const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export async function listFinancialEntries(
  userId: string,
): Promise<FinancialEntry[]> {
  return localDb.financialEntries
    .where("userId")
    .equals(userId)
    .toArray()
    .then((items) =>
      items.sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)),
    );
}
export async function listAssets(userId: string): Promise<Asset[]> {
  return localDb.assets
    .where("userId")
    .equals(userId)
    .toArray()
    .then((items) => items.sort((a, b) => a.name.localeCompare(b.name)));
}
export async function listLiabilities(userId: string): Promise<Liability[]> {
  return localDb.liabilities
    .where("userId")
    .equals(userId)
    .toArray()
    .then((items) => items.sort((a, b) => a.name.localeCompare(b.name)));
}

export async function addFinancialEntry(
  userId: string,
  input: unknown,
): Promise<FinancialEntry> {
  const data = FinancialEntrySchema.parse(input);
  const timestamp = nowIso();
  const entry: FinancialEntry = {
    id: makeId(),
    userId,
    ...data,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.transaction(
    "rw",
    localDb.financialEntries,
    localDb.pendingMutations,
    async () => {
      await localDb.financialEntries.add(entry);
      await localDb.pendingMutations.put({
        idempotencyKey: `financial_entry.upsert:${entry.id}`,
        userId,
        entityId: entry.id,
        type: "financial_entry.upsert",
        payload: JSON.stringify(entry),
        createdAt: timestamp,
        status: "pending",
      });
    },
  );
  return entry;
}

export async function addAsset(userId: string, input: unknown): Promise<Asset> {
  const data = AssetSchema.parse(input);
  const timestamp = nowIso();
  const asset: Asset = {
    id: makeId(),
    userId,
    name: data.name,
    assetType: data.assetType,
    currency: data.currency,
    notes: data.notes,
    currentValue: data.value,
    valuedOn: data.valuedOn,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.transaction(
    "rw",
    localDb.assets,
    localDb.pendingMutations,
    async () => {
      await localDb.assets.add(asset);
      await localDb.pendingMutations.put({
        idempotencyKey: `asset.upsert:${asset.id}`,
        userId,
        entityId: asset.id,
        type: "asset.upsert",
        payload: JSON.stringify(asset),
        createdAt: timestamp,
        status: "pending",
      });
    },
  );
  return asset;
}

export async function addLiability(
  userId: string,
  input: unknown,
): Promise<Liability> {
  const data = LiabilitySchema.parse(input);
  const timestamp = nowIso();
  const liability: Liability = {
    id: makeId(),
    userId,
    name: data.name,
    liabilityType: data.liabilityType,
    currency: data.currency,
    notes: data.notes,
    currentBalance: data.balance,
    valuedOn: data.valuedOn,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await localDb.transaction(
    "rw",
    localDb.liabilities,
    localDb.pendingMutations,
    async () => {
      await localDb.liabilities.add(liability);
      await localDb.pendingMutations.put({
        idempotencyKey: `liability.upsert:${liability.id}`,
        userId,
        entityId: liability.id,
        type: "liability.upsert",
        payload: JSON.stringify(liability),
        createdAt: timestamp,
        status: "pending",
      });
    },
  );
  return liability;
}

export async function deleteWealthRecord(
  userId: string,
  kind: "entry" | "asset" | "liability",
  id: string,
): Promise<void> {
  const timestamp = nowIso();
  if (kind === "entry") {
    const item = await localDb.financialEntries.get(id);
    if (!item || item.userId !== userId)
      throw new Error("This entry is unavailable.");
    await localDb.financialEntries.delete(id);
    await localDb.pendingMutations.put({
      idempotencyKey: `financial_entry.delete:${id}:${timestamp}`,
      userId,
      entityId: id,
      type: "financial_entry.delete",
      payload: JSON.stringify({ id, userId }),
      createdAt: timestamp,
      status: "pending",
    });
  }
  if (kind === "asset") {
    const item = await localDb.assets.get(id);
    if (!item || item.userId !== userId)
      throw new Error("This asset is unavailable.");
    await localDb.assets.delete(id);
    await localDb.pendingMutations.put({
      idempotencyKey: `asset.delete:${id}:${timestamp}`,
      userId,
      entityId: id,
      type: "asset.delete",
      payload: JSON.stringify({ id, userId }),
      createdAt: timestamp,
      status: "pending",
    });
  }
  if (kind === "liability") {
    const item = await localDb.liabilities.get(id);
    if (!item || item.userId !== userId)
      throw new Error("This liability is unavailable.");
    await localDb.liabilities.delete(id);
    await localDb.pendingMutations.put({
      idempotencyKey: `liability.delete:${id}:${timestamp}`,
      userId,
      entityId: id,
      type: "liability.delete",
      payload: JSON.stringify({ id, userId }),
      createdAt: timestamp,
      status: "pending",
    });
  }
}

export function monthlyFinancialSummary(
  entries: FinancialEntry[],
  monthPrefix: string,
) {
  const month = entries.filter((entry) =>
    entry.occurredOn.startsWith(monthPrefix),
  );
  const income = month
    .filter((entry) => entry.entryType === "income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const expenses = month
    .filter((entry) => entry.entryType === "expense")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const savings = month
    .filter((entry) => entry.entryType === "savings")
    .reduce((sum, entry) => sum + entry.amount, 0);
  return { income, expenses, savings };
}

export const WealthDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
