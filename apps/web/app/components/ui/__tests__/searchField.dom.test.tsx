import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SearchField } from "@/components/ui/SearchField";

const input = () =>
  screen.getByRole("textbox", { name: "検索" }) as HTMLInputElement;

function Controlled({
  initial = "",
  onSubmit,
}: Readonly<{ initial?: string; onSubmit?: () => void }>) {
  const [value, setValue] = useState(initial);
  return (
    <SearchField
      label="検索"
      placeholder="キーワード"
      value={value}
      onChange={setValue}
      onClear={() => setValue("")}
      onSubmit={onSubmit}
    />
  );
}

describe("SearchField", () => {
  it("offers the × only while there is something to clear", () => {
    render(<Controlled />);
    // testing-library does not know the role of `<search>` yet.
    expect(input().closest("search")).not.toBeNull();
    expect(input().placeholder).toBe("キーワード");
    expect(screen.queryByRole("button")).toBeNull();

    fireEvent.change(input(), { target: { value: "喫茶" } });
    expect(input().value).toBe("喫茶");
    fireEvent.click(screen.getByRole("button", { name: "検索語を消す" }));
    expect(input().value).toBe("");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("submits on Enter as a form of its own, and the × does not", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <Controlled initial="喫茶" onSubmit={onSubmit} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "検索語を消す" }));
    expect(onSubmit).not.toHaveBeenCalled();
    const form = container.querySelector("form");
    if (form === null) throw new Error("no form");
    // `false` is a prevented default: the page is not left.
    expect(fireEvent.submit(form)).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("nests no form inside another", () => {
    const { container } = render(
      <form>
        <Controlled />
      </form>,
    );
    expect(container.querySelectorAll("form")).toHaveLength(1);
  });

  it("stops at the ceiling a keyword has", () => {
    render(<Controlled />);
    expect(input().maxLength).toBe(500);
  });
});
