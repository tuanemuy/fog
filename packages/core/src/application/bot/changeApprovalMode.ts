import { BotSettings } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import { type AiGuidanceRevisions, changeBotSettings } from "./botSettings";
import type { ChangeApprovalModeDto } from "./gateway";
import type { ChangedBotSettingsView } from "./view";

export type ChangeApprovalModeInput = ChangeApprovalModeDto &
  Readonly<{ userId: string }>;

/** S-BT-11. Decides every tool call executed from here on. */
export async function changeApprovalMode({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  ChangeApprovalModeInput,
  Needs<"botGateway">
>): Promise<ChangedBotSettingsView> {
  return container.botGateway.changeApprovalMode(userId, input);
}

export function changeApprovalModeProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: ChangeApprovalModeDto,
  revisions: AiGuidanceRevisions,
  now: Date,
): ChangedBotSettingsView {
  return changeBotSettings(
    ctx,
    input.expectedVersion,
    (current) =>
      BotSettings.changeApprovalMode(current, input.approvalMode, now),
    revisions,
    now,
  );
}
