import { describe, expect, test } from "bun:test";

import { DEFAULT_PERIOD, PERIOD_OPTIONS, defaultConfig, newSiteRule, parseConfig, type SiteRule } from "./config";
import { siteStatus } from "./rules";
import { flushUsage, parseUsage, resolveCycle, type Session } from "./usage";

const MINUTE = 60_000;
const T0 = Date.parse("2026-12-19T15:00:00Z");
const at = (ms: number) => new Date(ms);

function session(overrides: Partial<Session> = {}): Session {
  return { domain: "youtube.com", listed: true, start: T0, ...overrides };
}

function rule(overrides: Partial<SiteRule> = {}): SiteRule {
  return { domain: "youtube.com", minutes: 10, periodMinutes: 60, ...overrides };
}

describe("resolveCycle", () => {
  test("starts on first use when there is no cycle", () => {
    const cycle = resolveCycle({ cycle: undefined, domain: "youtube.com", periodMinutes: 60, session: session({ start: T0 }), now: at(T0 + 30_000) });
    expect(cycle).toEqual({ start: T0, used: 30, endsAt: T0 + 60 * MINUTE });
  });

  test("does not run without an active session", () => {
    expect(resolveCycle({ cycle: undefined, domain: "youtube.com", periodMinutes: 60, session: null, now: at(T0) })).toBeNull();
    expect(resolveCycle({ cycle: undefined, domain: "youtube.com", periodMinutes: 60, session: session({ domain: "x.com" }), now: at(T0) })).toBeNull();
    expect(resolveCycle({ cycle: undefined, domain: "youtube.com", periodMinutes: 60, session: session({ listed: false }), now: at(T0) })).toBeNull();
  });

  test("adds session time to the stored cycle", () => {
    const cycle = resolveCycle({ cycle: { start: T0, used: 20 }, domain: "youtube.com", periodMinutes: 60, session: session({ start: T0 + 10_000 }), now: at(T0 + 40_000) });
    expect(cycle).toEqual({ start: T0, used: 50, endsAt: T0 + 60 * MINUTE });
  });

  test("freezes when the session pauses", () => {
    const cycle = resolveCycle({ cycle: { start: T0, used: 200 }, domain: "youtube.com", periodMinutes: 60, session: null, now: at(T0 + 30 * MINUTE) });
    expect(cycle).toEqual({ start: T0, used: 200, endsAt: T0 + 60 * MINUTE });
  });

  test("expires when inactive", () => {
    expect(resolveCycle({ cycle: { start: T0, used: 200 }, domain: "youtube.com", periodMinutes: 60, session: null, now: at(T0 + 60 * MINUTE) })).toBeNull();
  });

  test("a session that spans the boundary starts the new cycle at the boundary", () => {
    const cycle = resolveCycle({ cycle: { start: T0, used: 500 }, domain: "youtube.com", periodMinutes: 60, session: session({ start: T0 + 55 * MINUTE }), now: at(T0 + 65 * MINUTE) });
    expect(cycle).toEqual({ start: T0 + 60 * MINUTE, used: 300, endsAt: T0 + 120 * MINUTE });
  });

  test("a session after expiry starts a fresh cycle at session start", () => {
    const start = T0 + 75 * MINUTE;
    const cycle = resolveCycle({ cycle: { start: T0, used: 500 }, domain: "youtube.com", periodMinutes: 60, session: session({ start }), now: at(start + 12_000) });
    expect(cycle).toEqual({ start, used: 12, endsAt: start + 60 * MINUTE });
  });
});

describe("siteStatus", () => {
  test("returns the full allowance when no cycle exists", () => {
    expect(siteStatus({ site: rule(), session: null, now: at(T0) })).toEqual({ kind: "free", remaining: 600, cycle: null });
  });

  test("reports remaining time and cycle end", () => {
    const status = siteStatus({ site: rule(), cycle: { start: T0, used: 200 }, session: null, now: at(T0 + 12 * MINUTE) });
    expect(status).toEqual({ kind: "free", remaining: 400, cycle: { start: T0, endsAt: T0 + 60 * MINUTE } });
  });

  test("blocks at the limit until the cycle ends", () => {
    const status = siteStatus({ site: rule(), cycle: { start: T0, used: 590 }, session: session({ start: T0 + 100_000 }), now: at(T0 + 110_000) });
    expect(status).toEqual({ kind: "blocked", reason: "limit", until: T0 + 60 * MINUTE, cycle: { start: T0, endsAt: T0 + 60 * MINUTE } });
  });

  test("frees the site when the cycle expires", () => {
    const status = siteStatus({ site: rule(), cycle: { start: T0, used: 600 }, session: null, now: at(T0 + 60 * MINUTE) });
    expect(status).toEqual({ kind: "free", remaining: 600, cycle: null });
  });

  test("zero minutes always blocks", () => {
    const status = siteStatus({ site: rule({ minutes: 0 }), session: session(), now: at(T0) });
    expect(status).toEqual({ kind: "blocked", reason: "always", until: null, cycle: null });
  });
});

describe("flushUsage", () => {
  test("writes the resolved cycle only for the active listed domain", () => {
    const usage = parseUsage(undefined).value;
    const flushed = flushUsage({ usage, domain: "youtube.com", periodMinutes: 60, session: session({ start: T0 }), now: at(T0 + 25_000) });
    expect(flushed.cycles["youtube.com"]).toEqual({ start: T0, used: 25 });
    expect(flushUsage({ usage, domain: "youtube.com", periodMinutes: 60, session: null, now: at(T0) })).toBe(usage);
  });

  test("parses valid and invalid storage", () => {
    expect(parseUsage({ cycles: { "youtube.com": { start: T0, used: 12 } } }).value).toEqual({ cycles: { "youtube.com": { start: T0, used: 12 } } });
    expect(parseUsage({ cycles: {} }).value).toEqual({ cycles: {} });
    expect(parseUsage({ cycles: { bad: { start: "x" } } }).issue).not.toBeNull();
    expect(parseUsage({ legacy: true }).value).toEqual({ cycles: {} });
  });
});

describe("config", () => {
  test("validates new rules", () => {
    expect(parseConfig(defaultConfig).value).toEqual(defaultConfig);
    expect(parseConfig({ sites: [rule()], warn: false }).value).toEqual({ sites: [rule()], warn: false });
    expect(parseConfig({ sites: [{ domain: "a.com", minutes: 60, periodMinutes: 60 }], warn: true }).issue).not.toBeNull();
    expect(parseConfig({ sites: [{ domain: "a.com", minutes: 10, periodMinutes: 45 }], warn: true }).issue).not.toBeNull();
    expect(PERIOD_OPTIONS).toContain(60);
    expect(newSiteRule("a.com")).toEqual({ domain: "a.com", minutes: 10, periodMinutes: DEFAULT_PERIOD });
  });

  test("migrates legacy daily quotas", () => {
    const legacy = {
      schedule: Array.from({ length: 7 }, () => "0".repeat(48)),
      sites: [
        { domain: "youtube.com", quotaMinutes: 30, followSchedule: true },
        { domain: "tiktok.com", quotaMinutes: 0, followSchedule: false },
        { domain: "x.com", quotaMinutes: null, followSchedule: true },
      ],
      escape: true,
      warn: true,
    };
    const parsed = parseConfig(legacy);
    expect(parsed.issue).toBeNull();
    expect(parsed.value).toEqual({
      sites: [
        { domain: "youtube.com", minutes: 30, periodMinutes: 1440 },
        { domain: "tiktok.com", minutes: 0, periodMinutes: 60 },
      ],
      warn: true,
    });
  });
});

