import type {
  SearchOutputView,
  SearchResultItemView,
} from "@repo/core/application/search/view";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLoaderData,
  useRouterState,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { type ReactElement, use } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import {
  type SearchOutcome,
  SearchResults,
} from "@/components/search/SearchResults";
import { SearchLoad, SearchScreen } from "@/components/search/SearchScreen";
import {
  type SearchPageSearch,
  type SearchTopic,
  searchPageSchema,
} from "@/components/search/search";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  searchMoreFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  loadMemoToEditFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  editMemoFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/search/actions", () => ({
  searchMoreFn: mocks.searchMoreFn,
}));

vi.mock("@/components/timeline/actions", () => ({
  loadMemoToEditFn: mocks.loadMemoToEditFn,
  editMemoFn: mocks.editMemoFn,
}));

const TOPICS: SearchTopic[] = [
  { id: "t2", name: "春の展示", archived: true },
  { id: "t1", name: "京都の週末", archived: false },
  { id: "t3", name: "写真の練習", archived: false },
];

const MEMO: SearchResultItemView = {
  type: "memo",
  id: "m1",
  snippet: "鴨川を歩くなら、朝のうちに。",
  timestamp: new Date("2026-06-18T01:24:00Z"),
  sourceOfDocumentIds: [],
};

const document = (
  id: string,
  topicId: string,
  topicName: string,
  bodySnippet = "朝の搬入は9時から。",
): SearchResultItemView => ({
  type: "document",
  id,
  title: `題 ${id}`,
  snippet: `題 ${id} ${bodySnippet}`,
  bodySnippet,
  timestamp: new Date("2026-04-12T00:14:00Z"),
  topicId,
  topicName,
  sourceMemoIds: [],
});

const page = (
  items: SearchOutputView["items"],
  nextCursor: string | null = null,
): SearchOutputView => ({ items, count: items.length, nextCursor });

const results = (
  keyword: string,
  items: SearchOutputView["items"],
  nextCursor: string | null = null,
): SearchOutcome => ({
  kind: "results",
  keyword,
  page: page(items, nextCursor),
});

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((settle, fail) => {
    resolve = settle;
    reject = fail;
  });
  return { promise, resolve, reject };
}

type Load = Readonly<{
  topics: readonly SearchTopic[];
  outcome: SearchOutcome;
}>;

// The route's half of the screen: one load for each URL, streamed in.
let answer: (search: SearchPageSearch) => Promise<Load>;
let loads: Map<string, Promise<Load>>;

function Streamed({ search }: Readonly<{ search: SearchPageSearch }>) {
  const promise = loads.get(JSON.stringify(search)) as Promise<Load>;
  const { topics, outcome } = use(promise);
  return <SearchResults topics={topics} search={search} outcome={outcome} />;
}

function Route(): ReactElement {
  const search = searchPageSchema.parse(
    useRouterState({ select: (state) => state.location.search }),
  );
  const key = JSON.stringify(search);
  if (!loads.has(key)) loads.set(key, answer(search));
  return (
    <SearchScreen search={search}>
      <SearchLoad keyword={search.q} loadId={key}>
        <Streamed search={search} />
      </SearchLoad>
    </SearchScreen>
  );
}

const draw = async (query = "") => {
  const rendered = await renderWithRouter(withShell(<Route />), {
    path: `/search?${query}`,
  });
  return rendered;
};

/** Loads that are already there, with the given outcome for any keyword. */
const answering =
  (outcomeOf: (search: SearchPageSearch) => SearchOutcome) =>
  async (search: SearchPageSearch): Promise<Load> => ({
    topics: TOPICS,
    outcome: search.q === undefined ? { kind: "idle" } : outcomeOf(search),
  });

beforeEach(() => {
  loads = new Map();
  answer = answering(({ q = "" }) =>
    results(q, [
      document("d1", "t1", "京都の週末"),
      MEMO,
      document("d2", "t2", "春の展示"),
    ]),
  );
});

afterEach(() => {
  vi.resetAllMocks();
});

const field = () =>
  screen.getByRole<HTMLInputElement>("textbox", {
    name: "メモとドキュメントを検索",
  });
const submit = () => fireEvent.submit(field().closest("form") as HTMLElement);
const type = (value: string) =>
  fireEvent.change(field(), { target: { value } });
const chips = () =>
  within(screen.getByRole("list", { name: "絞り込み" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
const heading = (keyword: string) =>
  screen.findByRole("heading", { name: `「${keyword}」の検索結果` });
const rows = () =>
  within(screen.getByRole("region", { name: /の検索結果$/ }))
    .getAllByRole("listitem")
    .map((item) => item.firstElementChild as HTMLElement);

describe("before a search", () => {
  it("says what can be searched, and never searches for nothing", async () => {
    const { router } = await draw();
    expect(await screen.findByText("言葉から探す")).toBeTruthy();
    expect(
      screen.getByText(
        "メモとドキュメントをまとめて検索します。完了済みのトピックも含まれます。",
      ),
    ).toBeTruthy();
    expect(field().placeholder).toBe("キーワードで検索");
    submit();
    type("   ");
    submit();
    expect(router.state.location.search).toEqual({});
    type("  朝 ");
    submit();
    await heading("朝");
    expect(router.state.location.search).toEqual({ q: "朝" });
    expect(field().value).toBe("朝");
    expect(screen.queryByText("言葉から探す")).toBeNull();
  });

  it("offers the guide while the topics are still loading, not a skeleton", async () => {
    answer = () => new Promise(() => {});
    await draw();
    expect(screen.getByText("言葉から探す")).toBeTruthy();
    expect(globalThis.document.querySelector("[data-skeleton]")).toBeNull();
    expect(chips()).toEqual(["すべて", "＋ トピック"]);
  });

  it("goes back to the guide when the keyword is cleared, keeping the topic", async () => {
    const { router } = await draw("q=朝&topic=t1");
    await heading("朝");
    fireEvent.click(screen.getByRole("button", { name: "検索語を消す" }));
    expect(await screen.findByText("言葉から探す")).toBeTruthy();
    expect(field().value).toBe("");
    expect(globalThis.document.activeElement).toBe(field());
    expect(router.state.location.search).toEqual({ topic: "t1" });
  });
});

describe("the results", () => {
  it("draws kind, time, title, excerpt and topic, a document leading to its place and a memo to its edit", async () => {
    const { expectInternalHrefsToResolve } = await draw("q=朝");
    await heading("朝");
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(
      rows().map((row) => [
        row.textContent,
        row.getAttribute("href") ?? row.tagName,
      ]),
    ).toEqual([
      [
        "ドキュメント4月12日 09:14題 d1朝の搬入は9時から。京都の週末",
        "/documents/d1",
      ],
      ["メモ6月18日 10:24鴨川を歩くなら、朝のうちに。", "BUTTON"],
      [
        "ドキュメント4月12日 09:14題 d2朝の搬入は9時から。春の展示　·　完了済み",
        "/documents/d2",
      ],
    ]);
    expect(expectInternalHrefsToResolve()).toContain("/documents/d1");
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
  });

  it("opens the whole memo in its editor over the results, and comes back to the row", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue({
      state: "found",
      memo: {
        id: "m1",
        body: "鴨川を歩くなら、朝のうちに。\n橋の下は涼しい。",
        postedAt: new Date("2026-06-18T01:24:00Z"),
        updatedAt: new Date("2026-06-18T01:24:00Z"),
        latestRevisionNumber: 1,
        version: 1,
      },
    });
    const { router } = await draw("q=朝");
    await heading("朝");
    const row = await screen.findByRole("button", { name: /鴨川を歩くなら/ });
    fireEvent.click(row);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", {
      name: "メモの本文",
    });
    expect(editor.value).toBe("鴨川を歩くなら、朝のうちに。\n橋の下は涼しい。");
    expect(mocks.loadMemoToEditFn).toHaveBeenCalledWith({
      data: { memoId: "m1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(globalThis.document.activeElement).toBe(row);
    expect(rows()).toHaveLength(3);
    expect(router.state.location.search).toEqual({ q: "朝" });
  });

  it("leaves the excerpt out of a document without a body", async () => {
    answer = answering(() =>
      results("題", [document("d1", "t1", "京都の週末", "")]),
    );
    await draw("q=題");
    await heading("題");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]?.lastElementChild?.textContent).toBe("京都の週末");
    expect(rows()[0]?.childElementCount).toBe(3);
  });

  it("keeps the field, the filter and the heading while the rows load", async () => {
    await draw("q=朝&topic=t1");
    await heading("朝");
    // The names reach the filter after the results are drawn.
    await screen.findByRole("link", { name: /^京都の週末/ });
    const next = deferred<Load>();
    answer = () => next.promise;
    const before = field();
    type("昼");
    submit();
    const region = await screen.findByRole("region", {
      name: "「昼」の検索結果",
    });
    expect(region.querySelector("[data-skeleton]")).toBeTruthy();
    expect(within(region).queryByRole("link")).toBeNull();
    expect(field()).toBe(before);
    expect(field().value).toBe("昼");
    expect(chips()).toEqual(["すべて", "京都の週末×", "＋ トピック"]);
    next.resolve({ topics: TOPICS, outcome: results("昼", [MEMO]) });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(
      region.isConnected && region.querySelector("[data-skeleton]"),
    ).toBeFalsy();
  });

  it("says which words were not found, and how to go on", async () => {
    answer = answering(({ q = "" }) => results(q, []));
    const { unmount } = await draw("q=石畳");
    expect(
      await screen.findByText("「石畳」は見つかりませんでした"),
    ).toBeTruthy();
    expect(
      screen.getByText("別のキーワードで検索してみてください。"),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /の検索結果$/ })).toBeNull();
    unmount();
    loads.clear();

    await draw("q=石畳&topic=t1");
    expect(
      await screen.findByText(
        "別の言葉を試すか、「すべて」を選んで検索範囲を広げてください。",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText("別のキーワードで検索してみてください。"),
    ).toBeNull();
  });

  it("takes the focus when what asked for them left with the results before", async () => {
    answer = answering(({ topic, q = "" }) =>
      topic === undefined ? results(q, [MEMO]) : { kind: "topicMissing" },
    );
    await draw("q=朝&topic=gone");
    const release = await screen.findByRole("link", {
      name: "絞り込みを解除して再検索",
    });
    release.focus();
    fireEvent.click(release);
    await heading("朝");
    await waitFor(() => {
      const focused = globalThis.document.activeElement;
      expect(focused).not.toBe(globalThis.document.body);
      expect(
        focused?.contains(
          screen.getByRole("region", { name: "「朝」の検索結果" }),
        ),
      ).toBe(true);
    });
  });

  it("leaves the focus in the field it was asked from", async () => {
    await draw("q=朝");
    await heading("朝");
    field().focus();
    type("昼");
    submit();
    await heading("昼");
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(globalThis.document.activeElement).toBe(field());
  });

  it("keeps what was asked when the search fails, and 再試行 loads again", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    answer = async () => {
      throw new Error("offline");
    };
    const { router } = await draw("q=朝");
    const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("検索できませんでした")).toBeTruthy();
    expect(
      within(alert).getByText("通信環境を確認してください。"),
    ).toBeTruthy();
    expect(field().value).toBe("朝");
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(invalidate).toHaveBeenCalledTimes(1);

    // Another keyword is not held back by the failure.
    answer = answering(({ q = "" }) => results(q, [MEMO]));
    type("昼");
    submit();
    await heading("昼");
    expect(screen.queryByRole("alert")).toBeNull();
    quiet.mockRestore();
    warned.mockRestore();
  });
});

describe("narrowing to a topic", () => {
  const sheet = () =>
    screen.findByRole("dialog", { name: "トピックで絞り込む" });
  const options = (dialog: HTMLElement) =>
    within(dialog)
      .getAllByRole<HTMLInputElement>("radio")
      .map((radio) => [radio.closest("label")?.textContent, radio.checked]);

  it("offers a topic under way beside すべて, one press away", async () => {
    const { router } = await draw("q=朝");
    await heading("朝");
    await waitFor(() =>
      expect(chips()).toEqual(["すべて", "京都の週末", "＋ トピック"]),
    );
    expect(
      screen.getByRole("link", { name: "すべて" }).getAttribute("aria-current"),
    ).toBe("page");
    fireEvent.click(screen.getByRole("link", { name: "京都の週末" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "朝", topic: "t1" }),
    );
    expect(chips()).toEqual(["すべて", "京都の週末×", "＋ トピック"]);
    expect(
      screen.getByRole("link", { name: "すべて" }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it.each([
    ["すべて", "すべて"],
    ["the chosen topic's ×", "京都の週末 の絞り込みを解除"],
  ])("goes back to everything on %s", async (_, name) => {
    const { router } = await draw("q=朝&topic=t1");
    await heading("朝");
    fireEvent.click(await screen.findByRole("link", { name }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "朝" }),
    );
  });

  it("moves the focus to すべて with the ×, not to the topic that takes its place", async () => {
    const { router } = await draw("q=朝&topic=t3");
    await heading("朝");
    const off = await screen.findByRole("link", {
      name: "写真の練習 の絞り込みを解除",
    });
    off.focus();
    fireEvent.click(off);
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "朝" }),
    );
    await waitFor(() =>
      expect(chips()).toEqual(["すべて", "京都の週末", "＋ トピック"]),
    );
    expect(globalThis.document.activeElement).toBe(
      screen.getByRole("link", { name: "すべて" }),
    );
  });

  it("does not pass the focus on one topic to another when the URL changes the filter", async () => {
    const { router } = await draw("q=朝&topic=t3");
    await heading("朝");
    (
      await screen.findByRole("link", { name: "写真の練習 の絞り込みを解除" })
    ).focus();
    await act(() => router.navigate({ to: "/search", search: { q: "朝" } }));
    const next = await screen.findByRole("link", { name: "京都の週末" });
    expect(globalThis.document.activeElement).not.toBe(next);
  });

  it.each(["＋ トピック", "トピックで絞り込む"])(
    "chooses among every topic from %s, applying on 適用する",
    async (opener) => {
      const { router } = await draw("q=朝");
      await heading("朝");
      fireEvent.click(screen.getByRole("button", { name: opener }));
      const dialog = await sheet();
      await waitFor(() =>
        expect(options(dialog)).toEqual([
          ["すべて", true],
          ["春の展示　·　完了済み", false],
          ["京都の週末", false],
          ["写真の練習", false],
        ]),
      );
      fireEvent.click(within(dialog).getByLabelText(/^春の展示/));
      expect(options(dialog)[1]).toEqual(["春の展示　·　完了済み", true]);
      expect(router.state.location.search).toEqual({ q: "朝" });
      fireEvent.click(within(dialog).getByRole("button", { name: "適用する" }));
      await waitFor(() =>
        expect(router.state.location.search).toEqual({ q: "朝", topic: "t2" }),
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(chips()).toEqual(["すべて", "春の展示×", "＋ トピック"]);
    },
  );

  it("changes nothing when the sheet is closed, and すべて there widens again", async () => {
    const { router } = await draw("q=朝&topic=t1");
    await heading("朝");
    const open = () =>
      fireEvent.click(screen.getByRole("button", { name: "＋ トピック" }));
    open();
    fireEvent.click(await within(await sheet()).findByLabelText("写真の練習"));
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.search).toEqual({ q: "朝", topic: "t1" });
    open();
    const dialog = await sheet();
    expect(options(dialog)[2]).toEqual(["京都の週末", true]);
    fireEvent.click(within(dialog).getByLabelText("すべて"));
    fireEvent.click(within(dialog).getByRole("button", { name: "適用する" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "朝" }),
    );
  });

  it("keeps the name of a topic deleted meanwhile, and searches again without it", async () => {
    answer = async ({ q = "", topic }) =>
      topic === undefined
        ? { topics: TOPICS, outcome: results(q, [MEMO]) }
        : {
            topics: TOPICS.filter((t) => t.id !== topic),
            outcome: { kind: "topicMissing" },
          };
    const { router } = await draw("q=朝");
    await heading("朝");
    fireEvent.click(await screen.findByRole("link", { name: "京都の週末" }));
    expect(
      await screen.findByText("選んだトピックが見つかりません"),
    ).toBeTruthy();
    expect(
      screen.getByText("絞り込みを解除して検索してください。"),
    ).toBeTruthy();
    expect(chips()[1]).toBe("京都の週末×");
    fireEvent.click(
      screen.getByRole("link", { name: "絞り込みを解除して再検索" }),
    );
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "朝" }),
    );
    expect(rows()).toHaveLength(1);
  });

  it("still lets a topic nobody knows be taken off", async () => {
    answer = async () => ({
      topics: [],
      outcome: { kind: "topicMissing" },
    });
    await draw("q=朝&topic=gone");
    expect(
      await screen.findByText("選んだトピックが見つかりません"),
    ).toBeTruthy();
    expect(chips()).toEqual(["すべて", "選んだトピック×", "＋ トピック"]);
  });
});

describe("さらに表示", () => {
  const more = () => screen.findByRole("button", { name: "さらに表示" });
  beforeEach(() => {
    answer = answering(({ q = "" }) => results(q, [MEMO], "c1"));
  });

  it("adds the next page under the rows and goes once everything is read", async () => {
    const next = deferred<SearchOutputView>();
    mocks.searchMoreFn.mockReturnValueOnce(next.promise);
    await draw("q=朝&topic=t1");
    fireEvent.click(await more());
    expect(await screen.findByText("読み込み中…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    expect(rows()).toHaveLength(1);
    expect(mocks.searchMoreFn).toHaveBeenCalledWith({
      data: { q: "朝", topic: "t1", cursor: "c1" },
    });
    next.resolve(page([{ ...MEMO, id: "m2", snippet: "橋の下は涼しい。" }]));
    await waitFor(() =>
      expect(rows().map((row) => row.textContent)).toEqual([
        "メモ6月18日 10:24鴨川を歩くなら、朝のうちに。",
        "メモ6月18日 10:24橋の下は涼しい。",
      ]),
    );
    await waitFor(() => expect(screen.queryByText("読み込み中…")).toBeNull());
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
  });

  it("offers 再試行 in the button's place, with the rows kept", async () => {
    // An answer of the wrong shape is a failure, not a page.
    mocks.searchMoreFn.mockResolvedValueOnce({ status: 500 });
    await draw("q=朝");
    fireEvent.click(await more());
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("続きを読み込めませんでした。"),
    ).toBeTruthy();
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    mocks.searchMoreFn.mockResolvedValueOnce(
      page([{ ...MEMO, id: "m2" }], "c2"),
    );
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(mocks.searchMoreFn).toHaveBeenLastCalledWith({
      data: { q: "朝", cursor: "c1" },
    });
    expect(await more()).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is folded by saving a memo, whose new search takes the focus from the row", async () => {
    const opened = {
      id: "m1",
      body: "鴨川を歩くなら、朝のうちに。",
      postedAt: new Date("2026-06-18T01:24:00Z"),
      updatedAt: new Date("2026-06-18T01:24:00Z"),
      latestRevisionNumber: 1,
      version: 1,
    };
    mocks.loadMemoToEditFn.mockResolvedValue({ state: "found", memo: opened });
    mocks.editMemoFn.mockResolvedValue({
      result: "saved",
      memo: { ...opened, body: "朝の鴨川", version: 2 },
      conflict: null,
    });
    mocks.searchMoreFn.mockResolvedValue(
      page([{ ...MEMO, id: "m2", snippet: "橋の下は涼しい。" }]),
    );
    // The search anew on every reload, as the route's loader makes it.
    const snippets = ["鴨川を歩くなら、朝のうちに。", "朝の鴨川"];
    let count = 0;
    const root = createRootRoute({ component: () => withShell(<Outlet />) });
    const route = createRoute({
      getParentRoute: () => root,
      path: "/search",
      staleTime: Number.POSITIVE_INFINITY,
      loader: () => {
        const snippet = snippets[count] ?? "";
        count += 1;
        return { loadId: String(count), snippet };
      },
      component: function Page() {
        const load: { loadId: string; snippet: string } = useLoaderData({
          strict: false,
        });
        return (
          <SearchScreen search={{ q: "朝" }}>
            <SearchLoad keyword="朝" loadId={load.loadId}>
              <SearchResults
                topics={TOPICS}
                search={{ q: "朝" }}
                outcome={results(
                  "朝",
                  [{ ...MEMO, snippet: load.snippet }],
                  "c1",
                )}
              />
            </SearchLoad>
          </SearchScreen>
        );
      },
    });
    const router = createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: ["/search?q=朝"] }),
    });
    await router.load();
    render(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole("button", { name: "さらに表示" }));
    await waitFor(() => expect(rows()).toHaveLength(2));

    fireEvent.click(rows()[0] as HTMLElement);
    fireEvent.change(
      await screen.findByRole("textbox", { name: "メモの本文" }),
      { target: { value: "朝の鴨川" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(rows().map((row) => row.textContent)).toEqual([
        "メモ6月18日 10:24朝の鴨川",
      ]),
    );
    expect(toastsShown()).toEqual(["メモを保存しました"]);
    await waitFor(() => {
      const focused = globalThis.document.activeElement;
      expect(
        focused?.contains(
          screen.getByRole("region", { name: "「朝」の検索結果" }),
        ),
      ).toBe(true);
      expect(focused?.contains(field())).toBe(false);
    });
  });

  it("asks for a new search once the set has expired", async () => {
    mocks.searchMoreFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "INVALID_CURSOR",
        message: "x",
      }),
    );
    const { router } = await draw("q=朝");
    const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
    fireEvent.click(await more());
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("続きを表示するには、もう一度検索してください。"),
    ).toBeTruthy();
    expect(within(alert).queryByRole("button", { name: "再試行" })).toBeNull();
    fireEvent.click(
      within(alert).getByRole("button", { name: "もう一度検索" }),
    );
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.searchMoreFn).toHaveBeenCalledTimes(1);
  });
});
