<script lang="ts">
  import { i18n } from "#i18n";

  import { WEEKDAYS, formatDuration } from "@/lib/format";
  import type { DayRecord } from "@/lib/history";
  import { SLOTS_PER_DAY, slotLabel } from "@/lib/time";
  import { hourPeak, hourSeconds, hourTries, type SiteWeek } from "@/lib/week";

  let {
    days,
    sites,
    filter,
    peak,
    elapsed,
  }: {
    days: (DayRecord | null)[];
    sites: SiteWeek[];
    filter: string | null;
    peak: { from: number; to: number } | null;
    elapsed: number;
  } = $props();

  const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
  const DOT = 15;

  let hovered = $state<{ day: number; hour: number } | null>(null);

  const scale = $derived(hourPeak(days));
  const info = $derived(hovered ? describe(hovered.day, hovered.hour) : null);

  function describe(day: number, hour: number) {
    const record = days[day] ?? null;
    const used = sites
      .filter((site) => filter === null || site.domain === filter)
      .map((site) => ({ domain: site.domain, seconds: hourSeconds(record, hour, site.domain) }))
      .filter((site) => site.seconds >= 30);

    return {
      title: `${WEEKDAYS[day]} ${slotLabel(hour * 2)}–${slotLabel(hour * 2 + 2)}`,
      used,
      tries: hourTries(record, hour, filter).length,
    };
  }

  function dotSize(day: number, hour: number) {
    const seconds = hourSeconds(days[day] ?? null, hour, filter);

    return seconds >= 30 ? Math.max(4, DOT * Math.sqrt(seconds / scale)) : 0;
  }
</script>

<div class="map" role="img" aria-label={i18n.t("mapAria")}>
  <span></span>
  <div class="row hours">
    {#each HOURS as hour (hour)}<span>{hour % 3 === 0 ? `${hour}h` : ""}</span>{/each}
  </div>
  <div class="grid" style:grid-row="2 / span 7">
    {#if peak}
      <div class="band" style:left="{(peak.from / SLOTS_PER_DAY) * 100}%" style:width="{((peak.to - peak.from) / SLOTS_PER_DAY) * 100}%"></div>
    {/if}
    {#each WEEKDAYS as name, day (name)}
      <div class="row">
        {#each HOURS as hour (hour)}
          {@const size = dotSize(day, hour)}
          {@const tried = hourTries(days[day] ?? null, hour, filter).length > 0}
          <span
            class="cell"
            class:tried
            role="presentation"
            onpointerenter={() => (hovered = { day, hour })}
            onpointerleave={() => (hovered = null)}
          >
            {#if size}
              <i style:width="{size}px" style:height="{size}px"></i>
            {:else if day < elapsed && !tried}
              <i class="unlit"></i>
            {/if}
          </span>
        {/each}
      </div>
    {/each}
  </div>
  {#each WEEKDAYS as name, day (name)}
    <span class="day" style:grid-row={day + 2}>{name}</span>
  {/each}
</div>

<p class="legend">
  {#if info}
    <b>{info.title}</b>
    {#each info.used as site (site.domain)}<span>{site.domain} {formatDuration(site.seconds)}</span>{/each}
    {#if info.tries}<span>{i18n.t("attempts", info.tries)}</span>{/if}
    {#if !info.used.length && !info.tries}<span>{i18n.t("noUsage")}</span>{/if}
  {:else}
    <span><i class="key small"></i><i class="key"></i>{i18n.t("usageLegend")}</span>
    <span><i class="key ring"></i>{i18n.t("attemptLegend")}</span>
  {/if}
</p>

<style>
  .map {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    grid-template-rows: auto repeat(7, 26px);
    margin-top: 18px;
  }

  .row {
    display: grid;
    grid-template-columns: repeat(24, minmax(0, 1fr));
  }

  .hours {
    padding-bottom: 6px;
    font-size: 12px;
    line-height: 1.3;
    color: var(--mute);
  }

  .hours span {
    display: flex;
    justify-content: center;
    white-space: nowrap;
    width: 100%;
  }

  .grid {
    grid-column: 2;
    position: relative;
  }

  .band {
    position: absolute;
    inset-block: -2px;
    border-radius: 10px;
    background: #1c1c1c;
  }

  .day {
    grid-column: 1;
    align-self: center;
    font-size: 12px;
    line-height: 1;
    color: var(--soft);
  }

  .cell {
    position: relative;
    height: 26px;
    display: grid;
    place-items: center;
  }

  .cell i {
    border-radius: 50%;
    background: var(--fg);
  }

  .cell i.unlit {
    width: 3px;
    height: 3px;
    background: #2e2e2e;
  }

  .cell.tried::after {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    width: 21px;
    height: 21px;
    margin: -10.5px 0 0 -10.5px;
    border-radius: 50%;
    border: 1.5px solid var(--soft);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 22px;
    min-height: 32px;
    margin: 14px 0 0;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-size: 12px;
    color: var(--mute);
  }

  .legend b {
    color: var(--fg);
  }

  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }

  .key {
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: var(--fg);
  }

  .key.small {
    width: 6px;
    height: 6px;
  }

  .key.ring {
    background: none;
    border: 1.5px solid var(--soft);
  }

  @media (max-width: 640px) {
    .cell.tried::after {
      width: 13px;
      height: 13px;
      margin: -6.5px 0 0 -6.5px;
    }

    .cell i {
      scale: 0.6;
    }

    .hours span:nth-child(6n + 4) {
      visibility: hidden;
    }
  }
</style>
