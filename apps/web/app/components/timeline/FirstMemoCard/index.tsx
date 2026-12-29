"use client";

import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

const EXAMPLE = "朝8時に鴨川を散歩して、喫茶 水音で朝ごはん。";

/** The timeline before the first memo: an invitation and a memo to start from. */
export function FirstMemoCard({
  onTry,
}: Readonly<{ onTry: (example: string) => void }>) {
  return (
    <Card>
      <p className="text-label font-medium">最初のメモを書いてみよう</p>
      <p className="mt-md text-body font-medium text-muted">
        気になることを、ひとことだけ。
      </p>
      <div className="mt-md flex flex-col gap-xs py-sm">
        <p className="text-control font-medium text-muted">たとえば</p>
        <p className="text-body font-medium">{EXAMPLE}</p>
      </div>
      <button
        type="button"
        onClick={() => onTry(EXAMPLE)}
        className="mt-md flex w-full cursor-pointer items-center gap-sm rounded-lg bg-canvas h-item px-lg text-body font-medium transition-colors hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Icon name="edit" size="lg" />
        <span className="flex-1 text-left">この例文で試す</span>
        <span className="flex shrink-0 text-muted">
          <Icon name="arrow" size="lg" />
        </span>
      </button>
    </Card>
  );
}
