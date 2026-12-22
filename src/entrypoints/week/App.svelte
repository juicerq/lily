<script lang="ts">
  import { i18n } from "#i18n";
  import { untrack } from "svelte";
  import { browser } from "wxt/browser";

  import DayDots from "@/components/DayDots.svelte";
  import HourMap from "@/components/HourMap.svelte";
  import SiteTable from "@/components/SiteTable.svelte";
  import TopNav from "@/components/TopNav.svelte";
  import { newSiteRule, saveConfig } from "@/lib/config";
  import { formatDay, formatDuration, formatWeek, formatWeekdayLong } from "@/lib/format";
  import { HISTORY_DAYS, loadDays, type DayRecord } from "@/lib/history";
  import { RECEIPT_SIZE, drawReceipt } from "@/lib/receipt";
  import { loadSnapshot, type Snapshot } from "@/lib/snapshot";
  import { addDays, dayKey, mondayOf, slotLabel, weekday } from "@/lib/time";
  import { busiest, dayTotals, dotMinutes, heaviestDay, outside, summarize, type WeekSummary } from "@/lib/week";

  let { initial }: { initial: Snapshot } = $props();

  const OLDEST = -Math.floor(HISTORY_DAYS / 7) + 1;

  let snapshot = $state(untrack(() => initial));
  let offset = $state(0);
  let days = $state<(DayRecord | null)[]>([]);
  let previousDays = $state<(DayRecord | null)[]>([]);
  let filter = $state<string | null>(null);
  let receipt = $state<{ url: string; blob: Blob; name: string } | null>(null);
  let copyState = $state(i18n.t("copyImage"));
  let loading = 0;
  let rendering = 0;

  const config = $derived(snapshot.config);
  const today = new Date();
  const monday = $derived(addDays(mondayOf(today), offset * 7));
  const current = $derived(offset === 0);
  const elapsed = $derived(current ? weekday(today) + 1 : 7);
  const label = $derived(formatWeek(monday));
  const week = $derived(summarize(days, config));
  const previous = $derived(summarize(previousDays.map((record, day) => (day < elapsed ? record : null)), config));
  const recorded = $derived(days.some((record) => record !== null));
  const previousRecorded = $derived(previousDays.some((record) => record !== null));
  const peak = $derived(busiest(week));
  const others = $derived(outside(days, config, 3));
  const totals = $derived(dayTotals(week.sites));
  const heaviest = $derived(heaviestDay(totals));
  const leader = $derived(filter ? week.sites.find((site) => site.domain === filter) : week.sites.at(0));

  const titles = $derived.by(() => {
    if (filter) {
      return { days: i18n.t("siteByDay", [filter]), hours: i18n.t("siteByHour", [filter]) };
    }

    return {
      days: heaviest === null ? i18n.t("dayByDay") : i18n.t("heaviestDay", [formatWeekdayLong(addDays(monday, heaviest))]),
      hours: peak ? i18n.t("peakTitle", [slotLabel(peak.from), slotLabel(peak.to)]) : i18n.t("hourByHour"),
    };
  });

  const shareTitle = $derived(
    leader && leader.total > 0
      ? i18n.t("siteShare", [leader.domain, Math.round((leader.total / week.total) * 100)])
      : i18n.t("usageBySite"),
  );

  const change = $derived.by(() => {
    const diff = week.total - previous.total;

    return previousRecorded && Math.abs(diff) >= 60 ? i18n.t("versus", [`${diff < 0 ? "−" : "+"}${formatDuration(Math.abs(diff))}`]) : null;
  });

  $effect(() => {
    void load(monday);
  });

  $effect(() => {
    const reload = async (changes: Record<string, unknown>) => {
      if ("config" in changes) {
        snapshot = await loadSnapshot(new Date());
      }

      if (Object.keys(changes).some((key) => key.startsWith("day:"))) {
        await load(monday);
      }
    };

    browser.storage.onChanged.addListener(reload);

    return () => browser.storage.onChanged.removeListener(reload);
  });

  $effect(() => {
    if (!recorded) {
      receipt = null;
      return;
    }

    void render({
      week,
      label: current ? i18n.t("partialWeek", [label]) : label,
      previousTotal: previousRecorded ? previous.total : null,
      name: `lily-${dayKey(monday)}.png`,
    });
  });

  async function load(from: Date) {
    const ticket = ++loading;
    const keys = Array.from({ length: 14 }, (_, index) => dayKey(addDays(from, index - 7)));
    const records = await loadDays(keys);

    if (ticket !== loading) {
      return;
    }

    previousDays = records.slice(0, 7);
    days = records.slice(7);
  }

  async function render(input: { week: WeekSummary; label: string; previousTotal: number | null; name: string }) {
    const ticket = ++rendering;
    const canvas = document.createElement("canvas");

    await drawReceipt(canvas, {
      week: input.week,
      label: input.label,
      previousTotal: input.previousTotal,
      issued: formatDay(new Date()),
    });

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

    if (!blob) {
      throw new Error("lily: canvas não gerou o png");
    }

    if (ticket !== rendering) {
      return;
    }

    if (receipt) {
      URL.revokeObjectURL(receipt.url);
    }

    receipt = { url: URL.createObjectURL(blob), blob, name: input.name };
  }

  async function copyReceipt() {
    if (!receipt) {
      return;
    }

    const result = await navigator.clipboard.write([new ClipboardItem({ "image/png": receipt.blob })]).then(
      () => i18n.t("imageCopied"),
      (error: unknown) => {
        console.error("lily:", error);
        return i18n.t("copyImageError");
      },
    );

    copyState = result;
    setTimeout(() => {
      copyState = i18n.t("copyImage");
    }, 2000);
  }

  function toggleFilter(domain: string) {
    filter = filter === domain ? null : domain;
  }

  async function addSite(domain: string) {
    if (snapshot.config.sites.some((site) => site.domain === domain)) {
      return;
    }

    snapshot.config.sites.push(newSiteRule(domain));
    await saveConfig(snapshot.config);
  }
</script>

<main>
  <TopNav page="week" />

  <div class="title">
    <h1 class="doto">{i18n.t("week")}</h1>
    <div class="nav">
      <button aria-label={i18n.t("previousWeek")} disabled={offset <= OLDEST} onclick={() => (offset -= 1)}>‹</button>
      <span>{current ? i18n.t("partialWeek", [label]) : label}</span>
      <button aria-label={i18n.t("nextWeek")} disabled={current} onclick={() => (offset += 1)}>›</button>
    </div>
  </div>

  {#if !recorded}
    <section class="card">
      <p class="empty">{i18n.t("emptyWeek")}</p>
    </section>
  {:else}
    <section class="card">
      <div class="totals">
        <div>
          <span class="num doto">{formatDuration(week.total)}</span>
          <p>
            {#if change}<b>{change}</b>{/if}
            <span>{i18n.t("dailyAverage", [formatDuration(week.total / elapsed)])}</span>
          </p>
        </div>
        <div class="side">
          <span class="num small doto">{week.tries}</span>
          <p><span><i class="ring"></i> {i18n.t("blockedAttempts")}</span></p>
        </div>
      </div>

      <div class="head">
        <h2>{titles.days}</h2>
        <span class="hint"><i class="unit"></i>{i18n.t("dotUnit", [formatDuration(dotMinutes(totals) * 60)])}</span>
      </div>
      <DayDots sites={week.sites} {filter} {monday} {elapsed} today={current ? weekday(today) : null} />
    </section>

    <section class="card">
      <div class="head">
        <h2>{shareTitle}</h2>
        {#if filter}
          <button class="clear" onclick={() => (filter = null)}>{i18n.t("showAll")}</button>
        {:else}
          <span class="hint">{i18n.t("filterHint")}</span>
        {/if}
      </div>
      <SiteTable sites={week.sites} previous={previousRecorded ? previous.sites : null} {filter} {monday} {elapsed} ontoggle={toggleFilter} />
      <p class="key">
        <span><i class="swatch"></i>{i18n.t("biggestDay")}</span>
        <span><i class="ring"></i>{i18n.t("attemptLegend")}</span>
      </p>
    </section>

    <section class="card">
      <div class="head">
        <h2>{titles.hours}</h2>
        {#if filter}
          <button class="clear" onclick={() => (filter = null)}>{i18n.t("showAll")}</button>
        {/if}
      </div>
      {#if peak && !filter}<p class="sub">{i18n.t("peakHelp", [formatDuration(peak.seconds)])}</p>{/if}
      <HourMap {days} sites={week.sites} {filter} peak={filter ? null : peak} {elapsed} />
    </section>

    <div class="pair" class:single={!others.length}>
      {#if others.length}
        <section class="card">
          <h2>{i18n.t("outsideList")}</h2>
          <p class="sub">{i18n.t("mostTime")}</p>
          <ul class="others">
            {#each others as other (other.domain)}
              <li>
                <span><b>{other.domain}</b>{formatDuration(other.seconds)}</span>
                <button class="add" onclick={() => addSite(other.domain)}>{i18n.t("addToList")}</button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <section class="card">
        <h2>{i18n.t("receipt")}</h2>
        <div class="receipt">
          {#if receipt}
            <img src={receipt.url} alt={i18n.t("receiptAlt", [label])} width="112" height="140" />
          {:else}
            <div class="placeholder"></div>
          {/if}
          <div>
            <p class="sub">{i18n.t("receiptHelp")}</p>
          </div>
        </div>
        <div class="buttons">
          <a class="act" class:disabled={!receipt} href={receipt?.url} download={receipt?.name}>{i18n.t("downloadPng")}</a>
          <button class="act ghost" disabled={!receipt} onclick={copyReceipt}>{copyState}</button>
        </div>
      </section>
    </div>
  {/if}
</main>

<style>
  main {
    max-width: 880px;
    margin: 0 auto;
    padding: 28px 24px 56px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .title {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 16px;
    padding: 12px 2px 6px;
  }

  h1 {
    margin: 0;
    font-size: 44px;
    line-height: 1;
  }

  h2 {
    margin: 0;
    font-size: 17px;
    line-height: 1.35;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 12px;
    color: var(--soft);
  }

  .nav button {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    font-size: 15px;
    color: var(--soft);
    box-shadow: inset 0 0 0 1px var(--dim);
    transition:
      color 0.14s,
      background-color 0.14s;
  }

  .nav button:hover:not(:disabled) {
    color: var(--ink);
    background: var(--fg);
  }

  .nav button:disabled {
    opacity: 0.35;
  }

  .card {
    min-width: 0;
    background: var(--panel);
    border-radius: 24px;
    padding: 24px;
    box-shadow: inset 0 0 0 1px var(--line);
  }

  .empty {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--mute);
  }

  .totals {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 28px;
    padding-bottom: 24px;
    margin-bottom: 22px;
    border-bottom: 1px solid var(--line);
  }

  .num {
    display: block;
    font-size: clamp(56px, 12.5vw, 92px);
    line-height: 0.82;
    letter-spacing: -0.03em;
    white-space: nowrap;
  }

  .num.small {
    font-size: clamp(40px, 7.5vw, 54px);
  }

  .totals p {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 18px;
    margin: 16px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--mute);
  }

  .totals b {
    color: var(--fg);
  }

  .side {
    text-align: right;
  }

  .side p {
    justify-content: flex-end;
  }

  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 18px;
  }

  .hint {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--mute);
  }

  .unit {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--half);
  }

  .sub {
    margin: 5px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--mute);
  }

  .clear {
    flex: none;
    margin: -5px 0;
    padding: 5px 13px;
    border-radius: 99px;
    background: var(--fg);
    color: var(--ink);
    font-size: 12px;
    font-weight: 700;
  }

  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 22px;
    margin: 12px 0 0;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-size: 12px;
    color: var(--mute);
  }

  .key span {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .swatch {
    width: 18px;
    height: 13px;
    border-radius: 4px;
    background: var(--fg);
  }

  .ring {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--soft);
  }

  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .pair.single {
    grid-template-columns: 1fr;
  }

  .others {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
  }

  .others li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
    padding: 11px 0;
    border-top: 1px solid var(--line);
    font-size: 12px;
    line-height: 1.5;
    color: var(--soft);
  }

  .others b {
    display: block;
    font-size: 13px;
    letter-spacing: -0.03em;
    color: var(--fg);
    overflow-wrap: anywhere;
  }

  .add,
  .act {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    height: 34px;
    padding: 0 12px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 700;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition:
      color 0.14s,
      background-color 0.14s,
      transform 0.16s var(--ease);
  }

  .add,
  .act.ghost {
    color: var(--fg);
    box-shadow: inset 0 0 0 1px #3a3a3a;
  }

  .add:hover {
    color: var(--ink);
    background: var(--fg);
  }

  .act {
    background: var(--fg);
    color: var(--ink);
  }

  .act:hover {
    background: #ffffff;
  }

  .act:active {
    transform: scale(0.98);
  }

  .act.ghost {
    background: none;
  }

  .act.ghost:hover {
    background: var(--raised);
  }

  .act.disabled,
  .act:disabled {
    opacity: 0.4;
    pointer-events: none;
  }

  .receipt {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
    margin-top: 14px;
  }

  .receipt .sub {
    margin: 0;
  }

  .receipt img,
  .placeholder {
    display: block;
    width: 112px;
    height: 140px;
    border-radius: 10px;
    background: #080808;
    box-shadow: 0 0 0 1px var(--dim);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }

  @media (max-width: 640px) {
    main {
      padding: 20px 14px 44px;
    }

    .card {
      padding: 18px;
      border-radius: 20px;
    }

    .totals {
      flex-direction: column;
      align-items: flex-start;
    }

    .side {
      text-align: left;
    }

    .head {
      flex-wrap: wrap;
      gap: 6px 18px;
      margin-bottom: 14px;
    }

    .pair {
      grid-template-columns: 1fr;
    }
  }
</style>
