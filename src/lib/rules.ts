import type { SiteRule } from "@/lib/config";
import type { Snapshot } from "@/lib/snapshot";
import { resolveCycle, type Cycle, type Session } from "@/lib/usage";

export type BlockReason = "always" | "limit";

export interface ActiveCycle {
  start: number;
  endsAt: number;
}

export type SiteStatus =
  | { kind: "free"; remaining: number; cycle: ActiveCycle | null }
  | { kind: "blocked"; reason: BlockReason; until: number | null; cycle: ActiveCycle | null };

export function siteStatus(input: {
  site: SiteRule;
  cycle?: Cycle;
  session: Session | null;
  now: Date;
}): SiteStatus {
  const { site, now } = input;

  if (site.minutes <= 0) {
    return { kind: "blocked", reason: "always", until: null, cycle: null };
  }

  const cycle = resolveCycle({
    cycle: input.cycle,
    domain: site.domain,
    periodMinutes: site.periodMinutes,
    session: input.session,
    now,
  });
  const limit = site.minutes * 60;

  if (!cycle) {
    return { kind: "free", remaining: limit, cycle: null };
  }

  const active: ActiveCycle = { start: cycle.start, endsAt: cycle.endsAt };
  const remaining = Math.max(0, limit - cycle.used);

  if (remaining <= 0) {
    return { kind: "blocked", reason: "limit", until: cycle.endsAt, cycle: active };
  }

  return { kind: "free", remaining, cycle: active };
}

export function statusOf(snapshot: Snapshot, site: SiteRule, now: Date) {
  return siteStatus({
    site,
    cycle: snapshot.usage.cycles[site.domain],
    session: snapshot.session,
    now,
  });
}

export function hostOf(url: string) {
  if (!URL.canParse(url)) {
    return null;
  }

  const parsed = new URL(url);

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  return parsed.hostname.toLowerCase();
}

export function matchSite(sites: SiteRule[], host: string) {
  const matches = sites.filter((site) => host === site.domain || host.endsWith(`.${site.domain}`));

  return matches.sort((a, b) => b.domain.length - a.domain.length).at(0);
}

export function normalizeDomain(input: string) {
  const trimmed = input.trim().toLowerCase();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  const host = hostOf(withScheme)?.replace(/^www\./, "");

  if (!host?.includes(".")) {
    return null;
  }

  return host;
}
