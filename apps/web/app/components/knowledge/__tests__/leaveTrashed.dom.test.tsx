import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STUB_PATHS,
  type StubPath,
} from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { DocumentActions } from "@/components/documents/DocumentActions";
import { topicDetail } from "@/components/topics/__tests__/fixtures";
import { TopicDetail } from "@/components/topics/TopicDetail";

const mocks = vi.hoisted(() => ({
  trashTopicFn: vi.fn<() => Promise<unknown>>(),
  trashDocumentFn: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/topics/actions", () => ({
  createTopicFn: vi.fn(),
  updateTopicFn: vi.fn(),
  trashTopicFn: mocks.trashTopicFn,
}));

vi.mock("@/components/documents/actions", () => ({
  createDocumentFn: vi.fn(),
  editDocumentFn: vi.fn(),
  trashDocumentFn: mocks.trashDocumentFn,
}));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  mocks.trashTopicFn.mockResolvedValue({
    topicId: "t1",
    trashedDocumentIds: [],
  });
  mocks.trashDocumentFn.mockResolvedValue({ deleted: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const SCREENS = {
  "P-07": {
    path: "/topics/$topicId",
    at: "/topics/t1",
    next: "/topics",
    element: <TopicDetail detail={topicDetail()} />,
    menu: "読書メモ",
    item: "トピックを削除",
    toast: "トピックをゴミ箱に移動しました",
  },
  "P-08": {
    path: "/documents/$documentId",
    at: "/documents/d1",
    next: "/topics/$topicId",
    element: <DocumentActions documentId="d1" title="方針" topicId="t1" />,
    menu: "ドキュメントの操作",
    item: "削除",
    toast: "ドキュメントを削除しました",
  },
} as const satisfies Record<
  string,
  {
    path: StubPath;
    at: string;
    next: StubPath;
    element: ReactElement;
    menu: string;
    item: string;
    toast: string;
  }
>;

/** Deletes from the screen; the screen ahead loads with `load`. */
async function deleteFrom(
  {
    path,
    at,
    next,
    element,
    menu,
    item,
  }: (typeof SCREENS)[keyof typeof SCREENS],
  load: () => Promise<unknown>,
) {
  const root = createRootRoute({ component: () => withShell(<Outlet />) });
  const router = createRouter({
    routeTree: root.addChildren(
      STUB_PATHS.map((stub) =>
        createRoute({
          getParentRoute: () => root,
          path: stub,
          ...(stub === next ? { loader: load } : {}),
          component: () => (stub === path ? element : <p>次の画面</p>),
        }),
      ),
    ),
    history: createMemoryHistory({ initialEntries: [at] }),
    defaultPendingComponent: () => <p>読み込み中</p>,
    defaultErrorComponent: () => <p>読み込めませんでした</p>,
    defaultPendingMs: 10,
    defaultPendingMinMs: 10,
  });
  await router.load();
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByRole("button", { name: menu }));
  fireEvent.click(screen.getByRole("button", { name: item }));
  fireEvent.click(screen.getByRole("button", { name: "ゴミ箱に移動" }));
}

const noDialog = () =>
  expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();

describe.each(Object.entries(SCREENS))("%s: a delete that is done", (_, at) => {
  it("shows the screen ahead loading, with no question left over it", async () => {
    await deleteFrom(at, () => new Promise(() => {}));
    expect(await screen.findByText("読み込み中")).toBeTruthy();
    noDialog();
    expect(toastsShown()).toEqual([at.toast]);
  });

  it("leaves a failed load to the screen ahead", async () => {
    await deleteFrom(at, () =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
    await waitFor(noDialog);
    expect(screen.queryByText(/削除できませんでした/)).toBeNull();
  });
});
