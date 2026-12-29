import { ButtonLink } from "@/components/ui/ButtonLink";
import { extractSerializedError } from "@/presentation/errorResponse";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { HistorySubjectMissing } from "../HistorySubject";
import { RevisionHistory } from "../RevisionHistory";

const loadRevisions = serverData(
  () => import("@repo/core/application/memo/listMemoRevisions"),
  async (
    { container },
    { listMemoRevisions },
    userId: string,
    memoId: string,
  ) => listMemoRevisions({ container, input: { userId, memoId } }),
);

function MemoHistoryNotFound() {
  return (
    <HistorySubjectMissing title="メモが見つかりません">
      <ButtonLink variant="text-sm" to="/">
        タイムラインへ →
      </ButtonLink>
    </HistorySubjectMissing>
  );
}

/**
 * The streamed leaf of `/memos/:id/history`. Absence is a screen state,
 * not an error page, so `NotFoundError` is caught after the guard has
 * classified it; everything else keeps propagating. A trashed memo still has
 * a history to answer with, but this screen reads it as absent.
 */
export async function MemoHistoryFeed({ memoId }: { memoId: string }) {
  let view: Awaited<ReturnType<typeof loadRevisions>>;
  try {
    view = await guardStreamedRender(async () => {
      const { requireUserId } = await import("@/presentation/currentUser");
      const userId = await requireUserId();
      return loadRevisions(userId, memoId);
    });
  } catch (error) {
    if (extractSerializedError(error).kind === "notFound") {
      return <MemoHistoryNotFound />;
    }
    throw error;
  }
  if (view.memo.isTrashed) return <MemoHistoryNotFound />;
  return (
    <RevisionHistory
      key={memoId}
      memoId={view.memoId}
      memo={view.memo}
      revisions={view.revisions}
    />
  );
}
