import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { MonthCalendar, weeksOf } from "@/components/timeline/MonthCalendar";
import {
  RecentDocuments,
  recentDocumentsOf,
} from "@/components/timeline/RecentDocuments";
import type { TimelineSearch } from "@/components/timeline/search";
import { TimelineCalendar } from "@/components/timeline/TimelineCalendar";
import { TimelineJumpProvider } from "@/components/timeline/TimelineJump";
import { TodayProvider } from "@/components/ui/Today";

describe("weeksOf", () => {
  it("covers a month in whole weeks from Sunday", () => {
    const june = weeksOf("2026-06-01");
    expect(june).toHaveLength(5);
    expect(june[0]?.[0]).toBe("2026-05-31");
    expect(june.at(-1)?.at(-1)).toBe("2026-07-04");
  });

  it("adds no empty week around a month that begins or ends on the edge", () => {
    // February 2026 is exactly four weeks, Sunday to Saturday.
    const february = weeksOf("2026-02-01");
    expect(february).toHaveLength(4);
    expect(february[0]?.[0]).toBe("2026-02-01");
    expect(february.at(-1)?.at(-1)).toBe("2026-02-28");
  });

  it("takes six weeks when a month needs them, and crosses a year", () => {
    expect(weeksOf("2026-08-01")).toHaveLength(6);
    expect(weeksOf("2026-12-01").at(-1)?.at(-1)).toBe("2027-01-02");
  });
});

describe("MonthCalendar", () => {
  function Picking({ first }: { first: string }) {
    const [selected, setSelected] = useState(first);
    return (
      <TodayProvider today="2026-06-18">
        <MonthCalendar selected={selected} onSelect={setSelected} />
      </TodayProvider>
    );
  }
  const day = (name: string) => screen.getByRole("button", { name });
  const press = (name: string) => fireEvent.click(day(name));

  it("marks today and the chosen day apart", () => {
    render(<Picking first="2026-06-12" />);
    expect(screen.getByText("2026年 6月")).toBeTruthy();
    expect(day("6月12日").getAttribute("aria-pressed")).toBe("true");
    expect(day("6月12日").hasAttribute("aria-current")).toBe(false);
    expect(day("6月18日").getAttribute("aria-pressed")).toBe("false");
    expect(day("6月18日").getAttribute("aria-current")).toBe("date");
    press("6月18日");
    expect(day("6月18日").getAttribute("aria-pressed")).toBe("true");
    expect(day("6月12日").getAttribute("aria-pressed")).toBe("false");
  });

  it("walks the months without choosing, over the turn of the year", () => {
    render(<Picking first="2026-01-31" />);
    press("前の月");
    expect(screen.getByText("2025年 12月")).toBeTruthy();
    // A day of another year says which.
    expect(day("2025年12月31日")).toBeTruthy();
    press("次の月");
    press("次の月");
    expect(screen.getByText("2026年 2月")).toBeTruthy();
  });

  it("follows a chosen day of the next month there", () => {
    render(<Picking first="2026-06-18" />);
    press("7月1日");
    expect(screen.getByText("2026年 7月")).toBeTruthy();
    expect(day("7月1日").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("TimelineCalendar", () => {
  const draw = (search: TimelineSearch) =>
    renderWithRouter(
      <TodayProvider today="2026-06-18">
        <TimelineJumpProvider>
          <TimelineCalendar search={search} />
        </TimelineJumpProvider>
      </TodayProvider>,
      { path: `/?${new URLSearchParams(search as Record<string, string>)}` },
    );

  it("stands on today, and a press moves the timeline there with its filter", async () => {
    const { router } = await draw({ q: "喫茶" });
    expect(
      screen
        .getByRole("button", { name: "6月18日" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "6月12日" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        q: "喫茶",
        date: "2026-06-12",
      }),
    );
  });

  it("does not bring back a keyword a memo's place had set aside", async () => {
    const { router } = await draw({ memo: "m1", q: "喫茶" });
    fireEvent.click(screen.getByRole("button", { name: "6月12日" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ date: "2026-06-12" }),
    );
  });
});

describe("RecentDocuments", () => {
  const topic = (
    name: string,
    documents: readonly [string, string][],
  ): TopicWithDocumentsView =>
    ({
      name,
      documents: documents.map(([id, updatedAt]) => ({
        id,
        title: `title of ${id}`,
        updatedAt: new Date(updatedAt),
      })),
    }) as unknown as TopicWithDocumentsView;

  it("takes the three touched last across every topic", () => {
    const recent = recentDocumentsOf([
      topic("京都", [
        ["d1", "2026-06-18T00:00:00Z"],
        ["d2", "2026-06-10T00:00:00Z"],
      ]),
      topic("空", []),
      topic("写真", [
        ["d3", "2026-06-17T00:00:00Z"],
        ["d4", "2026-06-19T00:00:00Z"],
      ]),
    ]);
    expect(recent.map(({ id, topicName }) => [id, topicName])).toEqual([
      ["d4", "写真"],
      ["d1", "京都"],
      ["d3", "写真"],
    ]);
  });

  it("links each by its title, with its topic, and is not there without one", async () => {
    const { expectInternalHrefsToResolve, unmount } = await renderWithRouter(
      <RecentDocuments
        documents={[{ id: "d1", title: "朝の散歩道", topicName: "京都" }]}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "最近のドキュメント" }),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: /朝の散歩道/ });
    expect(link.textContent).toBe("朝の散歩道京都");
    expect(expectInternalHrefsToResolve()).toEqual(["/documents/d1"]);
    unmount();

    const none = await renderWithRouter(<RecentDocuments documents={[]} />);
    expect(none.container.textContent).toBe("");
  });
});
