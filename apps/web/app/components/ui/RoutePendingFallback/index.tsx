import { SkeletonCards } from "@/components/ui/SkeletonCards";

/**
 * Generic, route-level navigation pending UI.
 *
 * Wired as the router's `defaultPendingComponent`: shown while a route whose
 * loader genuinely blocks resolves (past `defaultPendingMs`). Routes that
 * stream their own content via `<Suspense>` settle their loader instantly and
 * never trigger this — they rely on a per-fragment skeleton instead.
 */
export function RoutePendingFallback() {
  return <SkeletonCards />;
}
