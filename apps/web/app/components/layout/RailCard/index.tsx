"use client";

import { createLink } from "@tanstack/react-router";
import { type ComponentPropsWithRef, type ReactNode, useId } from "react";
import { Icon } from "@/components/ui/Icon";

export type RailCardProps = Readonly<{
  title: string;
  /** `RailLink`s, one under another. */
  children: ReactNode;
}>;

/** A titled card of links in the right rail (`Rail`). */
export function RailCard({ title, children }: RailCardProps) {
  const titleId = useId();
  return (
    <nav
      aria-labelledby={titleId}
      className="flex flex-col gap-xl rounded-lg bg-surface p-xl font-base"
    >
      <h2 id={titleId} className="text-section font-medium">
        {title}
      </h2>
      {children}
    </nav>
  );
}

type RailAnchorProps = Omit<ComponentPropsWithRef<"a">, "className" | "style">;

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
function RailAnchor({ children, ...rest }: RailAnchorProps) {
  return (
    <a
      {...rest}
      className="flex items-center justify-between gap-md rounded-sm text-body font-medium text-ink transition-colors hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      style={undefined}
    >
      <span className="min-w-[0] wrap-anywhere">{children}</span>
      <span className="flex shrink-0">
        <Icon name="chevron-right" size="lg" />
      </span>
    </a>
  );
}

/** One line of a `RailCard`, with `Link`'s typed props. */
export const RailLink = createLink(RailAnchor);
