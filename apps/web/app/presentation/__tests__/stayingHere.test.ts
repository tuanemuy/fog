import { redirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { AppServerError, extractSerializedError } from "../errorResponse";
import { isSessionEnded, stayingHere } from "../stayingHere";

const failureOf = (reason: unknown) =>
  stayingHere(Promise.reject(reason)).then(
    () => expect.unreachable("it resolved"),
    (error: unknown) => error,
  );

describe("stayingHere", () => {
  it("hands the answer on", async () => {
    expect(await stayingHere(Promise.resolve({ ok: true }))).toEqual({
      ok: true,
    });
  });

  it("turns the redirect of an ended session into a failure", async () => {
    const error = await failureOf(
      redirect({ to: "/login", search: { redirect: "/topics" } }),
    );
    expect(extractSerializedError(error)).toMatchObject({
      kind: "unauthorized",
      code: "SESSION_ENDED",
    });
    expect(isSessionEnded(error)).toBe(true);
  });

  it.each([
    ["a redirect elsewhere", redirect({ to: "/topics" })],
    ["a dropped connection", new TypeError("Failed to fetch")],
    [
      "another refusal",
      new AppServerError({ kind: "unauthorized", code: null, message: "x" }),
    ],
  ])("leaves %s as it was", async (_, reason) => {
    expect(await failureOf(reason)).toBe(reason);
    expect(isSessionEnded(reason)).toBe(false);
  });
});
