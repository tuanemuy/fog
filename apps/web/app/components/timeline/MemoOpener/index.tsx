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
import { isMemoToEdit, type MemoToEdit } from "../schema";

/** Opens the memo; `opener` is what was pressed, and gets the focus back. */
export type OpenMemo = (memoId: string, opener: HTMLElement) => void;

const Opener = createContext<OpenMemo | null>(null);

/** Opens a memo's edit over the screen that names it. */
export function useOpenMemo(): OpenMemo {
  const open = useContext(Opener);
  if (open === null) {
    throw new Error(
      "useOpenMemo must be called inside a MemoOpenerProvider (the AppShell hosts one)",
    );
  }
  return open;
}

/** One time a memo was opened: the same memo opened again is another. */
type Opening = Readonly<{ turn: number; memoId: string }>;

/**
 * 「メモを編集」 for the screens that show a memo without being its list: the
 * search, a topic, a document, a memo's history. The shell hosts it, so what is
 * written outlasts a refetch that takes the pressed row off the screen.
 */
export function MemoOpenerProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const router = useRouter();
  const [opening, setOpening] = useState<Opening | null>(null);
  const turns = useRef(0);
  const pressed = useRef<FocusPlace | null>(null);
  const open = useCallback<OpenMemo>((id, opener) => {
    pressed.current = focusPlaceOf(opener);
    // Safari leaves the focus where it was when a button is pressed, and the
    // dialog hands it back to whatever held it.
    opener.focus({ preventScroll: true });
    turns.current += 1;
    const next = { turn: turns.current, memoId: id };
    setOpening((opened) => opened ?? next);
  }, []);
  // A save that outlives its editor closes nothing else.
  const close = useCallback((turn: number) => {
    setOpening((opened) => (opened?.turn === turn ? null : opened));
  }, []);
  const leave = useCallback(() => {
    pressed.current = null;
    setOpening(null);
  }, []);

  // The row may be gone when the editor closes, or go with the refetch that
  // follows. After a move the focus is the next screen's to place.
  useEffect(() => {
    const place = pressed.current;
    if (opening !== null || place === null) return;
    pressed.current = null;
    const release = holdFocusPlace(place);
    const unsubscribe = router.subscribe("onBeforeNavigate", (move) => {
      if (move.hrefChanged) release();
    });
    return () => {
      release();
      unsubscribe();
    };
  }, [opening, router]);
  return (
    <Opener.Provider value={open}>
      {children}
      {opening === null ? null : (
        <OpenedMemo
          key={opening.turn}
          opening={opening}
          onClose={close}
          onMove={leave}
        />
      )}
    </Opener.Provider>
  );
}

type Reading =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "failed"; message: string }>
  | Readonly<{ kind: "found"; memo: MemoView }>;

function OpenedMemo({
  opening: { turn, memoId },
  onClose,
  onMove,
}: Readonly<{
  opening: Opening;
  onClose: (turn: number) => void;
  /** The reader went to another address, and the editor stays behind. */
  onMove: () => void;
}>) {
  const router = useRouter();
  const toast = useToast();
  const load = useServerFn(loadMemoToEditFn);
  const [reading, setReading] = useState<Reading>({ kind: "loading" });
  // An answer that comes after the editor was closed opens nothing.
  const latest = useRef(0);
  const close = useCallback(() => onClose(turn), [onClose, turn]);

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
    close();
    toast(MISSING_MEMO_TOAST[answer.state]);
    // The screen still shows the memo as if it were there.
    await router.invalidate();
  }, [load, memoId, close, router, toast]);

  useEffect(() => {
    void read();
    return () => {
      latest.current += 1;
    };
  }, [read]);

  // The editor belongs to the screen it was opened over. A navigation that was
  // already under way when it opened has only its end left to tell. The page's
  // own first load comes from nowhere, and is no move.
  useEffect(() => {
    const closeOnMove = (move: {
      fromLocation?: unknown;
      hrefChanged: boolean;
    }) => {
      if (move.fromLocation !== undefined && move.hrefChanged) onMove();
    };
    const unsubscribe = [
      router.subscribe("onBeforeNavigate", closeOnMove),
      router.subscribe("onResolved", closeOnMove),
    ];
    return () => {
      for (const stop of unsubscribe) stop();
    };
  }, [router, onMove]);

  const area = useFocusKept<HTMLDivElement>(reading.kind === "loading");

  if (reading.kind === "found") {
    return <MemoEditDialog memo={reading.memo} onClose={close} />;
  }
  return (
    <EditorDialog
      title="メモを編集"
      submitLabel="保存"
      submitDisabled
      pending={false}
      onSubmit={() => {}}
      onClose={close}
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
