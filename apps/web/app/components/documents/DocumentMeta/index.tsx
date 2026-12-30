"use client";

import type { DocumentRevisionMetaView } from "@repo/core/application/knowledge/view";
import { actorLabel } from "@/components/timeline/actorLabel";
import { useToday } from "@/components/ui/Today";
import { formatDateTime } from "@/presentation/time";

/** When the document was last changed, and by whom. */
export function DocumentMeta({
  revision,
}: Readonly<{ revision: DocumentRevisionMetaView }>) {
  const today = useToday();
  return (
    <p className="text-meta font-regular text-muted wrap-anywhere">
      <time dateTime={revision.createdAt.toISOString()}>
        {formatDateTime(revision.createdAt, today)}
      </time>
      {`　·　${actorLabel(revision.actor)}`}
    </p>
  );
}
