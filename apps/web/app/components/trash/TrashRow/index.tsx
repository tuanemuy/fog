import type { TrashItemView } from "@repo/core/application/trash/view";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";

const DAY_MS = 86_400_000;
/** From this many days left on, the deadline is drawn as urgent. */
const URGENT_DAYS = 7;

const daysLeft = (expiresAt: Date, now: Date): number =>
  Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS);

/** Days left until the stored deadline, rounded up; a passed one is imminent. */
export function remainingLabel(expiresAt: Date, now: Date): string {
  const days = daysLeft(expiresAt, now);
  return days <= 0 ? "まもなく削除" : `残り ${days}日`;
}

/** What a row is called: the memo's excerpt, the document's title, the topic's name. */
export function titleOf(item: TrashItemView): string {
  switch (item.kind) {
    case "memo":
      return item.excerpt;
    case "document":
      return item.title;
    case "topic":
      return item.name;
  }
}

const KIND_LABELS = {
  memo: "メモ",
  document: "ドキュメント",
  topic: "トピック",
} as const;

/** How the item stands to others: its set, or the topic it cannot go back to. */
function noteOf(item: TrashItemView): string | null {
  switch (item.kind) {
    case "memo":
      return null;
    case "topic": {
      const count = item.setDocumentIds.length;
      if (count === 0 || item.firstSetDocumentTitle === null) return null;
      return `ドキュメント${count}件「${item.firstSetDocumentTitle}」${count > 1 ? "ほか" : ""}`;
    }
    case "document":
      if (item.topic.state === "gone") {
        return "元のトピックは完全に削除されています";
      }
      return item.deletedWithTopic
        ? `「${item.topic.name}」と一緒に削除`
        : null;
  }
}

export type TrashRowProps = Readonly<{
  item: TrashItemView;
  now: Date;
  /** What is in flight on this row, said in place of its days left. */
  busy: "復元" | "削除" | null;
  /** It is the whole trash that is being emptied, and no control of this row. */
  emptying: boolean;
  /** Something in flight elsewhere will take this row along. */
  disabled: boolean;
  /** What failed on it, under its actions. */
  failure: ReactNode;
  onRestore: () => void;
  onDelete: () => void;
}>;

/**
 * One deleted item of P-12. The control that was pressed goes away while the
 * row is busy: the row holds the focus for it, and gives it back when nothing
 * came of it.
 */
export function TrashRow({
  item,
  now,
  busy: action,
  emptying,
  disabled,
  failure,
  onRestore,
  onDelete,
}: TrashRowProps) {
  const title = titleOf(item);
  const note = noteOf(item);
  const busy = action !== null || emptying;
  const urgent = daysLeft(item.expiresAt, now) <= URGENT_DAYS;
  const row = useRef<HTMLLIElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const pressed = useRef<"restore" | "delete" | null>(null);
  useLayoutEffect(() => {
    if (emptying) pressed.current = null;
    if (pressed.current === null) return;
    if (busy) {
      if (document.activeElement === document.body)
        row.current?.focus({ preventScroll: true });
    } else if (document.activeElement === row.current) {
      const button =
        pressed.current === "delete" ? deleteButton : restoreButton;
      button.current?.focus({ preventScroll: true });
    }
  }, [busy, emptying]);
  return (
    <li
      ref={row}
      tabIndex={-1}
      aria-busy={busy || undefined}
      className={`flex flex-col gap-sm font-base outline-none ${busy ? "rounded-lg bg-surface p-lg" : "border-b border-line pt-xs pb-lg"}`}
    >
      <p className="flex items-center justify-between gap-md text-control font-medium">
        <span>{KIND_LABELS[item.kind]}</span>
        <span
          className={`shrink-0 tabular-nums ${urgent ? "text-urgent" : "text-muted"}`}
        >
          {busy
            ? `${action ?? "削除"}中…`
            : remainingLabel(item.expiresAt, now)}
        </span>
      </p>
      <p className="text-label font-medium wrap-anywhere">{title}</p>
      {note === null ? null : (
        <p className="text-meta text-muted wrap-anywhere">{note}</p>
      )}
      {busy ? null : (
        <div className="-my-xs flex gap-lg">
          <Button
            variant="text-sm"
            aria-label={`${title} を復元`}
            disabled={disabled}
            ref={restoreButton}
            onClick={() => {
              pressed.current = "restore";
              onRestore();
            }}
          >
            復元
          </Button>
          <Button
            variant="text-sm-danger"
            aria-label={`${title} を完全に削除`}
            disabled={disabled}
            ref={deleteButton}
            onClick={() => {
              pressed.current = "delete";
              onDelete();
            }}
          >
            完全に削除
          </Button>
        </div>
      )}
      {failure}
    </li>
  );
}
