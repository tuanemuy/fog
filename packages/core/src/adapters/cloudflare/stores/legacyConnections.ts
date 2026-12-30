/**
 * The v1 shape of `ai_client_connections`, set aside by the v2 migration
 * under this name until `migrate-bulk` has moved its rows. A row is in one
 * of the two tables, never in both: every move inserts and deletes in the
 * same transaction. The table is dropped with its last row.
 */
export const LEGACY_CONNECTIONS_TABLE = "ai_client_connections_v1";

/** v1 knew external clients only, so every row in it is an `oauth` one. */
export const LEGACY_CONNECTION_COLUMNS =
  "id, 'oauth' AS kind, client_name, scope, status, connected_at, revoked_at, last_used_at, created_at_reset_version, version, created_at, updated_at";

const MOVED_COLUMNS =
  "id, kind, client_name, scope, status, connected_at, revoked_at, last_used_at, created_at_reset_version, version, created_at, updated_at";

export function legacyConnectionsTableExists(sql: SqlStorage): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
        LEGACY_CONNECTIONS_TABLE,
      )
      .toArray().length > 0
  );
}

/** The table must exist. */
export function hasLegacyConnections(sql: SqlStorage): boolean {
  return (
    sql.exec(`SELECT 1 FROM ${LEGACY_CONNECTIONS_TABLE} LIMIT 1`).toArray()
      .length > 0
  );
}

function move(sql: SqlStorage, ids: readonly string[]): void {
  for (const id of ids) {
    sql.exec(
      `INSERT INTO ai_client_connections (${MOVED_COLUMNS})
       SELECT ${LEGACY_CONNECTION_COLUMNS} FROM ${LEGACY_CONNECTIONS_TABLE} WHERE id = ?`,
      id,
    );
    sql.exec(`DELETE FROM ${LEGACY_CONNECTIONS_TABLE} WHERE id = ?`, id);
  }
}

/** Moves one row ahead of `migrate-bulk`, so that whoever read it can write it in the new table. */
export function moveLegacyConnection(sql: SqlStorage, id: string): void {
  if (!legacyConnectionsTableExists(sql)) return;
  move(sql, [id]);
}

/** One chunk of `migrate-bulk`. `false` once nothing is left and the old table is gone. */
export function moveLegacyConnections(sql: SqlStorage, limit: number): boolean {
  if (!legacyConnectionsTableExists(sql)) return false;
  move(
    sql,
    sql
      .exec<{ id: string }>(
        `SELECT id FROM ${LEGACY_CONNECTIONS_TABLE} ORDER BY id LIMIT ?`,
        limit,
      )
      .toArray()
      .map((row) => row.id),
  );
  if (hasLegacyConnections(sql)) return true;
  sql.exec(`DROP TABLE ${LEGACY_CONNECTIONS_TABLE}`);
  return false;
}
