import { z } from "zod";

/** The workflows that must have succeeded on a commit before production takes it. */
export const RELEASE_CHECKS = [
  { file: "ci.yml", name: "CI" },
  { file: "deploy-staging.yml", name: "Deploy staging" },
] as const;

export type ReleaseCheck = (typeof RELEASE_CHECKS)[number];

const workflowRunSchema = z.object({
  event: z.string(),
  status: z.string(),
  conclusion: z.string().nullable(),
  run_number: z.number(),
  html_url: z.string(),
});

/** The part read of GitHub's "list workflow runs" response. */
export const workflowRunsSchema = z.object({
  workflow_runs: z.array(workflowRunSchema),
});

export type WorkflowRun = Readonly<z.infer<typeof workflowRunSchema>>;

export type CheckState =
  | Readonly<{ kind: "passed" }>
  | Readonly<{ kind: "waiting" }>
  | Readonly<{ kind: "failed"; conclusion: string; url: string }>;

const VERSION_TAG = /^v\d+\.\d+\.\d+$/;

export function isVersionTag(text: string): boolean {
  return VERSION_TAG.test(text);
}

/**
 * What the runs of one workflow on one commit say, by the newest of them. A
 * pull request's run is left out: it ran on the merge GitHub simulated, not
 * on this commit.
 */
export function checkState(runs: readonly WorkflowRun[]): CheckState {
  const newest = runs
    .filter((run) => run.event !== "pull_request")
    .reduce<WorkflowRun | null>(
      (latest, run) =>
        latest === null || run.run_number > latest.run_number ? run : latest,
      null,
    );
  if (newest === null || newest.status !== "completed") {
    return { kind: "waiting" };
  }
  if (newest.conclusion === "success") return { kind: "passed" };
  return {
    kind: "failed",
    conclusion: newest.conclusion ?? "unknown",
    url: newest.html_url,
  };
}

export type ReleaseVerdict =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; problems: readonly string[] }>;

/**
 * Poll the checks until every one has passed or any one has failed. Running
 * out of attempts is a refusal too.
 */
export async function awaitReleaseChecks(
  deps: Readonly<{
    runsOf: (check: ReleaseCheck) => Promise<readonly WorkflowRun[]>;
    wait: () => Promise<void>;
    attempts: number;
  }>,
): Promise<ReleaseVerdict> {
  let waitingFor: readonly string[] = [];
  for (let attempt = 1; attempt <= deps.attempts; attempt++) {
    const states = await Promise.all(
      RELEASE_CHECKS.map(async (check) => ({
        check,
        state: checkState(await deps.runsOf(check)),
      })),
    );
    const problems = states.flatMap(({ check, state }) =>
      state.kind === "failed"
        ? [`${check.name} ended in ${state.conclusion}: ${state.url}`]
        : [],
    );
    if (problems.length > 0) return { ok: false, problems };
    waitingFor = states.flatMap(({ check, state }) =>
      state.kind === "waiting" ? [check.name] : [],
    );
    if (waitingFor.length === 0) return { ok: true };
    if (attempt < deps.attempts) await deps.wait();
  }
  return {
    ok: false,
    problems: waitingFor.map((name) => `${name} has not finished in time`),
  };
}
