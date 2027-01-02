import type { Needs, UsecaseContainer } from "../types";

/**
 * What the AI presentation may reach: the one gateway that runs an AI
 * operation by its catalogued name, and nothing else on the container. The
 * projection lives outside `presentation/ai/` so that no source there names
 * a gateway at all (its allow-list test holds that).
 */
export type AiToolContainer = Needs<"aiOperationGateway">;

export function toAiToolContainer(
  container: UsecaseContainer,
): AiToolContainer {
  return { aiOperationGateway: container.aiOperationGateway };
}
