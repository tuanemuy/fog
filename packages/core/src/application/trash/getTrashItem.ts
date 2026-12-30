import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { ServiceArgs } from "../types";
import type { TrashItemRefDto } from "./gateway";
import { projectTrashItem } from "./projectTrashItem";
import { rebuildRef, trashItemNotFound } from "./shared";
import type { TrashItemView } from "./view";

export type GetTrashItemInput = Readonly<{
  userId: string;
  kind: "memo" | "document" | "topic";
  id: string;
}>;

/** One trashed item with where its topic stands: how P-10 guides on from a deleted document. */
export async function getTrashItem({
  container,
  input,
}: ServiceArgs<GetTrashItemInput>): Promise<TrashItemView> {
  return container.trashGateway.getTrashItem(input.userId, {
    kind: input.kind,
    id: input.id,
  });
}

export function getTrashItemProcedure(
  ctx: UserDataUnitOfWorkContext,
  ref: TrashItemRefDto,
): TrashItemView {
  const item = ctx.trashQueryPort.findTrashItem(rebuildRef(ref));
  if (item === null) throw trashItemNotFound();
  return projectTrashItem(ctx, item);
}
