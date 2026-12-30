"use client";

import type { TopicDetailDocumentView } from "@repo/core/application/knowledge/view";
import { ButtonLink } from "@/components/ui/ButtonLink";
import {
  CARD_META_CLASS,
  CARD_TITLE_CLASS,
  CardLink,
} from "@/components/ui/Card";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToday } from "@/components/ui/Today";
import { formatDateTime } from "@/presentation/time";

const HEADING_ID = "topic-documents";
const CREATE_LABEL = "ドキュメントを作成";

/**
 * P-07's documents, last updated first as `getTopic` answers them. There is one
 * way to start a document at a time: the ＋ beside the heading, or the button
 * under the sentence that stands in for an empty list.
 */
export function TopicDocuments({
  topicId,
  documents,
}: Readonly<{
  topicId: string;
  documents: readonly TopicDetailDocumentView[];
}>) {
  const today = useToday();
  const empty = documents.length === 0;
  return (
    <section aria-labelledby={HEADING_ID} className="pt-xs">
      <div
        className={`flex flex-col justify-center lg:max-w-auth ${empty ? "" : "min-h-action"}`}
      >
        <SectionHeading
          id={HEADING_ID}
          action={
            empty ? undefined : (
              <IconButtonLink
                to="/topics/$topicId/documents/new"
                params={{ topicId }}
                icon="plus"
                label={CREATE_LABEL}
                placement="round"
              />
            )
          }
        >
          ドキュメント
        </SectionHeading>
      </div>
      {empty ? (
        <div className="mt-lg flex flex-col gap-lg font-base">
          <p className="text-meta font-regular text-muted">
            このトピックにはまだドキュメントがありません。
          </p>
          <ButtonLink
            variant="secondary"
            to="/topics/$topicId/documents/new"
            params={{ topicId }}
          >
            {CREATE_LABEL}
          </ButtonLink>
        </div>
      ) : (
        <ul className="mt-lg flex flex-col gap-lg">
          {documents.map((document) => (
            <li key={document.id}>
              <CardLink
                to="/documents/$documentId"
                params={{ documentId: document.id }}
              >
                <span className={CARD_TITLE_CLASS}>{document.title}</span>
                <span className={CARD_META_CLASS}>
                  <time dateTime={document.updatedAt.toISOString()}>
                    {formatDateTime(document.updatedAt, today)}
                  </time>
                  {`　·　元になったメモ ${document.sourceMemoCount}件`}
                </span>
              </CardLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
