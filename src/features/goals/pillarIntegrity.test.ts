import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { LifeOsDatabase } from "../daily-planner/database";

const databaseNames: string[] = [];

afterEach(async () => {
  for (const name of databaseNames.splice(0)) await Dexie.delete(name);
});

describe("legacy pillar index repair", () => {
  it("repairs a version-6 database with a stale non-unique index", async () => {
    const name = `pillar-index-drift-${Date.now()}-${Math.random()}`;
    databaseNames.push(name);
    const userId = "index-drift-user";
    const legacy = new Dexie(name);
    legacy.version(6).stores({
      pillars: "&id,userId,[userId+slug],slug",
    });
    await legacy.open();
    await legacy.table("pillars").bulkPut([
      {
        id: "old-pillar-a",
        userId,
        slug: "health",
        name: "Health",
        sortOrder: 0,
        enabled: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "old-pillar-b",
        userId,
        slug: "health",
        name: "Health",
        sortOrder: 1,
        enabled: false,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-01T00:00:00.000Z",
      },
    ]);
    legacy.close();

    const upgraded = new LifeOsDatabase(name);
    await upgraded.open();
    expect(
      await upgraded.pillars
        .where("[userId+slug]")
        .equals([userId, "health"])
        .count(),
    ).toBe(1);
    await expect(
      upgraded.pillars.add({
        id: "duplicate-health",
        userId,
        slug: "health",
        name: "Health",
        sortOrder: 1,
        enabled: true,
        createdAt: "2026-03-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z",
      }),
    ).rejects.toThrow();
    upgraded.close();
  });

  it("repairs duplicate slugs, remaps references, and preserves history", async () => {
    const name = `pillar-migration-${Date.now()}-${Math.random()}`;
    databaseNames.push(name);
    const userId = "migration-user";
    const timestamp = "2026-12-25T12:00:00.000Z";
    const legacy = new Dexie(name);
    legacy.version(4).stores({
      pillars: "&id,userId,[userId+slug],slug",
      goals: "&id,userId,pillarId",
      habits: "&id,userId,pillarId",
      pendingMutations: "&idempotencyKey,userId,status,createdAt",
      tasks: "&id,userId,status",
      taskEvents: "&idempotencyKey,userId,taskId",
    });
    await legacy.open();
    await legacy.table("pillars").bulkPut([
      {
        id: "pillar-old",
        userId,
        slug: "wealth",
        name: "Wealth",
        sortOrder: 0,
        enabled: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "pillar-referenced",
        userId,
        slug: "wealth",
        name: "Wealth",
        sortOrder: 4,
        enabled: false,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-01T00:00:00.000Z",
      },
      {
        id: "other-user-pillar",
        userId: "another-user",
        slug: "wealth",
        name: "Wealth",
        sortOrder: 0,
        enabled: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ]);
    await legacy.table("goals").put({
      id: "goal-1",
      userId,
      pillarId: "pillar-referenced",
      title: "Existing goal",
    });
    await legacy.table("habits").put({
      id: "habit-1",
      userId,
      pillarId: "pillar-referenced",
      title: "Existing habit",
    });
    await legacy.table("pendingMutations").bulkPut([
      {
        idempotencyKey: "goal-upsert-1",
        userId,
        entityId: "goal-1",
        type: "goal.upsert",
        payload: JSON.stringify({ pillarId: "pillar-old" }),
        createdAt: timestamp,
        status: "pending",
      },
      {
        idempotencyKey: "pillar-upsert-1",
        userId,
        entityId: "pillar-old",
        type: "pillar.upsert",
        payload: JSON.stringify({
          id: "pillar-old",
          userId,
          slug: "wealth",
          name: "Wealth",
          sortOrder: 0,
          enabled: true,
          createdAt: timestamp,
          updatedAt: timestamp,
        }),
        createdAt: timestamp,
        status: "pending",
      },
    ]);
    await legacy.table("tasks").put({
      id: "completed-task",
      userId,
      status: "completed",
      completedAt: timestamp,
    });
    await legacy.table("taskEvents").put({
      idempotencyKey: "completion-event",
      userId,
      taskId: "completed-task",
      eventType: "completed",
      occurredAt: timestamp,
    });
    legacy.close();

    const upgraded = new LifeOsDatabase(name);
    await upgraded.open();
    const pillars = await upgraded.pillars
      .where("[userId+slug]")
      .equals([userId, "wealth"])
      .toArray();
    expect(pillars).toHaveLength(1);
    expect(pillars[0]?.id).toBe("pillar-referenced");
    expect(pillars[0]).toMatchObject({ enabled: false, sortOrder: 4 });
    expect(
      await upgraded.pillars
        .where("[userId+slug]")
        .equals(["another-user", "wealth"])
        .count(),
    ).toBe(1);
    expect((await upgraded.goals.get("goal-1"))?.pillarId).toBe(
      "pillar-referenced",
    );
    expect((await upgraded.habits.get("habit-1"))?.pillarId).toBe(
      "pillar-referenced",
    );
    const goalMutation = await upgraded.pendingMutations.get("goal-upsert-1");
    expect(JSON.parse(goalMutation!.payload).pillarId).toBe(
      "pillar-referenced",
    );
    const pillarMutation =
      await upgraded.pendingMutations.get("pillar-upsert-1");
    expect(pillarMutation?.entityId).toBe("pillar-referenced");
    expect(JSON.parse(pillarMutation!.payload).id).toBe("pillar-referenced");
    expect((await upgraded.tasks.get("completed-task"))?.status).toBe(
      "completed",
    );
    expect(await upgraded.taskEvents.get("completion-event")).toBeDefined();
    let duplicateRejected = false;
    try {
      await upgraded.pillars.add({
        ...pillars[0]!,
        id: "duplicate-wealth",
      });
    } catch {
      duplicateRejected = true;
    }
    expect(duplicateRejected).toBe(true);
    upgraded.close();
  });

  it("opens a fresh database cleanly at schema version 8 with a unique index", async () => {
    const name = `pillar-fresh-${Date.now()}-${Math.random()}`;
    databaseNames.push(name);
    const db = new LifeOsDatabase(name);
    await Promise.all([db.open(), db.open()]);
    expect(db.verno).toBe(8);
    expect(db.pillars.schema.idxByName["[userId+slug]"]?.unique).toBe(true);
    await db.pillars.add({
      id: "fresh-a",
      userId: "user-1",
      slug: "wealth",
      name: "Wealth",
      sortOrder: 0,
      enabled: true,
      createdAt: "2026-12-25T12:00:00.000Z",
      updatedAt: "2026-12-25T12:00:00.000Z",
    });
    await expect(
      db.pillars.add({
        id: "fresh-b",
        userId: "user-1",
        slug: "wealth",
        name: "Wealth",
        sortOrder: 0,
        enabled: true,
        createdAt: "2026-12-25T12:00:00.000Z",
        updatedAt: "2026-12-25T12:00:00.000Z",
      }),
    ).rejects.toThrow();
    db.close();
  });

  it("repairs a version-7 database that already contains duplicate slugs", async () => {
    const name = `pillar-v7-repair-${Date.now()}-${Math.random()}`;
    databaseNames.push(name);
    const userId = "v7-user";
    const legacy = new Dexie(name);
    legacy.version(7).stores({
      pillars: "&id,userId,[userId+slug],slug,sortOrder,enabled",
      goals: "&id,userId,pillarId",
      habits: "&id,userId,pillarId",
      pendingMutations: "&idempotencyKey,userId,status,createdAt",
    });
    await legacy.open();
    await legacy.table("pillars").bulkPut([
      {
        id: "v7-pillar-a",
        userId,
        slug: "career",
        name: "Career",
        sortOrder: 1,
        enabled: true,
        createdAt: undefined,
        updatedAt: undefined,
      },
      {
        id: "v7-pillar-b",
        userId,
        slug: "career",
        name: "Career",
        sortOrder: 1,
        enabled: false,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z",
      },
    ]);
    await legacy.table("goals").put({
      id: "v7-goal",
      userId,
      pillarId: "v7-pillar-a",
      title: "Goal on duplicate",
    });
    legacy.close();

    const upgraded = new LifeOsDatabase(name);
    await upgraded.open();
    const remaining = await upgraded.pillars
      .where("[userId+slug]")
      .equals([userId, "career"])
      .toArray();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe("v7-pillar-a");
    expect(remaining[0]?.enabled).toBe(false);
    expect((await upgraded.goals.get("v7-goal"))?.pillarId).toBe("v7-pillar-a");
    expect(upgraded.pillars.schema.idxByName["[userId+slug]"]?.unique).toBe(
      true,
    );
    upgraded.close();
  });

  it("repairs duplicate rows on a drifted version-8 database without data loss", async () => {
    const name = `pillar-v8-drift-${Date.now()}-${Math.random()}`;
    databaseNames.push(name);
    const userId = "v8-user";
    const legacy = new Dexie(name);
    legacy.version(8).stores({
      pillars: "&id,userId,[userId+slug],slug,sortOrder,enabled",
      goals: "&id,userId,pillarId",
      habits: "&id,userId,pillarId",
      pendingMutations: "&idempotencyKey,userId,status,createdAt",
    });
    await legacy.open();
    await legacy.table("pillars").bulkPut([
      {
        id: "v8-dup-1",
        userId,
        slug: "health",
        name: "Health",
        sortOrder: 3,
        enabled: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "v8-dup-2",
        userId,
        slug: "health",
        name: "Health",
        sortOrder: 3,
        enabled: false,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-01T00:00:00.000Z",
      },
    ]);
    await legacy.table("goals").put({
      id: "v8-goal",
      userId,
      pillarId: "v8-dup-2",
      title: "Preserve goal",
    });
    legacy.close();

    const opened = new LifeOsDatabase(name);
    await opened.open();
    const remaining = await opened.pillars
      .where("[userId+slug]")
      .equals([userId, "health"])
      .toArray();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe("v8-dup-2");
    expect(remaining[0]?.enabled).toBe(false);
    expect((await opened.goals.get("v8-goal"))?.pillarId).toBe("v8-dup-2");
    opened.close();
  });
});
