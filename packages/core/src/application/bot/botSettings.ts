import { BotSettings } from "@repo/core/domain/bot/entity";
import { GuidanceRevision } from "@repo/core/domain/bot/valueObject";
import { type AiGuidanceRevision, currentGuidance } from "../ai/guidance";
import { SystemError, SystemErrorCode } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { requireVersion } from "./shared";
import {
  type BotSettingsView,
  type ChangedBotSettingsView,
  toBotSettingsView,
} from "./view";

export type AiGuidanceRevisions = readonly [
  AiGuidanceRevision,
  ...AiGuidanceRevision[],
];

export function currentGuidanceRevision(
  revisions: AiGuidanceRevisions,
): GuidanceRevision {
  return GuidanceRevision.create(currentGuidance(revisions).revision);
}

export function describeBotSettings(
  settings: BotSettings,
  revisions: AiGuidanceRevisions,
): BotSettingsView {
  const current = currentGuidance(revisions);
  const { systemPrompt } = settings;
  if (
    systemPrompt.kind === "default" ||
    !BotSettings.isDefaultUpdated(settings, currentGuidanceRevision(revisions))
  ) {
    return toBotSettingsView(settings, current, null);
  }
  const previous = revisions.find(
    ({ revision }) => revision === systemPrompt.basedOnGuidanceRevision,
  );
  if (previous === undefined) {
    throw new SystemError(
      SystemErrorCode.DataIntegrityError,
      "The guidance revision the system prompt was made from is unknown",
    );
  }
  return toBotSettingsView(settings, current, previous);
}

/** The three changes of the settings. The first one makes the row, in the scope that saw none. */
export function changeBotSettings(
  ctx: UserDataUnitOfWorkContext,
  expectedVersion: number,
  change: (current: BotSettings) => BotSettings,
  revisions: AiGuidanceRevisions,
  now: Date,
): ChangedBotSettingsView {
  const found = ctx.botSettingsRepository.find();
  const current = found?.entity ?? BotSettings.initial(now);
  requireVersion(current.version, expectedVersion);
  const changed = change(current);
  if (found === null) {
    ctx.botSettingsRepository.insert(changed);
  } else {
    ctx.botSettingsRepository.save(changed, found.expectedVersion);
  }
  return { settings: describeBotSettings(changed, revisions) };
}
