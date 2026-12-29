import type { Ref } from "react";
import { Icon } from "@/components/ui/Icon";

export type LoadingRowProps = Readonly<{
  /**
   * What is being loaded, announced once as a status. `null` keeps the row
   * mounted and empty: a live region that appears together with its first
   * message is often not read, so a list that watches this row as its
   * sentinel draws it before the load starts.
   */
  label: string | null;
  /** The sentinel an endless list watches where this row sits, if it has one. */
  ref?: Ref<HTMLDivElement>;
}>;

/**
 * The line that holds the place of what is loading below a list: the spinner and one label, centred, with the space that
 * separates it from the list above. A failure in its place is an
 * `InlineAlert` with a retry.
 */
export function LoadingRow({ label, ref }: LoadingRowProps) {
  return (
    <div
      ref={ref}
      role="status"
      className="flex items-center justify-center gap-sm py-lg font-base text-control font-medium text-muted"
    >
      {label === null ? null : (
        <>
          <Icon name="spinner" size="sm" />
          {label}
        </>
      )}
    </div>
  );
}
