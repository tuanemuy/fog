# Testing

Tests are split into four layers. The unit and DOM layers run in Node. The integration layer runs inside a Workers isolate against real SQLite-backed Durable Objects. The deploy layer builds the app and runs `wrangler` over the output.

This document holds what applies across test files: the layers, the rules, and what no suite reaches. A file's test names say what it covers, and a comment in the file states its own limits. **Do not list test files or describe their cases here.**

## Commands

| Purpose | Command |
| --- | --- |
| All but deploy | `pnpm test` |
| Unit + DOM, then the plugin-wiring check | `pnpm test:unit` |
| DOM only | `pnpm test:unit --project dom` |
| Integration only | `pnpm test:integration` |
| Deploy | `pnpm test:deploy` |
| A single file or path pattern | `pnpm test:unit packages/core/src/domain/identity`, `pnpm vitest run --config vitest.config.integration.ts <path>` |

Run `pnpm test:unit` day to day. Run `pnpm test:integration` when you touch an adapter and before a PR; it takes roughly 10× as long.

## Layers

The file name decides the layer:

| Layer | File name | Config |
| --- | --- | --- |
| Unit | `**/__tests__/<target>.test.ts` | `vitest.config.unit.ts` |
| DOM | `apps/web/app/**/__tests__/<target>.dom.test.{ts,tsx}` | `vitest.config.dom.ts` |
| Integration | `**/__tests__/<target>.integration.test.ts` | `vitest.config.do.ts` |
| Deploy | `**/__tests__/<target>.deploy.test.ts` | `vitest.config.deploy.ts` |

**A DOM or integration test runs only in the directories its config's `include` names. Anywhere else it runs in no project, and nothing reports it.** When you put such a test in a new directory, add the directory to that `include` in the same change.

### Unit

- **Targets**: domain logic, the pure parts of the application layer, and the pure logic behind the screens (formatters, schemas, list state, presentation helpers). A unit test touches no DB, DOM or build.
- **Usecases**: integration tests verify how a usecase behaves. Do not cover it exhaustively with fakes (see "Fake policy").
- **Repository-wide scans**, such as the error-class roster, the design tokens and the adapter imports, are unit tests. `lint/pluginWiring.test.ts` writes fixtures into the trees the scans read, so it has a project of its own (`vitest.config.wiring.ts`) that starts after the unit and DOM projects finish.

### DOM

- **Targets**: the rendering branches of `apps/web`'s components: which of two shapes a branch draws, and where a link leads. **When you add or change a rendering branch, add the DOM test with it.** Only review enforces this.
- **What is drawn**: `"use client"` islands, server components that are pure functions of their props, and `async` data-loading leaves. To draw a leaf, `await` the component and render the element it returns. Draw a route tree only to hold what the router itself decides, such as the frame a failure lands in, the focus after a navigation, or two loads of one screen that overlap.
- **Both sides of a branch**: assert that the dead step is not a link *and* that the live one leads to the expected URL. The first alone stays green when every step is drawn dead.
- **Absence**: find the same string on the present side first. A misspelled query answers `null` whether or not the branch works.
- **Queries**: use `getByRole` / `getByText` first, and `closest("a")` / `getAttribute("href")` for links. Do not use snapshots: a diff buried in class names does not show what a branch does.
- **Harness**: draw a component that carries a `Link` or reads `useRouter` through `apps/web/app/components/__tests__/renderWithRouter.tsx`. Use its `renderWithReloadingRoutes` when the test judges which loaders a mutation re-runs. The harness checks that a link's pathname hits one of its stub routes; it runs neither the route's `validateSearch` nor the production search serialization.
- **Mocks**: use `vi.mock` for the request-scoped entry point or the usecase module a component imports, never for a port implementation.
- **Waiting**: `waitFor` / `findBy*` wait up to 5 s (`domSetup.ts`), because the full parallel run slows a component down. If a test still goes red and then passes on a rerun, report it as a bug.

### Integration

- **Targets**: the Durable Object adapters and the usecases that run through them. The tests verify what only the real adapter produces: OCC conflicts, same-transaction placement of the outbox row and the FTS5 projection, the passes of `alarm()`, the sagas, the schema gate, and the key rotations.
- **Environment**: Miniflare via `@cloudflare/vitest-pool-workers`.

### Deploy

- **Targets**: the path from the wrangler config templates to what `wrangler` is handed, and `pnpm start` over the build a stage left behind. What can be checked without a build, such as the script wiring, the workflows and the secret roster, is a unit test.
- **Side effects**: the suite writes and removes `apps/web/wrangler.<stage>.toml` / `wrangler.state.<stage>.toml`, and refuses to start when any of them already exists. It also rewrites `apps/web/dist`. **Do not run it beside `pnpm start` or `pnpm preview`**, which serve `dist/`.
- **Limits**: nothing is uploaded, because `--dry-run` stops after it resolves the config, bundles and reads the assets. `secrets:push` is not run, because it needs wrangler's credentials.
- **Skipped cases**: without `apps/web/.dev.vars`, the `.dev.vars` checks and the `pnpm start` cases are skipped. CI runs this layer as a job of its own and writes a throwaway `.dev.vars`.

## Fake policy

The fakes live in `packages/core/src/application/__tests__/fakes.ts`. Add another only when the port is a pure CPU-bound transform whose real implementation is unit-tested separately, and the fake keeps the property the tests read off it. `FakePasswordHasher` is the model case.

A `tripping…Gateway` does not imitate a gateway, so that condition does not apply to it. Every entry throws unless the suite overrides it, and a suite uses it to assert that a usecase reaches no Durable Object. Implement every method of the port rather than casting a partial object, so that a method added to the port is a type error.

Repositories, the UoW and the Clock have no fakes:

- An in-memory repository or UoW cannot reproduce a `transactionSync` rollback or `ConflictError("OPTIMISTIC_LOCK_FAILURE")`. Test that logic at the integration layer.
- `Clock` is a `() => Date`, and a usecase takes a plain `now: Date`. Pass a constant such as `new Date(0)`.

## Integration test rules

- **Isolation**: address a fresh Durable Object in each test with `nextUserId()` / `uniqueEmail()` (`packages/core/src/adapters/cloudflare/__tests__/helpers.ts`). Nothing is truncated between tests.
- **Shared buckets**: the tests of a file share the Identity Directory buckets. Compare a bucket-wide assertion against the live count, and restore whatever `overrideDirectoryEnv` changed.
- **Seeding**: write a state that no production caller can create, such as a lockout or a `poison` row, through the storage seams in `helpers.ts`. Do not add an RPC for it, because a table with no write path is adapter-owned.
- **OCC**: hand `save` a `version` that is already stale. Reading and writing inside one `run` callback cannot produce a conflict, because the callback is synchronous and a Durable Object is single-threaded.
- **A projection that must not run**: write a sentinel into a value only the projection owns (`search_entries.body`), run the operation, and assert that the sentinel survives. Do not compare the row before and after: projecting unchanged data again writes the same values back, so the comparison passes even when the projection ran.
- **Alarms**: the pool fires a due Alarm at once, so a row whose `next_run_at` is in the past may already have run when the test reads it. Assert "pending or already done", or pull `next_run_at` back and call `runDurableObjectAlarm` yourself.
- **Contention**: do not race callers. Seed the lease, the `owner_token` or the intermediate state and run one pass, or wrap the stub so that the state changes between two calls. If two calls must race, assert only what holds whichever one wins.

## Timing

- Do not assert on elapsed time. A Miniflare timing is a local number, and a threshold on it turns CI variance into a red build. When a decision needs a measurement, take it as a one-off and record the number **with its conditions** where the decision lives.
- Set a longer `testTimeout` in the project's own config. A `test` option on `vitest.config.ts` or `vitest.config.integration.ts` reaches no project, because those two files only list projects.

## Limits

No suite reaches the following. What concerns the screens is manual testing (`spec/manual-tests/`).

- **CSS**: jsdom applies none. What each width shows, what overflows or is covered, and where a scroll stops are browser checks.
- **The framework around a component**: Flight (`renderServerComponent`), hydration, SSR streaming, and the response headers of a page.
- **The routes' own server functions**: tests over the production route tree replace them, and with them the schema each one validates its input with. That a real failure reaches the error boundary is a browser check. Opening the URL of a deleted document or topic is manual testing (TC-30 / TC-31 of `spec/manual-tests/document.md`).
- **Screen readers**: what one says when the focus moves.
- **Appearance**: how a form's validation and the optimistic UI look.
- **A failure in the middle of a `transactionSync`**: the suites pin what each transaction writes together. The rollback itself belongs to the runtime.
- **Interleavings inside the rotations**: a row deleted and re-reserved between `rotate-encryption`'s read and its `UPDATE`, and the s4 re-read of the mapping-key transfer. The guard predicates are pinned as statements, not as races.
- **A Durable Object reset in the middle of a `remap-chunk`**: the absence of the s6 checkpoint is pinned for an entry-level refusal only.
- **The reservation TTL inequality** of `spec/testcases/recovery/sagaRecovery.md` row 26: it is an operational value, not a behavior.

## Coverage

Coverage numbers are not enforced. Rules of thumb:

- **Domain**: aim for ~100%, because a missing test translates directly into a broken invariant.
- **Application + adapter**: at least one integration test per representative path, such as OCC success and failure, per-row isolation in the Outbox relay, and a saga's terminal mode.
- **Frontend**: every rendering branch by a DOM test, and the pure logic behind the screens by unit tests.
