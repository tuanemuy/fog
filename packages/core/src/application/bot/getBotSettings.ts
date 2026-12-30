import { BotSettings } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import { type AiGuidanceRevisions, describeBotSettings } from "./botSettings";
import type { BotSettingsStatusView } from "./view";

export type GetBotSettingsInput = Readonly<{ userId: string }>;

/** P-15, request side. Makes no row. */
export async function getBotSettings({
  container,
  input,
}: ServiceArgs<
  GetBotSettingsInput,
  Needs<"botGateway">
>): Promise<BotSettingsStatusView> {
  return container.botGateway.getBotSettings(input.userId);
}

export function getBotSettingsProcedure(
  ctx: UserDataUnitOfWorkContext,
  revisions: AiGuidanceRevisions,
  now: Date,
): BotSettingsStatusView {
  const settings =
    ctx.botSettingsRepository.find()?.entity ?? BotSettings.initial(now);
  return {
    settings: describeBotSettings(settings, revisions),
    botEnabled: ctx.aiClientConnectionRepository.findActiveBot() !== null,
  };
}
