import { describe, expect, test } from "bun:test";

import { addTry, type DayRecord } from "./history";

const AT = new Date(2026, 11, 22, 20, 0).getTime();

function attempts(...tries: [domain: string, at: number][]) {
  const empty: DayRecord = { day: "2026-12-22", slots: {}, other: {}, tries: [] };

  return tries.reduce((record, [domain, at]) => addTry(record, { domain, at, reason: "limit" }), empty).tries;
}

describe("addTry", () => {
  test("counts one visit reported twice by the browser as one attempt", () => {
    expect(attempts(["a.com", AT], ["a.com", AT + 110])).toEqual([{ domain: "a.com", at: AT, reason: "limit" }]);
  });

  test("counts visits at least one second apart", () => {
    expect(attempts(["a.com", AT], ["a.com", AT + 1000])).toHaveLength(2);
  });

  test("counts different sites opened together", () => {
    expect(attempts(["a.com", AT], ["b.com", AT + 5], ["a.com", AT + 60])).toHaveLength(2);
  });
});
