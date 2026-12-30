import { isValidationError } from "@repo/core/application/errors";
import { AiOperation } from "@repo/core/domain/identity/valueObject";
import { describe, expect, it } from "vitest";
import {
  checkAssistantMessageBody,
  type ProposedToolCall,
} from "../assistantMessageBody";

const complete = (...toolCalls: ProposedToolCall[]) =>
  checkAssistantMessageBody({ completion: "complete", toolCalls });

describe("checkAssistantMessageBody", () => {
  it("marks each call with whether its input fits the operation", () => {
    expect(
      complete(
        { tool: "search", input: { keyword: "x" } },
        { tool: "update_memo", input: { foo: 1 } },
      ),
    ).toEqual({
      completion: "complete",
      toolCalls: [
        { tool: "search", input: '{"keyword":"x"}', conformance: "conforms" },
        {
          tool: "update_memo",
          input: '{"foo":1}',
          conformance: "violates",
          violation: expect.stringContaining("body"),
        },
      ],
    });
  });

  it("records the input as the model gave it, defaults left out", () => {
    const input = { keyword: "x", extra: true };

    expect(complete({ tool: "search", input })).toMatchObject({
      toolCalls: [{ input: JSON.stringify(input) }],
    });
  });

  it("records a call without an input as null", () => {
    expect(complete({ tool: "search", input: undefined })).toMatchObject({
      toolCalls: [{ input: "null", conformance: "violates" }],
    });
  });

  it.each(["hard_delete_trash_item", "list_trash", "Search", ""])(
    "refuses the whole message for the unknown operation %j",
    (tool) => {
      expect(AiOperation.names).not.toContain(tool);
      expect(() =>
        complete(
          { tool: "search", input: { keyword: "x" } },
          { tool, input: {} },
        ),
      ).toThrowError(
        expect.toSatisfy(
          (error) => isValidationError(error) && error.code === "UNKNOWN_TOOL",
        ),
      );
    },
  );

  it("takes a stopped message only without calls", () => {
    expect(
      checkAssistantMessageBody({ completion: "stopped", toolCalls: [] }),
    ).toEqual({ completion: "stopped" });
    expect(() =>
      checkAssistantMessageBody({
        completion: "stopped",
        toolCalls: [{ tool: "search", input: { keyword: "x" } }],
      }),
    ).toThrowError(
      expect.toSatisfy(
        (error) =>
          isValidationError(error) && error.code === "STOPPED_WITH_TOOL_CALLS",
      ),
    );
  });
});
