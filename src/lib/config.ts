import * as v from "valibot";
import { browser } from "wxt/browser";

export const PERIOD_OPTIONS = [30, 60, 120, 240, 480, 720, 1440] as const;
export const MAX_MINUTES = 1439;
export const DEFAULT_MINUTES = 10;
export const DEFAULT_PERIOD = 60;

export const SiteRule = v.pipe(
  v.object({
    domain: v.pipe(v.string(), v.minLength(1)),
    minutes: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_MINUTES)),
    periodMinutes: v.picklist([...PERIOD_OPTIONS]),
  }),
  v.check((site) => site.minutes < site.periodMinutes, "minutes must be less than periodMinutes"),
);

export const Config = v.object({
  sites: v.array(SiteRule),
  warn: v.boolean(),
});

export type SiteRule = v.InferOutput<typeof SiteRule>;
export type Config = v.InferOutput<typeof Config>;

const LegacySite = v.object({
  domain: v.pipe(v.string(), v.minLength(1)),
  quotaMinutes: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
  followSchedule: v.boolean(),
});

const LegacyConfig = v.object({
  schedule: v.pipe(v.array(v.pipe(v.string(), v.regex(/^[01]{48}$/))), v.length(7)),
  sites: v.array(LegacySite),
  escape: v.boolean(),
  warn: v.boolean(),
});

export const defaultConfig: Config = {
  sites: [],
  warn: true,
};

export function newSiteRule(domain: string): SiteRule {
  return { domain, minutes: DEFAULT_MINUTES, periodMinutes: DEFAULT_PERIOD };
}

export function validSiteRule(site: SiteRule) {
  return site.minutes >= 0 && site.minutes < site.periodMinutes;
}

export function clampMinutes(minutes: number, periodMinutes: number) {
  if (!Number.isFinite(minutes)) {
    return 0;
  }

  return Math.min(periodMinutes - 1, Math.max(0, Math.round(minutes)));
}

function migrateLegacy(raw: unknown): Config | null {
  const parsed = v.safeParse(LegacyConfig, raw);

  if (!parsed.success) {
    return null;
  }

  const sites: SiteRule[] = [];

  for (const site of parsed.output.sites) {
    if (site.quotaMinutes === null) {
      continue;
    }

    if (site.quotaMinutes === 0) {
      sites.push({ domain: site.domain, minutes: 0, periodMinutes: DEFAULT_PERIOD });
      continue;
    }

    sites.push({
      domain: site.domain,
      minutes: Math.min(MAX_MINUTES, site.quotaMinutes),
      periodMinutes: 1440,
    });
  }

  return { sites, warn: parsed.output.warn };
}

export function parseConfig(raw: unknown) {
  if (raw === undefined) {
    return { value: defaultConfig, issue: null };
  }

  const parsed = v.safeParse(Config, raw);

  if (parsed.success) {
    return { value: parsed.output, issue: null };
  }

  const legacy = migrateLegacy(raw);

  if (legacy) {
    return { value: legacy, issue: null };
  }

  return { value: defaultConfig, issue: v.summarize(parsed.issues) };
}

export async function saveConfig(config: Config) {
  const plain: Config = JSON.parse(JSON.stringify(config));

  await browser.storage.local.set({ config: plain });
}
