import { CatchBoundary } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";

const GET_TREE = Symbol.for("tanstack.rsc.getTree");
const LAZY = Symbol.for("react.lazy");

type Lazy = Readonly<{
  _payload: unknown;
  _init: (payload: unknown) => unknown;
}>;

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

export const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  isObject(value) && "then" in value && typeof value.then === "function";

/**
 * Reads what `renderServerComponent` gave the browser to its end, and rejects
 * if a part of it did not come: the server failed while it rendered, or the
 * connection was cut. Anything else is read already.
 *
 * `@tanstack/react-start-rsc` 0.0.44 hands the browser an element at once,
 * while its content is still on the way, and the promise that held it is
 * fulfilled whatever becomes of that. Only drawing brings a failure out: of the
 * whole (`getTree`, which calls `use`), or of a part, which React has put in the
 * tree as a `react.lazy`.
 */
export async function readServerTree(value: unknown): Promise<void> {
  if (!isObject(value)) return;
  const getTree: unknown = Reflect.get(value, GET_TREE);
  if (typeof getTree !== "function") return;
  const unread = [await draw(() => getTree())];
  const seen = new Set<unknown>();
  while (unread.length > 0) {
    const node = unread.pop();
    if (!isObject(node) || seen.has(node)) continue;
    seen.add(node);
    if (Reflect.get(node, "$$typeof") === LAZY) {
      unread.push(await loaded(node as Lazy));
      continue;
    }
    for (const [key, child] of Object.entries(node)) {
      // React's own notes on an element (`_owner`, `_store`).
      if (!key.startsWith("_")) unread.push(child);
    }
  }
}

/**
 * Whether what `readServerTree` rejected with is the server's own failure while
 * it rendered, and not a lost connection. React's decoder marks it with a
 * `digest`, empty here, and in a production build tells nothing else of it.
 */
export const failedOnServer = (error: unknown): boolean =>
  isObject(error) && "digest" in error;

/** Runs what may only be called while React draws, away from the page. */
async function draw(read: () => unknown): Promise<unknown> {
  if (import.meta.env.SSR) throw new Error("Only the browser draws here");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.createElement("div"), {
    // Told to the caller instead.
    onCaughtError: () => {},
  });
  try {
    return await new Promise((resolve, reject) => {
      // Two components: React 19.2 can lose count of the hooks that follow a
      // `use` which had to wait, and reports it as an error of its own.
      const Reading = () => <Read tree={read()} />;
      const Read = ({ tree }: Readonly<{ tree: unknown }>) => {
        useEffect(() => resolve(tree), [tree]);
        return null;
      };
      root.render(
        <CatchBoundary
          getResetKey={() => 0}
          errorComponent={() => null}
          onCatch={reject}
        >
          <Suspense fallback={null}>
            <Reading />
          </Suspense>
        </CatchBoundary>,
      );
    });
  } finally {
    root.unmount();
  }
}

async function loaded({ _init, _payload }: Lazy): Promise<unknown> {
  for (;;) {
    try {
      return _init(_payload);
    } catch (thrown) {
      if (!isThenable(thrown)) throw thrown;
      await thrown;
    }
  }
}
