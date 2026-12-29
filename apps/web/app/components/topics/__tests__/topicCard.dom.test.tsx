import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { LONG_PRESS_MS, TopicCard } from "@/components/topics/TopicCard";
import { topic } from "./fixtures";

afterEach(() => {
  vi.useRealTimers();
});

const T = topic("t1", "読書メモ", { description: "本の要約" });

async function draw(value = T) {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const rendered = await renderWithRouter(
    <TopicCard topic={value} onEdit={onEdit} onDelete={onDelete} />,
    { path: "/topics" },
  );
  return { ...rendered, onEdit, onDelete, card: screen.getByRole("link") };
}

const menu = () => screen.queryByRole("dialog", { name: "読書メモ" });

describe("TopicCard", () => {
  it("is one link to the topic holding its name and description, and draws no menu button", async () => {
    const { card, expectInternalHrefsToResolve } = await draw();
    expect(card.getAttribute("href")).toBe("/topics/t1");
    expect(card.textContent).toBe("読書メモ本の要約");
    expect(screen.queryByRole("button")).toBeNull();
    expect(menu()).toBeNull();
    expectInternalHrefsToResolve();
  });

  it("draws the name alone when there is no description", async () => {
    const { card } = await draw(topic("t1", "読書メモ"));
    expect(card.textContent).toBe("読書メモ");
  });

  it("opens the menu on a right click in place of the browser's, and closes it on ×", async () => {
    const { card, onEdit, onDelete } = await draw();
    // `fireEvent` answers false once the default was prevented.
    expect(fireEvent.contextMenu(card)).toBe(false);
    const sheet = menu() as HTMLElement;
    expect(
      within(sheet)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["トピックを編集", "トピックを削除"]);
    fireEvent.click(within(sheet).getByRole("button", { name: "閉じる" }));
    expect(menu()).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("hands the topic to the owner for each action, with the menu closed", async () => {
    const { card, onEdit, onDelete } = await draw();
    fireEvent.contextMenu(card);
    fireEvent.click(screen.getByRole("button", { name: "トピックを編集" }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(T);
    expect(menu()).toBeNull();
    fireEvent.contextMenu(card);
    fireEvent.click(screen.getByRole("button", { name: "トピックを削除" }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(T);
    expect(menu()).toBeNull();
  });

  it("opens the menu on a long press, whose lift does not follow the link", async () => {
    const { card, router } = await draw();
    const navigate = vi.spyOn(router, "navigate");
    vi.useFakeTimers();
    fireEvent.pointerDown(card, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS - 1));
    expect(menu()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(menu()).not.toBeNull();
    fireEvent.pointerUp(card);
    // Prevented, or the browser would click the open menu's backdrop.
    expect(fireEvent.touchEnd(card)).toBe(false);
    fireEvent.click(card);
    expect(navigate).not.toHaveBeenCalled();
    // The next tap is an ordinary one.
    fireEvent.click(card);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each(["pointerUp", "pointerLeave", "pointerCancel"] as const)(
    "opens nothing when the press ends early (%s)",
    async (end) => {
      const { card } = await draw();
      vi.useFakeTimers();
      fireEvent.pointerDown(card, { pointerType: "touch" });
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS / 2));
      fireEvent[end](card);
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
      expect(menu()).toBeNull();
    },
  );

  it("takes no long press from a mouse, which has its right button", async () => {
    const { card } = await draw();
    vi.useFakeTimers();
    fireEvent.pointerDown(card, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 2));
    expect(menu()).toBeNull();
  });

  it("follows the link on a tap", async () => {
    const { card, router } = await draw();
    fireEvent.pointerDown(card, { pointerType: "touch" });
    fireEvent.pointerUp(card);
    expect(fireEvent.touchEnd(card)).toBe(true);
    fireEvent.click(card);
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe("/topics/t1"),
    );
  });

  it("puts the owner's failure under the card, outside the link", async () => {
    await renderWithRouter(
      <TopicCard
        topic={T}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        error={<p role="alert">削除できませんでした</p>}
      />,
      { path: "/topics" },
    );
    const alert = screen.getByRole("alert");
    expect(screen.getByRole("link").contains(alert)).toBe(false);
  });
});
