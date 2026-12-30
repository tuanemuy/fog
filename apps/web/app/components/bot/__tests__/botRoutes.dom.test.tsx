import type { ToolCallStateView } from "@repo/core/application/bot/view";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  open,
  type Router,
  serve,
} from "@/presentation/__tests__/productionRoutes";

vi.mock("@/components/bot/actions", async () => {
  const { backend, fakeActions } = await import("./fakeBackend");
  return {
    ...fakeActions,
    loadBotFn: () => backend.answer("loadBot", null, () => backend.loaded),
    getAttachedMemoFn: async () => null,
  };
});
vi.mock("@/presentation/bot/providers", async () => {
  const { fakeClients } = await import("./fakeBackend");
  return { LLM_PROVIDER_CLIENTS: fakeClients };
});

const { backend, hold, keepKey, listItem, USER } = await import(
  "./fakeBackend"
);
const { browserRead, composer, press, write } = await import("./screenQueries");
const { botMessage, userMessage } = await import(
  "@/presentation/bot/__tests__/messages"
);
const { M1, says } = await import("@/presentation/bot/__tests__/sessionScreen");
const { browserModelPreferenceStore } = await import(
  "@/presentation/bot/modelPreferenceStore"
);

let loads: Map<string, number>;

beforeEach(async () => {
  cleanup();
  window.localStorage.clear();
  backend.reset();
  await keepKey();
  await browserModelPreferenceStore.put(USER, M1.provider, M1.model);
  loads = new Map();
  serve(async (feed) => {
    const load = (loads.get(feed) ?? 0) + 1;
    loads.set(feed, load);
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

/** Opens the timeline and then a conversation, so that the router holds the first. */
const openFromTimeline = async () => {
  const router = await open("/");
  await screen.findByText("Timeline 1");
  await go(router, "/bot/c1");
  return router;
};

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

  it("are shown as they were when the bot only read", async () => {
    hold(
      userMessage(1, "探して"),
      botMessage(2, "", [
        { tool: "search", input: {}, state: { status: "requested" } },
      ]),
    );
    backend.providers.replies = [says("見つかりません。")];
    const router = await openFromTimeline();
    press("続ける");
    await screen.findByText("見つかりません。");
    await go(router, "/");
    expect(await screen.findByText("Timeline 1")).toBeDefined();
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
