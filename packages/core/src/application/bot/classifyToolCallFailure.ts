import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import {
  ToolCallError,
  type ToolCallFailureKind,
} from "@repo/core/domain/bot/valueObject";

const FAILURE_KINDS = [
  "business",
  "notFound",
  "conflict",
  "validation",
] as const satisfies readonly ToolCallFailureKind[];

const BOT_ERROR_CODES: ReadonlySet<string> = new Set(
  Object.values(BotErrorCode),
);

/**
 * Which failures of a tool call's execution are the AI operation's own and
 * go to the model as the call's result. `null` for the rest, which reach
 * the screen: the bot's own codes, a lost race, and anything unexpected.
 */
export function classifyToolCallFailure(
  failure: Readonly<{ kind: string; code: string | null; message: string }>,
): ToolCallError | null {
  const kind = FAILURE_KINDS.find((name) => name === failure.kind);
  if (kind === undefined) return null;
  if (
    failure.code !== null &&
    (failure.code === "OPTIMISTIC_LOCK_FAILURE" ||
      BOT_ERROR_CODES.has(failure.code))
  ) {
    return null;
  }
  return ToolCallError.of({
    kind,
    code: failure.code,
    message: failure.message,
  });
}
