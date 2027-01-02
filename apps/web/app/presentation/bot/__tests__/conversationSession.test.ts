import type { MessageView } from "@repo/core/application/bot/view";
import { describe, expect, it } from "vitest";
import type { TurnEvent } from "../llmProviderClient";
import { ResumePoint } from "../resumePoint";
import {
  FakeConversationServer,
  lostAnswer,
  systemFailure,
} from "./fakeConversationServer";
import { botMessage, completedWith, userMessage } from "./messages";
import {
  calls,
  fails,
  M1,
  M2,
  openScreen,
  ScriptedProviders,
  SMALL,
  says,
} from "./sessionScreen";

/** `spec/testcases/bot/agentLoop.md`, except the rows about which model is chosen and how a conversation starts. */

const REQUESTED = { status: "requested" } as const;
const AWAITING = { status: "awaitingApproval", referencedItems: [] } as const;
const DONE = completedWith("結果");

/** Text of about this many tokens by the estimate. */
const long = (tokens: number) => "あ".repeat(Math.round(tokens / 1.2));

/** Lets what runs beside the loop, a title above all, come to its end. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type Session = ReturnType<typeof openScreen>["session"];

const setUp = (
  messages: readonly MessageView[],
  initial?: Parameters<typeof openScreen>[2],
) => {
  const server = new FakeConversationServer(messages);
  const providers = new ScriptedProviders();
  return {
    server,
    providers,
    /** Opens after the test has arranged the server and the providers. */
    open: () => openScreen(server, providers, initial),
  };
};

const answered = [userMessage(1, "質問"), botMessage(2, "返事")];

const replyFrom = (seq: number) => ({
  firstMessageId: `m${seq}`,
  firstSeq: seq,
  leavesWrites: false,
});

const resumePointOf = (screen: ReturnType<typeof openScreen>) => {
  const last = screen.state().messages.at(-1);
  if (last === undefined) throw new Error("no message");
  return ResumePoint.of(last);
};

const CALL_MODEL = { kind: "botTurn", next: "callModel" };

const toolStates = (messages: readonly MessageView[]) =>
  messages.flatMap((message) =>
    message.role === "assistant"
      ? message.toolCalls.map(({ tool, state }) => [tool, state.status])
      : [],
  );

const seqs = (messages: readonly MessageView[] | undefined) =>
  messages?.map(({ seq }) => seq);

describe("opening a conversation", () => {
  it.each([
    ["an unanswered message", [userMessage(1, "質問")], CALL_MODEL],
    [
      "a requested call",
      [
        userMessage(1, "質問"),
        botMessage(2, "", [
          { tool: "post_memo", state: DONE },
          { tool: "search", state: REQUESTED },
        ]),
      ],
      { kind: "botTurn", next: "executeToolCalls" },
    ],
    [
      "an awaiting call",
      [
        userMessage(1, "質問"),
        botMessage(2, "", [{ tool: "post_memo", state: AWAITING }]),
      ],
      { kind: "awaitingApproval" },
    ],
    [
      "settled calls",
      [
        userMessage(1, "質問"),
        botMessage(2, "", [
          { tool: "post_memo", state: DONE },
          {
            tool: "update_memo",
            state: { status: "rejected", reason: null, settledAt: new Date(0) },
          },
        ]),
      ],
      CALL_MODEL,
    ],
    ["a finished reply", answered, { kind: "userTurn" }],
  ])("runs nothing on %s", async (_, messages, expected) => {
    const { server, providers, open } = setUp(messages);
    const screen = open();
    await settle();
    expect(resumePointOf(screen)).toEqual(expected);
    expect(providers.turns).toHaveLength(0);
    expect(server.calls).toHaveLength(0);
  });

  it("runs the rest of the calls before the model when it goes on", async () => {
    const { server, providers, open } = setUp([
      userMessage(1, "質問"),
      botMessage(2, "", [
        { tool: "post_memo", state: DONE },
        { tool: "search", state: REQUESTED },
      ]),
    ]);
    const screen = open();
    await screen.session.resume();
    expect(server.writes).toEqual([
      "executeToolCall",
      "appendAssistantMessage",
    ]);
    expect(toolStates(providers.replyTurns[0]?.messages ?? [])).toEqual([
      ["post_memo", "completed"],
      ["search", "completed"],
    ]);
  });

  it("does not approve on its own what was always allowed earlier", async () => {
    const { server, providers, open } = setUp([
      userMessage(1, "質問"),
      botMessage(2, "", [
        { tool: "post_memo", state: DONE },
        { tool: "post_memo", state: AWAITING },
      ]),
    ]);
    server.alwaysAllowed = ["post_memo"];
    const screen = open();
    await screen.session.resume();
    expect(resumePointOf(screen)).toEqual({ kind: "awaitingApproval" });
    expect(server.writes).toHaveLength(0);
    expect(providers.turns).toHaveLength(0);
  });
});

describe("an unanswered message", () => {
  it("has to be answered or edited before the next one", async () => {
    const { server, open } = setUp([userMessage(1, "質問")]);
    const { session } = open();
    expect(await session.send("次")).toBe(false);
    expect(server.calls).toHaveLength(0);
    expect(await session.edit("m1", "言い直し")).toBe(true);
  });
});

describe("without a model to call", () => {
  it.each([
    ["no model is chosen", { model: null }],
    ["the bot is disabled", { botEnabled: false }],
  ])("starts nothing while %s", async (_, settings) => {
    const { server, providers, open } = setUp(
      [
        ...answered,
        userMessage(3, "投稿して"),
        botMessage(4, "", [{ tool: "post_memo", state: AWAITING }]),
      ],
      settings,
    );
    const { session } = open();
    expect(await session.send("次")).toBe(false);
    expect(await session.edit("m3", "変更")).toBe(false);
    expect(await session.findReply("m4")).toBeNull();
    await session.regenerate(replyFrom(4));
    await session.resume();
    await session.approve("t4-0", false);
    await session.reject("t4-0", null);
    await session.compact();
    expect(providers.turns).toHaveLength(0);
    expect(server.calls).toHaveLength(0);
  });

  it("shows the settings again when the server says that the bot is off", async () => {
    const { server, open } = setUp(answered);
    server.fail("appendUserMessage", {
      error: Object.assign(new Error("off"), {
        serialized: {
          kind: "forbidden",
          code: "BOT_NOT_ENABLED",
          message: "off",
        },
      }),
    });
    const screen = open();
    expect(await screen.session.send("次")).toBe(false);
    expect(screen.refusals()).toBe(1);
  });
});

describe("the number of model calls", () => {
  it("stops after the 20th message's tools and starts over when told to go on", async () => {
    const { server, providers, open } = setUp(answered);
    providers.replies = [calls("search")];
    const screen = open();
    await screen.session.send("探して");
    await screen.idle();
    expect(providers.replyTurns).toHaveLength(20);
    expect(screen.state().halt).toEqual({ kind: "callLimit" });
    expect(resumePointOf(screen)).toEqual(CALL_MODEL);
    await screen.session.resume();
    expect(providers.replyTurns).toHaveLength(40);
    expect(server.messages).toHaveLength(43);
  });

  const upToApproval = () => {
    const arranged = setUp(answered);
    arranged.server.mode = "askEveryWrite";
    arranged.providers.replies = [
      ...Array.from({ length: 14 }, () => calls("search")),
      calls("post_memo"),
      calls("search"),
    ];
    return arranged;
  };

  it("goes on counting over an approval", async () => {
    const { providers, open } = upToApproval();
    const screen = open();
    await screen.session.send("探して");
    await screen.idle();
    expect(providers.replyTurns).toHaveLength(15);
    await screen.session.approve("t18-0", false);
    expect(providers.replyTurns).toHaveLength(20);
    expect(screen.state().halt).toEqual({ kind: "callLimit" });
  });

  it("forgets the count when the page is loaded again", async () => {
    const { providers, open } = upToApproval();
    const before = open();
    await before.session.send("探して");
    await before.idle();
    before.leave();
    const screen = open();
    await screen.session.approve("t18-0", false);
    expect(providers.replyTurns).toHaveLength(15 + 20);
    expect(screen.state().halt).toEqual({ kind: "callLimit" });
  });

  it("does not count a summary", async () => {
    const { providers, open } = setUp(
      [userMessage(1, long(150_000)), botMessage(2, "返事")],
      { model: SMALL },
    );
    providers.replies = [calls("search")];
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.idle();
    expect(providers.helperTurns).toHaveLength(1);
    expect(providers.replyTurns).toHaveLength(20);
  });
});

/** seq 1 to 6, each pair about this many tokens. */
const threePairs = (tokens: number) =>
  [1, 3, 5].flatMap((seq) => [
    userMessage(seq, long(tokens)),
    botMessage(seq + 1, `返事${seq + 1}`),
  ]);

describe("summarizing by itself", () => {
  it("leaves the oldest out when the summary was too long to make", async () => {
    const { server, providers, open } = setUp(threePairs(50_000), {
      model: SMALL,
    });
    providers.helpers = [fails("contextTooLong")];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.idle();
    expect(seqs(providers.helperTurns[0]?.messages)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(server.count("compactConversation")).toBe(0);
    const [turn] = providers.replyTurns;
    expect(turn?.omitsOlderMessages).toBe(true);
    const sent = seqs(turn?.messages) ?? [];
    expect(sent.at(-1)).toBe(7);
    expect(sent).toEqual([2, 3, 4, 5, 6, 7].slice(-sent.length));
    expect(screen.state().omitsOlder).toBe(true);
    expect(screen.state().halt).toBeNull();
  });

  it("stops on any other failure of the summary", async () => {
    const { server, providers, open } = setUp(threePairs(50_000), {
      model: SMALL,
    });
    providers.helpers = [fails("rateLimited")];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.idle();
    expect(server.count("compactConversation")).toBe(0);
    expect(providers.replyTurns).toHaveLength(0);
    expect(screen.state().halt).toEqual({
      kind: "providerError",
      provider: "anthropic",
      error: { kind: "rateLimited" },
      during: "compaction",
    });
    expect(screen.state().omitsOlder).toBe(false);
  });

  it("covers the settled bot message before the next round", async () => {
    const { server, providers, open } = setUp([userMessage(1, "探して")], {
      model: SMALL,
    });
    server.outputs.set("search", long(60_000));
    providers.replies = [
      calls("search"),
      calls("search"),
      calls("search"),
      says("終わり"),
    ];
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.resume();
    expect(server.inputsOf("compactConversation")).toEqual([
      expect.objectContaining({ coversThroughSeq: 4 }),
    ]);
    const last = providers.replyTurns.at(-1);
    expect(last).toMatchObject({
      digest: "要約",
      messages: [],
      omitsOlderMessages: false,
    });
    expect(server.messages.at(-1)).toMatchObject({ seq: 5, text: "終わり" });
    expect(screen.state().omitsOlder).toBe(false);
  });

  it("keeps the message being answered out of the summary", async () => {
    const { server, providers, open } = setUp(threePairs(50_000), {
      model: SMALL,
    });
    providers.helpers = [says("要約")];
    const screen = open();
    const text = long(15_000);
    await screen.session.send(text);
    await screen.idle();
    expect(server.digest).toMatchObject({ coversThroughSeq: 6, text: "要約" });
    expect(providers.replyTurns).toHaveLength(1);
    expect(providers.replyTurns[0]).toMatchObject({
      digest: "要約",
      messages: [{ seq: 7, text }],
      omitsOlderMessages: false,
    });
  });

  it("summarizes with the chosen model and without tools", async () => {
    const { server, providers, open } = setUp(threePairs(70_000), {
      model: M2,
    });
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.idle();
    expect(providers.helperTurns).toHaveLength(1);
    expect(providers.helperTurns[0]).toMatchObject({
      model: M2.model,
      tools: [],
    });
    expect(server.digest).toMatchObject(M2);
  });

  it("leaves the digest out, but keeps it recorded, when only the last message fits", async () => {
    const { server, providers, open } = setUp(threePairs(20_000), {
      model: SMALL,
    });
    providers.helpers = [says(long(100_000))];
    const screen = open();
    await screen.session.send(long(130_000));
    await screen.idle();
    expect(server.digest?.coversThroughSeq).toBe(6);
    expect(providers.replyTurns[0]).toMatchObject({
      digest: null,
      messages: [{ seq: 7 }],
      omitsOlderMessages: true,
    });
    expect(screen.state().omitsOlder).toBe(true);
  });

  it("treats a summary over the limit like one that was too long to make", async () => {
    const { server, providers, open } = setUp(threePairs(50_000), {
      model: SMALL,
    });
    providers.helpers = [says("あ".repeat(100_001))];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.idle();
    expect(server.count("compactConversation")).toBe(1);
    expect(server.digest).toBeNull();
    expect(screen.state().digest).toBeNull();
    expect(providers.replyTurns[0]?.omitsOlderMessages).toBe(true);
    expect(seqs(providers.replyTurns[0]?.messages)?.at(-1)).toBe(7);
    expect(screen.state().halt).toBeNull();
  });

  it.each([
    ["ends before it is complete", { type: "finished", reason: "maxTokens" }],
    ["is refused as too long", undefined],
  ] satisfies [string, TurnEvent | undefined][])(
    "goes on without the oldest when the summary %s",
    async (_, end) => {
      const { server, providers, open } = setUp(threePairs(50_000), {
        model: SMALL,
      });
      providers.helpers = [
        end === undefined
          ? fails("contextTooLong")
          : [{ type: "textDelta", text: "途中" }, end],
      ];
      const screen = open();
      await screen.session.send(long(15_000));
      await screen.idle();
      expect(server.count("compactConversation")).toBe(0);
      expect(providers.replyTurns[0]?.omitsOlderMessages).toBe(true);
    },
  );

  it("stops on a blank summary", async () => {
    const { server, providers, open } = setUp(threePairs(50_000), {
      model: SMALL,
    });
    providers.helpers = [says(" ")];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.idle();
    expect(server.digest).toBeNull();
    expect(providers.replyTurns).toHaveLength(0);
    expect(screen.state().halt).toMatchObject({
      error: { kind: "invalidResponse" },
      during: "compaction",
    });
  });

  it("summarizes and tries once more when the model finds it too long", async () => {
    const { server, providers, open } = setUp(threePairs(1_000));
    providers.replies = [fails("contextTooLong"), says("返事")];
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    expect(server.digest?.coversThroughSeq).toBe(6);
    expect(providers.replyTurns).toHaveLength(2);
    expect(providers.replyTurns[1]).toMatchObject({
      digest: "要約",
      messages: [{ seq: 7 }],
      omitsOlderMessages: false,
    });
    expect(server.messages.at(-1)).toMatchObject({ seq: 8, text: "返事" });
    expect(screen.state()).toMatchObject({ halt: null, omitsOlder: false });
  });

  it("counts the second try and not the first", async () => {
    const { providers, open } = setUp(threePairs(1_000));
    providers.replies = [fails("contextTooLong"), calls("search")];
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    expect(screen.state().halt).toEqual({ kind: "callLimit" });
    expect(providers.replyTurns).toHaveLength(21);
  });

  it("stops when the second try is too long as well", async () => {
    const { providers, open } = setUp(threePairs(1_000));
    providers.replies = [fails("contextTooLong")];
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    expect(providers.replyTurns).toHaveLength(2);
    expect(screen.state().halt).toMatchObject({
      error: { kind: "contextTooLong" },
      during: "reply",
    });
    expect(resumePointOf(screen)).toEqual(CALL_MODEL);
  });

  it("does not try again when there is nothing to leave out", async () => {
    const { providers, open } = setUp([userMessage(1, "最初")]);
    providers.replies = [fails("contextTooLong")];
    const screen = open();
    await screen.session.resume();
    expect(providers.turns).toHaveLength(1);
    expect(screen.state().halt).toMatchObject({
      error: { kind: "contextTooLong" },
      during: "reply",
    });
  });

  const digestThrough = (coversThroughSeq: number, text: string) => ({
    text,
    coversThroughSeq,
    provider: "anthropic",
    model: "claude-sonnet-5",
    createdAt: new Date(0),
  });

  it("tries again without the digest when a new one would reach no further", async () => {
    const { server, providers, open } = setUp([
      ...threePairs(10),
      userMessage(7, "続き"),
    ]);
    server.digest = digestThrough(6, long(2_000));
    providers.replies = [fails("contextTooLong"), says("返事")];
    const screen = open();
    await screen.session.resume();
    expect(providers.helperTurns).toHaveLength(0);
    expect(providers.replyTurns[1]).toMatchObject({
      digest: null,
      messages: [{ seq: 7 }],
      omitsOlderMessages: true,
    });
    expect(screen.state()).toMatchObject({ omitsOlder: true, halt: null });
  });

  it("leaves a digest that can reach no further alone, near the limit", async () => {
    const { server, providers, open } = setUp(
      [...threePairs(10).slice(0, 4), userMessage(5, long(100_000))],
      { model: SMALL },
    );
    server.digest = digestThrough(4, long(70_000));
    const screen = open();
    await screen.session.resume();
    expect(providers.helperTurns).toHaveLength(0);
    expect(server.count("compactConversation")).toBe(0);
    expect(providers.replyTurns[0]).toMatchObject({
      digest: server.digest.text,
      messages: [{ seq: 5 }],
      omitsOlderMessages: false,
    });
    expect(screen.state().omitsOlder).toBe(false);
  });

  it("cuts the outputs of a last message that is too long by itself", async () => {
    const output = "a".repeat(500_000 * 2);
    const { server, providers, open } = setUp(
      [
        userMessage(1, "探して"),
        botMessage(2, "", [
          { tool: "search", state: completedWith(output, true) },
        ]),
      ],
      { model: SMALL },
    );
    providers.helpers = [fails("contextTooLong")];
    const screen = open();
    await screen.session.resume();
    const sent = providers.replyTurns[0]?.messages.at(-1);
    const state = sent?.role === "assistant" ? sent.toolCalls[0]?.state : null;
    if (state?.status !== "completed") throw new Error("not sent");
    expect(state.output.truncated).toBe(true);
    expect(state.output.content.length).toBeGreaterThan(0);
    expect(state.output.content.length).toBeLessThan(200_000 * 3);
    expect(server.messages[1]).toMatchObject({
      toolCalls: [{ state: { output: { content: output } } }],
    });
  });
});

describe("summarizing by hand", () => {
  const unanswered = (tokens: number) => [
    ...threePairs(tokens),
    userMessage(7, "続き"),
  ];

  it("does not try the summary again that this model found too long", async () => {
    const { providers, open } = setUp(unanswered(40_000), { model: SMALL });
    providers.helpers = [fails("contextTooLong")];
    const screen = open();
    await screen.session.compact();
    expect(screen.state().halt).toMatchObject({
      error: { kind: "contextTooLong" },
      during: "compaction",
    });
    expect(screen.state().omitsOlder).toBe(false);
    await screen.session.resume();
    expect(providers.helperTurns).toHaveLength(1);
    expect(providers.replyTurns[0]?.omitsOlderMessages).toBe(true);
    expect(seqs(providers.replyTurns[0]?.messages)?.at(-1)).toBe(7);
    expect(screen.state().omitsOlder).toBe(true);
  });

  it("lowers the limit of that model alone", async () => {
    const { providers, open } = setUp(unanswered(40_000), { model: SMALL });
    providers.helpers = [fails("contextTooLong")];
    const screen = open();
    await screen.session.compact();
    screen.settings.model = M1;
    await screen.session.resume();
    expect(providers.helperTurns).toHaveLength(1);
    expect(providers.replyTurns[0]?.omitsOlderMessages).toBe(false);
    expect(seqs(providers.replyTurns[0]?.messages)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it("covers up to the message that waits for its answer", async () => {
    const { server, providers, open } = setUp(unanswered(10));
    providers.helpers = [says("要約")];
    const screen = open();
    expect(screen.session.canCompact()).toBe(true);
    await screen.session.compact();
    expect(server.digest?.coversThroughSeq).toBe(6);
    expect(screen.session.canCompact()).toBe(false);
    await screen.session.resume();
    expect(providers.replyTurns[0]).toMatchObject({
      digest: "要約",
      messages: [{ seq: 7, text: "続き" }],
    });
  });

  it("reads the messages back to the digest first", async () => {
    const { server, providers, open } = setUp(unanswered(10));
    server.pageSize = 2;
    providers.helpers = [says("要約")];
    const screen = open();
    await screen.session.compact();
    expect(seqs(providers.helperTurns[0]?.messages)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(server.count("getConversation")).toBe(3);
  });

  it("records nothing and goes no further when it is stopped", async () => {
    const { server, providers, open } = setUp(threePairs(50_000), {
      model: SMALL,
    });
    providers.helpers = [{ open: [{ type: "textDelta", text: "要" }] }];
    const screen = open();
    await screen.session.send(long(15_000));
    await screen.until(() => providers.helperTurns.length === 1);
    expect(screen.state().activity.kind).toBe("compacting");
    const { version } = server;
    screen.session.stop();
    await screen.idle();
    expect(server.count("compactConversation")).toBe(0);
    expect(providers.replyTurns).toHaveLength(0);
    expect(server.version).toBe(version);
    expect(server.digest).toBeNull();
    expect(screen.state().halt).toBeNull();
  });
});

describe("what the model answers", () => {
  it.each([
    [
      "holds more calls than a message can",
      calls(...Array.from({ length: 17 }, () => "search")),
    ],
    [
      "was cut within its calls",
      [
        { type: "toolCall", tool: "search", input: {} },
        { type: "finished", reason: "maxTokens" },
      ],
    ],
  ] satisfies [string, readonly TurnEvent[]][])(
    "is not recorded when it %s",
    async (_, reply) => {
      const { server, providers, open } = setUp(answered);
      providers.replies = [reply];
      const screen = open();
      await screen.session.send("次");
      await screen.idle();
      expect(server.messages).toHaveLength(3);
      expect(providers.replyTurns).toHaveLength(1);
      expect(resumePointOf(screen)).toEqual(CALL_MODEL);
      expect(screen.state().halt).toMatchObject({
        error: { kind: "invalidResponse" },
      });
    },
  );

  it("is recorded as complete when only its text was cut", async () => {
    const { server, providers, open } = setUp(answered);
    providers.replies = [
      [
        { type: "textDelta", text: "ここまで" },
        { type: "finished", reason: "maxTokens" },
      ],
    ];
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    expect(server.messages.at(-1)).toMatchObject({
      text: "ここまで",
      completion: "complete",
    });
    expect(resumePointOf(screen)).toEqual({ kind: "userTurn" });
  });
});

describe("naming a conversation", () => {
  const unnamed = (messages: readonly MessageView[]) => {
    const arranged = setUp(messages);
    arranged.server.title = null;
    arranged.providers.helpers = [says("朝の散歩")];
    return arranged;
  };

  it("does not name it after a second reply", async () => {
    const { server, providers, open } = unnamed(answered);
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    await settle();
    expect(server.messages).toHaveLength(4);
    expect(providers.helperTurns).toHaveLength(0);
    expect(server.title).toBeNull();
  });

  it("names it right after a next message over an open first reply", async () => {
    const { server, providers, open } = unnamed([userMessage(1, "投稿して")]);
    server.mode = "askEveryWrite";
    providers.replies = [calls("post_memo"), says("返事")];
    const screen = open();
    await screen.session.resume();
    await settle();
    expect(providers.helperTurns).toHaveLength(0);
    screen.settings.model = M2;
    await screen.session.send("やっぱり探して");
    await screen.idle();
    await settle();
    expect(providers.helperTurns).toHaveLength(1);
    expect(providers.helperTurns[0]).toMatchObject({
      model: M1.model,
      tools: [],
      messages: [{ seq: 1 }],
    });
    expect(server.title).toBe("朝の散歩");
    expect(screen.state().conversation.title).toBe("朝の散歩");
  });

  it("waits until an interrupted first reply has ended", async () => {
    const { server, providers, open } = unnamed([userMessage(1, "探して")]);
    providers.replies = [
      calls("search"),
      fails("rateLimited"),
      says("見つかりました"),
    ];
    const screen = open();
    await screen.session.resume();
    await settle();
    expect(screen.state().halt).toMatchObject({
      error: { kind: "rateLimited" },
      during: "reply",
    });
    expect(providers.helperTurns).toHaveLength(0);
    await screen.session.resume();
    await settle();
    expect(providers.helperTurns).toHaveLength(1);
    expect(providers.helperTurns[0]).toMatchObject({
      model: M1.model,
      tools: [],
      messages: [{ seq: 1 }, { seq: 3, text: "見つかりました" }],
    });
    expect(server.title).toBe("朝の散歩");
  });

  it.each([
    ["a failure", fails("network")],
    ["an empty name", says(" ")],
    ["two lines", says("一\n二")],
    [
      "a cut name",
      [
        { type: "textDelta", text: "朝" },
        { type: "finished", reason: "maxTokens" },
      ],
    ],
  ] satisfies [string, readonly TurnEvent[]][])(
    "stays unnamed after %s, until the first reply is made again",
    async (_, failure) => {
      const { server, providers, open } = unnamed([userMessage(1, "質問")]);
      providers.helpers = [failure, says("名前")];
      const screen = open();
      await screen.session.resume();
      await settle();
      expect(server.title).toBeNull();
      expect(screen.state().halt).toBeNull();
      screen.settings.model = M2;
      await screen.session.regenerate(replyFrom(2));
      await settle();
      expect(providers.helperTurns).toHaveLength(2);
      expect(providers.helperTurns[1]).toMatchObject({
        model: M2.model,
        tools: [],
      });
      expect(server.title).toBe("名前");
    },
  );

  it("hands the version on from write to write", async () => {
    const { server, providers, open } = unnamed([userMessage(1, "投稿して")]);
    providers.replies = [calls("search", "post_memo"), says("返事")];
    const release = server.hold("applyGeneratedTitle");
    const screen = open();
    await screen.session.resume();
    await screen.until(() => server.count("applyGeneratedTitle") === 1);
    const sent = screen.session.send("次");
    release();
    expect(await sent).toBe(true);
    await screen.idle();
    expect(server.title).toBe("朝の散歩");
    expect(screen.state().halt).toBeNull();
    expect(
      server.calls.map(
        ({ input }) => (input as { expectedVersion: number }).expectedVersion,
      ),
    ).toEqual(server.calls.map((_, index) => index + 1));
  });

  it("does not let a lost name break the next write", async () => {
    const { server, providers, open } = unnamed([userMessage(1, "質問")]);
    server.fail("applyGeneratedTitle", { error: lostAnswer(), recorded: true });
    const screen = open();
    await screen.session.resume();
    await settle();
    expect(screen.state().conversation.title).toBe("朝の散歩");
    expect(await screen.session.send("次")).toBe(true);
    await screen.idle();
    expect(screen.state().halt).toBeNull();
    expect(providers.replyTurns).toHaveLength(2);
  });

  it("leaves a name that the user gave alone", async () => {
    const { providers, open } = setUp([userMessage(1, "質問")]);
    const screen = open();
    await screen.session.resume();
    await settle();
    expect(screen.state().messages).toHaveLength(2);
    expect(providers.helperTurns).toHaveLength(0);
  });

  it("is not named while the bot is off", async () => {
    const { providers, open } = unnamed([userMessage(1, "質問")]);
    const release = { open: [{ type: "textDelta", text: "返" }] } as const;
    providers.replies = [release];
    const screen = open();
    const run = screen.session.resume();
    await screen.until(() => providers.replyTurns.length === 1);
    screen.settings.botEnabled = false;
    screen.session.stop();
    await run;
    await settle();
    expect(providers.helperTurns).toHaveLength(0);
  });
});

describe("stopping", () => {
  it("leaves the calls after the running one for later", async () => {
    const { server, providers, open } = setUp([userMessage(1, "投稿して")]);
    providers.replies = [calls("search", "post_memo")];
    const release = server.hold("executeToolCall");
    const screen = open();
    const run = screen.session.resume();
    await screen.until(() => server.count("executeToolCall") === 1);
    expect(screen.state().activity).toEqual({
      kind: "runningTools",
      tool: "search",
      position: 1,
      total: 2,
    });
    screen.session.stop();
    release();
    await run;
    expect(server.count("executeToolCall")).toBe(1);
    screen.leave();
    const reopened = open();
    expect(toolStates(reopened.state().messages)).toEqual([
      ["search", "completed"],
      ["post_memo", "requested"],
    ]);
    expect(resumePointOf(reopened)).toEqual({
      kind: "botTurn",
      next: "executeToolCalls",
    });
  });

  it("keeps the text so far as a stopped message", async () => {
    const { server, providers, open } = setUp(answered);
    providers.replies = [{ open: [{ type: "textDelta", text: "まず" }] }];
    const screen = open();
    await screen.session.send("次");
    await screen.until(() => {
      const { activity } = screen.state();
      return activity.kind === "generating" && activity.text === "まず";
    });
    screen.session.stop();
    await screen.idle();
    expect(server.messages.at(-1)).toMatchObject({
      text: "まず",
      completion: "stopped",
    });
    expect(resumePointOf(screen)).toEqual({ kind: "userTurn" });
    expect(providers.replyTurns).toHaveLength(1);
  });

  it("throws the text away when the screen is left", async () => {
    const { server, providers, open } = setUp(answered);
    providers.replies = [{ open: [{ type: "textDelta", text: "まず" }] }];
    const screen = open();
    await screen.session.send("次");
    await screen.until(() => providers.replyTurns.length === 1);
    screen.leave();
    await settle();
    expect(server.count("appendAssistantMessage")).toBe(0);
    const reopened = open();
    await settle();
    expect(resumePointOf(reopened)).toEqual(CALL_MODEL);
    expect(providers.replyTurns).toHaveLength(1);
  });
});

describe("a screen that is left and entered again", () => {
  it("takes in what the user sent before, and goes no further by itself", async () => {
    const { server, providers, open } = setUp(answered);
    const screen = open();
    const release = server.hold("appendUserMessage");
    const sent = screen.session.send("次");
    await screen.until(() => server.count("appendUserMessage") === 1);
    screen.leave();
    screen.session.enter();
    expect(screen.state().activity.kind).toBe("loading");
    release();
    expect(await sent).toBe(true);
    await screen.idle();
    expect(screen.state().messages).toHaveLength(3);
    expect(providers.turns).toHaveLength(0);
    await screen.session.resume();
    expect(providers.replyTurns).toHaveLength(1);
  });

  it("has sent what waited for another write as it was left", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    const release = server.hold("renameConversation");
    const renamed = screen.session.rename("新しい名前");
    const sent = screen.session.send("次");
    await screen.until(() => server.count("renameConversation") === 1);
    screen.leave();
    release();
    await renamed;
    expect(await sent).toBe(true);
    expect(server.messages.at(-1)?.text).toBe("次");
  });

  it("writes nothing for the bot that waited for another write as it was left", async () => {
    const { server, open } = setUp([
      userMessage(1, "探して"),
      botMessage(2, "", [{ tool: "search", state: { status: "requested" } }]),
    ]);
    const screen = open();
    const release = server.hold("renameConversation");
    const renamed = screen.session.rename("新しい名前");
    const run = screen.session.resume();
    await screen.until(() => server.count("renameConversation") === 1);
    screen.leave();
    release();
    await renamed;
    await run;
    expect(server.count("executeToolCall")).toBe(0);
    expect(server.count("getConversation")).toBe(0);
    expect(screen.state()).toMatchObject({
      activity: { kind: "idle" },
      halt: null,
    });
  });

  it("shows the older messages that were being read", async () => {
    const { server, open } = setUp([
      userMessage(1, "質問"),
      botMessage(2, "返事"),
      userMessage(3, "続き"),
      botMessage(4, "続きの返事"),
    ]);
    server.pageSize = 2;
    const screen = open();
    const release = server.hold("getConversation");
    const read = screen.session.loadOlder();
    screen.leave();
    release();
    await read;
    expect(screen.state().messages).toHaveLength(4);
  });

  it.each([
    ["for a reply", (session: Session) => session.findReply("m3")],
    ["for an edit", (session: Session) => session.leavesWritesAfter("m1")],
  ])(
    "answers nothing that was still being read up %s as it was left",
    async (_, read) => {
      const { server, open } = setUp([
        userMessage(1, "投稿して"),
        botMessage(2, "", [{ tool: "post_memo", state: DONE }]),
        botMessage(3, "投稿しました"),
      ]);
      server.pageSize = 1;
      const screen = open();
      const release = server.hold("getConversation");
      const found = read(screen.session);
      screen.leave();
      screen.session.enter();
      release();
      expect(await found).toBeNull();
      expect(screen.state().activity.kind).toBe("idle");
    },
  );

  describe("what waits for another write as it is left", () => {
    const talk = [
      userMessage(1, "投稿して"),
      botMessage(2, "", [
        { tool: "post_memo", state: AWAITING },
        { tool: "post_memo", state: AWAITING },
      ]),
    ];
    const leaveBefore = async (
      messages: readonly MessageView[],
      act: (screen: ReturnType<typeof openScreen>) => Promise<void>,
    ) => {
      const { server, open } = setUp(messages);
      server.mode = "askEveryWrite";
      const screen = open();
      const release = server.hold("renameConversation");
      const renamed = screen.session.rename("新しい名前");
      const done = act(screen);
      await screen.until(() => server.count("renameConversation") === 1);
      screen.leave();
      release();
      await renamed;
      await done;
      return server;
    };

    it("is still done when the user approved a call", async () => {
      const server = await leaveBefore(talk, ({ session }) =>
        session.approve("t2-0", false),
      );
      expect(server.count("approveToolCall")).toBe(1);
    });

    it("is still done when the user rejected a call", async () => {
      const server = await leaveBefore(talk, ({ session }) =>
        session.reject("t2-0", null),
      );
      expect(server.count("rejectToolCall")).toBe(1);
    });

    it("is still done when the user asked for another reply", async () => {
      const server = await leaveBefore(answered, ({ session }) =>
        session.regenerate(replyFrom(2)),
      );
      expect(server.messages.map(({ seq }) => seq)).toEqual([1]);
    });

    it("is still done when the user gave another name", async () => {
      const server = await leaveBefore(answered, ({ session }) =>
        session.rename("もっと新しい名前"),
      );
      expect(server.title).toBe("もっと新しい名前");
    });
  });

  it("approves no further call by itself", async () => {
    const { server, open } = setUp([
      userMessage(1, "投稿して"),
      botMessage(2, "", [
        { tool: "post_memo", state: AWAITING },
        { tool: "post_memo", state: AWAITING },
      ]),
    ]);
    server.mode = "askEveryWrite";
    const screen = open();
    const release = server.hold("renameConversation");
    const run = screen.session.approve("t2-0", true);
    const renamed = screen.session.rename("新しい名前");
    await screen.until(() => server.count("renameConversation") === 1);
    screen.leave();
    release();
    await renamed;
    await run;
    expect(server.count("approveToolCall")).toBe(1);
  });

  describe("as its first reply is recorded", () => {
    const unnamed = () => {
      const arranged = setUp([userMessage(1, "質問")]);
      arranged.server.title = null;
      arranged.providers.helpers = [says("朝の散歩")];
      return arranged;
    };

    it("asks the model for no name", async () => {
      const { server, providers, open } = unnamed();
      const screen = open();
      const release = server.hold("appendAssistantMessage");
      const run = screen.session.resume();
      await screen.until(() => server.count("appendAssistantMessage") === 1);
      screen.leave();
      release();
      await run;
      await settle();
      expect(server.messages).toHaveLength(2);
      expect(providers.helperTurns).toHaveLength(0);
    });

    it("writes no name that waited for another write", async () => {
      const { server, providers, open } = unnamed();
      const screen = open();
      let ready = () => {};
      providers.helpersReady = new Promise((resolve) => {
        ready = resolve;
      });
      await screen.session.resume();
      await screen.until(() => providers.helperTurns.length === 1);
      const release = server.hold("appendUserMessage");
      const sent = screen.session.send("次");
      await screen.until(() => server.count("appendUserMessage") === 1);
      ready();
      await settle();
      screen.leave();
      release();
      await sent;
      await settle();
      expect(server.count("applyGeneratedTitle")).toBe(0);
    });
  });
});

describe("approving", () => {
  const awaiting = (...tools: readonly string[]) => {
    const arranged = setUp([
      userMessage(1, "投稿して"),
      botMessage(
        2,
        "",
        tools.map((tool) => ({ tool, state: AWAITING })),
      ),
    ]);
    arranged.server.mode = "askEveryWrite";
    return arranged;
  };

  it("waits for every call before the model is called", async () => {
    const { server, providers, open } = awaiting("post_memo", "update_memo");
    const screen = open();
    await screen.session.approve("t2-0", false);
    expect(toolStates(server.messages)).toEqual([
      ["post_memo", "completed"],
      ["update_memo", "awaitingApproval"],
    ]);
    expect(providers.turns).toHaveLength(0);
    await screen.session.reject("t2-1", "まだ");
    expect(server.inputsOf("rejectToolCall")).toEqual([
      expect.objectContaining({ toolCallId: "t2-1", reason: "まだ" }),
    ]);
    expect(providers.replyTurns).toHaveLength(1);
  });

  it("goes on with the calls of an operation that was always allowed", async () => {
    const { server, providers, open } = awaiting(
      "post_memo",
      "post_memo",
      "update_memo",
    );
    const screen = open();
    await screen.session.approve("t2-0", true);
    expect(toolStates(screen.state().messages)).toEqual([
      ["post_memo", "completed"],
      ["post_memo", "completed"],
      ["update_memo", "awaitingApproval"],
    ]);
    expect(server.count("approveToolCall")).toBe(2);
    expect(providers.turns).toHaveLength(0);
  });

  it("asks for each call that was allowed only once", async () => {
    const { server, open } = awaiting("post_memo", "post_memo");
    const screen = open();
    await screen.session.approve("t2-0", false);
    expect(toolStates(server.messages)).toEqual([
      ["post_memo", "completed"],
      ["post_memo", "awaitingApproval"],
    ]);
  });

  it("refuses while a summary is made, and then sends the summary", async () => {
    const { server, providers, open } = awaiting("post_memo");
    server.messages = [
      ...threePairs(10),
      userMessage(7, "投稿して"),
      botMessage(8, "", [{ tool: "post_memo", state: AWAITING }]),
    ];
    providers.helpers = [says("要約")];
    const release = server.hold("compactConversation");
    const screen = open();
    const run = screen.session.compact();
    await screen.until(() => server.count("compactConversation") === 1);
    await screen.session.approve("t8-0", false);
    await screen.session.reject("t8-0", null);
    release();
    await run;
    expect(toolStates(server.messages)).toEqual([
      ["post_memo", "awaitingApproval"],
    ]);
    await screen.session.approve("t8-0", false);
    expect(toolStates(server.messages)).toEqual([["post_memo", "completed"]]);
    expect(providers.replyTurns[0]?.digest).toBe("要約");
  });
});

describe("while a reply is made", () => {
  it("refuses everything that would start another run", async () => {
    const { server, providers, open } = setUp(answered);
    const release = server.hold("appendAssistantMessage");
    const screen = open();
    const { session } = screen;
    await session.send("次");
    await screen.until(() => server.count("appendAssistantMessage") === 1);
    const before = server.calls.length;
    expect(await session.send("割り込み")).toBe(false);
    expect(await session.edit("m1", "変更")).toBe(false);
    expect(await session.findReply("m2")).toBeNull();
    await session.regenerate(replyFrom(2));
    await session.compact();
    await session.resume();
    expect(server.calls).toHaveLength(before);
    release();
    await screen.idle();
    await settle();
    expect(server.writes).toEqual([
      "appendUserMessage",
      "appendAssistantMessage",
    ]);
    expect(providers.turns).toHaveLength(1);
  });
});

describe("editing and making again", () => {
  const withSearch = (tool: string) => [
    userMessage(1, "質問"),
    botMessage(2, "", [{ tool, state: DONE }]),
    botMessage(3, "返事"),
  ];

  it("goes back to the first message of the last reply", async () => {
    const { server, providers, open } = setUp(withSearch("search"));
    const { session } = open();
    expect(await session.findReply("m3")).toEqual({
      firstMessageId: "m2",
      firstSeq: 2,
      leavesWrites: false,
    });
    expect(server.writes).toHaveLength(0);
    await session.regenerate(replyFrom(2));
    expect(server.inputsOf("rewindConversation")).toEqual([
      expect.objectContaining({ fromMessageId: "m2" }),
    ]);
    expect(seqs(providers.replyTurns[0]?.messages)).toEqual([1]);
    expect(seqs(server.messages)).toEqual([1, 2]);
  });

  it("tells when the reply wrote something that stays", async () => {
    const { open } = setUp(withSearch("post_memo"));
    expect(await open().session.findReply("m3")).toEqual({
      firstMessageId: "m2",
      firstSeq: 2,
      leavesWrites: true,
    });
  });

  it("does not count a write that was turned down", async () => {
    const { open } = setUp([
      userMessage(1, "質問"),
      botMessage(2, "", [
        {
          tool: "post_memo",
          state: { status: "rejected", reason: null, settledAt: new Date(0) },
        },
      ]),
    ]);
    expect((await open().session.findReply("m2"))?.leavesWrites).toBe(false);
  });

  it("reads back to where the reply starts", async () => {
    const { server, open } = setUp(withSearch("post_memo"));
    server.pageSize = 1;
    const screen = open();
    expect(await screen.session.findReply("m3")).toEqual({
      firstMessageId: "m2",
      firstSeq: 2,
      leavesWrites: true,
    });
    expect(seqs(screen.state().messages)).toEqual([1, 2, 3]);
  });

  it("finds an earlier reply, and the writes of every message that goes with it", async () => {
    const { open } = setUp([
      userMessage(1, "質問"),
      botMessage(2, "返事"),
      userMessage(3, "投稿して"),
      botMessage(4, "", [{ tool: "post_memo", state: DONE }]),
      botMessage(5, "しました"),
    ]);
    const { session } = open();
    expect(await session.findReply("m2")).toEqual({
      firstMessageId: "m2",
      firstSeq: 2,
      leavesWrites: true,
    });
    expect((await session.findReply("m5"))?.firstMessageId).toBe("m4");
  });

  it("tells of the writes after a message to be edited, also when it is not loaded", async () => {
    const { server, open } = setUp([
      ...answered,
      userMessage(3, "投稿して"),
      botMessage(4, "", [{ tool: "post_memo", state: DONE }]),
      userMessage(5, "次"),
      botMessage(6, "返事"),
    ]);
    server.pageSize = 2;
    const screen = open();
    expect(await screen.session.leavesWritesAfter("m5")).toBe(false);
    expect(server.calls).toHaveLength(0);
    expect(await screen.session.leavesWritesAfter("m1")).toBe(true);
    expect(seqs(screen.state().messages)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await screen.session.leavesWritesAfter("m9")).toBe(false);
  });

  it("finds nothing by a read that failed, also when the latest page holds it", async () => {
    const { server, open } = setUp([...answered, userMessage(3, "次")]);
    server.pageSize = 1;
    const screen = open();
    server.pageSize = 100;
    server.fail("getConversation", { error: systemFailure() });
    expect(await screen.session.leavesWritesAfter("m1")).toBeNull();
    expect(screen.state().messages).toHaveLength(3);
    expect(screen.state().halt?.kind).toBe("requestFailed");
  });

  it("finds nothing once it is stopped", async () => {
    const { server, open } = setUp([
      ...answered,
      userMessage(3, "次"),
      botMessage(4, "次の返事"),
    ]);
    server.pageSize = 1;
    const screen = open();
    const release = server.hold("getConversation");
    const reading = screen.session.leavesWritesAfter("m1");
    await screen.until(() => server.count("getConversation") === 1);
    screen.session.stop();
    release();
    expect(await reading).toBeNull();
    expect(server.count("getConversation")).toBe(1);
    expect(screen.state()).toMatchObject({
      activity: { kind: "idle" },
      halt: null,
    });
  });

  it("does not tell of the writes when they could not be read", async () => {
    const { server, open } = setUp([...answered, userMessage(3, "次")]);
    server.pageSize = 1;
    server.fail("getConversation", { error: systemFailure() });
    const screen = open();
    expect(await screen.session.leavesWritesAfter("m1")).toBeNull();
    expect(screen.state().halt?.kind).toBe("requestFailed");
    expect(await screen.session.leavesWritesAfter("m1")).toBe(false);
  });

  it("keeps nothing that went with an edit of a message that is not loaded", async () => {
    const { server, providers, open } = setUp(threePairs(10));
    server.pageSize = 2;
    const screen = open();
    expect(await screen.session.edit("m3", "変更")).toBe(true);
    await screen.idle();
    expect(seqs(providers.replyTurns[0]?.messages)).toEqual([1, 2, 3]);
    expect(seqs(screen.state().messages)).toEqual([1, 2, 3, 4]);
  });

  it("drops the digest that held the edited message", async () => {
    const { server, providers, open } = setUp(threePairs(10));
    server.digest = {
      text: "要約",
      coversThroughSeq: 4,
      provider: "anthropic",
      model: "claude-sonnet-5",
      createdAt: new Date(0),
    };
    const screen = open();
    expect(await screen.session.edit("m3", "変更")).toBe(true);
    await screen.idle();
    expect(screen.state().digest).toBeNull();
    expect(providers.replyTurns[0]).toMatchObject({
      digest: null,
      messages: [{ seq: 1 }, { seq: 2 }, { seq: 3, text: "変更" }],
    });
  });
});

describe("an attached memo", () => {
  it.each([
    ["with its body", { body: "朝の散歩", postedAt: new Date(0) }],
    ["as deleted", null],
  ])("goes to the model %s", async (_, memo) => {
    const { providers, open } = setUp([
      userMessage(1, "整理して", { memoId: "memo1", memo }),
      botMessage(2, "返事"),
    ]);
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    expect(providers.replyTurns[0]?.messages[0]).toMatchObject({
      attachment: { memoId: "memo1", memo },
    });
    expect(screen.state().messages).toHaveLength(4);
  });
});

describe("a write that fails", () => {
  it("shows what another screen changed and stops", async () => {
    const { server, open } = setUp(answered);
    const release = server.hold("appendAssistantMessage");
    const screen = open();
    await screen.session.send("次");
    await screen.until(() => server.count("appendAssistantMessage") === 1);
    server.changeElsewhere(() => {
      server.title = "新しい名前";
    });
    release();
    await screen.idle();
    expect(screen.state().conversation.title).toBe("新しい名前");
    expect(resumePointOf(screen)).toEqual(CALL_MODEL);
    expect(screen.state().halt?.kind).toBe("requestFailed");
    expect(server.count("appendAssistantMessage")).toBe(1);
    await screen.session.resume();
    expect(server.messages).toHaveLength(4);
  });

  it("tells that the conversation is gone", async () => {
    const { server, providers, open } = setUp(answered);
    const screen = open();
    server.deleted = true;
    expect(await screen.session.send("次")).toBe(false);
    expect(screen.state().missing).toBe(true);
    expect(providers.turns).toHaveLength(0);
  });

  it("does not run a call twice when its answer was lost", async () => {
    const { server, providers, open } = setUp([userMessage(1, "投稿して")]);
    providers.replies = [calls("post_memo")];
    server.fail("executeToolCall", { error: lostAnswer(), recorded: true });
    const screen = open();
    await screen.session.resume();
    expect(toolStates(screen.state().messages)).toEqual([
      ["post_memo", "completed"],
    ]);
    expect(resumePointOf(screen)).toEqual(CALL_MODEL);
    expect(server.count("executeToolCall")).toBe(1);
    expect(providers.replyTurns).toHaveLength(1);
  });

  it("does not record a reply again after a server failure", async () => {
    const { server, open } = setUp(answered);
    server.fail("appendAssistantMessage", { error: systemFailure() });
    const screen = open();
    await screen.session.send("次");
    await screen.idle();
    expect(server.messages).toHaveLength(3);
    expect(server.count("appendAssistantMessage")).toBe(1);
    expect(server.count("getConversation")).toBe(1);
    expect(resumePointOf(screen)).toEqual(CALL_MODEL);
  });

  it.each([
    [true, 3],
    [false, 2],
  ])(
    "settles a lost message by reading again (recorded: %s)",
    async (recorded, count) => {
      const { server, providers, open } = setUp(answered);
      server.fail("appendUserMessage", { error: lostAnswer(), recorded });
      const screen = open();
      expect(await screen.session.send("次")).toBe(recorded);
      await screen.idle();
      expect(screen.state().messages).toHaveLength(count);
      expect(server.count("appendUserMessage")).toBe(1);
      expect(providers.turns).toHaveLength(0);
    },
  );

  it("keeps the text when the last message is another one", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    server.changeElsewhere(() => {
      server.messages.push(userMessage(3, "別の画面から"));
    });
    expect(await screen.session.send("次")).toBe(false);
    expect(screen.state().messages.at(-1)?.text).toBe("別の画面から");
  });

  it("settles a lost edit by reading again", async () => {
    const { server, providers, open } = setUp(threePairs(10).slice(0, 4));
    server.fail("editUserMessage", { error: lostAnswer(), recorded: true });
    const screen = open();
    expect(await screen.session.edit("m3", "変更")).toBe(true);
    await screen.idle();
    expect(screen.state().messages.at(-1)).toMatchObject({
      seq: 3,
      text: "変更",
    });
    expect(resumePointOf(screen)).toEqual(CALL_MODEL);
    expect(server.count("editUserMessage")).toBe(1);
    expect(providers.turns).toHaveLength(0);
  });

  it("lets the user read again as long as that fails, and nothing else", async () => {
    const { server, providers, open } = setUp(answered);
    server.fail("appendUserMessage", { error: lostAnswer(), recorded: true });
    server.fail("getConversation", { error: lostAnswer() });
    server.fail("getConversation", { error: lostAnswer() });
    const screen = open();
    const sent = screen.session.send("次");
    await screen.until(() => screen.state().reloadFailed);
    expect(await screen.session.send("次")).toBe(false);
    expect(server.count("appendUserMessage")).toBe(1);
    expect(providers.turns).toHaveLength(0);
    screen.session.retryReload();
    await screen.until(() => server.count("getConversation") === 2);
    await screen.until(
      () =>
        screen.state().reloadFailed && screen.state().activity.kind === "idle",
    );
    screen.session.retryReload();
    expect(await sent).toBe(true);
    expect(screen.state().reloadFailed).toBe(false);
    expect(screen.state().messages).toHaveLength(3);
  });
});

describe("renaming", () => {
  it("goes in turn with the loop's writes", async () => {
    const { server, open } = setUp(answered);
    const release = server.hold("appendAssistantMessage");
    const screen = open();
    await screen.session.send("次");
    await screen.until(() => server.count("appendAssistantMessage") === 1);
    const renamed = screen.session.rename("新しい名前");
    release();
    await renamed;
    await screen.idle();
    expect(server.title).toBe("新しい名前");
    expect(screen.state().conversation.title).toBe("新しい名前");
    expect(screen.state().halt).toBeNull();
  });

  it("rejects when it failed, and the next write still goes through", async () => {
    const { server, open } = setUp(answered);
    server.fail("renameConversation", { error: lostAnswer(), recorded: true });
    const screen = open();
    await expect(screen.session.rename("新しい名前")).rejects.toThrow();
    expect(await screen.session.send("次")).toBe(true);
  });

  it("shows what another screen added, and can then be asked again", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    server.changeElsewhere(() => {
      server.messages.push(
        userMessage(3, "別の画面から"),
        botMessage(4, "返事"),
      );
    });
    await expect(screen.session.rename("新しい名前")).rejects.toThrow();
    expect(screen.state().messages).toHaveLength(4);
    await screen.session.rename("新しい名前");
    expect(screen.state().conversation.title).toBe("新しい名前");
  });

  it("writes nothing for the name it already has", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    await screen.session.rename("新しい名前");
    await screen.session.rename(" 新しい名前 ");
    expect(server.count("renameConversation")).toBe(1);
    expect(server.version).toBe(screen.state().conversation.version);
  });

  it.each([
    [
      "the name",
      (server: FakeConversationServer) => {
        server.title = "別の画面の名前";
      },
    ],
    [
      "the messages",
      (server: FakeConversationServer) => {
        server.messages.push(userMessage(3, "別の画面から"));
      },
    ],
  ])(
    "fails for the name it had once another screen changed %s, and shows that",
    async (_, change) => {
      const { server, open } = setUp(answered);
      const screen = open();
      await screen.session.rename("新しい名前");
      server.changeElsewhere(() => change(server));
      await expect(screen.session.rename("新しい名前")).rejects.toThrow();
      expect(screen.state().conversation.title).toBe(server.title);
      expect(screen.state().messages).toHaveLength(server.messages.length);
      await screen.session.rename(server.title ?? "");
      expect(server.count("renameConversation")).toBe(1);
    },
  );

  it("finds the conversation gone for the name it had", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    await screen.session.rename("新しい名前");
    server.deleted = true;
    await expect(screen.session.rename("新しい名前")).rejects.toThrow();
    expect(screen.state().missing).toBe(true);
  });

  it("keeps a running reply when it is given the name it had", async () => {
    const { server, providers, open } = setUp(answered);
    const screen = open();
    await screen.session.rename("新しい名前");
    providers.replies = [{ open: [{ type: "textDelta", text: "途中" }] }];
    await screen.session.send("次");
    await screen.until(() => providers.replyTurns.length === 1);
    await screen.session.rename("新しい名前");
    screen.session.stop();
    await screen.idle();
    expect(screen.state().messages.at(-1)?.text).toBe("途中");
    expect(server.messages).toHaveLength(4);
  });

  it("leaves what another screen added to the loop's own write while the bot runs", async () => {
    const { server, providers, open } = setUp(answered);
    providers.replies = [{ open: [{ type: "textDelta", text: "途中" }] }];
    const screen = open();
    await screen.session.send("次");
    await screen.until(() => providers.replyTurns.length === 1);
    server.changeElsewhere(() => {
      server.messages.push(botMessage(4, "別の画面の返事"));
    });
    await expect(screen.session.rename("新しい名前")).rejects.toThrow();
    expect(screen.state().messages).toHaveLength(3);
    screen.session.stop();
    await screen.idle();
    expect(screen.state().messages.at(-1)?.text).toBe("別の画面の返事");
    expect(server.messages).toHaveLength(4);
  });

  it("keeps the older pages when only the answer was lost", async () => {
    const { server, open } = setUp(answered);
    server.fail("renameConversation", { error: lostAnswer(), recorded: true });
    const screen = open();
    const { messages } = screen.state();
    await expect(screen.session.rename(" 新しい名前 ")).rejects.toThrow();
    expect(screen.state().conversation.title).toBe("新しい名前");
    expect(screen.state().messages).toBe(messages);
  });

  it("tells that the conversation is gone", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    server.deleted = true;
    await expect(screen.session.rename("新しい名前")).rejects.toThrow();
    expect(screen.state().missing).toBe(true);
  });
});

describe("the conversation as the route loads it again", () => {
  const addElsewhere = (server: FakeConversationServer) =>
    server.changeElsewhere(() => {
      server.messages.push(
        userMessage(3, "別の画面から"),
        botMessage(4, "別の画面の返事"),
      );
    });

  it("shows what another screen added, in the place of why the bot stopped", async () => {
    const { server, providers, open } = setUp([userMessage(1, "質問")]);
    providers.replies = [fails("network")];
    const screen = open();
    await screen.session.resume();
    expect(screen.state().halt).not.toBeNull();
    server.changeElsewhere(() => {
      server.messages.push(botMessage(2, "別の画面の返事"));
    });
    screen.session.takeReload(server.page());
    expect(screen.state().messages.at(-1)?.text).toBe("別の画面の返事");
    expect(screen.state().halt).toBeNull();
    expect(await screen.session.send("次")).toBe(true);
  });

  it("does not bring back what was there before a write made here", async () => {
    const { server, open } = setUp([
      userMessage(1, "書いて"),
      botMessage(2, "", [{ tool: "search", state: AWAITING }]),
    ]);
    const screen = open();
    const before = server.page();
    await screen.session.reject("t2-0", null);
    await screen.idle();
    const { messages } = screen.state();
    screen.session.takeReload(before);
    expect(screen.state().messages).toEqual(messages);
  });

  it("is taken once", async () => {
    const memo = (body: string) =>
      userMessage(1, "質問", {
        memoId: "m1",
        memo: { body, postedAt: new Date(0) },
      });
    const { server, open } = setUp([memo("前の本文"), botMessage(2, "返事")]);
    const screen = open();
    const page = server.page();
    screen.session.takeReload(page);
    server.messages[0] = memo("直した本文");
    server.fail("appendUserMessage", { error: systemFailure() });
    server.fail("getConversation", { error: systemFailure() });
    const sending = screen.session.send("次");
    await screen.until(() => screen.state().reloadFailed);
    screen.session.takeReload(page);
    await settle();
    expect(screen.state().reloadFailed).toBe(true);
    screen.session.retryReload();
    expect(await sending).toBe(false);
    screen.session.takeReload(page);
    expect(screen.state().messages).toEqual(server.messages);
  });

  it("keeps the older pages when only a memo changed, and shows the memo", async () => {
    const { server, open } = setUp([
      userMessage(1, "質問"),
      botMessage(2, "返事"),
      userMessage(3, "次", {
        memoId: "m1",
        memo: { body: "前の本文", postedAt: new Date(0) },
      }),
      botMessage(4, "次の返事"),
    ]);
    server.pageSize = 2;
    const screen = open();
    await screen.session.loadOlder();
    server.messages[2] = userMessage(3, "次", {
      memoId: "m1",
      memo: { body: "直した本文", postedAt: new Date(0) },
    });
    screen.session.takeReload(server.page());
    expect(screen.state().messages).toEqual(server.messages);
  });

  it("waits for the end of what the bot does", async () => {
    const { server, providers, open } = setUp([userMessage(1, "質問")]);
    providers.replies = [{ open: [] }];
    const screen = open();
    const run = screen.session.resume();
    await screen.until(() => providers.replyTurns.length === 1);
    server.changeElsewhere(() => {
      server.title = "別の画面の名前";
    });
    screen.session.takeReload(server.page());
    expect(screen.state().conversation.title).toBe("名前のある会話");
    screen.settings.model = null;
    server.fail("appendAssistantMessage", { error: systemFailure() });
    server.fail("getConversation", { error: systemFailure() });
    screen.session.stop();
    await screen.until(() => screen.state().reloadFailed);
    screen.session.retryReload();
    await run;
    expect(screen.state().conversation.title).toBe("別の画面の名前");
  });

  it("is shown once the bot has stopped without a write", async () => {
    const { server, providers, open } = setUp([userMessage(1, "質問")]);
    const { client } = providers;
    providers.client = (provider) => ({
      ...client.call(providers, provider),
      async *streamTurn(params) {
        addTitleElsewhere();
        screen.session.takeReload(server.page());
        yield* client.call(providers, provider).streamTurn(params);
      },
    });
    const addTitleElsewhere = () =>
      server.changeElsewhere(() => {
        server.title = "別の画面の名前";
      });
    providers.replies = [fails("network")];
    const screen = open();
    await screen.session.resume();
    expect(screen.state().conversation.title).toBe("別の画面の名前");
  });

  it("does not let a reply be made again over what came in since it was asked", async () => {
    const { server, open } = setUp(answered);
    server.pageSize = 1;
    const screen = open();
    const answer = server.hold("getConversation");
    const reading = screen.session.findReply("m2");
    addElsewhere(server);
    screen.session.takeReload(server.page());
    answer();
    const reply = await reading;
    await screen.session.regenerate(reply ?? replyFrom(0));
    expect(server.messages).toHaveLength(4);
    expect(screen.state().halt).toMatchObject({ kind: "requestFailed" });
    expect(screen.state().messages.at(-1)?.text).toBe("別の画面の返事");
  });

  it("is shown when the reply to be made again is not there", async () => {
    const { server, open } = setUp(answered);
    server.pageSize = 1;
    const screen = open();
    const answer = server.hold("getConversation");
    const reading = screen.session.findReply("m9");
    addElsewhere(server);
    screen.session.takeReload(server.page());
    answer();
    expect(await reading).toBeNull();
    expect(screen.state().messages.at(-1)?.text).toBe("別の画面の返事");
  });

  it("is shown after a message that was not taken", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    const answer = server.hold("appendUserMessage");
    server.fail("appendUserMessage", { error: systemFailure() });
    const sending = screen.session.send("次");
    const before = server.page();
    addElsewhere(server);
    screen.session.takeReload(server.page());
    server.getConversation = async () => before;
    answer();
    expect(await sending).toBe(false);
    expect(screen.state().messages.at(-1)?.text).toBe("別の画面の返事");
  });

  it("reads again by itself where the last reading had failed", async () => {
    const { server, open } = setUp(answered);
    const screen = open();
    server.fail("appendUserMessage", { error: systemFailure() });
    server.fail("getConversation", { error: systemFailure() });
    const sending = screen.session.send("次");
    await screen.until(() => screen.state().reloadFailed);
    screen.session.takeReload(server.page());
    expect(await sending).toBe(false);
    expect(screen.state().reloadFailed).toBe(false);
  });
});
