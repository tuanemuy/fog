/**
 * Hold a production deploy until the tagged commit has passed CI and been
 * deployed to staging, and fail it when either did not succeed.
 *
 * Usage:
 *   tsx scripts/verify-release.ts <vX.Y.Z>
 *
 * Reads GITHUB_REPOSITORY and GITHUB_TOKEN. Writes the commit the tag points
 * at to GITHUB_OUTPUT as `sha`, so that what is deployed is what was checked.
 */
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import {
  awaitReleaseChecks,
  isVersionTag,
  workflowRunsSchema,
} from "./lib/releaseChecks";

const POLL_INTERVAL_MS = 15_000;
// Past the staging deploy's own 30-minute limit.
const ATTEMPTS = 160;

const env = z
  .object({
    GITHUB_API_URL: z.string().default("https://api.github.com"),
    GITHUB_REPOSITORY: z.string().min(1),
    GITHUB_TOKEN: z.string().min(1),
    GITHUB_OUTPUT: z.string().optional(),
  })
  .parse(process.env);

async function api(path: string): Promise<unknown> {
  const response = await fetch(
    `${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}${path}`,
    {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} to ${path}`);
  }
  return response.json();
}

const [tag = ""] = process.argv.slice(2);

try {
  if (!isVersionTag(tag)) {
    throw new Error(`"${tag}" is not a version tag (vX.Y.Z)`);
  }
  const { sha } = z
    .object({ sha: z.string() })
    .parse(await api(`/commits/tags/${tag}`));
  console.log(`${tag} is ${sha}`);

  const verdict = await awaitReleaseChecks({
    runsOf: async ({ file }) =>
      workflowRunsSchema.parse(
        await api(
          `/actions/workflows/${file}/runs?head_sha=${sha}&per_page=100`,
        ),
      ).workflow_runs,
    wait: () => sleep(POLL_INTERVAL_MS),
    attempts: ATTEMPTS,
  });
  if (!verdict.ok) {
    throw new Error(
      `${tag} stays out of production:\n${verdict.problems.map((problem) => `  ${problem}`).join("\n")}`,
    );
  }
  if (env.GITHUB_OUTPUT !== undefined) {
    appendFileSync(env.GITHUB_OUTPUT, `sha=${sha}\n`);
  }
  console.log("CI and the staging deploy of this commit succeeded");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
