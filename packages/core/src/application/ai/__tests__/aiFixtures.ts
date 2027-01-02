import type {
  createTestContainer,
  registerTestUser,
} from "@repo/core/adapters/cloudflare/__tests__/testContainer";
import { executeAiOperation } from "@repo/core/application/ai/executeAiOperation";
import { AI_OPERATION_INPUT_SCHEMAS } from "@repo/core/application/ai/inputSchema";
import type { AiClientActorDto } from "@repo/core/application/identity/actorDto";
import { approveAiClientAuthorization } from "@repo/core/application/identity/approveAiClientAuthorization";
import type { AiOperationName } from "@repo/core/domain/identity/valueObject";

type Container = ReturnType<typeof createTestContainer>;
export type RegisteredUser = Awaited<ReturnType<typeof registerTestUser>>;

export async function aiActor(
  container: Container,
  userId: string,
  clientName = "Claude",
): Promise<AiClientActorDto> {
  const { connectionId } = await approveAiClientAuthorization({
    container,
    input: { userId, clientName },
  });
  return { kind: "aiClient", userId, connectionId, clientName };
}

/** An operation as MCP and REST call it: the schema at the boundary, then the one RPC. */
export function aiCaller(container: Container, actor: AiClientActorDto) {
  // biome-ignore lint/suspicious/noExplicitAny: the output is `unknown` at the entry; each suite asserts its shape
  return async (name: AiOperationName, input: unknown): Promise<any> =>
    executeAiOperation({
      container,
      input: {
        userId: actor.userId,
        actor,
        name,
        input: AI_OPERATION_INPUT_SCHEMAS[name].parse(input),
      },
    });
}
