<script lang="ts">
  import { i18n } from "#i18n";

  import { WEEKDAYS, formatDuration, formatRule } from "@/lib/format";
  import { addDays } from "@/lib/time";
  import type { SiteWeek } from "@/lib/week";

  let {
    sites,
    previous,
    filter,
    monday,
    elapsed,
    ontoggle,
  }: {
    sites: SiteWeek[];
    previous: SiteWeek[] | null;
    filter: string | null;
    monday: Date;
    elapsed: number;
    ontoggle: (domain: string) => void;
  } = $props();

  const max = $derived(Math.max(1, ...sites.flatMap((site) => site.days)));

  function sum(values: number[]) {
    return values.reduce((total, value) => total + value, 0);
  }

  function ruleText(site: SiteWeek) {
    if (!site.rule) {
      return i18n.t("noRule");
    }

    if (site.rule.minutes === 0) {
      return i18n.t("alwaysBlockedLower");
    }

    return formatRule(site.rule.minutes, site.rule.periodMinutes);
  }

  function versus(site: SiteWeek) {
    if (!previous) {
      return null;
    }

    const diff = site.total - (previous.find((entry) => entry.domain === site.domain)?.total ?? 0);

    if (Math.abs(diff) < 60) {
      return null;
    }

    return `${diff < 0 ? "−" : "+"}${formatDuration(Math.abs(diff))}`;
  }
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        <th scope="col"><span class="sr">{i18n.t("sites")}</span></th>
        {#each WEEKDAYS as name, day (name)}
          <th scope="col">{name}<small>{addDays(monday, day).getDate()}</small></th>
        {/each}
        <th scope="col" class="tries"><i class="ring" title={i18n.t("blockedAttempts")}></i><span class="sr">{i18n.t("blockedAttempts")}</span></th>
        <th scope="col" class="total">{i18n.t("total")}{#if previous}<small>{i18n.t("versusShort")}</small>{/if}</th>
      </tr>
    </thead>
    <tbody>
      {#each sites as site (site.domain)}
        {@const peak = Math.max(...site.days)}
        {@const tries = sum(site.tries)}
        <tr class:off={filter !== null && filter !== site.domain} onclick={() => ontoggle(site.domain)}>
          <th scope="row">
            <button
              aria-pressed={filter === site.domain}
              onclick={(event) => {
                event.stopPropagation();
                ontoggle(site.domain);
              }}
            >
              <b>{site.domain}</b>
              <small>{ruleText(site)}</small>
            </button>
          </th>
          {#each site.days as seconds, day (day)}
            {@const count = site.tries[day] ?? 0}
            <td class="cell" class:peak={seconds > 0 && seconds === peak} class:future={day >= elapsed} style:--heat="{4 + (seconds / max) * 22}%">
              {#if day < elapsed}
                {#if seconds > 0}<span>{formatDuration(seconds)}</span>{:else if !count}<span class="none">·</span>{/if}
                {#if count}<span class="count" title={i18n.t("attempts", count)}><i class="ring"></i>{count}</span>{/if}
              {/if}
            </td>
          {/each}
          <td class="tries">{tries || ""}</td>
          <td class="total">
            <span class="doto">{site.total > 0 ? formatDuration(site.total) : "0m"}</span>
            {#if versus(site)}<small>{versus(site)}</small>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .scroll {
    overflow-x: auto;
    margin: 14px -8px 0;
  }

  table {
    width: 100%;
    min-width: 590px;
    border-collapse: separate;
    border-spacing: 3px;
    table-layout: fixed;
  }

  th {
    font-weight: 400;
    font-size: 12px;
    line-height: 1.35;
    color: var(--soft);
    padding: 0;
  }

  small {
    display: block;
    font-size: 11.5px;
    font-weight: 400;
    color: var(--mute);
  }

  thead th {
    padding-bottom: 6px;
    vertical-align: bottom;
  }

  th:first-child {
    width: 21%;
    text-align: left;
  }

  .tries {
    width: 30px;
    text-align: center;
    font-size: 13px;
    color: var(--soft);
  }

  .total {
    width: 86px;
    text-align: right;
    padding-right: 5px;
    line-height: 1.3;
  }

  .total small {
    white-space: nowrap;
  }

  .total .doto {
    font-size: 19px;
    line-height: 1.1;
    white-space: nowrap;
  }

  tbody tr {
    cursor: pointer;
    transition: opacity 0.18s;
  }

  tbody tr.off {
    opacity: 0.38;
  }

  tbody tr:hover {
    opacity: 1;
  }

  button {
    display: block;
    width: 100%;
    padding: 6px 2px 6px 5px;
    border-radius: 10px;
    text-align: left;
    line-height: 1.35;
  }

  button b {
    display: block;
    font-size: 13px;
    color: var(--fg);
    overflow-wrap: anywhere;
  }

  tr:hover b {
    text-decoration: underline;
    text-decoration-color: var(--half);
    text-underline-offset: 3px;
  }

  .cell {
    height: 52px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--fg) var(--heat), #0c0c0c);
    text-align: center;
    vertical-align: middle;
    font-size: 12.5px;
    line-height: 1.35;
    letter-spacing: -0.02em;
    color: var(--fg);
    white-space: nowrap;
  }

  .cell span {
    display: block;
  }

  .cell.peak {
    background: var(--fg);
    color: var(--ink);
    font-weight: 700;
  }

  .cell.future {
    background: none;
    box-shadow: inset 0 0 0 1px #191919;
  }

  .none {
    color: var(--half);
  }

  .cell .count {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 11.5px;
    font-weight: 400;
    color: var(--soft);
  }

  .peak .count {
    color: #3c3c3c;
  }

  .ring {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px currentColor;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
