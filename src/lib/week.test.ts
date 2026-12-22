import { describe, expect, test } from "bun:test";

import type { DayRecord } from "./history";
import { SLOTS_PER_DAY } from "./time";
import { dayDots, dayTotals, dotMinutes, heaviestDay, hourPeak, hourSeconds, hourTries, type SiteWeek } from "./week";

const MINUTE = 60;

function site(domain: string, minutes: number[]): SiteWeek {
  const days = Array.from({ length: 7 }, (_, day) => (minutes[day] ?? 0) * MINUTE);

  return { domain, rule: null, days, tries: days.map(() => 0), total: days.reduce((total, value) => total + value, 0) };
}

function record(slots: Record<string, Record<number, number>>, tries: DayRecord["tries"] = []): DayRecord {
  return {
    day: "2026-12-17",
    slots: Object.fromEntries(
      Object.entries(slots).map(([domain, used]) => [domain, Array.from({ length: SLOTS_PER_DAY }, (_, slot) => (used[slot] ?? 0) * MINUTE)]),
    ),
    other: {},
    tries,
  };
}

describe("dayDots", () => {
  test("adds up to the day's total even when each site rounds down", () => {
    const sites = ["a.com", "b.com", "c.com", "d.com", "e.com"].map((domain) => site(domain, [2]));

    expect(dayDots(sites, 0, 5)).toHaveLength(2);
  });

  test("stacks the dots in the order of the sites", () => {
    expect(dayDots([site("a.com", [10]), site("b.com", [5])], 0, 5)).toEqual(["a.com", "a.com", "b.com"]);
  });

  test("is empty on a day without usage", () => {
    expect(dayDots([site("a.com", [10])], 1, 5)).toEqual([]);
  });
});

describe("dotMinutes", () => {
  test("keeps 5 minutes while the heaviest day fits in 32 dots", () => {
    expect(dotMinutes([160 * MINUTE, 0])).toBe(5);
  });

  test("grows with heavier days", () => {
    expect(dotMinutes([161 * MINUTE])).toBe(10);
    expect(dotMinutes([14 * 60 * MINUTE])).toBe(30);
    expect(dotMinutes([24 * 60 * MINUTE])).toBe(60);
  });
});

describe("heaviestDay", () => {
  test("finds the day with the most time across sites", () => {
    expect(heaviestDay(dayTotals([site("a.com", [10, 30, 5]), site("b.com", [40, 5, 5])]))).toBe(0);
  });

  test("needs at least two days with usage", () => {
    expect(heaviestDay(dayTotals([site("a.com", [10])]))).toBeNull();
    expect(heaviestDay(dayTotals([]))).toBeNull();
  });
});

describe("hours", () => {
  test("joins both half hours of the chosen site", () => {
    const day = record({ "a.com": { 40: 10, 41: 5, 42: 7 }, "b.com": { 41: 3 } });

    expect(hourSeconds(day, 20, "a.com")).toBe(15 * MINUTE);
    expect(hourSeconds(day, 20, null)).toBe(18 * MINUTE);
    expect(hourSeconds(null, 20, null)).toBe(0);
  });

  test("keeps attempts made in an hour that also has usage", () => {
    const at = (hour: number, minute: number) => new Date(2026, 11, 17, hour, minute).getTime();
    const day = record({ "a.com": { 40: 10 } }, [
      { domain: "a.com", at: at(20, 10), reason: "limit" },
      { domain: "b.com", at: at(20, 50), reason: "always" },
      { domain: "a.com", at: at(21, 0), reason: "limit" },
    ]);

    expect(hourTries(day, 20, null)).toHaveLength(2);
    expect(hourTries(day, 20, "a.com")).toHaveLength(1);
  });

  test("scales against at least half an hour", () => {
    expect(hourPeak([record({ "a.com": { 40: 5 } }), null])).toBe(30 * MINUTE);
    expect(hourPeak([record({ "a.com": { 40: 25, 41: 20 } })])).toBe(45 * MINUTE);
  });
});
