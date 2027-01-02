import { IdentityErrorCode } from "@repo/core/domain/identity/errorCode";
import { KnowledgeErrorCode } from "@repo/core/domain/knowledge/errorCode";
import { MemoErrorCode } from "@repo/core/domain/memo/errorCode";
import { SearchErrorCode } from "@repo/core/domain/search/errorCode";
import { describe, expect, it } from "vitest";
import { BotErrorCode } from "../errorCode";
import { ToolCallError } from "../valueObject";

const BOT_CODES: ReadonlySet<string> = new Set(Object.values(BotErrorCode));

describe("BotErrorCode", () => {
  it("names each code once", () => {
    expect(BOT_CODES.size).toBe(Object.keys(BotErrorCode).length);
  });

  // The domain half only: codes the AI operations' usecases mint themselves
  // are outside this list.
  it.each([
    ["memo", MemoErrorCode],
    ["knowledge", KnowledgeErrorCode],
    ["search", SearchErrorCode],
    ["identity", IdentityErrorCode],
  ])("shares no value with the %s domain's codes", (_domain, codes) => {
    expect(Object.values(codes).filter((code) => BOT_CODES.has(code))).toEqual(
      [],
    );
  });

  it("leaves out the codes recorded on a tool call without being thrown", () => {
    const recorded = [
      ToolCallError.invalidInput("x"),
      ToolCallError.unknownOperation(),
      ToolCallError.targetChanged(),
    ];
    expect(recorded.filter((error) => BOT_CODES.has(error.code))).toEqual([]);
  });
});
