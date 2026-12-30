import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { AppShell } from "@/components/layout/AppShell";
import type { TimelineSearch } from "@/components/timeline/search";
import { TimelineHeader } from "@/components/timeline/TimelineHeader";
import {
  TimelineJumpProvider,
  useRepeatedJumps,
} from "@/components/timeline/TimelineJump";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

const Repeated = () => <output>{useRepeatedJumps()}</output>;

/** The header where production draws it: in the shell of `/`. */
const draw = (search: TimelineSearch = {}) =>
  renderWithRouter(
    <AppShell account={null} today="2026-06-18">
      <TimelineJumpProvider>
        <TimelineHeader search={search} />
        <Repeated />
      </TimelineJumpProvider>
    </AppShell>,
    {
      path: `/?${new URLSearchParams(search as Record<string, string>)}`,
      staticData: { "/": { header: { kind: "top", title: "タイムライン" } } },
    },
  );

const banner = () => screen.getByRole("banner");
const button = (name: string) =>
  within(banner()).queryByRole("button", { name });
const field = () =>
  within(banner()).queryByRole("textbox", {
    name: "タイムラインを絞り込む",
  }) as HTMLInputElement | null;
const submit = (value: string) => {
  const input = field() as HTMLInputElement;
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.closest("form") as HTMLFormElement);
};
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("TimelineHeader: filter", () => {
  it("puts its field where the title was, and gives the title back when closed", async () => {
    await draw();
    const title = screen.getByRole("heading", {
      level: 1,
      name: "タイムライン",
    });
    expect(title.closest(".sr-only")).toBeNull();
    expect(field()).toBeNull();
    expect(screen.queryByText("タイムライン内のメモ")).toBeNull();

    // A browser gives no focus to an element that is not displayed.
    let displayed = false;
    const onFocus = (event: FocusEvent) => {
      displayed = (event.target as Element).closest(".hidden") === null;
    };
    document.addEventListener("focusin", onFocus);
    press("タイムラインを絞り込む");
    document.removeEventListener("focusin", onFocus);
    expect(document.activeElement).toBe(field());
    expect(displayed).toBe(true);
    expect(button("タイムラインを絞り込む")).toBeNull();
    expect(button("日付を指定")).not.toBeNull();
    // Still the page's heading, for a screen reader.
    expect(title.closest(".sr-only")).not.toBeNull();

    press("絞り込みを閉じる");
    expect(field()).toBeNull();
    expect(title.closest(".sr-only")).toBeNull();
    expect(button("タイムラインを絞り込む")).not.toBeNull();
  });

  it("gives the focus back to its button once it is closed", async () => {
    await draw();
    press("タイムラインを絞り込む");
    const close = screen.getByRole("button", { name: "絞り込みを閉じる" });
    close.focus();
    fireEvent.click(close);
    expect(document.activeElement).toBe(button("タイムラインを絞り込む"));
  });

  it("has the search of everything beside it on a narrow screen, each with a glyph of its own", async () => {
    await draw();
    const search = within(banner()).getByRole("link", { name: "検索" });
    expect(search.getAttribute("href")).toBe("/search");
    expect(search.closest(".lg\\:hidden")).not.toBeNull();
    expect(search.querySelector("svg")?.dataset.icon).toBe("search");
    const glyphs = [
      ...(button("タイムラインを絞り込む")?.querySelectorAll("svg") ?? []),
    ];
    expect(
      glyphs.map((svg) => [svg.dataset.icon, svg.parentElement?.className]),
    ).toEqual([
      ["settings", "contents lg:hidden"],
      ["search", "hidden lg:contents"],
    ]);
    press("タイムラインを絞り込む");
    expect(within(banner()).queryByRole("link", { name: "検索" })).toBeNull();
  });

  it("takes 「メモを書く」 and the dock away while it is open", async () => {
    await draw();
    const entries = () =>
      screen.queryAllByRole("button", { name: "メモを書く" });
    expect(entries()).toHaveLength(2);
    expect(screen.getByRole("navigation", { name: "ドック" })).toBeTruthy();
    press("タイムラインを絞り込む");
    await waitFor(() => expect(entries()).toEqual([]));
    expect(screen.queryByRole("navigation", { name: "ドック" })).toBeNull();
    press("絞り込みを閉じる");
    await waitFor(() => expect(entries()).toHaveLength(2));
  });

  it("filters by the submitted keyword, trimmed, and keeps the day", async () => {
    const { router } = await draw({ date: "2026-06-18" });
    press("タイムラインを絞り込む");
    submit("  喫茶 ");
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        q: "喫茶",
        date: "2026-06-18",
      }),
    );
  });

  it("goes back to the whole list on a blank keyword", async () => {
    const { router } = await draw({ q: "喫茶" });
    submit("   ");
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it("keeps the keyword in the field and says what the list is now", async () => {
    const { router } = await draw({ q: "喫茶", date: "2026-06-18" });
    expect(field()?.value).toBe("喫茶");
    // The field is there to read, not to type in, so it takes no focus.
    expect(document.activeElement).not.toBe(field());
    expect(screen.getByText("タイムライン内のメモ")).toBeTruthy();
    press("絞り込みを解除");
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ date: "2026-06-18" }),
    );
  });

  it("leaves the filter by the field's own way back", async () => {
    const { router } = await draw({ q: "喫茶" });
    press("絞り込みを閉じる");
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it("clears the field without leaving it", async () => {
    const { router } = await draw({ q: "喫茶" });
    press("検索語を消す");
    expect(field()?.value).toBe("");
    expect(document.activeElement).toBe(field());
    expect(router.state.location.search).toEqual({ q: "喫茶" });
  });

  it("does not claim a filter over a memo shown in its place, which has none", async () => {
    await draw({ memo: "m1", q: "喫茶" });
    expect(field()).toBeNull();
    expect(screen.queryByText("タイムライン内のメモ")).toBeNull();
    expect(button("タイムラインを絞り込む")).not.toBeNull();
  });
});

describe("TimelineHeader: calendar", () => {
  const open = () => {
    press("日付を指定");
    return screen.getByRole("dialog", { name: "日付を指定" });
  };

  it("opens on today and goes to the picked day once told to", async () => {
    const { router } = await draw();
    expect(button("日付を指定")?.getAttribute("aria-expanded")).toBe("false");
    const sheet = open();
    expect(button("日付を指定")?.getAttribute("aria-expanded")).toBe("true");
    expect(
      within(sheet)
        .getByRole("button", { name: "6月18日" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(within(sheet).getByRole("button", { name: "6月12日" }));
    expect(router.state.location.search).toEqual({});
    fireEvent.click(
      within(sheet).getByRole("button", { name: "6月12日に移動" }),
    );
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ date: "2026-06-12" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("fills the sheet from side to side", async () => {
    await draw();
    const card = within(open()).getByRole("table").closest(".bg-surface");
    expect(
      [...(card?.classList ?? ["no card"])].filter((utility) =>
        /(^|:)(max-)?w-|^no/.test(utility),
      ),
    ).toEqual([]);
  });

  it("opens on the day the timeline stands on, and keeps the filter", async () => {
    const { router } = await draw({ q: "喫茶", date: "2026-05-31" });
    const sheet = open();
    expect(within(sheet).getByText("2026年 5月")).toBeTruthy();
    fireEvent.click(
      within(sheet).getByRole("button", { name: "5月31日に移動" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.search).toEqual({
      q: "喫茶",
      date: "2026-05-31",
    });
  });

  it("asks the board for the day it stands on again, leaving the history alone", async () => {
    const { router } = await draw({ date: "2026-06-12" });
    const { href, state } = router.state.location;
    for (const times of ["1", "2"]) {
      fireEvent.click(
        within(open()).getByRole("button", { name: "6月12日に移動" }),
      );
      await waitFor(() =>
        expect(document.querySelector("output")?.textContent).toBe(times),
      );
      expect(screen.queryByRole("dialog")).toBeNull();
    }
    expect(router.state.location).toMatchObject({ href, state });
  });

  it("goes nowhere when closed, and forgets what was picked", async () => {
    const { router } = await draw();
    fireEvent.click(within(open()).getByRole("button", { name: "6月12日" }));
    press("閉じる");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.search).toEqual({});
    expect(
      within(open()).getByRole("button", { name: "6月18日に移動" }),
    ).toBeTruthy();
  });
});
