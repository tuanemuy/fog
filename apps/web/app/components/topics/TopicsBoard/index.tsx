"use client";

import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  createContext,
  type ReactNode,
  use,
  useContext,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import { HeaderActions } from "@/components/layout/ShellSlots";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { createTopicFn, trashTopicFn, updateTopicFn } from "../actions";
import { type TopicChange, withChanges } from "../changes";
import { isTopicResult, isTrashTopicResult } from "../schema";
import type { TopicDraft } from "../TopicForm";
import { TopicSheet } from "../TopicSheet";
import { TOPIC_TRASHED_MESSAGE, TrashTopicDialog } from "../TrashTopicDialog";

type Sheet =
  | Readonly<{ kind: "create" }>
  | Readonly<{ kind: "edit"; topic: TopicWithDocumentsView }>;

type DeleteFailure = Readonly<{ topicId: string; message: string }>;

type Board = Readonly<{
  /** A loaded list as it stands with what was done here since. */
  current: (
    listed: readonly TopicWithDocumentsView[],
    loadId: number,
  ) => readonly TopicWithDocumentsView[];
  openCreate: () => void;
  openEdit: (topic: TopicWithDocumentsView) => void;
  /** Asks before it deletes. */
  askDelete: (topic: TopicWithDocumentsView) => void;
  retryDelete: (topic: TopicWithDocumentsView) => void;
  deleting: boolean;
  deleteFailure: DeleteFailure | null;
  hideButton: (hidden: boolean) => void;
}>;

const BoardContext = createContext<Board | null>(null);
const LoadContext = createContext<number | null>(null);

/** What the list under a `TopicsBoard` draws and calls. */
export function useTopicsBoard(): Board {
  const board = useContext(BoardContext);
  if (board === null) {
    throw new Error("The topic list must be drawn inside a TopicsBoard");
  }
  return board;
}

/** `listed` as the board has it now. */
export function useCurrentTopics(
  listed: readonly TopicWithDocumentsView[],
): readonly TopicWithDocumentsView[] {
  const { current } = useTopicsBoard();
  const loadId = useContext(LoadContext);
  if (loadId === null) {
    throw new Error("The topic list must be drawn inside a TopicsLoad");
  }
  return current(listed, loadId);
}

/**
 * Takes 新規トピック out of the header while `hidden`: an empty list has an
 * invitation of its own.
 */
export function useHiddenCreateButton(hidden: boolean): void {
  const { hideButton } = useTopicsBoard();
  useLayoutEffect(() => {
    if (!hidden) return;
    hideButton(true);
    return () => hideButton(false);
  }, [hidden, hideButton]);
}

/** The load the list under it came from. */
export const TopicsLoad = LoadContext.Provider;

/**
 * `Deferred` for the list, with the load it is of: while a new one is on its
 * way the last list stays, and so does that list's own `loadId`.
 */
export function LoadedTopics({
  promise,
  loadId,
}: Readonly<{ promise: Promise<ReactNode>; loadId: number }>) {
  const load = useDeferredValue(
    useMemo(() => ({ promise, loadId }), [promise, loadId]),
  );
  const list = use(load.promise);
  return <TopicsLoad value={load.loadId}>{list}</TopicsLoad>;
}

/**
 * P-06 around its list: the header, the sheets and the delete, and the one
 * record of what they changed. All of it stands outside the list's boundary,
 * because the list comes and goes with its first load — it waits, fails and is
 * drawn anew by 再試行 — and neither a draft, a delete on its way nor a change
 * already made may go with it.
 *
 * `loadId` is when the route's current load began, by the browser's clock; the
 * first one a visit sees comes from the server or the cache, and is older than
 * anything done here whatever it says.
 */
export function TopicsBoard({
  loadId,
  children,
}: Readonly<{ loadId: number; children: ReactNode }>) {
  const router = useRouter();
  const toast = useToast();
  const create = useServerFn(createTopicFn);
  const update = useServerFn(updateTopicFn);
  const trash = useServerFn(trashTopicFn);
  const [firstLoad] = useState(loadId);
  const [confirmed, setConfirmed] = useState<readonly TopicChange[]>([]);
  const [changes, removeShown] = useOptimistic(
    confirmed,
    (known, topicId: string): readonly TopicChange[] => [
      ...known,
      { kind: "removed", at: Number.POSITIVE_INFINITY, topicId },
    ],
  );
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<TopicWithDocumentsView | null>(null);
  const [deleteFailure, setDeleteFailure] = useState<DeleteFailure | null>(
    null,
  );
  const [deleting, startDelete] = useTransition();
  const [buttonHidden, hideButton] = useState(false);

  const settle = (change: TopicChange) => {
    setConfirmed((known) => [...known, change]);
    // Left before the answer came, the list waits in the cache as it was, and
    // would be shown so on the way back until its reload arrives.
    router.clearCache({ filter: ({ routeId }) => routeId === "/_app/topics" });
    // Not waited for: the list is right without it, and a transition that
    // waits for the router holds the router's own updates back.
    void router.invalidate();
  };

  const createTopic = async (draft: TopicDraft) => {
    const topic = readServerFnResult(
      await create({ data: draft }),
      isTopicResult,
      "createTopicFn",
    );
    setSheet(null);
    toast("トピックを作成しました");
    settle({
      kind: "created",
      at: Date.now(),
      topic: { ...topic, documents: [] },
    });
  };

  const updateTopic = async (
    { id: topicId, documents }: TopicWithDocumentsView,
    draft: TopicDraft,
  ) => {
    const topic = readServerFnResult(
      await update({ data: { topicId, ...draft } }),
      isTopicResult,
      "updateTopicFn",
    );
    setSheet(null);
    toast("変更を保存しました");
    settle({ kind: "edited", at: Date.now(), topic: { ...topic, documents } });
  };

  const runDelete = ({ id: topicId }: TopicWithDocumentsView) => {
    setDeleteFailure(null);
    startDelete(async () => {
      removeShown(topicId);
      try {
        readServerFnResult(
          await trash({ data: { topicId } }),
          isTrashTopicResult,
          "trashTopicFn",
        );
      } catch (failure) {
        setDeleteTarget(null);
        setDeleteFailure({
          topicId,
          message: displayFailure(failure, "トピックを削除できませんでした。"),
        });
        return;
      }
      setDeleteTarget(null);
      toast(TOPIC_TRASHED_MESSAGE);
      settle({ kind: "removed", at: Date.now(), topicId });
    });
  };

  const openCreate = () => setSheet({ kind: "create" });
  return (
    <BoardContext.Provider
      value={{
        current: (listed, listLoadId) =>
          withChanges(
            listed,
            listLoadId === firstLoad ? Number.NEGATIVE_INFINITY : listLoadId,
            changes,
          ),
        openCreate,
        openEdit: (topic) => setSheet({ kind: "edit", topic }),
        askDelete: setDeleteTarget,
        retryDelete: runDelete,
        deleting,
        deleteFailure,
        hideButton,
      }}
    >
      <TopicsHeader
        create={buttonHidden ? "hidden" : { onPress: openCreate }}
      />
      {children}
      {sheet === null ? null : sheet.kind === "create" ? (
        <TopicSheet
          title="トピックを作成"
          submitLabel="作成する"
          pendingLabel="作成中…"
          whatFailed="作成できませんでした。"
          onSubmit={createTopic}
          onClose={() => setSheet(null)}
        />
      ) : (
        <TopicSheet
          title="トピックを編集"
          initial={sheet.topic}
          submitLabel="保存"
          pendingLabel="保存中…"
          whatFailed="保存できませんでした。"
          onSubmit={(draft) => updateTopic(sheet.topic, draft)}
          onClose={() => setSheet(null)}
        />
      )}
      <TrashTopicDialog
        topic={
          deleteTarget === null
            ? null
            : {
                name: deleteTarget.name,
                documentCount: deleteTarget.documents.length,
              }
        }
        pending={deleting}
        onConfirm={() => {
          if (deleteTarget !== null) runDelete(deleteTarget);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </BoardContext.Provider>
  );
}

/**
 * The controls of P-06's header. `waiting` draws 新規トピック without an answer
 * to a press, for the route's pending screen: it is replaced as a whole when
 * the route is ready, and a sheet opened from it would go with it.
 */
export function TopicsHeader({
  create,
}: Readonly<{
  create: "waiting" | "hidden" | Readonly<{ onPress: () => void }>;
}>) {
  const press =
    typeof create === "string"
      ? { "aria-disabled": true }
      : { onClick: create.onPress };
  return (
    <HeaderActions>
      <span className="flex lg:hidden">
        <IconButtonLink
          to="/search"
          icon="search"
          label="検索"
          placement="round"
        />
      </span>
      {create === "hidden" ? null : (
        <>
          <span className="flex h-action lg:hidden">
            <Button variant="chip" {...press}>
              新規トピック
            </Button>
          </span>
          <span className="hidden lg:flex">
            <IconButton
              icon="plus"
              label="新規トピック"
              placement="round"
              {...press}
            />
          </span>
        </>
      )}
    </HeaderActions>
  );
}
