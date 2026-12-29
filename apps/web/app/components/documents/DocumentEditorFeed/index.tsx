import { KnowledgeNotFound } from "@/components/knowledge/KnowledgeNotFound";
import { TopicRail } from "@/components/knowledge/TopicRail";
import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { DocumentEditor } from "../DocumentEditor";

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

/** The streamed leaf of `/documents/:id/edit` (P-09, edit mode). */
export async function DocumentEditorFeed({
  documentId,
}: Readonly<{ documentId: string }>) {
  let data: Awaited<ReturnType<typeof loadPage>>;
  try {
    data = await guardStreamedRender(async () => {
      const { requireUserId } = await import("@/presentation/currentUser");
      return loadPage(await requireUserId(), documentId);
    });
  } catch (error) {
    if (extractSerializedError(error).kind === "notFound") {
      return <KnowledgeNotFound subject="ドキュメント" />;
    }
    throw error;
  }
  const { document, topic } = data;
  return (
    <>
      <DocumentEditor
        key={document.id}
        document={document}
        topicName={topic.topic.name}
      />
      <TopicRail
        detail={topic}
        lastUpdate={{
          documentId: document.id,
          revision: document.lastRevision,
        }}
      />
    </>
  );
}

async function loadPage(userId: string, documentId: string) {
  const document = await loadDocument(userId, documentId);
  return { document, topic: await loadTopic(userId, document.topicId) };
}
