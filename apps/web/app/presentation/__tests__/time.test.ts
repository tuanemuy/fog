import { describe, expect, it } from "vitest";
import {
  calendarDateOf,
  dayRange,
  formatCalendarDate,
  formatDate,
  formatDateTime,
  formatDayHeading,
  formatPostedAt,
  formatTime,
  isCalendarDate,
  shiftDate,
} from "@/presentation/time";

describe("isCalendarDate", () => {
  it("accepts a real day and rejects a malformed or impossible one", () => {
    expect(isCalendarDate("2026-07-22")).toBe(true);
    expect(isCalendarDate("2024-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("2026-7-2")).toBe(false);
    expect(isCalendarDate("20260722")).toBe(false);
    expect(isCalendarDate("")).toBe(false);
  });
});

describe("dayRange", () => {
  it("bounds the day in Asia/Tokyo, the end exclusive at the next midnight", () => {
    const { date, dayEnd } = dayRange("2026-07-22");
    expect(date.toISOString()).toBe("2026-07-21T15:00:00.000Z");
    expect(dayEnd.toISOString()).toBe("2026-07-22T15:00:00.000Z");
  });

  it("crosses a month and a year boundary", () => {
    expect(dayRange("2026-01-31").dayEnd.toISOString()).toBe(
      "2026-01-31T15:00:00.000Z",
    );
    expect(dayRange("2026-12-31").dayEnd.toISOString()).toBe(
      "2026-12-31T15:00:00.000Z",
    );
  });

  it("refuses what is not a calendar date", () => {
    expect(() => dayRange("2026-02-30")).toThrow(RangeError);
  });
});

describe("calendarDateOf", () => {
  it("names the Asia/Tokyo day of an instant", () => {
    expect(calendarDateOf(new Date("2026-07-21T15:00:00.000Z"))).toBe(
      "2026-07-22",
    );
    expect(calendarDateOf(new Date("2026-07-21T14:59:59.999Z"))).toBe(
      "2026-07-21",
    );
  });
});

// 01:24 on June 18 in Tokyo is still June 17 in UTC.
const JUNE_18 = new Date("2026-06-17T16:24:00.000Z");
const TODAY = "2026-06-18";

describe("formatDate", () => {
  it("names the Asia/Tokyo day, with its year only once it is not today's", () => {
    expect(formatDate(JUNE_18, TODAY)).toBe("6月18日");
    expect(formatDate(JUNE_18, "2027-01-01")).toBe("2026年6月18日");
    expect(formatDate(JUNE_18, "2025-12-31")).toBe("2026年6月18日");
  });

  it("turns the year at midnight in Tokyo", () => {
    const newYear = new Date("2025-12-31T15:00:00.000Z");
    expect(formatDate(newYear, "2026-01-01")).toBe("1月1日");
    expect(formatDate(new Date(newYear.getTime() - 1), "2026-01-01")).toBe(
      "2025年12月31日",
    );
  });
});

describe("formatTime", () => {
  it("is the 24-hour clock in two digits, from 00:00", () => {
    expect(formatTime(JUNE_18)).toBe("01:24");
    expect(formatTime(new Date("2026-06-17T15:00:00.000Z"))).toBe("00:00");
    expect(formatTime(new Date("2026-06-18T14:59:59.999Z"))).toBe("23:59");
  });
});

describe("formatDateTime and formatPostedAt", () => {
  it("put the day and the time together, a memo's own line wider apart", () => {
    expect(formatDateTime(JUNE_18, TODAY)).toBe("6月18日 01:24");
    expect(formatPostedAt(JUNE_18, TODAY)).toBe("6月18日　01:24");
    expect(formatDateTime(JUNE_18, "2027-01-01")).toBe("2026年6月18日 01:24");
  });
});

describe("formatDayHeading", () => {
  it.each([
    ["2026-06-18", "今日", "6月18日（木）"],
    ["2026-06-17", "昨日", "6月17日（水）"],
    ["2026-06-16", null, "6月16日（火）"],
    ["2026-06-19", null, "6月19日（金）"],
    ["2025-06-18", null, "2025年6月18日（水）"],
  ])("heads %s as %s and %s", (day, near, label) => {
    expect(formatDayHeading(day, TODAY)).toEqual({ near, label });
  });

  it("knows yesterday over the turn of the year", () => {
    expect(formatDayHeading("2025-12-31", "2026-01-01")).toEqual({
      near: "昨日",
      label: "2025年12月31日（水）",
    });
  });
});

describe("shiftDate", () => {
  it("moves over months, years and a leap day in both directions", () => {
    expect(shiftDate("2026-06-18", 1)).toBe("2026-06-19");
    expect(shiftDate("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDate("2024-02-28", 1)).toBe("2024-02-29");
    expect(shiftDate("2026-02-28", 1)).toBe("2026-03-01");
    expect(shiftDate("2026-06-18", 0)).toBe("2026-06-18");
  });
});

describe("formatCalendarDate", () => {
  it("renders the day a picker chose", () => {
    expect(formatCalendarDate("2026-06-18", TODAY)).toBe("6月18日");
    expect(formatCalendarDate("2025-07-22", TODAY)).toBe("2025年7月22日");
    expect(() => formatCalendarDate("2026-02-30", TODAY)).toThrow(RangeError);
  });
});
