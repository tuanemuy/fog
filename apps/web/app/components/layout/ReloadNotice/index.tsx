"use client";

import { useMatches, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { reloadStateOf } from "@/presentation/reloadState";

/**
 * Says that what is on the screen could not be brought up to date, whichever
 * part of it that is, and offers 再試行. The frame draws it in its header: the
 * reload ran behind whatever the user was doing, and what they pressed for it —
 * a dialog, a row that is gone — may not be there to say it at. It stays until a
 * reload succeeds, so it is also there once a dialog over it is closed.
 *
 * The change that led to the reload has been made, so the words are only of what
 * could not be read. A failure in the screen's own place (`data-load-failed`)
 * says it already, with a 再試行 that loads the same: this one is hidden then.
 */
export function ReloadNotice() {
  const router = useRouter();
  const failed = useMatches({
    select: (matches) =>
      matches.some((match) => reloadStateOf(match).reloadFailed === true),
  });
  const reloading = useMatches({
    select: (matches) =>
      matches.some(
        (match) =>
          match.isFetching !== false || reloadStateOf(match).reloading === true,
      ),
  });
  const [retrying, setRetrying] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const retry = async () => {
    // The button goes while it loads, and all of this once it has.
    place.current?.focus({ preventScroll: true });
    setRetrying(true);
    try {
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {!failed ? null : (
        <div className="pt-sm [:root:has([data-load-failed])_&]:hidden">
          {retrying || reloading ? (
            <LoadingRow label="読み込み中…" />
          ) : (
            <InlineAlert
              retry={{ label: "再試行", onRetry: () => void retry() }}
            >
              最新の内容を読み込めませんでした。通信環境を確認してください。
            </InlineAlert>
          )}
        </div>
      )}
    </div>
  );
}
