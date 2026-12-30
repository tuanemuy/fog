import type { TopicId } from "@repo/core/domain/knowledge/valueObject";
import type { TrashItem } from "@repo/core/domain/trash/valueObject";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { OriginalTopicView, TrashItemView } from "./view";

type ProjectionContext = Pick<
  UserDataUnitOfWorkContext,
  "topicRepository" | "trashQueryPort"
>;

function originalTopic(
  ctx: ProjectionContext,
  topicId: TopicId,
): OriginalTopicView {
  const topic = ctx.topicRepository.findByIdIncludingTrashed(topicId)?.entity;
  if (topic === undefined) return { state: "gone" };
  return {
    state: topic.status === "trashed" ? "trashed" : "live",
    name: topic.name,
  };
}

/** Adds the names the screen shows beside an item; a read of the present state, nothing stored. */
export function projectTrashItem(
  ctx: ProjectionContext,
  item: TrashItem,
): TrashItemView {
  switch (item.kind) {
    case "memo":
      return item;
    case "document":
      return { ...item, topic: originalTopic(ctx, item.topicId) };
    case "topic": {
      const [first] = item.setDocumentIds;
      const document =
        first === undefined
          ? null
          : ctx.trashQueryPort.findTrashItem({ kind: "document", id: first });
      return {
        ...item,
        firstSetDocumentTitle:
          document?.kind === "document" ? document.title : null,
      };
    }
  }
}
