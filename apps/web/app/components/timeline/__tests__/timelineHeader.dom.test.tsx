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
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("TimelineHeader", () => {
  it("holds the calendar, and the search on a narrow screen, where no sidebar has it", async () => {
    await draw();
    const controls = [...banner().querySelectorAll("a, button")];
    expect(
      controls.map((control) => control.getAttribute("aria-label")),
    ).toEqual(["検索", "日付を指定"]);
    const [search] = controls;
    expect(search?.getAttribute("href")).toBe("/search");
    expect(search?.closest(".lg\\:hidden")).not.toBeNull();
    expect(button("日付を指定")?.closest(".lg\\:hidden")).toBeNull();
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

  it("opens on the day the timeline stands on", async () => {
    const { router } = await draw({ date: "2026-05-31" });
    const sheet = open();
    expect(within(sheet).getByText("2026年 5月")).toBeTruthy();
    fireEvent.click(
      within(sheet).getByRole("button", { name: "5月31日に移動" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.search).toEqual({ date: "2026-05-31" });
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
