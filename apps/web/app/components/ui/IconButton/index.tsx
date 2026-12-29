import type { ComponentPropsWithRef } from "react";
import { Icon, type IconName, type IconSize } from "@/components/ui/Icon";
import { type IconButtonPlacement, iconButtonClassName } from "./styles";

export type { IconButtonPlacement } from "./styles";

export type IconButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "className" | "style" | "children" | "aria-label" | "aria-labelledby"
> &
  Readonly<{
    icon: IconName;
    /** The glyph from `lg` up, where it is another one. */
    wideIcon?: IconName;
    /** The accessible name. There is no visible text, so it is required. */
    label: string;
    placement: IconButtonPlacement;
    size?: IconSize;
  }>;

/**
 * An icon-only button: one glyph from `Icon`'s closed set, named by the
 * required `label`. `className`, `style` and children are not accepted; the
 * look is `placement`. `type` defaults to `"button"`. The link-shaped twin is
 * `IconButtonLink`.
 */
export function IconButton({
  icon,
  wideIcon,
  label,
  placement,
  size = "lg",
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      className={iconButtonClassName(placement)}
      style={undefined}
    >
      {wideIcon === undefined ? (
        <Icon name={icon} size={size} />
      ) : (
        <>
          <span className="contents lg:hidden">
            <Icon name={icon} size={size} />
          </span>
          <span className="hidden lg:contents">
            <Icon name={wideIcon} size={size} />
          </span>
        </>
      )}
    </button>
  );
}
