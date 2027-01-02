import { BotSettings } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import {
  type AiGuidanceRevisions,
  changeBotSettings,
  currentGuidanceRevision,
} from "./botSettings";
import type { ChangeSystemPromptDto } from "./gateway";
import type { ChangedBotSettingsView } from "./view";

export type ChangeSystemPromptInput = ChangeSystemPromptDto &
  Readonly<{ userId: string }>;

/** S-BT-12. Keeps which guidance the text was made from. */
export async function changeSystemPrompt({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  ChangeSystemPromptInput,
  Needs<"botGateway">
>): Promise<ChangedBotSettingsView> {
  return container.botGateway.changeSystemPrompt(userId, input);
}

export function changeSystemPromptProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: ChangeSystemPromptDto,
  revisions: AiGuidanceRevisions,
  now: Date,
): ChangedBotSettingsView {
  return changeBotSettings(
    ctx,
    input.expectedVersion,
    (current) =>
      BotSettings.customizeSystemPrompt(
        current,
        input.text,
        currentGuidanceRevision(revisions),
        now,
      ),
    revisions,
    now,
  );
}
