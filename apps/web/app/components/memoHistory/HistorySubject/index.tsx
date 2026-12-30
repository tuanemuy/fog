import type { ReactNode } from "react";

/** What the history is of, on the bare canvas above it: its name, then what tells it apart. */
export function HistorySubject({
  title,
  children,
}: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <div className="flex flex-col items-start gap-sm py-xs font-base">
      <h2 className="text-card font-medium wrap-anywhere">{title}</h2>
      {children}
    </div>
  );
}

/** The history's subject is gone, or never was: the sentence and one way on. */
export function HistorySubjectMissing({
  title,
  children,
}: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <div className="flex flex-col items-start gap-sm py-xs font-base">
      <p className="text-label font-medium">{title}</p>
      <p className="text-body font-medium text-muted">
        すでに削除されたか、URLが間違っています。
      </p>
      <span className="-my-xs flex">{children}</span>
    </div>
  );
}
