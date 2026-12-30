import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { textColorOf } from "@/components/__tests__/textColor";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLink,
} from "@/components/ui/ActionMenu";

function MemoMenu({
  onEdit = () => {},
  onDelete = () => {},
}: {
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <ActionMenu label="メモの操作" placement="bare">
      <ActionMenuItem icon="edit" onSelect={onEdit}>
        編集
      </ActionMenuItem>
      <ActionMenuItem icon="delete" tone="danger" onSelect={onDelete}>
        削除
      </ActionMenuItem>
    </ActionMenu>
  );
}

const trigger = () => screen.getByRole("button", { name: "メモの操作" });
const open = () => fireEvent.click(trigger());

describe("ActionMenu", () => {
  it("draws the lighter `…` of a narrow detail header in one, and the usual one from there up", () => {
    render(
      <ActionMenu label="トピックの操作" placement="round">
        <ActionMenuItem icon="edit" onSelect={() => {}}>
          編集
        </ActionMenuItem>
      </ActionMenu>,
    );
    const glyphs = screen
      .getByRole("button", { name: "トピックの操作" })
      .querySelectorAll("svg");
    expect(
      [...glyphs].map((svg) => [
        svg.dataset.icon,
        svg.parentElement?.className,
      ]),
    ).toEqual([
      ["more-detail", "contents lg:hidden"],
      ["more", "hidden lg:contents"],
    ]);
  });

  it("opens a sheet named by the trigger, with the actions in order", () => {
    render(<MemoMenu />);
    expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().querySelector("svg")?.getAttribute("data-icon")).toBe(
      "more",
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    open();
    const sheet = screen.getByRole("dialog", { name: "メモの操作" });
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    const items = within(sheet).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["編集", "削除"]);
    expect(
      items.map((item) => item.querySelector("svg")?.getAttribute("data-icon")),
    ).toEqual(["edit", "delete"]);
  });

  it("writes the destructive action in red and the ordinary one in ink, each with its icon", () => {
    render(<MemoMenu />);
    open();
    const colors = (name: string) => [
      textColorOf(screen.getByText(name)),
      textColorOf(screen.getByRole("button", { name }).querySelector("svg")),
    ];
    expect(colors("削除")).toEqual(["text-urgent", "text-urgent"]);
    expect(colors("編集")).toEqual(["text-ink", "text-ink"]);
  });

  it("runs the chosen action once focus is back on the trigger, and closes", () => {
    let focusedOnSelect: Element | null = null;
    const onDelete = vi.fn(() => {
      focusedOnSelect = document.activeElement;
    });
    render(<MemoMenu onDelete={onDelete} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(focusedOnSelect).toBe(trigger());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on the × and on Escape without running anything", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<MemoMenu onEdit={onEdit} onDelete={onDelete} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());

    open();
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { cancelable: true }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("follows the owner's open state when it is controlled, with or without its own trigger", () => {
    const onOpenChange = vi.fn();
    function Owner() {
      const [menuOpen, setMenuOpen] = useState(false);
      return (
        <>
          <button type="button" onContextMenu={() => setMenuOpen(true)}>
            行
          </button>
          <ActionMenu
            label="京都の週末"
            placement="bare"
            hideTrigger
            open={menuOpen}
            onOpenChange={(next) => {
              onOpenChange(next);
              setMenuOpen(next);
            }}
          >
            <ActionMenuItem icon="edit" onSelect={() => {}}>
              トピックを編集
            </ActionMenuItem>
          </ActionMenu>
        </>
      );
    }
    render(<Owner />);
    expect(screen.queryByRole("button", { name: "京都の週末" })).toBeNull();
    fireEvent.contextMenu(screen.getByRole("button", { name: "行" }));
    expect(screen.getByRole("dialog", { name: "京都の週末" })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refuses an item drawn outside a menu", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <ActionMenuItem icon="edit" onSelect={() => {}}>
          編集
        </ActionMenuItem>,
      ),
    ).toThrow(/ActionMenu/);
    quiet.mockRestore();
  });
});

describe("ActionMenuLink", () => {
  it("leads to its route and closes the menu when followed", async () => {
    const { expectInternalHrefsToResolve, router } = await renderWithRouter(
      <ActionMenu label="メモの操作" placement="bare">
        <ActionMenuLink
          icon="history"
          to="/memos/$memoId/history"
          params={{ memoId: "m1" }}
        >
          履歴
        </ActionMenuLink>
      </ActionMenu>,
    );
    open();
    const history = screen.getByRole("link", { name: "履歴" });
    expect(history.getAttribute("href")).toBe("/memos/m1/history");
    expect(expectInternalHrefsToResolve()).toEqual(["/memos/m1/history"]);
    fireEvent.click(history);
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe("/memos/m1/history"),
    );
  });
});
