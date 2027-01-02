import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import type { Needs, ServiceArgs } from "../types";
import type { ExecuteAiOperationDto } from "./gateway";

export type ExecuteAiOperationInput<
  N extends AiOperationName = AiOperationName,
> = ExecuteAiOperationDto<N> & Readonly<{ userId: string }>;

/** The MCP / REST entry: the operation runs in a unit of work of its own. */
export async function executeAiOperation<N extends AiOperationName>({
  container,
  input,
}: ServiceArgs<
  ExecuteAiOperationInput<N>,
  Needs<"aiOperationGateway">
>): Promise<unknown> {
  const { userId, ...operation } = input;
  return container.aiOperationGateway.executeAiOperation(userId, operation);
}
