"use client";

import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  usePageHeadingOwner,
  useStandInHeader,
} from "@/components/ui/PageHeading";

/**
 * The 404: 「ページが見つかりません」 and the way back to the timeline. The
 * router's default not-found component — in the app shell for a screen under
 * `_app` that answers not found, in the auth frame for a URL no route serves.
 */
export function NotFound() {
  const owner = usePageHeadingOwner();
  const header = useStandInHeader();
  return (
    <>
      {header}
      <EmptyState
        title="ページが見つかりません"
        asPageHeading={owner === "screen"}
        action={
          <ButtonLink variant="quiet" to="/">
            タイムラインへ
          </ButtonLink>
        }
      />
    </>
  );
}
