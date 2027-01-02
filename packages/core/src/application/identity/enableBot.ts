import { AiClientConnection } from "@repo/core/domain/identity/entity";
import { UserId } from "@repo/core/domain/identity/valueObject";
import { SystemError, SystemErrorCode } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { ServiceArgs } from "../types";

export type EnableBotInput = Readonly<{ userId: string }>;
export type EnableBotOutput = Readonly<{
  /** `alreadyEnabled` wrote nothing: an active bot connection was there. */
  result: "enabled" | "alreadyEnabled";
  connectionId: string;
}>;

/** S-BT-01. A revoked bot connection is never brought back: a new one is made. */
export async function enableBot({
  container,
  input,
}: ServiceArgs<EnableBotInput>): Promise<EnableBotOutput> {
  return container.identityGateway.enableBot(input.userId);
}

/** The read and the insert share the transaction; that is what keeps the active one unique. */
export function enableBotProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: { userId: string },
  id: string,
  now: Date,
): EnableBotOutput {
  const active = ctx.aiClientConnectionRepository.findActiveBot();
  if (active !== null) {
    return { result: "alreadyEnabled", connectionId: active.entity.id };
  }
  const account = ctx.accountStore.find();
  if (account === null) {
    throw new SystemError(
      SystemErrorCode.DataIntegrityError,
      "The account row is missing",
    );
  }
  const connection = AiClientConnection.createBot(
    {
      id,
      userId: UserId.create(input.userId),
      createdAtResetVersion: account.resetVersion,
    },
    now,
  );
  ctx.aiClientConnectionRepository.insert(connection);
  return { result: "enabled", connectionId: connection.id };
}
