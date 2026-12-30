import { ValidationError } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { type RecentMemosView, toAiMemoView } from "./view";

const LIMIT_MIN = 1;
const LIMIT_MAX = 100;

/** S-AI-02: the newest active memos, fixed to the timeline's head; no cursor, no keyword. */
export function recentMemosProcedure(
  ctx: UserDataUnitOfWorkContext,
  { limit }: Readonly<{ limit: number }>,
): RecentMemosView {
  if (!Number.isInteger(limit) || limit < LIMIT_MIN || limit > LIMIT_MAX) {
    throw new ValidationError(
      "INVALID_LIMIT",
      `limit must be an integer between ${LIMIT_MIN} and ${LIMIT_MAX}`,
    );
  }
  const page = ctx.memoRepository.findTimelinePage({
    cursor: null,
    direction: "older",
    limit,
    keyword: null,
  });
  return { items: page.items.map(toAiMemoView) };
}
