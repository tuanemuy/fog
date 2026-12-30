import { Link } from "@tanstack/react-router";
import { Icon } from "@/components/ui/Icon";
import { useToday } from "@/components/ui/Today";
import { formatDateTime } from "@/presentation/time";

/** The memo a conversation is about, as it reads now, on the way to it. */
export function AttachedMemoCard({
  title,
  memoId,
  memo,
}: Readonly<{
  title: string;
  memoId: string;
  memo: Readonly<{ body: string; postedAt: Date }> | null;
}>) {
  const today = useToday();
  if (memo === null) {
    return (
      <p className="font-base text-control font-medium text-muted">
        削除されたメモ
      </p>
    );
  }
  return (
    <Link
      to="/"
      search={{ memo: memoId }}
      className="flex flex-col gap-sm rounded-lg bg-surface p-xl font-base text-ink transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus"
    >
      <span className="flex items-center gap-md text-label font-medium">
        <span className="min-w-[0] flex-1">
          {`${title}　·　`}
          <time dateTime={memo.postedAt.toISOString()}>
            {formatDateTime(memo.postedAt, today)}
          </time>
        </span>
        <Icon name="arrow" size="lg" />
      </span>
      <span className="line-clamp-3 whitespace-pre-wrap text-control font-medium text-muted wrap-anywhere">
        {memo.body}
      </span>
    </Link>
  );
}
