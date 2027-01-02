import { AiOperation } from "@repo/core/domain/identity/valueObject";
import { checkAiOperationInput } from "../ai/inputSchema";
import { ValidationError } from "../errors";
import type { AssistantMessageBodyDto, CheckedToolCallDto } from "./gateway";

export type ProposedToolCall = Readonly<{ tool: string; input: unknown }>;

/**
 * The transport boundary of `appendAssistantMessage`: what a provider
 * answered, held against the catalogue and the input schemas. An unknown
 * name refuses the whole message; an input that misses its schema does not,
 * and is recorded as a failure the model gets to read.
 */
export function checkAssistantMessageBody({
  completion,
  toolCalls,
}: Readonly<{
  completion: "complete" | "stopped";
  toolCalls: readonly ProposedToolCall[];
}>): AssistantMessageBodyDto {
  if (completion === "complete") {
    return { completion, toolCalls: toolCalls.map(checkToolCall) };
  }
  if (toolCalls.length > 0) {
    throw new ValidationError(
      "STOPPED_WITH_TOOL_CALLS",
      "A stopped message carries no tool call",
    );
  }
  return { completion };
}

function checkToolCall({ tool, input }: ProposedToolCall): CheckedToolCallDto {
  const operation = AiOperation.names.find((name) => name === tool);
  if (operation === undefined) {
    throw new ValidationError(
      "UNKNOWN_TOOL",
      "The message calls a tool that does not exist",
    );
  }
  const checked = checkAiOperationInput(operation, input);
  const recorded = { tool: operation, input: JSON.stringify(input ?? null) };
  return checked.conformance === "conforms"
    ? { ...recorded, conformance: "conforms" }
    : {
        ...recorded,
        conformance: "violates",
        violation: checked.violation,
      };
}
