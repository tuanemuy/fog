import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AuthFrame, AuthFrameRouteError } from "@/components/layout/AuthFrame";

/**
 * The screens without the app's navigation: login, signup and the password
 * reset here, and under `_authenticated` the two a session reaches. The
 * layout decides the frame; each screen draws only its content. A failure of
 * the layout itself is drawn on a frame of its own.
 */
export const Route = createFileRoute("/_auth")({
  component: AuthLayout,
  errorComponent: AuthFrameRouteError,
});

function AuthLayout() {
  return (
    <AuthFrame>
      <Outlet />
    </AuthFrame>
  );
}
