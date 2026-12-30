import type { MemoTargetState } from "@repo/core/application/memo/view";

/** The toast for a memo that was asked for and is not there to be shown. */
export const MISSING_MEMO_TOAST: Readonly<
  Record<Exclude<MemoTargetState, "found">, string>
> = {
  notFound: "指定されたメモが見つかりません",
  trashed: "指定されたメモはゴミ箱にあります",
};
