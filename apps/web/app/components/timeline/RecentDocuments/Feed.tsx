import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { RecentDocuments, recentDocumentsOf } from ".";

const loadRecentDocuments = serverData(
  () => import("@repo/core/application/knowledge/listTopics"),
  async ({ container }, { listTopics }, userId: string) => {
    const { topics } = await listTopics({
      container,
      input: { userId, includeArchived: true },
    });
    return recentDocumentsOf(topics);
  },
);

/**
 * The streamed 「最近のドキュメント」. It is a shortcut beside the timeline,
 * whose own feed carries the session guard, so any failure here only leaves
 * the card out. The guard has already logged it.
 */
export async function RecentDocumentsFeed() {
  try {
    const documents = await guardStreamedRender(async () => {
      const { requireUserId } = await import("@/presentation/currentUser");
      return loadRecentDocuments(await requireUserId());
    });
    return <RecentDocuments documents={documents} />;
  } catch {
    return null;
  }
}
