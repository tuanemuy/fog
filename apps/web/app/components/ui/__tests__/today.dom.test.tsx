import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodayProvider, useToday } from "@/components/ui/Today";

const Shown = () => <p>{useToday()}</p>;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useToday", () => {
  it("is the server's date, whatever the browser's clock says", () => {
    vi.setSystemTime(new Date("2026-06-18T15:00:00.000Z"));
    const { container } = render(
      <TodayProvider today="2026-06-18">
        <Shown />
      </TodayProvider>,
    );
    expect(container.textContent).toBe("2026-06-18");
  });

  it("falls back to the clock's date in the display time zone", () => {
    vi.setSystemTime(new Date("2026-06-18T14:59:59.999Z"));
    expect(render(<Shown />).container.textContent).toBe("2026-06-18");
    vi.setSystemTime(new Date("2026-06-18T15:00:00.000Z"));
    expect(render(<Shown />).container.textContent).toBe("2026-06-19");
  });
});
