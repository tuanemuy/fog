"use client";

import { useRouter, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isFormScreen } from "@/components/layout/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { postMemoFn } from "../actions";
import { MemoEditor } from "../MemoEditor";
import { isPostMemoResult } from "../schema";
import { readMemoDraft, writeMemoDraft } from "./draftStore";

export type MemoComposer = Readonly<{
  /** The memo kept for later, if there is one. */
  draft: string | null;
  /** Opens 「メモを書く」 on the draft or, given a body, on that instead. */
  open: (body?: string) => void;
  /** The memo posted last, until the timeline that shows it is left. */
  justPosted: string | null;
}>;

const Composer = createContext<MemoComposer | null>(null);

/** Opens the memo editor the shell hosts, from any screen in it. */
export function useMemoComposer(): MemoComposer {
  const composer = useContext(Composer);
  if (composer === null) {
    throw new Error(
      "useMemoComposer must be called inside a MemoComposerProvider (the AppShell hosts one)",
    );
  }
  return composer;
}

export type MemoComposerProviderProps = Readonly<{
  /** Whose draft this browser keeps; `null` keeps none past a reload. */
  draftOwner: string | null;
  /** Where the timeline scrolls: a posted memo is shown at its head. */
  scroller: RefObject<HTMLElement | null>;
  children: ReactNode;
}>;

/**
 * 「メモを書く」, from opening to posting. It is hosted by the shell rather
 * than by the timeline because every tab opens it. A post is confirmed by the
 * server before the editor closes; a failure leaves the body where it is. An
 * editor closed with something written asks whether to keep it as the draft,
 * and keeping it leads to the timeline, where the draft waits.
 */
export function MemoComposerProvider({
  draftOwner,
  scroller,
  children,
}: MemoComposerProviderProps) {
  const router = useRouter();
  const toast = useToast();
  const post = useServerFn(postMemoFn);
  const [draft, setDraft] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  // The editor was opened on a body of its own while a draft was waiting:
  // whatever becomes of that body, the draft stays.
  const [besideDraft, setBesideDraft] = useState(false);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A second submit in the same frame arrives before `pending` renders.
  const inFlight = useRef(false);
  const [justPosted, setJustPosted] = useState<string | null>(null);
  const onTimeline = useRouterState({
    select: (state) => state.location.pathname === "/",
  });
  const wasOnTimeline = useRef(onTimeline);

  useEffect(() => {
    if (wasOnTimeline.current && !onTimeline) setJustPosted(null);
    wasOnTimeline.current = onTimeline;
  }, [onTimeline]);

  useEffect(() => {
    if (draftOwner !== null) setDraft(readMemoDraft(draftOwner));
  }, [draftOwner]);

  const keepDraft = (next: string | null) => {
    setDraft(next);
    if (draftOwner !== null) writeMemoDraft(draftOwner, next);
  };

  const open = useCallback(
    (initial?: string) => {
      setError(null);
      setBesideDraft(initial !== undefined && draft !== null);
      setBody(initial ?? draft ?? "");
    },
    [draft],
  );

  /** Closes the editor, keeping `unposted` for later if there is any. */
  const finish = (unposted: string | null) => {
    if (!besideDraft) keepDraft(unposted);
    else if (unposted !== null) keepDraft(`${draft}\n\n${unposted}`);
    setAsking(false);
    setBody(null);
  };

  /**
   * The head of the whole timeline, where a new memo and the draft stand: one
   * opened at a day or a memo may hold neither.
   */
  const showTimelineHead = async () => {
    await router.navigate({ to: "/", search: {} });
    scroller.current?.scrollTo?.({ top: 0 });
  };

  const submit = async () => {
    if (body === null || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const { memo } = readServerFnResult(
        await post({ data: { body } }),
        isPostMemoResult,
        "postMemoFn",
      );
      setJustPosted(memo.id);
    } catch (failure) {
      setError(
        displayFailure(
          failure,
          "投稿できませんでした。接続を確認して、もう一度お試しください。",
        ),
      );
      return;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
    finish(null);
    toast("メモを投稿しました");
    if (router.state.location.pathname === "/") await showTimelineHead();
    await router.invalidate();
  };

  const saveDraft = () => {
    finish(body);
    // Another form is being written behind the editor, and nothing would keep
    // that one: the draft waits in the timeline.
    if (isFormScreen(router.state.location.pathname)) return;
    void showTimelineHead();
  };

  const value = useMemo(
    () => ({ draft, open, justPosted }),
    [draft, open, justPosted],
  );
  return (
    <Composer.Provider value={value}>
      {children}
      {body === null ? null : (
        <MemoEditor
          title="メモを書く"
          submitLabel="投稿する"
          pendingLabel="投稿中"
          body={body}
          onBodyChange={setBody}
          pending={pending}
          error={error}
          onSubmit={() => void submit()}
          onClose={() => {
            if (body.trim().length === 0) finish(null);
            else setAsking(true);
          }}
        />
      )}
      <ConfirmDialog
        open={asking}
        title="書きかけのメモを残しますか？"
        description="保存すると、あとで続きを書けます。"
        cancelLabel="破棄する"
        confirmLabel="下書きに保存"
        pendingLabel="下書きに保存"
        onConfirm={saveDraft}
        onDecline={() => finish(null)}
        onCancel={() => setAsking(false)}
      />
    </Composer.Provider>
  );
}
