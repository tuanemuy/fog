import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ResultCard } from "@/components/ui/ResultCard";

describe("EmptyState", () => {
  it("is the title and nothing else when there is nothing to say about it", () => {
    const { container } = render(<EmptyState title="ゴミ箱は空です" />);
    expect(screen.getByText("ゴミ箱は空です").tagName).toBe("P");
    expect(container.textContent).toBe("ゴミ箱は空です");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("puts the sentence and then its one control under the title", () => {
    const { container } = render(
      <EmptyState
        title="まだ接続はありません"
        description="設定から接続できます。"
        action={<Button variant="quiet">使い方を見る</Button>}
      />,
    );
    expect(container.textContent).toBe(
      "まだ接続はありません設定から接続できます。使い方を見る",
    );
    expect(screen.getByRole("button", { name: "使い方を見る" })).toBeTruthy();
  });

  it("makes the title the page's h1 when asked, with the same look", () => {
    const { rerender } = render(<EmptyState title="見つかりません" />);
    const look = screen.getByText("見つかりません").className;

    rerender(<EmptyState title="見つかりません" asPageHeading />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("見つかりません");
    expect(heading.className).toBe(look);
  });
});

describe("ResultCard", () => {
  it("is the title, the sentence and the one control, in that order", () => {
    const { container } = render(
      <ResultCard
        title="読み込めませんでした"
        description="通信環境を確認してください。"
        action={<Button variant="primary-lg">再試行</Button>}
      />,
    );
    expect(container.textContent).toBe(
      "読み込めませんでした通信環境を確認してください。再試行",
    );
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("is the title and the control alone when there is nothing to say between", () => {
    const { container } = render(
      <ResultCard
        title="トピックはまだありません"
        action={<Button variant="primary-lg">トピックを作成</Button>}
      />,
    );
    expect(container.textContent).toBe(
      "トピックはまだありませんトピックを作成",
    );
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });

  it("keeps to a narrow screen's width unless it fills its column", () => {
    const card = (wide: boolean) => (
      <ResultCard title="題" description="文" action={null} wide={wide} />
    );
    const { container, rerender } = render(card(false));
    const capped = () =>
      container.firstElementChild?.classList.contains("max-w-menu");
    expect(capped()).toBe(true);
    rerender(card(true));
    expect(capped()).toBe(false);
  });

  it("makes the title the page's h1 when asked, with the same look", () => {
    const card = (asPageHeading: boolean) => (
      <ResultCard
        title="読み込めませんでした"
        description="通信環境を確認してください。"
        action={null}
        asPageHeading={asPageHeading}
      />
    );
    const { rerender } = render(card(false));
    const look = screen.getByText("読み込めませんでした").className;
    rerender(card(true));
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("読み込めませんでした");
    expect(heading.className).toBe(look);
  });
});
