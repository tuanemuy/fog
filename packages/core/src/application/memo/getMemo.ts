import { MemoId } from "@repo/core/domain/memo/valueObject";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { memoNotFound } from "./editMemo";
import { type MemoView, toMemoView } from "./view";

/** S-AI-02 `get` for a memo: the whole body of an active memo; a trashed one does not exist. */
export function getMemoProcedure(
  ctx: UserDataUnitOfWorkContext,
  rawMemoId: string,
): MemoView {
  const found = ctx.memoRepository.findById(MemoId.create(rawMemoId));
  if (found === null) throw memoNotFound();
  return toMemoView(found.entity);
}
