import type { ComponentPropsWithRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { type ButtonVariant, buttonClassName } from "./styles";

export type { ButtonVariant } from "./styles";

export type ButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "className" | "style"
> &
  Readonly<{
    variant: ButtonVariant;
    /**
     * What it started is running: a spinner stands before the words, and the
     * fill stays although the caller disables the button.
     */
    busy?: boolean;
  }>;

/**
 * A text button in one of the steps (`ButtonVariant`).
 *
 * The look is the step and nothing else: `className` and `style` are not
 * accepted (and are overwritten if forced through), so a screen places the
 * button from a wrapper and never restyles it — a column flex wrapper is what
 * stretches it to the full width. `type` defaults to `"button"`; a form's
 * submit says so. The link-shaped twin is `ButtonLink`.
 */
export function Button({
  variant,
  busy = false,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-busy={busy || undefined}
      className={buttonClassName(variant)}
      style={undefined}
    >
      {busy ? <Icon name="spinner" size="sm" /> : null}
      {children}
    </button>
  );
}
