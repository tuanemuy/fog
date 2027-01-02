import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { DocumentEditor } from "@/components/documents/DocumentEditor";
import {
  LOCK_FAILURE,
  NOW,
  revisionMeta,
  SYSTEM_ERROR,
} from "@/components/topics/__tests__/fixtures";
import { DOCUMENT } from "./fixtures";

const mocks = vi.hoisted(() => ({
  editDocumentFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/documents/actions", () => ({
  createDocumentFn: vi.fn(),
  editDocumentFn: mocks.editDocumentFn,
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

afterEach(() => {
  vi.resetAllMocks();
});

const SAVED = {
  result: "saved",
  latestRevision: 3,
  version: 4,
  updatedAt: NOW,
  conflict: null,
};

const CONFLICT = {
  result: "conflict",
  latestRevision: 3,
  version: 5,
  updatedAt: NOW,
  conflict: {
    currentTitle: "AI のタイトル",
    currentBody: "AI が書いた本文",
    currentVersion: 5,
    latestRevision: revisionMeta({
      revisionNumber: 3,
      actor: { kind: "aiClient", clientName: "Claude Desktop" },
      changeReason: "要約を追加",
    }),
  },
};

async function draw() {
  const rendered = await renderWithRouter(
    withShell(
      <DocumentEditor
        document={{ ...DOCUMENT, title: "方針", body: "本文" }}
        topicName="読書メモ"
      />,
    ),
    { path: "/documents/$documentId/edit" },
  );
  const form = screen.getByRole("form", { name: "ドキュメントを編集" });
  return {
    ...rendered,
    navigate: vi.spyOn(rendered.router, "navigate"),
    invalidate: vi.spyOn(rendered.router, "invalidate"),
    form,
    title: within(form).getByLabelText("タイトル") as HTMLInputElement,
    body: within(form).getByLabelText("本文") as HTMLTextAreaElement,
    reason: within(form).getByLabelText("変更理由（任意）") as HTMLInputElement,
    submit: () =>
      within(form).getAllByRole("button").at(-1) as HTMLButtonElement,
  };
}

const sent = (overrides: object) => ({
  data: {
    documentId: "d1",
    title: "方針",
    body: "本文",
    changeReason: null,
    expectedVersion: 3,
    ...overrides,
  },
});

const TO_DOCUMENT = {
  to: "/documents/$documentId",
  params: { documentId: "d1" },
};

describe("DocumentEditor", () => {
  it("opens with the document under a header the shell draws, and takes no source memos", async () => {
    const { form, title, body, submit } = await draw();
    expect(title.value).toBe("方針");
    expect(body.value).toBe("本文");
    expect(submit().textContent).toBe("保存");
    expect(submit().disabled).toBe(false);
    expect(form.textContent).toContain("保存先　読書メモ");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.queryByText(/元になるメモ/)).toBeNull();
  });

  it("tells what an unwritten reason is recorded as, for as long as it is unwritten", async () => {
    const { reason } = await draw();
    const note = screen.getByText("未入力の場合は「手動編集」と記録されます。");
    expect(reason.getAttribute("aria-describedby")).toBe(note.id);
    fireEvent.change(reason, { target: { value: "見直し" } });
    expect(screen.queryByText(/手動編集/)).toBeNull();
    expect(reason.hasAttribute("aria-describedby")).toBe(false);
  });

  it("holds the save while the title is blank", async () => {
    const { form, title, submit } = await draw();
    fireEvent.change(title, { target: { value: " " } });
    expect(screen.getByRole("alert").textContent).toBe(
      "タイトルを入力してください",
    );
    expect(submit().disabled).toBe(true);
    fireEvent.submit(form);
    expect(mocks.editDocumentFn).not.toHaveBeenCalled();
  });

  it("saves on the version it opened with, and returns to a fresh document in the form's place", async () => {
    mocks.editDocumentFn.mockResolvedValue(SAVED);
    const { form, body, reason, navigate, invalidate } = await draw();
    fireEvent.change(body, { target: { value: "書き直し" } });
    fireEvent.change(reason, { target: { value: " 見直し " } });
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledExactlyOnceWith({
        ...TO_DOCUMENT,
        replace: true,
      }),
    );
    expect(mocks.editDocumentFn).toHaveBeenCalledExactlyOnceWith(
      sent({ body: "書き直し", changeReason: "見直し" }),
    );
    expect(toastsShown()).toEqual(["ドキュメントを保存しました"]);
    // `/documents/$documentId` is cached with `staleTime: Infinity`, so
    // without this the screen behind the toast is the body from before.
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("says that nothing changed when nothing did", async () => {
    mocks.editDocumentFn.mockResolvedValue({ ...SAVED, result: "unchanged" });
    const { form, navigate } = await draw();
    fireEvent.submit(form);
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(mocks.editDocumentFn).toHaveBeenCalledWith(sent({}));
    expect(toastsShown()).toEqual(["変更はありません"]);
  });

  it("asks before writing over somebody else's save, then writes on top of it", async () => {
    mocks.editDocumentFn.mockResolvedValueOnce(CONFLICT);
    mocks.editDocumentFn.mockResolvedValueOnce(SAVED);
    const { form, title, body, submit, navigate } = await draw();
    fireEvent.change(body, { target: { value: "私の本文" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "編集中にClaude Desktopがドキュメントを更新しました。あなたの編集内容で上書きしますか？" +
        "「AI のタイトル」　·　1月1日 23:00　·　変更理由: 要約を追加",
    );
    expect(
      alert.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() => expect(submit().textContent).toBe("上書き保存"));
    expect(submit().disabled).toBe(false);
    expect(body.value).toBe("私の本文");
    expect(navigate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);

    fireEvent.click(submit());
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(mocks.editDocumentFn).toHaveBeenLastCalledWith(
      sent({ body: "私の本文", expectedVersion: 5 }),
    );
    expect(toastsShown()).toEqual(["ドキュメントを保存しました"]);
  });

  it("keeps the draft with the failure at the head and refetches after a lost race", async () => {
    mocks.editDocumentFn.mockRejectedValue(LOCK_FAILURE);
    const { form, body, invalidate, navigate } = await draw();
    fireEvent.change(body, { target: { value: "draft" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("保存できませんでした。再試行");
    expect(body.value).toBe("draft");
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not refetch for any other failure, and 再試行 saves again", async () => {
    mocks.editDocumentFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.editDocumentFn.mockResolvedValueOnce(SAVED);
    const { form, invalidate, navigate } = await draw();
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expect(invalidate).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the draft when the session has ended, and 再試行 saves it after a login in another tab", async () => {
    mocks.editDocumentFn.mockRejectedValueOnce(sessionEnded());
    mocks.editDocumentFn.mockResolvedValueOnce(SAVED);
    const { form, body, reason, navigate } = await draw();
    fireEvent.change(body, { target: { value: "draft" } });
    fireEvent.change(reason, { target: { value: "理由" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expectSessionEnded(alert);
    expect(body.value).toBe("draft");
    expect(reason.value).toBe("理由");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(mocks.editDocumentFn).toHaveBeenLastCalledWith(
      sent({ body: "draft", changeReason: "理由" }),
    );
  });

  it("brings what the save turned up into view, each time", async () => {
    // jsdom has no layout and so no `scrollIntoView`.
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled(this.textContent);
    };
    try {
      mocks.editDocumentFn.mockResolvedValue(CONFLICT);
      const { form } = await draw();
      expect(scrolled).not.toHaveBeenCalled();
      fireEvent.submit(form);
      await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
      expect(scrolled.mock.calls[0]?.[0]).toContain("上書きしますか？");
      // A second writer in between: the same notice again, off the screen.
      fireEvent.submit(form);
      await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(2));
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("leaves for the document on キャンセル when there is nothing to go back to", async () => {
    const { navigate } = await draw();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith(TO_DOCUMENT);
    expect(mocks.editDocumentFn).not.toHaveBeenCalled();
  });
});
