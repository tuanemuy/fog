import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { LoadMore, type LoadMoreProps } from "@/components/ui/LoadMore";

function List({
  count,
  ...rest
}: Readonly<{ count: number }> & Omit<LoadMoreProps, "list">) {
  const list = useRef<HTMLUListElement>(null);
  return (
    <>
      <ul ref={list}>
        {Array.from({ length: count }, (_, index) => `行 ${index + 1}`).map(
          (row) => (
            <li key={row}>
              <a href={`/${row}`}>{row}</a>
            </li>
          ),
        )}
      </ul>
      <LoadMore list={list} {...rest} />
    </>
  );
}

const focused = () => document.activeElement?.textContent;

describe("LoadMore", () => {
  it("keeps the focus through the wait and hands it to the first new row", () => {
    const onLoad = vi.fn();
    const { rerender } = render(
      <List count={2} status="idle" onLoad={onLoad} />,
    );
    const more = screen.getByRole("button", { name: "さらに表示" });
    more.focus();
    fireEvent.click(more);
    expect(onLoad).toHaveBeenCalledTimes(1);
    rerender(<List count={2} status="loading" onLoad={onLoad} />);
    expect(focused()).toBe("読み込み中…");
    rerender(<List count={4} status="idle" onLoad={onLoad} />);
    expect(focused()).toBe("行 3");
  });

  it("hands it on from the last page too, and then draws nothing", () => {
    const { rerender, container } = render(
      <List count={2} status="idle" onLoad={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "さらに表示" }));
    rerender(<List count={2} status="loading" onLoad={() => {}} />);
    rerender(<List count={3} status="done" onLoad={() => {}} />);
    expect(focused()).toBe("行 3");
    expect(container.querySelector("button")).toBeNull();
  });

  it("keeps the focus at a failure, whose retry goes the same way", () => {
    const onLoad = vi.fn();
    const { rerender } = render(
      <List count={2} status="idle" onLoad={onLoad} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "さらに表示" }));
    rerender(<List count={2} status="loading" onLoad={onLoad} />);
    rerender(<List count={2} status="failed" onLoad={onLoad} />);
    expect(focused()).toBe("続きを読み込めませんでした。再試行");
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    expect(onLoad).toHaveBeenCalledTimes(2);
    rerender(<List count={2} status="loading" onLoad={onLoad} />);
    rerender(<List count={3} status="idle" onLoad={onLoad} />);
    expect(focused()).toBe("行 3");
  });

  it("leaves the focus alone when it has gone elsewhere meanwhile", () => {
    const { rerender } = render(
      <List count={2} status="idle" onLoad={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "さらに表示" }));
    rerender(<List count={2} status="loading" onLoad={() => {}} />);
    screen.getByRole("link", { name: "行 1" }).focus();
    rerender(<List count={3} status="idle" onLoad={() => {}} />);
    expect(focused()).toBe("行 1");
  });

  it("offers something else where trying again is no use", () => {
    render(
      <List
        count={1}
        status="failed"
        onLoad={() => {}}
        instead={<p>もう一度検索してください。</p>}
      />,
    );
    expect(screen.getByText("もう一度検索してください。")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
