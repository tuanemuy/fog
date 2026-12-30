import type { ReactNode } from "react";

/** The words of a control that leads on, with the arrow a screen reader skips. */
export function ArrowText({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      {children} <span aria-hidden="true">→</span>
    </>
  );
}
