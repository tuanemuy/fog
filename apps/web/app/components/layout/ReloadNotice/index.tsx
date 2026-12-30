"use client";

import { useMatches, useRouter } from "@tanstack/react-router";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
  const place = useRef<HTMLDivElement>(null);
  // The header is higher by the notice, and what is scrolled to has to stop
  // under it (`--space-landing`).
  useEffect(() => {
    const notice = place.current;
    if (!failed || notice === null) return;
    if (typeof ResizeObserver === "undefined") return;
    const { style } = document.documentElement;
    const observer = new ResizeObserver(() =>
      style.setProperty("--space-notice", `${notice.offsetHeight}px`),
    );
    observer.observe(notice);
    return () => {
      observer.disconnect();
      style.removeProperty("--space-notice");
    };
  }, [failed]);
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };
  const waiting = retrying || reloading;
  // The row that stands in for the sentence is lower, and the sentence may be
  // back: what was scrolled to meanwhile would be under it.
  const room = waiting ? "flex min-h-notice flex-col justify-center" : "";
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {!failed ? null : (
        <div
          className={`pt-sm [:root:has([data-load-failed])_&]:hidden ${room}`}
        >
          {waiting ? (
            <LoadingRow label="読み込み中…" />
          ) : (
            <Failure place={place} onRetry={() => void retry()} />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The sentence and its button. Any reload takes them away, not only the
 * button's own: a focus on the button goes to `place`, which stays.
 */
function Failure({
  place,
  onRetry,
}: Readonly<{
  place: RefObject<HTMLElement | null>;
  onRetry: () => void;
}>) {
  // The cleanup of a layout effect runs while what goes is still in the page.
  useLayoutEffect(
    () => () => {
      if (place.current?.contains(document.activeElement)) {
        place.current.focus({ preventScroll: true });
      }
    },
    [place],
  );
  return (
    <InlineAlert retry={{ label: "再試行", onRetry }}>
      最新の内容を読み込めませんでした。通信環境を確認してください。
    </InlineAlert>
  );
}
