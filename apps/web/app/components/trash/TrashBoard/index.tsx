"use client";

import type {
  TrashItemView,
  TrashListView,
} from "@repo/core/application/trash/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useLoadedAt } from "@/components/ui/Loaded";
import { LoadMore } from "@/components/ui/LoadMore";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToast } from "@/components/ui/Toast";
import { displayFailure, toDisplayError } from "@/presentation/errorDisplay";
import { type MadeHere, useMadeHere } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import {
  emptyTrashFn,
  hardDeleteTrashItemFn,
  listTrashFn,
  restoreDocumentFn,
  restoreMemoFn,
  restoreTopicFn,
} from "../actions";
import {
  currentTrash,
  isBehind,
  keyOf,
  type TrashChange,
  type TrashPage,
} from "../changes";
import {
  type RestoreDestination,
  RestoreDestinationSheet,
} from "../RestoreDestinationSheet";
import { RetentionRail } from "../RetentionRail";
import {
  isEmptyTrashResult,
  isHardDeleteResult,
  isRestoreDocumentResult,
  isRestoreMemoResult,
  isRestoreTopicResult,
  isTrashList,
} from "../schema";
import { TrashRow, titleOf } from "../TrashRow";

type DocumentItem = Extract<TrashItemView, { kind: "document" }>;

const MADE: MadeHere<readonly TrashChange[]> = { initial: [] };

type Pages = readonly [TrashPage, ...TrashPage[]];

type Failure = Readonly<{ message: ReactNode; retry: () => void }>;

/** What stands above the list: a failure no row is there to carry. */
type Notice = Failure &
  Readonly<{
    /** How many an emptying left behind. */
    left?: number;
  }>;

type OpenDialog =
  | Readonly<{ kind: "restoreSet"; item: DocumentItem; topicName: string }>
  | Readonly<{ kind: "destination"; item: DocumentItem }>
  | Readonly<{ kind: "hardDelete"; item: TrashItemView }>
  | Readonly<{ kind: "empty" }>;

type RowAction = "復元" | "削除";

const WHAT_FAILED = {
  復元: "復元できませんでした。",
  削除: "完全に削除できませんでした。",
} as const satisfies Record<RowAction, string>;

const RESTORED = "元の位置に復元しました";
const FOREVER = "履歴も含めて完全に削除します。元に戻せません。";

/** The topic whose set the item is of: deleted together, brought back together. */
function setOf(item: TrashItemView): string | null {
  switch (item.kind) {
    case "memo":
      return null;
    case "topic":
      return item.id;
    case "document":
      return item.deletedWithTopic ? item.topicId : null;
  }
}

/** What 「完全に削除」 will erase, by name and count. */
function hardDeleteDescription(item: TrashItemView): string {
  if (item.kind === "memo") return `このメモを${FOREVER}`;
  const count = item.kind === "topic" ? item.setDocumentIds.length : 0;
  return count === 0
    ? `「${titleOf(item)}」を、${FOREVER}`
    : `「${titleOf(item)}」と、その中のドキュメント${count}件を、${FOREVER}`;
}

/** The item left the trash without this screen: erased, expired or restored. */
function isVanished(error: unknown): boolean {
  return toDisplayError(error).kind === "notFound";
}

/**
 * P-12, the owner of the list. A row being acted on keeps its place without
 * its actions and says what is in flight where its days left stood; it leaves
 * when that is done, or shows the failure and a retry under itself. What no
 * row can carry stands above the list, and a success is a toast.
 */
export function TrashBoard({ initial }: { initial: TrashListView }) {
  const router = useRouter();
  const toast = useToast();
  const restoreMemo = useServerFn(restoreMemoFn);
  const restoreDocument = useServerFn(restoreDocumentFn);
  const restoreTopic = useServerFn(restoreTopicFn);
  const hardDelete = useServerFn(hardDeleteTrashItemFn);
  const empty = useServerFn(emptyTrashFn);
  const listMore = useServerFn(listTrashFn);

  const loadedAt = useLoadedAt();
  // Laid over every page that was asked for before the change.
  const [changes, setChanges] = useMadeHere(MADE);
  // Every page, once more than the loader's own was read here.
  const [read, setRead] = useState<Pages | null>(null);
  // `router.invalidate()` hands in a fresh page: the local view re-bases on it.
  const [seed, setSeed] = useState(initial);
  // The first page the next ones follow on.
  const base = useRef(initial);
  const latest = useRef(changes);
  useEffect(() => {
    base.current = initial;
    latest.current = changes;
  }, [initial, changes]);
  if (seed !== initial) {
    setSeed(initial);
    setRead(null);
  }
  // Row key → what is in flight on it, and what failed on it.
  const [busy, setBusy] = useState<ReadonlyMap<string, RowAction>>(new Map());
  const [failures, setFailures] = useState<ReadonlyMap<string, Failure>>(
    new Map(),
  );
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const section = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const pages = read ?? ([{ list: initial, loadedAt }] as const);
  const last = pages.at(-1) ?? pages[0];
  const { page } = last.list;
  const { items, totalCount } = currentTrash(pages, changes);
  // The next page is counted from the start of the trash as it is now, so what
  // has left since these were read would be missing between them.
  const behind = pages.some((one) => isBehind(one, changes));
  const hasMore =
    items.length < totalCount &&
    (behind || page * initial.limit < last.list.totalCount);

  // The control that was pressed goes away with its row; the focus it leaves
  // behind goes to the list rather than to the top of the page.
  const acted = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the row goes with `changes`.
  useEffect(() => {
    if (dialog !== null) acted.current = true;
    else if (acted.current && document.activeElement === document.body) {
      section.current?.focus({ preventScroll: true });
    }
  }, [dialog, changes]);

  const settle = () => router.invalidate();

  /** For the retries above the list, which leave with what they stood in. */
  const focusList = () => section.current?.focus({ preventScroll: true });

  /** Takes out what left with `item`, which may have more than is listed. */
  const drop = (
    item: TrashItemView,
    keys: readonly string[],
    foundGone = false,
  ) => {
    const known = new Map(items.map((row) => [keyOf(row), row.trashedAt]));
    const trashedAt = new Map(
      keys.map((key) => [key, (known.get(key) ?? item.trashedAt).getTime()]),
    );
    // A topic that is brought back or erased is one the answer is about.
    const confirmed = new Set(
      foundGone
        ? []
        : keys.filter((key) => key === keyOf(item) || key.startsWith("topic:")),
    );
    acted.current = true;
    setChanges((done) => [
      ...done,
      { kind: "removed", at: Date.now(), trashedAt, confirmed },
    ]);
    // The counts it told are no longer the list's.
    setNotice(null);
  };

  // The answer is the same for a restored item and an erased one.
  const vanished = (item: TrashItemView) => {
    drop(item, [keyOf(item)], true);
    setNotice({
      message: "項目は別の画面で復元されたか、完全に削除されました。",
      retry: () => {
        focusList();
        setNotice(null);
        void settle();
      },
    });
    void settle();
  };

  const without = <T,>(map: ReadonlyMap<string, T>, key: string) =>
    new Map([...map].filter(([other]) => other !== key));

  /** Runs one row action; `run` answers with the rows it took out of the trash. */
  const act = async (
    item: TrashItemView,
    action: RowAction,
    success: string,
    run: () => Promise<readonly string[]>,
  ) => {
    const key = keyOf(item);
    setFailures((current) => without(current, key));
    setBusy((current) => new Map([...current, [key, action]]));
    try {
      const gone = await run();
      if (gone.length === 0) return;
      drop(item, gone);
      toast(success);
      void settle();
    } catch (error) {
      if (isVanished(error)) {
        vanished(item);
        return;
      }
      setFailures(
        (current) =>
          new Map([
            ...current,
            [
              key,
              {
                message: displayFailure(error, WHAT_FAILED[action]),
                retry: () => void act(item, action, success, run),
              },
            ],
          ]),
      );
    } finally {
      setBusy((current) => without(current, key));
    }
  };

  /** The item's own key, with those of the set that leaves the trash with it. */
  const withSet = (item: TrashItemView, topicId: string | null) => {
    const keys = [keyOf(item)];
    if (topicId === null) return keys;
    keys.push(keyOf({ kind: "topic", id: topicId }));
    for (const other of items) {
      if (setOf(other) !== topicId) continue;
      keys.push(keyOf(other));
      if (other.kind !== "topic") continue;
      for (const id of other.setDocumentIds) {
        keys.push(keyOf({ kind: "document", id }));
      }
    }
    return keys;
  };

  /**
   * Asks for the document back. The server judges its topic's state at that
   * moment, whatever this screen was told before, so each answer may lead to
   * another question; then nothing has left the trash yet.
   */
  const requestDocument = async (
    item: DocumentItem,
    options: Readonly<{
      confirmSetRestore?: true;
      destination?: RestoreDestination;
    }>,
  ): Promise<readonly string[]> => {
    const input = { data: { documentId: item.id, ...options } };
    const answer = readServerFnResult(
      // A topic may have been named for it in the sheet.
      await (options.destination === undefined
        ? restoreDocument(input)
        : stayingHere(restoreDocumentFn(input))),
      isRestoreDocumentResult,
      "restoreDocumentFn",
    );
    switch (answer.result) {
      case "restored":
        return options.destination === undefined
          ? withSet(item, answer.restoredTopicId)
          : [keyOf(item)];
      case "setRestoreConfirmationRequired":
        setDialog({ kind: "restoreSet", item, topicName: answer.topicName });
        return [];
      case "destinationSelectionRequired":
        setDialog({ kind: "destination", item });
        return [];
    }
  };

  const restore = (item: TrashItemView) =>
    act(item, "復元", RESTORED, async () => {
      switch (item.kind) {
        case "memo":
          readServerFnResult(
            await restoreMemo({ data: { memoId: item.id } }),
            isRestoreMemoResult,
            "restoreMemoFn",
          );
          return withSet(item, null);
        case "topic":
          readServerFnResult(
            await restoreTopic({ data: { topicId: item.id } }),
            isRestoreTopicResult,
            "restoreTopicFn",
          );
          return withSet(item, item.id);
        case "document":
          return requestDocument(item, {});
      }
    });

  const restoreTo = async (
    item: DocumentItem,
    destination: RestoreDestination,
  ) => {
    try {
      const gone = await requestDocument(item, { destination });
      if (gone.length === 0) return;
      setDialog(null);
      drop(item, gone);
      toast("復元しました");
      void settle();
    } catch (error) {
      // The topic that was chosen may be gone as well: that one is the sheet's.
      if (
        !isVanished(error) ||
        toDisplayError(error).code === "TOPIC_NOT_FOUND"
      )
        throw error;
      setDialog(null);
      vanished(item);
    }
  };

  const erase = (item: TrashItemView) =>
    act(item, "削除", "完全に削除しました", async () => {
      readServerFnResult(
        await hardDelete({ data: { kind: item.kind, id: item.id } }),
        isHardDeleteResult,
        "hardDeleteTrashItemFn",
      );
      return withSet(item, item.kind === "topic" ? item.id : null);
    });

  const emptyAll = async () => {
    focusList();
    setNotice(null);
    setFailures(new Map());
    setEmptying(true);
    try {
      const { deletedCount, failedCount } = readServerFnResult(
        await empty({}),
        isEmptyTrashResult,
        "emptyTrashFn",
      );
      setChanges((done) => [
        ...done,
        {
          kind: "emptied",
          at: Date.now(),
          deleted: deletedCount,
          left: failedCount,
        },
      ]);
      if (failedCount === 0) {
        toast("ゴミ箱を空にしました");
      } else {
        if (deletedCount > 0) toast(`${deletedCount}件を完全に削除しました`);
        setNotice({
          // Each sentence keeps to a line of its own where both do not fit.
          message: (
            <>
              <span className="inline-block">
                {`${deletedCount + failedCount}件中${deletedCount}件を削除しました。`}
              </span>
              <span className="inline-block">
                {`残り${failedCount}件は削除できませんでした。`}
              </span>
            </>
          ),
          retry: () => void emptyAll(),
          left: failedCount,
        });
      }
      // Which ones are left only the list can tell.
      await settle();
    } catch (error) {
      setNotice({
        message: displayFailure(error, "ゴミ箱を空にできませんでした。"),
        retry: () => void emptyAll(),
      });
    } finally {
      setEmptying(false);
    }
  };

  const loadMore = async () => {
    setMore("loading");
    const load = async (page: number): Promise<TrashPage> => {
      const loadedAt = Date.now();
      const list = readServerFnResult(
        await listMore({ data: { page, limit: initial.limit } }),
        isTrashList,
        "listTrashFn",
      );
      return { list, loadedAt };
    };
    try {
      let next: Pages;
      let seen: readonly TrashChange[];
      do {
        seen = latest.current;
        next = pages.some((one) => isBehind(one, latest.current))
          ? await Promise.all([
              load(1),
              ...Array.from({ length: page }, (_, index) => load(index + 2)),
            ])
          : [...pages, await load(page + 1)];
        // The list was read anew meanwhile: this is not what follows on it.
        if (base.current !== initial) break;
        // Something left while it was read: once more, from the start.
      } while (latest.current !== seen);
      if (base.current === initial) setRead(next);
      setMore("idle");
    } catch {
      setMore("failed");
    }
  };

  const now = new Date();
  const busySets = new Set(
    items.filter((item) => busy.has(keyOf(item))).map(setOf),
  );
  const isEmpty = items.length === 0 && totalCount === 0;
  const acting = emptying || busy.size > 0;

  return (
    <section
      ref={section}
      aria-label="削除した項目"
      tabIndex={-1}
      className="flex flex-col gap-lg font-base outline-none"
    >
      <RetentionRail days={initial.retentionDays} />
      {notice === null ? null : (
        <InlineAlert retry={{ label: "再試行", onRetry: notice.retry }}>
          {notice.message}
        </InlineAlert>
      )}
      {isEmpty ? (
        <>
          <EmptyState
            title="ゴミ箱は空です"
            description={`削除した項目はここに${initial.retentionDays}日間残ります。`}
          />
          <div className="flex flex-col">
            <Button variant="primary" disabled>
              空にする
            </Button>
          </div>
        </>
      ) : (
        <>
          <SectionHeading
            action={
              <Button
                variant="text-sm"
                disabled={acting}
                onClick={() => setDialog({ kind: "empty" })}
              >
                {emptying ? "削除中…" : "空にする"}
              </Button>
            }
          >
            {notice?.left === undefined
              ? "削除した項目"
              : `残り ${notice.left}件`}
          </SectionHeading>
          <ul ref={list} className="flex flex-col gap-lg">
            {items.map((item) => {
              const key = keyOf(item);
              const failure = failures.get(key);
              const set = setOf(item);
              return (
                <TrashRow
                  key={key}
                  item={item}
                  now={now}
                  busy={busy.get(key) ?? null}
                  emptying={emptying}
                  disabled={set !== null && busySets.has(set)}
                  failure={
                    failure === undefined ? null : (
                      <InlineAlert
                        retry={{ label: "再試行", onRetry: failure.retry }}
                      >
                        {failure.message}
                      </InlineAlert>
                    )
                  }
                  onRestore={() => void restore(item)}
                  onDelete={() => setDialog({ kind: "hardDelete", item })}
                />
              );
            })}
          </ul>
          <LoadMore
            list={list}
            status={more === "idle" && !hasMore ? "done" : more}
            disabled={emptying}
            onLoad={() => void loadMore()}
          />
        </>
      )}
      <TrashDialogs
        dialog={dialog}
        totalCount={totalCount}
        onClose={() => setDialog(null)}
        onRestoreSet={(item) => {
          setDialog(null);
          void act(item, "復元", RESTORED, () =>
            requestDocument(item, { confirmSetRestore: true }),
          );
        }}
        onRestoreTo={restoreTo}
        onHardDelete={(item) => {
          setDialog(null);
          void erase(item);
        }}
        onEmpty={() => {
          setDialog(null);
          void emptyAll();
        }}
      />
    </section>
  );
}

function TrashDialogs({
  dialog,
  totalCount,
  onClose,
  onRestoreSet,
  onRestoreTo,
  onHardDelete,
  onEmpty,
}: Readonly<{
  dialog: OpenDialog | null;
  totalCount: number;
  onClose: () => void;
  onRestoreSet: (item: DocumentItem) => void;
  onRestoreTo: (
    item: DocumentItem,
    destination: RestoreDestination,
  ) => Promise<void>;
  onHardDelete: (item: TrashItemView) => void;
  onEmpty: () => void;
}>) {
  switch (dialog?.kind) {
    case undefined:
      return null;
    case "restoreSet":
      return (
        <ConfirmDialog
          open
          title="トピックも一緒に復元しますか？"
          description={`「${dialog.item.title}」を復元するには、元のトピック「${dialog.topicName}」も復元する必要があります。`}
          confirmLabel="一緒に復元"
          pendingLabel="復元中…"
          onConfirm={() => onRestoreSet(dialog.item)}
          onCancel={onClose}
        />
      );
    case "destination":
      return (
        <RestoreDestinationSheet
          onRestore={(destination) => onRestoreTo(dialog.item, destination)}
          onClose={onClose}
        />
      );
    case "hardDelete":
      return (
        <ConfirmDialog
          open
          title="完全に削除しますか？"
          description={hardDeleteDescription(dialog.item)}
          confirmLabel="完全に削除"
          pendingLabel="削除中…"
          onConfirm={() => onHardDelete(dialog.item)}
          onCancel={onClose}
        />
      );
    case "empty":
      return (
        <ConfirmDialog
          open
          title={`ゴミ箱の${totalCount}件を完全に削除しますか？`}
          description="履歴も削除され、元に戻せません。"
          confirmLabel="完全に削除"
          pendingLabel="削除中…"
          onConfirm={onEmpty}
          onCancel={onClose}
        />
      );
  }
}
