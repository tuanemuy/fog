"use client";

import type {
  TopicListView,
  TopicWithDocumentsView,
} from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useId, useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ResultCard } from "@/components/ui/ResultCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { trashTopicFn, updateTopicFn } from "../actions";
import { isTopicResult, isTrashTopicResult } from "../schema";
import { TopicCard } from "../TopicCard";
import { useHiddenCreateButton, useTopicCreation } from "../TopicCreation";
import type { TopicDraft } from "../TopicForm";
import { TopicSheet } from "../TopicSheet";
import { TOPIC_TRASHED_MESSAGE, TrashTopicDialog } from "../TrashTopicDialog";

type DeleteFailure = Readonly<{ topicId: string; message: string }>;

/**
 * The loader's list with what was saved here since. For a topic in both the
 * higher `version` wins, so a refetch that does not carry the save yet cannot
 * undo it on the screen. A topic created here stays at the top, where its
 * author is looking for it, until the screen is left.
 */
function withSaved(
  listed: readonly TopicWithDocumentsView[],
  saved: readonly TopicWithDocumentsView[],
  created: readonly TopicWithDocumentsView[],
): readonly TopicWithDocumentsView[] {
  const createdIds = created.map((topic) => topic.id);
  const byId = new Map(
    [...created, ...listed].map((topic) => [topic.id, topic]),
  );
  for (const topic of [...created, ...saved]) {
    const known = byId.get(topic.id);
    if (known !== undefined && known.version < topic.version) {
      byId.set(topic.id, topic);
    }
  }
  return [
    ...createdIds.flatMap((id) => byId.get(id) ?? []),
    ...[...byId.values()].filter((topic) => !createdIds.includes(topic.id)),
  ];
}

/**
 * The list owner of P-06. A topic created around it (`TopicCreation`) joins
 * once the server has it; deleting runs here, because the card leaves at once
 * and comes back with the failure under it when it was refused.
 */
export function TopicList({ initial }: Readonly<{ initial: TopicListView }>) {
  const router = useRouter();
  const toast = useToast();
  const update = useServerFn(updateTopicFn);
  const trash = useServerFn(trashTopicFn);
  const activeId = useId();
  const doneId = useId();
  const doneListId = useId();
  const [editing, setEditing] = useState<TopicWithDocumentsView | null>(null);
  const [saved, setSaved] = useState<readonly TopicWithDocumentsView[]>([]);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [doneOpen, setDoneOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<TopicWithDocumentsView | null>(null);
  const [deleteFailure, setDeleteFailure] = useState<DeleteFailure | null>(
    null,
  );
  const [deleting, startDelete] = useTransition();

  const { created, openCreate } = useTopicCreation();
  const base = withSaved(initial.topics, saved, created).filter(
    (topic) => !removed.has(topic.id),
  );
  const [shown, removeShown] = useOptimistic(base, (current, id: string) =>
    current.filter((topic) => topic.id !== id),
  );
  useHiddenCreateButton(shown.length === 0);
  const active = shown.filter((topic) => topic.status === "active");
  const done = shown.filter((topic) => topic.status === "archived");

  // A deleted card takes the focus with it, and so does the alert its own
  // retry dismissed.
  const list = useFocusKept<HTMLDivElement>(deleting, deleteFailure);

  const updateTopic = async (
    { id: topicId, documents }: TopicWithDocumentsView,
    draft: TopicDraft,
  ) => {
    const topic = readServerFnResult(
      await update({ data: { topicId, ...draft } }),
      isTopicResult,
      "updateTopicFn",
    );
    setSaved((current) => [...current, { ...topic, documents }]);
    setEditing(null);
    toast("変更を保存しました");
    void router.invalidate();
  };

  const runDelete = (topic: TopicWithDocumentsView) => {
    setDeleteFailure(null);
    startDelete(async () => {
      removeShown(topic.id);
      try {
        readServerFnResult(
          await trash({ data: { topicId: topic.id } }),
          isTrashTopicResult,
          "trashTopicFn",
        );
        setRemoved((current) => new Set(current).add(topic.id));
        setDeleteTarget(null);
        toast(TOPIC_TRASHED_MESSAGE);
        // Not waited for: the list is right without it, and a transition that
        // waits for the router holds the router's own updates back.
        void router.invalidate();
      } catch (failure) {
        setDeleteTarget(null);
        setDeleteFailure({
          topicId: topic.id,
          message: displayFailure(failure, "トピックを削除できませんでした。"),
        });
      }
    });
  };

  const cards = (topics: readonly TopicWithDocumentsView[]) =>
    topics.map((topic) => (
      <li key={topic.id}>
        <TopicCard
          topic={topic}
          onEdit={setEditing}
          onDelete={setDeleteTarget}
          error={
            deleteFailure?.topicId === topic.id ? (
              <InlineAlert
                retry={{ label: "再試行", onRetry: () => runDelete(topic) }}
              >
                {deleteFailure.message}
              </InlineAlert>
            ) : undefined
          }
        />
      </li>
    ));

  return (
    <div
      ref={list}
      tabIndex={-1}
      className="flex flex-col gap-2xl pt-md font-base outline-none lg:pt-xs"
      aria-busy={deleting}
    >
      {shown.length === 0 ? (
        <ResultCard
          wide
          title="トピックはまだありません"
          description="最初のテーマを決めましょう。"
          action={
            <Button variant="primary-lg" onClick={openCreate}>
              トピックを作成
            </Button>
          }
        />
      ) : null}
      {active.length === 0 ? null : (
        <section aria-labelledby={activeId}>
          <SectionHeading id={activeId} mark="new">
            進行中
          </SectionHeading>
          <ul className="mt-md flex flex-col gap-md">{cards(active)}</ul>
        </section>
      )}
      {done.length === 0 ? null : (
        <section aria-labelledby={doneId} className="pt-xs">
          <SectionHeading
            id={doneId}
            mark="done"
            action={
              <Button
                variant="text-sm-muted"
                aria-label={`完了済みのトピックを${doneOpen ? "閉じる" : "開く"}`}
                aria-expanded={doneOpen}
                aria-controls={doneOpen ? doneListId : undefined}
                onClick={() => setDoneOpen((open) => !open)}
              >
                {doneOpen ? "閉じる" : "開く"}
              </Button>
            }
          >
            完了済み　{done.length}
          </SectionHeading>
          {doneOpen ? (
            <ul id={doneListId} className="mt-md flex flex-col gap-md">
              {cards(done)}
            </ul>
          ) : null}
        </section>
      )}
      {editing === null ? null : (
        <TopicSheet
          title="トピックを編集"
          initial={editing}
          submitLabel="保存"
          pendingLabel="保存中…"
          whatFailed="保存できませんでした。"
          onSubmit={(draft) => updateTopic(editing, draft)}
          onClose={() => setEditing(null)}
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
    </div>
  );
}
