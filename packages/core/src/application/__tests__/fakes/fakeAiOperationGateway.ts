import type { AiOperationGateway } from "../../ai/gateway";

const AI_OPERATION_GATEWAY_METHODS = [
  "executeAiOperation",
] as const satisfies readonly (keyof AiOperationGateway)[];

type Exhaustive<T extends readonly (keyof AiOperationGateway)[]> =
  Exclude<keyof AiOperationGateway, T[number]> extends never ? T : never;
const _aiOperationGatewayRoster: Exhaustive<
  typeof AI_OPERATION_GATEWAY_METHODS
> = AI_OPERATION_GATEWAY_METHODS;
void _aiOperationGatewayRoster;

/** Total `AiOperationGateway` whose every entry throws through `trip` unless overridden. */
export function trippingAiOperationGateway(
  trip: (name: keyof AiOperationGateway) => never,
  overrides: Partial<AiOperationGateway> = {},
): AiOperationGateway {
  const gateway = {} as Record<keyof AiOperationGateway, unknown>;
  for (const name of AI_OPERATION_GATEWAY_METHODS) {
    gateway[name] = overrides[name] ?? (() => trip(name));
  }
  return gateway as unknown as AiOperationGateway;
}
