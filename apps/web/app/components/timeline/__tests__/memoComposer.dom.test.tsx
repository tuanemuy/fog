import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  renderWithRouter,
  type StubPath,
} from "@/components/__tests__/renderWithRouter";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import { DraftCard } from "@/components/timeline/DraftCard";
import {
  MemoComposerProvider,
  useMemoComposer,
} from "@/components/timeline/MemoComposer";
import {
  readMemoDraft,
  writeMemoDraft,
} from "@/components/timeline/MemoComposer/draftStore";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  postMemoFn: vi.fn<(input: { data: { body: string } }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: mocks.postMemoFn,
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  mocks.postMemoFn.mockReset();
  window.localStorage.clear();
});

const OWNER = "user-1";
const FAILED = "投稿できませんでした。接続を確認して、もう一度お試しください。";

function Openers() {
  const composer = useMemoComposer();
  return (
    <>
      <button type="button" onClick={() => composer.open()}>
        書く
      </button>
      <button type="button" onClick={() => composer.open("例文")}>
        例文で試す
      </button>
      <DraftCard />
      <p data-testid="just-posted">{composer.justPosted}</p>
    </>
  );
}

async function draw({
  path = "/",
  owner = OWNER,
}: {
  path?: StubPath | `/?${string}`;
  owner?: string | null;
} = {}) {
  const scroller = createRef<HTMLDivElement>();
  const result = await renderWithRouter(
    withToasts(
      <div ref={scroller}>
        <MemoComposerProvider draftOwner={owner} scroller={scroller}>
          <Openers />
        </MemoComposerProvider>
      </div>,
    ),
    { path },
  );
  const scrollTo = vi.fn();
  if (scroller.current !== null) scroller.current.scrollTo = scrollTo;
  return { ...result, scrollTo };
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const editor = () => screen.queryByRole("dialog", { name: "メモを書く" });
const field = () =>
  screen.getByRole("textbox", { name: "メモの本文" }) as HTMLTextAreaElement;
const write = (body: string) =>
  fireEvent.change(field(), { target: { value: body } });
const submit = (name = "投稿する") =>
  screen.getByRole("button", { name }) as HTMLButtonElement;
const question = () =>
  screen.queryByRole("dialog", { name: "書きかけのメモを残しますか？" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("MemoComposerProvider: posting", () => {
  it("opens an empty, focused body that cannot be posted while it is blank", async () => {
    await draw();
    expect(editor()).toBeNull();
    click("書く");
    expect(editor()).not.toBeNull();
    expect(field().value).toBe("");
    expect(document.activeElement).toBe(field());
    expect(submit().disabled).toBe(true);
    for (const blank of ["   ", "\n\n", "　"]) {
      write(blank);
      expect(submit().disabled, JSON.stringify(blank)).toBe(true);
    }
    write("朝の散歩");
    expect(submit().disabled).toBe(false);
  });

  it("writes the placeholder in the grey of every other field, and what is typed in ink", async () => {
    await draw();
    click("書く");
    expect(field().placeholder).toBe("メモを入力");
    const look = field().className.split(" ");
    expect(look.filter((name) => name.startsWith("placeholder:"))).toEqual([
      "placeholder:text-muted",
    ]);
    expect(look).toContain("text-ink");
  });

  it("stays open and holds everything until the server has the memo", async () => {
    const post = deferred<unknown>();
    mocks.postMemoFn.mockReturnValue(post.promise);
    const { router, scrollTo } = await draw();
    const invalidate = vi.spyOn(router, "invalidate");
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());

    const pending = await screen.findByRole("button", { name: "投稿中" });
    expect((pending as HTMLButtonElement).disabled).toBe(true);
    expect(field().disabled).toBe(true);
    expect(field().value).toBe("朝の散歩");
    expect(mocks.postMemoFn).toHaveBeenCalledWith({
      data: { body: "朝の散歩" },
    });
    expect(toastsShown()).toEqual([]);

    post.resolve({ memo: { id: "m1" } });
    await waitFor(() => expect(editor()).toBeNull());
    expect(toastsShown()).toEqual(["メモを投稿しました"]);
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
  });

  it("posts once for two submits in the same frame", async () => {
    mocks.postMemoFn.mockResolvedValue({ memo: { id: "m1" } });
    await draw();
    click("書く");
    write("一度だけ");
    const form = field().closest("form") as HTMLFormElement;
    // One act: the second arrives before the first has rendered anything.
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() => expect(editor()).toBeNull());
    expect(mocks.postMemoFn).toHaveBeenCalledTimes(1);
  });

  it("leaves the timeline of a day for the whole one, where the memo stands at the head", async () => {
    mocks.postMemoFn.mockResolvedValue({ memo: { id: "m1" } });
    const { router } = await draw({ path: "/?date=2026-06-18" });
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(router.state.location.pathname).toBe("/");
  });

  it("stays on the screen it was opened from", async () => {
    mocks.postMemoFn.mockResolvedValue({ memo: { id: "m1" } });
    const { router, scrollTo } = await draw({ path: "/topics" });
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());
    await waitFor(() => expect(toastsShown()).toEqual(["メモを投稿しました"]));
    expect(router.state.location.pathname).toBe("/topics");
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("MemoComposerProvider: the memo just posted", () => {
  const justPosted = () => screen.getByTestId("just-posted").textContent;
  const post = async (id: string) => {
    mocks.postMemoFn.mockResolvedValueOnce({ memo: { id } });
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());
    await waitFor(() => expect(editor()).toBeNull());
  };

  it("is the last one, until the timeline is left", async () => {
    const { router } = await draw();
    await post("m1");
    expect(justPosted()).toBe("m1");
    await post("m2");
    expect(justPosted()).toBe("m2");
    await act(() => router.navigate({ to: "/topics" }));
    expect(justPosted()).toBe("");
    await act(() => router.navigate({ to: "/" }));
    expect(justPosted()).toBe("");
  });

  it("waits for the timeline when it was posted from another screen", async () => {
    const { router } = await draw({ path: "/topics" });
    await post("m1");
    await act(() => router.navigate({ to: "/" }));
    expect(justPosted()).toBe("m1");
  });

  it("is none after a failed post", async () => {
    mocks.postMemoFn.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await draw();
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());
    await screen.findByRole("alert");
    expect(justPosted()).toBe("");
  });
});

describe("MemoComposerProvider: a failed post", () => {
  it("keeps the body, says why and turns the button into a retry", async () => {
    mocks.postMemoFn
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ memo: { id: "m1" } });
    await draw();
    click("書く");
    write("朝の散歩");
    submit().focus();
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    expect(field().value).toBe("朝の散歩");
    // The failure and the end of the submit may be two renders.
    await waitFor(() => expect(document.activeElement).toBe(field()));
    expect(field().disabled).toBe(false);

    fireEvent.click(submit("再試行"));
    await waitFor(() => expect(editor()).toBeNull());
    expect(mocks.postMemoFn).toHaveBeenLastCalledWith({
      data: { body: "朝の散歩" },
    });
    expect(toastsShown()).toEqual(["メモを投稿しました"]);
  });

  it("says what the domain refused in its own words", async () => {
    mocks.postMemoFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "BODY_TOO_LONG",
        message: "x",
      }),
    );
    await draw();
    click("書く");
    write("長い");
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "メモは10,000文字以内で入力してください",
    );
  });

  it("does not take an answer of another shape for a post", async () => {
    mocks.postMemoFn.mockResolvedValue({ status: 500, unhandled: true });
    await draw();
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    expect(toastsShown()).toEqual([]);
    expect(field().value).toBe("朝の散歩");
  });

  it("forgets the failure once the editor is opened anew", async () => {
    mocks.postMemoFn.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await draw();
    click("書く");
    write("朝の散歩");
    fireEvent.click(submit());
    await screen.findByRole("alert");
    click("キャンセル");
    click("破棄する");
    click("書く");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submit().disabled).toBe(true);
  });
});

describe("MemoComposerProvider: the draft", () => {
  it("closes a blank editor without a question", async () => {
    await draw();
    click("書く");
    write("  \n");
    click("キャンセル");
    expect(editor()).toBeNull();
    expect(question()).toBeNull();
    expect(readMemoDraft(OWNER)).toBeNull();
  });

  it("asks before closing over something written, and keeps it for later", async () => {
    await draw();
    click("書く");
    write("書きかけ");
    click("キャンセル");
    const dialog = question();
    if (dialog === null) throw new Error("no question");
    expect(
      within(dialog).getByText("保存すると、あとで続きを書けます。"),
    ).toBeTruthy();
    expect(editor()).not.toBeNull();
    click("下書きに保存");
    expect(editor()).toBeNull();
    expect(question()).toBeNull();
    expect(readMemoDraft(OWNER)).toBe("書きかけ");

    // It stands on the timeline and opens where it was left.
    expect(screen.getByText("書きかけ")).toBeTruthy();
    click("続きを書く");
    expect(field().value).toBe("書きかけ");
  });

  it.each(["/topics", "/?date=2026-06-18", "/"] as const)(
    "goes from %s to the head of the whole timeline, where the kept draft stands",
    async (path) => {
      const { router, scrollTo } = await draw({ path });
      click("書く");
      write("書きかけ");
      click("キャンセル");
      expect(scrollTo).not.toHaveBeenCalled();
      click("下書きに保存");
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0 }));
      expect(router.state.location.pathname).toBe("/");
      expect(router.state.location.search).toEqual({});
      expect(screen.getByText("書きかけ")).toBeTruthy();
    },
  );

  it.each([
    "/documents/$documentId/edit",
    "/bot/new",
    "/bot/$conversationId",
  ] as const)(
    "does not leave what is being written behind the editor on %s",
    async (path) => {
      const { router, scrollTo } = await draw({ path });
      const before = router.state.location.pathname;
      click("書く");
      write("書きかけ");
      click("キャンセル");
      click("下書きに保存");
      await waitFor(() => expect(readMemoDraft(OWNER)).toBe("書きかけ"));
      expect(router.state.location.pathname).toBe(before);
      expect(scrollTo).not.toHaveBeenCalled();
    },
  );

  it("stays where it is when the writing is thrown away", async () => {
    const { router } = await draw({ path: "/topics" });
    click("書く");
    write("書きかけ");
    click("キャンセル");
    click("破棄する");
    await waitFor(() => expect(question()).toBeNull());
    expect(router.state.location.pathname).toBe("/topics");
  });

  it("returns to the writing when the question is dismissed", async () => {
    await draw();
    click("書く");
    write("書きかけ");
    click("キャンセル");
    fireEvent(
      question() as HTMLElement,
      new Event("cancel", { cancelable: true }),
    );
    expect(question()).toBeNull();
    expect(field().value).toBe("書きかけ");
  });

  it("throws the writing away when told to", async () => {
    writeMemoDraft(OWNER, "前の下書き");
    await draw();
    click("続きを書く");
    write("前の下書きを直した");
    click("キャンセル");
    click("破棄する");
    expect(editor()).toBeNull();
    expect(readMemoDraft(OWNER)).toBeNull();
    expect(screen.queryByText(/下書き/)).toBeNull();
  });

  it("reads the draft of the account it is drawn for, and no other", async () => {
    writeMemoDraft("someone-else", "他人の下書き");
    writeMemoDraft(OWNER, "自分の下書き");
    await draw();
    expect(screen.getByText("自分の下書き")).toBeTruthy();
    expect(screen.queryByText("他人の下書き")).toBeNull();
  });

  it("is gone once it is posted", async () => {
    mocks.postMemoFn.mockResolvedValue({ memo: { id: "m1" } });
    writeMemoDraft(OWNER, "書きかけ");
    await draw();
    click("続きを書く");
    fireEvent.click(submit());
    await waitFor(() => expect(editor()).toBeNull());
    expect(readMemoDraft(OWNER)).toBeNull();
  });

  it.each(["破棄する", "投稿する"])(
    "survives an example opened beside it and ended with %s",
    async (end) => {
      mocks.postMemoFn.mockResolvedValue({ memo: { id: "m1" } });
      writeMemoDraft(OWNER, "書きかけ");
      await draw();
      click("例文で試す");
      expect(field().value).toBe("例文");
      if (end === "破棄する") click("キャンセル");
      click(end);
      await waitFor(() => expect(editor()).toBeNull());
      expect(readMemoDraft(OWNER)).toBe("書きかけ");
    },
  );

  it("takes an example kept for later in after the one already there", async () => {
    writeMemoDraft(OWNER, "書きかけ");
    await draw();
    click("例文で試す");
    click("キャンセル");
    click("下書きに保存");
    expect(readMemoDraft(OWNER)).toBe("書きかけ\n\n例文");
  });

  it("lasts for the visit alone when there is no account to keep it under", async () => {
    await draw({ owner: null });
    click("書く");
    write("書きかけ");
    click("キャンセル");
    click("下書きに保存");
    expect(screen.getByText("書きかけ")).toBeTruthy();
    expect(window.localStorage).toHaveLength(0);
  });

  it("is only lost, not fatal, in a browser that refuses storage", async () => {
    const refuse = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    await draw();
    click("書く");
    write("書きかけ");
    click("キャンセル");
    click("下書きに保存");
    expect(screen.getByText("書きかけ")).toBeTruthy();
  });
});

describe("useMemoComposer", () => {
  it("refuses to be used outside the shell that hosts the editor", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<DraftCard />)).toThrow(/MemoComposerProvider/);
    quiet.mockRestore();
  });
});
