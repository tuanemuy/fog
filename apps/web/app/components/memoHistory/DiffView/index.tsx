import { Icon } from "@/components/ui/Icon";
import { type DiffLine, toDiffLines } from "@/presentation/diff";

/** One side of a comparison. A memo has no title. */
export type RevisionContent = Readonly<{ title?: string; body: string }>;

const LINE_TEXT_CLASS =
  "min-w-[0] flex-1 pt-2xs whitespace-pre-wrap wrap-anywhere no-underline";

const MARK_CLASS =
  "flex size-2xl shrink-0 items-center justify-center rounded-sm";

function Line({ line }: Readonly<{ line: DiffLine }>) {
  switch (line.kind) {
    case "added":
      return (
        <>
          <span className={`${MARK_CLASS} bg-done`}>
            <Icon name="plus" size="lg" />
          </span>
          <span className="sr-only">追加: </span>
          <ins className={LINE_TEXT_CLASS}>{line.text}</ins>
        </>
      );
    case "removed":
      return (
        <>
          <span className={`${MARK_CLASS} bg-canvas`}>
            <Icon name="minus" size="lg" />
          </span>
          <span className="sr-only">削除: </span>
          <del className={`${LINE_TEXT_CLASS} text-muted`}>{line.text}</del>
        </>
      );
    case "context":
    case "note":
      return (
        <>
          <span aria-hidden="true" className={MARK_CLASS} />
          <span
            className={`${LINE_TEXT_CLASS} ${line.kind === "note" ? "text-muted" : ""}`}
          >
            {line.text}
          </span>
        </>
      );
  }
}

function linesOf(base: RevisionContent, target: RevisionContent): DiffLine[] {
  const title: DiffLine[] =
    base.title === target.title
      ? []
      : [
          { kind: "removed", text: base.title ?? "" },
          { kind: "added", text: target.title ?? "" },
        ];
  const body =
    base.body === target.body ? [] : toDiffLines(base.body, target.body);
  return [...title, ...body];
}

/**
 * What changed between two versions, line by line: the title's change first,
 * when it has one. The sign is spoken as a word, since the mark is an icon and
 * its colour is not read.
 */
export function DiffView({
  base,
  target,
}: Readonly<{ base: RevisionContent; target: RevisionContent }>) {
  const lines = linesOf(base, target);
  return (
    <div className="flex flex-col gap-md rounded-lg bg-surface p-xl font-base text-body font-medium">
      {lines.length === 0 ? (
        <p>選んだ2件の内容は同じです。</p>
      ) : (
        lines.map((line, index) => (
          <div
            // Lines carry no identity of their own; their position is it.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={index}
            className="flex items-start gap-md"
          >
            <Line line={line} />
          </div>
        ))
      )}
    </div>
  );
}
