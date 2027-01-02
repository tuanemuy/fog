"use client";

import type {
  TopicListView,
  TopicWithDocumentsView,
} from "@repo/core/application/knowledge/view";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ResultCard } from "@/components/ui/ResultCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { TopicCard } from "../TopicCard";
import {
  useCurrentTopics,
  useHiddenCreateButton,
  useTopicsBoard,
} from "../TopicsBoard";

/**
 * The list of P-06, as one load answered it. It holds nothing that has to
 * outlive that load: what was changed since, and the way to change more, are
 * the `TopicsBoard`'s around it.
 */
export function TopicList({ initial }: Readonly<{ initial: TopicListView }>) {
  const {
    openCreate,
    openEdit,
    askDelete,
    retryDelete,
    deleting,
    deleteFailure,
  } = useTopicsBoard();
  const activeId = useId();
  const doneId = useId();
  const doneListId = useId();
  const [doneOpen, setDoneOpen] = useState(false);

  const shown = useCurrentTopics(initial.topics);
  useHiddenCreateButton(shown.length === 0);
  const active = shown.filter((topic) => topic.status === "active");
  const done = shown.filter((topic) => topic.status === "archived");

  // A deleted card takes the focus with it, and so does the alert its own
  // retry dismissed.
  const list = useFocusKept<HTMLDivElement>(deleting, deleteFailure);

  const cards = (topics: readonly TopicWithDocumentsView[]) =>
    topics.map((topic) => (
      <li key={topic.id}>
        <TopicCard
          topic={topic}
          onEdit={openEdit}
          onDelete={askDelete}
          error={
            deleteFailure?.topicId === topic.id ? (
              <InlineAlert
                retry={{ label: "再試行", onRetry: () => retryDelete(topic) }}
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
          description="ドキュメントをまとめる場所です。"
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
    </div>
  );
}
