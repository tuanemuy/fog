"use client";

import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";

export type LoadMoreProps = Readonly<{
  /** `done` draws nothing; keep it mounted, so that the last page is one too. */
  status: "done" | "idle" | "loading" | "failed";
  onLoad: () => void;
  /** The list above it, whose items hold the rows. */
  list: RefObject<HTMLElement | null>;
  disabled?: boolean;
  /** In place of the failure and its retry, when trying again is no use. */
  instead?: ReactNode;
}>;

/**
 * The end of a list that is read a page at a time: 「さらに表示」, and in its
 * place the wait or the failure. Each replaces the control that was pressed,
 * so the focus is kept here meanwhile, and goes on to the first new row.
 */
export function LoadMore({
  status,
  onLoad,
  list,
  disabled = false,
  instead,
}: LoadMoreProps) {
  const place = useRef<HTMLDivElement>(null);
  /** How many rows there were when the next page was asked for. */
  const rows = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (rows.current === null || (status !== "idle" && status !== "done"))
      return;
    const first = list.current?.children[rows.current];
    rows.current = null;
    if (document.activeElement !== place.current) return;
    first
      ?.querySelector<HTMLElement>("a, button")
      ?.focus({ preventScroll: true });
  }, [status, list]);

  const load = () => {
    place.current?.focus({ preventScroll: true });
    rows.current = list.current?.children.length ?? null;
    onLoad();
  };

  return (
    <div
      ref={place}
      tabIndex={-1}
      className={`flex flex-col outline-none ${status === "done" ? "hidden" : ""}`}
    >
      {status === "loading" ? (
        <LoadingRow label="読み込み中…" />
      ) : status === "failed" ? (
        (instead ?? (
          <InlineAlert retry={{ label: "再試行", onRetry: load }}>
            続きを読み込めませんでした。
          </InlineAlert>
        ))
      ) : status === "idle" ? (
        <Button variant="secondary" disabled={disabled} onClick={load}>
          さらに表示
        </Button>
      ) : null}
    </div>
  );
}
