import { HistorySubjectMissing } from "@/components/memoHistory/HistorySubject";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { DocumentRevisionHistory } from "../DocumentRevisionHistory";

const loadRevisions = serverData(
  () => import("@repo/core/application/knowledge/listDocumentRevisions"),
  async (
    { container },
    { listDocumentRevisions },
    userId: string,
    documentId: string,
  ) => listDocumentRevisions({ container, input: { userId, documentId } }),
);

const loadDocument = serverData(
  () => import("@repo/core/application/knowledge/getDocument"),
  async ({ container }, { getDocument }, userId: string, documentId: string) =>
    getDocument({ container, input: { userId, documentId } }),
);

const loadTopic = serverData(
  () => import("@repo/core/application/knowledge/getTopic"),
  async ({ container }, { getTopic }, userId: string, topicId: string) =>
    getTopic({ container, input: { userId, topicId } }),
);

const loadTrashedDocument = serverData(
  () => import("@repo/core/application/trash/getTrashItem"),
  async ({ container }, { getTrashItem }, userId: string, id: string) =>
    getTrashItem({ container, input: { userId, kind: "document", id } }),
);

type OpenTopic = Readonly<{ topicId: string; name: string }>;

function isNotFound(error: unknown): boolean {
  return extractSerializedError(error).kind === "notFound";
}

async function loadHistory(userId: string, documentId: string) {
  const document = await loadDocument(userId, documentId);
  const [revisions, topic] = await Promise.all([
    loadRevisions(userId, documentId),
    loadTopic(userId, document.topicId),
  ]);
  return { document, topic, revisions: revisions.revisions };
}

/** The topic a deleted document came from, while that topic can still be opened. */
async function loadOpenTopic(
  userId: string,
  documentId: string,
): Promise<OpenTopic | null> {
  try {
    const item = await loadTrashedDocument(userId, documentId);
    return item.kind === "document" && item.topic.state === "live"
      ? { topicId: item.topicId, name: item.topic.name }
      : null;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

function DocumentHistoryNotFound({
  topic,
}: Readonly<{ topic: OpenTopic | null }>) {
  return (
    <HistorySubjectMissing title="ドキュメントが見つかりません">
      {topic === null ? (
        <ButtonLink variant="text-sm" to="/topics">
          トピック一覧へ →
        </ButtonLink>
      ) : (
        <ButtonLink
          variant="text-sm"
          to="/topics/$topicId"
          params={{ topicId: topic.topicId }}
        >
          {`「${topic.name}」へ →`}
        </ButtonLink>
      )}
    </HistorySubjectMissing>
  );
}

/**
 * The streamed leaf of `/documents/:id/history` (P-10). A deleted document
 * reads as absent, and guides on to its topic while that can be opened.
 */
export async function DocumentHistoryFeed({
  documentId,
}: {
  documentId: string;
}) {
  const loaded = await guardStreamedRender(async () => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    try {
      return {
        found: true,
        ...(await loadHistory(userId, documentId)),
      } as const;
    } catch (error) {
      if (!isNotFound(error)) throw error;
      return {
        found: false,
        topic: await loadOpenTopic(userId, documentId),
      } as const;
    }
  });
  if (!loaded.found) return <DocumentHistoryNotFound topic={loaded.topic} />;
  return (
    <DocumentRevisionHistory
      key={documentId}
      documentId={documentId}
      title={loaded.document.title}
      topic={loaded.topic}
      revisions={loaded.revisions}
    />
  );
}
