import {
  AiOperation,
  type AiOperationName,
} from "@repo/core/domain/identity/valueObject";
import { AI_OPERATION_DESCRIPTIONS } from "./description";
import { aiOperationInputJsonSchema } from "./inputSchema";

/** An operation as a client or a model is offered it; MCP, REST and the bot share it. */
export type AiToolDefinition = Readonly<{
  name: AiOperationName;
  description: string;
  inputSchema: Record<string, unknown>;
}>;

export function aiToolDefinition(name: AiOperationName): AiToolDefinition {
  return {
    name,
    description: AI_OPERATION_DESCRIPTIONS[name],
    inputSchema: aiOperationInputJsonSchema(name),
  };
}

export function aiToolDefinitions(): readonly AiToolDefinition[] {
  return AiOperation.names.map(aiToolDefinition);
}
