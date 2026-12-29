import type { DocumentRevisionSummary } from "@repo/core/domain/knowledge/ports/documentRepository";
import type { DocumentId } from "@repo/core/domain/knowledge/valueObject";
import { NotFoundError, SystemError, SystemErrorCode } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";

export { rebuildActor, toActorDto } from "../identity/actorDto";

export function topicNotFound(): NotFoundError {
  return new NotFoundError("TOPIC_NOT_FOUND", "The topic was not found");
}

export function documentNotFound(): NotFoundError {
  return new NotFoundError("DOCUMENT_NOT_FOUND", "The document was not found");
}

export function revisionNotFound(): NotFoundError {
  return new NotFoundError("REVISION_NOT_FOUND", "The revision was not found");
}

/** Who last changed the document's text, when and why, without reading a body. */
export function latestRevisionSummary(
  ctx: UserDataUnitOfWorkContext,
  documentId: DocumentId,
): DocumentRevisionSummary {
  const latest = ctx.documentRepository
    .listRevisionSummaries(documentId)
    .at(-1);
  if (latest === undefined) {
    throw new SystemError(
      SystemErrorCode.DataIntegrityError,
      "The document's latest revision is missing",
    );
  }
  return latest;
}

/** A blank reason is "let the application choose"; it travels as `null`. */
export function blankToNull(reason: string | null | undefined): string | null {
  const trimmed = reason?.trim() ?? "";
  return trimmed.length === 0 ? null : trimmed;
}

/** A blank reason is "let the application choose". */
export function reasonOrDefault(
  reason: string | null | undefined,
  fallback: string,
): string {
  const trimmed = reason?.trim() ?? "";
  return trimmed.length === 0 ? fallback : trimmed;
}
