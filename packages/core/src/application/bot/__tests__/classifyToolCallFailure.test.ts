import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { IdentityErrorCode } from "@repo/core/domain/identity/errorCode";
import { KnowledgeErrorCode } from "@repo/core/domain/knowledge/errorCode";
import { MemoErrorCode } from "@repo/core/domain/memo/errorCode";
import { SearchErrorCode } from "@repo/core/domain/search/errorCode";
import { describe, expect, it } from "vitest";
import { classifyToolCallFailure } from "../classifyToolCallFailure";

const message = "it did not work";

describe("classifyToolCallFailure", () => {
  it.each(["business", "notFound", "conflict", "validation"])(
    "takes a %s failure for the operation's own",
    (kind) => {
      expect(
        classifyToolCallFailure({ kind, code: "SOME_CODE", message }),
      ).toEqual({ kind, code: "SOME_CODE", message });
    },
  );

  it("records an absent code as an empty one", () => {
    expect(
      classifyToolCallFailure({ kind: "notFound", code: null, message }),
    ).toEqual({ kind: "notFound", code: "", message });
  });

  it.each(["system", "forbidden", "unauthorized", ""])(
    "leaves a %j failure to the screen",
    (kind) => {
      expect(
        classifyToolCallFailure({ kind, code: "SOME_CODE", message }),
      ).toBeNull();
    },
  );

  it("leaves a lost race to the screen", () => {
    expect(
      classifyToolCallFailure({
        kind: "conflict",
        code: "OPTIMISTIC_LOCK_FAILURE",
        message,
      }),
    ).toBeNull();
  });

  it.each(Object.values(BotErrorCode))("leaves the bot's own %s", (code) => {
    for (const kind of ["business", "notFound", "conflict", "validation"]) {
      expect(classifyToolCallFailure({ kind, code, message })).toBeNull();
    }
  });

  /** Every string that reads as an error code in the modules the AI operations run. */
  function codesWrittenIn(module: string): string[] {
    const directory = path.resolve(import.meta.dirname, "../..", module);
    return readdirSync(directory)
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) =>
        Array.from(
          readFileSync(path.join(directory, file), "utf8").matchAll(
            /"([A-Z]+(?:_[A-Z]+)+)"/g,
          ),
          ([, code = ""]) => code,
        ),
      );
  }

  it("shares no code between the bot and the AI operations", () => {
    const operationCodes = new Set<string>([
      ...["ai", "memo", "knowledge", "search"].flatMap(codesWrittenIn),
      ...Object.values(MemoErrorCode),
      ...Object.values(KnowledgeErrorCode),
      ...Object.values(SearchErrorCode),
      ...Object.values(IdentityErrorCode),
    ]);

    expect(operationCodes).toContain("MEMO_NOT_FOUND");
    expect(operationCodes).toContain("CHANGE_REASON_REQUIRED");
    expect(
      Object.values(BotErrorCode).filter((code) => operationCodes.has(code)),
    ).toEqual([]);
  });
});
