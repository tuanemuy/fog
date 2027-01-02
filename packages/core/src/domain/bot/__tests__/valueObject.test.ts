import {
  isBusinessRuleError,
  isRehydrationError,
} from "@repo/core/domain/error";
import {
  AiOperation,
  type AiOperationName,
} from "@repo/core/domain/identity/valueObject";
import { describe, expect, it } from "vitest";
import { BotErrorCode } from "../errorCode";
import {
  ApprovableAiOperationName,
  ApprovalMode,
  AssistantMessageText,
  ConversationId,
  ConversationListCursor,
  ConversationMessageId,
  ConversationTitle,
  DigestText,
  FIRST_MESSAGE_HEAD_LENGTH,
  GuidanceRevision,
  LATEST_MESSAGE_HEAD_LENGTH,
  MessageSeq,
  ModelName,
  Provider,
  RecordedProvider,
  RecordedToolName,
  RejectionReason,
  SystemPromptText,
  ToolCallError,
  ToolCallId,
  ToolCallInput,
  ToolCallOutput,
  UserMessageText,
} from "../valueObject";

const EMOJI = "🙂";

function businessCodeOf(fn: () => unknown): string | null {
  try {
    fn();
  } catch (error) {
    if (isBusinessRuleError(error)) return error.code;
    throw error;
  }
  return null;
}

function caughtFrom(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

describe.each([
  ["ConversationId", ConversationId, BotErrorCode.InvalidConversationId],
  [
    "ConversationMessageId",
    ConversationMessageId,
    BotErrorCode.InvalidMessageId,
  ],
  ["ToolCallId", ToolCallId, BotErrorCode.InvalidToolCallId],
])("%s", (_name, id, code) => {
  it("trims and refuses blanks", () => {
    expect(id.create(" x-1 ")).toBe("x-1");
    expect(businessCodeOf(() => id.create(""))).toBe(code);
    expect(businessCodeOf(() => id.create(" \n "))).toBe(code);
  });
});

describe.each([
  ["MessageSeq", MessageSeq, BotErrorCode.InvalidMessageSeq],
  ["GuidanceRevision", GuidanceRevision, BotErrorCode.InvalidGuidanceRevision],
])("%s", (_name, vo, code) => {
  it("accepts integers from 1", () => {
    expect(vo.create(1)).toBe(1);
    expect(vo.create(4321)).toBe(4321);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %s",
    (raw) => {
      expect(businessCodeOf(() => vo.create(raw))).toBe(code);
    },
  );
});

it("MessageSeq.first is 1", () => {
  expect(MessageSeq.first()).toBe(1);
});

describe("text bounds, in code points", () => {
  it.each([
    [
      "ConversationTitle",
      ConversationTitle.create,
      100,
      BotErrorCode.ConversationTitleTooLong,
    ],
    [
      "UserMessageText",
      UserMessageText.create,
      20_000,
      BotErrorCode.UserMessageTooLong,
    ],
    [
      "AssistantMessageText",
      AssistantMessageText.create,
      100_000,
      BotErrorCode.AssistantMessageTooLong,
    ],
    ["DigestText", DigestText.create, 100_000, BotErrorCode.DigestTooLong],
    ["ModelName", ModelName.create, 64, BotErrorCode.InvalidModelName],
    [
      "RejectionReason",
      RejectionReason.create,
      500,
      BotErrorCode.RejectionReasonTooLong,
    ],
    [
      "SystemPromptText",
      SystemPromptText.create,
      20_000,
      BotErrorCode.SystemPromptTooLong,
    ],
  ])(
    "%s takes its maximum and refuses one more",
    (_name, create, max, code) => {
      for (const char of ["あ", EMOJI]) {
        const longest = char.repeat(max);
        expect(create(longest)).toBe(longest);
        expect(businessCodeOf(() => create(longest + char))).toBe(code);
      }
    },
  );
});

describe("emptiness", () => {
  it.each([
    [
      "ConversationTitle",
      ConversationTitle.create,
      BotErrorCode.EmptyConversationTitle,
    ],
    ["UserMessageText", UserMessageText.create, BotErrorCode.EmptyUserMessage],
    ["DigestText", DigestText.create, BotErrorCode.EmptyDigest],
    ["ModelName", ModelName.create, BotErrorCode.InvalidModelName],
    [
      "SystemPromptText",
      SystemPromptText.create,
      BotErrorCode.EmptySystemPrompt,
    ],
  ])("%s refuses blanks", (_name, create, code) => {
    for (const raw of ["", "   ", "\n\t"]) {
      expect(businessCodeOf(() => create(raw))).toBe(code);
    }
  });

  it("a bot message may be empty", () => {
    expect(AssistantMessageText.create("")).toBe("");
  });

  it.each([null, "", "  \n "])(
    "a rejection reason of %j is no reason",
    (raw) => {
      expect(RejectionReason.create(raw)).toBeNull();
    },
  );
});

describe("what is kept of the raw text", () => {
  it.each([
    ["UserMessageText", UserMessageText.create],
    ["AssistantMessageText", AssistantMessageText.create],
    ["DigestText", DigestText.create],
    ["SystemPromptText", SystemPromptText.create],
  ])("%s keeps surrounding whitespace and line breaks", (_name, create) => {
    expect(create("  a\nb  ")).toBe("  a\nb  ");
  });

  it.each([
    ["ConversationTitle", ConversationTitle.create],
    ["ModelName", ModelName.create],
    ["RejectionReason", RejectionReason.create],
  ])("%s is trimmed, and measured after trimming", (_name, create) => {
    expect(create("\n a b \n")).toBe("a b");
    expect(create(`${" ".repeat(600)}a`)).toBe("a");
  });
});

describe("ConversationTitle", () => {
  it.each(["a\nb", "a\rb", "a\r\nb"])("refuses the line break in %j", (raw) => {
    expect(businessCodeOf(() => ConversationTitle.create(raw))).toBe(
      BotErrorCode.ConversationTitleMultiline,
    );
  });
});

describe("ModelName", () => {
  it("takes any name of the right form", () => {
    expect(ModelName.create("my-own-model-x")).toBe("my-own-model-x");
  });

  it.each(["a\nb", "a\tb", "a\u0000b", "a\u007fb", "a\u0085b", "a\u2028b"])(
    "refuses the control character in %j",
    (raw) => {
      expect(businessCodeOf(() => ModelName.create(raw))).toBe(
        BotErrorCode.InvalidModelName,
      );
    },
  );
});

describe("message heads", () => {
  it("are 100 code points each", () => {
    expect(FIRST_MESSAGE_HEAD_LENGTH).toBe(100);
    expect(LATEST_MESSAGE_HEAD_LENGTH).toBe(100);
  });
});

describe("Provider", () => {
  it.each([
    ["anthropic", "Anthropic"],
    ["openai", "OpenAI"],
    ["google", "Google"],
  ])("%s is displayed as %s", (raw, displayName) => {
    expect(Provider.displayName(Provider.create(raw))).toBe(displayName);
  });

  it("names exactly the three", () => {
    expect(Provider.names).toEqual(["anthropic", "openai", "google"]);
  });

  it.each(["mistral", "", "Anthropic", " google", "toString"])(
    "refuses %j",
    (raw) => {
      expect(businessCodeOf(() => Provider.create(raw))).toBe(
        BotErrorCode.UnsupportedProvider,
      );
    },
  );
});

describe("RecordedToolName", () => {
  it("resolves every name of the catalogue back to itself", () => {
    for (const name of AiOperation.names) {
      expect(RecordedToolName.resolve(RecordedToolName.of(name))).toBe(name);
    }
  });

  it("still reads a name the catalogue has dropped, resolving it to null", () => {
    const recorded = RecordedToolName.reconstruct("archive_memo");
    expect(recorded).toBe("archive_memo");
    expect(RecordedToolName.resolve(recorded)).toBeNull();
    expect(
      RecordedToolName.resolve(RecordedToolName.reconstruct("toString")),
    ).toBeNull();
  });

  it("reports a blank row as broken storage", () => {
    expect(
      isRehydrationError(caughtFrom(() => RecordedToolName.reconstruct(" "))),
    ).toBe(true);
  });
});

describe("RecordedProvider", () => {
  it("displays a current provider by its name and a dropped one as recorded", () => {
    expect(RecordedProvider.displayName(RecordedProvider.of("anthropic"))).toBe(
      "Anthropic",
    );
    expect(
      RecordedProvider.displayName(RecordedProvider.reconstruct("mistral")),
    ).toBe("mistral");
    expect(
      RecordedProvider.displayName(RecordedProvider.reconstruct("toString")),
    ).toBe("toString");
  });

  it("reports a blank row as broken storage", () => {
    expect(
      isRehydrationError(caughtFrom(() => RecordedProvider.reconstruct(""))),
    ).toBe(true);
  });
});

describe("ApprovableAiOperationName", () => {
  it("keeps writes and deletes and refuses reads", () => {
    const approvable = AiOperation.names.filter(
      (name) => ApprovableAiOperationName.narrow(name) !== null,
    );
    expect(approvable).toEqual(
      AiOperation.names.filter((name) => AiOperation.kindOf(name) !== "read"),
    );
    expect(ApprovableAiOperationName.narrow("delete")).toBe("delete");
    expect(ApprovableAiOperationName.narrow("search")).toBeNull();
  });

  it("has no read operation in its type", () => {
    const read: AiOperationName = "search";
    // @ts-expect-error a read can never be always allowed
    const approvable: ApprovableAiOperationName = read;
    expect(approvable).toBe("search");
  });
});

describe("ToolCallInput", () => {
  const MAX_BYTES = 1_800_000;

  it("keeps the serialized text as it is", () => {
    expect(ToolCallInput.create('{ "body": "a" }')).toBe('{ "body": "a" }');
    expect(ToolCallInput.create("null")).toBe("null");
  });

  it.each(["", "{", "undefined", "{'a':1}"])("refuses %j as JSON", (raw) => {
    expect(businessCodeOf(() => ToolCallInput.create(raw))).toBe(
      BotErrorCode.InvalidToolCallInput,
    );
  });

  // 2 quotes + 3 bytes per character: 599,999 characters reach 1,799,999 bytes.
  it("is bounded in UTF-8 bytes, not in characters", () => {
    const body = "あ".repeat(599_999);
    const longest = `"${body}a"`;
    expect(utf8Bytes(longest)).toBe(MAX_BYTES);
    expect(ToolCallInput.create(longest)).toBe(longest);

    const over = `"${body}ab"`;
    expect(utf8Bytes(over)).toBe(MAX_BYTES + 1);
    expect(businessCodeOf(() => ToolCallInput.create(over))).toBe(
      BotErrorCode.ToolCallInputTooLarge,
    );
  });
});

describe("ToolCallOutput", () => {
  it("caps the content at 500,000 bytes", () => {
    expect(ToolCallOutput.MAX_BYTES).toBe(500_000);
  });

  it("keeps an output of exactly the maximum whole", () => {
    const longest = "a".repeat(ToolCallOutput.MAX_BYTES);
    expect(ToolCallOutput.fromSerialized(longest)).toEqual({
      content: longest,
      truncated: false,
    });
    expect(ToolCallOutput.fromSerialized("")).toEqual({
      content: "",
      truncated: false,
    });
  });

  it("cuts one byte more and says so", () => {
    const output = ToolCallOutput.fromSerialized(
      "a".repeat(ToolCallOutput.MAX_BYTES + 1),
    );
    expect(output.content).toHaveLength(ToolCallOutput.MAX_BYTES);
    expect(output.truncated).toBe(true);
  });

  it.each([
    ["あ", 3],
    [EMOJI, 4],
  ])("never cuts through %s", (char, bytes) => {
    const serialized = `a${char.repeat(200_000)}`;
    const { content, truncated } = ToolCallOutput.fromSerialized(serialized);
    const kept = Math.floor((ToolCallOutput.MAX_BYTES - 1) / bytes);

    expect(content).toBe(`a${char.repeat(kept)}`);
    expect(utf8Bytes(content)).toBeLessThanOrEqual(ToolCallOutput.MAX_BYTES);
    expect(truncated).toBe(true);
  });
});

describe("ToolCallError", () => {
  it("records a classified failure, a missing code as the empty string", () => {
    expect(
      ToolCallError.of({
        kind: "notFound",
        code: null,
        message: "memo not found",
      }),
    ).toEqual({ kind: "notFound", code: "", message: "memo not found" });
    expect(
      ToolCallError.of({ kind: "business", code: "EMPTY_BODY", message: "m" }),
    ).toEqual({ kind: "business", code: "EMPTY_BODY", message: "m" });
  });

  it.each(["a", EMOJI])(
    "cuts the code at 64 and the message at 1,000 code points (%s)",
    (char) => {
      const longest = {
        kind: "conflict",
        code: char.repeat(64),
        message: char.repeat(1_000),
      } as const;
      expect(ToolCallError.of(longest)).toEqual(longest);
      expect(
        ToolCallError.of({
          kind: "conflict",
          code: `${longest.code}b`,
          message: `${longest.message}b`,
        }),
      ).toEqual(longest);
    },
  );

  it("names the failures recorded without being thrown", () => {
    expect(ToolCallError.invalidInput("body: required")).toEqual({
      kind: "validation",
      code: "TOOL_INPUT_SCHEMA_VIOLATION",
      message: "body: required",
    });
    expect(ToolCallError.unknownOperation()).toMatchObject({
      kind: "validation",
      code: "UNKNOWN_AI_OPERATION",
    });
    expect(ToolCallError.targetChanged()).toMatchObject({
      kind: "conflict",
      code: "TARGET_CHANGED_WHILE_AWAITING",
    });
  });

  it("cuts an overlong violation instead of failing", () => {
    expect(ToolCallError.invalidInput("x".repeat(1_001)).message).toHaveLength(
      1_000,
    );
  });
});

describe("ApprovalMode", () => {
  it.each(["askEveryWrite", "askDeletesOnly", "neverAsk"])(
    "accepts %s",
    (raw) => {
      expect(ApprovalMode.create(raw)).toBe(raw);
    },
  );

  it.each(["always", "", "NEVERASK"])("refuses %j", (raw) => {
    expect(businessCodeOf(() => ApprovalMode.create(raw))).toBe(
      BotErrorCode.UnsupportedApprovalMode,
    );
  });
});

it("ConversationListCursor leaves every judgement to the adapter that encoded it", () => {
  expect(ConversationListCursor.create("opaque")).toBe("opaque");
  expect(ConversationListCursor.create("")).toBe("");
});
