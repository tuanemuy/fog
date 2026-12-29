import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { type ComponentType, type ReactNode, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { AppShell } from "@/components/layout/AppShell";
import { useHiddenRail } from "@/components/layout/ShellSlots";
import { TODAY } from "@/components/topics/__tests__/fixtures";
import { Route as DocumentRoute } from "@/routes/_app/documents_.$documentId";
import { Route as DocumentEditRoute } from "@/routes/_app/documents_.$documentId_.edit";
import { Route as TopicsRoute } from "@/routes/_app/topics";
import { Route as TopicRoute } from "@/routes/_app/topics_.$topicId";
import { Route as DocumentNewRoute } from "@/routes/_app/topics_.$topicId_.documents.new";

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

const ROUTES = {
  "/topics": TopicsRoute,
  "/topics/$topicId": TopicRoute,
  "/topics/$topicId/documents/new": DocumentNewRoute,
  "/documents/$documentId": DocumentRoute,
  "/documents/$documentId/edit": DocumentEditRoute,
} as const;

function drawIn(path: keyof typeof ROUTES, children: ReactNode) {
  return renderWithRouter(
    <AppShell account={null} today={TODAY}>
      {children}
    </AppShell>,
    { path, staticData: { [path]: ROUTES[path].options.staticData ?? {} } },
  );
}

const rail = () =>
  screen.queryByRole("complementary", { name: "関連情報", hidden: true });

describe("the frame around the knowledge screens", () => {
  it.each([
    ["/topics", "トピック", null, false],
    ["/topics/$topicId", null, null, true],
    ["/topics/$topicId/documents/new", null, null, true],
    ["/documents/$documentId", "ドキュメント", "/topics", true],
    ["/documents/$documentId/edit", "編集", "/documents/$documentId", true],
  ] as const)(
    "%s: title %s, back %s, rail %s",
    async (path, title, back, hasRail) => {
      await drawIn(path, "画面");
      expect(
        screen.queryByRole("heading", { level: 1 })?.textContent ?? null,
      ).toBe(title);
      const link = screen.queryByRole("link", { name: "戻る" });
      const href = link?.getAttribute("href") ?? null;
      expect(href && decodeURIComponent(href)).toBe(back);
      expect(rail() !== null).toBe(hasRail);
    },
  );

  it.each([
    ["/topics/$topicId", "トピックの操作"],
    ["/documents/$documentId", "ドキュメントの操作"],
  ] as const)(
    "%s: keeps the … in the header while it loads",
    async (path, name) => {
      const Pending = ROUTES[path].options.pendingComponent as ComponentType;
      await drawIn(path, <Pending />);
      const header = screen
        .getByRole("heading", { level: 1 })
        .closest("header");
      const menu = within(header as HTMLElement).getByRole("button", { name });
      expect(menu.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(menu);
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("takes the rail away for as long as a screen has nothing for it", async () => {
    let setHidden: (hidden: boolean) => void = () => {};
    function Screen() {
      const [hidden, set] = useState(false);
      setHidden = set;
      useHiddenRail(hidden);
      return null;
    }
    await drawIn("/topics/$topicId", <Screen />);
    expect(rail()).not.toBeNull();
    act(() => setHidden(true));
    expect(rail()).toBeNull();
    act(() => setHidden(false));
    expect(rail()).not.toBeNull();
  });

  it("does nothing outside the shell", () => {
    function Screen() {
      useHiddenRail(true);
      return <p>画面</p>;
    }
    render(<Screen />);
    expect(screen.getByText("画面")).toBeTruthy();
  });
});
