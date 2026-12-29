"use client";

import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { usePageHeadingOwner } from "@/components/ui/PageHeading";

/**
 * The route error and the failed load of a streamed fragment:
 * 「読み込めませんでした」 and
 * 「再試行」, drawn where the screen was. The router's default error
 * component; the layouts wrap it in the auth sheet.
 *
 * The sentence is fixed: nothing of the error — a message a layer wrote, a
 * value that came off the wire — reaches the page. Logging is the router's
 * (`defaultOnCatch`).
 *
 * Retry reruns the loaders with `router.invalidate()`. The error boundary
 * resets on its own once that load settles, since the router keys it on the
 * load, so a fragment that failed while streaming is rendered afresh from
 * the new promise.
 */
export function RouteError() {
  const router = useRouter();
  const owner = usePageHeadingOwner();
  // Plain state rather than `useTransition`: in the browser, a transition
  // around `router.invalidate()` kept its pending flag up after a retry that
  // failed again had settled, leaving the button disabled for good.
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };
  const Title = owner === "screen" ? "h1" : "p";
  return (
    <div
      role="alert"
      className="flex w-full max-w-menu flex-col rounded-xl bg-surface p-xl font-base"
    >
      <Title className="text-card font-semibold">読み込めませんでした</Title>
      <p className="mt-sm mb-3xl text-meta text-muted">
        通信環境を確認してください。
      </p>
      <Button
        variant="primary"
        disabled={retrying}
        onClick={() => void retry()}
      >
        再試行
      </Button>
    </div>
  );
}
