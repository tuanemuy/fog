import { describe, expect, it } from "vitest";
import {
  compactionMaterial,
  estimateContext,
  estimateTokens,
  isNearLimit,
  loweredLimit,
  planContext,
} from "../contextWindow";
import { botMessage, completedWith, userMessage } from "./messages";

const digestOf = (coversThroughSeq: number) => ({
  text: "要約",
  coversThroughSeq,
  provider: "anthropic",
  model: "claude-sonnet-5",
  createdAt: new Date(0),
});

const contextOf = (
  messages: Parameters<typeof planContext>[0]["messages"],
  digest: string | null = null,
) => ({ systemPrompt: "指示", digest, messages, tools: [] });

describe("estimateTokens", () => {
  it("counts code points, those outside ASCII heavier", () => {
    expect(estimateTokens("a".repeat(300))).toBe(100);
    expect(estimateTokens("あ".repeat(100))).toBe(120);
    expect(estimateTokens("😀".repeat(100))).toBe(120);
  });
});

describe("limits", () => {
  it("is near from 80%", () => {
    expect(isNearLimit(799, 1_000)).toBe(false);
    expect(isNearLimit(800, 1_000)).toBe(true);
  });

  it("falls below what was refused, and never rises", () => {
    expect(loweredLimit(1_000, 500)).toBe(400);
    expect(loweredLimit(1_000, 5_000)).toBe(800);
  });
});

describe("compactionMaterial", () => {
  const messages = [
    userMessage(1, "質問"),
    botMessage(2, "返事"),
    userMessage(3, "次"),
    botMessage(4, "", [{ tool: "search", state: completedWith("結果") }]),
  ];

  it("reaches the last message once its calls are settled", () => {
    expect(compactionMaterial(null, messages)?.coversThroughSeq).toBe(4);
    expect(compactionMaterial(digestOf(2), messages)).toMatchObject({
      digest: "要約",
      messages: [{ seq: 3 }, { seq: 4 }],
    });
  });

  it.each([
    { status: "requested" } as const,
    { status: "awaitingApproval", referencedItems: [] } as const,
  ])("stops before an open call: %j", (state) => {
    const open = botMessage(4, "", [
      { tool: "search", state: completedWith("結果") },
      { tool: "post_memo", state },
    ]);
    expect(
      compactionMaterial(null, [...messages.slice(0, 3), open])
        ?.coversThroughSeq,
    ).toBe(3);
  });

  it("is nothing where a digest would reach no further", () => {
    expect(compactionMaterial(digestOf(4), messages)).toBeNull();
    expect(compactionMaterial(digestOf(2), messages.slice(0, 3))).toBeNull();
    expect(compactionMaterial(null, messages.slice(0, 1))).toBeNull();
  });
});

describe("planContext", () => {
  const conversation = [
    userMessage(1, "あ".repeat(100)),
    botMessage(2, "い".repeat(100)),
    userMessage(3, "う".repeat(100)),
  ];
  const whole = estimateContext(contextOf(conversation, "要約"));

  it("sends everything that fits exactly", () => {
    expect(planContext(contextOf(conversation, "要約"), whole)).toEqual({
      digest: "要約",
      messages: conversation,
      omitsOlderMessages: false,
      estimate: whole,
    });
  });

  it("leaves out the oldest first, and the digest after the messages", () => {
    const planned = planContext(contextOf(conversation, "要約"), whole - 1);
    expect(planned.messages.map(({ seq }) => seq)).toEqual([2, 3]);
    expect(planned).toMatchObject({ digest: "要約", omitsOlderMessages: true });
    const lastAlone = estimateContext(contextOf(conversation.slice(2)));
    expect(
      planContext(contextOf(conversation, "要約"), lastAlone),
    ).toMatchObject({
      digest: null,
      messages: [{ seq: 3 }],
      omitsOlderMessages: true,
      estimate: lastAlone,
    });
  });

  it("sends the last user message whole however long it is", () => {
    const planned = planContext(contextOf(conversation), 1);
    expect(planned.messages).toEqual(conversation.slice(2));
    expect(planned.estimate).toBeGreaterThan(1);
  });

  it("cuts the longest outputs of the last message to one length", () => {
    const last = botMessage(2, "", [
      { tool: "search", state: completedWith("あ".repeat(10_000)) },
      { tool: "search", state: completedWith("短い") },
      { tool: "search", state: completedWith("い".repeat(5_000)) },
    ]);
    const limit = 8_000;
    const { messages, estimate, omitsOlderMessages } = planContext(
      contextOf([last]),
      limit,
    );
    const [cut] = messages;
    const outputs =
      cut?.role === "assistant"
        ? cut.toolCalls.map(({ state }) =>
            state.status === "completed" ? state.output : null,
          )
        : [];
    expect(estimate).toBeLessThanOrEqual(limit);
    expect(estimate).toBeGreaterThan(limit * 0.95);
    expect(outputs[0]?.content.length).toBe(outputs[2]?.content.length);
    expect(outputs.map((output) => output?.truncated)).toEqual([
      true,
      false,
      true,
    ]);
    expect(omitsOlderMessages).toBe(false);
  });

  it("sends no output at all when even that is too long", () => {
    const last = botMessage(2, "あ".repeat(1_000), [
      { tool: "search", state: completedWith("結果") },
    ]);
    expect(planContext(contextOf([last]), 10).messages[0]).toMatchObject({
      toolCalls: [{ state: { output: { content: "", truncated: true } } }],
    });
  });
});
