import { describe, expect, it } from "vitest";
import {
  awaitReleaseChecks,
  checkState,
  isVersionTag,
  type WorkflowRun,
} from "../lib/releaseChecks";

const run = (over: Partial<WorkflowRun> = {}): WorkflowRun => ({
  event: "push",
  status: "completed",
  conclusion: "success",
  run_number: 1,
  html_url: "https://example.test/run/1",
  ...over,
});
const running = run({ status: "in_progress", conclusion: null });

describe("checkState", () => {
  it.each([
    ["no run yet", [], "waiting"],
    ["a run in progress", [running], "waiting"],
    ["a successful run", [run()], "passed"],
    ["a failed run", [run({ conclusion: "failure" })], "failed"],
    [
      "a run another push replaced",
      [run({ conclusion: "cancelled" })],
      "failed",
    ],
    ["a skipped run", [run({ conclusion: "skipped" })], "failed"],
    [
      "a failure that a newer run made good",
      [run({ run_number: 2 }), run({ conclusion: "failure" })],
      "passed",
    ],
    [
      "a success that a newer run took back",
      [run(), run({ run_number: 2, conclusion: "failure" })],
      "failed",
    ],
    ["only a pull request's run", [run({ event: "pull_request" })], "waiting"],
  ] as const)("%s", (_label, runs, kind) => {
    expect(checkState(runs).kind).toBe(kind);
  });
});

describe("awaitReleaseChecks", () => {
  const poll = async (
    answers: Record<string, readonly (readonly WorkflowRun[])[]>,
    attempts = 3,
  ) => {
    let waits = 0;
    const verdict = await awaitReleaseChecks({
      runsOf: async ({ file }) => answers[file]?.[waits] ?? [],
      wait: async () => {
        waits++;
      },
      attempts,
    });
    return { verdict, waits };
  };

  it("passes once both CI and the staging deploy have", async () => {
    const result = await poll({
      "ci.yml": [[running], [run()], [run()]],
      "deploy-staging.yml": [[], [running], [run()]],
    });
    expect(result).toEqual({ verdict: { ok: true }, waits: 2 });
  });

  it("refuses at once when one has failed, naming the run", async () => {
    const result = await poll({
      "ci.yml": [[running]],
      "deploy-staging.yml": [[run({ conclusion: "failure" })]],
    });
    expect(result).toEqual({
      verdict: {
        ok: false,
        problems: [
          "Deploy staging ended in failure: https://example.test/run/1",
        ],
      },
      waits: 0,
    });
  });

  it("refuses what has not finished when the attempts run out", async () => {
    const { verdict } = await poll({
      "ci.yml": [[run()], [run()], [run()]],
      "deploy-staging.yml": [[running], [running], [running]],
    });
    expect(verdict).toEqual({
      ok: false,
      problems: ["Deploy staging has not finished in time"],
    });
  });
});

describe("isVersionTag", () => {
  it.each(["v0.2.0", "v10.20.30"])("accepts %s", (tag) => {
    expect(isVersionTag(tag)).toBe(true);
  });
  it.each(["", "main", "0.2.0", "v1", "v1.2.3-rc.1", "v1.2.3/../main"])(
    "refuses %j",
    (tag) => {
      expect(isVersionTag(tag)).toBe(false);
    },
  );
});
