import { createFileRoute } from "@tanstack/react-router";
import { requireSessionBeforeLoad } from "@/presentation/authGuard";

/**
 * The screens outside the shell that a session reaches: AI client authorization and the
 * reset's done page. The same session check as `_app`, so an unauthenticated
 * visitor goes through `/login` and back, and both documents stay
 * `Cache-Control: no-store`.
 */
export const Route = createFileRoute("/_auth/_authenticated")({
  beforeLoad: requireSessionBeforeLoad,
});
