"use client";

import type { MemoView } from "@repo/core/application/memo/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { EditorDialog } from "@/components/ui/EditorDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { loadMemoToEditFn } from "../actions";
import { MemoEditDialog } from "../MemoEditDialog";
import { MISSING_MEMO_TOAST } from "../missingMemo";
import { isMemoToEdit, type MemoToEdit } from "../schema";
import { keepFocusFrom, type Opener, openerOf } from "./focusReturn";

/**
 * Opens the memo; `opener` is what was pressed, and gets the focus back. If it
 * has left the screen, the nearest thing around it with `tabIndex={-1}` gets
 * the focus instead, or else the heading of the screen.
 */
export type OpenMemo = (memoId: string, opener: HTMLElement) => void;

const OpenMemoContext = createContext<OpenMemo | null>(null);

/** Opens a memo's edit over the screen that names it. */
export function useOpenMemo(): OpenMemo {
  const open = useContext(OpenMemoContext);
  if (open === null) {
    throw new Error(
      "useOpenMemo must be called inside a MemoOpenerProvider (the AppShell hosts one)",
    );
  }
  return open;
}

/**
 * 「メモを編集」 for the screens that show a memo without being its list: the
 * search, a topic, a document, a memo's history. The shell hosts it, so what is
 * written outlasts a refetch that takes the pressed row off the screen.
 */
export function MemoOpenerProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const open = useCallback<OpenMemo>((memoId, pressed) => {
    // Safari leaves the focus where it was when a button is pressed, and the
    // dialog hands it back to whatever held it.
    pressed.focus({ preventScroll: true });
    const opener = openerOf(pressed);
    setEditor((now) =>
      now?.kind === "open" ? now : { kind: "open", memoId, opener },
    );
  }, []);
  const close = useCallback(
    () => setEditor((now) => now && { kind: "closed", opener: now.opener }),
    [],
  );
  useEffect(
    () =>
      editor?.kind === "closed" ? keepFocusFrom(editor.opener) : undefined,
    [editor],
  );
  return (
    <OpenMemoContext.Provider value={open}>
      {children}
      {editor?.kind === "open" ? (
        <OpenedMemo memoId={editor.memoId} onClose={close} />
      ) : null}
    </OpenMemoContext.Provider>
  );
}

type Editor =
  | Readonly<{ kind: "open"; memoId: string; opener: Opener }>
  | Readonly<{ kind: "closed"; opener: Opener }>;

type Reading =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "failed"; message: string }>
  | Readonly<{ kind: "found"; memo: MemoView }>;

function OpenedMemo({
  memoId,
  onClose,
}: Readonly<{ memoId: string; onClose: () => void }>) {
  const router = useRouter();
  const toast = useToast();
  const load = useServerFn(loadMemoToEditFn);
  const [reading, setReading] = useState<Reading>({ kind: "loading" });
  // An answer that comes after the editor was closed opens nothing.
  const latest = useRef(0);

  const read = useCallback(async () => {
    latest.current += 1;
    const current = latest.current;
    setReading({ kind: "loading" });
    let answer: MemoToEdit | Extract<Reading, { kind: "failed" }>;
    try {
      answer = readServerFnResult(
        await load({ data: { memoId } }),
        isMemoToEdit,
        "loadMemoToEditFn",
      );
    } catch (failure) {
      answer = {
        kind: "failed",
        message: displayFailure(failure, "メモを読み込めませんでした。"),
      };
    }
    if (latest.current !== current) return;
    if ("kind" in answer) {
      setReading(answer);
      return;
    }
    if (answer.state === "found") {
      const { memo } = answer;
      // The editor is another dialog, which opens in an effect: flushed, no
      // frame is painted with neither of the two.
      flushSync(() => setReading({ kind: "found", memo }));
      return;
    }
    onClose();
    toast(MISSING_MEMO_TOAST[answer.state]);
    // The screen still shows the memo as if it were there.
    await router.invalidate();
  }, [load, memoId, onClose, router, toast]);

  useEffect(() => {
    void read();
    return () => {
      latest.current += 1;
    };
  }, [read]);

  // The editor belongs to the screen it was opened over, and closes when that
  // is left — but not while a save is on its way, whose failure would have
  // nowhere to show: it stands until the answer, and closes with the move after
  // that. A navigation that was already under way when it opened has only its
  // end left to tell. The page's own first load comes from nowhere, and is no
  // move.
  const saving = useRef(false);
  useEffect(() => {
    let leftWhileSaving = false;
    const isMove = (event: { fromLocation?: unknown; hrefChanged: boolean }) =>
      event.fromLocation !== undefined && event.hrefChanged;
    const unsubscribe = [
      router.subscribe("onBeforeNavigate", (event) => {
        if (!isMove(event)) return;
        if (saving.current) leftWhileSaving = true;
        else onClose();
      }),
      router.subscribe("onResolved", (event) => {
        if (isMove(event) && !saving.current && !leftWhileSaving) onClose();
      }),
    ];
    return () => {
      for (const stop of unsubscribe) stop();
    };
  }, [router, onClose]);

  const area = useFocusKept<HTMLDivElement>(reading.kind === "loading");

  if (reading.kind === "found") {
    return (
      <MemoEditDialog
        memo={reading.memo}
        onSavingChange={(now) => {
          saving.current = now;
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <EditorDialog
      title="メモを編集"
      submitLabel="保存"
      submitDisabled
      pending={false}
      onSubmit={() => {}}
      onClose={onClose}
    >
      <div
        ref={area}
        tabIndex={-1}
        className="min-h-editor-body flex-1 outline-none"
      >
        {reading.kind === "loading" ? (
          <LoadingRow label="読み込み中…" />
        ) : (
          <InlineAlert retry={{ label: "再試行", onRetry: () => void read() }}>
            {reading.message}
          </InlineAlert>
        )}
      </div>
    </EditorDialog>
  );
}
