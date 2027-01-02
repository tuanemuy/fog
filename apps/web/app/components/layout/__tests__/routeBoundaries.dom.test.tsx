import {
  type AnyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  RouterProvider,
} from "@tanstack/react-router";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthFrameRouteError } from "@/components/layout/AuthFrame";
import { Deferred } from "@/components/ui/Deferred";
import { NotFound } from "@/components/ui/NotFound";
import { RouteError } from "@/components/ui/RouteError";
import { RoutePendingFallback } from "@/components/ui/RoutePendingFallback";
import { reportRouteError } from "@/presentation/errorDisplay";
import { getRouter } from "@/router";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

const production = getRouter();

function productionRoute(id: string): AnyRoute {
  const route: AnyRoute | undefined = new Map<string, AnyRoute>(
    Object.entries(production.routesById),
  ).get(id);
  if (route === undefined) throw new Error(`no route ${id}`);
  return route;
}

/** A production option the stub tree reuses; it has to be there. */
function declared<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`${name} is not declared`);
  return value;
}

const ROOT = productionRoute("__root__");
const APP = productionRoute("/_app");
const AUTH = productionRoute("/_auth");

/** A failure whose words must never reach the page. */
const LEAK = "connect ECONNREFUSED 10.0.0.4:5432";

/** What each stub step does on its next run: throw, or let the route through. */
type Step = { fail: boolean };

/**
 * The production frames and boundaries over stub screens: the root's, `_app`'s
 * and `_auth`'s own `component` and `errorComponent`, and the router's
 * defaults and not-found mode for everything else (no route declares a
 * not-found component — the first describe block holds that). Each layer's
 * guard or loader fails while its step says so.
 */
function drawAt(
  path: string,
  steps: Partial<
    Record<"root" | "app" | "auth" | "guard" | "screen" | "stream", Step>
  >,
) {
  const failWhen = (step: Step | undefined) => () => {
    if (step?.fail) throw new Error(LEAK);
  };
  const screenLoader = vi.fn(failWhen(steps.screen));
  // The streaming form: the loader settles at once and hands over the
  // fragment's promise, which fails while its step says so.
  const streamLoader = vi.fn(() => ({
    Fragment: steps.stream?.fail
      ? Promise.reject(new Error(LEAK))
      : Promise.resolve(<p>一覧の中身</p>),
  }));
  const root = createRootRoute({
    beforeLoad: failWhen(steps.root),
    component: declared(ROOT.options.component, "root component"),
    errorComponent: declared(
      ROOT.options.errorComponent,
      "root errorComponent",
    ),
  });
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    beforeLoad: failWhen(steps.app),
    // What the production loader answers, which the shell is drawn from.
    loader: () => ({
      account: { userId: "u1", email: "writer@example.com" },
      today: "2026-06-18",
    }),
    component: declared(APP.options.component, "_app component"),
    errorComponent: declared(APP.options.errorComponent, "_app errorComponent"),
  });
  const timeline = createRoute({
    getParentRoute: () => app,
    path: "/",
    staticData: { header: { kind: "top", title: "タイムライン" } },
    loader: screenLoader,
    component: () => <p>タイムラインの中身</p>,
  });
  const topic = createRoute({
    getParentRoute: () => app,
    path: "/topics/$topicId",
    staticData: {
      header: { kind: "back", title: "トピック", back: "/topics" },
    },
    loader: () => {
      throw notFound();
    },
    component: () => <p>トピックの中身</p>,
  });
  // A screen that draws its own header: the shell keeps no heading, so
  // whatever is drawn in the screen's place has to carry one.
  const selfHeaded = createRoute({
    getParentRoute: () => app,
    path: "/documents/$documentId",
    staticData: {
      header: { kind: "screen" },
    },
    loader: ({ params }) => {
      if (params.documentId === "gone") throw notFound();
      if (params.documentId === "slow") return new Promise<void>(() => {});
      return failWhen(steps.screen)();
    },
    component: () => <p>ドキュメントの中身</p>,
  });
  const streamed = createRoute({
    getParentRoute: () => app,
    path: "/stream",
    staticData: { header: { kind: "top", title: "一覧" } },
    loader: streamLoader,
    component: function StreamedPage() {
      const { Fragment } = streamed.useLoaderData();
      return (
        <Suspense fallback={<p>一覧のスケルトン</p>}>
          <Deferred promise={Fragment} />
        </Suspense>
      );
    },
  });
  const auth = createRoute({
    getParentRoute: () => root,
    id: "_auth",
    beforeLoad: failWhen(steps.auth),
    component: declared(AUTH.options.component, "_auth component"),
    errorComponent: declared(
      AUTH.options.errorComponent,
      "_auth errorComponent",
    ),
  });
  const login = createRoute({
    getParentRoute: () => auth,
    path: "/login",
    component: () => <p>ログインの中身</p>,
  });
  const guarded = createRoute({
    getParentRoute: () => auth,
    id: "_authenticated",
    beforeLoad: failWhen(steps.guard),
  });
  const done = createRoute({
    getParentRoute: () => guarded,
    path: "/password-reset/done",
    component: () => <p>再設定の完了</p>,
  });
  const { options } = production;
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([timeline, topic, selfHeaded, streamed]),
      auth.addChildren([login, guarded.addChildren([done])]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultErrorComponent: declared(
      options.defaultErrorComponent,
      "defaultErrorComponent",
    ),
    defaultNotFoundComponent: declared(
      options.defaultNotFoundComponent,
      "defaultNotFoundComponent",
    ),
    defaultPendingComponent: declared(
      options.defaultPendingComponent,
      "defaultPendingComponent",
    ),
    defaultPendingMs: 10,
    notFoundMode: declared(options.notFoundMode, "notFoundMode"),
  });
  render(<RouterProvider router={router} />);
  return { router, screenLoader, streamLoader };
}

/** The app shell is up: its navigation and the screen's place in it. */
function appScreen() {
  expect(
    screen.getByRole("navigation", { name: "メインナビゲーション" }),
  ).toBeTruthy();
  return screen.getByRole("main");
}

/** The narrow screen's way back in the header row, which a failed screen had. */
const wayBack = () =>
  within(screen.getByRole("banner"))
    .getByRole("link", { name: "戻る" })
    .getAttribute("href");

/** The auth frame is up: one column with the lockup, and no navigation. */
function authColumn() {
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByRole("banner")).toBeNull();
  const column = screen.getByRole("main");
  expect(within(column).getByRole("img", { name: "fog" })).toBeTruthy();
  return column;
}

// The boundaries log what they catch (and the router warns under test);
// jsdom has no `scrollTo` for the router's scroll reset.
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the production boundaries", () => {
  it("are the router's defaults for every screen, logged by the router", () => {
    expect(production.options.defaultErrorComponent).toBe(RouteError);
    expect(production.options.defaultNotFoundComponent).toBe(NotFound);
    expect(production.options.defaultPendingComponent).toBe(
      RoutePendingFallback,
    );
    expect(production.options.defaultOnCatch).toBe(reportRouteError);
    expect(production.options.notFoundMode).toBe("root");
  });

  // A blank screen would stand for as long as the server function's hop takes.
  it("leave no screen without something to show while its load is on the way", () => {
    const routes: AnyRoute[] = Object.values(production.routesById);
    for (const route of routes) {
      const Pending =
        route.options.pendingComponent ??
        production.options.defaultPendingComponent;
      expect(Pending, route.id).toBeDefined();
      expect(String(route.options.pendingComponent), route.id).not.toMatch(
        /=>\s*null/,
      );
    }
  });

  // The conversation's says its own sentence, in the same card and place.
  it("are declared by the root and the two layouts under it, all in the auth frame, and by the conversation", () => {
    const routes: AnyRoute[] = Object.values(production.routesById);
    const declaring = routes.filter(
      (route) => route.options.errorComponent !== undefined,
    );
    expect(declaring.map((route) => route.id).sort()).toEqual(
      ["/_app", "/_app/bot_/$conversationId", "/_auth", "__root__"].sort(),
    );
    for (const route of declaring) {
      if (route.id === "/_app/bot_/$conversationId") continue;
      expect(route.options.errorComponent, route.id).toBe(AuthFrameRouteError);
    }
  });

  // A loader's `notFound()` is drawn by the nearest route up the tree that
  // declares a not-found component; one above a screen would take its 404
  // out of the screen's frame.
  it("leave the not-found to the router's default everywhere", () => {
    const routes: AnyRoute[] = Object.values(production.routesById);
    expect(
      routes
        .filter((route) => route.options.notFoundComponent !== undefined)
        .map((route) => route.id),
    ).toEqual([]);
  });
});

describe("in the app shell", () => {
  it("draws a screen's failure under the header beside the nav, and never the error's words", async () => {
    drawAt("/", { screen: { fail: true } });
    const alert = await screen.findByRole("alert");
    const frame = appScreen();
    expect(frame.contains(alert)).toBe(true);
    expect(within(alert).getByText("読み込めませんでした").tagName).toBe("P");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "タイムライン",
    );
    expect(document.body.textContent).not.toContain(LEAK);
  });

  it("reruns the screen's loader on 再試行 and draws the screen", async () => {
    const step = { fail: true };
    const { screenLoader } = drawAt("/", { screen: step });
    const retry = await screen.findByRole("button", { name: "再試行" });
    expect(screenLoader).toHaveBeenCalledTimes(1);
    step.fail = false;

    fireEvent.click(retry);

    const content = await screen.findByText("タイムラインの中身");
    expect(appScreen().contains(content)).toBe(true);
    expect(screenLoader).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays on the route error, ready to try again, when 再試行 fails too", async () => {
    const { screenLoader } = drawAt("/", { screen: { fail: true } });
    fireEvent.click(await screen.findByRole("button", { name: "再試行" }));

    await waitFor(() => expect(screenLoader).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "再試行" }).hasAttribute("disabled"),
      ).toBe(false),
    );
    expect(appScreen().contains(screen.getByRole("alert"))).toBe(true);
    expect(screen.queryByText("タイムラインの中身")).toBeNull();
  });

  it("draws a streamed fragment's failure where its skeleton was, and streams it afresh on 再試行", async () => {
    const step = { fail: true };
    const { streamLoader } = drawAt("/stream", { stream: step });
    const alert = await screen.findByRole("alert");
    expect(appScreen().contains(alert)).toBe(true);
    expect(screen.queryByText("一覧のスケルトン")).toBeNull();
    expect(document.body.textContent).not.toContain(LEAK);
    step.fail = false;

    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));

    const content = await screen.findByText("一覧の中身");
    expect(appScreen().contains(content)).toBe(true);
    expect(streamLoader).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // Such a screen's route declares `screen`, and the page keeps its one
  // heading in every state.
  it("makes the failure of a screen that owns the h1 that heading", async () => {
    drawAt("/documents/d1", { screen: { fail: true } });
    const alert = await screen.findByRole("alert");
    expect(appScreen().contains(alert)).toBe(true);
    expect(within(alert).getByRole("heading", { level: 1 }).textContent).toBe(
      "読み込めませんでした",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.body.textContent).not.toContain(LEAK);
    expect(wayBack()).toBe("/");
  });

  it("makes the not-found of such a screen that heading too", async () => {
    drawAt("/documents/gone", {});
    const sentence = await screen.findByText("ページが見つかりません");
    expect(appScreen().contains(sentence)).toBe(true);
    expect(sentence.tagName).toBe("H1");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByText("ドキュメントの中身")).toBeNull();
    expect(wayBack()).toBe("/");
  });

  it("gives the skeleton of such a screen the heading and the way back too", async () => {
    drawAt("/documents/slow", {});
    await waitFor(() =>
      expect(screen.getByRole("status", { busy: true })).toBeTruthy(),
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(wayBack()).toBe("/");
  });

  it("draws a screen's not-found in its place with the way back to the timeline", async () => {
    drawAt("/topics/x", {});
    const sentence = await screen.findByText("ページが見つかりません");
    const frame = appScreen();
    expect(frame.contains(sentence)).toBe(true);
    expect(sentence.tagName).toBe("P");
    expect(
      within(frame)
        .getByRole("link", { name: "タイムラインへ" })
        .getAttribute("href"),
    ).toBe("/");
    expect(screen.queryByText("トピックの中身")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("in the auth frame", () => {
  it.each([
    ["the root", "/", "root"],
    ["_app itself (its session check)", "/", "app"],
    ["_auth itself", "/login", "auth"],
  ] as const)(
    "draws a failure of %s in a frame of its own, the sentence as the page's h1",
    async (_, path, layer) => {
      drawAt(path, { [layer]: { fail: true } });
      const alert = await screen.findByRole("alert");
      expect(authColumn().contains(alert)).toBe(true);
      expect(within(alert).getByRole("heading", { level: 1 }).textContent).toBe(
        "読み込めませんでした",
      );
      expect(document.body.textContent).not.toContain(LEAK);
    },
  );

  it("brings the app shell back once _app's check passes on 再試行", async () => {
    const step = { fail: true };
    drawAt("/", { app: step });
    const retry = await screen.findByRole("button", { name: "再試行" });
    authColumn();
    step.fail = false;

    fireEvent.click(retry);

    const content = await screen.findByText("タイムラインの中身");
    expect(appScreen().contains(content)).toBe(true);
  });

  it("draws the failure of a screen in it inside the column, as the page's h1", async () => {
    drawAt("/password-reset/done", { guard: { fail: true } });
    const alert = await screen.findByRole("alert");
    const column = authColumn();
    expect(column.contains(alert)).toBe(true);
    expect(within(column).getByRole("heading", { level: 1 }).textContent).toBe(
      "読み込めませんでした",
    );
  });

  it.each(["/nowhere", "/topics/x/nowhere", "/login/nowhere"])(
    "answers %s — a URL no route serves — with the 404, never in the shell",
    async (path) => {
      drawAt(path, {});
      const heading = await screen.findByRole("heading", { level: 1 });
      expect(heading.textContent).toBe("ページが見つかりません");
      const column = authColumn();
      expect(column.contains(heading)).toBe(true);
      expect(
        within(column)
          .getByRole("link", { name: "タイムラインへ" })
          .getAttribute("href"),
      ).toBe("/");
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});
