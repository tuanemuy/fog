"use client";

import { createLink } from "@tanstack/react-router";
import { type ComponentPropsWithRef, type ReactNode, useId } from "react";
import { Icon } from "@/components/ui/Icon";

export type RailCardProps = Readonly<{
  title: string;
  /** `RailLink`s and `RailButton`s, one under another. */
  children: ReactNode;
}>;

/** A titled card of ways on in the right rail (`Rail`). */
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

const LINE_CLASS =
  "flex items-center justify-between gap-md rounded-sm text-body font-medium text-ink transition-colors not-disabled:hover:text-muted disabled:cursor-default disabled:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function LineContent({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <span className="min-w-[0] wrap-anywhere">{children}</span>
      <span className="flex shrink-0">
        <Icon name="chevron-right" size="lg" />
      </span>
    </>
  );
}

type RailAnchorProps = Omit<ComponentPropsWithRef<"a">, "className" | "style">;

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
function RailAnchor({ children, ...rest }: RailAnchorProps) {
  return (
    <a {...rest} className={LINE_CLASS} style={undefined}>
      <LineContent>{children}</LineContent>
    </a>
  );
}

/** One line of a `RailCard`, with `Link`'s typed props. */
export const RailLink = createLink(RailAnchor);

export type RailButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "className" | "style" | "type"
>;

/** The same line for what opens over the screen. */
export function RailButton({ children, ...rest }: RailButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      className={`w-full not-disabled:cursor-pointer text-left ${LINE_CLASS}`}
      style={undefined}
    >
      <LineContent>{children}</LineContent>
    </button>
  );
}
