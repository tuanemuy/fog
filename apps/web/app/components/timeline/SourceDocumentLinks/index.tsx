import type { SourceDocumentView } from "@repo/core/application/memo/view";
import { Link } from "@tanstack/react-router";
import { Icon } from "@/components/ui/Icon";

/**
 * The documents made from a memo (S-TL-07, P-04). A document in the trash is
 * named beside 「削除済みのドキュメント」 and is not a link; a hard-deleted one
 * never reaches here (ADR-003).
 * Renders nothing for an empty trail.
 */
export function SourceDocumentLinks({
  documents,
}: {
  documents: readonly SourceDocumentView[];
}) {
  if (documents.length === 0) return null;
  return (
    <nav
      className="flex flex-wrap items-center gap-x-lg gap-y-xs font-base text-control font-medium text-muted"
      aria-label="このメモを元にしたドキュメント"
    >
      {documents.map((document) =>
        document.isTrashed ? (
          <span
            key={document.documentId}
            className="flex w-full items-center gap-sm"
          >
            <span className="flex min-w-[0] flex-1 items-center gap-xs text-body text-ink">
              <Icon name="jump" size="sm" />
              <span className="min-w-[0] wrap-anywhere">{document.title}</span>
            </span>
            <span className="shrink-0">削除済みのドキュメント</span>
          </span>
        ) : (
          <Link
            key={document.documentId}
            className="inline-flex min-h-line max-w-full items-center gap-xs rounded-md transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            to="/documents/$documentId"
            params={{ documentId: document.documentId }}
          >
            <Icon name="jump" size="sm" />
            <span className="min-w-[0] wrap-anywhere">{document.title}</span>
          </Link>
        ),
      )}
    </nav>
  );
}
