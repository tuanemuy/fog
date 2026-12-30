import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { type SearchOutcome, SearchResults } from "../SearchResults";
import { SEARCH_PAGE_LIMIT } from "../schema";
import type { SearchPageSearch } from "../search";

const loadTopics = serverData(
  () => import("@repo/core/application/knowledge/listTopics"),
  async ({ container }, { listTopics }, userId: string) =>
    listTopics({ container, input: { userId, includeArchived: true } }),
);

const loadFirstPage = serverData(
  () => import("@repo/core/application/search/search"),
  async (
    { container },
    { search },
    userId: string,
    keyword: string,
    topicId: string | null,
  ) =>
    search({
      container,
      input: {
        userId,
        keyword,
        topicId,
        cursor: null,
        limit: SEARCH_PAGE_LIMIT,
      },
    }),
);

/**
 * The streamed leaf of `/search`: the topics to narrow to (as they are when
 * the search runs, completed ones included) and, when there is a keyword, the
 * first page. A scope whose topic is gone becomes the 「見つからない」 state
 * rather than an empty list (`spec/pages/index.md` P-11).
 */
export async function SearchFeed({ search }: { search: SearchPageSearch }) {
  const { topics, outcome } = await guardStreamedRender(async () => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const [list, outcome] = await Promise.all([
      loadTopics(userId),
      firstPage(userId, search),
    ]);
    return { topics: list.topics, outcome };
  });
  return (
    <SearchResults
      topics={topics.map((topic) => ({
        id: topic.id,
        name: topic.name,
        archived: topic.status === "archived",
      }))}
      search={search}
      outcome={outcome}
    />
  );
}

async function firstPage(
  userId: string,
  { q, topic }: SearchPageSearch,
): Promise<SearchOutcome> {
  if (q === undefined) return { kind: "idle" };
  try {
    const page = await loadFirstPage(userId, q, topic ?? null);
    return { kind: "results", keyword: q, page };
  } catch (error) {
    const serialized = extractSerializedError(error);
    if (
      serialized.kind === "notFound" &&
      serialized.code === "TOPIC_NOT_FOUND"
    ) {
      return { kind: "topicMissing" };
    }
    throw error;
  }
}
