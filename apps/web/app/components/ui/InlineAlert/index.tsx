import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** The control that re-runs the failed action, and the words on it. */
export type RetryAction = Readonly<{ label: string; onRetry: () => void }>;

export type InlineAlertProps = Readonly<{
  /** A sentence, possibly with the one link that resolves it (「ログイン」). */
  children: ReactNode;
  retry?: RetryAction | undefined;
}>;

/**
 * A failure, or something to weigh before going on, drawn where it happened:
 * at the head of a form, under the memo that could not be deleted, in place
 * of the next page. At most one retry stands at its end.
 *
 * What does not stay — a success, a one-off notice with nothing on the screen
 * to attach to — is a toast (`useToast`), never this.
 */
export function InlineAlert({ children, retry }: InlineAlertProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-md rounded-md bg-surface p-md font-base text-control font-medium"
    >
      <span className="flex h-[1lh] shrink-0 items-center text-urgent">
        <Icon name="error" size="sm" />
      </span>
      <div className="min-w-[0] flex-1 text-urgent wrap-anywhere">
        {children}
      </div>
      {retry === undefined ? null : (
        <button
          type="button"
          className="shrink-0 cursor-pointer whitespace-nowrap rounded-sm text-ink transition-colors hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          onClick={retry.onRetry}
        >
          {retry.label}
        </button>
      )}
    </div>
  );
}
