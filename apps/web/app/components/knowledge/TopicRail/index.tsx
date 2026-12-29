"use client";

import type {
  TopicDetailView,
  TopicLastUpdateView,
} from "@repo/core/application/knowledge/view";
import { RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";
import { actorLabel } from "@/components/timeline/MemoEntry";
import { RELATED_MEMOS_ID } from "@/components/topics/RelatedMemos";
import { Card } from "@/components/ui/Card";
import { FormLink } from "@/components/ui/FormLink";
import { useToday } from "@/components/ui/Today";
import { formatPostedAt } from "@/presentation/time";

export type TopicRailProps = Readonly<{
  detail: Omit<TopicDetailView, "lastUpdate">;
  /** The change to name: the open document's own, or the topic's newest. */
  lastUpdate: TopicLastUpdateView | null;
}>;

/**
 * The right column of P-07, P-08 and P-09: the topic with everything under it,
 * and the last change with the way to its history.
 */
export function TopicRail({ detail, lastUpdate }: TopicRailProps) {
  const today = useToday();
  const { topic, documents, relatedMemos } = detail;
  return (
    <Rail>
      <RailCard title="トピック">
        <RailLink to="/topics/$topicId" params={{ topicId: topic.id }}>
          {topic.name}
        </RailLink>
        {documents.map((document) => (
          <RailLink
            key={document.id}
            to="/documents/$documentId"
            params={{ documentId: document.id }}
          >
            {document.title}
          </RailLink>
        ))}
        {relatedMemos.length === 0 ? null : (
          <RailLink
            to="/topics/$topicId"
            params={{ topicId: topic.id }}
            hash={RELATED_MEMOS_ID}
          >
            関連メモ
          </RailLink>
        )}
      </RailCard>
      {lastUpdate === null ? null : (
        <Card>
          <h2 className="text-label font-medium">最近の更新</h2>
          <p className="mt-md text-body font-medium text-muted wrap-anywhere">
            {`${formatPostedAt(lastUpdate.revision.createdAt, today)} · ${actorLabel(lastUpdate.revision.actor)}`}
          </p>
          <p className="mt-md text-control">
            <FormLink
              to="/documents/$documentId/history"
              params={{ documentId: lastUpdate.documentId }}
            >
              変更履歴を見る <span aria-hidden="true">→</span>
            </FormLink>
          </p>
        </Card>
      )}
    </Rail>
  );
}
