import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import type { AiClientActorDto } from "../identity/actorDto";
import type { AiOperationInput } from "./inputSchema";

/** `input` has passed the operation's schema at the transport boundary. */
export type ExecuteAiOperationDto<N extends AiOperationName = AiOperationName> =
  Readonly<{
    name: N;
    input: AiOperationInput<N>;
    actor: AiClientActorDto;
  }>;

/** The one entry an external AI client has into the User Data DO. */
export interface AiOperationGateway {
  executeAiOperation(
    userId: string,
    input: ExecuteAiOperationDto,
  ): Promise<unknown>;
}
