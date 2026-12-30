import { isBusinessRuleError } from "@repo/core/domain/error";
import { IdentityErrorCode } from "@repo/core/domain/identity/errorCode";
import { describe, expect, it } from "vitest";
import {
  type AwaitingApprovalState,
  type OpenToolCallState,
  type RequestedState,
  ToolCall,
  ToolCallTransition,
} from "../entity";
import { BotErrorCode } from "../errorCode";
import {
  ConversationMessageId,
  ToolCallError,
  ToolCallOutput,
} from "../valueObject";

const NOW = new Date("2026-09-08T00:00:00.000Z");
const LATER = new Date("2026-09-08T01:00:00.000Z");
const REQUESTED: RequestedState = { status: "requested" };
const AWAITING: AwaitingApprovalState = {
  status: "awaitingApproval",
  observedTargetVersion: 3,
};
const OPEN: readonly OpenToolCallState[] = [REQUESTED, AWAITING];

function businessCodeOf(fn: () => unknown): string | null {
  try {
    fn();
  } catch (error) {
    if (isBusinessRuleError(error)) return error.code;
    throw error;
  }
  return null;
}

const PARAMS = {
  id: "tc-1",
  messageId: ConversationMessageId.create("m-2"),
  ordinal: 1,
  tool: "update_memo",
  input: '{"id":"memo-1","body":"x"}',
};

describe.each([
  ["request", ToolCall.request],
  [
    "recordInvalidInput",
    (params: typeof PARAMS, now: Date) =>
      ToolCall.recordInvalidInput({ ...params, violation: "bad" }, now),
  ],
])("ToolCall.%s", (_name, make) => {
  it("records what was asked for, unexecuted", () => {
    const { state: _state, ...recorded } = make(PARAMS, NOW);
    expect(recorded).toEqual({ ...PARAMS, requestedAt: NOW });
  });

  it.each(["hard_delete_trash_item", "toString", ""])(
    "refuses the name %j, which the catalogue does not hold",
    (tool) => {
      expect(businessCodeOf(() => make({ ...PARAMS, tool }, NOW))).toBe(
        IdentityErrorCode.UnknownAiOperation,
      );
    },
  );

  it("refuses a blank id, input that is not JSON and input that is too large", () => {
    expect(businessCodeOf(() => make({ ...PARAMS, id: " " }, NOW))).toBe(
      BotErrorCode.InvalidToolCallId,
    );
    expect(businessCodeOf(() => make({ ...PARAMS, input: "{" }, NOW))).toBe(
      BotErrorCode.InvalidToolCallInput,
    );
    expect(
      businessCodeOf(() =>
        make({ ...PARAMS, input: `"${"a".repeat(1_800_000)}"` }, NOW),
      ),
    ).toBe(BotErrorCode.ToolCallInputTooLarge);
  });
});

describe("the state a tool call is born in", () => {
  it("is requested when the input conforms", () => {
    expect(ToolCall.request(PARAMS, NOW).state).toEqual(REQUESTED);
  });

  it("is failed, settled at once, when it does not", () => {
    expect(
      ToolCall.recordInvalidInput(
        { ...PARAMS, violation: "body: required" },
        NOW,
      ).state,
    ).toEqual({
      status: "failed",
      error: {
        kind: "validation",
        code: "TOOL_INPUT_SCHEMA_VIOLATION",
        message: "body: required",
      },
      settledAt: NOW,
    });
  });
});

describe("ToolCallTransition", () => {
  it.each([7, 0, null])(
    "awaitApproval keeps the version observed on the target (%s)",
    (version) => {
      expect(ToolCallTransition.awaitApproval(REQUESTED, version)).toEqual({
        status: "awaitingApproval",
        observedTargetVersion: version,
      });
    },
  );

  // toEqual on the whole state: nothing of the wait survives the settling.
  it.each(OPEN)("completes, fails and cancels from $status", (current) => {
    const output = ToolCallOutput.fromSerialized("[]");
    const error = ToolCallError.targetChanged();

    expect(ToolCallTransition.complete(current, output, LATER)).toEqual({
      status: "completed",
      output: { content: "[]", truncated: false },
      settledAt: LATER,
    });
    expect(ToolCallTransition.fail(current, error, LATER)).toEqual({
      status: "failed",
      error,
      settledAt: LATER,
    });
    expect(ToolCallTransition.cancel(current, LATER)).toEqual({
      status: "cancelled",
      settledAt: LATER,
    });
  });

  it("rejects with the reason given, or none", () => {
    expect(
      ToolCallTransition.reject(AWAITING, " まだ残しておきたい ", LATER),
    ).toEqual({
      status: "rejected",
      reason: "まだ残しておきたい",
      settledAt: LATER,
    });
    for (const blank of [null, "", "  "]) {
      expect(
        ToolCallTransition.reject(AWAITING, blank, LATER).reason,
      ).toBeNull();
    }
    expect(
      businessCodeOf(() =>
        ToolCallTransition.reject(AWAITING, "あ".repeat(1_000), LATER),
      ),
    ).toBe(BotErrorCode.RejectionReasonTooLong);
  });

  it("has no arrow out of a settled state, by type", () => {
    const cancelled = ToolCallTransition.cancel(REQUESTED, NOW);
    const output = ToolCallOutput.fromSerialized("[]");
    const error = ToolCallError.unknownOperation();
    const refusedByType = () => [
      // @ts-expect-error settled
      ToolCallTransition.awaitApproval(cancelled, null),
      // @ts-expect-error settled
      ToolCallTransition.complete(cancelled, output, NOW),
      // @ts-expect-error settled
      ToolCallTransition.fail(cancelled, error, NOW),
      // @ts-expect-error settled
      ToolCallTransition.reject(cancelled, null, NOW),
      // @ts-expect-error settled
      ToolCallTransition.cancel(cancelled, NOW),
      // @ts-expect-error a wait does not begin twice
      ToolCallTransition.awaitApproval(AWAITING, null),
      // @ts-expect-error only what awaits approval can be rejected
      ToolCallTransition.reject(REQUESTED, null, NOW),
    ];
    expect(refusedByType).toBeTypeOf("function");
  });
});
