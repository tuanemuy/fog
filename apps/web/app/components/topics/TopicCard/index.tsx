"use client";

import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";
import { type PointerEvent, type ReactNode, useRef, useState } from "react";
import { ActionMenu, ActionMenuItem } from "@/components/ui/ActionMenu";
import {
  CARD_META_CLASS,
  CARD_TITLE_CLASS,
  CardLink,
} from "@/components/ui/Card";

export const LONG_PRESS_MS = 500;

export type TopicCardProps = Readonly<{
  topic: TopicWithDocumentsView;
  onEdit: (topic: TopicWithDocumentsView) => void;
  onDelete: (topic: TopicWithDocumentsView) => void;
  /** The failure of this topic's last delete, under its card. */
  error?: ReactNode;
}>;

/**
 * A topic of P-06, one link as a whole. Its menu opens from a long press, a
 * right click and the keyboard's menu key; nothing on the card draws it.
 */
export function TopicCard({ topic, onEdit, onDelete, error }: TopicCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  const cancelPress = () => {
    if (pressTimer.current !== null) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const startPress = (event: PointerEvent<HTMLElement>) => {
    cancelPress();
    longPressed.current = false;
    if (event.pointerType === "mouse") return;
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setMenuOpen(true);
    }, LONG_PRESS_MS);
  };

  return (
    <>
      {/* iOS answers a held link with a preview of its own. */}
      <div className="select-none [-webkit-touch-callout:none]">
        <CardLink
          to="/topics/$topicId"
          params={{ topicId: topic.id }}
          onContextMenu={(event) => {
            event.preventDefault();
            cancelPress();
            setMenuOpen(true);
          }}
          onPointerDown={startPress}
          onPointerUp={cancelPress}
          onTouchEnd={(event) => {
            // The lift clicks whatever is under the finger by then: the backdrop,
            // which closes the menu, or an item of it.
            if (longPressed.current) event.preventDefault();
          }}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          onClick={(event) => {
            // The finger lifted off a long press still clicks the link.
            if (longPressed.current) event.preventDefault();
            longPressed.current = false;
          }}
        >
          <span className={CARD_TITLE_CLASS}>{topic.name}</span>
          {topic.description === null ? null : (
            <span className={CARD_META_CLASS}>{topic.description}</span>
          )}
        </CardLink>
      </div>
      {error === undefined ? null : <div className="mt-sm">{error}</div>}
      <ActionMenu
        label={topic.name}
        placement="bare"
        hideTrigger
        open={menuOpen}
        onOpenChange={setMenuOpen}
      >
        <ActionMenuItem icon="edit" onSelect={() => onEdit(topic)}>
          トピックを編集
        </ActionMenuItem>
        <ActionMenuItem
          icon="delete"
          tone="danger"
          onSelect={() => onDelete(topic)}
        >
          トピックを削除
        </ActionMenuItem>
      </ActionMenu>
    </>
  );
}
