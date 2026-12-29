import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFocusKept } from "@/components/auth/useFocusKept";

function Probe({
  busy = false,
  moment = null,
  refused = false,
  pressed = true,
}: Readonly<{
  busy?: boolean;
  moment?: unknown;
  refused?: boolean;
  /** Whether the control the user pressed is still on the screen. */
  pressed?: boolean;
}>) {
  const area = useFocusKept<HTMLDivElement>(busy, moment);
  return (
    <>
      <button type="button">外</button>
      <div ref={area} tabIndex={-1} data-testid="area">
        {pressed ? (
          <button type="button" disabled={busy}>
            送る
          </button>
        ) : null}
        <input aria-label="欄" aria-invalid={refused || undefined} />
      </div>
    </>
  );
}

const area = () => screen.getByTestId("area");
const press = () => screen.getByRole("button", { name: "送る" });

describe("useFocusKept", () => {
  it("leaves the focus alone while nothing has happened", () => {
    render(<Probe />);
    expect(document.activeElement).toBe(document.body);
  });

  it("takes a focus lost while it was busy to the area once that is over", () => {
    const { rerender } = render(<Probe />);
    press().focus();
    rerender(<Probe busy pressed={false} />);
    expect(document.activeElement).toBe(document.body);
    rerender(<Probe pressed={false} />);
    expect(document.activeElement).toBe(area());
  });

  it("takes it to the refused field when there is one", () => {
    const { rerender } = render(<Probe busy pressed={false} />);
    rerender(<Probe refused pressed={false} />);
    expect(document.activeElement).toBe(screen.getByLabelText("欄"));
  });

  it("does the same when only the moment changes", () => {
    const { rerender } = render(<Probe moment="a" />);
    press().focus();
    rerender(<Probe moment="b" pressed={false} />);
    expect(document.activeElement).toBe(area());
  });

  it("leaves a focus that is still somewhere where it is", () => {
    const { rerender } = render(<Probe busy pressed={false} />);
    const outside = screen.getByRole("button", { name: "外" });
    outside.focus();
    rerender(<Probe refused pressed={false} />);
    expect(document.activeElement).toBe(outside);
  });
});
