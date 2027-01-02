import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

/** What stands between the user and going on, with the one way past it. */
export function NoticeCard({
  title,
  children,
  action,
}: Readonly<{ title: string; children?: ReactNode; action?: ReactNode }>) {
  return (
    <Card>
      <p className="text-label font-medium text-ink wrap-anywhere">{title}</p>
      {children === undefined ? null : (
        <p className="mt-sm text-body font-medium text-muted wrap-anywhere">
          {children}
        </p>
      )}
      {action === undefined ? null : (
        <div className="mt-md flex flex-wrap items-center gap-md">{action}</div>
      )}
    </Card>
  );
}
