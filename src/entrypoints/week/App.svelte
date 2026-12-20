<script lang="ts">
  import { i18n } from "#i18n";
  import { untrack } from "svelte";
  import { browser } from "wxt/browser";

  import Logo from "@/components/Logo.svelte";
  import { newSiteRule, saveConfig } from "@/lib/config";
  import { WEEKDAYS, formatDay, formatDuration, formatRule, formatWeek } from "@/lib/format";
  import { HISTORY_DAYS, loadDays, type DayRecord } from "@/lib/history";
  import { RECEIPT_SIZE, drawReceipt } from "@/lib/receipt";
  import { loadSnapshot, type Snapshot } from "@/lib/snapshot";
  import { SLOTS_PER_DAY, addDays, dayKey, mondayOf, slotLabel, weekday } from "@/lib/time";
  import {
    busiest,
    outside,
    slotSeconds,
    slotTries,
    summarize,
    triesPeak,
    type SiteWeek,
    type WeekSummary,
  } from "@/lib/week";

  let { initial }: { initial: Snapshot } = $props();

  const HOURS = ["00", "03", "06", "09", "12", "15", "18", "21"];
  const OLDEST = -Math.floor(HISTORY_DAYS / 7) + 1;
  const reasons = { always: i18n.t("reasonAlways"), limit: i18n.t("reasonLimit") };

  let snapshot = $state(untrack(() => initial));
  let offset = $state(0);
  let days = $state<(DayRecord | null)[]>([]);
  let previousDays = $state<(DayRecord | null)[]>([]);
  let filter = $state<string | null>(null);
  let hovered = $state<{ day: number; slot: number } | null>(null);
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
  const tries = $derived(triesPeak(week));
  const others = $derived(outside(days, config, 3));
  const hoverInfo = $derived(hovered ? describeSlot(hovered.day, hovered.slot) : null);
  const visibleSites = $derived(filter ? week.sites.filter((site) => site.domain === filter) : week.sites);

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

  function sum(values: number[]) {
    return values.reduce((total, value) => total + value, 0);
  }

  function describeSlot(day: number, slot: number) {
    const record = days[day] ?? null;
    const sites = week.sites
      .filter((site) => filter === null || site.domain === filter)
      .map((site) => ({ domain: site.domain, seconds: slotSeconds(record, slot, site.domain) }))
      .filter((site) => site.seconds >= 30);
    const blocked = slotTries(record, slot, filter);

    return { title: `${WEEKDAYS[day]} ${slotLabel(slot)}–${slotLabel(slot + 1)}`, sites, blocked };
  }

  function dotSize(day: number, slot: number) {
    const minutes = Math.min(30, slotSeconds(days[day] ?? null, slot, filter) / 60);

    return minutes >= 0.5 ? 3 + (minutes / 30) * 7 : 0;
  }

  function barScale(site: SiteWeek) {
    return Math.max(...site.days, 1) * 1.15;
  }

  function versus(site: SiteWeek) {
    if (!previousRecorded) {
      return null;
    }

    const before = previous.sites.find((entry) => entry.domain === site.domain)?.total ?? 0;
    const diff = site.total - before;

    if (Math.abs(diff) < 60) {
      return null;
    }

    return i18n.t("versus", [`${diff < 0 ? "−" : "+"}${formatDuration(Math.abs(diff))}`]);
  }

  function ruleText(site: SiteWeek) {
    return site.rule ? formatRule(site.rule.minutes, site.rule.periodMinutes) : i18n.t("noRule");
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
  <div class="top">
    <Logo />
    <a class="link" href="/options.html">{i18n.t("settings")}</a>
  </div>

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
    <section class="card hero">
      <div class="stat">
        <span class="label">{i18n.t("total")}</span>
        <span class="num doto">{formatDuration(week.total)}</span>
        <span class="meta">
          {i18n.t("dailyAverage", [formatDuration(week.total / elapsed)])}
          {#if previousRecorded}
            <br />{i18n.t("versus", [`${week.total < previous.total ? "−" : "+"}${formatDuration(Math.abs(week.total - previous.total))}`])}
          {/if}
        </span>
      </div>
      <div class="stat">
        <span class="label">{i18n.t("blockedAttempts")}</span>
        <span class="num doto">{week.tries}</span>
        <span class="meta">{i18n.t("blockedAttemptsHelp")}</span>
      </div>
      <div class="stat wide">
        <span class="label">{i18n.t("usageBySite")}</span>
        <span class="letters" aria-hidden="true">{#each WEEKDAYS as name (name)}<span>{name.charAt(0)}</span>{/each}</span>
        <span class="meta">{i18n.t("usageHelp")}</span>
      </div>
    </section>

    <section class="card">
      <div class="label head"><span>{i18n.t("usageBySite")}</span><span>{filter ? i18n.t("filteredMap", [filter]) : i18n.t("filterHint")}</span></div>
      <ul class="sites">
        {#each visibleSites as site (site.domain)}
          {@const scale = barScale(site)}
          {@const peakDay = Math.max(...site.days)}
          {@const zeroRule = site.rule?.minutes === 0}
          <li>
            <button class="site" class:on={filter === site.domain} onclick={() => toggleFilter(site.domain)}>
              <span class="domain">{site.domain}<small>{ruleText(site)}</small></span>
              {#if zeroRule}
                <span class="total text">{i18n.t("alwaysBlockedLower")}</span>
              {:else}
                <span class="total doto">{formatDuration(site.total)}</span>
              {/if}
              <span class="bars" aria-hidden="true">
                {#each site.days as seconds, day (day)}
                  {#if day >= elapsed}
                    <span></span>
                  {:else}
                    <i
                      class:peak={seconds > 0 && seconds === peakDay}
                      class:zero={seconds === 0}
                      style:height="{Math.max(1, (seconds / scale) * 40)}px"
                      title="{WEEKDAYS[day]} · {formatDuration(seconds)}"
                    ></i>
                  {/if}
                {/each}
              </span>
              <span class="meta">
                {i18n.t("attempts", sum(site.tries))}
                {#if versus(site)}<br />{versus(site)}{/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    </section>

    <section class="card">
      <div class="label head"><span>{i18n.t("map")}</span><span>{filter ?? i18n.t("allSites")}</span></div>

      <div class="map" role="img" aria-label={i18n.t("mapAria")}>
        <span></span>
        <div class="hours">{#each HOURS as hour (hour)}<span>{hour}</span>{/each}</div>
        {#each WEEKDAYS as name, day (name)}
          <span class="day">{name}</span>
          <div class="slots">
            {#each { length: SLOTS_PER_DAY } as _, slot (slot)}
              {@const size = dotSize(day, slot)}
              <span
                class="cell"
                class:six={slot % 12 === 0}
                role="presentation"
                onpointerenter={() => (hovered = { day, slot })}
                onpointerleave={() => (hovered = null)}
              >
                {#if size}
                  <i class="dot" style:width="{size}px" style:height="{size}px" style:opacity={0.45 + (0.55 * size) / 10}></i>
                {:else if slotTries(days[day] ?? null, slot, filter).length}
                  <i class="try"></i>
                {/if}
              </span>
            {/each}
          </div>
        {/each}
      </div>

      <p class="hover">
        {#if hoverInfo}
          <b>{hoverInfo.title}</b>
          {#each hoverInfo.sites as site (site.domain)}<span>{site.domain} · {formatDuration(site.seconds)}</span>{/each}
          {#if hoverInfo.blocked.length}<span>{i18n.t("attempts", hoverInfo.blocked.length)} · {[...new Set(hoverInfo.blocked.map((entry) => `${entry.domain} ${reasons[entry.reason]}`))].join(", ")}</span>{/if}
          {#if !hoverInfo.sites.length && !hoverInfo.blocked.length}<span>{i18n.t("noUsage")}</span>{/if}
        {:else}
          <span><i class="dot legend"></i>{i18n.t("usageLegend")}</span>
          <span><i class="try legend"></i>{i18n.t("attemptLegend")}</span>
        {/if}
      </p>
    </section>

    {#if peak || tries}
      <section class="card">
        <div class="label head"><span>{i18n.t("insights")}</span></div>
        <ul class="insights">
          {#if peak}
            <li>
              <p>{i18n.t("peakInsight", [slotLabel(peak.from), slotLabel(peak.to), formatDuration(peak.seconds)])}</p>
            </li>
          {/if}
          {#if tries}
            <li>
              <p>{i18n.t("triesInsight", [tries.domain, tries.count, slotLabel(tries.hour * 2), slotLabel((tries.hour + 1) * 2)])}</p>
              <button class="act" onclick={() => toggleFilter(tries.domain)}>{filter === tries.domain ? i18n.t("allSites") : i18n.t("viewOnly", [tries.domain])}</button>
            </li>
          {/if}
        </ul>
      </section>
    {/if}

    {#if others.length}
      <section class="card">
        <div class="label head"><span>{i18n.t("outsideList")}</span><span>{i18n.t("mostTime")}</span></div>
        <ul class="others">
          {#each others as other (other.domain)}
            <li>
              <span>{other.domain}</span>
              <b>{formatDuration(other.seconds)}</b>
              <button class="add" onclick={() => addSite(other.domain)}>{i18n.t("addToList")}</button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="card">
      <div class="label head"><span>{i18n.t("receipt")}</span><span>{RECEIPT_SIZE.width} × {RECEIPT_SIZE.height}</span></div>
      <div class="receipt">
        {#if receipt}
          <img src={receipt.url} alt={i18n.t("receiptAlt", [label])} width="270" height="338" />
        {:else}
          <div class="placeholder"></div>
        {/if}
        <div>
          <p class="text">{i18n.t("receiptHelp")}</p>
          <div class="buttons">
            <a class="act" class:disabled={!receipt} href={receipt?.url} download={receipt?.name}>{i18n.t("downloadPng")}</a>
            <button class="act ghost" disabled={!receipt} onclick={copyReceipt}>{copyState}</button>
          </div>
          {#if receipt}<p class="file">{receipt.name} · {Math.round(receipt.blob.size / 1024)} KB</p>{/if}
        </div>
      </div>
    </section>
  {/if}
</main>

<style>
  main {
    max-width: 820px;
    margin: 0 auto;
    padding: 32px 20px 48px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .link {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--soft);
    text-decoration: none;
    transition: color 0.16s;
  }

  .link:hover {
    color: var(--fg);
  }

  .title {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    padding: 10px 2px 4px;
  }

  h1 {
    margin: 0;
    font-size: 44px;
    line-height: 1;
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    color: var(--soft);
  }

  .nav button {
    width: 28px;
    height: 28px;
    border-radius: 50%;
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
    background: var(--panel);
    border-radius: 24px;
    padding: 22px 24px;
    box-shadow: inset 0 0 0 1px var(--line);
  }

  .empty {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--mute);
  }

  .hero {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr 1.4fr;
    gap: 26px;
    align-items: start;
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
  }

  .stat.wide {
    padding-left: 24px;
    border-left: 1px solid var(--line);
  }

  .num {
    font-size: 44px;
    line-height: 0.9;
    letter-spacing: -0.015em;
    white-space: nowrap;
  }

  .meta {
    font-size: 10.5px;
    line-height: 1.55;
    color: var(--mute);
  }

  .letters {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 6px;
    padding: 8px 0;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--soft);
  }

  .letters span {
    text-align: center;
    padding: 4px 0;
    border-radius: 7px;
    background: var(--raised);
  }

  .label.head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    color: var(--soft);
  }

  .label.head span:last-child {
    color: var(--mute);
    letter-spacing: 0.06em;
  }

  .sites {
    list-style: none;
    margin: 14px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .sites li {
    border-top: 1px solid var(--line);
  }

  .sites li:first-child {
    border-top: 0;
  }

  .site {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 104px auto;
    grid-template-rows: auto auto;
    align-items: center;
    column-gap: 18px;
    row-gap: 7px;
    padding: 14px 4px;
    text-align: left;
    border-radius: 12px;
    transition: background-color 0.16s;
  }

  .site:hover {
    background: #101010;
  }

  .site.on {
    background: var(--raised);
  }

  .domain {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .domain small {
    font-size: 10px;
    font-weight: 400;
    letter-spacing: 0.04em;
    color: var(--mute);
  }

  .total {
    grid-column: 3;
    grid-row: 1;
    font-size: 25px;
    line-height: 1;
    text-align: right;
    white-space: nowrap;
  }

  .total.text {
    font-family: "Space Mono", monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--soft);
  }

  .bars {
    grid-column: 2;
    grid-row: 1 / span 2;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    height: 40px;
    gap: 5px;
    align-self: end;
  }

  .bars i {
    flex: 1;
    border-radius: 3px 3px 1px 1px;
    background: #6c6c6c;
    transition: background-color 0.16s;
  }

  .bars i.peak {
    background: var(--fg);
  }

  .bars i.zero {
    background: #232323;
  }

  .bars span {
    flex: 1;
    height: 1px;
    background: #1d1d1d;
  }

  .site .meta {
    grid-column: 1 / -1;
    grid-row: 2;
    padding-right: 0;
  }

  .map {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    row-gap: 5px;
    margin-top: 16px;
  }

  .hours {
    grid-column: 2;
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    font-size: 9px;
    color: var(--mute);
    letter-spacing: 0.04em;
    padding-bottom: 2px;
  }

  .hours span:not(:first-child) {
    text-align: right;
  }

  .day {
    font-size: 10px;
    line-height: 1;
    color: var(--mute);
    align-self: center;
    text-transform: uppercase;
  }

  .slots {
    display: grid;
    grid-template-columns: repeat(48, minmax(0, 1fr));
    align-items: center;
    justify-items: center;
    height: 22px;
    position: relative;
  }

  .slots::before {
    content: "";
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(90deg, #171717 0 1px, transparent 1px calc(100% / 8));
    pointer-events: none;
  }

  .cell {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 22px;
    display: grid;
    place-items: center;
  }

  .dot {
    display: block;
    border-radius: 50%;
    background: var(--fg);
  }

  .try {
    display: block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--soft);
  }

  .hover {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 20px;
    min-height: 30px;
    margin: 16px 0 0;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-size: 10px;
    color: var(--mute);
  }

  .hover b {
    color: var(--fg);
    font-weight: 700;
  }

  .hover span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }

  .legend.dot {
    width: 7px;
    height: 7px;
  }

  .legend.try {
    width: 6px;
    height: 6px;
  }

  .insights {
    list-style: none;
    margin: 14px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .insights li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 22px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }

  .insights li:first-child {
    border-top: 0;
  }

  .insights p {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--soft);
  }

  .act {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    height: 34px;
    padding: 0 15px;
    border-radius: 99px;
    background: var(--fg);
    color: var(--ink);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color 0.16s,
      transform 0.16s var(--ease);
  }

  .act:hover {
    background: #ffffff;
  }

  .act:active {
    transform: scale(0.98);
  }

  .act.ghost {
    background: none;
    color: var(--fg);
    box-shadow: inset 0 0 0 1px #3a3a3a;
  }

  .act.ghost:hover {
    background: var(--raised);
  }

  .act.disabled,
  .act:disabled {
    opacity: 0.4;
    pointer-events: none;
  }

  .others {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
  }

  .others li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 16px;
    padding: 11px 0;
    border-top: 1px solid var(--line);
    font-size: 12px;
  }

  .others li:first-child {
    border-top: 0;
  }

  .others b {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .add {
    height: 30px;
    padding: 0 12px;
    border-radius: 99px;
    box-shadow: inset 0 0 0 1px #3a3a3a;
    color: var(--soft);
    font-size: 10px;
    font-weight: 700;
    transition:
      color 0.14s,
      background-color 0.14s;
  }

  .add:hover {
    color: var(--ink);
    background: var(--fg);
  }

  .receipt {
    display: grid;
    grid-template-columns: 270px minmax(0, 1fr);
    gap: 24px;
    align-items: center;
    margin-top: 14px;
  }

  .receipt img,
  .placeholder {
    display: block;
    width: 270px;
    height: 338px;
    border-radius: 14px;
    box-shadow: inset 0 0 0 1px var(--line);
    object-fit: cover;
  }

  .placeholder {
    background: #080808;
  }

  .text {
    margin: 0 0 16px;
    font-size: 12px;
    line-height: 1.65;
    color: var(--soft);
    max-width: 44ch;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
  }

  .file {
    margin: 12px 0 0;
    font-size: 10px;
    color: var(--mute);
  }

  @media (max-width: 680px) {
    .hero {
      grid-template-columns: 1fr 1fr;
    }

    .stat.wide {
      grid-column: 1 / -1;
      padding-left: 0;
      padding-top: 16px;
      border-left: 0;
      border-top: 1px solid var(--line);
    }

    .site {
      grid-template-columns: minmax(0, 1fr) 84px auto;
      column-gap: 12px;
    }

    .receipt {
      grid-template-columns: 1fr;
    }

    .insights li {
      flex-direction: column;
      align-items: flex-start;
    }
  }
</style>
