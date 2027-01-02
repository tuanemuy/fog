# Frontend Implementation Example

Implementation example for TanStack Start with React Server Components enabled, as the app under `apps/web/` uses it.

The `todo` domain that appears in some snippets is an illustration and is not part of this repository — read `apps/web/app/{components,routes}/todo/…` as a pattern, not as files to open. Every other path named below exists; the timeline (`apps/web/app/components/timeline/`, routes `apps/web/app/routes/_app/_timeline.tsx` and `_timeline.index.tsx`) is the reference implementation of the whole pattern.

Basic design principles:

- **Choose RSC with an awareness of its "owner".** An RSC is nothing more than a React Flight payload returned from `createServerFn`. Decide first where you call it from = who holds that payload.
- **Keep data fetching, authorization, and usecase invocation entirely inside server components.** Treat the loader as "a thin proxy for pulling a server component in as an RSC payload".
- **`throw` errors.** There is no need to convert them to status codes and return them via `data()`. Throwing `redirect({ to })` lets the router pick it up, and any other exception falls back to the router's default error component, drawn in the screen's frame (see "Error / Not Found"); if the screen was already there, it stays (see "When a reload fails"). Absence that is a screen state (a deleted document) is rendered by the server component itself, not thrown.
- **Carve out only the parts that need client state with `"use client"`.** Make only the parts that hold forms or interactions into client components.
- **When calling a server function from the client, wrap it with `useServerFn(fn)` and read what it resolves to through `readServerFnResult`.** The first makes `throw redirect({ to })` inside the usecase navigate automatically; the second turns a response of an unexpected shape into a system error instead of a phantom success. A save of something typed is called through `stayingHere` instead of `useServerFn`, so that an ended session does not take the typed text off the screen (see "A session that ended while something is being written").
- **The primitives are React 19's own** — `useActionState` for forms, `useTransition` + `useOptimistic` for inline actions, plain `<form>` elements, `router.invalidate()` to reconcile. No query cache, no form library, no toast library: none of these is a dependency of `apps/web`.

## RSC owner patterns

There are three ways an RSC is handled here, distinguished by **who holds and invalidates the Flight payload**, plus the client-owned list for membership changes.

### 1. Held by the route loader (the default)

A fragment tied 1:1 to the URL. The router cache owns it and refetches it via `router.invalidate()`.

```tsx
// illustration — the awaited form
const loadTodoListRouteData = createServerFn({ method: "GET" }).handler(
  async () => {
    const { TodoList } = await import("@/components/todo/TodoList");
    const Rendered = await renderServerComponent(<TodoList />);
    return { TodoList: Rendered };
  },
);

export const Route = createFileRoute("/todo/")({
  // Cache the resolved RSC in prod so a revisit reuses it; keep `0` in DEV for HMR.
  // Freshness after a mutation is driven by an explicit `useRouter().invalidate()`,
  // not by re-running the loader on every navigation.
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  loader: () => loadTodoListRouteData(),
  component: HomePage,
});
```

Since the route file also enters the client graph, do not statically import server-only DI or server components. Confine them to the `createServerFn` handler side, and have the loader merely call that bridge.

**When to choose**: fragments uniquely determined by URL parameters, such as list and detail pages. In this app every `_app/*` route is one.

#### Streaming variant: defer the payload and show a skeleton

The awaited form blocks navigation until the data is fully resolved. To make the shell appear instantly and stream the fragment in, the bridge **returns the unresolved promise** and a client-side `<Suspense>` boundary renders a skeleton until the React Flight payload arrives. This is the form every route under `apps/web/app/routes/_app/` takes. The timeline's list, without its second fragment:

```tsx
// apps/web/app/routes/_app/_timeline.index.tsx (excerpt)
const renderTimeline = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .inputValidator(validateInput(timelineSearchSchema))
  .handler(async ({ data }) => {
    const { TimelineFeed } = await import("@/components/timeline/TimelineFeed");
    return { Timeline: renderServerComponent(<TimelineFeed search={data} />) };
  });

export const Route = createFileRoute("/_app/_timeline/")({
  // Mandatory for the streaming variant: a re-run loader hands out a fresh
  // promise and would re-suspend the boundary on every revisit.
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loaderDeps: ({ search }) => compactSearch(search),
  loader: ({ deps }) => {
    // Not awaited: a slow or failed call waits and fails where the list stands.
    // `begun` notes when, for what is changed on the screen after that.
    const Timeline = begun(
      renderTimeline({ data: deps }).then((r) => r.Timeline),
    );
    return unawaited({ Timeline, loadId: Date.now() });
  },
  component: TimelinePage,
});

function TimelinePage() {
  const load = Route.useLoaderData();
  const { Timeline, loadId } = load;
  const search = Route.useSearch();
  return (
    <CatchBoundary
      key={JSON.stringify(compactSearch(search))}
      getResetKey={() => loadId}
      errorComponent={RouteError}
      onCatch={(error) => {
        markLoadFailed(load);
        reportRouteError(error);
      }}
    >
      <Suspense fallback={<SkeletonCards />}>
        <Loaded promise={Timeline} />
      </Suspense>
    </CatchBoundary>
  );
}
```

What the URL alone decides — the header's controls, the calendar — is a layout route of its own around the list, so it is there at once and does not move when the list arrives:

```tsx
// apps/web/app/routes/_app/_timeline.tsx (excerpt)
export const Route = createFileRoute("/_app/_timeline")({
  staticData: { header: { kind: "top", title: "タイムライン" }, rail: true },
  codeSplitGroupings: [],
  validateSearch: (search) => searchSchema.parse(search),
  head: ({ match }) =>
    routeHead(match, { title: "タイムライン — fog", path: "/" }),
  component: TimelineFrame,
});

function TimelineFrame() {
  const search = compactSearch(Route.useSearch());
  return (
    <TimelineJumpProvider>
      <TimelineHeader search={search} />
      <Rail>
        <TimelineCalendar search={search} />
      </Rail>
      <Outlet />
    </TimelineJumpProvider>
  );
}
```

The header itself is the shell's: it comes from `staticData.header`, `HeaderActions` and `HeaderTakeover` put a screen's controls into it, and `Rail` fills the right column of a route that declares `rail: true` (`apps/web/app/components/layout/ShellSlots`). A screen whose title is its data (a topic's name) declares `{ kind: "screen" }` and draws the row itself with `ScreenHeader`.

Two helpers carry the pattern:

- `streamingRouteOptions` (`apps/web/app/presentation/streamingRoute.ts`) is spread into every streaming route. It sets `ssr: !import.meta.env.DEV`: under `vite dev` an SSR response carrying an RSC payload never emits the stream end, so the streamed leaf stays unhydrated; the production build (`pnpm build && pnpm preview`) streams and hydrates correctly. Limit: browser checks under `pnpm dev` therefore do not cover the SSR streaming path — verify that on the preview build.
- `Deferred` (`apps/web/app/components/ui/Deferred/index.tsx`) resolves the promise on the client with `use(useDeferredValue(promise))`. The `useDeferredValue` is what keeps the already-resolved content on screen when `router.invalidate()` hands out a *replacement* promise after a mutation: router state arrives through an external store and cannot ride a transition, so without it the boundary would drop back to its fallback before the list is drawn again. The replacement comes only once it has been read to its end (see "When a reload fails").

The skeleton is one part for every screen: `SkeletonCards` (`apps/web/app/components/ui/SkeletonCards`), cards with a title's and a line's bar where the first items will stand. It does not animate and does not copy the screen it stands in for. It sits in a `LoadingRegion` (`apps/web/app/components/ui/LoadingRegion`) — the single `role="status"` with `aria-busy` and the loading label. On a route that declares its header as `screen`, `asPageHeading` makes that label the page's `h1` while the name it will carry has not arrived.

**Route-level pending is a separate mechanism**, wired in `apps/web/app/router.tsx` as `defaultPendingComponent: RoutePendingFallback` with `defaultPendingMs: 200` / `defaultPendingMinMs: 300`. It shows for any route whose loader stays unresolved past the threshold. A streaming route is not automatically exempt: on client navigation its loader still awaits the `/_serverFn/…` round trip that hands over the unresolved promise, and if that hop is slower than `defaultPendingMs` the route-level fallback stands in until the call answers and the fragment skeleton after it; both are the same cards in the same place. A screen whose header or controls must stay while its list is fetched again (the timeline, the search) does not await the call at all: its loader returns promises derived from it, and the wait falls on the screen's own boundary. The layouts' `beforeLoad` still runs first, and what the router draws for that wait is another element than the screen that replaces it: a sheet opened there closes and what was typed is lost. So a header or controls that hold state stand in a layout route around the list's (`_timeline.tsx`, `search.tsx`), which the router draws at once because it has nothing to load: no `loader`, no `beforeLoad`, and `codeSplitGroupings: []`, since a component the build puts in a chunk of its own counts as something to load. `presentation/screenFrames` holds this for the two (see the DOM section of `docs/test.md`). A header without state needs only a `pendingComponent` that draws it around a skeleton (`topics.tsx`). The router takes a load it did not wait for as a success, which at `staleTime: Infinity` it would show again for good; `presentation/failedLoads.ts` keeps the ones that failed apart. The loader returns through `unawaited`, the screen's boundary calls `markLoadFailed` for a failure that only drawing meets, and `withoutFailedLoads` (`router.tsx`) loads such a screen anew when it is opened again — after a preload that failed unseen, by the way back, by its link. Limit: a preload whose call was answered but whose stream failed is known to have failed only once it is drawn, so that visit shows the failure with 再試行. In the browser the root's config is not asked for again (`routes/__root.tsx`), and a session check that gets no answer lets the navigation through (`presentation/authGuard.ts`), so that a lost connection fails inside the shell.

#### When a reload fails

What is on the screen stays, with everything written on it, and the frame says so; no route does anything for it. `withKeptScreens` (`apps/web/app/presentation/keptScreens.ts`, composed in `router.tsx`) holds back what a loader brings for a match that is already shown until all of it can be read, and only then puts it on the screen: an error boundary unmounts what it held, so a failure must be known before it is drawn. A promise that `renderServerComponent` fulfilled can still fail while its content streams in; `readServerTree` (`presentation/serverTree.tsx`) reads it to its end. A promise whose piece of the answer did not come before the connection was lost would wait for good; `cutAnswerMiddleware` (`presentation/cutAnswerMiddleware.ts`), which `start.ts` puts before every server function, rejects it. A loader of several promises keeps the parts that failed and takes the ones that came. Reloads can meet: each part shows the latest load it came with, and the notice stays while a later one has failed.

- `ReloadNotice` (`apps/web/app/components/layout/ReloadNotice`) says 「最新の内容を読み込めませんでした。」 with 再試行, in the row of the header (`HeaderBar`) and under the lockup of `AuthFrame`, until a reload succeeds. It is hidden while a failure stands in the screen's own place (`data-load-failed`), which has the same 再試行. The change that led to the reload has been made, so a screen reports only the failure of the change itself.
- What stays, and what the router's cache shows on the way back to a screen, is from before the change. So the screen records what a confirmed change took away or rewrote, and lays it over what the loader brought without waiting for the reload. A new load does not end that either: reloads can meet, and one that began before the change may be the last to come. The record is kept with `useMadeHere` (`presentation/madeHere.ts`) and not in a `useState`: it is there again when the screen was left before the reload came, and takes the answer that came after it was left. It lasts until the page is loaded anew, so it must not hide what is changed back later; each record names either the version or the time that ends it, or an id that is never used again.
  - By id: `UNLINKED` in `CredentialList`, `REVOKED` in `AiConnectionsList`.
  - By version, for what was rewritten: `edited` in `TimelineBoard`, `SAVED` in `TopicDetail`. The later version is shown, whichever side it is on.
  - By time, for what can come back, and for a change to all of a list or to its count, which reaches past what the screen has listed: `removed` in `TimelineBoard`, `MADE` in `TopicsBoard` and `TrashBoard`, `ALL_REVOKED_AT` in `AiConnectionsPanel`, `SAVED` in `RetentionForm`. It is laid only over the loads that began before it. The route's loader notes when it began with `begun`, before anything it awaits, and `Loaded` (`components/ui/Loaded`), in the place of `Deferred`, hands that down with the content (`useLoadedAt`). What the server drew into the page has no note and counts as older than any change.
  - A list put together from several reads (the timeline's window with the pages and windows held beside it, the trash's pages) keeps the time of each, and the record is laid over each by its own before they are merged (`withChanges` in `timeline/changes.ts` and `trash/changes.ts`). The time of the latest read says nothing about what an earlier one holds.
  - A page that is counted from the start (the trash's) does not follow on pages read before a change: 「さらに表示」 reads them all again while there is such a change. The timeline and the search go on from a cursor.
- A screen opened again from the router's cache is kept as well. Where a change leads to the screen of what was changed, `useOpenChanged` (`presentation/useOpenChanged.ts`) drops the copy from before the change first: saved, a document never opens as it was.
- Not kept: a first load, another target (other params or `loaderDeps`), and a call that answers with a redirect, not found, 401 or 403. These go to the router or the boundaries (see "Error / Not Found").
- Limit: of what a server component throws while it streams, the browser learns only that the server failed. The session is then asked for again, and a user without one goes to the login. A 403 or a `notFound` thrown there is kept with the notice like any other failure, so render an absence instead of throwing it (`KnowledgeNotFound`).
- `ReloadNotice` makes the header higher, and gives its height to `--space-landing` (`styles/tokens.css`), so that what is scrolled to stops under it. While it loads again it keeps that height: a retry that fails puts the same notice back over the same place.
- What was kept is not taken for new: `withoutFailedLoads` loads it again on the next move.
- `loadId` in a loader result only tells one load from the next, to reset a `CatchBoundary`. Where a part was kept, it stands beside the new `loadId`; when a part's own load began is noted on its promise (`begun`).
- A screen that must look busy while the same content is asked for again reads `reloading` from its match (`presentation/reloadState.ts`), as the search does.

### 2. Call directly from an event handler

Load more data triggered by a user action and merge it into client state. The timeline's infinite scroll is the instance: `TimelineBoard` calls `loadTimelinePageFn` (a GET server function returning a page of view objects, not an RSC) from a transition and merges the result into the list it owns.

```tsx
// apps/web/app/components/timeline/TimelineBoard/index.tsx (excerpt)
const fetchPage = useServerFn(loadTimelinePageFn);
const [loadingOlder, startOlder] = useTransition();

const loadMore = (direction: Direction) => {
  setFailed(false);
  startOlder(async () => {
    const readAt = Date.now();
    try {
      const result = readServerFnResult(
        await fetchPage({ data: { cursor, direction, limit, keyword: null } }),
        isTimelinePageResult,
        "loadTimelinePageFn",
      );
      setLoaded((current) => hold(current, readTogether(result.items, readAt)));
      setCursors((current) => ({ ...current, [direction]: result.nextCursor }));
    } catch {
      setFailed(true); // a fixed sentence and 再試行 where the page would stand
    }
  });
};
```

**When to choose**: when you don't want it included in the initial load and want to fetch it incrementally on user action.

### 3. Composite Component (embedding client slots)

Not adopted. Every screen is complete with a streamed leaf + ordinary `"use client"` islands. `createCompositeComponent` / `CompositeComponent` from `@tanstack/react-start/rsc` remain available for the case where client interactivity has to be injected into server-rendered markup through `children`, a render prop or a component prop; when you find yourself peeking into a server slot with `Children.map` / `cloneElement`, that is the case.

### Selection flow

| Condition | What to choose |
|---|---|
| Tied 1:1 to the URL | **loader** (streaming variant) |
| Don't want it in the initial load, triggered by user action | **Direct call from an event handler** |
| Want to mix a client UI into server markup | **Composite Component** (not adopted) |
| Elements are added to or removed from the list on the page | **Client-owned** (below) |

**Bad pattern**: "dual ownership" where the same fragment is fetched by two owners and only one is invalidated.

### Held by the client (membership changes)

A loader-owned RSC list can reflect within-element state immediately via an item-local `useOptimistic`, but **operations that change membership, such as add/remove, are changes to parent state**, so an item-local `useOptimistic` cannot reach them. The leaf hands the list to a `"use client"` island seeded by the server value, and the island owns the entire array with `useOptimistic(base, reducer)`.

**Who calls the server function is determined by "the kind of operation"**:

- In-item operations (a topic's 完了) have the leaf call the server function itself. Since the request itself doesn't change membership and the leaf survives it, its pending or optimistic state and its error display live there too (`TopicDetail` and its `useOptimistic` 完了). A memo's edit is not among them: a move away from the timeline takes the leaf along while the save is on its way, so the shell hosts the editor and `MemoEntry` only opens it (`useEditMemo`).
- Operations that change membership (add / remove) have the owner (the island) call the server function. In particular, **delete must be called by the owner**: with optimistic deletion the leaf unmounts before the request settles, so the error UI placed in the leaf would be discarded. **Add is not optimistic**: the editor stays open and pending until the server has confirmed, so a failure leaves what was written in its place, and the new item joins the list with the refetch (`MemoComposerProvider`) or from the confirmed answer (`TopicsBoard`).

Every operation calls `router.invalidate()` once it settles, and the optimistic list is re-based onto the refetched latest value (it reverts automatically on failure). The reference implementation is `apps/web/app/components/timeline/TimelineBoard`; the worked example below is its shape. Where the header or a draft stands outside the list's error boundary (`TopicsBoard`), the owner stands there too: the boundary drops the list when its first load fails, and what was added and what was removed must not part ways with it.

**When to choose**: when a list on the page gains or loses elements there. Keeping it loader-owned forces a removal to wait on two server round trips, making it feel sluggish.

## Canonical form of the server-only entry point

Usecase invocation on the server goes **through the helpers in `apps/web/app/presentation/serverAction.ts`**. Calling `getContainer()` directly does technically work, but the helpers are the standard.

### The 2 helpers provided

| helper | Purpose |
|---|---|
| `serverData(loadModule, run)` | **Reads** from server components |
| `loadServerDeps(loadModule)` | Loads the DI + usecase module in parallel inside a server function handler |

Both run `getContainer()` and the **dynamic import** of the usecase module in parallel (see the JSDoc in `serverAction.ts` for why the import must stay dynamic).

### Declare the server function itself **inline** at the call site

A server function (mutation / GET loader bridge) must **always have the chain from `createServerFn(...)` through `.handler(...)` written directly at the call site**. Pre-applying common middleware in a separate module and exporting it is **NG**.

```ts
// ✅ correct — complete the chain at the call site
// apps/web/app/components/timeline/actions.ts
export const postMemoFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(postMemoSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/memo/postMemo"),
    );
    return module.postMemo({
      container,
      input: { userId, body: data.body, actor: await userActorOf(userId) },
    });
  });

// ❌ NG — importing a pre-built builder from a separate module
// breaks the build because TanStack Start's RSC plugin can't trace the chain root.
import { defineServerFn } from "@/presentation/serverFn";
export const postMemoFn = defineServerFn
  .inputValidator(validateInput(postMemoSchema))
  .handler(/* ... */);
```

TanStack Start's RSC plugin separates the handler body into the RSC environment on the premise that **a literal `createServerFn(...)` call exists within the same module**. If you start the chain through a re-export, static analysis fails and the build falls over with `Errored while resolving ... Got Plugin driver is already dropped`. A bit of duplication (writing `.middleware([...])` every time) is the price. `noStoreMiddleware` (`apps/web/app/presentation/noStoreMiddleware.ts`) stamps `Cache-Control: no-store` and rides along on every mutation and every authenticated read.

### Division of transport-validation responsibility (serverData vs `inputValidator`)

The fact that `serverData` **does not take a schema** is a deliberate design choice: it declares in the type signature "the precondition that the caller has already passed the transport boundary". The usage split:

| Input source | Validation point | wrapper |
|---|---|---|
| URL search params | route's `validateSearch: schema.parse` | `serverData` (receives the value trusting the type) |
| Forwarding from a parent server fn | parent fn's `inputValidator(schema)` | `serverData` (receives the value trusting the type) |
| Direct POST from the client | the server function's `inputValidator(validateInput(schema))` | `loadServerDeps` inside the handler |

> **Convention**: `serverData` is **for internal calls only**. Any place that handles external input (URL / form / fetch) must **always finish transport validation with either `validateSearch` or `inputValidator` before** passing arguments to a loader wrapped with `serverData`. Do not run Zod again right before the usecase (the VO factory re-validates the same constraints, so it would be a duplicate and would diverge from AGENTS.md's "validate at the boundaries").

Example: `apps/web/app/routes/_app/_timeline.tsx` normalizes the URL with `validateSearch: (search) => searchSchema.parse(search)` (a schema whose every entry falls back to "absent", so it never throws), then `renderTimeline` in `_timeline.index.tsx` re-validates the transport with `inputValidator(validateInput(timelineSearchSchema))` → passes a typed value to the server component `TimelineFeed`, and `loadPage` / `loadDay` / `loadAround` (wrapped with `serverData` in `apps/web/app/components/timeline/TimelineFeed/index.tsx`) **merely trust** that type.

### Exception where calling `getContainer()` directly is allowed

A helper function that **just hits ports in a few lines**, like the session check, and needs no usecase module may call `getContainer()` directly without going through a wrapper (see "Shared server logic" below). Always place `import "@tanstack/react-start/server-only";` at the top of the file.

## Server component (with data fetching)

The server component is an `async` function that calls loaders wrapped with `serverData`. The document page:

```tsx
// apps/web/app/components/documents/DocumentFeed/index.tsx (excerpt)
const loadDocument = serverData(
  () => import("@repo/core/application/knowledge/getDocument"),
  async ({ container }, { getDocument }, userId: string, documentId: string) =>
    getDocument({ container, input: { userId, documentId } }),
);

/**
 * The streamed leaf of `/documents/:id` (P-08). Absence and the trash are
 * a screen state, not an error page.
 */
export async function DocumentFeed({ documentId }: { documentId: string }) {
  let data: Awaited<ReturnType<typeof loadPage>>;
  try {
    data = await guardStreamedRender(async () => {
      const { requireUserId } = await import("@/presentation/currentUser");
      const userId = await requireUserId();
      return loadPage(userId, documentId);
    });
  } catch (error) {
    if (extractSerializedError(error).kind === "notFound") {
      return <KnowledgeNotFound subject="ドキュメント" />;
    }
    throw error;
  }
  const { document, sources, topic } = data;
  return <article aria-labelledby={TITLE_ID}>{/* … */}</article>;
}
```

### Points

- Because we `await` inside the server component, there is no need to assemble the data in the loader.
- `guardStreamedRender` (`apps/web/app/presentation/errorResponseMiddleware.ts`) wraps the read of every streamed leaf. The HTTP status is already committed by the time the leaf renders, so what it does is classify the failure the way the middleware would — for redaction and for the `system` / `unknown` logging branch — and rethrow. What reaches the client through the RSC error frame is `kind: "unknown"` unless the `serialized` payload survives that boundary; both fail towards less information.
- A `notFound` from the usecase is **rendered**, not thrown: `KnowledgeNotFound` (`apps/web/app/components/knowledge/KnowledgeNotFound`) is the 「見つからない」 state of P-07 / P-08 / P-09 / P-10 with the way back to the topic list. A leaf whose route declares its header as `screen` draws a `ScreenHeader` above it, so the page keeps its `h1` and its way back. The router's default 404 is for URLs that match no route (see "Error / Not Found").
- Consolidate the DI / module loading for usecase invocation on the `serverData` wrapper. Calling `getContainer()` directly requires writing `import "@tanstack/react-start/server-only";` every time, and the moment someone adds a single static import line, the server graph risks leaking into the client; the wrapper's dynamic import structurally blocks this.
- The leaf hands its data to the client island and keys the island on the URL (`TimelineFeed` → `<TimelineBoard key={…} initial={…} search={…} />`), so a `router.invalidate()` for the same URL keeps the island — with its scrolled-in pages — and a URL change remounts it.

## Route definition (a thin proxy that pulls in an RSC)

The route's only responsibility is "pass URL parameters to the server component and send the rendered result to the client as an RSC payload". The streaming route above is the canonical shape; the document detail route (`apps/web/app/routes/_app/documents_.$documentId.tsx`) is the same with `params.documentId` in place of `search`.

### Points

- The loader merely calls the server function bridge. Confine `renderServerComponent(<RSC />)` and server-only imports to the bridge's handler side.
- **Place the shared shell in the parent route's `component`. Do not include the shell in the arguments to the leaf's `renderServerComponent(...)`.** If you do, the shell gets swapped out along with the entire RSC tree and remounted on every transition, and client state such as navigation is lost and flickers. Here the pathless layout `apps/web/app/routes/_app.tsx` renders `AppShell` (`apps/web/app/components/layout/AppShell`) around an `<Outlet />`; every screen with the app's navigation is a child of it, and only the leaf goes into the RSC payload. Its sibling `apps/web/app/routes/_auth.tsx` renders `AuthFrame` (`apps/web/app/components/layout/AuthFrame`) for the screens without navigation: login, signup and the password reset directly under it, and AI client authorization and the reset's done page under the nested pathless `_auth/_authenticated.tsx`.
- The `beforeLoad` of `_app.tsx` and `_auth/_authenticated.tsx` is the navigation aid, one shared function: `requireSessionBeforeLoad` (`apps/web/app/presentation/authGuard.ts`) reads `readAuthStateFn` (`apps/web/app/presentation/authState.ts`) and bounces an unauthenticated visitor to `/login` with a same-origin `?redirect=` (`toSafeRedirect`). Reading through `readAuthStateFn` is also what marks every document under those layouts `Cache-Control: no-store`. The guard proper is `requireUserId()` in every server execution point — `beforeLoad` only saves a round trip.
- `head` goes through `routeHead` (`apps/web/app/presentation/head.ts`) so every route carries a title and canonical path.
- Since `staleTime` remains in effect even after navigation, the cache can be reused when you return to the same URL. When you want to force a refetch, use `useRouter().invalidate()` on the client.
- Input validation uses `.inputValidator(...)`. **Do not use the old API `.validator(...)`.**

## Shared server logic (authentication helper)

The session check used by every server component and server function is `apps/web/app/presentation/currentUser.ts`. It is port access with no usecase module, so it is the escape hatch that calls `getContainer()` directly.

```typescript
// apps/web/app/presentation/currentUser.ts
import "@tanstack/react-start/server-only";

export async function getCurrentUserId(): Promise<string | null> {
  const token = readSessionToken();
  if (token === null) return null;
  const container = await getContainer();
  const verified = await container.sessionCodec.verify(token, container.clock.now());
  if (verified === null) return null;
  const account = await readAccountStateOrNull(container, verified.userId);
  if (account === null || account.status !== "active") return null;
  if (account.sessionEpoch > verified.sessionEpoch) return null;
  return verified.userId;
}

export async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (userId !== null) return userId;
  const url = getRequestUrl();
  const target = toSafeRedirect(`${url.pathname}${url.search}`);
  throw redirect({
    to: "/login",
    search: target === undefined || target === "/" ? {} : { redirect: target },
  });
}
```

- `getCurrentUserId` verifies the cookie's signature and expiry, then reads the account's current `sessionEpoch` from the user's own Durable Object — on every request, never cached — and treats a generation the object has moved past as no session. Every rejection is the same `null`; nothing about why reaches the caller. A token naming an object that was never initialised (`SystemError(NotInitialized)`) is folded here, and only here, because it is a stale or forged credential, not a broken server.
- `requireUserId` bounces to `/login` carrying the current path (S-AC-03). The carried value passes `redirectPathSchema` (`apps/web/app/presentation/redirectSearch.ts`): same-origin, no `//`, no backslash, no `/_` framework path, no control characters — the same check the login route applies on the way back.
- Just calling `await requireUserId()` at the top of a server function handler or inside `guardStreamedRender` completes the authentication check. There is no `createMiddleware` for it; a plain helper pairs better with RSC. There is no `cache()` around it either: the epoch read is deliberately per call.

The `import "@tanstack/react-start/server-only";` at the top of the file is a mandatory guard when taking the escape hatch.

## Server Function (mutation)

Consolidate state-changing operations into `createServerFn({ method: "POST" })`. For reads, use `createServerFn({ method: "GET" })`, expressing whether there are side effects via the method. For both, always prepend `.middleware([errorResponseMiddleware, noStoreMiddleware])`, and have the first middleware catch throws from **both** `inputValidator` and the handler and convert them into the `AppServerError` envelope and an HTTP status. The client wraps it with `useServerFn(fn)` (or, where something typed is saved, `stayingHere`), reads the resolved value through `readServerFnResult`, and passes the call to React 19's **`useActionState` / `useTransition` / `useOptimistic`**. A generic hook (a `useServerAction`-style wrapper) is intentionally not provided.

### Division of input-validation responsibility

Input validation happens in **only 2 places**. The usecase is not involved.

| Layer | Responsibility |
|---|---|
| Transport boundary (`inputValidator`) | shape / DoS check. Only whether the JSON matches the expected signature |
| Domain VO factory (`MemoBody.create`, etc.) | The final gate for business invariants |

The usecase **trusts the static type of the input and focuses on applying domain logic**. When the VO factory throws a `BusinessRuleError`, it reaches the client as-is in the envelope (`{ kind: "business" }`).

Because `createServerFn`'s `inputValidator` runs on both client and server, the schema statically imported from it **must not pull in `@repo/core/domain/*` or `@repo/core/application/*` at all**. Keep the schema presentation-independent in `apps/web/app/components/<area>/schema.ts`; the same file carries the **result guards** (`isPostMemoResult` etc.) the client reads responses through.

```typescript
// apps/web/app/components/timeline/schema.ts (excerpt)
// Transport bounds only; the value objects hold the business rules.
export const postMemoSchema = z.object({
  body: z.string().max(100_000),
});

/** What `postMemoFn` resolves to, checked at the client boundary. */
export function isPostMemoResult(value: unknown): value is PostMemoResult {
  return (
    isRecord(value) && isRecord(value.memo) && isNonEmptyString(value.memo.id)
  );
}
```

`validateInput` (`apps/web/app/presentation/validator.ts`) turns a Zod failure into `InputValidationError` — the presentation layer's `kind: "validation"` variant with `fieldErrors` — thrown as an `AppServerError` so the same middleware serializes it.

### Reading what a server function resolved to

`errorResponseMiddleware` turns every failure it sees into a rejection, but a response that never reached it — a Worker that died before the handler ran, a platform 500 rendered as JSON, a proxy answering in the server function's place — **resolves** on the client with whatever body the transport parsed. A caller that went on to `router.invalidate()`, clear the form or navigate would be acting on a write that never happened. So every call site reads the resolved value through `readServerFnResult(value, guard, name)` (`apps/web/app/presentation/serverFnResult.ts`) and treats a shape it does not recognise as a system error (`UNEXPECTED_SERVER_FN_RESULT`, retryable): the draft stays, the message shows, the user retries.

```tsx
readServerFnResult(
  await stayingHere(postMemoFn({ data: { body } })),
  isPostMemoResult,
  "postMemoFn",
);
```

### A session that ended while something is being written

`requireUserId` answers an ended session with a redirect to the login. Following it is right for a press or a screen that loads, and costs the reader the text when it is the save of something typed. So the save calls the server function through `stayingHere(answer)` (`apps/web/app/presentation/stayingHere.ts`), which turns that redirect into a failure, and the form words it with `writingFailure(error, whatFailed)` or `formFailure` (`apps/web/app/components/auth/failure.tsx`): the session ended, with a link that opens the login in a new tab. The cookie is shared between tabs, so the same form can save after that.

A read made while a form is open over it (`SourceMemoPicker`) goes the same way. An operation with nothing typed (a delete, a topic's 完了, a restore) and a screen's own load keep `useServerFn`. Each form's suite holds its side. Where one server function serves both, the other side is held too (`topicDetail`, `trashBoard`, `timelineBoard`). Limit: nothing fails when a new form is written without `stayingHere`, or when another press or load is given it.

### Form submission uses `useActionState`

`<form action={action}>` + `useActionState` is the canonical React 19 approach. The request for a password reset:

```tsx
// apps/web/app/components/auth/PasswordResetRequestForm/index.tsx (excerpt)
const [failure, action, pending] = useActionState<FormFailure | null, FormData>(
  async () => {
    try {
      readServerFnResult(
        await request({ data: { email } }),
        isResetRequestedResult,
        "requestPasswordResetFn",
      );
    } catch (error) {
      return formFailure(error, "送信できませんでした。");
    }
    toast(RESET_REQUESTED_MESSAGE);
    return null;
  },
  null,
);

<form action={action} aria-busy={pending}>…</form>
```

Fold the display message into the state: `displayFailure(failure, whatFailed)` turns any thrown value into the sentence to show — the reason when the user can act on it, otherwise only what did not happen. Where a form has more than one field, branch on `extractSerializedError(failure)` — `kind` and `code` — and assign the message to the field it concerns (`AuthForm` maps `PASSWORD_TOO_WEAK` to the password field and a duplicate address to the head of the form, with the way to log in). The fields are controlled, because React resets an uncontrolled form once its action settles, failed or not.

An editor that outlives one attempt — opened, closed with a question, reopened on its draft — holds plain state instead (`MemoComposerProvider`, `MemoEditDialog`). It has to stop a second submit by itself: two submits dispatched in the same frame (Enter and a click) both arrive before the pending state disables the controls.

```tsx
// apps/web/app/components/timeline/MemoComposer/index.tsx (excerpt)
// A second submit in the same frame arrives before `pending` renders.
const inFlight = useRef(false);

const submit = async () => {
  if (body === null || inFlight.current) return;
  inFlight.current = true;
  setPending(true);
  setError(null);
  try {
    readServerFnResult(
      await stayingHere(postMemoFn({ data: { body } })),
      isPostMemoResult,
      "postMemoFn",
    );
  } catch (failure) {
    setError(writingFailure(failure, "投稿できませんでした。…"));
    return; // the editor stays open on what was written
  } finally {
    inFlight.current = false;
    setPending(false);
  }
  finish(null);
  toast("メモを投稿しました");
  await router.invalidate();
};
```

### Inline actions use `useTransition` + `useOptimistic`

For **immediate actions outside a form**, such as a delete button in a list, take a transition with `useTransition` and dispatch the optimistic update **from within the transition**. The list owner's delete:

```tsx
// apps/web/app/components/timeline/TimelineBoard/index.tsx (excerpt)
const [shown, removeShown] = useOptimistic(base, (current, id: string) =>
  current.filter((memo) => memo.id !== id),
);
const [deleting, startDelete] = useTransition();

const runDelete = (memo: TimelineItemView) => {
  setDeleteFailure(null);
  startDelete(async () => {
    removeShown(memo.id);
    try {
      readServerFnResult(
        await softDelete({ data: { memoId: memo.id } }),
        isSoftDeleteMemoResult,
        "softDeleteMemoFn",
      );
      // Keep it out of the list across the optimistic revert, and out of
      // everything that was read before.
      const removal = { memoId: memo.id, at: Date.now() };
      setMade((known) => ({ ...known, removed: [...known.removed, removal] }));
      setDeleteTarget(null);
      toast("メモをゴミ箱に移動しました");
      await router.invalidate();
    } catch {
      setDeleteTarget(null);
      setDeleteFailure(memo); // 「削除できませんでした。」 and 再試行 under the memo
    }
  });
};
```

#### A delete that leaves the screen drops the cache instead of invalidating

`router.invalidate()` marks matches stale **and then calls `load()`**, and that load carries `forceStaleReload`, so at `staleTime: 0` — `pnpm dev`'s setting — it re-runs the loader of the match the caller is standing on, including one a `filter` deliberately did not mark. On a screen whose own subject was just trashed that loader answers `notFound()`, and 「…が見つかりません」 is drawn for a frame before the navigation lands.

So a mutation that deletes what the screen is showing and then navigates away reconciles with `router.clearCache()`, which drops matches without loading any, called **twice**: once before the move, so the destination is re-read as a new match, and once after, so the screen being left does not sit in the cache holding the deleted subject and come back through the browser's 戻る. `TopicDetail` (`apps/web/app/components/topics/TopicDetail`) and `DocumentActions` (`apps/web/app/components/documents/DocumentActions`) are the two places. Its cost is that the whole router cache goes, so unrelated screens re-read on their next visit. Mutations that stay on the page keep `router.invalidate()`.

Once the server has confirmed such a delete, a later failure belongs to the navigation and not to the delete: the `catch` closes the confirmation and reports nothing, so the dialog cannot be used to confirm a second delete of something already in the trash. Both halves are held by `renderWithReloadingRoutes` (see the DOM section of `docs/test.md`), which draws the two screens over real loaders at `staleTime: 0` and judges which loaders re-ran.

The leaf (`MemoEntry`) only asks for the delete through a callback and owns nothing about it — the failure is drawn by the board next to the memo that came back, because the leaf would have been unmounted by the optimistic removal. The edit (`MemoEditDialog`, `editMemoFn` with the OCC `expectedVersion`) stands in the shell, outside the screen, so neither a refetch nor a move can take away what is being saved. It stays open and pending until the server confirms it. The timeline holds the whole memo and opens it at once (`useEditMemo`), and hears of the saved memo (`onSaved`) so that the owner's copy of the list is current before `router.invalidate()` re-bases it. The search, a topic, a document and a memo's history open it by id (`useOpenMemo`): none of them holds the version a save needs, and all but the history only an excerpt, so it reads the memo first. A move to another address closes the editor, but not while a save is on its way: its failure would have nowhere to show. Whether the memo stays on the list — another tab or an AI client may have deleted it — is the refetched window's answer: what the window covers (from its first memo to its last, and on past an end without a cursor) and does not carry is dropped from what the owner holds beside it (`pruneToWindow`). Limit: pages scrolled in beyond the window are not refetched, so a memo deleted elsewhere stays there until the screen is loaded anew.

### Failures such as Conflict

A conflict the usecase can describe is an answer, not an error: `editMemo` and `editDocument` return `{ result: "conflict", conflict }` with the version somebody else saved, and the editor shows it and asks before writing over it. What still arrives as `ConflictError` is the race past that check; `isOptimisticLockFailure(failure)` names it, and the screen refetches and keeps the draft:

```tsx
// apps/web/app/components/timeline/MemoEditDialog/index.tsx (excerpt)
} catch (failure) {
  setError(writingFailure(failure, "保存できませんでした。…"));
  if (isOptimisticLockFailure(failure)) await router.invalidate();
}
```

For any other kind-specific branch, use `extractSerializedError(failure)` in the `catch` and switch on `error.kind`.

### Points

- `useServerFn(fn)` auto-detects `isRedirect` and converts it into a router navigation. This avoids falling through the client's try/catch when the usecase does `throw redirect({ to: "/login" })`. `stayingHere` does the opposite, on purpose.
- A `useActionState` action may be async. State updates both before and after `await` enter the same transition. Passing it to `<form action={formAction}>` lets it progressively enhance even on a client where JS has not yet arrived.
- When you want to update a loader-owned RSC on success, explicitly `await router.invalidate()` inside the action / transition. "When to invalidate" is the caller's responsibility. A delete that navigates away from the deleted subject is the one case that reconciles with `router.clearCache()` instead (above).
- Per-field messages come from branching on `extractSerializedError(e)` (`kind` / `code`, and `fieldErrors` on a `validation` error). Validation is consolidated on the server-side Zod, so it arrives in the same envelope no matter which entry point (server function / route loader / test) calls it; there is no client-side form library and no duplicated schema on the client.
- An item-local `useOptimistic` only works on **state that the item owns**. Membership changes belong to the owner island (`TimelineBoard`, `TrashBoard`, `TopicsBoard`): an add waits for the server, a remove filters, `router.invalidate()` re-bases onto the settled value, and delete is never placed in the leaf.

## Error / Not Found

No screen defines an `errorComponent` or a `notFoundComponent`. `apps/web/app/router.tsx` sets the router's defaults — `RouteError` (`apps/web/app/components/ui/RouteError`) and `NotFound` (`apps/web/app/components/ui/NotFound`) — and the frame they are drawn in is decided by where the failure happens. This is for a load with nothing on the screen yet; a reload that fails leaves the screen (see "When a reload fails").

```
Exception source (loader / beforeLoad / a streamed fragment's promise / a render)
    ↓ throw
The failing route's boundary: the router's default RouteError,
drawn in the parent layout's Outlet  ←  a screen under _app: in the app shell
                                     ←  a screen under _auth: in the auth frame
    ↓ the failing route is __root, _app or _auth itself (its guard, its frame)
AuthFrameRouteError                  ←  RouteError in an auth frame of its own
```

- `RouteError` is 「読み込めませんでした」 and 「再試行」, one alert. The sentence is fixed — nothing of the error reaches the page — and the router's `defaultOnCatch` (`reportRouteError`, `apps/web/app/presentation/errorDisplay.ts`) logs it. 再試行 calls `router.invalidate()`: the loaders rerun and the boundary resets once that load settles, so a streamed fragment whose promise rejected (it throws out of `Deferred` into the route's boundary, where its skeleton was) renders afresh from the new promise.
- `__root`, `_app` and `_auth` declare `errorComponent: AuthFrameRouteError` (`apps/web/app/components/layout/AuthFrame`): their own failure takes their frame down with it, so it is drawn in the auth frame instead of bare. A signed-in user whose `_app` check fails therefore sees it without the navigation.
- A loader's `notFound()` is drawn by the nearest route up the tree that declares a not-found component, so none does: the screen that threw it draws the default `NotFound` in its own frame. A URL no route serves is answered at the root (`notFoundMode: "root"`), whose component draws it in the auth frame — never inside whichever layout matched a prefix of it.
- In the auth frame, and under a route that declares its header as `screen`, no frame draws a heading, so the sentence of `RouteError` / `NotFound` becomes the page's `h1` there (`PageHeadingOwnerProvider`, `apps/web/app/components/ui/PageHeading`); elsewhere in the app shell the header keeps the `h1`.

After a navigation to another path the root moves the focus to the page's `h1`, or to `main` until a streamed one arrives (`useLandingFocus`, `apps/web/app/components/layout/useLandingFocus.ts`): what had the focus left with the old screen, and the heading is what a screen reader reads out. So a screen keeps one `h1` through its loading, its error and its 404, and needs no focus handling of its own to be landed on; one that focuses a field on mount keeps that focus. A change of the search alone moves nothing.

`redirect()` is caught by the router itself rather than the error component and routed to navigation. A missing entity inside a matched route is a screen state rendered by the leaf (`KnowledgeNotFound`), see "Server component" above.

### Propagating server function exceptions in structured form

An exception thrown by `createServerFn`'s `handler` reaches the client, but if it stays a plain `Error`, the `cause` chain and stack trace break during serialization, and branching by `kind` becomes impossible. So, in the presentation layer, we provide

- `AppServerError` — an exception class dedicated to propagation (holds `serialized` as an enumerable own property and survives a JSON round trip)
- `appServerErrorAdapter` (registered with `createStart` in `apps/web/app/start.ts`) — a serialization adapter that preserves the class identity of `AppServerError` across a Seroval roundtrip. **It runs only at boundaries via `createServerFn(...).middleware([errorResponseMiddleware])`**. Via direct `fetch` / an RSC error frame / a custom transport, the adapter does not run, and the client receives a plain Error/object (a remnant) that holds `serialized` as an own property. The adapter is symmetric, so its `fromSerializable` also runs while an **incoming** request body is parsed — a client can post a node tagged `$TSR/t/AppServerError`, which is why that leg validates with `asSerializedError` and fails closed to `kind: "unknown"` instead of trusting the payload
- `serializeError(error)` — folds Business / NotFound / Validation, etc. into a `SerializedError` (`{ kind, code, message, retryable?, fieldErrors? }`)
- `extractSerializedError(error)` — extracts the `SerializedError`. One payload stage plus a fallback:
    - Any value carrying a `serialized` own property goes through `asSerializedError`, which validates every field the union declares and **rebuilds the value from the known keys only**, so an unknown property cannot ride along through `redactForClient`'s spread. A payload that fails falls through to `serializeError`.
    - The adapter-passed and adapter-not-passed paths take that same stage, because **the `Symbol.for("@repo/web/AppServerError")` brand is deliberately not consulted here** — it does not survive the serialization boundary this receives values from, and it is forgeable, so it is neither necessary nor sufficient. Matching the brand is `isAppServerError`'s job, which the serialization adapter binds its `test` to.
    - Not client-only: `errorResponseMiddleware` classifies with it too, which is why the shape of a thrown value must never derive from external input. Translate a value that came off the wire into an error class instead of re-throwing it.
    - **UI code must always go through this function.** `instanceof AppServerError` is false both on the adapter-not-passed path and across the SSR / RSC module-graph split, and breaks silently — `lint/no-instanceof-error.grit` rejects it.
- `readServerFnResult(value, guard, name)` — the counterpart for the **resolved** side (above): a response that bypassed the middleware is not trusted just because it did not reject
- `errorResponseMiddleware` (`apps/web/app/presentation/errorResponseMiddleware.ts`) — wraps the entire server function (both `inputValidator` and the handler) to apply the above and set the HTTP status from `SerializedErrorKind`. TanStack Router's `redirect()` / `notFound()` sentinels are rethrown as-is. **Write `createServerFn(...).middleware([errorResponseMiddleware])` directly at the call site** (pre-applying via a separate module is not allowed because it breaks the RSC plugin's static rewrite)

(`apps/web/app/presentation/errorResponse.ts`).

A failed operation is worded by `displayFailure(error, whatFailed)` (`apps/web/app/presentation/errorDisplay.ts`): the reason when it is one the user can act on, otherwise the sentence the screen passes. A form that keeps what was typed goes through `writingFailure` instead, which also words an ended session. Under it `renderErrorMessage` is an exhaustive `switch` over `SerializedError.kind` with a `string` return type, so a new variant without a wording is a compile error.

## Summary: must-haves for the current `@tanstack/react-start`

- Vite: the three-plugin setup of `tanstackStart({ srcDirectory: "app", rsc: { enabled: true } })` + `rsc()` (`@vitejs/plugin-rsc`) + `viteReact()`
- Server function validation: **`.inputValidator(...)`** (`.validator(...)` is the old API)
- RSC high-level API in use: `renderServerComponent`, forwarded unresolved and resolved by `Deferred` under `<Suspense>`; every streaming route spreads `streamingRouteOptions`
- server-only boundary: place `import "@tanstack/react-start/server-only";` at the top of the DI container and server helpers. Do not place it in server function definition files that client components import; enter the server-only side via a dynamic import inside the handler
- Calling a server function from the client: **wrap it with `useServerFn(fn)`** (with automatic redirect handling), or with **`stayingHere`** where something typed is saved, and **read the result with `readServerFnResult`**
- Consolidate the server-side entry points that call usecases on the **`serverData` / `loadServerDeps` helpers**. Only port-access helpers such as `currentUser.ts` call `getContainer()` directly (escape hatch)
- Client state: React 19 primitives only (`useActionState` / `useTransition` / `useOptimistic`) with `router.invalidate()` to reconcile. No query cache, no form library, no toast library
- Low-level APIs (`renderToReadableStream` / `createFromReadableStream` / `createFromFetch`) only when a custom transport is needed
