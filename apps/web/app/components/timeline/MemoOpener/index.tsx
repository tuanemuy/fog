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
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { landOnMovedScreen } from "@/components/layout/useLandingFocus";
import { EditorDialog } from "@/components/ui/EditorDialog";
import {
  type FocusPlace,
  focusPlaceOf,
  holdFocusPlace,
} from "@/components/ui/focusPlace";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { loadMemoToEditFn } from "../actions";
import { MemoEditDialog } from "../MemoEditDialog";
import { MISSING_MEMO_TOAST } from "../missingMemo";
import { OpeningPress } from "../OpeningPress";
import { isMemoToEdit, type MemoToEdit } from "../schema";

/** Opens the memo; `opener` is what was pressed, and gets the focus back. */
export type OpenMemo = (memoId: string, opener: HTMLElement) => void;

/**
 * Opens a memo the screen holds whole. `onSaved` hears of the save, also after
 * that screen was left.
 */
export type EditMemo = (
  memo: MemoView,
  onSaved: (memo: MemoView) => void,
) => void;

type MemoOpener = Readonly<{ open: OpenMemo; edit: EditMemo }>;

const Opener = createContext<MemoOpener | null>(null);

function useOpener(caller: string): MemoOpener {
  const opener = useContext(Opener);
  if (opener === null) {
    throw new Error(
      `${caller} must be called inside a MemoOpenerProvider (the AppShell hosts one)`,
    );
  }
  return opener;
}

/** Opens a memo's edit over a screen that only names it, and reads it first. */
export const useOpenMemo = (): OpenMemo => useOpener("useOpenMemo").open;

/** Opens a memo's edit over its list, at once. */
export const useEditMemo = (): EditMemo => useOpener("useEditMemo").edit;

type Opened =
  | Readonly<{ kind: "named"; memoId: string }>
  | Readonly<{
      kind: "held";
      memo: MemoView;
      onSaved: (memo: MemoView) => void;
    }>;

/**
 * 「メモを編集」 over every screen that shows a memo: the timeline, which holds
 * it whole, and the search, a topic, a document and a memo's history, which
 * name it. The shell hosts it, so what is written outlasts a refetch that takes
 * the pressed row off the screen, and a save outlasts the screen itself.
 */
export function MemoOpenerProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const router = useRouter();
  const [opened, setOpened] = useState<Opened | null>(null);
  /** Where the focus belongs once the editor closes, if it is ours to say. */
  const pressed = useRef<FocusPlace | "nextScreen" | null>(null);
  const open = useCallback<OpenMemo>((id, opener) => {
    pressed.current = focusPlaceOf(opener);
    // Safari leaves the focus where it was when a button is pressed, and the
    // dialog hands it back to whatever held it.
    opener.focus({ preventScroll: true });
    setOpened((current) => current ?? { kind: "named", memoId: id });
  }, []);
  // The focus is the dialog's to hand back: the list keeps what was pressed.
  const edit = useCallback<EditMemo>((memo, onSaved) => {
    setOpened((current) => current ?? { kind: "held", memo, onSaved });
  }, []);
  const opener = useMemo(() => ({ open, edit }), [open, edit]);
  const close = useCallback(() => setOpened(null), []);
  const leave = useCallback(() => {
    pressed.current = null;
    setOpened(null);
  }, []);
  const closeAfterMove = useCallback(() => {
    pressed.current = "nextScreen";
    setOpened(null);
  }, []);

  // The row may be gone when the editor closes, or go with the refetch that
  // follows. After a move the focus is the next screen's to place, which could
  // not while the editor still stood over it.
  useEffect(() => {
    const place = pressed.current;
    if (opened !== null || place === null) return;
    pressed.current = null;
    const release =
      place === "nextScreen" ? landOnMovedScreen() : holdFocusPlace(place);
    const unsubscribe = router.subscribe("onBeforeNavigate", (move) => {
      if (move.hrefChanged) release();
    });
    return () => {
      release();
      unsubscribe();
    };
  }, [opened, router]);
  return (
    <Opener.Provider value={opener}>
      {children}
      {opened === null ? null : (
        <OpeningPress>
          <OpenedMemo
            opened={opened}
            onClose={close}
            onMove={leave}
            onCloseAfterMove={closeAfterMove}
          />
        </OpeningPress>
      )}
    </Opener.Provider>
  );
}

function OpenedMemo({
  opened,
  onClose,
  onMove,
  onCloseAfterMove,
}: Readonly<{
  opened: Opened;
  onClose: () => void;
  /** The reader went to another address, and the editor stays behind. */
  onMove: () => void;
  /** The reader closes, on the next screen, what a save had kept open. */
  onCloseAfterMove: () => void;
}>) {
  const router = useRouter();
  // The editor belongs to the screen it was opened over, and closes when that
  // is left — but not while a save is on its way, whose failure would have
  // nowhere to show: it stands until the answer, and closes with the move after
  // that. A navigation that was already under way when it opened has only its
  // end left to tell. The page's own first load comes from nowhere, and is no
  // move.
  const saving = useRef(false);
  const leftWhileSaving = useRef(false);
  useEffect(() => {
    const isMove = (event: { fromLocation?: unknown; hrefChanged: boolean }) =>
      event.fromLocation !== undefined && event.hrefChanged;
    const unsubscribe = [
      router.subscribe("onBeforeNavigate", (event) => {
        if (!isMove(event)) return;
        if (saving.current) leftWhileSaving.current = true;
        else onMove();
      }),
      router.subscribe("onResolved", (event) => {
        if (!isMove(event) || leftWhileSaving.current) return;
        if (saving.current) leftWhileSaving.current = true;
        else onMove();
      }),
    ];
    return () => {
      for (const stop of unsubscribe) stop();
    };
  }, [router, onMove]);

  const onSavingChange = useCallback((now: boolean) => {
    saving.current = now;
  }, []);
  const closeEditor = useCallback(() => {
    if (leftWhileSaving.current) onCloseAfterMove();
    else onClose();
  }, [onClose, onCloseAfterMove]);

  return opened.kind === "held" ? (
    <MemoEditDialog
      memo={opened.memo}
      onSaved={opened.onSaved}
      onSavingChange={onSavingChange}
      onClose={closeEditor}
    />
  ) : (
    <NamedMemo
      memoId={opened.memoId}
      onSavingChange={onSavingChange}
      onClose={closeEditor}
    />
  );
}

type Reading =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "failed"; message: string }>
  | Readonly<{ kind: "found"; memo: MemoView }>;

/** Reads the memo in the editor's own place, and then edits it. */
function NamedMemo({
  memoId,
  onSavingChange,
  onClose,
}: Readonly<{
  memoId: string;
  onSavingChange: (saving: boolean) => void;
  onClose: () => void;
}>) {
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

  const area = useFocusKept<HTMLDivElement>(reading.kind === "loading");

  if (reading.kind === "found") {
    return (
      <MemoEditDialog
        memo={reading.memo}
        onSavingChange={onSavingChange}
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
