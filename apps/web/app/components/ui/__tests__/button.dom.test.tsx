import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  Button,
  type ButtonProps,
  type ButtonVariant,
} from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";

// What tells the steps apart.
const SIGNATURE: Record<ButtonVariant, readonly string[]> = {
  primary: ["bg-dock", "p-(--pad-btn)", "text-surface", "rounded-control"],
  "primary-lg": ["bg-dock", "p-(--pad-btn-lg)", "text-surface"],
  "primary-sm": ["bg-dock", "p-(--pad-btn-sm)", "min-w-submit"],
  "primary-pill": ["bg-dock", "p-(--pad-btn-pill)", "rounded-full"],
  secondary: ["bg-surface", "p-(--pad-btn)", "text-ink"],
  google: [
    "bg-google-fill",
    "p-(--pad-google)",
    "text-google-ink",
    "font-google",
    "inset-ring-google-line",
  ],
  quiet: ["bg-canvas", "p-(--pad-btn)", "text-ink"],
  chip: ["bg-surface", "p-(--pad-chip)", "rounded-full"],
  "chip-current": ["bg-dock", "p-(--pad-chip)", "rounded-full"],
  text: ["bg-transparent", "text-body", "text-ink", "disabled:opacity-35"],
  "text-strong": ["bg-transparent", "font-semibold", "disabled:opacity-35"],
  "text-sm": ["bg-transparent", "text-control", "text-ink"],
  "text-sm-muted": ["bg-transparent", "text-control", "text-muted"],
  "text-sm-danger": ["bg-transparent", "text-control", "text-urgent"],
};
const VARIANTS = Object.keys(SIGNATURE) as ButtonVariant[];

describe("Button", () => {
  it.each(VARIANTS)("draws the %s step", (variant) => {
    render(<Button variant={variant}>保存</Button>);
    const button = screen.getByRole("button", { name: "保存" });
    for (const utility of SIGNATURE[variant]) {
      expect(button.classList.contains(utility), utility).toBe(true);
    }
  });

  it.each(VARIANTS)(
    "rings %s in red only where it cannot be undone",
    (variant) => {
      render(<Button variant={variant}>実行</Button>);
      const button = screen.getByRole("button", { name: "実行" });
      const danger = variant === "text-sm-danger";
      expect(
        button.classList.contains("focus-visible:outline-focus-danger"),
      ).toBe(danger);
      expect(button.classList.contains("focus-visible:outline-focus")).toBe(
        !danger,
      );
    },
  );

  it("says that what it started is running, and keeps its fill while it does", () => {
    const { rerender } = render(<Button variant="primary">保存</Button>);
    const button = screen.getByRole("button");
    expect(button.hasAttribute("aria-busy")).toBe(false);
    expect(button.querySelector("svg")).toBeNull();

    rerender(
      <Button variant="primary" busy disabled>
        保存中…
      </Button>,
    );
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe(
      "spinner",
    );
    expect(button.textContent).toBe("保存中…");
    // The pale fill is for a button that cannot be pressed yet, not this one.
    expect(button.classList.contains("disabled:not-aria-busy:bg-line")).toBe(
      true,
    );
    expect(button.classList.contains("disabled:bg-line")).toBe(false);
  });

  it("does not submit its form unless it is a submit button", () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    );
    render(
      <form onSubmit={onSubmit}>
        <Button variant="text">キャンセル</Button>
        <Button variant="primary" type="submit">
          ログイン
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("passes the native props through", () => {
    const onClick = vi.fn();
    render(
      <>
        <Button variant="primary-sm" onClick={onClick}>
          保存
        </Button>
        <Button variant="primary-sm" onClick={onClick} disabled>
          保存中…
        </Button>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    const pending = screen.getByRole("button", { name: "保存中…" });
    expect((pending as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(pending);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // Held by `pnpm typecheck`, not at run time.
  it("takes a step from a closed set and no look of the screen's own", () => {
    expectTypeOf<"ghost">().not.toExtend<ButtonVariant>();
    expectTypeOf<ButtonProps>().not.toHaveProperty("className");
    expectTypeOf<ButtonProps>().not.toHaveProperty("style");
  });

  it("drops a className a caller forces through", () => {
    render(
      <>
        {/* @ts-expect-error — no className on a primitive */}
        <Button variant="primary" className="p-md">
          a
        </Button>
        {/* @ts-expect-error — no style on a primitive */}
        <Button variant="primary" style={{ padding: 0 }}>
          b
        </Button>
      </>,
    );
    const a = screen.getByRole("button", { name: "a" });
    expect(a.classList.contains("p-md")).toBe(false);
    expect(a.classList.contains("p-(--pad-btn)")).toBe(true);
    expect(
      screen.getByRole("button", { name: "b" }).getAttribute("style"),
    ).toBeNull();
  });
});

describe("ButtonLink", () => {
  it("is a router link with a button step's look", async () => {
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      <ButtonLink
        to="/topics/$topicId"
        params={{ topicId: "t1" }}
        variant="primary"
      >
        トピックへ
      </ButtonLink>,
    );
    const link = screen.getByRole("link", { name: "トピックへ" });
    expect(link.getAttribute("href")).toBe("/topics/t1");
    for (const utility of SIGNATURE.primary) {
      expect(link.classList.contains(utility), utility).toBe(true);
    }
    expect(expectInternalHrefsToResolve()).toEqual(["/topics/t1"]);
  });

  it("drops a className or style the router would merge in", async () => {
    await renderWithRouter(
      <>
        {/* @ts-expect-error — no className on a primitive */}
        <ButtonLink to="/topics" variant="secondary" className="p-md">
          一覧
        </ButtonLink>
        <ButtonLink
          to="/topics"
          variant="secondary"
          // @ts-expect-error — nor through the active-state props
          activeProps={{ style: { padding: 0 } }}
        >
          現在地
        </ButtonLink>
      </>,
      { path: "/topics" },
    );
    const link = screen.getByRole("link", { name: "一覧" });
    expect(link.classList.contains("p-md")).toBe(false);
    expect(link.classList.contains("bg-surface")).toBe(true);
    const active = screen.getByRole("link", { name: "現在地" });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.getAttribute("style")).toBeNull();
  });
});
