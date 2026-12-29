import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";
import { Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/Card";

const SHOWN = 3;

export type RecentDocument = Readonly<{
  id: string;
  title: string;
  topicName: string;
}>;

/** The documents touched last, across every topic. */
export function recentDocumentsOf(
  topics: readonly TopicWithDocumentsView[],
): readonly RecentDocument[] {
  return topics
    .flatMap((topic) =>
      topic.documents.map((document) => ({ document, topicName: topic.name })),
    )
    .sort(
      (a, b) => b.document.updatedAt.getTime() - a.document.updatedAt.getTime(),
    )
    .slice(0, SHOWN)
    .map(({ document: { id, title }, topicName }) => ({
      id,
      title,
      topicName,
    }));
}

/** The rail's 「最近のドキュメント」; nothing without a document. */
export function RecentDocuments({
  documents,
}: Readonly<{ documents: readonly RecentDocument[] }>) {
  if (documents.length === 0) return null;
  return (
    <Card>
      <h2 className="text-label font-medium">最近のドキュメント</h2>
      <ul className="mt-lg flex flex-col gap-lg">
        {documents.map((document) => (
          <li key={document.id}>
            <Link
              to="/documents/$documentId"
              params={{ documentId: document.id }}
              className="block rounded-sm wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="block text-body font-medium">
                {document.title}
              </span>
              <span className="mt-xs block text-meta font-regular text-muted">
                {document.topicName}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
