import { isBusinessRuleError } from "@repo/core/domain/error";
import { describe, expect, it } from "vitest";
import { BotSettings } from "../entity";
import { BotErrorCode } from "../errorCode";
import { GuidanceRevision } from "../valueObject";

const NOW = new Date("2026-09-08T00:00:00.000Z");
const LATER = new Date("2026-09-08T01:00:00.000Z");
const REVISION_3 = GuidanceRevision.create(3);
const REVISION_4 = GuidanceRevision.create(4);

function businessCodeOf(fn: () => unknown): string | null {
  try {
    fn();
  } catch (error) {
    if (isBusinessRuleError(error)) return error.code;
    throw error;
  }
  return null;
}

const INITIAL = BotSettings.initial(NOW);
const CUSTOM = BotSettings.customizeSystemPrompt(
  INITIAL,
  "簡潔に答えて",
  REVISION_3,
  NOW,
);

describe("BotSettings", () => {
  it("asks before every write on the default prompt until changed", () => {
    expect(INITIAL).toEqual({
      approvalMode: "askEveryWrite",
      systemPrompt: { kind: "default" },
      version: 0,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("changes the approval mode and nothing else", () => {
    expect(BotSettings.changeApprovalMode(CUSTOM, "neverAsk", LATER)).toEqual({
      ...CUSTOM,
      approvalMode: "neverAsk",
      version: 2,
      updatedAt: LATER,
    });
  });

  it("moves the version even for the mode already set", () => {
    expect(
      BotSettings.changeApprovalMode(INITIAL, "askEveryWrite", LATER),
    ).toEqual({ ...INITIAL, version: 1, updatedAt: LATER });
  });

  it("refuses an unknown mode", () => {
    expect(
      businessCodeOf(() =>
        BotSettings.changeApprovalMode(INITIAL, "always", LATER),
      ),
    ).toBe(BotErrorCode.UnsupportedApprovalMode);
  });

  it("records the guidance revision a custom prompt was saved against", () => {
    expect(CUSTOM).toEqual({
      ...INITIAL,
      systemPrompt: {
        kind: "custom",
        text: "簡潔に答えて",
        basedOnGuidanceRevision: 3,
      },
      version: 1,
    });
  });

  it("re-bases the same text on the current revision", () => {
    const again = BotSettings.customizeSystemPrompt(
      CUSTOM,
      "簡潔に答えて",
      REVISION_4,
      LATER,
    );
    expect(again).toEqual({
      ...CUSTOM,
      systemPrompt: { ...CUSTOM.systemPrompt, basedOnGuidanceRevision: 4 },
      version: 2,
      updatedAt: LATER,
    });
  });

  it("refuses a blank or overlong prompt", () => {
    const customize = (text: string) => () =>
      BotSettings.customizeSystemPrompt(INITIAL, text, REVISION_4, LATER);
    expect(businessCodeOf(customize("  "))).toBe(
      BotErrorCode.EmptySystemPrompt,
    );
    expect(businessCodeOf(customize("x".repeat(20_001)))).toBe(
      BotErrorCode.SystemPromptTooLong,
    );
  });

  it.each([
    ["a custom prompt", CUSTOM],
    ["the default itself", INITIAL],
  ])("resets %s to the default, moving the version", (_label, settings) => {
    expect(BotSettings.resetSystemPrompt(settings, LATER)).toEqual({
      ...settings,
      systemPrompt: { kind: "default" },
      version: settings.version + 1,
      updatedAt: LATER,
    });
  });

  it("knows the default moved on only from under a custom prompt", () => {
    expect(BotSettings.isDefaultUpdated(CUSTOM, REVISION_4)).toBe(true);
    expect(BotSettings.isDefaultUpdated(CUSTOM, REVISION_3)).toBe(false);
    expect(BotSettings.isDefaultUpdated(INITIAL, REVISION_4)).toBe(false);
  });
});

describe("BotSettings.reconstruct", () => {
  it.each([INITIAL, CUSTOM])("rebuilds a $systemPrompt.kind row", (row) => {
    expect(BotSettings.reconstruct(row)).toEqual(row);
  });

  it("re-validates the columns", () => {
    const refuses = (
      overrides: Partial<Parameters<typeof BotSettings.reconstruct>[0]>,
    ) =>
      businessCodeOf(() =>
        BotSettings.reconstruct({ ...INITIAL, ...overrides }),
      );
    expect(refuses({ approvalMode: "always" })).toBe(
      BotErrorCode.UnsupportedApprovalMode,
    );
    expect(
      refuses({
        systemPrompt: { kind: "custom", text: "", basedOnGuidanceRevision: 1 },
      }),
    ).toBe(BotErrorCode.EmptySystemPrompt);
    expect(
      refuses({
        systemPrompt: { kind: "custom", text: "a", basedOnGuidanceRevision: 0 },
      }),
    ).toBe(BotErrorCode.InvalidGuidanceRevision);
  });
});
