import { KnowledgeNotFound } from "@/components/knowledge/KnowledgeNotFound";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { TopicDetail } from "../TopicDetail";
import { WithoutRail } from "../WithoutRail";

const loadTopic = serverData(
  () => import("@repo/core/application/knowledge/getTopic"),
  async ({ container }, { getTopic }, userId: string, topicId: string) =>
    getTopic({ container, input: { userId, topicId } }),
);

/** The streamed leaf of `/topics/:id` (P-07); absence is a state of the screen. */
export async function TopicDetailFeed({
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
          <WithoutRail />
          <ScreenHeader title="トピック" back="/topics" />
          <KnowledgeNotFound subject="トピック" />
        </>
      );
    }
    throw error;
  }
  return <TopicDetail key={detail.topic.id} detail={detail} />;
}
