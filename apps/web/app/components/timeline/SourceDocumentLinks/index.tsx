import type { SourceDocumentView } from "@repo/core/application/memo/view";
import { Link } from "@tanstack/react-router";
import { Icon } from "@/components/ui/Icon";

const ENTRY_CLASS =
  "inline-flex items-center gap-xs rounded-sm font-base text-control font-medium text-muted";

/**
 * The documents made from a memo (S-TL-07, P-04). A document in the trash is
 * shown but not navigable; a hard-deleted one never reaches here (ADR-003).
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
      className="mt-sm flex flex-wrap items-center gap-x-lg gap-y-xs"
      aria-label="このメモを元にしたドキュメント"
    >
      {documents.map((document) =>
        document.isTrashed ? (
          <span
            key={document.documentId}
            className={ENTRY_CLASS}
            aria-disabled="true"
          >
            削除済みのドキュメント
          </span>
        ) : (
          <Link
            key={document.documentId}
            className={`${ENTRY_CLASS} transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}
            to="/documents/$documentId"
            params={{ documentId: document.documentId }}
          >
            <Icon name="jump" size="sm" />
            {document.title}
          </Link>
        ),
      )}
    </nav>
  );
}
