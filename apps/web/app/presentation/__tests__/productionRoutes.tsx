import type { AppConfig } from "@repo/core/application/di/types";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, render } from "@testing-library/react";
import { vi } from "vitest";
import { getRouter } from "@/router";

// The mocks below reach only what is imported after this file: a test takes
// the app's modules through it and imports none of its own.

/** The screens whose server function is told from the others. */
export type Feed = "Timeline" | "Topics" | "Search" | "Trash";

const server = vi.hoisted(() => {
  // The screens' freshness and the router's logging are production's.
  vi.stubEnv("DEV", false);
  return {
    checkSession: (): Promise<unknown> => Promise.resolve(),
    answer: (_feed: Feed): Promise<unknown> => Promise.resolve(),
  };
});

const config: AppConfig = {
  appUrl: "https://fog.test",
  siteName: "fog",
  defaultTitle: "fog",
  defaultDescription: "",
  themeColor: "#ffffff",
  ssoProviders: [],
};

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      // A screen's function is known by the feed it renders; the one without
      // any that these screens call is the root's, for the config.
      handler: (run: unknown) => async () => {
        const feed = /(Timeline|Topics|Search|Trash)Feed/.exec(`${run}`)?.[1];
        return feed === undefined ? { config } : server.answer(feed as Feed);
      },
    };
    return builder;
  },
}));

vi.mock("@/presentation/authState", () => ({
  readAuthStateFn: () => server.checkSession(),
}));

vi.mock("@/components/layout/shellData", () => ({
  loadShellFn: async () => ({ account: null, today: "2026-06-18" }),
}));

const signedIn = async () => ({ authenticated: true });

/** Starts a test signed in, with `answer` for what the screens load. */
export function serve(answer: (feed: Feed) => Promise<unknown>) {
  server.checkSession = signedIn;
  server.answer = answer;
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  // jsdom has none, and the router scrolls the shell's frame.
  Element.prototype.scrollTo = () => {};
}

/** Holds the session check back until the returned function lets it answer. */
export function holdSession() {
  let answer = () => {};
  server.checkSession = () =>
    new Promise((resolve) => {
      answer = () => resolve({ authenticated: true });
    });
  return () => {
    server.checkSession = signedIn;
    answer();
  };
}

export type Router = ReturnType<typeof getRouter>;

/** Draws the production router and its screens at `path`. */
export async function open(path: string, prepare?: (router: Router) => void) {
  const router = getRouter();
  router.update({
    ...router.options,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  prepare?.(router);
  // The document around the page is the browser's here.
  Object.assign(router.routeTree.options, { shellComponent: undefined });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  return router;
}
