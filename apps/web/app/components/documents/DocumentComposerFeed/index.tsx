import { KnowledgeNotFound } from "@/components/knowledge/KnowledgeNotFound";
import { TopicRail } from "@/components/knowledge/TopicRail";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { DocumentComposer, NEW_DOCUMENT_TITLE } from "../DocumentComposer";

const loadTopic = serverData(
  () => import("@repo/core/application/knowledge/getTopic"),
  async ({ container }, { getTopic }, userId: string, topicId: string) =>
    getTopic({ container, input: { userId, topicId } }),
);

/**
 * The streamed leaf of `/topics/:id/documents/new` (P-09, create mode). Reading
 * the topic is also the check that it exists outside the trash.
 */
export async function DocumentComposerFeed({
  topicId,
}: Readonly<{ topicId: string }>) {
  let detail: Awaited<ReturnType<typeof loadTopic>>;
  try {
    detail = await guardStreamedRender(async () => {
      const { requireUserId } = await import("@/presentation/currentUser");
      return loadTopic(await requireUserId(), topicId);
    });
  } catch (error) {
    if (extractSerializedError(error).kind === "notFound") {
      return (
        <>
          <ScreenHeader title={NEW_DOCUMENT_TITLE} back="/topics" />
          <KnowledgeNotFound subject="作成先トピック" />
        </>
      );
    }
    throw error;
  }
  const { topic } = detail;
  return (
    <>
      <DocumentComposer
        key={topic.id}
        topicId={topic.id}
        topicName={topic.name}
      />
      <TopicRail detail={detail} lastUpdate={detail.lastUpdate} />
    </>
  );
}
