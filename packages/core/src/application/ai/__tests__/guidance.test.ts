import { createHash } from "node:crypto";
import { AiOperation } from "@repo/core/domain/identity/valueObject";
import { describe, expect, it } from "vitest";
import {
  AI_GUIDANCE,
  AI_GUIDANCE_REVISIONS,
  currentGuidance,
} from "../guidance";

/** One per revision. A text that changed without a new revision fails here: append a revision instead. */
const DIGESTS = ["9baf1c39d4f37d79"];

describe("the AI guidance", () => {
  // R-AI-02: the guidance names every operation and the recommended
  // behaviour requirements 4.5 asks for.
  it("covers the operations and the recommended behaviour", () => {
    for (const name of AiOperation.names) expect(AI_GUIDANCE).toContain(name);
    for (const phrase of [
      "ドキュメントにまとめることを提案",
      "list_topics で確認して選ぶ",
      "update_memo は全文置換",
      "replaceAll",
      "明示的に全面書き直し",
      "changeReason",
      "完全な削除",
      "履歴の閲覧・ロールバック",
    ]) {
      expect(AI_GUIDANCE).toContain(phrase);
    }
  });

  it("numbers its revisions from 1 without a gap and never rewrites one", () => {
    expect(AI_GUIDANCE_REVISIONS.map((r) => r.revision)).toEqual(
      DIGESTS.map((_, index) => index + 1),
    );
    expect(
      AI_GUIDANCE_REVISIONS.map((r) =>
        createHash("sha256").update(r.text).digest("hex").slice(0, 16),
      ),
    ).toEqual(DIGESTS);
  });

  it("is the last revision", () => {
    expect(
      currentGuidance([
        { revision: 3, text: "old" },
        { revision: 4, text: "new" },
      ]),
    ).toEqual({ revision: 4, text: "new" });
  });
});
