import {
  NotFoundError,
  SystemError,
  SystemErrorCode,
} from "@repo/core/application/errors";
import { screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  renderWithRouter,
  type StubPath,
} from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { DocumentComposerFeed } from "@/components/documents/DocumentComposerFeed";
import { DocumentEditorFeed } from "@/components/documents/DocumentEditorFeed";
import { DocumentFeed } from "@/components/documents/DocumentFeed";
import { DocumentHistoryFeed } from "@/components/documents/DocumentHistoryFeed";
import {
  revisionMeta,
  topicDetail,
} from "@/components/topics/__tests__/fixtures";
import { TopicDetailFeed } from "@/components/topics/TopicDetailFeed";
import { TopicsBoard } from "@/components/topics/TopicsBoard";
import { TopicsFeed } from "@/components/topics/TopicsFeed";
import { LoadProvider } from "@/components/ui/Loaded";

const mocks = vi.hoisted(() => ({
  requireUserId: vi.fn(async () => "u1"),
  /** The leaves' loaders, by the usecase each imports. */
  loaders: new Map<string, ReturnType<typeof vi.fn>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/documents/actions", () => ({
  createDocumentFn: vi.fn(),
  editDocumentFn: vi.fn(),
  trashDocumentFn: vi.fn(),
  rollbackDocumentFn: vi.fn(),
  diffDocumentRevisionsFn: vi.fn(),
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

vi.mock("@/components/topics/actions", () => ({
  createTopicFn: vi.fn(),
  updateTopicFn: vi.fn(),
  trashTopicFn: vi.fn(),
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: mocks.requireUserId,
}));

// The guard's redaction and logging are the middleware's tests; here it
// only has to let the failure through as the leaf sees it.
vi.mock("@/presentation/errorResponseMiddleware", () => ({
  guardStreamedRender: (load: () => Promise<unknown>) => load(),
}));

// A loader is known by the usecase its first argument imports, so two leaves
// reading the same one share the stub.
vi.mock("@/presentation/serverAction", () => ({
  serverData: (load: () => unknown) => {
    const usecase =
      /application\/\w+\/(\w+)/.exec(load.toString())?.[1] ?? load.toString();
    const loader = mocks.loaders.get(usecase) ?? vi.fn();
    mocks.loaders.set(usecase, loader);
    return loader;
  },
}));

function loader(usecase: string) {
  const found = mocks.loaders.get(usecase);
  if (found === undefined) {
    throw new Error(`no leaf loads ${usecase}: ${[...mocks.loaders.keys()]}`);
  }
  return found;
}

afterEach(() => {
  for (const stub of mocks.loaders.values()) stub.mockReset();
});

const NOW = new Date("2026-01-01T14:00:00Z");
const DOCUMENT = {
  id: "d1",
  topicId: "t1",
  title: "要約",
  body: "本文",
  latestRevision: 2,
  version: 3,
  createdAt: NOW,
  updatedAt: NOW,
  lastRevision: revisionMeta(),
};

type Leaf = Readonly<{
  name: string;
  path: StubPath;
  /** The usecase whose answer decides whether the subject is there. */
  subject: string;
  draw: (id: string) => Promise<ReactElement>;
  sentence: string;
  /** The heading the leaf itself gives the page; `null` where the shell does. */
  heading: string | null;
}>;

// The routes validate the id as a 1–200 character string and hand it to these
// leaves; an id that names nothing (unknown, trashed, another user's — the
// object answers the same) comes back as a notFound, which the leaf draws as
// a state of the screen.
const LEAVES: readonly Leaf[] = [
  {
    name: "TopicDetailFeed",
    path: "/topics/$topicId",
    subject: "getTopic",
    draw: (topicId) => TopicDetailFeed({ topicId }),
    sentence: "トピックが見つかりません",
    heading: "トピック",
  },
  {
    name: "DocumentFeed",
    path: "/documents/$documentId",
    subject: "getDocument",
    draw: (documentId) => DocumentFeed({ documentId }),
    sentence: "ドキュメントが見つかりません",
    heading: null,
  },
  {
    name: "DocumentEditorFeed",
    path: "/documents/$documentId/edit",
    subject: "getDocument",
    draw: (documentId) => DocumentEditorFeed({ documentId }),
    sentence: "ドキュメントが見つかりません",
    heading: null,
  },
  {
    name: "DocumentComposerFeed",
    path: "/topics/$topicId/documents/new",
    subject: "getTopic",
    draw: (topicId) => DocumentComposerFeed({ topicId }),
    sentence: "作成先トピックが見つかりません",
    heading: "新しいドキュメント",
  },
];

describe.each(LEAVES)("$name without its subject", (leaf) => {
  it("draws the absence as a state of the screen, with a way back", async () => {
    loader(leaf.subject).mockRejectedValue(
      new NotFoundError("NOT_FOUND", "not there"),
    );
    await renderWithRouter(withShell(await leaf.draw("missing")), {
      path: leaf.path,
    });
    expect(loader(leaf.subject)).toHaveBeenCalledWith("u1", "missing");
    expect(screen.getByText(leaf.sentence)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "トピック一覧へ" }).getAttribute("href"),
    ).toBe("/topics");
    expect(
      screen.queryByRole("heading", { level: 1 })?.textContent ?? null,
    ).toBe(leaf.heading);
    expect(screen.getByRole("complementary").textContent).toBe("");
  });

  it("lets any other failure through to the route's error boundary", async () => {
    loader(leaf.subject).mockRejectedValue(
      new SystemError(SystemErrorCode.DatabaseError, "down"),
    );
    await expect(leaf.draw("any")).rejects.toThrow("down");
  });
});

describe("DocumentHistoryFeed without its document", () => {
  it("draws the absence as a state of the screen", async () => {
    for (const stub of mocks.loaders.values()) {
      stub.mockRejectedValue(new NotFoundError("NOT_FOUND", "not there"));
    }
    await renderWithRouter(
      withShell(await DocumentHistoryFeed({ documentId: "missing" })),
      { path: "/documents/$documentId/history" },
    );
    expect(screen.getByText("ドキュメントが見つかりません")).toBeTruthy();
  });
});

describe("the leaves with their subject", () => {
  it("TopicsFeed draws the topics it loads", async () => {
    loader("listTopics").mockResolvedValue({
      topics: [{ ...topicDetail().topic, documents: [] }],
    });
    await renderWithRouter(
      withShell(
        <TopicsBoard loadId={0}>
          <LoadProvider value={0}>{await TopicsFeed()}</LoadProvider>
        </TopicsBoard>,
      ),
      { path: "/topics" },
    );
    expect(loader("listTopics")).toHaveBeenCalledWith("u1");
    expect(screen.getByRole("link", { name: "読書メモ" })).toBeTruthy();
  });

  it("TopicDetailFeed draws the topic", async () => {
    loader("getTopic").mockResolvedValue(topicDetail());
    await renderWithRouter(
      withShell(await TopicDetailFeed({ topicId: "t1" })),
      { path: "/topics/$topicId" },
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "読書メモ",
    );
    expect(screen.getByRole("main").dataset.railHidden).toBe("false");
  });

  it("DocumentEditorFeed opens the editor on the document, and names its own last change beside it", async () => {
    loader("getDocument").mockResolvedValue({
      ...DOCUMENT,
      lastRevision: revisionMeta({
        actor: { kind: "aiClient", clientName: "この文書の書き手" },
      }),
    });
    loader("getTopic").mockResolvedValue(topicDetail());
    await renderWithRouter(
      withShell(await DocumentEditorFeed({ documentId: "d1" })),
      { path: "/documents/$documentId/edit" },
    );
    expect(loader("getTopic")).toHaveBeenCalledWith("u1", "t1");
    const form = screen.getByRole("form", { name: "ドキュメントを編集" });
    expect(
      (within(form).getByLabelText("タイトル") as HTMLInputElement).value,
    ).toBe("要約");
    expect(form.textContent).toContain("保存先　読書メモ");
    expect(screen.getByRole("complementary").textContent).toContain(
      "この文書の書き手",
    );
  });

  it("DocumentComposerFeed opens an empty form under the topic", async () => {
    loader("getTopic").mockResolvedValue(topicDetail());
    await renderWithRouter(
      withShell(await DocumentComposerFeed({ topicId: "t1" })),
      { path: "/topics/$topicId/documents/new" },
    );
    const form = screen.getByRole("form", { name: "ドキュメントを作成" });
    expect(
      (within(form).getByLabelText("タイトル") as HTMLInputElement).value,
    ).toBe("");
    expect(
      within(screen.getByRole("complementary")).getByRole("link", {
        name: "読書メモ",
      }),
    ).toBeTruthy();
  });

  it("does not take a missing topic of a document that is there for the document's absence alone", async () => {
    loader("getDocument").mockResolvedValue(DOCUMENT);
    loader("listDocumentSourceMemos").mockResolvedValue({ sourceMemos: [] });
    loader("getTopic").mockRejectedValue(
      new SystemError(SystemErrorCode.DatabaseError, "down"),
    );
    await expect(DocumentFeed({ documentId: "d1" })).rejects.toThrow("down");
  });
});
