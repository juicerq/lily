import type { SiteRule } from "@/lib/config";
import { statusOf, type SiteStatus } from "@/lib/rules";
import type { Snapshot } from "@/lib/snapshot";

export interface SiteRow {
  site: SiteRule;
  status: SiteStatus;
}

function urgency(row: SiteRow) {
  if (row.status.kind === "blocked") {
    return -1;
  }

  return row.status.remaining;
}

export function siteRows(snapshot: Snapshot, now: Date): SiteRow[] {
  const rows = snapshot.config.sites.map((site) => ({
    site,
    status: statusOf(snapshot, site, now),
  }));

  return rows.sort((a, b) => urgency(a) - urgency(b));
}
