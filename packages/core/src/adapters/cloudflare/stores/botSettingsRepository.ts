import { SystemError, SystemErrorCode } from "@repo/core/application/errors";
import { BotSettings } from "@repo/core/domain/bot/entity";
import type { BotSettingsRepository } from "@repo/core/domain/bot/ports/botSettingsRepository";
import type {
  ExpectedVersion,
  Versioned,
} from "@repo/core/domain/common/transactionalRepository";
import { RehydrationError } from "@repo/core/domain/error";
import { updateMatchedRow } from "../rowRunner";
import { occConflict } from "./occ";

type Row = Readonly<{
  approval_mode: string;
  system_prompt_kind: "default" | "custom";
  system_prompt_text: string | null;
  system_prompt_guidance_revision: number | null;
  version: number;
  created_at: number;
  updated_at: number;
}>;

const COLUMNS =
  "approval_mode, system_prompt_kind, system_prompt_text, system_prompt_guidance_revision, version, created_at, updated_at";

function rehydrate(row: Row): BotSettings {
  try {
    return BotSettings.reconstruct({
      approvalMode: row.approval_mode,
      systemPrompt:
        row.system_prompt_kind === "default"
          ? { kind: "default" }
          : {
              kind: "custom",
              text: row.system_prompt_text ?? "",
              basedOnGuidanceRevision: row.system_prompt_guidance_revision ?? 0,
            },
      version: row.version,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    });
  } catch (cause) {
    throw new RehydrationError("bot_settings cannot be rehydrated", cause);
  }
}

function promptBindings({
  systemPrompt,
}: BotSettings): [string, string | null, number | null] {
  return systemPrompt.kind === "default"
    ? ["default", null, null]
    : ["custom", systemPrompt.text, systemPrompt.basedOnGuidanceRevision];
}

/** `bot_settings` — one row, no id; the insert itself refuses a second one. */
export function createBotSettingsRepository(
  sql: SqlStorage,
): BotSettingsRepository {
  return {
    insert(settings) {
      const inserted = updateMatchedRow(
        sql,
        `INSERT INTO bot_settings (${COLUMNS})
         SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM bot_settings)`,
        settings.approvalMode,
        ...promptBindings(settings),
        settings.version,
        settings.createdAt.getTime(),
        settings.updatedAt.getTime(),
      );
      if (!inserted) {
        throw new SystemError(
          SystemErrorCode.DatabaseError,
          "bot_settings already has its row",
        );
      }
    },

    save(settings, expectedVersion) {
      const matched = updateMatchedRow(
        sql,
        `UPDATE bot_settings
           SET approval_mode = ?, system_prompt_kind = ?, system_prompt_text = ?,
               system_prompt_guidance_revision = ?, version = ?, updated_at = ?
         WHERE version = ?`,
        settings.approvalMode,
        ...promptBindings(settings),
        settings.version,
        settings.updatedAt.getTime(),
        expectedVersion as number,
      );
      if (!matched) throw occConflict();
    },

    find(): Versioned<BotSettings> | null {
      const row = sql
        .exec<Row>(`SELECT ${COLUMNS} FROM bot_settings LIMIT 1`)
        .toArray()[0];
      return row
        ? {
            entity: rehydrate(row),
            expectedVersion: row.version as ExpectedVersion<BotSettings>,
          }
        : null;
    },
  };
}
