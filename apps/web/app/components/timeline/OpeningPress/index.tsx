"use client";

import { type MouseEvent, type ReactNode, useRef } from "react";

/**
 * Around an editor that a press on a memo opens. The press may be the first of
 * a double click, whose second lands on whatever the editor draws there:
 * キャンセル, or 保存. The rest of that click is dropped.
 */
export function OpeningPress({ children }: Readonly<{ children: ReactNode }>) {
  const opening = useRef(true);
  const dropRest = (event: MouseEvent<HTMLElement>) => {
    if (event.detail <= 1) opening.current = false;
    if (!opening.current) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div
      className="contents"
      onMouseDownCapture={dropRest}
      onClickCapture={dropRest}
    >
      {children}
    </div>
  );
}
