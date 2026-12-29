import type {
  DocumentRevisionMetaView,
  RelatedMemoView,
  TopicDetailDocumentView,
  TopicDetailView,
  TopicView,
  TopicWithDocumentsView,
} from "@repo/core/application/knowledge/view";
import { AppServerError } from "@/presentation/errorResponse";

/** 23:00 on 1 January 2026, as the screens show it. */
export const NOW = new Date("2026-01-01T14:00:00Z");
export const TODAY = "2026-06-20";

export function topicView(
  id: string,
  name: string,
  overrides: Partial<TopicView> = {},
): TopicView {
  return {
    id,
    name,
    description: null,
    status: "active",
    version: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function topic(
  id: string,
  name: string,
  overrides: Partial<TopicWithDocumentsView> = {},
): TopicWithDocumentsView {
  return { ...topicView(id, name), documents: [], ...overrides };
}

export function documentRow(
  id: string,
  title: string,
  sourceMemoCount = 0,
): TopicDetailDocumentView {
  return { id, title, updatedAt: NOW, sourceMemoCount };
}

export function relatedMemo(
  memoId: string,
  snippet: string,
  deleted = false,
): RelatedMemoView {
  return { memoId, snippet, postedAt: NOW, deleted };
}

export function revisionMeta(
  overrides: Partial<DocumentRevisionMetaView> = {},
): DocumentRevisionMetaView {
  return {
    revisionNumber: 2,
    actor: { kind: "user" },
    changeReason: "手動編集",
    createdAt: NOW,
    ...overrides,
  };
}

/** A topic with one document, unless told otherwise. */
export function topicDetail(
  overrides: Partial<TopicDetailView> = {},
): TopicDetailView {
  return {
    topic: topicView("t1", "読書メモ"),
    documents: [documentRow("d1", "要約", 2)],
    relatedMemos: [],
    lastUpdate: { documentId: "d1", revision: revisionMeta() },
    ...overrides,
  };
}

export const SYSTEM_ERROR = new AppServerError({
  kind: "system",
  code: "X",
  message: "x",
  retryable: true,
});

export const LOCK_FAILURE = new AppServerError({
  kind: "conflict",
  code: "OPTIMISTIC_LOCK_FAILURE",
  message: "x",
  retryable: true,
});

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
