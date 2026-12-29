"use client";

import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithRef } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";

type RowAnchorProps = Omit<
  ComponentPropsWithRef<"a">,
  "className" | "style" | "children"
> &
  Readonly<{
    icon: IconName;
    name: string;
    /** What the setting is now. */
    current: string;
  }>;

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
function RowAnchor({ icon, name, current, ...rest }: RowAnchorProps) {
  return (
    <a
      {...rest}
      className="flex items-center gap-lg rounded-lg bg-surface p-lg font-base text-ink transition-colors hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      style={undefined}
    >
      <span className="flex size-avatar shrink-0 items-center justify-center rounded-full bg-canvas">
        <Icon name={icon} size="lg" />
      </span>
      <span className="min-w-[0] flex-1">
        <span className="block text-body font-semibold">{name}</span>
        <span className="mt-2xs block truncate text-control text-muted">
          {current}
        </span>
      </span>
      <Icon name="chevron-right" size="lg" />
    </a>
  );
}

/** A setting on the settings list: what it is, what it is now, and the way in. */
export const SettingsRow = createLink(RowAnchor);
