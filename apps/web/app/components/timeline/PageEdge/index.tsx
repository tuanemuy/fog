import type { Ref } from "react";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";

export type PageEdgeProps = Readonly<{
  /** The sentinel the list watches to pull in the next page. */
  sentinelRef: Ref<HTMLDivElement>;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}>;

/**
 * One end of the timeline while there is more behind it: the sentinel, with
 * the spinner while the next page loads, or the failure with its retry in
 * the same place. The memos already loaded stay.
 */
export function PageEdge({
  sentinelRef,
  loading,
  failed,
  onRetry,
}: PageEdgeProps) {
  if (failed) {
    return (
      <div className="py-lg">
        <InlineAlert retry={{ label: "再試行", onRetry }}>
          続きを読み込めませんでした。
        </InlineAlert>
      </div>
    );
  }
  return (
    <LoadingRow ref={sentinelRef} label={loading ? "読み込み中…" : null} />
  );
}
