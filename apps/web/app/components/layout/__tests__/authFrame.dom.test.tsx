import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { toastRegion, toastsShown } from "@/components/__tests__/toastFrame";
import { AuthFrame, AuthTitle } from "@/components/layout/AuthFrame";
import { usePageHeadingOwner } from "@/components/ui/PageHeading";
import { useToast } from "@/components/ui/Toast";

describe("AuthFrame", () => {
  it("is one column with the lockup at its head and the screen after it, and no navigation", () => {
    render(
      <AuthFrame>
        <AuthTitle id="t" lead="メールアドレスを入力してください。">
          パスワードの再設定
        </AuthTitle>
        <p>screen</p>
      </AuthFrame>,
    );
    const column = screen.getByRole("main");
    const lockup = within(column).getByRole("img", { name: "fog" });
    const title = within(column).getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("パスワードの再設定");
    expect(title.id).toBe("t");
    expect(
      lockup.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(title.nextElementSibling?.textContent).toBe(
      "メールアドレスを入力してください。",
    );
    expect(column.contains(screen.getByText("screen"))).toBe(true);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.queryByRole("button", { name: "メモを書く" })).toBeNull();
  });

  it("draws the sentence closer under the title of a finished screen", () => {
    const gapOf = (sentence: string) =>
      [...screen.getByText(sentence).classList].filter((name) =>
        name.startsWith("mt-"),
      );
    render(
      <AuthFrame>
        <AuthTitle lead="入力の前">ログイン</AuthTitle>
        <AuthTitle lead="済んだあと" dense>
          完了
        </AuthTitle>
      </AuthFrame>,
    );
    expect(gapOf("入力の前")).toEqual(["mt-xl"]);
    expect(gapOf("済んだあと")).toEqual(["mt-md"]);
  });

  it("leaves the page's heading to the screen", () => {
    const Owner = () => <p>heading: {usePageHeadingOwner()}</p>;
    render(
      <AuthFrame>
        <Owner />
      </AuthFrame>,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("heading: screen")).toBeTruthy();
  });

  it("hosts the toasts outside the column", () => {
    function Screen() {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() => toast("再設定の依頼を受け付けました")}
        >
          送る
        </button>
      );
    }
    render(
      <AuthFrame>
        <Screen />
      </AuthFrame>,
    );
    expect(toastsShown()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "送る" }));
    expect(toastsShown()).toEqual(["再設定の依頼を受け付けました"]);
    expect(screen.getByRole("main").contains(toastRegion())).toBe(false);
  });
});
