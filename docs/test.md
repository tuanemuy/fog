# Testing

Tests are split into four layers. The unit and DOM layers run in Node and carry the day-to-day loop. The integration layer runs inside a Workers isolate against real SQLite-backed Durable Objects, and the deploy layer builds the app and runs `wrangler` over the output.

This document holds what applies across test files: the layers, the rules, and what no suite reaches. What one file covers is said by its test names, and a limit of one file by a comment in that file. **Do not list test files or describe their cases here.**

## Commands

| Purpose | Command |
| --- | --- |
| All but deploy | `pnpm test` |
| Unit + DOM, then the plugin-wiring check | `pnpm test:unit` |
| DOM only | `pnpm test:unit --project dom` |
| Integration only | `pnpm test:integration` |
| Deploy | `pnpm test:deploy` |
| A single file or path pattern | `pnpm test:unit packages/core/src/domain/identity`, `pnpm vitest run --config vitest.config.integration.ts <path>` |

Day to day, run `pnpm test:unit`. Run `pnpm test:integration`, which takes roughly 10× as long, when you touch an adapter and before a PR.

## Layers

The file name decides the layer, and each layer's config claims its files:

| Layer | File name | Config |
| --- | --- | --- |
| Unit | `**/__tests__/<target>.test.ts` | `vitest.config.unit.ts` |
| DOM | `apps/web/app/**/__tests__/<target>.dom.test.{ts,tsx}` | `vitest.config.dom.ts` |
| Integration | `**/__tests__/<target>.integration.test.ts` | `vitest.config.do.ts` |
| Deploy | `**/__tests__/<target>.deploy.test.ts` | `vitest.config.deploy.ts` |

**A DOM or integration test outside the directories its config's `include` names runs nowhere, and nothing reports it**: the suffix drops it from the unit project and no other project claims it. When you put such a test in a new directory, add the directory to that `include` in the same change.

### Unit

- **Targets**: domain logic, the pure parts of the application layer, and the pure logic behind the screens (formatters, schemas, list state, presentation helpers). Nothing here touches a DB, a DOM or a build.
- Application-layer behavior is verified by integration tests, not exhaustively with fakes (see "Fake policy"). `Clock` is passed to a usecase as a plain `now: Date`.
- Repository-wide scans, such as the error-class roster, the design tokens and the adapter imports, are unit tests too. `lint/pluginWiring.test.ts` writes fixtures into the trees those scans read, so it is a project of its own (`vitest.config.wiring.ts`) that starts after the others finish.

### DOM

- **Targets**: the rendering branches of `apps/web`'s components — which of two shapes a branch draws, and where a link leads. **When you add or change a rendering branch, add the DOM test with it.** Nothing enforces this mechanically; it is a review discipline.
- **What is drawn**: `"use client"` islands, server components that are pure functions of their props, and `async` data-loading leaves, the last by `await`ing the component and rendering the element it returned. A route tree is drawn only to hold what the router itself decides, such as the frame a failure lands in, the focus after a navigation, or loads that meet.
- **Both sides of a branch**: assert that the dead step is not a link *and* that the live one leads to the expected URL. The first alone stays green when every step is drawn dead.
- **Absence**: find the same string on the present side first. A misspelled query answers `null` whether or not the branch works.
- **Queries** are accessibility-first (`getByRole` / `getByText`), plus `closest("a")` / `getAttribute("href")`. There are no snapshots: a diff buried in class names does not claim that a branch does anything.
- **Harness**: a component that carries a `Link` or reads `useRouter` is drawn through `apps/web/app/components/__tests__/renderWithRouter.tsx`. Use its `renderWithReloadingRoutes` when the test judges which loaders a mutation re-runs.
- **Mocks**: `vi.mock` replaces the request-scoped entry point or the usecase module a component imports, never a port implementation.
- `waitFor` / `findBy*` wait up to 5 s (`domSetup.ts`), which leaves room for the full parallel run. A test that still goes red and passes on a rerun is a bug to report, not one to retry.

### Integration

- **Targets**: the Durable Object adapters and the usecases that run through them. They verify what only the real adapter produces: OCC conflicts, same-transaction placement of the outbox row and the FTS5 projection, the passes of `alarm()`, the sagas, the schema gate, and the key rotations.
- **Environment**: Miniflare via `@cloudflare/vitest-pool-workers`, configured in `vitest.config.do.ts`. `vitest.config.integration.ts` only lists that project.

### Deploy

- **Targets**: the path from the wrangler config templates to what `wrangler` is handed, and `pnpm start` over the build a stage left behind. Anything about the deploy that can be read without running a build — the script wiring, the workflows, the secret roster — is a unit test.
- **Side effects**: it writes and removes `apps/web/wrangler.<stage>.toml` / `wrangler.state.<stage>.toml`, and refuses to start when any of them already exists. It rewrites `apps/web/dist`. **Do not run it beside `pnpm start` or `pnpm preview`**, which serve `dist/`.
- **Limit**: nothing is uploaded; `--dry-run` resolves the config, bundles, reads the assets and stops. `secrets:push` is not run, because it needs wrangler's credentials. The `.dev.vars` checks and the `pnpm start` cases are skipped when `apps/web/.dev.vars` does not exist; CI writes a throwaway one.
- It is its own CI job.

## Fake policy

The fakes live in `packages/core/src/application/__tests__/fakes.ts`. Add another only when the port is a pure CPU-bound transform whose real implementation is unit-tested separately, and the fake keeps the property the tests read off it. `FakePasswordHasher` is the model case.

The `tripping…Gateway`s are not stand-ins for a gateway: every entry throws unless the suite overrides it, which is how a suite asserts that a usecase reaches no Durable Object. Write one as a total implementation, not a partial cast, so that a method added to the port is a type error.

Repositories, the UoW and the Clock have no fakes:

- An in-memory repository or UoW cannot reproduce a `transactionSync` rollback or `ConflictError("OPTIMISTIC_LOCK_FAILURE")`. Test that logic at the integration layer.
- `Clock` is a `() => Date`. Pass a constant such as `new Date(0)`.

## Integration test rules

- **Isolation** comes from a fresh locator per test (`nextUserId()` / `uniqueEmail()` in `packages/core/src/adapters/cloudflare/__tests__/helpers.ts`); nothing is truncated between tests. Identity Directory buckets are shared across a file, so compare a bucket-wide assertion against the live count, and restore whatever `overrideDirectoryEnv` changed.
- **Seeding**: write a state that no production caller can create, such as a lockout or a `poison` row, through the storage seams in `helpers.ts`. Do not add an RPC for it; that would break "a table with no write path is adapter-owned".
- **OCC**: hand `save` a `version` that is already stale. Reading and writing inside one `run` callback cannot produce a conflict, because the callback is synchronous and a Durable Object is single-threaded.
- **A projection that must not run**: write a sentinel into a value only the projection owns (`search_entries.body`), run the operation, and assert that the sentinel survives. Comparing the row before and after passes either way, because re-projecting unchanged data writes the same values back.
- **Alarms**: the pool fires a due Alarm at once, so a row whose `next_run_at` is in the past may already have run when the test reads it. Assert "pending or already done", or pull `next_run_at` back and call `runDurableObjectAlarm` yourself.
- **Contention**: do not race callers. Seed the lease, the `owner_token` or the intermediate state and run one pass, or wrap the stub. Where two calls do race, assert only what holds whichever one wins.

## Timing

- No suite asserts on elapsed time: a Miniflare timing is a local number, and a threshold on it turns CI variance into a red build. When a decision needs a measurement, take it as a one-off and record the number **with its conditions** where the decision lives.
- Set a longer `testTimeout` in the project's own config. A `test` option on `vitest.config.ts` or `vitest.config.integration.ts` reaches no project, because those two only list projects.

## Limits

What no suite reaches. The screens' share of it is manual testing (`spec/manual-tests/`).

- **CSS**: jsdom applies none. What each width shows, what overflows or is covered, and where a scroll stops are browser checks.
- **The framework around a component**: Flight (`renderServerComponent`), hydration, SSR streaming, and the response headers of a page. Tests over the production route tree replace its server functions, so a production server function's own failure reaching the error boundary is a browser check.
- **From a URL to its screen**: the harness checks that a link's pathname hits one of its stub routes, not the route's `validateSearch` or how the search string is serialized. That a knowledge route refuses a malformed id is checked by hand (document TC-30 / TC-31).
- **What a screen reader says** when the focus moves.
- **How a form's validation and the optimistic UI look** to the reader.
- **A failure in the middle of a `transactionSync`**: the suites pin what each transaction writes together; the rollback itself is the runtime's.
- **Interleavings inside the rotations**: a row deleted and re-reserved between `rotate-encryption`'s read and its `UPDATE`, and the s4 re-read of the mapping-key transfer. The guard predicates are pinned as statements, not as races.
- **A Durable Object reset in the middle of a `remap-chunk`**: the absence of the s6 checkpoint is pinned for an entry-level refusal only.
- **The reservation TTL inequality** of `spec/testcases/recovery/sagaRecovery.md` row 26, which is an operational value.

## Coverage

Coverage numbers are not enforced. Rules of thumb:

- **Domain**: aim for ~100%. A missing test translates directly into a broken invariant.
- **Application + adapter**: at least one integration test per representative path, such as OCC success and failure, per-row isolation in the Outbox relay, and a saga's terminal mode.
- **Frontend**: every rendering branch by a DOM test, and the pure logic behind the screens by unit tests.
