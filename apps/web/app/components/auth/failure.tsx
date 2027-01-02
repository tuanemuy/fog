import type { ReactNode } from "react";
import { FormLink } from "@/components/ui/FormLink";
import { displayFailure } from "@/presentation/errorDisplay";
import { isSessionEnded } from "@/presentation/stayingHere";

/**
 * Why what is written was not saved, for a form that keeps it. A session that
 * has ended (`stayingHere`) is begun anew in another tab, since leaving this
 * one would cost the writing.
 */
export function writingFailure(error: unknown, whatFailed: string): ReactNode {
  return isSessionEnded(error) ? (
    <SessionEnded />
  ) : (
    displayFailure(error, whatFailed)
  );
}

function SessionEnded() {
  return (
    <>
      セッションが切れています。新しいタブで同じアカウントにログインしてから、もう一度お試しください。{" "}
      <span className="whitespace-nowrap text-ink">
        <FormLink to="/login" target="_blank" preload={false}>
          ログイン
        </FormLink>
      </span>
    </>
  );
}

/** A failed submit as a form draws it over its button. */
export type FormFailure = Readonly<{ message: ReactNode; retryable: boolean }>;

/**
 * 「再試行」 stands beside a failure that names no reason: one that does (a
 * refused value, an ended session, a limit) asks for something else first.
 */
export function formFailure(error: unknown, whatFailed: string): FormFailure {
  const message = writingFailure(error, whatFailed);
  return { message, retryable: message === whatFailed };
}
