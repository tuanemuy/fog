import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useLandingFocus } from "@/components/layout/useLandingFocus";
import { LoadingRegion } from "@/components/ui/LoadingRegion";

/** What a streamed screen does once its data is there. */
let arrive: () => void = () => {};

function Streamed() {
  const [arrived, setArrived] = useState(false);
  arrive = () => setArrived(true);
  return arrived ? (
    <h1>京都の週末</h1>
  ) : (
    <LoadingRegion asPageHeading>
      <span />
    </LoadingRegion>
  );
}

/** The title the pending component draws, then the screen's own. */
function StandIn() {
  const [arrived, setArrived] = useState(false);
  arrive = () => setArrived(true);
  return arrived ? (
    <h1 key="screen">京都の週末</h1>
  ) : (
    <h1 key="pending">トピック</h1>
  );
}

function OwnFocus() {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <>
      <h1>新しいドキュメント</h1>
      <input ref={field} aria-label="タイトル" />
    </>
  );
}

const SCREENS: Record<string, ReactNode> = {
  "/": (
    <>
      <h1>タイムライン</h1>
      <button type="button">編集</button>
    </>
  ),
  "/settings": <h1>設定</h1>,
  "/topic": <Streamed />,
  "/standin": <StandIn />,
  "/new": <OwnFocus />,
};

/** The sidebar stays across the screens; the main landmark's content does not. */
function Root() {
  useLandingFocus();
  return (
    <>
      <button type="button">サイドバー</button>
      <main>
        <Outlet />
      </main>
    </>
  );
}

async function draw(at = "/") {
  const root = createRootRoute({ component: Root });
  const router = createRouter({
    routeTree: root.addChildren(
      Object.entries(SCREENS).map(([path, element]) =>
        createRoute({
          getParentRoute: () => root,
          path,
          component: () => element,
        }),
      ),
    ),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  const go = (href: string) => act(() => router.navigate({ href }));
  return { router, go };
}

const press = (name: string) => screen.getByRole("button", { name }).focus();
const heading = (name: string) =>
  screen.getByRole("heading", { level: 1, name });

describe("useLandingFocus", () => {
  it("leaves the focus alone on the document's own load", async () => {
    await draw();
    expect(document.activeElement).toBe(document.body);
  });

  it("lands on the heading when what had the focus left with its screen", async () => {
    const { go } = await draw();
    press("編集");
    await go("/settings");
    await waitFor(() => expect(document.activeElement).toBe(heading("設定")));
  });

  it("lands on the heading from a control that stays, as a sidebar's link does", async () => {
    const { go } = await draw();
    press("サイドバー");
    await go("/settings");
    await waitFor(() => expect(document.activeElement).toBe(heading("設定")));
  });

  it("waits at the head of the main landmark for a heading that is streamed", async () => {
    const { go } = await draw();
    press("編集");
    await go("/topic");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("main")),
    );
    act(() => arrive());
    await waitFor(() =>
      expect(document.activeElement).toBe(heading("京都の週末")),
    );
    // The landmark is not left behind as something a press would focus.
    expect(screen.getByRole("main").hasAttribute("tabindex")).toBe(false);
  });

  it("follows a stand-in's title to the title that replaces it", async () => {
    const { go } = await draw();
    press("編集");
    await go("/standin");
    await waitFor(() =>
      expect(document.activeElement).toBe(heading("トピック")),
    );
    act(() => arrive());
    await waitFor(() =>
      expect(document.activeElement).toBe(heading("京都の週末")),
    );
  });

  it("stops following once the reader has pressed something", async () => {
    const { go } = await draw();
    await go("/standin");
    await waitFor(() =>
      expect(document.activeElement).toBe(heading("トピック")),
    );
    fireEvent.pointerDown(document.body);
    act(() => arrive());
    await waitFor(() => expect(heading("京都の週末")).toBeTruthy());
    expect(document.activeElement).toBe(document.body);
  });

  it("does not take the focus back when the reader moved on before the heading came", async () => {
    const { go } = await draw();
    await go("/topic");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("main")),
    );
    press("サイドバー");
    act(() => arrive());
    await waitFor(() => expect(heading("京都の週末")).toBeTruthy());
    expect(document.activeElement?.textContent).toBe("サイドバー");
  });

  it("leaves a screen its own focus", async () => {
    const { go } = await draw();
    press("編集");
    await go("/new");
    const field = await screen.findByRole("textbox", { name: "タイトル" });
    await act(async () => {});
    expect(document.activeElement).toBe(field);
  });

  it("does not move for a change of the search alone, nor for a reload in place", async () => {
    const { router, go } = await draw();
    press("編集");
    await go("/?q=京都");
    await act(() => router.invalidate());
    expect(document.activeElement?.textContent).toBe("編集");
  });

  it("announces again a heading that has the focus and changed its words", async () => {
    // The shell draws one `h1` across its screens.
    const root = createRootRoute({
      component: function Shell() {
        useLandingFocus();
        return (
          <main>
            <h1>見出し</h1>
            <Outlet />
          </main>
        );
      },
    });
    const router = createRouter({
      routeTree: root.addChildren(
        ["/", "/settings"].map((path) =>
          createRoute({ getParentRoute: () => root, path }),
        ),
      ),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    await router.load();
    render(<RouterProvider router={router} />);
    const focused = vi.fn();
    heading("見出し").addEventListener("focus", focused);
    await act(() => router.navigate({ href: "/settings" }));
    await waitFor(() => expect(focused).toHaveBeenCalledTimes(1));
    await act(() => router.navigate({ href: "/" }));
    await waitFor(() => expect(focused).toHaveBeenCalledTimes(2));
    expect(document.activeElement).toBe(heading("見出し"));
  });
});
