"use client";

import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithRef } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import {
  type IconButtonPlacement,
  iconButtonClassName,
} from "@/components/ui/IconButton/styles";

type IconAnchorProps = Omit<
  ComponentPropsWithRef<"a">,
  "className" | "style" | "children" | "aria-label" | "aria-labelledby"
> &
  Readonly<{
    icon: IconName;
    label: string;
    placement: IconButtonPlacement;
    children?: never;
  }>;

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
function IconAnchor({
  icon,
  label,
  placement,
  href,
  ...rest
}: IconAnchorProps) {
  return (
    <a
      {...rest}
      href={href}
      aria-label={label}
      className={iconButtonClassName(placement)}
      style={undefined}
    >
      <Icon name={icon} size="lg" />
    </a>
  );
}

/**
 * `IconButton`'s look on a router link — a header action that navigates
 * (back, search). Takes `Link`'s typed props plus the icon, the required
 * `label` and `placement`; no `className`, `style` or children.
 */
export const IconButtonLink = createLink(IconAnchor);
