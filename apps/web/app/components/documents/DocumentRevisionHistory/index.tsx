"use client";

import type { DocumentRevisionMetaView } from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  TopicRail,
  type TopicRailProps,
} from "@/components/knowledge/TopicRail";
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
  topic: TopicRailProps["detail"];
  /** Ascending by `revisionNumber`; never empty. */
  revisions: readonly DocumentRevisionMetaView[];
}>;

/**
 * P-10: the document's name with the way back to its text, then its history
 * (`RevisionComparison`), each version with the reason for the change.
 */
export function DocumentRevisionHistory({
  documentId,
  title,
  topic,
  revisions,
}: DocumentRevisionHistoryProps) {
  const router = useRouter();
  const newest = revisions.at(-1);
  const fetchDiff = useServerFn(diffDocumentRevisionsFn);
  const rollback = useServerFn(rollbackDocumentFn);
  return (
    <div className="flex flex-1 flex-col gap-lg">
      <HistorySubject title={title}>
        <p className="text-meta text-muted wrap-anywhere">
          {`${topic.topic.name}　·　`}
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
      <TopicRail
        detail={topic}
        lastUpdate={
          newest === undefined ? null : { documentId, revision: newest }
        }
      />
    </div>
  );
}
