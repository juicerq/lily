<script lang="ts">
  import { i18n } from "#i18n";
  import { untrack } from "svelte";
  import { browser } from "wxt/browser";

  import BudgetRing from "@/components/BudgetRing.svelte";
  import Logo from "@/components/Logo.svelte";
  import { DEFAULT_PERIOD, newSiteRule, saveConfig } from "@/lib/config";
  import { formatClock, formatDuration, formatMinutes, formatRule, ringDots } from "@/lib/format";
  import { dayKey } from "@/lib/time";
  import { listedTotal, loadDays } from "@/lib/history";
  import { hostOf, matchSite, normalizeDomain } from "@/lib/rules";
  import { siteRows, type SiteRow } from "@/lib/rows";
  import { formatPeriod } from "@/lib/format";
  import { loadSnapshot, type Snapshot } from "@/lib/snapshot";

  let { initial, tabUrl }: { initial: Snapshot; tabUrl: string | null } = $props();

  let snapshot = $state(untrack(() => initial));
  let now = $state(new Date());
  let todaySeconds = $state(0);

  const host = $derived(tabUrl ? hostOf(tabUrl) : null);
  const rows = $derived(siteRows(snapshot, now));
  const currentSite = $derived(host ? matchSite(snapshot.config.sites, host) : undefined);
  const current = $derived(rows.find((row) => row.site.domain === currentSite?.domain));
  const candidate = $derived(host ? normalizeDomain(host) : null);
  const others = $derived(current ? rows.filter((row) => row.site.domain !== current.site.domain) : rows);
  const defaultRule = $derived(formatRule(newSiteRule("").minutes, DEFAULT_PERIOD));

  const hero = $derived.by(() => {
    if (!current) {
      return null;
    }

    const { site, status } = current;

    if (status.kind === "blocked") {
      if (status.reason === "always") {
        return { big: "0m", label: i18n.t("alwaysBlockedLower"), note: i18n.t("alwaysBlockedNote"), ratio: 0, blocked: true };
      }

      return {
        big: formatDuration(((status.until ?? now.getTime()) - now.getTime()) / 1000),
        label: i18n.t("untilNewCycle"),
        note: i18n.t("newCycleAt", [formatClock(status.until ?? now.getTime(), now)]),
        ratio: 0,
        blocked: true,
      };
    }

    return {
      big: formatDuration(status.remaining),
      label: status.cycle ? i18n.t("leftInCycle") : i18n.t("availableNow"),
      note: status.cycle ? i18n.t("cycleUntil", [formatClock(status.cycle.endsAt, now)]) : i18n.t("startsOnUse"),
      ratio: (site.minutes * 60 > 0 ? status.remaining / (site.minutes * 60) : 0),
      blocked: false,
    };
  });

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date();
    }, 1000);

    return () => clearInterval(timer);
  });

  $effect(() => {
    void refreshToday();

    const reload = async (changes: Record<string, unknown>) => {
      snapshot = await loadSnapshot(new Date());

      if (Object.keys(changes).some((key) => key.startsWith("day:"))) {
        await refreshToday();
      }
    };

    browser.storage.onChanged.addListener(reload);

    return () => browser.storage.onChanged.removeListener(reload);
  });

  async function refreshToday() {
    const [record] = await loadDays([dayKey(new Date())]);
    todaySeconds = listedTotal(record ?? null);
  }

  function rowValue(row: SiteRow) {
    const { status } = row;

    if (status.kind === "blocked") {
      return status.reason === "always" ? i18n.t("alwaysBlockedLower") : i18n.t("backAt", [formatClock(status.until ?? now.getTime(), now)]);
    }

    return i18n.t("freeLeft", [formatDuration(status.remaining)]);
  }

  async function addCurrent() {
    if (!candidate) {
      return;
    }

    snapshot.config.sites.push(newSiteRule(candidate));
    await saveConfig(snapshot.config);
  }

  async function openOptions() {
    await browser.runtime.openOptionsPage();
    window.close();
  }

  async function openWeek() {
    await browser.tabs.create({ url: browser.runtime.getURL("/week.html") });
    window.close();
  }
</script>

<main>
  <header>
    <Logo />
    <span class="today"><span>{i18n.t("today")}</span> <b class="doto">{formatDuration(todaySeconds)}</b></span>
  </header>

  {#if current && hero}
    {@const { site, status } = current}
    <section class="hero" class:blocked={hero.blocked}>
      <div class="hero-top">
        <span class="domain">{site.domain}</span>
        <span class="state" class:blocked={hero.blocked}>
          <i class="state-dot" aria-hidden="true"></i>{hero.blocked ? i18n.t("stateBlocked") : i18n.t("stateAvailable")}
        </span>
      </div>

      <div class="hero-main">
        <div class="metric">
          <span class="num doto" class:compact={hero.big.length > 5}>{hero.big}</span>
          <span class="metric-label">{hero.label}</span>
        </div>
        <BudgetRing
          value={hero.ratio}
          size={108}
          dots={ringDots(site.minutes)}
          label={status.kind === "free"
            ? i18n.t("ringRemaining", [formatDuration(status.remaining), formatMinutes(site.minutes)])
            : i18n.t("ringBlocked")}
        />
      </div>

      <div class="hero-foot">
        <span class="rule">{formatRule(site.minutes, site.periodMinutes)}</span>
        <span class="cycle-note">{hero.note}</span>
      </div>
    </section>
  {:else if candidate}
    <section class="add-card">
      <div>
        <div class="label">{i18n.t("noRuleYet")}</div>
        <div class="add-domain">{candidate}</div>
      </div>
      <p>{i18n.t("addSiteDesc", [defaultRule])}</p>
      <button class="pill pill-primary add-button" onclick={addCurrent}>
        <span aria-hidden="true">+</span>{i18n.t("addCurrent", [defaultRule])}
      </button>
    </section>
  {/if}

  {#if others.length}
    <div class="section-head">
      <span class="label">{current ? i18n.t("otherSites") : i18n.t("yourSites")}</span>
    </div>

    <ul>
      {#each others as row (row.site.domain)}
        {@const blocked = row.status.kind === "blocked"}
        <li class:blocked>
          <span class="row-name">{row.site.domain}</span>
          {#if row.site.minutes > 0}<span class="row-rule">{formatRule(row.site.minutes, row.site.periodMinutes)}</span>{/if}
          <span class="row-status">
            {rowValue(row)}
          </span>
        </li>
      {/each}
    </ul>
  {:else if !current && !candidate}
    <section class="empty-card">
      <div class="empty-mark" aria-hidden="true">10<span>min</span></div>
      <p class="empty-title">{i18n.t("emptyPopupTitle")}</p>
      <p class="empty-text">{i18n.t("emptyPopup")}</p>
      <button class="pill pill-primary" onclick={openOptions}>{i18n.t("openSettings")}</button>
    </section>
  {/if}

  {#if rows.length === 0 && candidate}
    <p class="first-note">{i18n.t("firstSiteNote", [formatPeriod(DEFAULT_PERIOD)])}</p>
  {/if}

  <footer>
    <button onclick={openWeek}>{i18n.t("week")}</button>
    <button onclick={openOptions}>{i18n.t("settings")}</button>
  </footer>
</main>

<style>
  :global(body) {
    width: 360px;
    background: var(--bg);
  }

  main {
    padding: 18px 18px 14px;
    display: flex;
    flex-direction: column;
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 2px 16px;
  }

  .today {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
    color: var(--mute);
  }

  .today b {
    font-size: 17px;
    color: var(--fg);
  }

  .hero {
    position: relative;
    overflow: hidden;
    border-radius: 24px;
    padding: 18px 18px 16px;
    background:
      radial-gradient(120% 90% at 100% 0%, #1c1c1c 0%, transparent 55%),
      linear-gradient(165deg, #111111 0%, #0b0b0b 100%);
    box-shadow:
      inset 0 0 0 1px #272727,
      inset 0 1px 0 #303030;
  }

  .hero.blocked {
    background:
      radial-gradient(120% 90% at 100% 0%, #151515 0%, transparent 55%),
      linear-gradient(165deg, #0d0d0d 0%, #080808 100%);
  }

  .hero-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }

  .domain {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  .state {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 11px 4px 10px;
    border-radius: 99px;
    box-shadow: inset 0 0 0 1px #333333;
    font-size: 12px;
    line-height: 1.3;
    color: var(--soft);
  }

  .state-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--fg);
    box-shadow: 0 0 0 3px rgba(244, 244, 240, 0.12);
  }

  .state.blocked {
    background: var(--fg);
    color: var(--ink);
    box-shadow: none;
  }

  .state.blocked .state-dot {
    background: var(--ink);
    box-shadow: none;
  }

  .hero-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    margin: 22px 0 20px;
  }

  .metric {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .num {
    display: block;
    font-size: 88px;
    line-height: 0.82;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .num.compact {
    font-size: 42px;
    line-height: 1.3;

  }

  .metric-label {
    font-size: 12px;
    line-height: 1.4;
    color: var(--soft);
  }

  .hero-foot {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid #232323;
    font-size: 12px;
    line-height: 1.4;
  }

  .rule {
    color: var(--soft);
  }

  .cycle-note {
    color: var(--mute);
    text-align: right;
  }

  .add-card,
  .empty-card {
    border-radius: 24px;
    padding: 18px;
    background: var(--panel);
    box-shadow: inset 0 0 0 1px var(--line);
  }

  .add-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .add-domain {
    margin-top: 5px;
    font-size: 16px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .add-card p {
    margin: 0;
    font-size: 12px;
    line-height: 1.55;
    color: var(--soft);
  }

  .add-button {
    width: 100%;
    margin-top: 2px;
  }

  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 20px 2px 5px;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 14px;
    row-gap: 3px;
    padding: 12px 2px;
    border-top: 1px solid var(--line);
  }

  li:first-child {
    border-top: 0;
  }

  .row-name {
    grid-column: 1;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .row-rule {
    grid-column: 1;
    font-size: 12px;
    line-height: 1.4;
    color: var(--mute);
  }

  .row-status {
    grid-column: 2;
    grid-row: 1 / span 2;
    font-size: 12px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  li:not(:has(.row-rule)) .row-status {
    grid-row: 1;
  }

  .blocked .row-status {
    padding: 4px 11px;
    border-radius: 99px;
    background: var(--fg);
    color: var(--ink);
    font-weight: 700;
  }

  .empty-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 22px 20px 20px;
  }

  .empty-mark {
    font-family: "Doto", monospace;
    font-weight: 900;
    font-size: 48px;
    line-height: 0.9;
    letter-spacing: -0.01em;
  }

  .empty-mark span {
    font-size: 22px;
    margin-left: 3px;
  }

  .empty-title {
    margin: 8px 0 0;
    font-size: 14px;
    font-weight: 700;
  }

  .empty-text {
    margin: 0 0 8px;
    font-size: 12px;
    line-height: 1.55;
    color: var(--soft);
  }

  .first-note {
    margin: 14px 2px 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--mute);
  }

  footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 10px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }

  footer button {
    padding: 8px 2px;
    font-size: 12px;
    color: var(--soft);
    transition: color 0.16s;
  }

  footer button:hover {
    color: var(--fg);
  }
</style>
