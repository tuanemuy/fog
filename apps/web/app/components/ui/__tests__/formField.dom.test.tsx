import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { FieldError } from "@/components/ui/FieldError";
import { FormGroup } from "@/components/ui/FormGroup";
import { PasswordField } from "@/components/ui/PasswordField";
import {
  TextField,
  type TextFieldProps,
  type TextFieldType,
} from "@/components/ui/TextField";

// The texts `aria-describedby` points at, in its order.
const descriptionOf = (control: HTMLElement): string[] =>
  (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter((id) => id !== "")
    .map((id) => document.getElementById(id)?.textContent ?? `<missing ${id}>`);

describe("TextField", () => {
  it("is named by its label", () => {
    render(<TextField label="メールアドレス" type="email" name="email" />);
    const input = screen.getByRole("textbox", { name: "メールアドレス" });
    expect(input.getAttribute("type")).toBe("email");
    expect(input.getAttribute("name")).toBe("email");
    const label = screen.getByText("メールアドレス");
    expect(label.tagName).toBe("LABEL");
    expect(label.classList.contains("sr-only")).toBe(false);
  });

  it("keeps a hidden label as the name only", () => {
    render(<TextField label="トピック名" hideLabel placeholder="トピック名" />);
    screen.getByRole("textbox", { name: "トピック名" });
    const label = document.querySelector("label");
    expect(label?.textContent).toBe("トピック名");
    expect(label?.classList.contains("sr-only")).toBe(true);
  });

  it("draws a lighter label over a taller field in a sheet", () => {
    const { rerender } = render(<TextField label="トピック名" />);
    const input = screen.getByRole("textbox");
    const label = screen.getByText("トピック名");
    expect(label.classList.contains("font-semibold")).toBe(true);
    expect(input.classList.contains("rounded-field")).toBe(true);
    rerender(<TextField label="トピック名" inSheet />);
    expect(label.classList.contains("font-medium")).toBe(true);
    expect(input.classList.contains("rounded-lg")).toBe(true);
    expect(input.classList.contains("rounded-field")).toBe(false);
  });

  // The words being sent stay readable; the button is what says it is running.
  it("keeps what was typed in ink while it is being sent", () => {
    render(<TextField label="メールアドレス" readOnly defaultValue="a" />);
    const input = screen.getByRole("textbox");
    expect(input.classList.contains("text-ink")).toBe(true);
    expect(input.className).not.toMatch(/(read-only|disabled):text-/);
  });

  it("is invalid and described by its error only while it has one", () => {
    const { rerender } = render(
      <TextField label="パスワード" type="password" helper="8文字以上" />,
    );
    const input = screen.getByLabelText("パスワード");
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(descriptionOf(input)).toEqual(["8文字以上"]);
    expect(screen.queryByRole("alert")).toBeNull();

    rerender(
      <TextField
        label="パスワード"
        type="password"
        helper="8文字以上"
        error="8文字以上で入力してください"
      />,
    );
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(descriptionOf(input)).toEqual([
      "8文字以上で入力してください",
      "8文字以上",
    ]);
    expect(screen.getByRole("alert").textContent).toBe(
      "8文字以上で入力してください",
    );
  });

  // What applies, by the state each class waits for; the colours themselves are
  // a browser check.
  it("has a red line while it is refused on a page, and none for it in a sheet", () => {
    const { rerender } = render(
      <TextField label="名前" error="名前を入力してください" />,
    );
    const input = screen.getByRole("textbox", { name: "名前" });
    const has = (name: string) => input.classList.contains(name);
    expect(has("aria-invalid:inset-ring-urgent")).toBe(true);
    // In focus the red line stays, and the ring outside it tells the focus.
    expect(has("not-aria-invalid:focus-visible:inset-ring-dock")).toBe(true);
    expect(has("aria-invalid:focus-visible:outline-focus")).toBe(true);
    rerender(<TextField label="名前" error="名前を入力してください" inSheet />);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe(
      "名前を入力してください",
    );
    expect(input.className).not.toMatch(/aria-invalid:|urgent/);
    expect(has("focus-visible:inset-ring-dock")).toBe(true);
  });

  it("puts the error under the control and the helper under the label", () => {
    render(
      <TextField
        label="新しいパスワード"
        type="password"
        helper="8文字以上"
        error="8文字以上で入力してください"
      />,
    );
    const input = screen.getByLabelText("新しいパスワード");
    const label = screen.getByText("新しいパスワード");
    expect(label.nextElementSibling?.textContent).toBe("8文字以上");
    expect(input.nextElementSibling).toBe(screen.getByRole("alert"));
  });

  it("describes nothing when it has neither helper nor error", () => {
    render(<TextField label="名前" error={null} />);
    const input = screen.getByRole("textbox", { name: "名前" });
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
  });

  it("passes the native props through", () => {
    const onChange = vi.fn();
    function Controlled() {
      const [value, setValue] = useState("");
      return (
        <TextField
          label="メモ"
          value={value}
          maxLength={10}
          onChange={(event) => {
            onChange(event.target.value);
            setValue(event.target.value);
          }}
        />
      );
    }
    render(<Controlled />);
    const input = screen.getByRole("textbox", { name: "メモ" });
    fireEvent.change(input, { target: { value: "書いた" } });
    expect(onChange).toHaveBeenCalledWith("書いた");
    expect((input as HTMLInputElement).value).toBe("書いた");
    expect(input.getAttribute("maxlength")).toBe("10");
  });

  // Held by `pnpm typecheck`, not at run time.
  it("takes a text type and no look, id or description of the screen's own", () => {
    expectTypeOf<"number">().not.toExtend<TextFieldType>();
    expectTypeOf<"email">().toExtend<TextFieldType>();
    expectTypeOf<TextFieldProps>().not.toHaveProperty("className");
    expectTypeOf<TextFieldProps>().not.toHaveProperty("style");
    expectTypeOf<TextFieldProps>().not.toHaveProperty("id");
    expectTypeOf<TextFieldProps>().not.toHaveProperty("aria-describedby");
  });

  it("drops a className, style or id a caller forces through", () => {
    render(
      // @ts-expect-error — no className, style or id on a primitive
      <TextField label="a" className="p-md" style={{ padding: 0 }} id="x" />,
    );
    const input = screen.getByRole("textbox", { name: "a" });
    expect(input.classList.contains("p-md")).toBe(false);
    expect(input.classList.contains("p-(--pad-input)")).toBe(true);
    expect(input.getAttribute("style")).toBeNull();
    expect(input.id).not.toBe("x");
  });
});

describe("FormGroup", () => {
  it("hands its ids to a control it does not draw", () => {
    render(
      <FormGroup
        label="保持期限"
        helper="既存のゴミ箱の項目にも適用されます"
        error="1以上の日数を入力してください"
      >
        {(control) => <input type="number" {...control} />}
      </FormGroup>,
    );
    const input = screen.getByRole("spinbutton", { name: "保持期限" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(descriptionOf(input)).toEqual([
      "1以上の日数を入力してください",
      "既存のゴミ箱の項目にも適用されます",
    ]);
  });
});

describe("FieldError", () => {
  it("is an alert under the id the control points at", () => {
    render(
      <>
        <input aria-label="タイトル" aria-describedby="title-error" />
        <FieldError id="title-error">タイトルを入力してください</FieldError>
      </>,
    );
    expect(descriptionOf(screen.getByLabelText("タイトル"))).toEqual([
      "タイトルを入力してください",
    ]);
    expect(screen.getByRole("alert").id).toBe("title-error");
  });
});

describe("PasswordField", () => {
  const input = () => screen.getByLabelText("新しいパスワード");

  it("hides what is typed until the eye is pressed, and hides it again", () => {
    render(
      <PasswordField
        label="新しいパスワード"
        name="newPassword"
        autoComplete="new-password"
      />,
    );
    expect(input().getAttribute("type")).toBe("password");
    expect(input().getAttribute("autocomplete")).toBe("new-password");
    fireEvent.change(input(), { target: { value: "あさのさんぽ" } });

    const show = screen.getByRole("button", { name: "パスワードを表示" });
    expect(show.getAttribute("aria-pressed")).toBe("false");
    // The eye never submits the form it stands in.
    expect(show.getAttribute("type")).toBe("button");
    expect(show.classList.contains("text-muted")).toBe(true);
    fireEvent.click(show);
    expect(input().getAttribute("type")).toBe("text");
    expect((input() as HTMLInputElement).value).toBe("あさのさんぽ");

    const hide = screen.getByRole("button", { name: "パスワードを隠す" });
    expect(hide.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(hide);
    expect(input().getAttribute("type")).toBe("password");
  });

  it("is described by its helper and its error like the other fields", () => {
    render(
      <PasswordField
        label="新しいパスワード"
        name="newPassword"
        autoComplete="new-password"
        helper="8文字以上"
        error="8文字以上で入力してください"
      />,
    );
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(descriptionOf(input())).toEqual([
      "8文字以上で入力してください",
      "8文字以上",
    ]);
  });
});
