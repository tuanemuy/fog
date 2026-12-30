import type {
  DocumentDetailView,
  SourceMemoView,
} from "@repo/core/application/knowledge/view";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { DocumentFeed } from "@/components/documents/DocumentFeed";
import {
  NOW,
  revisionMeta,
  topicDetail,
  topicView,
} from "@/components/topics/__tests__/fixtures";
import { DOCUMENT } from "./fixtures";

const mocks = vi.hoisted(() => ({
  loaders: [] as Array<ReturnType<typeof vi.fn>>,
  loadMemoToEditFn: vi.fn(() => new Promise(() => {})),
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
  loadMemoToEditFn: mocks.loadMemoToEditFn,
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: async () => "u1",
}));

// `serverData` runs at module load: DocumentFeed's three loaders, in the
// order it declares them (document, sources, topic).
vi.mock("@/presentation/serverAction", () => ({
  serverData: () => {
    const loader = vi.fn();
    mocks.loaders.push(loader);
    return loader;
  },
}));

afterEach(() => {
  for (const loader of mocks.loaders) loader.mockReset();
});

const source = (
  memoId: string,
  snippet: string,
  deleted = false,
): SourceMemoView => ({
  memoId,
  snippet,
  postedAt: NOW,
  deleted,
  linkedAt: NOW,
});

async function drawDocument({
  document = DOCUMENT,
  sources = [],
}: {
  document?: DocumentDetailView;
  sources?: readonly SourceMemoView[];
} = {}) {
  const [loadDocument, loadSources, loadTopic] = mocks.loaders;
  loadDocument?.mockResolvedValue(document);
  loadSources?.mockResolvedValue({ sourceMemos: sources });
  loadTopic?.mockResolvedValue(
    topicDetail({
      topic: topicView("t1", "ブランド刷新"),
      lastUpdate: {
        documentId: "d-other",
        revision: revisionMeta({
          actor: { kind: "aiClient", clientName: "別の文書の書き手" },
        }),
      },
    }),
  );
  const rendered = await renderWithRouter(
    withShell(await DocumentFeed({ documentId: "d1" })),
    { path: "/documents/$documentId" },
  );
  expect(loadTopic).toHaveBeenCalledWith("u1", "t1");
  return rendered;
}

describe("DocumentFeed", () => {
  it("heads the document with its title, under the topic it belongs to", async () => {
    const { expectInternalHrefsToResolve } = await drawDocument();
    const article = screen.getByRole("article", { name: "サイト構成の方針" });
    const topic = within(article).getByRole("link", { name: "ブランド刷新" });
    expect(topic.getAttribute("href")).toBe("/topics/t1");
    const heading = within(article).getByRole("heading", {
      level: 2,
      name: "サイト構成の方針",
    });
    expect(
      topic.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The page's `h1` is the header's 「ドキュメント」, which the shell draws.
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expectInternalHrefsToResolve();
  });

  it.each([
    [{ kind: "user" }, "あなた"],
    [{ kind: "aiClient", clientName: "Claude Desktop" }, "Claude Desktop"],
  ] as const)(
    "tells when it last changed and by whom (%o)",
    async (actor, name) => {
      await drawDocument({
        document: {
          ...DOCUMENT,
          updatedAt: new Date("2026-05-05T00:00:00Z"),
          lastRevision: revisionMeta({ actor }),
        },
      });
      const time = screen.getByRole("article").querySelector("time");
      expect(time?.getAttribute("dateTime")).toBe(NOW.toISOString());
      expect(time?.parentElement?.textContent).toBe(`1月1日 23:00　·　${name}`);
    },
  );

  it("sets the body as Markdown, and offers 編集 and 履歴 under it", async () => {
    await drawDocument();
    const article = screen.getByRole("article");
    expect(within(article).getByRole("heading", { name: "構成" })).toBeTruthy();
    expect(
      within(article)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["トップ", "事例"]);
    expect(
      ["編集", "履歴"].map((name) =>
        within(article).getByRole("link", { name }).getAttribute("href"),
      ),
    ).toEqual(["/documents/d1/edit", "/documents/d1/history"]);
  });

  it("lists the memos it came from, each opening its edit, one in the trash without its text or a way to open it", async () => {
    await drawDocument({
      sources: [source("m1", "ワイヤーフレーム"), source("m2", "秘密", true)],
    });
    const section = screen.getByRole("region", { name: "元になったメモ" });
    const [live, deleted] = within(section).getAllByRole("listitem");
    const row = within(live as HTMLElement).getByRole("button");
    expect(row.textContent).toBe("1月1日　23:00ワイヤーフレーム");
    expect(deleted?.textContent).toBe("削除済みのメモ");
    expect(deleted?.getAttribute("aria-disabled")).toBe("true");
    expect(within(deleted as HTMLElement).queryByRole("button")).toBeNull();
    fireEvent.click(row);
    expect(mocks.loadMemoToEditFn).toHaveBeenCalledWith({
      data: { memoId: "m1" },
    });
    expect(screen.getByRole("dialog", { name: "メモを編集" })).toBeTruthy();
  });

  it("leaves the section out without a source", async () => {
    await drawDocument();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("names this document's own last change in the rail, not the topic's newest", async () => {
    await drawDocument();
    const rail = screen.getByRole("complementary");
    expect(rail.textContent).toContain("1月1日　23:00 · あなた");
    expect(rail.textContent).not.toContain("別の文書の書き手");
    expect(
      within(rail)
        .getByRole("link", { name: "変更履歴を見る" })
        .getAttribute("href"),
    ).toBe("/documents/d1/history");
  });

  it("puts the document's menu into the header", async () => {
    await drawDocument();
    expect(
      within(screen.getByRole("banner")).getByRole("button", {
        name: "ドキュメントの操作",
      }),
    ).toBeTruthy();
  });
});
