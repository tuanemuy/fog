import {
  type AnyRouteMatch,
  type AnyRouter,
  isNotFound,
  isRedirect,
} from "@tanstack/react-router";
import { requireSessionBeforeLoad } from "./authGuard";
import { reportRouteError, toDisplayError } from "./errorDisplay";
import { markLoadFailed } from "./failedLoads";
import type { ReloadState } from "./reloadState";
import { failedOnServer, isThenable, readServerTree } from "./serverTree";

type LoaderData = Readonly<Record<string, unknown>>;

/** What a reload came to: what its loader returned, or why it did not. */
type Brought = Readonly<{ data: LoaderData } | { error: unknown }>;

/** A match's loads, numbered in the order they came in. */
type Loads = {
  begun: number;
  settled: number;
  /** The one on the screen. */
  shown: number;
  /** The parts of the screen that are of an earlier load, and which. */
  kept: Map<string, number>;
  /** The newest one that failed while something was kept in its place. */
  failed: number;
};

/**
 * Keeps a screen that is there when its reload fails, with all that was written
 * on it, whichever part of the page was being reloaded: the shell, a screen, or
 * a list within one.
 *
 * An error boundary unmounts what it held before anything can be put back, so a
 * failure must not reach one. What a reload brings is therefore held back until
 * all of it is known to be readable, and only then takes the place of what is
 * shown. If it is not, what is shown stays and the match says so
 * (`reloadFailed`), for the frame to draw (`ReloadNotice`). A loader that gives
 * several promises keeps only the parts that failed. Reloads can meet, so each
 * part has the number of its own load, and only a later one takes its place.
 *
 * Not kept, because there is nothing to keep or it is no longer the user's to
 * see: a first load, another target (it is another match), a part that had
 * already failed, and an answer that says so — a redirect, not found, 401, 403.
 * Limit: of what the server throws while it renders (`renderServerComponent`)
 * the browser is told only that it did. The session is asked for again then,
 * and a user without one goes to the login; a 403 or a not-found thrown there
 * would be kept like any other failure, so a screen renders those
 * (`KnowledgeNotFound`).
 *
 * It relies on these internals of `@tanstack/react-router` 1.169.2:
 * - a reload runs behind a match that stays `success` (`loadRouteMatch`), and
 *   hands over what it brings through `router.updateMatch`, read from the
 *   router at each load; first the `loaderData`, or else the `error` with
 *   `status: "error"` (`runLoader`);
 * - `_nonReactive` is carried from a match to its copies, and says which match
 *   it is;
 * - `stores.loadedAt` is what resets a route's own error boundary.
 *
 * Nothing waits inside the loader: the router drops an `invalidate()` made while
 * one runs, and a second change would never be loaded.
 */
export function withKeptScreens<TRouter extends AnyRouter>(
  router: TRouter,
): TRouter {
  if (router.isServer) return router;
  const update = router.updateMatch;
  const known = new WeakMap<object, Loads>();

  const loadsOf = ({ _nonReactive }: AnyRouteMatch): Loads => {
    const loads = known.get(_nonReactive) ?? {
      begun: 0,
      settled: 0,
      shown: 0,
      kept: new Map(),
      failed: 0,
    };
    known.set(_nonReactive, loads);
    return loads;
  };

  const withState = (match: AnyRouteMatch): AnyRouteMatch => {
    const { begun, settled, shown, kept, failed } = loadsOf(match);
    const state: ReloadState = {
      reloading: begun > settled,
      reloadFailed: failed > Math.min(shown, ...kept.values()),
    };
    return { ...match, ...state };
  };

  /**
   * Where the match is: while a navigation is on its way there are two copies,
   * and the one it has made is lost if another navigation takes over.
   */
  const copiesOf = ({ id, _nonReactive }: AnyRouteMatch) => {
    const { pendingMatchStores, matchStores, cachedMatchStores } =
      router.stores;
    return [pendingMatchStores, matchStores, cachedMatchStores]
      .flatMap((copies) => copies.get(id) ?? [])
      .filter((copy) => {
        const match = copy.get();
        return (
          match._nonReactive === _nonReactive && match.status === "success"
        );
      });
  };

  const change = (
    match: AnyRouteMatch,
    next: (match: AnyRouteMatch) => AnyRouteMatch,
  ) => {
    router.startTransition(() => {
      router.batch(() => {
        for (const copy of copiesOf(match)) copy.set(next);
      });
    });
  };

  /** Lets a route's own boundary draw again what it had caught. */
  const resetBoundaries = () => {
    router.stores.loadedAt.set((last) => Math.max(Date.now(), last + 1));
  };

  /**
   * Sends a user whose session has ended to the login, as the layouts' check
   * does. An answer that there is one, or none, changes nothing.
   */
  const leaveWithoutSession = () =>
    requireSessionBeforeLoad({ location: router.latestLocation }).catch(
      async (answer: unknown) => {
        if (!isRedirect(answer)) return;
        await router.navigate({
          ...answer.options,
          replace: true,
          ignoreBlocker: true,
        });
      },
    );

  const settle = async (
    held: AnyRouteMatch,
    load: number,
    brought: Brought,
  ) => {
    const loads = loadsOf(held);

    if ("data" in brought) {
      let read = false;
      // A part that had failed already is given up at once: what waits in its
      // place is its skeleton.
      void readParts(held.loaderData).then(() => {
        if (read || load <= loads.shown || !lacksPart(held.loaderData)) return;
        change(held, (match) => ({
          ...match,
          loaderData: { ...brought.data, ...partsThere(match.loaderData) },
        }));
        resetBoundaries();
      });
      await readParts(brought.data);
      read = true;
    }
    const failures =
      "data" in brought
        ? partsOf(brought.data).filter(([, part]) => missing.has(part))
        : [];
    if ("error" in brought || failures.length > 0) {
      await readParts(held.loaderData);
    }
    if (
      failures.some(([, part]) => failedOnServer(missing.get(part))) &&
      router.stores.matchStores.get(held.id)?.get()._nonReactive ===
        held._nonReactive
    ) {
      await leaveWithoutSession();
    }

    loads.settled = Math.max(loads.settled, load);
    const now = copiesOf(held)[0]?.get();
    if (now === undefined) return;
    if (load <= loads.shown) {
      const later = Object.entries(
        "data" in brought ? partsThere(brought.data) : {},
      ).filter(([key]) => load > (loads.kept.get(key) ?? loads.shown));
      for (const [key] of later) loads.kept.set(key, load);
      change(held, (match) =>
        withState(
          later.length === 0
            ? match
            : {
                ...match,
                loaderData: {
                  ...match.loaderData,
                  ...Object.fromEntries(later),
                },
              },
        ),
      );
      return;
    }
    const there = partsThere(now.loaderData);
    const showAll = () => {
      loads.shown = load;
      loads.kept.clear();
    };
    const keep = (why: unknown) => {
      loads.failed = Math.max(loads.failed, load);
      reportRouteError(why);
    };

    if ("error" in brought) {
      const { error } = brought;
      if (
        Object.keys(there).length > 0 ||
        partsOf(now.loaderData).length === 0
      ) {
        keep(error);
        change(held, withState);
      } else {
        showAll();
        change(held, (match) =>
          withState({ ...match, status: "error", error }),
        );
      }
      return;
    }

    const { data } = brought;
    const errors = failures.map(([, part]) => missing.get(part));
    const kept = errors.every(mayStay)
      ? failures.flatMap(([key]) =>
          key in there ? [[key, there[key]] as const] : [],
        )
      : [];
    if (kept.length === 0) {
      showAll();
      if (failures.length > 0) markLoadFailed(data);
      change(held, (match) => withState({ ...match, loaderData: data }));
    } else {
      keep(errors[0]);
      // Nothing came: what is shown stays whole, with what it says of its load.
      if (failures.length === partsOf(data).length) {
        change(held, withState);
      } else {
        const loadsKept = kept.map(
          ([key]) => [key, loads.kept.get(key) ?? loads.shown] as const,
        );
        loads.shown = load;
        loads.kept = new Map(loadsKept);
        change(held, (match) =>
          withState({
            ...match,
            loaderData: { ...data, ...Object.fromEntries(kept) },
          }),
        );
      }
    }
    if (lacksPart(now.loaderData)) resetBoundaries();
  };

  router.updateMatch = (id, updater) => {
    let reload: Parameters<typeof settle> | undefined;
    update(id, (match) => {
      const next = updater(match);
      const brought: Brought | undefined =
        next.status === "error"
          ? { error: next.error }
          : next.loaderData === match.loaderData
            ? undefined
            : { data: next.loaderData };
      if (brought === undefined) return next;

      const loads = loadsOf(match);
      loads.begun += 1;
      const mayWait =
        match.status === "success" &&
        match.loaderData !== undefined &&
        ("error" in brought
          ? mayStay(brought.error)
          : partsOf(brought.data).length > 0);
      if (!mayWait) {
        loads.settled = loads.begun;
        loads.shown = loads.begun;
        loads.kept.clear();
        return withState(next);
      }
      reload = [match, loads.begun, brought];
      return withState({
        ...next,
        status: "success",
        error: undefined,
        loaderData: match.loaderData,
      });
    });
    if (reload !== undefined) void settle(...reload);
  };
  return router;
}

/** Why a promise a loader returned came to nothing, for those that did. */
const missing = new WeakMap<object, unknown>();
const readings = new WeakMap<object, Promise<void>>();

type Part = readonly [key: string, promise: PromiseLike<unknown>];

const partsOf = (data: unknown): Part[] =>
  typeof data === "object" && data !== null
    ? Object.entries(data).filter(
        (entry): entry is [string, Promise<unknown>] => isThenable(entry[1]),
      )
    : [];

/** Settles once it is known of every part whether it can be read. */
async function readParts(data: unknown): Promise<void> {
  await Promise.all(
    partsOf(data).map(([, part]) => {
      const reading =
        readings.get(part) ??
        (async () => readServerTree(await part))().catch((error: unknown) => {
          missing.set(part, error);
        });
      readings.set(part, reading);
      return reading;
    }),
  );
}

const lacksPart = (data: unknown): boolean =>
  partsOf(data).some(([, part]) => missing.has(part));

const partsThere = (data: unknown): LoaderData =>
  Object.fromEntries(partsOf(data).filter(([, part]) => !missing.has(part)));

/** Whether what was shown may stay after this failure. */
function mayStay(error: unknown): boolean {
  if (isRedirect(error) || isNotFound(error)) return false;
  const { kind } = toDisplayError(error);
  return kind !== "unauthorized" && kind !== "forbidden" && kind !== "notFound";
}
