import { act, fireEvent, screen, within } from "@testing-library/react";
import { type ReactElement, useState } from "react";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { RelatedMemos } from "@/components/topics/RelatedMemos";
import { TopicDocuments } from "@/components/topics/TopicDocuments";
import { documentRow, relatedMemo, TODAY } from "./fixtures";

const mocks = vi.hoisted(() => ({
  loadMemoToEditFn: vi.fn(() => new Promise(() => {})),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  loadMemoToEditFn: mocks.loadMemoToEditFn,
  editMemoFn: vi.fn(),
}));

const draw = (element: ReactElement) =>
  renderWithRouter(withShell(element, TODAY), { path: "/topics/$topicId" });

describe("TopicDocuments", () => {
  it("links each document by its title, with when it changed and how many memos it came from", async () => {
    const { expectInternalHrefsToResolve } = await draw(
      <TopicDocuments
        topicId="t1"
        documents={[documentRow("d1", "方針", 3), documentRow("d2", "経緯")]}
      />,
    );
    const section = screen.getByRole("region", { name: "ドキュメント" });
    const items = within(section).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "方針1月1日 23:00　·　元になったメモ 3件",
      "経緯1月1日 23:00　·　元になったメモ 0件",
    ]);
    expect(
      within(items[0] as HTMLElement)
        .getByRole("link")
        .getAttribute("href"),
    ).toBe("/documents/d1");
    expect(
      within(section)
        .getByRole("link", { name: "ドキュメントを作成" })
        .getAttribute("href"),
    ).toBe("/topics/t1/documents/new");
    expectInternalHrefsToResolve();
  });

  it("says that there is none yet, with one way to make the first", async () => {
    await draw(<TopicDocuments topicId="t1" documents={[]} />);
    const section = screen.getByRole("region", { name: "ドキュメント" });
    expect(section.textContent).toContain(
      "このトピックにはまだドキュメントがありません。",
    );
    expect(within(section).queryByRole("list")).toBeNull();
    const links = within(section).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "ドキュメントを作成",
    ]);
    expect(links[0]?.getAttribute("href")).toBe("/topics/t1/documents/new");
  });
});

describe("RelatedMemos", () => {
  // jsdom has no layout and so no `scrollIntoView`.
  const scrolled = vi.fn();
  beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled(this.id);
    };
  });
  afterEach(() => {
    scrolled.mockReset();
  });
  afterAll(() => {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("opens a memo's edit, and tells a deleted one without its text or a way to open it", async () => {
    await draw(
      <RelatedMemos
        memos={[relatedMemo("m1", "抜粋"), relatedMemo("m2", "秘密", true)]}
      />,
    );
    const section = screen.getByRole("region", { name: "関連メモ" });
    const [live, deleted] = within(section).getAllByRole("listitem");
    const row = within(live as HTMLElement).getByRole("button");
    expect(row.textContent).toBe("1月1日 23:00抜粋");
    expect(deleted?.textContent).toBe("削除済みのメモ");
    expect(deleted?.getAttribute("aria-disabled")).toBe("true");
    expect(within(deleted as HTMLElement).queryByRole("button")).toBeNull();
    fireEvent.click(row);
    expect(mocks.loadMemoToEditFn).toHaveBeenCalledWith({
      data: { memoId: "m1" },
    });
    expect(screen.getByRole("dialog", { name: "メモを編集" })).toBeTruthy();
  });

  it("writes when a memo was posted in the grey of supplementary text", async () => {
    await draw(<RelatedMemos memos={[relatedMemo("m1", "抜粋")]} />);
    const look = screen.getByText("1月1日 23:00").classList;
    expect(look.contains("text-meta")).toBe(true);
    expect(look.contains("text-muted")).toBe(true);
    expect(look.contains("font-semibold")).toBe(false);
  });

  it("is not there without a memo", async () => {
    await draw(<RelatedMemos memos={[]} />);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it.each([
    ["scrolls to itself once streamed in", "/topics/t1#related-memos", true],
    ["stays where it is without the hash", "/topics/t1", false],
    ["stays where it is for another hash", "/topics/t1#main", false],
  ])("%s", async (_, address, scrolls) => {
    let arrive: () => void = () => {};
    function Streamed() {
      const [there, setThere] = useState(false);
      arrive = () => setThere(true);
      return there ? (
        <RelatedMemos memos={[relatedMemo("m1", "抜粋")]} />
      ) : null;
    }
    const { router } = await draw(<Streamed />);
    await act(async () => router.history.push(address));
    // The router's own scroll to the hash has come and gone by now.
    scrolled.mockReset();
    act(() => arrive());
    expect(scrolled.mock.calls).toEqual(scrolls ? [["related-memos"]] : []);
  });
});
