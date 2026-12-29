"use client";

import type {
  DocumentRevisionMetaView,
  TopicDetailView,
} from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";
import { HistorySubject } from "@/components/memoHistory/HistorySubject";
import { RevisionComparison } from "@/components/memoHistory/RevisionComparison";
import { FormLink } from "@/components/ui/FormLink";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { diffDocumentRevisionsFn, rollbackDocumentFn } from "../actions";
import { isDocumentDiffResult, isRollbackDocumentResult } from "../schema";

export type DocumentRevisionHistoryProps = Readonly<{
  documentId: string;
  title: string;
  /** The topic the document belongs to, and what else is in it. */
  topic: Pick<TopicDetailView, "topic" | "documents" | "relatedMemos">;
  /** Ascending by `revisionNumber`; never empty. */
  revisions: readonly DocumentRevisionMetaView[];
}>;

/** How many of the topic's documents the rail offers beside the topic itself. */
const RAIL_DOCUMENTS = 5;

/**
 * P-10: the document's name with the way back to its text, then its history
 * (`RevisionComparison`), each version with the reason for the change.
 */
export function DocumentRevisionHistory({
  documentId,
  title,
  topic: { topic, documents, relatedMemos },
  revisions,
}: DocumentRevisionHistoryProps) {
  const router = useRouter();
  const fetchDiff = useServerFn(diffDocumentRevisionsFn);
  const rollback = useServerFn(rollbackDocumentFn);
  return (
    <div className="flex flex-1 flex-col gap-lg">
      <HistorySubject title={title}>
        <p className="text-meta text-muted wrap-anywhere">
          {`${topic.name}　·　`}
          <FormLink to="/documents/$documentId" params={{ documentId }}>
            ドキュメントへ →
          </FormLink>
        </p>
      </HistorySubject>
      <RevisionComparison
        revisions={revisions}
        loadDiff={async (base, target) =>
          readServerFnResult(
            await fetchDiff({
              data: {
                documentId,
                baseRevisionNumber: base,
                targetRevisionNumber: target,
              },
            }),
            isDocumentDiffResult,
            "diffDocumentRevisionsFn",
          )
        }
        rollback={async (revisionNumber) => {
          const { changed } = readServerFnResult(
            await rollback({ data: { documentId, revisionNumber } }),
            isRollbackDocumentResult,
            "rollbackDocumentFn",
          );
          if (!changed) return "unchanged";
          // The document screen is cached with the text from before.
          await router.invalidate();
          await router.navigate({
            to: "/documents/$documentId",
            params: { documentId },
          });
          return "rolledBack";
        }}
      />
      <Rail>
        <RailCard title="トピック">
          <RailLink to="/topics/$topicId" params={{ topicId: topic.id }}>
            {topic.name}
          </RailLink>
          {documents.slice(0, RAIL_DOCUMENTS).map((document) => (
            <RailLink
              key={document.id}
              to="/documents/$documentId"
              params={{ documentId: document.id }}
            >
              {document.title}
            </RailLink>
          ))}
          {relatedMemos.length === 0 ? null : (
            <RailLink to="/topics/$topicId" params={{ topicId: topic.id }}>
              関連メモ
            </RailLink>
          )}
        </RailCard>
      </Rail>
    </div>
  );
}
