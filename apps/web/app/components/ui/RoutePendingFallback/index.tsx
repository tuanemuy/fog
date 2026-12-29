"use client";

import {
  usePageHeadingOwner,
  useStandInHeader,
} from "@/components/ui/PageHeading";
import { SkeletonCards } from "@/components/ui/SkeletonCards";

/**
 * Generic, route-level navigation pending UI.
 *
 * Wired as the router's `defaultPendingComponent`: shown while a route's
 * checks and loader take longer than `defaultPendingMs`. Routes that stream
 * their own content show their fragment's skeleton once the call that carries
 * it has answered, in the same place.
 */
export function RoutePendingFallback() {
  const owner = usePageHeadingOwner();
  return (
    <>
      {useStandInHeader()}
      <SkeletonCards asPageHeading={owner === "screen"} />
    </>
  );
}
