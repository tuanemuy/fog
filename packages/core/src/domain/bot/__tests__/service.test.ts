import { AiClientConnection } from "@repo/core/domain/identity/entity";
import {
  AiOperation,
  type AiOperationName,
  CLIENT_NAME_MAX_CODE_POINTS,
  isBotClientName,
  UserId,
} from "@repo/core/domain/identity/valueObject";
import { describe, expect, it } from "vitest";
import {
  type AwaitingApprovalState,
  ToolCall,
  type ToolCallState,
  ToolCallTransition,
} from "../entity";
import {
  BotActor,
  ConversationQuota,
  requiresApproval,
  ToolCallProgress,
} from "../service";
import {
  type ApprovableAiOperationName,
  type ApprovalMode,
  ConversationMessageId,
  MODEL_NAME_MAX_CODE_POINTS,
  ModelName,
  Provider,
  RecordedProvider,
  RecordedToolName,
  ToolCallError,
  ToolCallOutput,
} from "../valueObject";

const NOW = new Date("2026-09-08T00:00:00.000Z");
const NONE: ReadonlySet<ApprovableAiOperationName> = new Set();
const MODES: readonly ApprovalMode[] = [
  "askEveryWrite",
  "askDeletesOnly",
  "neverAsk",
];

describe("requiresApproval", () => {
  const asked = (
    mode: ApprovalMode,
    allowed: ReadonlySet<ApprovableAiOperationName> = NONE,
  ): readonly AiOperationName[] =>
    AiOperation.names.filter((name) => requiresApproval(name, mode, allowed));
  const kinds = (...wanted: readonly string[]) =>
    AiOperation.names.filter((name) =>
      wanted.includes(AiOperation.kindOf(name)),
    );

  it("askEveryWrite asks for every write and delete, and no read", () => {
    expect(asked("askEveryWrite")).toEqual(kinds("write", "delete"));
  });

  it("askDeletesOnly asks for deletes", () => {
    expect(asked("askDeletesOnly")).toEqual(kinds("delete"));
    expect(asked("askDeletesOnly")).toEqual(["delete"]);
  });

  it("neverAsk asks for nothing", () => {
    expect(asked("neverAsk")).toEqual([]);
  });

  it("always-allowed names are exempt in every mode, the others are not", () => {
    const allowed = new Set(["post_memo", "delete"] as const);
    expect(asked("askEveryWrite", allowed)).toEqual(
      kinds("write").filter((name) => name !== "post_memo"),
    );
    expect(asked("askDeletesOnly", allowed)).toEqual([]);
  });
});

const REQUESTED: ToolCallState = { status: "requested" };
const AWAITING: AwaitingApprovalState = {
  status: "awaitingApproval",
  observedTargetVersion: 3,
};
const SETTLED: readonly ToolCallState[] = [
  ToolCallTransition.complete(
    AWAITING,
    ToolCallOutput.fromSerialized("[]"),
    NOW,
  ),
  ToolCallTransition.fail(AWAITING, ToolCallError.targetChanged(), NOW),
  ToolCallTransition.reject(AWAITING, null, NOW),
  ToolCallTransition.cancel(AWAITING, NOW),
];

function toolCall(state: ToolCallState, tool = "post_memo"): ToolCall {
  return {
    ...ToolCall.request(
      {
        id: "tc-1",
        messageId: ConversationMessageId.create("m-2"),
        ordinal: 0,
        tool: "post_memo",
        input: "{}",
      },
      NOW,
    ),
    tool: RecordedToolName.reconstruct(tool),
    state,
  };
}

describe("ToolCallProgress.decide", () => {
  const decide = (
    call: ToolCall,
    mode: ApprovalMode = "askEveryWrite",
    alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName> = NONE,
  ) => ToolCallProgress.decide(call, { mode, alwaysAllowedTools });

  it("sends a call that needs approval to wait for it", () => {
    expect(decide(toolCall(REQUESTED))).toEqual({
      action: "awaitApproval",
      current: REQUESTED,
      operation: "post_memo",
    });
  });

  it("executes a call that the mode, the always-allowed set or its kind exempts", () => {
    const execute = { action: "execute", current: REQUESTED };
    expect(decide(toolCall(REQUESTED), "neverAsk")).toEqual({
      ...execute,
      operation: "post_memo",
    });
    expect(
      decide(toolCall(REQUESTED), "askEveryWrite", new Set(["post_memo"])),
    ).toEqual({ ...execute, operation: "post_memo" });
    expect(decide(toolCall(REQUESTED, "search"))).toEqual({
      ...execute,
      operation: "search",
    });
  });

  it.each(MODES)("refuses a name the catalogue dropped, under %s", (mode) => {
    expect(decide(toolCall(REQUESTED, "archive_memo"), mode)).toEqual({
      action: "unknownOperation",
      current: REQUESTED,
    });
  });

  it.each([AWAITING, ...SETTLED])(
    "replays $status, whatever the mode or the name",
    (state) => {
      for (const mode of MODES) {
        expect(decide(toolCall(state), mode)).toEqual({ action: "replay" });
      }
      expect(decide(toolCall(state, "archive_memo"))).toEqual({
        action: "replay",
      });
    },
  );
});

describe("ToolCallProgress.decideApproval", () => {
  it("approves what awaits approval", () => {
    expect(ToolCallProgress.decideApproval(toolCall(AWAITING))).toEqual({
      action: "approve",
      current: AWAITING,
      operation: "post_memo",
    });
  });

  it("refuses a name the catalogue dropped while it waited", () => {
    expect(
      ToolCallProgress.decideApproval(toolCall(AWAITING, "archive_memo")),
    ).toEqual({ action: "unknownOperation", current: AWAITING });
  });

  it("does not approve what never began to wait", () => {
    expect(ToolCallProgress.decideApproval(toolCall(REQUESTED))).toEqual({
      action: "notAwaitingApproval",
    });
  });

  it.each(SETTLED)("replays $status", (state) => {
    expect(ToolCallProgress.decideApproval(toolCall(state))).toEqual({
      action: "replay",
    });
  });
});

describe("ToolCallProgress.decideRejection", () => {
  it.each(["post_memo", "archive_memo"])(
    "rejects what awaits approval, in the catalogue or not (%s)",
    (tool) => {
      expect(
        ToolCallProgress.decideRejection(toolCall(AWAITING, tool)),
      ).toEqual({ action: "reject", current: AWAITING });
    },
  );

  it("does not reject what never began to wait", () => {
    expect(ToolCallProgress.decideRejection(toolCall(REQUESTED))).toEqual({
      action: "notAwaitingApproval",
    });
  });

  it.each(SETTLED)("replays $status", (state) => {
    expect(ToolCallProgress.decideRejection(toolCall(state))).toEqual({
      action: "replay",
    });
  });
});

describe("ToolCallProgress.awaitingOperation", () => {
  it("is the operation awaiting approval", () => {
    expect(ToolCallProgress.awaitingOperation(toolCall(AWAITING))).toBe(
      "post_memo",
    );
  });

  it("is null for a dropped name and in every other state", () => {
    expect(
      ToolCallProgress.awaitingOperation(toolCall(AWAITING, "archive_memo")),
    ).toBeNull();
    for (const state of [REQUESTED, ...SETTLED]) {
      expect(ToolCallProgress.awaitingOperation(toolCall(state))).toBeNull();
    }
  });
});

describe("ToolCallProgress.checkObservedTarget", () => {
  it.each([
    [3, 3, "unchanged"],
    [3, 4, "changed"],
    [3, 2, "changed"],
    [3, null, "changed"],
    [0, null, "changed"],
    [null, 0, "changed"],
    [null, null, "unchanged"],
  ] as const)("observed %s, now %s: %s", (observed, now, expected) => {
    expect(
      ToolCallProgress.checkObservedTarget(
        { status: "awaitingApproval", observedTargetVersion: observed },
        now,
      ),
    ).toBe(expected);
  });
});

describe("ConversationQuota", () => {
  it.each([
    [0, 0],
    [199, 0],
    [200, 1],
    [201, 2],
    [250, 51],
  ])("with %i conversations, starting one evicts %i", (existing, evicted) => {
    expect(ConversationQuota.evictionCountBeforeStart(existing)).toBe(evicted);
  });

  it("keeps 200", () => {
    expect(ConversationQuota.MAX_CONVERSATIONS).toBe(200);
  });
});

describe("BotActor", () => {
  const connection = AiClientConnection.createBot(
    {
      id: "conn-1",
      userId: UserId.create("user-1"),
      createdAtResetVersion: 0,
    },
    NOW,
  );

  it("acts as the bot connection, named after the message's provider and model", () => {
    expect(
      BotActor.forToolCall(connection, {
        provider: RecordedProvider.of("anthropic"),
        model: ModelName.create("claude-sonnet-4-5"),
      }),
    ).toEqual({
      kind: "aiClient",
      userId: "user-1",
      connectionId: "conn-1",
      clientName: "fog bot · Anthropic · claude-sonnet-4-5",
    });
  });

  it("keeps the recorded name of a provider that was dropped", () => {
    expect(
      BotActor.forToolCall(connection, {
        provider: RecordedProvider.reconstruct("mistral"),
        model: ModelName.create("large"),
      }).clientName,
    ).toBe("fog bot · mistral · large");
  });

  it("writes under a name that reads as the bot's, unlike an external client's", () => {
    const { clientName } = BotActor.forToolCall(connection, {
      provider: RecordedProvider.of("google"),
      model: ModelName.create("m"),
    });
    expect(isBotClientName(clientName)).toBe(true);
    for (const other of [
      "Claude Desktop",
      "fog",
      "fog botanist",
      "my fog bot · x",
    ]) {
      expect(isBotClientName(other), other).toBe(false);
    }
  });

  it.each(Provider.names)(
    "fits ClientName with the longest model name (%s)",
    (provider) => {
      const { clientName } = BotActor.forToolCall(connection, {
        provider: RecordedProvider.of(provider),
        model: ModelName.create("🙂".repeat(MODEL_NAME_MAX_CODE_POINTS)),
      });
      expect([...clientName].length).toBeLessThanOrEqual(
        CLIENT_NAME_MAX_CODE_POINTS,
      );
    },
  );
});
