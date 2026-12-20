import { WEEKDAYS } from "@/lib/format";
import type { Journal } from "@/lib/journal";
import { statusOf } from "@/lib/rules";
import type { Snapshot } from "@/lib/snapshot";
import { dayKey, localIso, slotOf, weekday } from "@/lib/time";

export interface AlarmInfo {
  name: string;
  scheduledTime: number;
  periodInMinutes?: number;
}

function stamp(timestamp: number | null) {
  return timestamp === null ? null : localIso(timestamp);
}

export function clockInfo(now: Date) {
  return {
    local: localIso(now.getTime()),
    utc: now.toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offsetMinutes: -now.getTimezoneOffset(),
    day: dayKey(now),
    weekday: WEEKDAYS[weekday(now)] ?? "",
    slot: slotOf(now),
  };
}

export function diagnose(input: { snapshot: Snapshot; journal: Journal; alarms: AlarmInfo[]; version: string; now: Date }) {
  const { snapshot, now } = input;

  return {
    version: input.version,
    clock: clockInfo(now),
    cycles: Object.fromEntries(
      Object.entries(snapshot.usage.cycles).map(([domain, cycle]) => [
        domain,
        { start: localIso(cycle.start), usedSeconds: Math.round(cycle.used) },
      ]),
    ),
    session: snapshot.session && { domain: snapshot.session.domain, listed: snapshot.session.listed, start: localIso(snapshot.session.start) },
    sites: snapshot.config.sites.map((site) => {
      const status = statusOf(snapshot, site, now);

      return {
        ...site,
        status:
          status.kind === "blocked"
            ? { kind: status.kind, reason: status.reason, until: stamp(status.until), cycleEndsAt: stamp(status.cycle?.endsAt ?? null) }
            : { kind: status.kind, remainingSeconds: Math.round(status.remaining), cycleEndsAt: stamp(status.cycle?.endsAt ?? null) },
      };
    }),
    alarms: input.alarms.map((alarm) => ({ ...alarm, scheduledTime: localIso(alarm.scheduledTime) })),
    issues: snapshot.issues,
    journal: input.journal.entries.map((entry) => ({
      ...entry,
      at: localIso(entry.at),
      ...("until" in entry && { until: stamp(entry.until) }),
    })),
  };
}
