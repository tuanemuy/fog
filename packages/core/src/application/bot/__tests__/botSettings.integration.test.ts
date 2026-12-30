import {
  createTestContainer,
  registerTestUser,
} from "@repo/core/adapters/cloudflare/__tests__/testContainer";
import { currentGuidance } from "@repo/core/application/ai/guidance";
import { isSystemError } from "@repo/core/application/errors";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { describe, expect, it } from "vitest";
import type { AiGuidanceRevisions } from "../botSettings";
import {
  changeApprovalMode,
  changeApprovalModeProcedure,
} from "../changeApprovalMode";
import {
  changeSystemPrompt,
  changeSystemPromptProcedure,
} from "../changeSystemPrompt";
import { getBotSettings, getBotSettingsProcedure } from "../getBotSettings";
import {
  resetSystemPrompt,
  resetSystemPromptProcedure,
} from "../resetSystemPrompt";
import {
  type BotUser,
  botUser,
  callProcedure,
  countRows,
  expectRefused,
  revokeBot,
} from "./botFixtures";

const THREE = { revision: 3, text: "改訂3の本文" };
const FOUR = { revision: 4, text: "改訂4の本文" };
const AT_THREE: AiGuidanceRevisions = [THREE];
const AT_FOUR: AiGuidanceRevisions = [THREE, FOUR];

/** The settings as a release with `revisions` runs them. */
function release(user: BotUser, revisions: AiGuidanceRevisions) {
  return {
    get: () =>
      callProcedure(user, (ctx, { now }) =>
        getBotSettingsProcedure(ctx, revisions, now),
      ),
    changeMode: (approvalMode: string, expectedVersion: number) =>
      callProcedure(user, (ctx, { now }) =>
        changeApprovalModeProcedure(
          ctx,
          { approvalMode, expectedVersion },
          revisions,
          now,
        ),
      ),
    customize: (text: string, expectedVersion: number) =>
      callProcedure(user, (ctx, { now }) =>
        changeSystemPromptProcedure(
          ctx,
          { text, expectedVersion },
          revisions,
          now,
        ),
      ),
    reset: (expectedVersion: number) =>
      callProcedure(user, (ctx, { now }) =>
        resetSystemPromptProcedure(ctx, { expectedVersion }, revisions, now),
      ),
  };
}

const mode = (user: BotUser, approvalMode: string, expectedVersion: number) =>
  changeApprovalMode({
    container: user.container,
    input: { userId: user.userId, approvalMode, expectedVersion },
  });

const customize = (user: BotUser, text: string, expectedVersion: number) =>
  changeSystemPrompt({
    container: user.container,
    input: { userId: user.userId, text, expectedVersion },
  });

const reset = (user: BotUser, expectedVersion: number) =>
  resetSystemPrompt({
    container: user.container,
    input: { userId: user.userId, expectedVersion },
  });

const read = ({ container, userId }: BotUser) =>
  getBotSettings({ container, input: { userId } });

describe("getBotSettings", () => {
  it("answers the defaults and makes no row", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const user: BotUser = { container, userId, connectionId: "" };

    expect(await release(user, AT_FOUR).get()).toEqual({
      settings: {
        approvalMode: "askEveryWrite",
        systemPrompt: { kind: "default" },
        guidance: FOUR,
        defaultUpdated: false,
        previousGuidance: null,
        version: 0,
      },
      botEnabled: false,
    });
    expect(await countRows(user.userId, "bot_settings")).toBe(0);
  });

  it("says whether the bot is enabled now", async () => {
    const user = await botUser();

    expect((await read(user)).botEnabled).toBe(true);
    await revokeBot(user);
    expect((await read(user)).botEnabled).toBe(false);
  });

  it("shows the guidance a custom prompt was made from once it has moved on", async () => {
    const user = await botUser();
    await release(user, AT_THREE).customize("簡潔に答えて", 0);

    const { settings } = await release(user, AT_FOUR).get();

    expect(settings).toMatchObject({
      systemPrompt: {
        kind: "custom",
        text: "簡潔に答えて",
        basedOnGuidanceRevision: 3,
      },
      guidance: FOUR,
      defaultUpdated: true,
      previousGuidance: THREE,
    });
  });

  it("reports no update of the guidance the prompt was made from", async () => {
    const user = await botUser();
    await release(user, AT_FOUR).customize("簡潔に答えて", 0);

    expect((await release(user, AT_FOUR).get()).settings).toMatchObject({
      defaultUpdated: false,
      previousGuidance: null,
    });
  });

  it("lets the default prompt follow the guidance", async () => {
    const user = await botUser();
    await release(user, AT_THREE).changeMode("neverAsk", 0);

    expect((await release(user, AT_FOUR).get()).settings).toMatchObject({
      systemPrompt: { kind: "default" },
      defaultUpdated: false,
      guidance: FOUR,
    });
  });

  it("does not make up a revision that is gone", async () => {
    const user = await botUser();
    await release(user, AT_THREE).customize("簡潔に答えて", 0);

    await expect(release(user, [FOUR]).get()).rejects.toSatisfy(isSystemError);
  });
});

describe("changeApprovalMode", () => {
  it("makes the row on the first change, bot enabled or not", async () => {
    const user = await botUser();
    await revokeBot(user);

    const { settings } = await mode(user, "askDeletesOnly", 0);

    expect(settings).toMatchObject({
      approvalMode: "askDeletesOnly",
      version: 1,
    });
    expect((await read(user)).settings).toEqual(settings);
  });

  it("moves on by one version, for the same mode too, and leaves the prompt", async () => {
    const user = await botUser();
    const { systemPrompt } = (await customize(user, "簡潔に答えて", 0))
      .settings;

    expect((await mode(user, "neverAsk", 1)).settings).toMatchObject({
      approvalMode: "neverAsk",
      version: 2,
      systemPrompt,
    });
    expect((await mode(user, "neverAsk", 2)).settings).toMatchObject({
      approvalMode: "neverAsk",
      version: 3,
    });
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    await mode(user, "askDeletesOnly", 0);

    await expectRefused(
      user.userId,
      () => mode(user, "neverAsk", 0),
      "OPTIMISTIC_LOCK_FAILURE",
    );
  });

  it("refuses a mode it does not know", async () => {
    const user = await botUser();

    await expectRefused(
      user.userId,
      () => mode(user, "always", 0),
      BotErrorCode.UnsupportedApprovalMode,
    );
  });
});

describe("changeSystemPrompt", () => {
  it("keeps the revision the text was made from, and the mode", async () => {
    const user = await botUser();
    await mode(user, "neverAsk", 0);

    const { settings } = await release(user, AT_FOUR).customize(
      "簡潔に答えて",
      1,
    );

    expect(settings).toMatchObject({
      systemPrompt: {
        kind: "custom",
        text: "簡潔に答えて",
        basedOnGuidanceRevision: 4,
      },
      version: 2,
      defaultUpdated: false,
      approvalMode: "neverAsk",
    });
  });

  it("takes the same text again for having seen the new guidance", async () => {
    const user = await botUser();
    await release(user, AT_THREE).customize("簡潔に答えて", 0);

    expect(
      (await release(user, AT_FOUR).customize("簡潔に答えて", 1)).settings,
    ).toMatchObject({
      systemPrompt: { text: "簡潔に答えて", basedOnGuidanceRevision: 4 },
      defaultUpdated: false,
    });
  });

  it.each([
    ["blank", " ", BotErrorCode.EmptySystemPrompt],
    ["too long", "長".repeat(40_000), BotErrorCode.SystemPromptTooLong],
  ])("refuses a text that is %s", async (_label, text, code) => {
    const user = await botUser();
    await customize(user, "簡潔に答えて", 0);

    await expectRefused(user.userId, () => customize(user, text, 1), code);
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    await mode(user, "neverAsk", 0);

    await expectRefused(
      user.userId,
      () => customize(user, "簡潔に答えて", 0),
      "OPTIMISTIC_LOCK_FAILURE",
    );
  });
});

describe("resetSystemPrompt", () => {
  it("goes back to the guidance as it is now", async () => {
    const user = await botUser("neverAsk");
    await release(user, AT_THREE).customize("簡潔に答えて", 1);
    expect((await release(user, AT_FOUR).get()).settings.defaultUpdated).toBe(
      true,
    );

    expect((await release(user, AT_FOUR).reset(2)).settings).toEqual({
      approvalMode: "neverAsk",
      systemPrompt: { kind: "default" },
      guidance: FOUR,
      defaultUpdated: false,
      previousGuidance: null,
      version: 3,
    });
  });

  it("moves on by one version for a prompt that was the default", async () => {
    const user = await botUser("neverAsk");

    expect((await reset(user, 1)).settings).toMatchObject({
      systemPrompt: { kind: "default" },
      version: 2,
    });
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser("neverAsk");
    await customize(user, "簡潔に答えて", 1);

    await expectRefused(
      user.userId,
      () => reset(user, 1),
      "OPTIMISTIC_LOCK_FAILURE",
    );
  });

  it("runs on the guidance this release carries", async () => {
    const user = await botUser();
    const { settings } = await read(user);
    const { AI_GUIDANCE_REVISIONS } = await import(
      "@repo/core/application/ai/guidance"
    );

    expect(settings.guidance).toEqual(currentGuidance(AI_GUIDANCE_REVISIONS));
  });
});
