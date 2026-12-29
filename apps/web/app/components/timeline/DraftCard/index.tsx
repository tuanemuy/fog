"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useMemoComposer } from "../MemoComposer";

/** The unposted memo this browser keeps, on top of the timeline. */
export function DraftCard() {
  const { draft, open } = useMemoComposer();
  if (draft === null) return null;
  return (
    <div className="pb-2xl">
      <Card>
        <div className="flex items-center justify-between gap-md">
          <p className="text-control font-medium text-muted">
            下書き　·　未投稿
          </p>
          <Button variant="text-sm" onClick={() => open()}>
            続きを書く
          </Button>
        </div>
        <p className="mt-xs truncate text-body font-medium">{draft}</p>
      </Card>
    </div>
  );
}
