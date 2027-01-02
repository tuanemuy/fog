import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/Button";
import { EmptyList } from "@/components/ui/EmptyList";
import { EmptyState } from "@/components/ui/EmptyState";
import { ResultCard } from "@/components/ui/ResultCard";

describe("EmptyList", () => {
  it("is the sentence, with its one control when there is one, and no card", () => {
    const { container, rerender } = render(
      <EmptyList>ゴミ箱は空です</EmptyList>,
    );
    expect(container.textContent).toBe("ゴミ箱は空です");
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("[data-card]")).toBeNull();
    rerender(
      <EmptyList action={<Button variant="primary-pill">メモを書く</Button>}>
        まだメモがありません
      </EmptyList>,
    );
    expect(container.textContent).toBe("まだメモがありませんメモを書く");
    expect(screen.getByRole("button", { name: "メモを書く" })).toBeTruthy();
  });
});

describe("EmptyState", () => {
  it("is the title and nothing else when there is nothing to say about it", () => {
    const { container } = render(<EmptyState title="見つかりません" />);
    expect(screen.getByText("見つかりません").tagName).toBe("P");
    expect(container.textContent).toBe("見つかりません");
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
