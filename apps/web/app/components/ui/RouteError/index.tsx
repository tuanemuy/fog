"use client";

import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  usePageHeadingOwner,
  useStandInHeader,
} from "@/components/ui/PageHeading";
import { ResultCard } from "@/components/ui/ResultCard";

/**
 * The route error and the failed load of a streamed fragment:
 * 「読み込めませんでした」 and 「再試行」, drawn where the screen was. The
 * router's default error component; `AuthFrameRouteError` puts it in the auth
 * frame. A screen that is there keeps its place when a reload of it fails, and
 * the frame says so instead (`ReloadNotice`).
 *
 * The sentence is the screen's: nothing of the error — a message a layer wrote, a
 * value that came off the wire — reaches the page. Logging is the router's
 * (`defaultOnCatch`).
 *
 * Retry reruns the loaders with `router.invalidate()`. The error boundary
 * resets on its own once that load settles, since the router keys it on the
 * load, so a fragment that failed while streaming is rendered afresh from
 * the new promise.
 */
export function RouteError({
  title = "読み込めませんでした",
}: Readonly<{ title?: string }>) {
  const router = useRouter();
  const owner = usePageHeadingOwner();
  const header = useStandInHeader();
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
  return (
    <>
      {header}
      <div role="alert" data-load-failed="">
        <ResultCard
          title={title}
          description="通信環境を確認してください。"
          asPageHeading={owner === "screen"}
          action={
            <Button
              variant="primary-lg"
              disabled={retrying}
              busy={retrying}
              onClick={() => void retry()}
            >
              再試行
            </Button>
          }
        />
      </div>
    </>
  );
}
