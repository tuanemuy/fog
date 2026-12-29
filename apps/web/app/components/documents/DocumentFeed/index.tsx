import { Link } from "@tanstack/react-router";
import { KnowledgeNotFound } from "@/components/knowledge/KnowledgeNotFound";
import { TopicRail } from "@/components/knowledge/TopicRail";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Icon } from "@/components/ui/Icon";
import { Markdown } from "@/components/ui/Markdown";
import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { DocumentActions } from "../DocumentActions";
import { DocumentMeta } from "../DocumentMeta";
import { SourceMemos } from "../SourceMemos";

const TITLE_ID = "document-title";

const loadDocument = serverData(
  () => import("@repo/core/application/knowledge/getDocument"),
  async ({ container }, { getDocument }, userId: string, documentId: string) =>
    getDocument({ container, input: { userId, documentId } }),
);

const loadSources = serverData(
  () => import("@repo/core/application/knowledge/listDocumentSourceMemos"),
  async (
    { container },
    { listDocumentSourceMemos },
    userId: string,
    documentId: string,
  ) => listDocumentSourceMemos({ container, input: { userId, documentId } }),
);

const loadTopic = serverData(
  () => import("@repo/core/application/knowledge/getTopic"),
  async ({ container }, { getTopic }, userId: string, topicId: string) =>
    getTopic({ container, input: { userId, topicId } }),
);

/**
 * The streamed leaf of `/documents/:id` (P-08): the document under its topic,
 * and the memos it came from. Absence and the trash are a state of the screen,
 * not an error page.
 */
export async function DocumentFeed({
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
  const { document, sources, topic } = data;
  return (
    <article aria-labelledby={TITLE_ID} className="pt-md font-base lg:pt-xs">
      <DocumentActions
        documentId={document.id}
        title={document.title}
        topicId={document.topicId}
      />
      <Link
        to="/topics/$topicId"
        params={{ topicId: document.topicId }}
        className="inline-flex max-w-full items-center gap-sm rounded-sm text-control font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span className="flex shrink-0 text-ink">
          <Icon name="grid" size="lg" />
        </span>
        <span className="min-w-[0] wrap-anywhere">{topic.topic.name}</span>
        <span className="flex shrink-0 text-ink">
          <Icon name="chevron-right" size="lg" />
        </span>
      </Link>
      <h2
        id={TITLE_ID}
        className="mt-md text-display font-medium wrap-anywhere lg:mt-lg"
      >
        {document.title}
      </h2>
      <div className="mt-lg border-b border-line pb-lg">
        <DocumentMeta revision={document.lastRevision} />
      </div>
      <div className="mt-lg">
        <Markdown body={document.body} variant="document" />
      </div>
      <div className="mt-lg mb-column flex flex-wrap gap-md">
        <ButtonLink
          variant="chip-current"
          to="/documents/$documentId/edit"
          params={{ documentId: document.id }}
        >
          編集
        </ButtonLink>
        <ButtonLink
          variant="chip"
          to="/documents/$documentId/history"
          params={{ documentId: document.id }}
        >
          履歴
        </ButtonLink>
      </div>
      <SourceMemos memos={sources.sourceMemos} />
      <TopicRail
        detail={topic}
        lastUpdate={{
          documentId: document.id,
          revision: document.lastRevision,
        }}
      />
    </article>
  );
}

async function loadPage(userId: string, documentId: string) {
  const document = await loadDocument(userId, documentId);
  const [sources, topic] = await Promise.all([
    loadSources(userId, documentId),
    loadTopic(userId, document.topicId),
  ]);
  return { document, sources, topic };
}
