import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AI_TOOL_NAMES, describeTool } from "../tools";

const aiDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The eleven tools of `spec/usecases/*.md`, in the spec's order. */
const SPEC_TOOLS = [
  "search",
  "get",
  "list_topics",
  "recent_memos",
  "post_memo",
  "update_memo",
  "create_topic",
  "update_topic",
  "create_document",
  "edit_document",
  "delete",
];

/** The only usecase modules the AI presentation may import (PH-07 §2.1). */
const ALLOWED_USECASE_MODULES = new Set([
  "@repo/core/application/ai/executeAiOperation",
  "@repo/core/application/ai/guidance",
  "@repo/core/application/ai/inputSchema",
  "@repo/core/application/ai/toolDefinition",
  "@repo/core/application/identity/authorizeAiClient",
  "@repo/core/application/identity/consumeAuthorizationCode",
  "@repo/core/application/identity/actorDto",
]);

/** Names that must never appear in an AI-side import, whatever the module. */
const FORBIDDEN_FRAGMENTS = [
  "application/trash/",
  "Revision",
  "rollback",
  "IncludingTrashed",
  "getTimeline",
  "jumpToDate",
  "showMemoInTimeline",
  "getTopic",
  "listDocumentSourceMemos",
  "listDocumentsReferencingMemo",
  "editMemo",
  'knowledge/editDocument"',
  "softDeleteMemo",
  "hardDelete",
  "emptyTrash",
  "application/export/",
  "exportAllData",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === "__tests__" ? [] : sourceFiles(path);
    }
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

function importsOf(source: string): string[] {
  return [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1] ?? "");
}

describe("the AI tool registry", () => {
  it("is exactly the eleven tools of the spec, in order", () => {
    expect([...AI_TOOL_NAMES]).toEqual(SPEC_TOOLS);
    for (const name of AI_TOOL_NAMES) {
      expect(describeTool(name).name).toBe(name);
      expect(describeTool(name).description.length).toBeGreaterThan(20);
    }
  });

  it("marks only delete as destructive, and the reads as read-only", () => {
    const marked = (hint: "destructiveHint" | "readOnlyHint") =>
      AI_TOOL_NAMES.filter((name) => describeTool(name).annotations[hint]);
    expect(marked("destructiveHint")).toEqual(["delete"]);
    expect(marked("readOnlyHint")).toEqual([
      "search",
      "get",
      "list_topics",
      "recent_memos",
    ]);
  });
});

// The wiring layer of the allow-list (`spec/domains/identity.md` TokenScope):
// `presentation/ai/` runs an operation by name and imports no other usecase.
// What a name can reach is the dispatcher's own test's to hold.
describe("what the AI presentation can reach", () => {
  // O-3: a tool holds `AiToolContainer` (one gateway) and only hands it
  // to a usecase; no source under `presentation/ai/` names a gateway
  // member or a gateway type, so nothing calls one around the usecases.
  it("never touches a gateway directly", () => {
    for (const file of sourceFiles(aiDir)) {
      const source = readFileSync(file, "utf8");
      expect(
        /\.\w*Gateway\b/.test(source),
        `${file} reaches a gateway member`,
      ).toBe(false);
      expect(
        /\b\w+Gateway\b(?!:)/.test(source.replace(/^\s*\/\/.*$/gm, "")),
        `${file} names a gateway type`,
      ).toBe(false);
    }
  });

  it("imports only the allowed usecase modules", () => {
    for (const file of sourceFiles(aiDir)) {
      for (const spec of importsOf(readFileSync(file, "utf8"))) {
        if (spec.startsWith("@repo/core/application/")) {
          const isUsecase =
            /^@repo\/core\/application\/(ai|bot|export|memo|knowledge|search|trash|identity)\//.test(
              spec,
            );
          if (isUsecase) {
            expect(
              ALLOWED_USECASE_MODULES.has(spec),
              `${file} imports ${spec}`,
            ).toBe(true);
          }
        }
        for (const fragment of FORBIDDEN_FRAGMENTS) {
          expect(spec.includes(fragment), `${file} imports ${spec}`).toBe(
            false,
          );
        }
      }
    }
  });
});
