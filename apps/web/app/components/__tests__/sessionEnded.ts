import { redirect } from "@tanstack/react-router";
import { within } from "@testing-library/react";
import { expect } from "vitest";

/** What a server function rejects with once the session is over (`requireUserId`). */
export const sessionEnded = () =>
  redirect({ to: "/login", search: { redirect: "/settings" } });

export const SESSION_ENDED =
  "セッションが切れています。新しいタブで同じアカウントにログインしてから、もう一度お試しください。 ログイン";

/** The alert says that the session is over, and leads to the login beside this tab. */
export function expectSessionEnded(alert: HTMLElement): void {
  expect(alert.textContent?.replace(/再試行$/, "")).toBe(SESSION_ENDED);
  const login = within(alert).getByRole("link", { name: "ログイン" });
  expect(login.getAttribute("href")).toBe("/login");
  expect(login.getAttribute("target")).toBe("_blank");
}
