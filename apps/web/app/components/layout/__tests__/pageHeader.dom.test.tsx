import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { BrandLockup } from "@/components/layout/BrandLockup";
import {
  PageHeader,
  type PageHeaderDeclaration,
  ScreenHeader,
} from "@/components/layout/PageHeader";

const header = (declaration: PageHeaderDeclaration, takenOver = false) => (
  <PageHeader
    declaration={declaration}
    takenOver={takenOver}
    takeoverRef={() => {}}
    actionsRef={() => {}}
  />
);

const TRASH: PageHeaderDeclaration = {
  kind: "back",
  title: "ゴミ箱",
  back: "/settings",
};

describe("BrandLockup", () => {
  it("draws the lockup with its one orange point", () => {
    render(<BrandLockup />);
    const svg = screen.getByRole("img", { name: "fog" });
    // The ink is on the SVG itself, so a link around it cannot recolor it.
    expect(svg.classList.contains("text-ink")).toBe(true);
    const points = [...svg.querySelectorAll("circle")];
    expect(points).toHaveLength(1);
    expect(points[0]?.classList.contains("fill-new")).toBe(true);
    expect(svg.querySelector("[transform]")).toBeNull();
  });

  it("sets the letters smaller, and not the mark, with `smallName`", () => {
    render(<BrandLockup smallName />);
    const svg = screen.getByRole("img", { name: "fog" });
    const scaled = [...svg.querySelectorAll("[transform]")];
    expect(scaled.map((part) => part.getAttribute("fill"))).toEqual([
      "currentColor",
    ]);
  });
});

describe("PageHeader — top", () => {
  it("is the title as the page's visible h1, without a way back", async () => {
    await renderWithRouter(header({ kind: "top", title: "タイムライン" }));
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("タイムライン");
    expect(heading.closest(".sr-only")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("draws the lockup for a narrow screen with `lockup`, and stays named by the title", async () => {
    await renderWithRouter(
      header({ kind: "top", title: "タイムライン", lockup: true }),
    );
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "タイムライン",
    });
    expect(
      heading.querySelector("svg")?.closest(".lg\\:hidden"),
    ).not.toBeNull();
    expect(
      screen.getByText("タイムライン").classList.contains("max-lg:sr-only"),
    ).toBe(true);
  });

  it("draws no lockup without it", async () => {
    await renderWithRouter(header({ kind: "top", title: "トピック" }));
    expect(screen.getByRole("heading").querySelector("svg")).toBeNull();
  });
});

describe("PageHeader — screen", () => {
  it("is nothing: the screen draws the row", async () => {
    await renderWithRouter(header({ kind: "screen" }));
    expect(screen.queryByRole("banner")).toBeNull();
  });
});

describe("ScreenHeader", () => {
  it("is the same row for a title that is the screen's data, with its controls", async () => {
    await renderWithRouter(
      <ScreenHeader
        title="京都の週末"
        back="/topics"
        actions={<button type="button">トピックの操作</button>}
      />,
    );
    const banner = screen.getByRole("banner");
    expect(banner.textContent).toBe("京都の週末トピックの操作");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "京都の週末",
    );
    expect(
      screen.getByRole("link", { name: "戻る" }).getAttribute("href"),
    ).toBe("/topics");
  });
});

describe("PageHeader — back", () => {
  it("raises the discs and the title on a narrow screen, which a destination's header does not", async () => {
    const raised = () =>
      [...document.querySelectorAll("header *")]
        .map((element) => element.getAttribute("class") ?? "")
        .filter((name) => name.includes("max-lg:-mt-")).length;
    const { unmount } = await renderWithRouter(header(TRASH), {
      path: "/trash",
    });
    // The way back, the title and the slot of the controls.
    expect(raised()).toBe(3);
    unmount();
    await renderWithRouter(header({ kind: "top", title: "設定" }));
    expect(raised()).toBe(0);
  });

  // The sidebar is the way back of a wide screen.
  it("shows the way back beside the title, on a narrow screen", async () => {
    await renderWithRouter(header(TRASH), { path: "/trash" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ゴミ箱",
    );
    const back = screen.getByRole("link", { name: "戻る" });
    expect(back.querySelector("svg")?.dataset.icon).toBe("back-detail");
    expect(back.parentElement?.classList.contains("lg:hidden")).toBe(true);
  });

  // On a wide screen both read the same: there is no way back beside the title.
  it("draws the title heavier than a destination's, on a narrow screen only", async () => {
    const NARROW = "max-lg:font-semibold";
    const { unmount } = await renderWithRouter(header(TRASH), {
      path: "/trash",
    });
    const heading = () => screen.getByRole("heading", { level: 1 }).classList;
    expect(heading().contains(NARROW)).toBe(true);
    expect(heading().contains("font-medium")).toBe(true);
    unmount();
    await renderWithRouter(header({ kind: "top", title: "設定" }));
    expect(heading().contains(NARROW)).toBe(false);
  });

  it("leads to the declared place, filled with the current route's params", async () => {
    const { router, expectInternalHrefsToResolve } = await renderWithRouter(
      header({
        kind: "back",
        title: "編集",
        back: "/documents/$documentId",
      }),
    );
    await router.navigate({
      to: "/documents/$documentId/edit",
      params: { documentId: "d1" },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "戻る" }).getAttribute("href"),
      ).toBe("/documents/d1"),
    );
    expectInternalHrefsToResolve();
  });

  it("goes to the declared place when opened without in-app history", async () => {
    const { router } = await renderWithRouter(header(TRASH), {
      path: "/trash",
    });
    expect(router.history.canGoBack()).toBe(false);
    fireEvent.click(screen.getByRole("link", { name: "戻る" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/settings"),
    );
  });

  it("goes back through the in-app history when there is one", async () => {
    const { router } = await renderWithRouter(header(TRASH), { path: "/" });
    await router.navigate({ to: "/trash" });
    expect(router.history.canGoBack()).toBe(true);
    const back = vi.spyOn(router.history, "back");
    fireEvent.click(screen.getByRole("link", { name: "戻る" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a middle click", { button: 1 }],
    ["a click with the command key", { metaKey: true }],
    ["a click with the control key", { ctrlKey: true }],
    ["a click with the shift key", { shiftKey: true }],
    ["a click with the option key", { altKey: true }],
  ])("leaves %s to the link, which opens beside", async (_, init) => {
    const { router } = await renderWithRouter(header(TRASH), { path: "/" });
    await router.navigate({ to: "/trash" });
    const back = vi.spyOn(router.history, "back");
    fireEvent.click(screen.getByRole("link", { name: "戻る" }), init);
    expect(back).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/trash");
  });
});
