import { displayFailure } from "@/presentation/errorDisplay";

/** A failed submit as a form draws it over its button. */
export type FormFailure = Readonly<{ message: string; retryable: boolean }>;

/**
 * 「再試行」 stands beside a failure that names no reason: one that does (a
 * refused value, a lost session, a limit) would only be refused again.
 */
export function formFailure(error: unknown, whatFailed: string): FormFailure {
  const message = displayFailure(error, whatFailed);
  return { message, retryable: message === whatFailed };
}
