import { BotSettings } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import { type AiGuidanceRevisions, changeBotSettings } from "./botSettings";
import type { ResetSystemPromptDto } from "./gateway";
import type { ChangedBotSettingsView } from "./view";

export type ResetSystemPromptInput = ResetSystemPromptDto &
  Readonly<{ userId: string }>;

/** S-BT-12. The prompt follows the guidance again. */
export async function resetSystemPrompt({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  ResetSystemPromptInput,
  Needs<"botGateway">
>): Promise<ChangedBotSettingsView> {
  return container.botGateway.resetSystemPrompt(userId, input);
}

export function resetSystemPromptProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: ResetSystemPromptDto,
  revisions: AiGuidanceRevisions,
  now: Date,
): ChangedBotSettingsView {
  return changeBotSettings(
    ctx,
    input.expectedVersion,
    (current) => BotSettings.resetSystemPrompt(current, now),
    revisions,
    now,
  );
}
