import { i18n } from "#i18n";
import { browser, type Browser } from "wxt/browser";

import { addTime, updateDay as writeDay } from "@/lib/history";
import { loadJournal, observe, saveJournal } from "@/lib/journal";
import { hostOf, matchSite, normalizeDomain, statusOf } from "@/lib/rules";
import { loadSnapshot, type Snapshot } from "@/lib/snapshot";
import { startOfDay } from "@/lib/time";
import { flushUsage, type Usage } from "@/lib/usage";

const IDLE_SECONDS = 60;
const WARN_MS = 60_000;

let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(task: () => Promise<T>) {
  const run = queue.then(task);

  queue = run.catch((error) => {
    console.error("lily:", error);
  });

  return run;
}

async function updateDay(input: Parameters<typeof writeDay>[0]) {
  await writeDay(input).catch((error: unknown) => {
    console.error("lily: histórico não gravado", error);
  });
}

function blockedPage(url: string) {
  return `${browser.runtime.getURL("/blocked.html")}?u=${encodeURIComponent(url)}`;
}

function blockedTarget(snapshot: Snapshot, url: string, now: Date) {
  const host = hostOf(url);

  if (!host) {
    return null;
  }

  const site = matchSite(snapshot.config.sites, host);

  if (!site) {
    return null;
  }

  const status = statusOf(snapshot, site, now);

  if (status.kind !== "blocked") {
    return null;
  }

  return { url: blockedPage(url), domain: site.domain, reason: status.reason };
}

function flush(snapshot: Snapshot, now: Date): Usage {
  const session = snapshot.session;

  if (!session?.listed) {
    return snapshot.usage;
  }

  const site = snapshot.config.sites.find((rule) => rule.domain === session.domain);

  if (!site) {
    return snapshot.usage;
  }

  return flushUsage({
    usage: snapshot.usage,
    domain: site.domain,
    periodMinutes: site.periodMinutes,
    session,
    now,
  });
}

async function activeTab() {
  const window = await browser.windows.getLastFocused({ populate: true });

  if (!window.focused) {
    return null;
  }

  return window.tabs?.find((tab) => tab.active) ?? null;
}

async function trackedDomain(snapshot: Snapshot, now: Date) {
  const tab = await activeTab();
  const host = tab?.url ? hostOf(tab.url) : null;

  if (!tab || !host) {
    return null;
  }

  const site = matchSite(snapshot.config.sites, host);

  if (site && statusOf(snapshot, site, now).kind === "blocked") {
    return null;
  }

  const idle = await browser.idle.queryState(IDLE_SECONDS);

  if (idle === "locked" || (idle === "idle" && !tab.audible)) {
    return null;
  }

  if (site) {
    return { domain: site.domain, listed: true };
  }

  const domain = normalizeDomain(host);

  return domain ? { domain, listed: false } : null;
}

async function redirectIfBlocked(snapshot: Snapshot, tab: Browser.tabs.Tab, now: Date) {
  if (tab.id === undefined || !tab.url || tab.discarded) {
    return;
  }

  const target = blockedTarget(snapshot, tab.url, now);

  if (!target) {
    return;
  }

  await browser.tabs.update(tab.id, { url: target.url });
}

async function sweep(snapshot: Snapshot, now: Date) {
  const tabs = await browser.tabs.query({ url: ["http://*/*", "https://*/*"] });

  await Promise.all(tabs.map((tab) => redirectIfBlocked(snapshot, tab, now)));
}

async function setAlarm(name: string, when: number | null, now: Date) {
  if (when === null || when <= now.getTime()) {
    await browser.alarms.clear(name);
    return;
  }

  await browser.alarms.create(name, { when });
}

function sessionLimit(snapshot: Snapshot, now: Date) {
  const session = snapshot.session;

  if (!session?.listed) {
    return null;
  }

  const site = snapshot.config.sites.find((rule) => rule.domain === session.domain);

  if (!site) {
    return null;
  }

  const status = statusOf(snapshot, site, now);

  if (status.kind !== "free") {
    return null;
  }

  return Math.round(now.getTime() + status.remaining * 1000);
}

async function scheduleAlarms(snapshot: Snapshot, now: Date) {
  const limit = sessionLimit(snapshot, now);
  const warn = limit === null || !snapshot.config.warn ? null : limit - WARN_MS;

  await Promise.all([setAlarm("limit", limit, now), setAlarm("warn", warn, now)]);
}

async function reconcile() {
  const now = new Date();
  const snapshot = await loadSnapshot(now);
  const usage = flush(snapshot, now);
  const settled: Snapshot = { ...snapshot, usage, session: null };
  const tracked = await trackedDomain(settled, now);
  const session = tracked ? { ...tracked, start: now.getTime() } : null;
  const previous = snapshot.session;

  await updateDay({
    now,
    change: (record) =>
      previous
        ? addTime(record, { ...previous, from: Math.max(previous.start, startOfDay(now).getTime()), to: now.getTime() })
        : record,
  });

  await Promise.all([
    browser.storage.local.set({ usage }),
    session ? browser.storage.session.set({ session }) : browser.storage.session.remove("session"),
  ]);

  const current: Snapshot = { ...settled, session };
  const journal = observe(await loadJournal(), current, now);

  if (journal) {
    await saveJournal(journal);
  }

  await sweep(current, now);
  await scheduleAlarms(current, now);
}

async function notifyBeforeBlock() {
  const now = new Date();
  const snapshot = await loadSnapshot(now);
  const session = snapshot.session;

  if (!session?.listed || !snapshot.config.warn) {
    return;
  }

  const site = snapshot.config.sites.find((rule) => rule.domain === session.domain);

  if (!site) {
    return;
  }

  const status = statusOf(snapshot, site, now);

  if (status.kind !== "free") {
    return;
  }

  await browser.notifications.create("lily-warn", {
    type: "basic",
    iconUrl: browser.runtime.getURL("/icon-96.png"),
    title: i18n.t("warningTitle", [site.domain]),
    message: i18n.t("warningLimit", [site.domain]),
  });
}

async function ensureTick() {
  const existing = await browser.alarms.get("tick");

  if (existing) {
    return;
  }

  await browser.alarms.create("tick", { periodInMinutes: 1 });
}

function requestReconcile() {
  void serialized(reconcile);
}

export default defineBackground({
  type: "module",
  main() {
    browser.idle.setDetectionInterval(IDLE_SECONDS);
    void ensureTick();

    browser.runtime.onStartup.addListener(requestReconcile);
    browser.runtime.onInstalled.addListener(requestReconcile);
    browser.tabs.onActivated.addListener(requestReconcile);
    browser.windows.onFocusChanged.addListener(requestReconcile);
    browser.idle.onStateChanged.addListener(requestReconcile);

    browser.tabs.onUpdated.addListener((_tabId, change) => {
      if (change.url === undefined && change.audible === undefined) {
        return;
      }

      requestReconcile();
    });

    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || (!changes.config && !changes.usage)) {
        return;
      }

      requestReconcile();
    });

    browser.alarms.onAlarm.addListener((alarm) => {
      void serialized(async () => {
        if (alarm.name === "warn") {
          await notifyBeforeBlock();
        }

        await reconcile();
      });
    });

    browser.webNavigation.onBeforeNavigate.addListener((details) => {
      if (details.frameId !== 0) {
        return;
      }

      void serialized(async () => {
        const now = new Date();
        const snapshot = await loadSnapshot(now);
        const target = blockedTarget(snapshot, details.url, now);

        if (!target) {
          return;
        }

        await browser.tabs.update(details.tabId, { url: target.url });
        await updateDay({
          now,
          change: (record) => ({
            ...record,
            tries: [...record.tries, { domain: target.domain, at: now.getTime(), reason: target.reason }],
          }),
        });
      });
    });

    requestReconcile();
  },
});
