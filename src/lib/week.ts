import type { Config, SiteRule } from "@/lib/config";
import type { DayRecord } from "@/lib/history";
import { matchSite } from "@/lib/rules";
import { SLOTS_PER_DAY, slotOf } from "@/lib/time";

export interface SiteWeek {
  domain: string;
  rule: SiteRule | null;
  days: number[];
  tries: number[];
  total: number;
}

export interface WeekSummary {
  days: (DayRecord | null)[];
  sites: SiteWeek[];
  total: number;
  tries: number;
}

const PEAK_SLOTS = 4;
const WORKDAYS = [0, 1, 2, 3, 4];

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function domainsOf(days: (DayRecord | null)[], config: Config) {
  const recorded = days.flatMap((record) => {
    if (!record) {
      return [];
    }

    return [...Object.keys(record.slots), ...record.tries.map((entry) => entry.domain)];
  });

  return [...new Set([...config.sites.map((site) => site.domain), ...recorded])];
}

function siteWeek(days: (DayRecord | null)[], config: Config, domain: string): SiteWeek {
  const rule = config.sites.find((site) => site.domain === domain) ?? null;
  const perDay = days.map((record) => {
    const slots = record?.slots[domain] ?? [];

    return {
      seconds: sum(slots),
      tries: record?.tries.filter((entry) => entry.domain === domain).length ?? 0,
    };
  });
  const seconds = perDay.map((day) => day.seconds);

  return {
    domain,
    rule,
    days: seconds,
    tries: perDay.map((day) => day.tries),
    total: sum(seconds),
  };
}

export function summarize(days: (DayRecord | null)[], config: Config): WeekSummary {
  const sites = domainsOf(days, config)
    .map((domain) => siteWeek(days, config, domain))
    .sort((a, b) => b.total - a.total || sum(b.tries) - sum(a.tries));

  return {
    days,
    sites,
    total: sum(sites.map((site) => site.total)),
    tries: sum(sites.map((site) => sum(site.tries))),
  };
}

export function slotSeconds(record: DayRecord | null, slot: number, domain: string | null) {
  if (!record) {
    return 0;
  }

  if (domain !== null) {
    return record.slots[domain]?.[slot] ?? 0;
  }

  return sum(Object.values(record.slots).map((slots) => slots[slot] ?? 0));
}

export function slotTries(record: DayRecord | null, slot: number, domain: string | null) {
  return (record?.tries ?? []).filter((entry) => slotOf(new Date(entry.at)) === slot && (domain === null || entry.domain === domain));
}

export function busiest(week: WeekSummary) {
  const windows = Array.from({ length: SLOTS_PER_DAY - PEAK_SLOTS + 1 }, (_, from) => {
    let seconds = 0;

    for (let day = 0; day < WORKDAYS.length; day++) {
      for (let offset = 0; offset < PEAK_SLOTS; offset++) {
        const slot = from + offset;
        seconds += slotSeconds(week.days[day] ?? null, slot, null);
      }
    }

    return { from, seconds };
  });
  const best = windows.sort((a, b) => b.seconds - a.seconds).at(0);

  if (!best || best.seconds < 30 * 60) {
    return null;
  }

  return { from: best.from, to: best.from + PEAK_SLOTS, seconds: best.seconds };
}

export function triesPeak(week: WeekSummary) {
  const site = week.sites.toSorted((a, b) => sum(b.tries) - sum(a.tries)).at(0);
  const count = site ? sum(site.tries) : 0;

  if (!site || count < 3) {
    return null;
  }

  const hours = Array.from({ length: 24 }, () => 0);

  for (const record of week.days) {
    for (const entry of record?.tries ?? []) {
      if (entry.domain === site.domain) {
        const hour = new Date(entry.at).getHours();

        hours[hour] = (hours[hour] ?? 0) + 1;
      }
    }
  }

  const peak = Math.max(...hours);

  return { domain: site.domain, count, hour: hours.indexOf(peak) };
}

export function outside(days: (DayRecord | null)[], config: Config, limit: number) {
  const totals = new Map<string, number>();

  for (const record of days) {
    for (const [host, seconds] of Object.entries(record?.other ?? {})) {
      totals.set(host, (totals.get(host) ?? 0) + seconds);
    }
  }

  return [...totals]
    .filter(([host, seconds]) => seconds >= 60 && !matchSite(config.sites, host))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([domain, seconds]) => ({ domain, seconds }));
}
