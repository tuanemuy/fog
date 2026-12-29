import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  ICON_NAMES,
  Icon,
  type IconName,
  type IconSize,
} from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { IconButtonLink } from "@/components/ui/IconButtonLink";

const SIZES: readonly IconSize[] = ["dock", "lg", "sm"];

const glyph = (element: Element) => {
  const svg = element.querySelector("svg");
  if (svg === null) throw new Error("no glyph drawn");
  return svg;
};

describe("Icon", () => {
  it("draws a different glyph for every name, hidden from assistive technology", () => {
    const { container } = render(
      <div>
        {ICON_NAMES.map((name) => (
          <Icon key={name} name={name} size="lg" />
        ))}
      </div>,
    );
    const svgs = [...container.querySelectorAll("svg")];
    expect(svgs.map((svg) => svg.getAttribute("data-icon"))).toEqual([
      ...ICON_NAMES,
    ]);
    expect(new Set(svgs.map((svg) => svg.innerHTML)).size).toBe(
      ICON_NAMES.length,
    );
    for (const svg of svgs) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it.each(SIZES)("sizes a glyph to the %s token and to no other", (size) => {
    const { container } = render(<Icon name="edit" size={size} />);
    const svg = glyph(container);
    for (const other of SIZES) {
      expect(svg.classList.contains(`size-icon-${other}`), other).toBe(
        other === size,
      );
    }
  });

  it("spins the spinner and nothing else", () => {
    const { container } = render(
      <>
        <Icon name="spinner" size="sm" />
        <Icon name="history" size="sm" />
      </>,
    );
    const [spinner, history] = [...container.querySelectorAll("svg")];
    expect(spinner?.classList.contains("animate-spin")).toBe(true);
    expect(history?.classList.contains("animate-spin")).toBe(false);
  });

  // Held by `pnpm typecheck`, not at run time.
  it("takes a name and a size from closed sets", () => {
    expectTypeOf<"heart">().not.toExtend<IconName>();
    expectTypeOf<"xl">().not.toExtend<IconSize>();
  });
});

describe("IconButton", () => {
  it("is named by its label and shows only the glyph", () => {
    const onClick = vi.fn();
    render(
      <IconButton
        icon="delete"
        label="完全に削除"
        placement="bare"
        onClick={onClick}
      />,
    );
    const button = screen.getByRole("button", { name: "完全に削除" });
    expect(button.textContent).toBe("");
    expect(glyph(button).getAttribute("data-icon")).toBe("delete");
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stands on a white disc in a header and bare beside text, in grey over a field", () => {
    render(
      <>
        <IconButton icon="search" label="検索" placement="round" />
        <IconButton icon="more" label="操作" placement="bare" />
        <IconButton icon="eye" label="表示" placement="field" />
      </>,
    );
    const round = screen.getByRole("button", { name: "検索" });
    const bare = screen.getByRole("button", { name: "操作" });
    expect(round.classList.contains("bg-surface")).toBe(true);
    expect(round.classList.contains("size-action")).toBe(true);
    expect(bare.classList.contains("bg-surface")).toBe(false);
    // The press reaches past the glyph without moving the line it is in.
    expect(bare.classList.contains("p-sm")).toBe(true);
    expect(bare.classList.contains("-m-sm")).toBe(true);
    const field = screen.getByRole("button", { name: "表示" });
    expect(field.classList.contains("text-muted")).toBe(true);
    for (const inInk of [round, bare]) {
      expect(inInk.classList.contains("text-ink")).toBe(true);
    }
  });

  it("passes aria state and disabled through", () => {
    render(
      <IconButton
        icon="calendar"
        label="日付を指定"
        placement="round"
        aria-expanded={false}
        aria-haspopup="dialog"
        disabled
      />,
    );
    const button = screen.getByRole("button", { name: "日付を指定" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  // Held by `pnpm typecheck`: the elements are built, never drawn.
  it("cannot be written without a name or with content of its own", () => {
    const refused = [
      // @ts-expect-error — an icon-only control needs its accessible name
      <IconButton key="a" icon="close" placement="bare" />,
      // @ts-expect-error — the glyph is the only content
      <IconButton key="b" icon="plus" label="追加" placement="bare">
        ＋
      </IconButton>,
    ];
    expect(refused).toHaveLength(2);
  });

  it("keeps its label and look over what a caller forces through", () => {
    render(
      <>
        <IconButton
          icon="back"
          label="戻る"
          placement="round"
          // @ts-expect-error — no className on a primitive
          className="p-md"
        />
        {/* JSX lets any hyphenated attribute through the types */}
        <IconButton
          icon="plus"
          label="追加"
          placement="bare"
          aria-label="別の名前"
        />
      </>,
    );
    const button = screen.getByRole("button", { name: "戻る" });
    expect(button.classList.contains("p-md")).toBe(false);
    expect(button.classList.contains("size-action")).toBe(true);
    expect(screen.getByRole("button", { name: "追加" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "別の名前" })).toBeNull();
  });
});

describe("IconButtonLink", () => {
  it("is a router link named by its label", async () => {
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      <IconButtonLink
        to="/documents/$documentId/history"
        params={{ documentId: "d1" }}
        icon="history"
        label="履歴を表示"
        placement="round"
      />,
    );
    const link = screen.getByRole("link", { name: "履歴を表示" });
    expect(link.getAttribute("href")).toBe("/documents/d1/history");
    expect(link.textContent).toBe("");
    expect(glyph(link).getAttribute("data-icon")).toBe("history");
    expect(expectInternalHrefsToResolve()).toEqual(["/documents/d1/history"]);
  });

  it("drops a className the router would merge in", async () => {
    await renderWithRouter(
      <IconButtonLink
        to="/documents/$documentId/edit"
        params={{ documentId: "d1" }}
        icon="edit"
        label="編集"
        placement="round"
        // @ts-expect-error — no className on a primitive
        className="p-md"
      />,
    );
    const link = screen.getByRole("link", { name: "編集" });
    expect(link.classList.contains("p-md")).toBe(false);
    expect(link.classList.contains("size-action")).toBe(true);
  });
});
