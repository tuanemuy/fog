import { runDurableObjectAlarm } from "cloudflare:test";
import { authorizeAiClient } from "@repo/core/application/identity/authorizeAiClient";
import { enableBot } from "@repo/core/application/identity/enableBot";
import { listAiClientConnections } from "@repo/core/application/identity/listAiClientConnections";
import { revokeAiClientConnection } from "@repo/core/application/identity/revokeAiClientConnection";
import { revokeAllAiClientConnections } from "@repo/core/application/identity/revokeAllAiClientConnections";
import { describe, expect, it } from "vitest";
import { migrateBulkOperationKey } from "../jobs/migrateBulk";
import {
  applyUserDataSchemaV1,
  applyUserDataSchemaV2,
} from "../schema/userDataPlan";
import {
  LEGACY_CONNECTIONS_TABLE,
  legacyConnectionsTableExists,
  moveLegacyConnections,
} from "../stores/legacyConnections";
import { inUserDataStorage, userDataStubOf } from "./helpers";
import { createTestContainer, registerTestUser } from "./testContainer";

const BOT_TABLES = [
  "conversation_digests",
  "conversation_tool_outputs",
  "conversation_tool_calls",
  "conversation_messages",
  "conversations",
  "bot_settings",
];

/** Puts a registered object back into the shape v1 left it in, holding `rows`. */
async function rewindToV1(
  userId: string,
  rows: readonly Readonly<{ id: string; status: "active" | "revoked" }>[],
): Promise<void> {
  await inUserDataStorage(userId, (sql) => {
    for (const table of ["ai_client_connections", ...BOT_TABLES]) {
      sql.exec(`DROP TABLE ${table}`);
    }
    applyUserDataSchemaV1(sql);
    rows.forEach(({ id, status }, i) => {
      sql.exec(
        `INSERT INTO ai_client_connections (id, client_name, scope, status, connected_at, revoked_at, last_used_at, created_at_reset_version, version, created_at, updated_at)
         VALUES (?, ?, 'ai', ?, ?, ?, ?, 0, 3, ?, ?)`,
        id,
        `client ${id}`,
        status,
        1_000 + i,
        status === "revoked" ? 5_000 : null,
        2_000 + i,
        1_000 + i,
        2_000 + i,
      );
    });
    sql.exec("UPDATE _meta SET schema_version = 1");
  });
}

function state(userId: string) {
  return inUserDataStorage(userId, (sql) => ({
    version: sql
      .exec<{ schema_version: number }>("SELECT schema_version FROM _meta")
      .one().schema_version,
    legacy: legacyConnectionsTableExists(sql)
      ? sql
          .exec<{ id: string }>(
            `SELECT id FROM ${LEGACY_CONNECTIONS_TABLE} ORDER BY id`,
          )
          .toArray()
          .map((r) => r.id)
      : null,
    moved: sql
      .exec<{ id: string; kind: string; status: string; version: number }>(
        "SELECT id, kind, status, version FROM ai_client_connections ORDER BY id",
      )
      .toArray(),
    jobs: sql
      .exec<{ status: string }>(
        "SELECT status FROM jobs WHERE operation_key = ?",
        migrateBulkOperationKey(2),
      )
      .toArray()
      .map((r) => r.status),
  }));
}

/**
 * v2 applied with no `migrate-bulk` queued, so that the rows stay in the old
 * table for as long as the test looks: a queued one runs whenever its alarm
 * goes off.
 */
async function migrateLeavingRows(userId: string): Promise<void> {
  await inUserDataStorage(userId, (sql) => {
    applyUserDataSchemaV2(sql);
    sql.exec("UPDATE _meta SET schema_version = 2");
  });
}

async function runMigrateBulk(userId: string): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    if ((await state(userId)).jobs.every((status) => status === "done")) return;
    await inUserDataStorage(userId, async (sql, _i, s) => {
      sql.exec(
        "UPDATE jobs SET next_run_at = ? WHERE status = 'pending'",
        Date.now() - 1_000,
      );
      await s.storage.setAlarm(Date.now() + 60_000);
    });
    expect(await runDurableObjectAlarm(userDataStubOf(userId))).toBe(true);
  }
}

async function v1User(
  rows: readonly Readonly<{ id: string; status: "active" | "revoked" }>[],
) {
  const container = createTestContainer();
  const { userId } = await registerTestUser(container);
  await rewindToV1(userId, rows);
  const list = async () =>
    (await listAiClientConnections({ container, input: { userId } }))
      .connections;
  return { container, userId, list };
}

const THREE = [
  { id: "a", status: "active" },
  { id: "b", status: "revoked" },
  { id: "c", status: "active" },
] as const;

describe("an object v1 left connections in", () => {
  const listed = (["c", "b", "a"] as const).map((id) => ({
    connectionId: id,
    kind: "oauth",
    clientName: `client ${id}`,
    status: id === "b" ? "revoked" : "active",
    connectedAt: new Date(1_000 + "abc".indexOf(id)),
    lastUsedAt: new Date(2_000 + "abc".indexOf(id)),
    revokedAt: id === "b" ? new Date(5_000) : null,
  }));

  it("lists every one of them while they are still in the old table", async () => {
    const { userId, list } = await v1User(THREE);
    await migrateLeavingRows(userId);
    expect(await list()).toEqual(listed);
    expect(await state(userId)).toEqual({
      version: 2,
      legacy: ["a", "b", "c"],
      moved: [],
      jobs: [],
    });
  });

  it("has them moved by migrate-bulk, which then drops the old table", async () => {
    const { userId, list } = await v1User(THREE);
    expect(await list()).toEqual(listed);
    await runMigrateBulk(userId);
    const after = await state(userId);
    expect(after).toEqual({
      version: 2,
      legacy: null,
      moved: [
        { id: "a", kind: "oauth", status: "active", version: 3 },
        { id: "b", kind: "oauth", status: "revoked", version: 3 },
        { id: "c", kind: "oauth", status: "active", version: 3 },
      ],
      jobs: ["done"],
    });
    expect(await list()).toEqual(listed);
    expect(await state(userId)).toEqual(after);
  });

  it("authorizes, revokes and enables the bot before migrate-bulk has run", async () => {
    const { container, userId, list } = await v1User(THREE);
    await migrateLeavingRows(userId);
    const before = (await list()).find((c) => c.connectionId === "a");
    expect(
      await authorizeAiClient({
        container,
        input: { userId, connectionId: "a" },
      }),
    ).toMatchObject({ clientName: "client a" });
    const used = (await list()).find((c) => c.connectionId === "a");
    expect(used?.lastUsedAt?.getTime()).toBeGreaterThan(
      before?.lastUsedAt?.getTime() ?? Number.NaN,
    );
    expect(
      await authorizeAiClient({
        container,
        input: { userId, connectionId: "b" },
      }),
    ).toBeNull();
    await revokeAiClientConnection({
      container,
      input: { userId, connectionId: "a" },
    });
    const bot = await enableBot({ container, input: { userId } });
    expect(bot.result).toBe("enabled");
    expect(
      (await list()).map((c) => [c.connectionId, c.kind, c.status]),
    ).toEqual([
      [bot.connectionId, "bot", "active"],
      ["c", "oauth", "active"],
      ["b", "oauth", "revoked"],
      ["a", "oauth", "revoked"],
    ]);

    expect(
      await revokeAllAiClientConnections({ container, input: { userId } }),
    ).toEqual({ revokedCount: 2, failedCount: 0 });
    const done = await state(userId);
    expect(done.legacy).toEqual([]);
    expect(done.moved.map((r) => r.status)).toEqual(Array(4).fill("revoked"));
  });

  it("with no connection has nothing to move: the old table is gone with the migration", async () => {
    const { userId, list } = await v1User([]);
    expect(await list()).toEqual([]);
    expect(await state(userId)).toMatchObject({
      version: 2,
      legacy: null,
      moved: [],
    });
  });

  it("moves by the chunk, keeping the table until its last row has left", async () => {
    const { userId } = await v1User(THREE);
    await migrateLeavingRows(userId);
    const steps = await inUserDataStorage(userId, (sql) => {
      const answers: [boolean, boolean][] = [];
      for (let i = 0; i < 3; i += 1) {
        answers.push([
          moveLegacyConnections(sql, 2),
          legacyConnectionsTableExists(sql),
        ]);
      }
      return answers;
    });
    expect(steps).toEqual([
      [true, true],
      [false, false],
      [false, false],
    ]);
    expect((await state(userId)).moved.map((r) => r.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});
