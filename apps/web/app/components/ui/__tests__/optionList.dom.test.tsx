import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { type Option, OptionList } from "@/components/ui/OptionList";

const OPTIONS: readonly Option<"all" | "cooking">[] = [
  { value: "all", label: "すべて", icon: "topic" },
  { value: "cooking", label: "料理", icon: "topic" },
];

const radio = (name: string) =>
  screen.getByRole<HTMLInputElement>("radio", { name });
const glyphOf = (name: string) =>
  radio(name).closest("label")?.querySelector("svg")?.dataset.icon;

describe("OptionList", () => {
  it("is one named group of radios with the current choice checked, and reports another", () => {
    const onChange = vi.fn();
    render(
      <OptionList
        label="トピック"
        options={OPTIONS}
        value="all"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("group", { name: "トピック" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(radio("すべて").checked).toBe(true);
    expect(radio("料理").checked).toBe(false);
    expect(radio("料理").name).toBe(radio("すべて").name);

    fireEvent.click(radio("料理"));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cooking");
  });

  it("leaves nothing chosen for null", () => {
    render(
      <OptionList
        label="トピック"
        options={OPTIONS}
        value={null}
        onChange={() => {}}
      />,
    );
    expect(radio("すべて").checked).toBe(false);
    expect(radio("料理").checked).toBe(false);
  });

  it("marks the chosen one with a check only when asked to", () => {
    const list = (checked: boolean) => (
      <OptionList
        label="トピック"
        options={OPTIONS}
        value="cooking"
        onChange={() => {}}
        checked={checked}
      />
    );
    const { rerender } = render(list(false));
    expect(glyphOf("料理")).toBe("topic");
    rerender(list(true));
    expect(glyphOf("料理")).toBe("check");
    expect(glyphOf("すべて")).toBe("topic");
  });

  it("takes no choice while disabled", () => {
    render(
      <OptionList
        label="トピック"
        options={OPTIONS}
        value="all"
        onChange={() => {}}
        disabled
      />,
    );
    expect(radio("すべて").matches(":disabled")).toBe(true);
    expect(radio("料理").matches(":disabled")).toBe(true);
  });
});
