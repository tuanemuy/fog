import { isRedirect } from "@tanstack/react-router";
import { toDisplayError } from "./errorDisplay";
import { AppServerError } from "./errorResponse";

const SESSION_ENDED = "SESSION_ENDED";

/**
 * The answer of a server function called from where something is being written.
 * `useServerFn` follows the redirect of a session that has ended
 * (`requireUserId`) to the login, and what was written goes with the screen;
 * here it is a failure like any other, for the form to show
 * (`components/auth/failure.tsx` `writingFailure`).
 */
export async function stayingHere<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    if (!isRedirect(error) || error.options.to !== "/login") throw error;
    throw new AppServerError({
      kind: "unauthorized",
      code: SESSION_ENDED,
      message: "The session has ended",
    });
  }
}

/** Whether a failure is the one `stayingHere` makes of an ended session. */
export function isSessionEnded(error: unknown): boolean {
  const serialized = toDisplayError(error);
  return (
    serialized.kind === "unauthorized" && serialized.code === SESSION_ENDED
  );
}
