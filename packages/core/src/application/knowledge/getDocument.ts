import { DocumentId } from "@repo/core/domain/knowledge/valueObject";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import { documentNotFound, latestRevisionSummary } from "./shared";
import {
  type DocumentDetailView,
  toDocumentRevisionMetaView,
  toDocumentView,
} from "./view";

export type GetDocumentInput = Readonly<{ userId: string; documentId: string }>;

/** S-DT-05 / S-AI-02 `get`, request side. Active only: the trash reads as absent. */
export async function getDocument({
  container,
  input,
}: ServiceArgs<
  GetDocumentInput,
  Needs<"knowledgeGateway">
>): Promise<DocumentDetailView> {
  return container.knowledgeGateway.getDocument(input.userId, input.documentId);
}

export function getDocumentProcedure(
  ctx: UserDataUnitOfWorkContext,
  rawDocumentId: string,
): DocumentDetailView {
  const found = ctx.documentRepository.findById(
    DocumentId.create(rawDocumentId),
  );
  if (found === null) throw documentNotFound();
  return {
    ...toDocumentView(found.entity),
    lastRevision: toDocumentRevisionMetaView(
      latestRevisionSummary(ctx, found.entity.id),
    ),
  };
}
