import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { z } from "zod";
import {
  KnowledgeBody,
  KnowledgeSkeleton,
} from "@/components/knowledge/KnowledgeBody";
import { Deferred } from "@/components/ui/Deferred";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";
import { validateInput } from "@/presentation/validator";

const paramsSchema = z.object({ documentId: z.string().min(1).max(200) });

const renderDocumentHistory = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .inputValidator(validateInput(paramsSchema))
  .handler(async ({ data }) => {
    const { DocumentHistoryFeed } = await import(
      "@/components/documents/DocumentHistoryFeed"
    );
    return {
      History: renderServerComponent(
        <DocumentHistoryFeed documentId={data.documentId} />,
      ),
    };
  });

/** P-10. */
export const Route = createFileRoute("/_app/documents_/$documentId_/history")({
  staticData: {
    header: {
      kind: "back",
      title: "変更履歴",
      back: "/documents/$documentId",
    },
    rail: true,
  },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async ({ params }) => {
    const { History } = await renderDocumentHistory({
      data: { documentId: params.documentId },
    });
    return { History };
  },
  head: ({ match, params }) =>
    routeHead(match, {
      title: "変更履歴 — fog",
      path: `/documents/${params.documentId}/history`,
    }),
  pendingComponent: KnowledgeSkeleton,
  component: DocumentHistoryPage,
});

function DocumentHistoryPage() {
  const { History } = Route.useLoaderData();
  return (
    <Suspense fallback={<KnowledgeSkeleton />}>
      <KnowledgeBody>
        <Deferred promise={History} />
      </KnowledgeBody>
    </Suspense>
  );
}
