import { fireEvent, render, screen, within } from "@testing-library/react";
import { type ReactNode, StrictMode, useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog, type DialogLayout } from "@/components/ui/Dialog";
import { opensDialogOn } from "@/components/ui/Dialog/autofocus";
import { EditorDialog } from "@/components/ui/EditorDialog";
import { SheetDialog } from "@/components/ui/SheetDialog";

const isDisabled = (element: HTMLElement) =>
  (element as HTMLButtonElement).disabled;

/** Escape as a browser delivers it to a modal `<dialog>`. */
const pressEscape = (dialog: HTMLElement) => {
  const cancel = new Event("cancel", { cancelable: true });
  fireEvent(dialog, cancel);
  return cancel;
};

describe("Dialog", () => {
  const draw = (
    props: Partial<{ layout: DialogLayout; locked: boolean }> = {},
  ) => {
    const onClose = vi.fn();
    render(
      <Dialog
        layout={props.layout ?? "sheet"}
        locked={props.locked ?? false}
        labelledBy="title"
        onClose={onClose}
      >
        <h2 id="title">見出し</h2>
        <input aria-label="名前" />
      </Dialog>,
    );
    return { onClose, dialog: screen.getByRole("dialog", { name: "見出し" }) };
  };

  it("hands Escape to its owner instead of closing on its own", () => {
    const { onClose, dialog } = draw();
    expect(pressEscape(dialog).defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.isConnected).toBe(true);
  });

  it("closes on a press on the backdrop, not on one inside the box", () => {
    const { onClose, dialog } = draw();
    fireEvent.pointerDown(screen.getByText("見出し"));
    fireEvent.click(screen.getByText("見出し"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open when a selection dragged out of a field ends on the backdrop", () => {
    const { onClose, dialog } = draw();
    fireEvent.pointerDown(screen.getByRole("textbox", { name: "名前" }));
    // The click of such a drag lands on the element around both ends.
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
  });

  // The finger that opened a menu by a long press lifts over its backdrop: the
  // click arrives here, the press did not.
  it("stays open on the click that ends the press which opened it", () => {
    const { onClose, dialog } = draw();
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close a writing surface on a stray press beside it", () => {
    const { onClose, dialog } = draw({ layout: "editor" });
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    pressEscape(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes in no way while it is locked", () => {
    const { onClose, dialog } = draw({ locked: true });
    expect(pressEscape(dialog).defaultPrevented).toBe(true);
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    fireEvent(dialog, new Event("close"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves a cancel or a close from an element inside it alone", () => {
    const { onClose } = draw();
    const inside = screen.getByRole("textbox", { name: "名前" });
    fireEvent(inside, new Event("cancel", { bubbles: true }));
    fireEvent(inside, new Event("close", { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });

  // The production client entry renders under `StrictMode`.
  it("gives the focus back to what opened it", () => {
    function Screen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            開く
          </button>
          {open ? (
            <SheetDialog title="題" onClose={() => setOpen(false)}>
              <p>中身</p>
            </SheetDialog>
          ) : null}
        </>
      );
    }
    render(<Screen />, { wrapper: StrictMode });
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    const close = screen.getByRole("button", { name: "閉じる" });
    close.focus();
    const focused = vi.spyOn(opener, "focus");
    fireEvent.click(close);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    // Where the reader had scrolled to is not the dialog's to change.
    expect(focused).toHaveBeenLastCalledWith({ preventScroll: true });
  });
});

// jsdom has no `showModal`, so the browser's part is stood in for: it focuses
// what carries `autofocus` or, failing that, the first control.
describe("where a dialog opens", () => {
  const prototype = HTMLDialogElement.prototype;
  const CONTROL =
    "button:not(:disabled), input:not(:disabled), textarea:not(:disabled)";

  beforeEach(() => {
    prototype.showModal = function () {
      if (this.open) return;
      this.setAttribute("open", "");
      const chosen =
        this.querySelector<HTMLElement>("[autofocus]") ??
        this.querySelector<HTMLElement>(CONTROL);
      chosen?.focus();
    };
  });
  afterEach(() => {
    Reflect.deleteProperty(prototype, "showModal");
  });

  /** The focus is in the dialog, on no control, and Tab goes to `first`. */
  const expectAheadOf = (first: HTMLElement) => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) throw new Error("no focus");
    expect(screen.getByRole("dialog").contains(active)).toBe(true);
    expect(active.matches(CONTROL)).toBe(false);
    expect(active.tabIndex).toBe(-1);
    expect(active.querySelector(CONTROL)).toBe(first);
    expect(active.classList.contains("outline-none")).toBe(true);
  };

  const confirmation = (
    <ConfirmDialog
      open
      title="ログアウトしますか？"
      description="もう一度ログインできます。"
      confirmLabel="ログアウト"
      pendingLabel="ログアウト中"
      onConfirm={() => {}}
      onCancel={() => {}}
    />
  );
  const sheet = (children: ReactNode) => (
    <SheetDialog title="題" onClose={() => {}}>
      {children}
    </SheetDialog>
  );

  it.each([
    ["a sheet", sheet(<p>中身</p>), "閉じる"],
    ["a confirmation", confirmation, "キャンセル"],
  ])(
    "opens %s on the box around its content, one Tab ahead of its first control",
    (_, ui, first) => {
      render(ui, { wrapper: StrictMode });
      expectAheadOf(screen.getByRole("button", { name: first }));
    },
  );

  it("opens on the field that asks for it", () => {
    render(sheet(<input aria-label="名前" ref={opensDialogOn} />), {
      wrapper: StrictMode,
    });
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "名前" }),
    );
  });

  it("leaves the focus where its owner puts it on opening", () => {
    function Editor() {
      const field = useRef<HTMLTextAreaElement>(null);
      useEffect(() => field.current?.focus(), []);
      return (
        <EditorDialog
          title="メモを書く"
          submitLabel="投稿する"
          submitDisabled={false}
          pending={false}
          onSubmit={() => {}}
          onClose={() => {}}
        >
          <textarea ref={field} aria-label="メモの本文" />
        </EditorDialog>
      );
    }
    render(<Editor />, { wrapper: StrictMode });
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "メモの本文" }),
    );
  });

  it("comes back the same way when the browser closed it regardless", () => {
    render(sheet(<p>中身</p>));
    const dialog = screen.getByRole("dialog");
    screen.getByRole("button", { name: "閉じる" }).focus();
    dialog.removeAttribute("open");
    fireEvent(dialog, new Event("close"));
    expect(dialog.hasAttribute("open")).toBe(true);
    expectAheadOf(screen.getByRole("button", { name: "閉じる" }));
  });
});

// What the classes come to on a screen is a browser check; this holds which
// width each layout is held to.
describe("the width of a dialog", () => {
  it.each([
    ["card", "sm:max-w-confirm"],
    ["sheet", "sm:max-w-menu"],
  ] as const)(
    "keeps a %s to the gutters of a phone and caps it from there up",
    (layout, cap) => {
      render(
        <Dialog layout={layout} labelledBy="title" onClose={() => {}}>
          <h2 id="title">見出し</h2>
        </Dialog>,
      );
      const widths = [...screen.getByRole("dialog").classList].filter(
        (utility) => /(^|:)(max-)?w-/.test(utility),
      );
      expect(widths).toEqual(["w-floating", "max-w-none", cap]);
    },
  );
});

describe("ConfirmDialog", () => {
  const base = {
    title: "このメモをゴミ箱に移動しますか？",
    description: "ゴミ箱にある間は、履歴ごと復元できます。",
    confirmLabel: "ゴミ箱に移動",
    pendingLabel: "移動中",
  };

  it("draws nothing while closed", () => {
    const { container } = render(
      <ConfirmDialog
        {...base}
        open={false}
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("asks its question by name and answers with cancel, then the confirmation", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        {...base}
        open
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: base.title });
    expect(
      within(dialog).getByRole("heading", { level: 2, name: base.title }),
    ).toBeTruthy();
    expect(within(dialog).getByText(base.description)).toBeTruthy();
    const [cancel, confirm, ...rest] = within(dialog).getAllByRole("button");
    if (cancel === undefined || confirm === undefined) throw new Error("two");
    expect(rest).toEqual([]);
    expect(cancel.textContent).toBe("キャンセル");
    expect(confirm.textContent).toBe("ゴミ箱に移動");
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("tells declining from closing where the two differ", () => {
    const onCancel = vi.fn();
    const onDecline = vi.fn();
    render(
      <ConfirmDialog
        {...base}
        open
        cancelLabel="破棄する"
        onConfirm={() => {}}
        onCancel={onCancel}
        onDecline={onDecline}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "破棄する" }));
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    pressEscape(screen.getByRole("dialog"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it("says that it is running and takes no other answer meanwhile", () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        {...base}
        open
        pending
        onConfirm={() => {}}
        onCancel={onCancel}
      />,
    );
    const confirm = screen.getByRole("button", { name: "移動中" });
    expect(isDisabled(confirm)).toBe(true);
    expect(confirm.getAttribute("aria-busy")).toBe("true");
    expect(isDisabled(screen.getByRole("button", { name: "キャンセル" }))).toBe(
      true,
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    pressEscape(dialog);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("shows a failure between the sentence and the answers", () => {
    render(
      <ConfirmDialog {...base} open onConfirm={() => {}} onCancel={() => {}}>
        <p role="alert">移動できませんでした。</p>
      </ConfirmDialog>,
    );
    expect(screen.getByRole("dialog").textContent).toBe(
      `${base.title}${base.description}移動できませんでした。キャンセルゴミ箱に移動`,
    );
  });
});

describe("SheetDialog", () => {
  it("is named by its title and closes on the ×", () => {
    const onClose = vi.fn();
    render(
      <SheetDialog title="日付を指定" onClose={onClose}>
        <p>中身</p>
      </SheetDialog>,
    );
    const sheet = screen.getByRole("dialog", { name: "日付を指定" });
    expect(within(sheet).getByText("中身")).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not offer the × while locked", () => {
    render(
      <SheetDialog title="トピックを作成" locked onClose={() => {}}>
        <p>作成中…</p>
      </SheetDialog>,
    );
    expect(isDisabled(screen.getByRole("button", { name: "閉じる" }))).toBe(
      true,
    );
  });
});

describe("EditorDialog", () => {
  const draw = (
    props: Partial<{ pending: boolean; submitDisabled: boolean }> = {},
  ) => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <EditorDialog
        title="メモを書く"
        submitLabel="投稿する"
        submitDisabled={props.submitDisabled ?? false}
        pending={props.pending ?? false}
        onSubmit={onSubmit}
        onClose={onClose}
      >
        <textarea aria-label="メモの本文" />
      </EditorDialog>,
    );
    const form = container.querySelector("form");
    if (form === null) throw new Error("no form");
    return {
      onSubmit,
      onClose,
      form,
      cancel: screen.getByRole("button", { name: "キャンセル" }),
      submit: screen.getByRole("button", { name: "投稿する" }),
    };
  };

  it("is cancel, the title and the confirmation, over the fields", () => {
    const { cancel, submit, onSubmit, onClose } = draw();
    const dialog = screen.getByRole("dialog", { name: "メモを書く" });
    expect(dialog.textContent).toBe("キャンセルメモを書く投稿する");
    expect(within(dialog).getByRole("textbox")).toBeTruthy();
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.click(cancel);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("submits by no route while there is nothing to submit", () => {
    const { submit, form, onSubmit, cancel } = draw({ submitDisabled: true });
    expect(isDisabled(submit)).toBe(true);
    expect(submit.hasAttribute("aria-busy")).toBe(false);
    fireEvent.submit(form);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(isDisabled(cancel)).toBe(false);
  });

  it("neither submits again nor closes while the save is in flight", () => {
    const { submit, cancel, form, onSubmit, onClose } = draw({ pending: true });
    expect(isDisabled(submit)).toBe(true);
    expect(submit.getAttribute("aria-busy")).toBe("true");
    expect(isDisabled(cancel)).toBe(true);
    fireEvent.submit(form);
    pressEscape(screen.getByRole("dialog"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
