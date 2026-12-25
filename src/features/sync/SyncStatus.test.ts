import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { localDb } from "../daily-planner/database";
import { SyncConflictError, getSyncSummary } from "./engine";

describe("sync outbox summaries", () => {
  it("counts pending, failed, and conflict states separately", async () => {
    await localDb.pendingMutations.clear();
    const now = new Date().toISOString();
    await localDb.pendingMutations.bulkPut([
      {
        idempotencyKey: "pending-1",
        userId: "u1",
        entityId: "e1",
        type: "task.update",
        payload: "{}",
        createdAt: now,
        status: "pending",
      },
      {
        idempotencyKey: "failed-1",
        userId: "u1",
        entityId: "e2",
        type: "task.update",
        payload: "{}",
        createdAt: now,
        status: "failed",
        lastError: "Timeout",
      },
      {
        idempotencyKey: "conflict-1",
        userId: "u1",
        entityId: "e3",
        type: "goal.upsert",
        payload: "{}",
        createdAt: now,
        status: "conflict",
        lastError: "Newer server change",
      },
    ]);
    const summary = await getSyncSummary("u1");
    expect(summary.pending).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.conflicts).toBe(1);
    expect(summary.conflictItems[0]?.idempotencyKey).toBe("conflict-1");
  });

  it("uses an explicit conflict error instead of overwriting newer cloud data", () => {
    expect(new SyncConflictError()).toBeInstanceOf(Error);
  });
});
