import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import {
  SettingsPending,
  SettingsScreen,
} from "@/components/settings/SettingsScreen";

describe("SettingsScreen", () => {
  it("draws the setting with the way to the others in the right rail", async () => {
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      withShell(
        <SettingsScreen>
          <p>内容</p>
        </SettingsScreen>,
      ),
      { path: "/settings/export" },
    );
    expect(within(screen.getByRole("main")).getByText("内容").textContent).toBe(
      "内容",
    );
    const rail = within(
      screen.getByRole("complementary", { name: "補足" }),
    ).getByRole("navigation", { name: "設定" });
    expect(
      within(rail)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["アカウント", "/settings#settings-account"],
      ["ログイン方法", "/settings/login-methods"],
      ["AI クライアント", "/settings/ai-clients"],
      ["データ管理", "/settings#settings-data"],
    ]);
    expectInternalHrefsToResolve();
  });

  it("keeps the rail while the setting is on its way", async () => {
    await renderWithRouter(withShell(<SettingsPending />), {
      path: "/settings/retention",
    });
    expect(
      within(screen.getByRole("main")).getByText("読み込み中"),
    ).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "設定" })).toBeTruthy();
  });
});
