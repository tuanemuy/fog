import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { textColorOf } from "@/components/__tests__/textColor";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { SkeletonCards } from "@/components/ui/SkeletonCards";

const glyphsIn = (element: Element) =>
  [...element.querySelectorAll("svg")].map((svg) =>
    svg.getAttribute("data-icon"),
  );

describe("InlineAlert", () => {
  it("is an alert with the error glyph and the sentence, and a retry only when given one", () => {
    const onRetry = vi.fn();
    render(
      <>
        <InlineAlert retry={{ label: "再試行", onRetry }}>
          復元できませんでした。
        </InlineAlert>
        <InlineAlert>
          このメールアドレスは登録済みです。<a href="/login">ログイン</a>
        </InlineAlert>
      </>,
    );
    const [withRetry, without] = screen.getAllByRole("alert");
    if (withRetry === undefined || without === undefined) {
      throw new Error("expected two alerts");
    }
    expect(glyphsIn(withRetry)).toEqual(["error"]);
    expect(withRetry.textContent).toBe("復元できませんでした。再試行");
    fireEvent.click(within(withRetry).getByRole("button", { name: "再試行" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    expect(
      within(without).getByRole("link", { name: "ログイン" }),
    ).toBeTruthy();
    expect(within(without).queryByRole("button")).toBeNull();
  });

  it("ends in a link instead, when going there is what resolves it", () => {
    render(
      <InlineAlert action={<a href="/login">ログイン</a>}>
        セッションが切れました。
      </InlineAlert>,
    );
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("セッションが切れました。ログイン");
    expect(alert.lastElementChild).toBe(
      screen.getByRole("link", { name: "ログイン" }).parentElement,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws the glyph in the red of the sentence, and what resolves it in ink", () => {
    render(
      <InlineAlert
        retry={{ label: "再試行", onRetry: () => {} }}
        action={<a href="/login">ログイン</a>}
      >
        復元できませんでした。
      </InlineAlert>,
    );
    const glyph = screen.getByRole("alert").querySelector("svg");
    expect(textColorOf(glyph)).toBe("text-urgent");
    expect(textColorOf(screen.getByText("復元できませんでした。"))).toBe(
      "text-urgent",
    );
    expect(textColorOf(screen.getByRole("button", { name: "再試行" }))).toBe(
      "text-ink",
    );
    expect(textColorOf(screen.getByRole("link", { name: "ログイン" }))).toBe(
      "text-ink",
    );
  });

  it("never submits the form it stands in", () => {
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <InlineAlert retry={{ label: "再試行", onRetry: () => {} }}>
          送信できませんでした。
        </InlineAlert>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("LoadingRow", () => {
  it("keeps its live region mounted and empty until there is something to say", () => {
    const { rerender } = render(<LoadingRow label={null} />);
    const row = screen.getByRole("status");
    expect(row.textContent).toBe("");
    expect(glyphsIn(row)).toEqual([]);

    rerender(<LoadingRow label="読み込み中…" />);
    expect(screen.getByRole("status")).toBe(row);
    expect(row.textContent).toBe("読み込み中…");
    expect(glyphsIn(row)).toEqual(["spinner"]);
  });
});

describe("SkeletonCards", () => {
  it("is one busy status whose only words are the hidden loading label", () => {
    render(<SkeletonCards />);
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-busy")).toBe("true");
    expect(region.textContent).toBe("読み込み中");
    expect(
      within(region).getByText("読み込み中").classList.contains("sr-only"),
    ).toBe(true);
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("makes the label the page's h1 where the screen draws its own header", () => {
    render(<SkeletonCards asPageHeading />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("読み込み中");
    expect(heading.classList.contains("sr-only")).toBe(true);
  });
});
