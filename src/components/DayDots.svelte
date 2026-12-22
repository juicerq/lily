<script lang="ts">
  import { WEEKDAYS, formatDuration } from "@/lib/format";
  import { addDays } from "@/lib/time";
  import { dayDots, dayTotals, dotMinutes, type SiteWeek } from "@/lib/week";

  let {
    sites,
    filter,
    monday,
    elapsed,
    today,
  }: { sites: SiteWeek[]; filter: string | null; monday: Date; elapsed: number; today: number | null } = $props();

  const all = $derived(dayTotals(sites));
  const shown = $derived(dayTotals(sites.filter((site) => filter === null || site.domain === filter)));
  const peak = $derived(Math.max(...shown));
  const unit = $derived(dotMinutes(all));
  const stacked = $derived(sites.toSorted((a, b) => Number(b.domain === filter) - Number(a.domain === filter)));
</script>

<div class="days">
  {#each WEEKDAYS as name, day (name)}
    {@const seconds = shown[day] ?? 0}
    {@const top = seconds > 0 && seconds === peak}
    <div class="day" class:top>
      <b>{#if day < elapsed}{seconds > 0 ? formatDuration(seconds) : "0m"}{/if}</b>
      <div class="dots" aria-hidden="true">
        {#each dayDots(stacked, day, unit) as domain, index (index)}
          <i class:lit={filter === domain} class:unlit={filter !== null && filter !== domain}></i>
        {/each}
      </div>
      <span class="name" class:today={day === today}>{name} {addDays(monday, day).getDate()}</span>
    </div>
  {/each}
</div>

<style>
  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    align-items: end;
    margin-top: 20px;
  }

  .day {
    display: flex;
    flex-direction: column;
    align-items: center;
    color: var(--soft);
  }

  b {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.4;
    white-space: nowrap;
    color: var(--soft);
  }

  .top b {
    color: var(--fg);
  }

  .dots {
    display: flex;
    flex-wrap: wrap-reverse;
    gap: 5px;
    width: 63px;
    margin: 8px 0 12px;
  }

  i {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--half);
    transition: background-color 0.2s;
  }

  .top i,
  i.lit {
    background: var(--fg);
  }

  i.unlit {
    background: var(--unlit);
  }

  .name {
    padding: 3px 9px;
    border-radius: 99px;
    font-size: 12px;
    white-space: nowrap;
    color: var(--mute);
  }

  .top .name {
    color: var(--fg);
  }

  .name.today {
    box-shadow: inset 0 0 0 1px var(--dim);
  }

  @media (max-width: 560px) {
    .dots {
      width: 36px;
      gap: 3px;
    }

    i {
      width: 6.7px;
      height: 6.7px;
    }

    b {
      font-size: 11px;
    }

    .name {
      padding: 3px 0;
      max-width: 5ch;
      text-align: center;
      white-space: normal;
    }
  }
</style>
