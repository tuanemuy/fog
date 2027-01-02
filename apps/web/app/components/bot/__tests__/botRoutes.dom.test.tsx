import type { ToolCallStateView } from "@repo/core/application/bot/view";
import { type AnyRouter, createBrowserHistory } from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  onTestFinished,
  vi,
} from "vitest";
import { SCREEN_SCROLL_SELECTOR } from "@/components/layout/screen";
import {
  holdSession,
  open,
  type Router,
  serve,
} from "@/presentation/__tests__/productionRoutes";
import { AppServerError } from "@/presentation/errorResponse";

/** The memo that `/bot/new` is about. */
const attachment = vi.hoisted(() => ({
  memo: null as Readonly<{ id: string; body: string; postedAt: Date }> | null,
}));

vi.mock("@/components/bot/actions", async () => {
  const { backend, fakeActions } = await import("./fakeBackend");
  return {
    ...fakeActions,
    loadBotFn: () => backend.answer("loadBot", null, () => backend.loaded),
    getAttachedMemoFn: async () => attachment.memo,
  };
});
vi.mock("@/presentation/bot/providers", async () => {
  const { fakeClients } = await import("./fakeBackend");
  return { LLM_PROVIDER_CLIENTS: fakeClients };
});

const { keepPlace, keptPlace, visitOf } = await import(
  "@/components/bot/readingPlace"
);
const { backend, hold, keepKey, listItem, USER } = await import(
  "./fakeBackend"
);
const { browserRead, button, composer, press, write } = await import(
  "./screenQueries"
);
const { botMessage, completedWith, userMessage } = await import(
  "@/presentation/bot/__tests__/messages"
);
const { lostAnswer, systemFailure } = await import(
  "@/presentation/bot/__tests__/fakeConversationServer"
);
const { M1, says } = await import("@/presentation/bot/__tests__/sessionScreen");
const { browserModelPreferenceStore } = await import(
  "@/presentation/bot/modelPreferenceStore"
);

let loads: Map<string, number>;
/** What the next load of a feed waits for. */
let gates: Map<string, Promise<void>>;
const holdFeed = (feed: string) => {
  let release = () => {};
  gates.set(
    feed,
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  return () => release();
};

beforeEach(async () => {
  cleanup();
  window.localStorage.clear();
  backend.reset();
  attachment.memo = null;
  await keepKey();
  await browserModelPreferenceStore.put(USER, M1.provider, M1.model);
  loads = new Map();
  gates = new Map();
  serve(async (feed) => {
    const load = (loads.get(feed) ?? 0) + 1;
    loads.set(feed, load);
    const gate = gates.get(feed);
    gates.delete(feed);
    await gate;
    return {
      [feed]: Promise.resolve(<p>{`${feed} ${load}`}</p>),
      RecentDocuments: Promise.resolve(null),
    };
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const go = async (router: Router, to: string) => {
  await act(() => router.navigate({ to }));
  await browserRead();
};
const WRITE = (status: "requested" | "awaitingApproval") => ({
  tool: "create_memo",
  input: { body: "bot のメモ" },
  state: (status === "requested"
    ? { status }
    : { status, referencedItems: [] }) as ToolCallStateView,
});
const awaitingWrite = () =>
  hold(
    userMessage(1, "書いて"),
    botMessage(2, "", [WRITE("awaitingApproval")]),
  );

const memoGone = () =>
  new AppServerError({
    kind: "notFound",
    code: "ATTACHED_MEMO_NOT_FOUND",
    message: "gone",
  } as never);

/** Opens the timeline and then a conversation, so that the router holds the first. */
const openFromTimeline = async () => {
  const router = await open("/");
  await screen.findByText("Timeline 1");
  await go(router, "/bot/c1");
  return router;
};

/**
 * Moves on to a screen that is still loading: the conversation is there, hidden
 * behind what says so. Answers the function that lets the load end.
 */
const startToLeave = async (router: Router, shown: HTMLElement) => {
  const release = holdFeed("Trash");
  act(() => void router.navigate({ to: "/trash" }));
  await waitFor(() =>
    expect(shown.isConnected && shown.closest("[style*=none]")).toBeTruthy(),
  );
  return release;
};

it("the bot does nothing more once the user has moved to a screen that still loads", async () => {
  hold(
    userMessage(1, "書いて"),
    botMessage(2, "", [WRITE("requested"), WRITE("requested")]),
  );
  const router = await open("/bot/c1");
  await browserRead();
  const answer = backend.hold("executeToolCall");
  press("続ける");
  await waitFor(() =>
    expect(backend.inputsOf("executeToolCall")).toHaveLength(1),
  );
  const release = await startToLeave(router, button("停止"));
  answer();
  await browserRead();
  await browserRead();
  expect(backend.inputsOf("executeToolCall")).toHaveLength(1);
  expect(backend.providers.replyTurns).toHaveLength(0);
  release();
  expect(await screen.findByText("Trash 2")).toBeDefined();
});

describe("back in a conversation before the next screen has loaded,", () => {
  const TALK = [userMessage(1, "質問"), botMessage(2, "最初の返事")];
  const back = async (router: Router) => {
    act(() => router.history.back());
    await browserRead();
    await browserRead();
  };
  const shownTimes = (text: string) =>
    within(screen.getByRole("main")).queryAllByText(text, {
      ignore: "textarea",
    }).length;

  describe.each([
    ["was answered on the way", true],
    ["is answered only then", false],
  ])("what the user sent and %s", (_, before) => {
    const answered = async (name: string, router: Router, act: () => void) => {
      const answer = backend.delay(name);
      act();
      await waitFor(() => expect(backend.inputsOf(name)).toHaveLength(1));
      await startToLeave(router, composer());
      if (before) {
        answer();
        await browserRead();
      }
      await back(router);
      answer();
      await browserRead();
      await browserRead();
    };

    it("is in the conversation, once, and not in the composer", async () => {
      hold(...TALK);
      const router = await open("/bot/c1");
      await browserRead();
      write("つづき");
      await answered("appendUserMessage", router, () => press("送信"));
      expect(shownTimes("つづき")).toBe(1);
      expect(composer().value).toBe("");
      expect(backend.providers.replyTurns).toHaveLength(0);
      press("続ける");
      expect(await screen.findByText("返事")).toBeDefined();
    });

    it("has taken the edited message's place", async () => {
      hold(...TALK);
      const router = await open("/bot/c1");
      await browserRead();
      press("このメッセージを編集");
      write("別の質問");
      await answered("editUserMessage", router, () =>
        press("編集を保存して送信"),
      );
      expect(shownTimes("別の質問")).toBe(1);
      expect(shownTimes("質問")).toBe(0);
      expect(screen.queryByText("メッセージを編集中")).toBeNull();
      expect(composer().value).toBe("");
    });
  });

  it("what could not be saved on the way is told, and still written", async () => {
    hold(...TALK);
    const router = await open("/bot/c1");
    await browserRead();
    const answer = backend.hold("appendUserMessage");
    backend.fail("appendUserMessage", systemFailure());
    write("つづき");
    press("送信");
    await startToLeave(router, composer());
    answer();
    await back(router);
    expect(
      await screen.findByText("メッセージを保存できませんでした。"),
    ).toBeDefined();
    expect(composer().value).toBe("つづき");
    press("再送信");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(shownTimes("つづき")).toBe(1);
  });

  it("a conversation that could not be read again is read", async () => {
    hold(...TALK);
    const router = await open("/bot/c1");
    await browserRead();
    backend.fail("appendUserMessage", systemFailure());
    backend.fail("getConversation", systemFailure());
    write("つづき");
    press("送信");
    const notice = await screen.findByText(
      "会話を再読み込みできませんでした。",
    );
    await startToLeave(router, notice);
    await back(router);
    await waitFor(() =>
      expect(
        screen.queryByText("会話を再読み込みできませんでした。"),
      ).toBeNull(),
    );
    expect(composer().value).toBe("つづき");
    expect(button("再送信").disabled).toBe(false);
  });

  it("the bot's operation that ran is done, and the next waits for the user", async () => {
    hold(
      userMessage(1, "書いて"),
      botMessage(2, "", [WRITE("requested"), WRITE("requested")]),
    );
    const router = await open("/bot/c1");
    await browserRead();
    const answer = backend.hold("executeToolCall");
    press("続ける");
    await waitFor(() =>
      expect(backend.inputsOf("executeToolCall")).toHaveLength(1),
    );
    await startToLeave(router, button("停止"));
    await back(router);
    expect(button("停止")).toBeDefined();
    answer();
    await screen.findByRole("button", { name: "続ける" });
    expect(backend.inputsOf("executeToolCall")).toHaveLength(1);
    press("続ける");
    await waitFor(() =>
      expect(backend.inputsOf("executeToolCall")).toHaveLength(2),
    );
  });
});

describe("a conversation whose making is answered after the user has moved on", () => {
  const sendAndHold = async (from = "/bot/new") => {
    const router = await open(from);
    await browserRead();
    const listeners = router.subscribers.size;
    const answer = backend.delay("startConversation");
    write("整理して");
    press("送信");
    await waitFor(() =>
      expect(backend.inputsOf("startConversation")).toHaveLength(1),
    );
    return { router, answer, listeners };
  };
  const answered = async (answer: () => void) => {
    answer();
    await browserRead();
    await browserRead();
  };

  it.each([
    ["to a screen that is shown", true],
    ["to a screen that still loads", false],
  ])("%s is not opened over it, and the bot does nothing", async (_, shown) => {
    const { router, answer } = await sendAndHold();
    const release = await startToLeave(router, composer());
    if (shown) {
      release();
      await screen.findByText(/^Trash/);
    }
    await answered(answer);
    release();
    expect(await screen.findByText(/^Trash/)).toBeDefined();
    expect(router.latestLocation.pathname).toBe("/trash");
    expect(backend.providers.replyTurns).toHaveLength(0);
  });

  it("is not opened in the moment before the next screen takes over", async () => {
    const { router, answer } = await sendAndHold();
    const release = holdFeed("Trash");
    act(() => void router.navigate({ to: "/trash" }));
    await answered(answer);
    expect(router.latestLocation.pathname).toBe("/trash");
    release();
    expect(await screen.findByText(/^Trash/)).toBeDefined();
    expect(backend.providers.replyTurns).toHaveLength(0);
  });

  it("is opened when they came back in that moment, and waits for them", async () => {
    const { router, answer } = await sendAndHold();
    holdFeed("Trash");
    act(() => void router.navigate({ to: "/trash" }));
    await answered(answer);
    act(() => router.history.back());
    expect(await screen.findByRole("button", { name: "続ける" })).toBeDefined();
    expect(router.latestLocation.pathname).toBe("/bot/c1");
    expect(backend.providers.replyTurns).toHaveLength(0);
  });

  it("is opened and answered when it was sent again after they came back", async () => {
    backend.fail("startConversation", systemFailure());
    const { router, answer } = await sendAndHold();
    await startToLeave(router, composer());
    act(() => router.history.back());
    await answered(answer);
    press("再送信");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(router.latestLocation.pathname).toBe("/bot/c1");
  });

  it("is opened and answered when the screen was only loaded again", async () => {
    const { router, answer } = await sendAndHold();
    act(() => void router.invalidate());
    await browserRead();
    await answered(answer);
    expect(await screen.findByText("返事")).toBeDefined();
    expect(router.latestLocation.pathname).toBe("/bot/c1");
  });

  it.each([
    ["before", true],
    ["after", false],
  ])(
    "is opened once they are back, answered %s that, and waits for them",
    async (_, before) => {
      const { router, answer } = await sendAndHold();
      await startToLeave(router, composer());
      if (before) await answered(answer);
      act(() => router.history.back());
      await browserRead();
      await answered(answer);
      expect(
        await screen.findByRole("button", { name: "続ける" }),
      ).toBeDefined();
      expect(router.latestLocation.pathname).toBe("/bot/c1");
      expect(backend.providers.replyTurns).toHaveLength(0);
    },
  );

  it("waits for them when they went on to a new one without the memo", async () => {
    attachment.memo = { id: "m1", body: "本文", postedAt: new Date(0) };
    const { router, answer } = await sendAndHold("/bot/new?memo=m1");
    await go(router, "/bot/new");
    await answered(answer);
    expect(router.latestLocation.href).toBe("/bot/new");
    expect(composer().value).toBe("");
    await go(router, "/bot/c1");
    expect(await screen.findByRole("button", { name: "続ける" })).toBeDefined();
    expect(backend.providers.replyTurns).toHaveLength(0);
  });

  it("is in the list they moved to", async () => {
    const { router, answer } = await sendAndHold();
    await go(router, "/bot");
    expect(await screen.findByText("まだ会話はありません")).toBeDefined();
    backend.conversations = [listItem("c1", { title: "作った会話" })];
    await answered(answer);
    expect((await screen.findAllByText("作った会話")).length).toBeGreaterThan(
      0,
    );
    expect(router.latestLocation.pathname).toBe("/bot");
  });

  it("is opened and answered when they only went to a place in the screen", async () => {
    const { router, answer } = await sendAndHold();
    // jsdom has none, and the router scrolls to the place.
    Element.prototype.scrollIntoView = () => {};
    onTestFinished(() => {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });
    act(() => void router.navigate({ to: "/bot/new", hash: "main" }));
    await browserRead();
    await answered(answer);
    expect(await screen.findByText("返事")).toBeDefined();
    expect(router.latestLocation.pathname).toBe("/bot/c1");
  });

  describe("left while it was being opened", () => {
    const startToOpen = async () => {
      const { router, answer, listeners } = await sendAndHold();
      const opens = backend.hold("getConversation");
      await answered(answer);
      await waitFor(() =>
        expect(router.latestLocation.pathname).toBe("/bot/c1"),
      );
      const sent = document.querySelector("textarea");
      expect(sent?.value).toBe("整理して");
      expect(sent?.readOnly).toBe(true);
      return { router, opens, listeners };
    };

    it("waits for them when it is opened later", async () => {
      const { router, opens } = await startToOpen();
      await go(router, "/trash");
      expect(await screen.findByText(/^Trash/)).toBeDefined();
      opens();
      await go(router, "/bot/c1");
      expect(
        await screen.findByRole("button", { name: "続ける" }),
      ).toBeDefined();
      expect(backend.providers.replyTurns).toHaveLength(0);
    });

    it.each([
      ["at once", false],
      ["once what says that it loads is shown", true],
    ])("leaves a new one to write to who comes back %s", async (_, hidden) => {
      const { router, opens, listeners } = await startToOpen();
      const shown = document.querySelector("textarea");
      if (hidden) {
        await waitFor(() =>
          expect(shown?.closest("[style*=none]") ?? null).not.toBeNull(),
        );
      }
      act(() => void router.navigate({ to: "/bot/new" }));
      await browserRead();
      opens();
      await browserRead();
      expect(router.latestLocation.pathname).toBe("/bot/new");
      expect(router.subscribers.size).toBe(listeners);
      expect(composer().value).toBe("");
      write("次の相談");
      press("送信");
      expect(await screen.findByText("返事")).toBeDefined();
      expect(router.latestLocation.pathname).toBe("/bot/c1");
      expect(backend.providers.replyTurns).toHaveLength(1);
    });
  });
});

describe("the screens the router holds", () => {
  it("are loaded anew once the bot has written to fog", async () => {
    awaitingWrite();
    backend.providers.replies = [says("書きました。")];
    const router = await openFromTimeline();
    press("今回だけ許可");
    await screen.findByText("書きました。");
    // The conversation itself is not loaded again for it.
    expect(backend.inputsOf("loadBot")).toHaveLength(1);
    await go(router, "/");
    expect(await screen.findByText("Timeline 2")).toBeDefined();
  });

  it("are loaded anew after a write whose answer was lost", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    backend.lose("approveToolCall");
    press("今回だけ許可");
    await waitFor(() =>
      expect(backend.inputsOf("getConversation")).toHaveLength(2),
    );
    await go(router, "/");
    expect(await screen.findByText("Timeline 2")).toBeDefined();
  });

  it("are loaded anew after a write that needed no approval", async () => {
    hold(userMessage(1, "書いて"), botMessage(2, "", [WRITE("requested")]));
    backend.providers.replies = [says("書きました。")];
    const router = await openFromTimeline();
    press("続ける");
    await screen.findByText("書きました。");
    await go(router, "/");
    expect(await screen.findByText("Timeline 2")).toBeDefined();
  });

  it("are loaded anew after a read, as the settings say when the bot was last used", async () => {
    hold(
      userMessage(1, "探して"),
      botMessage(2, "", [
        { tool: "search", input: {}, state: { status: "requested" } },
      ]),
    );
    backend.providers.replies = [says("見つかりません。")];
    const router = await open("/settings/ai-clients");
    await screen.findByText("AiClients 1");
    await go(router, "/bot/c1");
    press("続ける");
    await screen.findByText("見つかりません。");
    await go(router, "/settings/ai-clients");
    expect(await screen.findByText("AiClients 2")).toBeDefined();
  });

  it("are loaded again when one was opened before the write was answered", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    await go(router, "/");
    expect(await screen.findByText("Timeline 1")).toBeDefined();
    answer();
    expect(await screen.findByText("Timeline 2")).toBeDefined();
  });

  it.each([
    ["/trash", "Trash"],
    ["/topics/t1", "Topic"],
    ["/documents/d1", "Document"],
    ["/settings/ai-clients", "AiClients"],
  ])(
    "are loaded again when %s was still loading as the write was answered",
    async (path, feed) => {
      awaitingWrite();
      const router = await open("/bot/c1");
      await browserRead();
      const answer = backend.hold("approveToolCall");
      press("今回だけ許可");
      const release = holdFeed(feed);
      act(() => void router.navigate({ to: path }));
      await waitFor(() => expect(loads.get(feed)).toBe(1));
      answer();
      await browserRead();
      release();
      expect(await screen.findByText(`${feed} 2`)).toBeDefined();
      await browserRead();
      expect(loads.get(feed)).toBe(2);
    },
  );

  it("are loaded again when the open one was being loaded again as the write was answered", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    await go(router, "/trash");
    const release = holdFeed("Trash");
    act(() => void router.invalidate());
    await waitFor(() => expect(loads.get("Trash")).toBe(2));
    answer();
    await browserRead();
    release();
    expect(await screen.findByText("Trash 3")).toBeDefined();
  });

  it("are loaded anew when one was left while a load from before the write still ran", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    await go(router, "/trash");
    const release = holdFeed("Trash");
    act(() => void router.invalidate());
    await waitFor(() => expect(loads.get("Trash")).toBe(2));
    answer();
    await browserRead();
    await go(router, "/");
    release();
    await browserRead();
    await go(router, "/trash");
    expect(await screen.findByText("Trash 3")).toBeDefined();
  });

  it("are loaded anew when one had been left for the conversation while it loaded", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    const release = holdFeed("Trash");
    act(() => void router.navigate({ to: "/trash" }));
    await waitFor(() => expect(loads.get("Trash")).toBe(1));
    answer();
    await browserRead();
    release();
    await screen.findByText("Trash 2");
    await go(router, "/");
    expect(await screen.findByText("Timeline 2")).toBeDefined();
  });

  it("are loaded again when the conversation was opened anew before the write was answered", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    await go(router, "/");
    await go(router, "/bot/c1");
    expect(button("今回だけ許可")).toBeDefined();
    answer();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "今回だけ許可" })).toBeNull(),
    );
  });

  it("are loaded again when /bot was opened anew before the bot was enabled", async () => {
    backend.botEnabled = false;
    backend.conversations = [listItem("c1")];
    const router = await open("/bot");
    await browserRead();
    const answer = backend.hold("enableBot");
    press("有効にし直す");
    await go(router, "/");
    await go(router, "/bot");
    expect(button("有効にし直す")).toBeDefined();
    answer();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "有効にし直す" })).toBeNull(),
    );
  });

  it("are loaded again when the conversation was left while it was loaded again", async () => {
    awaitingWrite();
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    const reread = backend.hold("loadBot");
    act(() => void router.invalidate());
    await waitFor(() => expect(backend.inputsOf("loadBot")).toHaveLength(2));
    const release = holdFeed("Trash");
    act(() => void router.navigate({ to: "/trash" }));
    await waitFor(() => expect(loads.get("Trash")).toBe(1));
    answer();
    await browserRead();
    release();
    // The router never settles the load of the conversation, left by then.
    expect(await screen.findByText("Trash 2")).toBeDefined();
    reread();
  });

  it("are loaded anew when the conversation was left after the answer, while it was loaded again", async () => {
    awaitingWrite();
    // The approval is the only write.
    backend.providers.replies = [{ open: [] }];
    const router = await openFromTimeline();
    const answer = backend.hold("approveToolCall");
    press("今回だけ許可");
    const reread = backend.hold("loadBot");
    act(() => void router.invalidate());
    await waitFor(() => expect(backend.inputsOf("loadBot")).toHaveLength(2));
    answer();
    await browserRead();
    await go(router, "/trash");
    const release = holdFeed("Timeline");
    act(() => void router.navigate({ to: "/" }));
    await waitFor(() => expect(loads.get("Timeline")).toBe(2));
    await browserRead();
    // What the router held of it is gone, not shown until the load ends.
    expect(screen.queryByText("Timeline 1")).toBeNull();
    release();
    expect(await screen.findByText("Timeline 2")).toBeDefined();
    reread();
  });

  it("are loaded anew once the bot was enabled, which the settings list", async () => {
    backend.botEnabled = false;
    backend.conversations = [listItem("c1")];
    const router = await open("/settings/ai-clients");
    await screen.findByText("AiClients 1");
    await go(router, "/bot");
    press("有効にし直す");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "有効にし直す" })).toBeNull(),
    );
    await go(router, "/settings/ai-clients");
    expect(await screen.findByText("AiClients 2")).toBeDefined();
  });
});

describe("what is loaded again is taken", () => {
  const reload = async (router: Router) => {
    await act(() => router.invalidate());
    await browserRead();
  };
  const addElsewhere = () =>
    backend.conversation.changeElsewhere(() => {
      backend.conversation.messages.push(
        userMessage(3, "別の画面から"),
        botMessage(4, "別の画面の返事"),
      );
    });

  const disabled = () =>
    screen.queryByRole("button", { name: "有効にし直す" }) !== null;
  const PATHS = ["/bot", "/bot/c1", "/bot/new"];

  /** Opens a screen while the bot is not enabled. */
  const openDisabled = async (path: string) => {
    backend.botEnabled = false;
    backend.conversations = [listItem("c1")];
    hold(userMessage(1, "質問"), botMessage(2, "最初の返事"));
    const router = await open(path);
    await browserRead();
    expect(disabled()).toBe(true);
    return router;
  };

  it("on /bot, the conversations", async () => {
    backend.conversations = [listItem("c1")];
    const router = await open("/bot");
    await browserRead();
    backend.conversations = [listItem("c2")];
    await reload(router);
    const main = within(screen.getByRole("main"));
    expect(main.getByText("会話 c2")).toBeDefined();
    expect(main.queryByText("会話 c1")).toBeNull();
  });

  it.each(PATHS)("on %s, whether the bot is enabled", async (path) => {
    const router = await openDisabled(path);
    backend.botEnabled = true;
    await reload(router);
    expect(disabled()).toBe(false);
  });

  it.each(PATHS)(
    "on %s, by 「再試行」 after a reload that failed",
    async (path) => {
      const router = await openDisabled(path);
      backend.fail("loadBot", new TypeError("Failed to fetch"));
      await reload(router);
      backend.botEnabled = true;
      fireEvent.click(await screen.findByRole("button", { name: "再試行" }));
      await waitFor(() => expect(disabled()).toBe(false));
    },
  );

  it.each(PATHS)(
    "on %s, but for what was read before the bot was enabled here",
    async (path) => {
      const router = await openDisabled(path);
      const answer = backend.delay("loadBot");
      act(() => void router.invalidate());
      await waitFor(() => expect(backend.inputsOf("loadBot")).toHaveLength(2));
      await browserRead();
      press("有効にし直す");
      await waitFor(() => expect(disabled()).toBe(false));
      answer();
      await browserRead();
      expect(disabled()).toBe(false);
    },
  );

  it("on /bot, but not over the bot enabled in the moment it was read", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    try {
      await openDisabled("/bot");
      press("有効にし直す");
      await waitFor(() => expect(disabled()).toBe(false));
    } finally {
      vi.mocked(Date.now).mockRestore();
    }
  });

  it("on /bot, the settings, which are still read again when their save came in doubt after it", async () => {
    const router = await open("/bot");
    await browserRead();
    press("bot の設定");
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    backend.lose("changeApprovalMode");
    const failRead = backend.hold("getBotSettings");
    backend.fail("getBotSettings", systemFailure());
    press("保存する");
    await waitFor(() =>
      expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
    );
    await browserRead();
    const answer = backend.delay("loadBot");
    act(() => void router.invalidate());
    await waitFor(() => expect(backend.inputsOf("loadBot")).toHaveLength(2));
    await browserRead();
    failRead();
    await screen.findByText("設定を保存できたか確かめられませんでした。");
    answer();
    await browserRead();
    press("戻る");
    press("bot の設定");
    await waitFor(() =>
      expect(backend.inputsOf("getBotSettings")).toHaveLength(2),
    );
  });

  it("on /bot, in the place of the later pages, also of one still awaited", async () => {
    backend.conversations = [listItem("c1")];
    backend.nextCursor = "next";
    backend.nextPage = [listItem("c2")];
    const router = await open("/bot");
    await browserRead();
    press("さらに表示");
    const main = within(screen.getByRole("main"));
    await main.findByText("会話 c2");
    await reload(router);
    expect(main.queryByText("会話 c2")).toBeNull();
    const answer = backend.hold("listConversations");
    press("さらに表示");
    await browserRead();
    await reload(router);
    expect(button("さらに表示")).toBeDefined();
    answer();
    await browserRead();
    expect(main.queryByText("会話 c2")).toBeNull();
    press("さらに表示");
    expect(await main.findByText("会話 c2")).toBeDefined();
  });

  it("on /bot, also while a page after an earlier list is awaited beside one after it", async () => {
    backend.conversations = [listItem("c1")];
    backend.nextCursor = "next";
    backend.nextPage = [listItem("c2")];
    const router = await open("/bot");
    await browserRead();
    const answer = backend.hold("listConversations");
    press("さらに表示");
    await browserRead();
    backend.conversations = [listItem("c3")];
    await reload(router);
    press("さらに表示");
    await browserRead();
    // The earlier one is answered, and the later one is not.
    backend.fail("listConversations", undefined);
    backend.fail("listConversations", systemFailure());
    answer();
    const main = within(screen.getByRole("main"));
    await main.findByRole("button", { name: "再試行" });
    expect(main.getByText("会話 c3")).toBeDefined();
    expect(main.queryByText("会話 c1")).toBeNull();
  });

  it("in a conversation, once an open question is answered", async () => {
    hold(userMessage(1, "質問"), botMessage(2, "最初の返事"));
    const router = await open("/bot/c1");
    await browserRead();
    press("会話の操作");
    await waitFor(() => press("会話の名前を変更"));
    const dialog = await screen.findByRole("dialog");
    addElsewhere();
    await reload(router);
    expect(screen.queryByText("別の画面の返事")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    expect(await screen.findByText("別の画面の返事")).toBeDefined();
  });

  it("in a conversation, but not over the reason of a refusal being written", async () => {
    awaitingWrite();
    const router = await open("/bot/c1");
    await browserRead();
    press("操作しない");
    const reason =
      await screen.findByLabelText<HTMLTextAreaElement>("理由（任意）");
    fireEvent.change(reason, { target: { value: "まだ早い" } });
    await backend.conversation.rejectToolCall({
      ...backend.conversation.page().conversation,
      expectedVersion: backend.conversation.version,
      toolCallId: "t2-0",
      reason: null,
    });
    await reload(router);
    expect(reason.isConnected && reason.value).toBe("まだ早い");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "閉じる",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "今回だけ許可" })).toBeNull(),
    );
  });

  it("in a conversation, once it is answered whether to save an edit", async () => {
    hold(
      userMessage(1, "書いて"),
      botMessage(2, "書きました", [
        { tool: "post_memo", state: completedWith("{}") },
      ]),
    );
    const router = await open("/bot/c1");
    await browserRead();
    press("このメッセージを編集");
    write("やっぱり");
    press("編集を保存して送信");
    const dialog = await screen.findByRole("dialog");
    addElsewhere();
    await reload(router);
    expect(screen.queryByText("別の画面の返事")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(await screen.findByText("別の画面の返事")).toBeDefined();
  });

  it("in a conversation, before an earlier message is edited, asking about what is written since", async () => {
    const conversation = hold(
      userMessage(1, "最初"),
      botMessage(2, "最初の返事"),
      userMessage(3, "次"),
      botMessage(4, "次の返事"),
    );
    conversation.pageSize = 2;
    backend.providers.replies = [says("新しい返事")];
    const router = await open("/bot/c1");
    await browserRead();
    press("以前のメッセージを表示");
    await screen.findByText("最初の返事");
    const [first] = within(screen.getByRole("main")).getAllByRole("button", {
      name: "このメッセージを編集",
    });
    fireEvent.click(first as HTMLElement);
    write("直した最初");
    conversation.changeElsewhere(() => {
      conversation.messages.push(
        userMessage(5, "書いて"),
        botMessage(6, "書きました", [
          { tool: "post_memo", state: completedWith("{}") },
        ]),
      );
    });
    await reload(router);
    expect(screen.queryByText("最初の返事")).toBeNull();
    press("編集を保存して送信");
    const dialog = await screen.findByRole("dialog");
    expect(backend.inputsOf("editUserMessage")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));
    await screen.findByText("新しい返事");
    for (const gone of ["次の返事", "書いて", "書きました"]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    expect(
      backend.providers.replyTurns[0]?.messages.map(({ text }) => text),
    ).toEqual(["直した最初"]);
  });

  it("in a conversation, with what is written kept", async () => {
    hold(userMessage(1, "質問"), botMessage(2, "最初の返事"));
    const router = await open("/bot/c1");
    await browserRead();
    write("書きかけ");
    addElsewhere();
    await reload(router);
    expect(screen.getByText("別の画面の返事")).toBeDefined();
    expect(composer().value).toBe("書きかけ");
  });

  it("on /bot/new, the memo, unless the user went on without it", async () => {
    attachment.memo = {
      id: "m1",
      body: "前の本文",
      postedAt: new Date("2026-06-18T01:24:00.000Z"),
    };
    const router = await open("/bot/new?memo=m1");
    await browserRead();
    attachment.memo = { ...attachment.memo, body: "直した本文" };
    await reload(router);
    expect(screen.getByText("直した本文")).toBeDefined();
    attachment.memo = null;
    await reload(router);
    press("添付なしで始める");
    await reload(router);
    expect(screen.queryByText("メモが見つかりません")).toBeNull();
  });

  it("on /bot/new, the memo that was gone as the words went out", async () => {
    attachment.memo = {
      id: "m1",
      body: "メモの本文",
      postedAt: new Date("2026-06-18T01:24:00.000Z"),
    };
    const router = await open("/bot/new?memo=m1");
    await browserRead();
    write("整理して");
    backend.fail("startConversation", memoGone());
    press("送信");
    await screen.findByText("メモが見つかりません");
    attachment.memo = { ...attachment.memo };
    await reload(router);
    expect(screen.getByText("メモの本文")).toBeDefined();
    expect(screen.queryByText("メモが見つかりません")).toBeNull();
    expect(composer().value).toBe("整理して");
  });

  it("on /bot/new, the memo, which was gone by the answer to the words", async () => {
    attachment.memo = {
      id: "m1",
      body: "メモの本文",
      postedAt: new Date("2026-06-18T01:24:00.000Z"),
    };
    const router = await open("/bot/new?memo=m1");
    await browserRead();
    write("整理して");
    const answer = backend.hold("startConversation");
    backend.fail("startConversation", memoGone());
    press("送信");
    attachment.memo = { ...attachment.memo };
    await reload(router);
    answer();
    expect(await screen.findByText("メモが見つかりません")).toBeDefined();
  });

  it("on /bot/new, but not the memo as it was before it was gone", async () => {
    attachment.memo = {
      id: "m1",
      body: "メモの本文",
      postedAt: new Date("2026-06-18T01:24:00.000Z"),
    };
    const router = await open("/bot/new?memo=m1");
    await browserRead();
    write("整理して");
    // A load that began at the very time counts as one from before.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const loadedAgain = backend.delay("loadBot");
    act(() => void router.invalidate());
    await browserRead();
    backend.fail("startConversation", memoGone());
    press("送信");
    await screen.findByText("メモが見つかりません");
    loadedAgain();
    await browserRead();
    await browserRead();
    expect(screen.getByText("メモが見つかりません")).toBeDefined();
    expect(screen.queryByText("メモの本文")).toBeNull();
    vi.mocked(Date.now).mockRestore();
  });

  it("on /bot/new, and still tells which conversations there were before the words went out", async () => {
    const router = await open("/bot/new");
    await browserRead();
    backend.fail("startConversation", lostAnswer());
    backend.fail("listConversations", lostAnswer());
    write("届いた？");
    press("送信");
    await screen.findByRole("button", { name: "再送信" });
    backend.conversations = [
      listItem("c1", {
        latestMessageHead: { role: "user", text: "届いた？" },
        messageCount: 1,
      }),
    ];
    await reload(router);
    // Other words that failed in between do not make them forgotten.
    backend.fail("startConversation", systemFailure());
    write("別の話");
    press("送信");
    await waitFor(() =>
      expect(backend.inputsOf("startConversation")).toHaveLength(2),
    );
    await browserRead();
    // Nor does another look that failed.
    backend.fail("listConversations", lostAnswer());
    write("届いた？");
    press("再送信");
    await screen.findByText(
      "会話を作成できたか確かめられませんでした。下書きは残っています。",
    );
    press("再送信");
    await waitFor(() => expect(router.state.location.pathname).toBe("/bot/c1"));
    expect(backend.inputsOf("startConversation")).toHaveLength(2);
  });
});

describe("a reload that fails leaves", () => {
  const NOTICE = /^最新の内容を読み込めませんでした。/;
  const failToReload = async (router: Router) => {
    backend.fail("loadBot", new TypeError("Failed to fetch"));
    await act(() => router.invalidate());
    await screen.findByText(NOTICE);
  };

  it.each(["/bot/c1", "/bot/new"])("what is written on %s", async (path) => {
    hold(userMessage(1, "質問"), botMessage(2, "最初の返事"));
    const router = await open(path);
    await browserRead();
    const field = composer();
    write("書きかけ");
    await failToReload(router);
    expect(composer()).toBe(field);
    expect(field.value).toBe("書きかけ");
  });

  it("the conversations on /bot", async () => {
    backend.conversations = [listItem("c1")];
    const router = await open("/bot");
    await browserRead();
    await failToReload(router);
    expect(within(screen.getByRole("main")).getByText("会話 c1")).toBeDefined();
  });
});

describe("where a conversation is read", () => {
  const HEIGHT = 1000;
  const frame = () =>
    document.querySelector(SCREEN_SCROLL_SELECTOR) as HTMLElement;
  const readAt = (top: number) => {
    frame().scrollTop = top;
    fireEvent.scroll(frame());
  };
  let height: MockInstance<() => number>;
  const MESSAGE = 300;
  /** How high what stands above the messages is. */
  let above: number;
  /** The screen grows, or the frame it is read in changes. */
  let resize: (to: number, what?: "screen" | "frame") => void;

  beforeEach(() => {
    window.sessionStorage.clear();
    hold(userMessage(1, "質問"), botMessage(2, "最初の返事"));
    height = vi
      .spyOn(Element.prototype, "scrollHeight", "get")
      .mockReturnValue(HEIGHT);
    above = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const row = [...document.querySelectorAll("[data-message]")].indexOf(
          this,
        );
        return row < 0
          ? new DOMRect()
          : new DOMRect(
              0,
              above + row * MESSAGE - frame().scrollTop,
              0,
              MESSAGE,
            );
      },
    );
    const watched: Readonly<{ element: Element; changed: () => void }>[] = [];
    resize = (to, what = "screen") => {
      height.mockReturnValue(to);
      for (const { element, changed } of [...watched]) {
        if ((element === frame()) === (what === "frame")) changed();
      }
    };
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(readonly changed: () => void) {}
        observe(element: Element) {
          watched.push({ element, changed: this.changed });
        }
        disconnect() {
          const left = watched.filter(
            ({ changed }) => changed !== this.changed,
          );
          watched.splice(0, watched.length, ...left);
        }
      },
    );
    Element.prototype.scrollTo = function (this: Element) {
      this.scrollTop = 0;
      // A browser tells of a scroll only later.
      queueMicrotask(() => this.dispatchEvent(new Event("scroll")));
    } as never;
    // The only thing an address names here is the whole of the screen.
    Element.prototype.scrollIntoView = () => {
      frame().scrollTop = 0;
    };
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    height.mockRestore();
    vi.mocked(Element.prototype.getBoundingClientRect).mockRestore();
    vi.unstubAllGlobals();
  });

  it("is its end when it is opened from the list", async () => {
    const router = await open("/bot");
    await browserRead();
    await go(router, "/bot/c1");
    await screen.findByText("最初の返事");
    expect(frame().scrollTop).toBe(HEIGHT);
  });

  it("is its end when it is opened by its address", async () => {
    await open("/bot/c1");
    await screen.findByText("最初の返事");
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT);
  });

  it("is no longer looked after once the conversation is left", async () => {
    const router = await open("/");
    await screen.findByText("Timeline 1");
    await go(router, "/trash");
    const listeners = router.subscribers.size;
    await go(router, "/bot/c1");
    await screen.findByText("最初の返事");
    await go(router, "/trash");
    await screen.findByText(/^Trash/);
    expect(router.subscribers.size).toBe(listeners);
  });

  it.each([0, 200])(
    "is where it was left (%i) when the user goes back to it, and stays there",
    async (place) => {
      const router = await openFromTimeline();
      await screen.findByText("最初の返事");
      readAt(place);
      await go(router, "/trash");
      await screen.findByText(/^Trash/);
      act(() => router.history.back());
      await waitFor(() => expect(composer()).toBeDefined());
      await browserRead();
      expect(frame().scrollTop).toBe(place);
      resize(HEIGHT + 36);
      expect(frame().scrollTop).toBe(place);
    },
  );

  it.each([
    ["its end", HEIGHT, HEIGHT + 500],
    ["its top", 0, 0],
    ["200", 200, 200],
  ])(
    "is where it was left (%s) once it has loaded slowly",
    async (_, left, place) => {
      const router = await openFromTimeline();
      await screen.findByText("最初の返事");
      readAt(left);
      await go(router, "/trash");
      const opens = backend.hold("getConversation");
      act(() => router.history.back());
      await screen.findAllByText("会話");
      // What says that it loads is too low to be scrolled.
      readAt(0);
      resize(HEIGHT + 300);
      opens();
      await screen.findByText("最初の返事");
      resize(HEIGHT + 500);
      expect(frame().scrollTop).toBe(place);
    },
  );

  it("is where it was left when the user is back before the next screen has loaded", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    await startToLeave(router, composer());
    readAt(0);
    act(() => router.history.back());
    await browserRead();
    await browserRead();
    expect(composer().closest("[style*=none]")).toBeNull();
    expect(frame().scrollTop).toBe(200);
  });

  it("is what its address names, also once it has loaded slowly", async () => {
    const router = await open("/");
    await screen.findByText("Timeline 1");
    const opens = backend.hold("getConversation");
    act(() => void router.navigate({ to: "/bot/c1", hash: "main" } as never));
    await screen.findAllByText("会話");
    opens();
    await screen.findByText("最初の返事");
    expect(frame().scrollTop).toBe(0);
    resize(HEIGHT + 36);
    expect(frame().scrollTop).toBe(0);
  });

  it("is its end when its first load failed and was tried again", async () => {
    const router = await open("/");
    await screen.findByText("Timeline 1");
    readAt(700);
    backend.fail("getConversation", systemFailure());
    await go(router, "/bot/c1");
    await screen.findByText("会話を読み込めませんでした");
    press("再試行");
    await screen.findByText("最初の返事");
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT);
  });

  it("is where it was left after its address was opened again", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    await go(router, "/bot/c1");
    expect(frame().scrollTop).toBe(200);
    await go(router, "/trash");
    act(() => router.history.back());
    await waitFor(() => expect(composer()).toBeDefined());
    await browserRead();
    expect(frame().scrollTop).toBe(200);
  });

  it("is kept for a reload", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    fireEvent(window, new Event("pagehide"));
    expect(keptPlace(visitOf(router.latestLocation))).toEqual({
      message: backend.conversation.messages[0]?.messageId,
      top: -200,
    });
  });

  it.each([
    ["/bot/c1", 200],
    ["/bot/c1#main", 0],
  ])(
    "is the place kept for a reload of %s, when that is over",
    async (path, place) => {
      await open(path, (router) => {
        keepPlace(visitOf(router.latestLocation), {
          message: backend.conversation.messages[0]?.messageId ?? "",
          top: -200,
        });
        // What the server has drawn is there before anyone listens.
        vi.spyOn(router, "emit").mockReturnValue(undefined);
      });
      await screen.findByText("最初の返事");
      expect(frame().scrollTop).toBe(place);
      resize(HEIGHT + 36);
      expect(frame().scrollTop).toBe(place);
    },
  );

  it("is its end when the browser keeps no place", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });
    onTestFinished(
      () => void vi.mocked(Storage.prototype.setItem).mockRestore(),
    );
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    press("会話の操作");
    await waitFor(() => press("bot の設定"));
    await waitFor(() => expect(document.querySelector("textarea")).toBeNull());
    press("戻る");
    await waitFor(() => expect(composer()).toBeDefined());
    expect(frame().scrollTop).toBe(200);
    await go(router, "/trash");
    act(() => router.history.back());
    await waitFor(() => expect(composer()).toBeDefined());
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT);
  });

  it("follows the end as the screen grows, unless the reader has gone up", async () => {
    await openFromTimeline();
    await screen.findByText("最初の返事");
    resize(HEIGHT + 18);
    expect(frame().scrollTop).toBe(HEIGHT + 18);
    resize(HEIGHT + 36, "frame");
    expect(frame().scrollTop).toBe(HEIGHT + 36);
    readAt(HEIGHT + 36 - 80);
    resize(HEIGHT + 72);
    expect(frame().scrollTop).toBe(HEIGHT + 72);
    readAt(HEIGHT + 72 - 81);
    resize(HEIGHT + 108);
    expect(frame().scrollTop).toBe(HEIGHT + 72 - 81);
  });

  it("is no longer the end once the reader has gone up, however much was added before", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    height.mockReturnValue(HEIGHT + 500);
    backend.conversation.changeElsewhere(() => {
      backend.conversation.title = "別の画面で付けた名前";
    });
    await act(() => router.invalidate());
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT + 500);
    // The browser tells of a scroll later.
    frame().scrollTop = HEIGHT + 100;
    backend.conversation.changeElsewhere(() => {
      backend.conversation.title = "もう一度付けた名前";
    });
    await act(() => router.invalidate());
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT + 100);
    resize(HEIGHT + 1000);
    expect(frame().scrollTop).toBe(HEIGHT + 100);
    readAt(HEIGHT + 1000);
    readAt(HEIGHT + 800);
    resize(HEIGHT + 1100);
    expect(frame().scrollTop).toBe(HEIGHT + 800);
  });

  it("is still the end when the screen grew before the scroll to it was told", async () => {
    await openFromTimeline();
    await screen.findByText("最初の返事");
    height.mockReturnValue(HEIGHT + 200);
    fireEvent.scroll(frame());
    resize(HEIGHT + 200);
    expect(frame().scrollTop).toBe(HEIGHT + 200);
  });

  it("stays on the same lines as older messages come in, whatever was added below", async () => {
    const server = hold(
      userMessage(1, "質問"),
      botMessage(2, "最初の返事"),
      userMessage(3, "次"),
      botMessage(4, "はい"),
    );
    server.pageSize = 2;
    const router = await openFromTimeline();
    await screen.findByText("はい");
    readAt(200);
    // Below, as the browser tells of it, and as the conversation does.
    resize(HEIGHT + 300);
    height.mockReturnValue(HEIGHT + 400);
    backend.conversation.changeElsewhere(() => {
      backend.conversation.title = "別の画面で付けた名前";
    });
    await act(() => router.invalidate());
    await browserRead();
    expect(frame().scrollTop).toBe(200);
    // Above.
    height.mockReturnValue(HEIGHT + 900);
    press("以前のメッセージを表示");
    await screen.findByText("質問");
    expect(frame().scrollTop).toBe(200 + 2 * MESSAGE);
    // The next visit begins without them.
    await go(router, "/trash");
    act(() => router.history.back());
    await screen.findByText("はい");
    expect(screen.queryByText("質問")).toBeNull();
    expect(frame().scrollTop).toBe(200);
    // What was read among them is not there to go back to.
    press("以前のメッセージを表示");
    await screen.findByText("質問");
    readAt(100);
    await go(router, "/trash");
    act(() => router.history.back());
    await screen.findByText("はい");
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT + 900);
    press("以前のメッセージを表示");
    await screen.findByText("質問");
    expect(frame().scrollTop).toBe(HEIGHT + 900);
  });

  it("is where it was last scrolled to, also while the next screen loads", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(100);
    const release = holdFeed("Trash");
    act(() => void router.navigate({ to: "/trash" }));
    readAt(200);
    await act(async () => release());
    await screen.findByText(/^Trash/);
    act(() => router.history.back());
    await waitFor(() => expect(composer()).toBeDefined());
    await browserRead();
    expect(frame().scrollTop).toBe(200);
  });

  it("stays on the same lines when what is above them changes its height", async () => {
    await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(400);
    above = 50;
    resize(HEIGHT + 50);
    expect(frame().scrollTop).toBe(450);
    // A scroll is taken as it is, also one not told of yet, and is not ended.
    frame().scrollTop = 500;
    const puts = vi.spyOn(Element.prototype, "scrollTop", "set");
    onTestFinished(() => puts.mockRestore());
    resize(HEIGHT + 90);
    expect(puts).not.toHaveBeenCalled();
    above = 0;
    resize(HEIGHT + 40);
    expect(frame().scrollTop).toBe(450);
  });

  it("is a place under all of the messages, too", async () => {
    await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(2 * MESSAGE + 50);
    above = 50;
    resize(HEIGHT + 50);
    expect(frame().scrollTop).toBe(2 * MESSAGE + 100);
  });

  it("is where it was left near the end, before the notices there are drawn", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    resize(HEIGHT + 130);
    readAt(HEIGHT - 50);
    await go(router, "/trash");
    height.mockReturnValue(HEIGHT);
    act(() => router.history.back());
    await waitFor(() => expect(composer()).toBeDefined());
    await browserRead();
    fireEvent.scroll(frame());
    resize(HEIGHT + 130);
    expect(frame().scrollTop).toBe(HEIGHT - 50);
  });

  it("is kept by visit when another of the same address comes in its place", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    await go(router, "/trash");
    await go(router, "/bot/c1");
    await screen.findByText("最初の返事");
    readAt(100);
    act(() => router.history.go(-2));
    await browserRead();
    expect(frame().scrollTop).toBe(200);
    readAt(400);
    await go(router, "/trash");
    act(() => router.history.back());
    await waitFor(() => expect(composer()).toBeDefined());
    await browserRead();
    expect(frame().scrollTop).toBe(400);
  });

  /** The browser's own history, in which a link within the screen is a visit. */
  async function openInBrowser(text = "最初の返事") {
    window.history.pushState(null, "", "/bot/c1");
    const history = createBrowserHistory();
    onTestFinished(() => {
      history.destroy();
      window.history.pushState(null, "", "/");
    });
    const router = await open("/", (router) =>
      router.update({ ...router.options, history }),
    );
    await screen.findByText(text);
    await browserRead();
    return router;
  }
  const openStep = async () => {
    press("会話の操作");
    await waitFor(() => press("bot の設定"));
    await waitFor(() => expect(document.querySelector("textarea")).toBeNull());
  };
  /** As the browser does it: it scrolls first. */
  const skipToMain = async (router: AnyRouter) => {
    const from = router.latestLocation;
    const again = from.hash === "main";
    fireEvent.click(screen.getByText("本文へ移動"));
    frame().scrollTop = 0;
    if (again) {
      // jsdom takes the same address for no visit.
      History.prototype.pushState.call(window.history, null, "", "#main");
      fireEvent(window, new PopStateEvent("popstate", { state: null }));
    }
    await waitFor(() => expect(router.latestLocation).not.toBe(from));
    fireEvent.scroll(frame());
  };

  it.each([200, HEIGHT])(
    "is where it was left (%i) by 「本文へ移動」, which the browser follows first",
    async (place) => {
      const router = await openInBrowser();
      readAt(place);
      const answer = holdSession();
      await skipToMain(router);
      await act(async () => answer());
      await browserRead();
      expect(frame().scrollTop).toBe(0);
      readAt(300);
      act(() => router.history.back());
      await waitFor(() => expect(router.latestLocation.hash).toBe(""));
      await browserRead();
      expect(frame().scrollTop).toBe(place);
    },
  );

  it.each([500, HEIGHT])(
    "is the top each time 「本文へ移動」 is pressed, also from %i",
    async (place) => {
      const router = await openInBrowser();
      await skipToMain(router);
      await browserRead();
      readAt(place);
      await skipToMain(router);
      await browserRead();
      expect(frame().scrollTop).toBe(0);
      resize(HEIGHT + 36);
      expect(frame().scrollTop).toBe(0);
    },
  );

  it.each([
    [200, 200],
    [HEIGHT, HEIGHT + 24],
  ])(
    "is where it was (%i) after a step in which 「本文へ移動」 was pressed, and can be read on from there",
    async (place, then) => {
      const router = await openInBrowser();
      readAt(place);
      await openStep();
      await skipToMain(router);
      await browserRead();
      press("戻る");
      await waitFor(() => expect(composer()).toBeDefined());
      expect(frame().scrollTop).toBe(place);
      resize(HEIGHT + 24);
      expect(frame().scrollTop).toBe(then);
      readAt(400);
      resize(HEIGHT + 124);
      expect(frame().scrollTop).toBe(400);
    },
  );

  it("is the place of the visit that came while a step was open", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    await go(router, "/trash");
    await go(router, "/bot/c1");
    await screen.findByText("最初の返事");
    readAt(100);
    await openStep();
    act(() => router.history.go(-2));
    await browserRead();
    press("戻る");
    await waitFor(() => expect(composer()).toBeDefined());
    expect(frame().scrollTop).toBe(200);
    await act(() => router.navigate({ to: "/bot/c1", hash: "main" } as never));
    await browserRead();
    await openStep();
    await go(router, "/bot/c1");
    press("戻る");
    await waitFor(() => expect(composer()).toBeDefined());
    expect(frame().scrollTop).toBe(HEIGHT);
  });

  it("is left alone when the address names a place in the screen", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    const name = (hash: string) =>
      act(() => router.navigate({ to: "/bot/c1", hash } as never));
    readAt(200);
    await name("main");
    await browserRead();
    expect(frame().scrollTop).toBe(0);
    resize(HEIGHT + 36);
    expect(frame().scrollTop).toBe(0);
    // Back in the same conversation, and the same one opened anew.
    readAt(HEIGHT);
    act(() => router.history.back());
    await browserRead();
    expect(frame().scrollTop).toBe(200);
    await name("main");
    await browserRead();
    await go(router, "/bot/c1");
    expect(frame().scrollTop).toBe(HEIGHT + 36);
  });

  it.each([
    [200, 200],
    [0, 0],
    [HEIGHT, HEIGHT + 36],
  ])(
    "stays where it is read (%i) when a link names nothing that is there, as a note of a reply does",
    async (place, then) => {
      hold(userMessage(1, "質問"), botMessage(2, "根拠[^1]\n\n[^1]: 出典"));
      const router = await openInBrowser("出典");
      readAt(place);
      fireEvent.click(screen.getByText("1", { selector: "a" }));
      await waitFor(() => expect(router.latestLocation.hash).not.toBe(""));
      await browserRead();
      expect(document.getElementById(router.latestLocation.hash)).toBeNull();
      expect(frame().scrollTop).toBe(place);
      resize(HEIGHT + 36);
      expect(frame().scrollTop).toBe(then);
    },
  );

  it("is read on while a link that names nothing is followed", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    const answer = holdSession();
    act(
      () => void router.navigate({ to: "/bot/c1", hash: "nothing" } as never),
    );
    await waitFor(() => expect(router.latestLocation.hash).toBe("nothing"));
    readAt(350);
    await act(async () => answer());
    await browserRead();
    expect(frame().scrollTop).toBe(350);
    act(() => router.history.back());
    await browserRead();
    expect(frame().scrollTop).toBe(200);
  });

  it("is its end when it is opened by an address that names nothing in it", async () => {
    await open("/bot/c1#nothing");
    await screen.findByText("最初の返事");
    await browserRead();
    expect(frame().scrollTop).toBe(HEIGHT);
  });

  it.each([200, HEIGHT])(
    "is not pulled back (to %i) by a reply while 「本文へ移動」 is followed",
    async (place) => {
      const router = await openInBrowser();
      readAt(place);
      const answer = holdSession();
      await skipToMain(router);
      resize(HEIGHT + 36);
      expect(frame().scrollTop).toBe(0);
      readAt(400);
      resize(HEIGHT + 72);
      expect(frame().scrollTop).toBe(400);
      await act(async () => answer());
      await browserRead();
      expect(frame().scrollTop).toBe(0);
    },
  );

  it("follows its end on, while a link that has not moved it is followed", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    const answer = holdSession();
    act(
      () => void router.navigate({ to: "/bot/c1", hash: "nothing" } as never),
    );
    await waitFor(() => expect(router.latestLocation.hash).toBe("nothing"));
    resize(HEIGHT + 36);
    expect(frame().scrollTop).toBe(HEIGHT + 36);
    await act(async () => answer());
  });

  it("is its end again after a step, which itself is not scrolled", async () => {
    const router = await openFromTimeline();
    await screen.findByText("最初の返事");
    press("会話の操作");
    await waitFor(() => press("bot の設定"));
    await waitFor(() => expect(document.querySelector("textarea")).toBeNull());
    readAt(0);
    resize(HEIGHT + 36);
    resize(HEIGHT + 36, "frame");
    backend.conversation.changeElsewhere(() => {
      backend.conversation.title = "別の画面で付けた名前";
    });
    await act(() => router.invalidate());
    await browserRead();
    expect(frame().scrollTop).toBe(0);
    press("戻る");
    await waitFor(() => expect(composer()).toBeDefined());
    expect(frame().scrollTop).toBe(HEIGHT + 36);
  });

  it("is where it was after a step that was opened in the middle of it", async () => {
    await openFromTimeline();
    await screen.findByText("最初の返事");
    readAt(200);
    press("会話の操作");
    await waitFor(() => press("bot の設定"));
    await waitFor(() => expect(document.querySelector("textarea")).toBeNull());
    readAt(0);
    press("戻る");
    await waitFor(() => expect(composer()).toBeDefined());
    expect(frame().scrollTop).toBe(200);
  });
});
