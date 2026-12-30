import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { type ReactNode, Suspense, use, useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  renderWithRouter,
  type StubPath,
  type StubStaticData,
} from "@/components/__tests__/renderWithRouter";
import { textColorOf } from "@/components/__tests__/textColor";
import { toastRegion, toastsShown } from "@/components/__tests__/toastFrame";
import { AppShell } from "@/components/layout/AppShell";
import { NAV_ITEMS } from "@/components/layout/navigation";
import {
  HeaderActions,
  HeaderTakeover,
  Rail,
  useHiddenRail,
  useScreenScrollContainer,
} from "@/components/layout/ShellSlots";
import type { ShellAccount } from "@/components/layout/Sidebar";
import {
  SCREEN_SCROLL_ID,
  SCREEN_SCROLL_SELECTOR,
} from "@/components/layout/screen";
import { useOpenMemo } from "@/components/timeline/MemoOpener";
import { usePageHeadingOwner } from "@/components/ui/PageHeading";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  loadMemoToEditFn: vi.fn(() => new Promise(() => {})),
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

const ACCOUNT: ShellAccount = { userId: "u1", email: "writer@example.com" };

const HEADERS: StubStaticData = {
  "/": { header: { kind: "top", title: "タイムライン" }, rail: true },
  "/settings": { header: { kind: "top", title: "設定" } },
  "/trash": {
    header: { kind: "back", title: "ゴミ箱", back: "/settings" },
    rail: true,
  },
  "/topics/$topicId": { header: { kind: "screen" } },
};

const draw = (
  children: ReactNode = "x",
  {
    path = "/",
    account = ACCOUNT,
  }: { path?: StubPath; account?: ShellAccount | null } = {},
) =>
  renderWithRouter(
    <AppShell account={account} today="2026-06-18">
      {children}
    </AppShell>,
    { path, staticData: HEADERS },
  );

const mainNav = () =>
  screen.getByRole("navigation", { name: "メインナビゲーション" });
const dock = () => screen.queryByRole("navigation", { name: "ドック" });
const writeEntries = () =>
  screen.queryAllByRole("button", { name: "メモを書く" });
const rail = () => screen.queryByRole("complementary", { name: "関連情報" });

const currentIn = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.getAttribute("aria-label") ?? link.textContent);

describe("AppShell: the sidebar", () => {
  it("draws one live link per destination, in the spec's order", async () => {
    const { expectInternalHrefsToResolve } = await draw();
    const links = within(mainNav()).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "タイムライン",
      "トピック",
      "検索",
      "bot",
      "ゴミ箱",
      "設定",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      NAV_ITEMS.map((item) => item.to),
    );
    expectInternalHrefsToResolve();
  });

  it("puts the lockup, not a text wordmark, on its link home", async () => {
    await draw();
    const home = screen.getByRole("link", { name: "fog タイムライン" });
    expect(home.getAttribute("href")).toBe("/");
    expect(within(home).getByRole("img", { name: "fog" }).tagName).toBe("svg");
    expect(home.textContent).toBe("");
  });

  // A page under a destination has no item of its own, so the mark is the
  // shell's `match` and not the router's active link.
  it.each([
    ["/", "タイムライン"],
    ["/memos/$memoId/history", "タイムライン"],
    ["/topics", "トピック"],
    ["/topics/$topicId", "トピック"],
    ["/documents/$documentId", "トピック"],
    ["/search", "検索"],
    ["/bot", "bot"],
    ["/bot/$conversationId", "bot"],
    ["/trash", "ゴミ箱"],
    ["/settings", "設定"],
    ["/settings/login-methods", "設定"],
  ] as const)(
    "marks on %s the one destination it belongs to",
    async (path, current) => {
      await draw("x", { path });
      expect(currentIn(mainNav())).toEqual([current]);
    },
  );

  it("names the account at its foot and leads to the settings", async () => {
    await draw();
    const account = screen.getByRole("link", {
      name: "アカウント: writer@example.com",
    });
    expect(account.getAttribute("href")).toBe("/settings");
    expect(within(account).getByText("個人アカウント")).toBeTruthy();
  });

  it("stands without the account when it could not be read", async () => {
    await draw("x", { account: null });
    expect(screen.queryByRole("link", { name: /^アカウント/ })).toBeNull();
    expect(within(mainNav()).getAllByRole("link")).toHaveLength(6);
    expect(writeEntries()).toHaveLength(2);
  });
});

describe("AppShell: the dock", () => {
  it.each([
    ["/", "タイムライン"],
    ["/topics", "トピック"],
    ["/bot", "チャット"],
    ["/settings", "設定"],
  ] as const)("stands on the tab %s, marked", async (path, current) => {
    await draw("x", { path });
    const nav = dock();
    if (nav === null) throw new Error("no dock");
    expect(currentIn(nav)).toEqual([current]);
    // Icons only, so the current one is told by its light: 「メモを書く」 leads
    // to no tab and never has it.
    expect(
      [...nav.children]
        .filter(
          (item) => textColorOf(item.querySelector("svg")) === "text-surface",
        )
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual([current]);
    expect(
      [...nav.children].map((item) => item.getAttribute("aria-label")),
    ).toEqual(["タイムライン", "トピック", "メモを書く", "チャット", "設定"]);
  });

  it("lights 「メモを書く」 under the pointer as it does a tab that is not current", async () => {
    await draw("x", { path: "/" });
    const nav = dock();
    if (nav === null) throw new Error("no dock");
    expect(
      [...nav.children]
        .filter((item) => item.getAttribute("aria-current") === null)
        .map((item) => [
          item.getAttribute("aria-label"),
          [...item.classList].filter((name) => name.startsWith("hover:text-")),
        ]),
    ).toEqual([
      ["トピック", ["hover:text-surface"]],
      ["メモを書く", ["hover:text-surface"]],
      ["チャット", ["hover:text-surface"]],
      ["設定", ["hover:text-surface"]],
    ]);
  });

  it.each([
    "/search",
    "/trash",
    "/topics/$topicId",
    "/documents/$documentId/edit",
    "/settings/password",
    "/bot/new",
    "/bot/$conversationId",
  ] as const)("is not on %s", async (path) => {
    await draw("x", { path });
    expect(dock()).toBeNull();
  });
});

describe("AppShell: 「メモを書く」", () => {
  it.each([0, 1])(
    "opens the editor over the screen from entry %i, without leaving the tab",
    async (entry) => {
      const { router } = await draw("x", { path: "/settings" });
      expect(writeEntries()).toHaveLength(2);
      fireEvent.click(writeEntries()[entry] as HTMLElement);
      expect(screen.getByRole("dialog", { name: "メモを書く" })).toBeTruthy();
      expect(router.state.location.pathname).toBe("/settings");
    },
  );

  it("is offered on a page without the dock, by the sidebar, but not while searching", async () => {
    const { unmount } = await draw("x", { path: "/trash" });
    expect(writeEntries()).toHaveLength(1);
    unmount();
    await draw("x", { path: "/search" });
    expect(writeEntries()).toEqual([]);
  });
});

describe("AppShell: a memo the screen names", () => {
  it("opens over the screen, outside what the screen draws", async () => {
    function Row() {
      const open = useOpenMemo();
      return (
        <button
          type="button"
          onClick={(event) => open("m1", event.currentTarget)}
        >
          メモ
        </button>
      );
    }
    const { router } = await draw(<Row />, { path: "/trash" });
    fireEvent.click(screen.getByRole("button", { name: "メモ" }));
    const dialog = screen.getByRole("dialog", { name: "メモを編集" });
    expect(screen.getByRole("main").contains(dialog)).toBe(false);
    expect(router.state.location.pathname).toBe("/trash");
  });
});

describe("AppShell: the page", () => {
  it("titles the page from the route's declaration, inside the main landmark", async () => {
    await draw(<p>body</p>);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("タイムライン");
    expect(screen.queryByRole("link", { name: "戻る" })).toBeNull();
    const main = screen.getByRole("main");
    expect(main.contains(heading)).toBe(true);
    expect(main.contains(screen.getByText("body"))).toBe(true);
  });

  it("gives a page under a destination its way back", async () => {
    await draw("x", { path: "/trash" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ゴミ箱",
    );
    expect(
      screen.getByRole("link", { name: "戻る" }).getAttribute("href"),
    ).toBe("/settings");
  });

  it("draws no header for a screen that draws its own, and leaves the heading to it", async () => {
    const Owner = () => <p>heading: {usePageHeadingOwner()}</p>;
    const { unmount } = await draw(<Owner />, { path: "/topics/$topicId" });
    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByText("heading: screen")).toBeTruthy();
    unmount();
    await draw(<Owner />, { path: "/" });
    expect(screen.getByText("heading: frame")).toBeTruthy();
  });

  it("titles a route that declares no header with the product name", async () => {
    await draw("x", { path: "/topics" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("fog");
  });

  it("offers a skip link to the main landmark, first on the page", async () => {
    const { container } = await draw();
    const skip = screen.getByRole("link", { name: "本文へ移動" });
    expect(container.querySelector("a, button")).toBe(skip);
    expect(skip.getAttribute("href")).toBe(`#${screen.getByRole("main").id}`);
  });

  it("hands the server's date to the screens", async () => {
    const Today = () => <p>today is {useToday()}</p>;
    await draw(<Today />);
    expect(screen.getByText("today is 2026-06-18")).toBeTruthy();
  });
});

describe("AppShell: the scroll container", () => {
  function ReadsContainer() {
    const container = useScreenScrollContainer();
    const [id, setId] = useState("none");
    useEffect(
      () =>
        setId(
          container.current?.getAttribute("data-scroll-restoration-id") ??
            "viewport",
        ),
      [container],
    );
    return <p>scrolls in {id}</p>;
  }

  it("is the frame, which the router resets and restores by its name", async () => {
    await draw(<ReadsContainer />);
    expect(
      await screen.findByText(`scrolls in ${SCREEN_SCROLL_ID}`),
    ).toBeTruthy();
    const frame = document.querySelector(SCREEN_SCROLL_SELECTOR);
    expect(frame?.classList.contains("overflow-y-auto")).toBe(true);
    expect(frame?.contains(screen.getByRole("main"))).toBe(true);
    expect(frame?.contains(screen.getByRole("banner"))).toBe(true);
  });

  it("reads as the viewport outside the shell", async () => {
    render(<ReadsContainer />);
    expect(await screen.findByText("scrolls in viewport")).toBeTruthy();
  });
});

describe("AppShell: the slots", () => {
  it("puts a screen's controls at the end of the header", async () => {
    await draw(
      <HeaderActions>
        <button type="button">操作</button>
      </HeaderActions>,
    );
    const action = await within(screen.getByRole("banner")).findByRole(
      "button",
      { name: "操作" },
    );
    expect(
      screen
        .getByRole("heading", { level: 1 })
        .compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("puts a screen's row in the title's place while it is mounted, the title still the heading", async () => {
    function Taking() {
      const [taken, setTaken] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setTaken(!taken)}>
            切り替え
          </button>
          {taken ? (
            <HeaderTakeover>
              <input aria-label="キーワード" />
            </HeaderTakeover>
          ) : null}
        </>
      );
    }
    await draw(<Taking />, { path: "/trash" });
    const title = screen.getByRole("heading", { level: 1, name: "ゴミ箱" });
    expect(
      await within(screen.getByRole("banner")).findByRole("textbox"),
    ).toBeTruthy();
    expect(title.closest(".sr-only")).not.toBeNull();
    // The screen's row brings its own way back.
    expect(screen.queryByRole("link", { name: "戻る" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "切り替え" }));
    expect(title.closest(".sr-only")).toBeNull();
    expect(screen.getByRole("link", { name: "戻る" })).toBeTruthy();
  });

  it("puts a screen's cards in the rail of a route that declares one", async () => {
    await draw(
      <Rail>
        <p>最近のドキュメント</p>
      </Rail>,
    );
    const column = rail();
    if (column === null) throw new Error("no rail");
    expect(await within(column).findByText("最近のドキュメント")).toBeTruthy();
    expect(screen.getByRole("main").contains(column)).toBe(false);
  });

  it("draws no rail for a route without one, nor for a screen that turned out to have nothing for it", async () => {
    const { unmount } = await draw("x", { path: "/settings" });
    expect(rail()).toBeNull();
    unmount();
    const Empty = () => {
      useHiddenRail(true);
      return null;
    };
    await draw(<Empty />, { path: "/trash" });
    expect(rail()).toBeNull();
  });

  it("takes what a screen put in the frame away while the screen is hidden behind the next one's loading, and gives it back as it was", async () => {
    let arrive = () => {};
    const slow = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const Slow = () => {
      use(slow);
      return null;
    };
    let leave = () => {};
    function Screen() {
      const [leaving, setLeaving] = useState(false);
      leave = () => setLeaving(true);
      return (
        <Suspense fallback={<p>読み込み中</p>}>
          <Parts />
          {leaving ? <Slow /> : null}
        </Suspense>
      );
    }
    function Parts() {
      return (
        <>
          <HeaderTakeover>
            <input aria-label="キーワード" />
          </HeaderTakeover>
          <HeaderActions>
            <button type="button">操作</button>
          </HeaderActions>
          <Rail>
            <p>最近のドキュメント</p>
          </Rail>
        </>
      );
    }
    await draw(<Screen />, { path: "/trash" });
    const field = await screen.findByRole("textbox", { name: "キーワード" });
    fireEvent.change(field, { target: { value: "喫茶" } });
    const title = screen.getByRole("heading", { level: 1, name: "ゴミ箱" });
    expect(title.closest(".sr-only")).not.toBeNull();

    await act(async () => leave());
    expect(screen.getByText("読み込み中")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "操作" })).toBeNull();
    expect(screen.queryByText("最近のドキュメント")).toBeNull();
    expect(title.closest(".sr-only")).toBeNull();

    await act(async () => arrive());
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(
      "喫茶",
    );
    expect(screen.getByRole("button", { name: "操作" })).toBeTruthy();
    expect(screen.getByText("最近のドキュメント")).toBeTruthy();
  });

  it("hosts the toasts outside the screen that raised them", async () => {
    function Screen() {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() => toast("メモをゴミ箱に移動しました")}
        >
          削除
        </button>
      );
    }
    await draw(<Screen />);
    expect(toastsShown()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(toastsShown()).toEqual(["メモをゴミ箱に移動しました"]);
    expect(screen.getByRole("main").contains(toastRegion())).toBe(false);
  });

  it("refuses to portal anything without the shell", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const Slot of [HeaderActions, HeaderTakeover, Rail]) {
      expect(() => render(<Slot>x</Slot>), Slot.name).toThrow(/AppShell/);
    }
    quiet.mockRestore();
  });
});
