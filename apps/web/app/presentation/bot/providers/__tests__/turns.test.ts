import { aiToolDefinitions } from "@repo/core/application/ai/toolDefinition";
import { describe, expect, it } from "vitest";
import {
  botMessage,
  completedWith,
  userMessage,
} from "../../__tests__/messages";
import { type Turn, toTurns } from "../turns";

const AT = new Date("2026-06-18T01:24:00.000Z");
const TOOLS = aiToolDefinitions();

const turnsOf = (content: Partial<Parameters<typeof toTurns>[0]>) =>
  toTurns({
    digest: null,
    messages: [],
    omitsOlderMessages: false,
    tools: TOOLS,
    ...content,
  });

const user = (turn: Turn | undefined) => {
  if (turn?.role !== "user") throw new Error("not a user's turn");
  return turn;
};

describe("toTurns", () => {
  it("opens with the digest and then the mark of what was left out", () => {
    const [opening, ...rest] = turnsOf({
      digest: "散歩の相談",
      omitsOlderMessages: true,
      messages: [botMessage(4, "続きです"), userMessage(5, "ありがとう")],
    });

    expect(user(opening).texts).toEqual([
      expect.stringContaining("散歩の相談"),
      expect.stringContaining("省いて"),
    ]);
    expect(rest.map(({ role }) => role)).toEqual(["assistant", "user"]);
  });

  it("puts the opening and a user's first message in one turn", () => {
    const turns = turnsOf({
      digest: "散歩の相談",
      messages: [userMessage(5, "続けて")],
    });

    expect(turns).toHaveLength(1);
    expect(user(turns[0]).texts).toEqual([
      expect.stringContaining("散歩の相談"),
      "続けて",
    ]);
  });

  it("adds no opening to a conversation sent whole", () => {
    expect(turnsOf({ messages: [userMessage(1, "こんにちは")] })).toEqual([
      { role: "user", toolResults: [], texts: ["こんにちは"] },
    ]);
  });

  it("gives an attached memo's id, date and body, or says it was deleted", () => {
    const memoId = "memo-1" as never;
    const [turn] = turnsOf({
      messages: [
        userMessage(1, "相談", {
          memoId,
          memo: { body: "朝の散歩", postedAt: AT },
        }),
        userMessage(2, "別の相談", { memoId, memo: null }),
      ],
    });

    expect(user(turn).texts).toEqual([
      expect.stringMatching(
        /^相談[\s\S]*memo-1[\s\S]*2026-06-18T01:24:00\.000Z[\s\S]*朝の散歩$/,
      ),
      expect.stringMatching(/^別の相談[\s\S]*削除されたメモ[\s\S]*memo-1/),
    ]);
  });

  it("answers every call, in order, ahead of the user's next message", () => {
    const turns = turnsOf({
      messages: [
        userMessage(1, "消して"),
        botMessage(2, "", [
          { tool: "search", state: completedWith("[]") },
          { tool: "search", state: completedWith("[1]", true) },
          {
            tool: "delete",
            state: {
              status: "rejected",
              reason: "まだ消さない",
              settledAt: AT,
            },
          },
          {
            tool: "delete",
            state: { status: "rejected", reason: null, settledAt: AT },
          },
          {
            tool: "delete",
            state: {
              status: "failed",
              error: {
                kind: "conflict",
                code: "TARGET_CHANGED_WHILE_AWAITING",
                message: "変わりました",
              },
              settledAt: AT,
            },
          },
          { tool: "delete", state: { status: "cancelled", settledAt: AT } },
        ]),
        userMessage(3, "やっぱりやめる"),
      ],
    });

    expect(turns.map(({ role }) => role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    const { toolResults, texts } = user(turns[2]);
    expect(texts).toEqual(["やっぱりやめる"]);
    expect(toolResults.map(({ callId }) => callId)).toEqual([
      "t2-0",
      "t2-1",
      "t2-2",
      "t2-3",
      "t2-4",
      "t2-5",
    ]);
    expect(toolResults.map(({ isError }) => isError)).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
    const contents = toolResults.map(({ content }) => content);
    expect(contents[0]).toBe("[]");
    expect(contents[1]).toMatch(/^\[1\]\n.*切り詰め/);
    expect(contents[2]).toMatch(/拒否[\s\S]*まだ消さない/);
    expect(contents[3]).toMatch(/拒否/);
    expect(contents[3]).not.toMatch(/理由/);
    expect(JSON.parse(contents[4] ?? "")).toEqual({
      error: {
        kind: "conflict",
        code: "TARGET_CHANGED_WHILE_AWAITING",
        message: "変わりました",
      },
    });
    expect(contents[5]).toMatch(/取り消し/);
  });

  it("sends calls and results as text when no tool is offered", () => {
    const turns = turnsOf({
      tools: [],
      messages: [
        userMessage(1, "探して"),
        botMessage(2, "探します", [
          {
            tool: "search",
            input: { keyword: "散歩" },
            state: completedWith("見つかった2件"),
          },
        ]),
        botMessage(3, "2件ありました"),
        userMessage(4, "ありがとう"),
      ],
    });

    expect(turns.map(({ role }) => role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    expect(turns[1]).toMatchObject({ toolCalls: [] });
    expect(turns[1]).toHaveProperty(
      "text",
      expect.stringMatching(
        /探します[\s\S]*search[\s\S]*散歩[\s\S]*見つかった2件[\s\S]*2件ありました/,
      ),
    );
  });

  it("closes with a user's turn when the material ends on the bot's", () => {
    const turns = turnsOf({
      tools: [],
      messages: [userMessage(1, "探して"), botMessage(2, "ありません")],
    });

    expect(user(turns.at(-1)).texts).toHaveLength(1);
  });

  it("marks a reply stopped before any text, since none may be empty", () => {
    const turns = turnsOf({
      messages: [
        userMessage(1, "探して"),
        botMessage(2, "", [], { completion: "stopped" }),
        userMessage(3, "もう一度"),
      ],
    });

    expect(turns[1]).toHaveProperty("text", expect.stringContaining("止め"));
  });

  it("does not call a reply stopped that made calls without a text", () => {
    const [, reply] = turnsOf({
      messages: [
        userMessage(1, "探して"),
        botMessage(2, "", [{ tool: "search", state: completedWith("[]") }]),
      ],
    });

    expect(reply).toMatchObject({ role: "assistant", text: "" });
  });
});
