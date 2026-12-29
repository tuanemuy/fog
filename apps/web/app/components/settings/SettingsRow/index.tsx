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
    iconShape?: "round" | "square";
    name: string;
    /** What the setting is now. */
    current: string;
  }>;

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
function RowAnchor({
  icon,
  iconShape = "round",
  name,
  current,
  ...rest
}: RowAnchorProps) {
  return (
    <a
      {...rest}
      className="flex items-center gap-md rounded-control bg-surface p-(--pad-setting) font-base text-ink transition-colors hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      style={undefined}
    >
      <span
        className={`flex size-action shrink-0 items-center justify-center bg-canvas ${iconShape === "round" ? "rounded-full" : "rounded-md"}`}
      >
        <Icon name={icon} size="lg" />
      </span>
      <span className="min-w-[0] flex-1 pl-2xs">
        <span className="block text-body font-semibold tracking-latin">
          {name}
        </span>
        <span className="mt-sm block truncate text-meta font-regular text-muted">
          {current}
        </span>
      </span>
      <span className="flex shrink-0 text-muted">
        <Icon name="chevron-row" size="lg" />
      </span>
    </a>
  );
}

/** A setting on the settings list: what it is, what it is now, and the way in. */
export const SettingsRow = createLink(RowAnchor);
