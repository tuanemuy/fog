import type { ReactNode } from "react";
import { LoadingRegion } from "@/components/ui/LoadingRegion";

const BAR_CLASS = "block h-bar-row rounded-full bg-line";
const HEAD_BAR_CLASS = `${BAR_CLASS} w-bar-row-w`;

/** Bars in the box of the line they stand for, so the rows keep their height. */
function Line({
  step,
  children,
  end,
}: Readonly<{ step: string; children: ReactNode; end?: ReactNode }>) {
  return (
    <span className={`flex items-center justify-between ${step}`}>
      {children}
      {"\u200b"}
      {end}
    </span>
  );
}

function Row({ kind }: Readonly<{ kind: "document" | "memo" }>) {
  return (
    <div className="flex flex-col gap-sm border-b border-line pt-xs pb-lg">
      <Line step="text-control" end={<span className={HEAD_BAR_CLASS} />}>
        <span className={HEAD_BAR_CLASS} />
      </Line>
      {kind === "document" ? (
        <Line step="text-label">
          <span className={`${BAR_CLASS} w-1/3 lg:w-1/5`} />
        </Line>
      ) : null}
      <span className="flex flex-col">
        <Line step="text-body">
          <span className={`${BAR_CLASS} w-11/12 lg:w-4/5`} />
        </Line>
        <span className="lg:hidden">
          <Line step="text-body">
            <span className={`${BAR_CLASS} w-1/2`} />
          </Line>
        </span>
      </span>
      {kind === "document" ? (
        <Line step="text-meta">
          <span className={HEAD_BAR_CLASS} />
        </Line>
      ) : null}
    </div>
  );
}

/** The results while they are read: a document, two memos and a document. */
export function ResultsSkeleton() {
  return (
    <LoadingRegion>
      <div className="flex flex-col gap-md" data-skeleton="">
        <Row kind="document" />
        <Row kind="memo" />
        <Row kind="memo" />
        <Row kind="document" />
      </div>
    </LoadingRegion>
  );
}
