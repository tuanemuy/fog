"use client";

import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { FIELD_AROUND_CLASS } from "@/components/ui/TextField/styles";

const CARD_CLASS = "rounded-lg bg-surface font-base";

/**
 * A white card on the canvas: a notice, a panel of the right rail, a list. As a
 * `field` it is the box of the one input in it, and has that input's focus.
 */
export function Card({
  field = false,
  children,
}: Readonly<{ field?: boolean; children: ReactNode }>) {
  return (
    <div
      data-card=""
      className={`${CARD_CLASS} p-xl ${field ? FIELD_AROUND_CLASS : ""}`}
    >
      {children}
    </div>
  );
}

type CardAnchorProps = Omit<
  ComponentPropsWithRef<"a">,
  "className" | "style" | "children"
> &
  Readonly<{
    /** The card's text: title, then its second line. */
    children?: ReactNode;
    icon?: IconName;
  }>;

const PRESSABLE_CLASS = `${CARD_CLASS} flex items-start px-xl py-lg justify-between gap-md text-ink transition-colors hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`;

function CardContent({
  icon,
  children,
}: Readonly<{ icon: IconName; children: ReactNode }>) {
  return (
    <>
      <span className="min-w-[0] flex-1 wrap-anywhere">{children}</span>
      <span className="flex shrink-0 py-2xs">
        <Icon name={icon} size="lg" />
      </span>
    </>
  );
}

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
function CardAnchor({ children, icon = "arrow", ...rest }: CardAnchorProps) {
  return (
    <a {...rest} className={PRESSABLE_CLASS} style={undefined}>
      <CardContent icon={icon}>{children}</CardContent>
    </a>
  );
}

/**
 * A card that is one link as a whole, ending in the arrow: a topic, a
 * document. Takes `Link`'s typed props.
 */
export const CardLink = createLink(CardAnchor);

export type CardButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "className" | "style" | "type"
>;

/** The same card for what opens over the screen: a source memo. */
export function CardButton({ children, ...rest }: CardButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      className={`w-full cursor-pointer text-left ${PRESSABLE_CLASS}`}
      style={undefined}
    >
      <CardContent icon="arrow">{children}</CardContent>
    </button>
  );
}

/** The two lines of a card: its name, and what stands under it. */
export const CARD_TITLE_CLASS = "block text-card font-medium";
export const CARD_META_CLASS =
  "mt-sm block text-meta font-regular text-muted wrap-anywhere";
