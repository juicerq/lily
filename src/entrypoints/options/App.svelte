<script lang="ts">
  import { i18n } from "#i18n";
  import { untrack } from "svelte";
  import { browser } from "wxt/browser";

  import BudgetRing from "@/components/BudgetRing.svelte";
  import Logo from "@/components/Logo.svelte";
  import Switch from "@/components/Switch.svelte";
  import {
    PERIOD_OPTIONS,
    clampMinutes,
    newSiteRule,
    type SiteRule,
  } from "@/lib/config";
  import { clockInfo, diagnose } from "@/lib/diagnostics";
  import { formatClock, formatDuration, formatPeriod, formatRule } from "@/lib/format";
  import { describeEntry, loadJournal, type Journal } from "@/lib/journal";
  import { normalizeDomain, statusOf, type SiteStatus } from "@/lib/rules";
  import { loadSnapshot, type Snapshot } from "@/lib/snapshot";
  import { clearCycle } from "@/lib/usage";

  let { initial, initialJournal }: { initial: Snapshot; initialJournal: Journal } = $props();

  const STEPS = [0, 1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 960, 1439] as const;
  const SPECIMEN_DOTS = Array.from({ length: 60 }, (_, index) => index < 10);

  let snapshot = $state(untrack(() => initial));
  let journal = $state(untrack(() => initialJournal));
  let now = $state(new Date());
  let draft = $state("");
  let draftError = $state("");
  let saveError = $state("");
  let copied = $state(false);
  let confirming: string | null = $state(null);

  const config = $derived(snapshot.config);
  const clock = $derived(clockInfo(now));
  const recent = $derived(journal.entries.slice(-8).reverse());

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date();
    }, 15_000);

    return () => clearInterval(timer);
  });

  $effect(() => {
    const reload = async (changes: Record<string, unknown>) => {
      if ("journal" in changes) {
        journal = await loadJournal();
      }

      const fresh = await loadSnapshot(new Date());

      snapshot = fresh;
    };

    browser.storage.onChanged.addListener(reload);

    return () => browser.storage.onChanged.removeListener(reload);
  });

  function formatOffset(minutes: number) {
    const sign = minutes < 0 ? "−" : "+";
    const hours = String(Math.floor(Math.abs(minutes) / 60)).padStart(2, "0");
    const rest = String(Math.abs(minutes) % 60).padStart(2, "0");

    return `UTC${sign}${hours}:${rest}`;
  }

  function reportSaveError(error: unknown) {
    console.error("lily:", error);
    saveError = i18n.t("saveError");
  }

  async function persist(withUsage = false) {
    const payload: Record<string, unknown> = { config: JSON.parse(JSON.stringify(snapshot.config)) };

    if (withUsage) {
      payload.usage = JSON.parse(JSON.stringify(snapshot.usage));
    }

    await browser.storage.local
      .set(payload as { config: unknown })
      .then(
        () => {
          saveError = "";
        },
        reportSaveError,
      );
  }

  function commit() {
    void persist();
  }

  function siteInfo(site: SiteRule) {
    const status = statusOf(snapshot, site, now);
    const limit = site.minutes * 60;

    return {
      status,
      ratio: status.kind === "free" && limit > 0 ? status.remaining / limit : 0,
    };
  }

  function statusText(status: SiteStatus) {
    if (status.kind === "blocked") {
      if (status.reason === "always") {
        return i18n.t("statusAlways");
      }

      const until = status.until ?? now.getTime();

      return i18n.t("statusBlocked", [formatClock(until, now), formatDuration((until - now.getTime()) / 1000)]);
    }

    if (status.cycle) {
      return i18n.t("statusFreeActive", [formatDuration(status.remaining)]);
    }

    return i18n.t("statusReady");
  }

  function ringLabel(site: SiteRule, status: SiteStatus) {
    if (status.kind === "blocked") {
      return i18n.t("ringBlocked");
    }

    return i18n.t("ringRemaining", [formatDuration(status.remaining), formatRule(site.minutes, site.periodMinutes)]);
  }

  function stepMinutes(site: SiteRule, direction: 1 | -1) {
    const allowed = STEPS.filter((minutes) => minutes < site.periodMinutes);
    const next =
      direction === 1
        ? (allowed.find((minutes) => minutes > site.minutes) ?? allowed.at(-1))
        : ([...allowed].reverse().find((minutes) => minutes < site.minutes) ?? 0);

    if (next === undefined || next === site.minutes) {
      return;
    }

    site.minutes = next;
    commit();
  }

  function setMinutes(site: SiteRule, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = clampMinutes(Number(input.value), site.periodMinutes);

    input.value = String(value);

    if (value === site.minutes) {
      return;
    }

    site.minutes = value;
    commit();
  }

  function setPeriod(site: SiteRule, event: Event) {
    const select = event.currentTarget as HTMLSelectElement;
    const value = Number(select.value);
    const option = PERIOD_OPTIONS.find((period) => period === value);

    if (!option || option === site.periodMinutes) {
      return;
    }

    site.periodMinutes = option;
    site.minutes = clampMinutes(site.minutes, option);
    snapshot.usage = clearCycle(snapshot.usage, site.domain);
    void persist(true);
  }

  function addSite(event: SubmitEvent) {
    event.preventDefault();

    const domain = normalizeDomain(draft);

    if (!domain) {
      draftError = i18n.t("invalidDomain");
      return;
    }

    if (config.sites.some((site) => site.domain === domain)) {
      draftError = i18n.t("alreadyListed", [domain]);
      return;
    }

    config.sites.push(newSiteRule(domain));
    draft = "";
    draftError = "";
    commit();
  }

  function removeSite(domain: string) {
    if (confirming !== domain) {
      confirming = domain;
      return;
    }

    snapshot.config.sites = config.sites.filter((site) => site.domain !== domain);
    snapshot.usage = clearCycle(snapshot.usage, domain);
    confirming = null;
    void persist(true);
  }

  async function copyReport() {
    const alarms = await browser.alarms.getAll();
    const report = diagnose({ snapshot, journal, alarms, version: browser.runtime.getManifest().version, now: new Date() });

    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      copied = true;
      setTimeout(() => {
        copied = false;
      }, 2000);
    } catch (error) {
      console.error("lily:", error);
    }
  }
</script>

<main>
  <nav class="top">
    <Logo />
    <div class="top-links">
      <a class="top-link" href="/week.html">{i18n.t("activity")} <span aria-hidden="true">↗</span></a>
    </div>
  </nav>

  <header class="hero">
    <div class="hero-copy">
      <div class="label">{i18n.t("heroEyebrow")}</div>
      <h1 class="doto">
        <span>{i18n.t("heroLine1")}</span>
        <span class="hero-dim">{i18n.t("heroLine2")}</span>
      </h1>
      <p>{i18n.t("heroBody")}</p>
    </div>

    <aside class="specimen" aria-label={i18n.t("specimenAria")}>
      <div class="specimen-top">
        <span class="label">{i18n.t("specimenLabel")}</span>
        <span class="specimen-rule">{formatRule(10, 60)}</span>
      </div>
      <div class="specimen-main">
        <span class="specimen-num doto">10</span>
        <span class="specimen-unit">{i18n.t("specimenUse")}</span>
      </div>
      <div class="specimen-dots" aria-hidden="true">
        {#each SPECIMEN_DOTS as on, index (index)}
          <i class:on={on}></i>
        {/each}
      </div>
      <div class="specimen-foot">
        <span>{i18n.t("specimenPause")}</span>
        <span>{i18n.t("specimenCycle")}</span>
      </div>
    </aside>
  </header>

  <ol class="steps">
    <li>
      <span class="step-n doto">01</span>
      <div>
        <b>{i18n.t("step1Title")}</b>
        <p>{i18n.t("step1Body")}</p>
      </div>
    </li>
    <li>
      <span class="step-n doto">02</span>
      <div>
        <b>{i18n.t("step2Title")}</b>
        <p>{i18n.t("step2Body")}</p>
      </div>
    </li>
    <li>
      <span class="step-n doto">03</span>
      <div>
        <b>{i18n.t("step3Title")}</b>
        <p>{i18n.t("step3Body")}</p>
      </div>
    </li>
  </ol>

  {#if saveError}<p class="save-error" role="alert">{saveError}</p>{/if}

  <section class="panel sites-panel">
    <div class="panel-head">
      <div>
        <div class="label">{i18n.t("sites")}</div>
        <h2>{i18n.t("rulesTitle")}</h2>
      </div>
      <span class="panel-hint">{i18n.t("rulesHint")}</span>
    </div>

    {#if config.sites.length}
      <ul class="sites">
        {#each config.sites as site (site.domain)}
          {@const info = siteInfo(site)}
          <li class:blocked={info.status.kind === "blocked"}>
            <div class="site-main">
              <div class="site-domain">{site.domain}</div>
              <div class="site-state">
                <i class="state-dot" aria-hidden="true"></i>
                <span>{statusText(info.status)}</span>
              </div>
            </div>

            <div class="editor" role="group" aria-label={i18n.t("editorAria", [site.domain])}>
              <div class="stepper">
                <button type="button" aria-label={i18n.t("decreaseMinutes", [site.domain])} onclick={() => stepMinutes(site, -1)}>−</button>
                <label class="minutes-field">
                  <input
                    type="number"
                    min="0"
                    max={site.periodMinutes - 1}
                    step="1"
                    inputmode="numeric"
                    value={site.minutes}
                    aria-label={i18n.t("minutesAria", [site.domain])}
                    onchange={(event) => setMinutes(site, event)}
                    onkeydown={(event) => {
                      if (event.key === "Enter") {
                        (event.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <span>min</span>
                </label>
                <button type="button" aria-label={i18n.t("increaseMinutes", [site.domain])} onclick={() => stepMinutes(site, 1)}>+</button>
              </div>

              <span class="per">{i18n.t("every")}</span>

              <span class="select-wrap">
                <select
                  value={site.periodMinutes}
                  aria-label={i18n.t("periodAria", [site.domain])}
                  onchange={(event) => setPeriod(site, event)}
                >
                  {#each PERIOD_OPTIONS as option (option)}
                    <option value={option}>{formatPeriod(option)}</option>
                  {/each}
                </select>
              </span>
            </div>

            <BudgetRing value={info.ratio} size={38} dots={20} label={ringLabel(site, info.status)} />

            <button
              type="button"
              class="remove"
              class:confirm={confirming === site.domain}
              aria-label={confirming === site.domain ? i18n.t("removeConfirmAria", [site.domain]) : i18n.t("removeSite", [site.domain])}
              onblur={() => {
                if (confirming === site.domain) {
                  confirming = null;
                }
              }}
              onclick={() => removeSite(site.domain)}
            >
              {confirming === site.domain ? i18n.t("removeConfirm") : "×"}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty">
        <p class="empty-title">{i18n.t("emptyOptionsTitle")}</p>
        <p class="empty-body">{i18n.t("emptyOptions")}</p>
      </div>
    {/if}

    <form class="add-row" onsubmit={addSite}>
      <span class="add-plus" aria-hidden="true">+</span>
      <input
        bind:value={draft}
        placeholder={i18n.t("addPlaceholder")}
        aria-label={i18n.t("addSite")}
        autocomplete="off"
        spellcheck="false"
        oninput={() => {
          draftError = "";
          confirming = null;
        }}
      />
      <button class="pill pill-primary add-submit" type="submit">{i18n.t("addSite")}</button>
    </form>
    {#if draftError}<p class="error" role="alert">{draftError}</p>{/if}
  </section>

  <div class="pair">
    <section class="panel pref">
      <div class="panel-head compact">
        <div class="label">{i18n.t("preferences")}</div>
      </div>
      <div class="pref-row">
        <div>
          <div class="pref-title">{i18n.t("warning")}</div>
          <p>{i18n.t("warningHelp")}</p>
        </div>
        <Switch
          checked={config.warn}
          label={i18n.t("warningAria")}
          onchange={(value) => {
            config.warn = value;
            commit();
          }}
        />
      </div>
    </section>

    <section class="panel pref">
      <div class="panel-head compact">
        <div class="label">{i18n.t("countsAs")}</div>
      </div>
      <ul class="facts">
        <li>{i18n.t("factActive")}</li>
        <li>{i18n.t("factIdle")}</li>
        <li>{i18n.t("factMedia")}</li>
      </ul>
    </section>
  </div>

  <details class="diag">
    <summary>
      <span class="label">{i18n.t("diagnostics")}</span>
      <span class="diag-meta">{clock.timeZone} · {formatOffset(clock.offsetMinutes)}</span>
      <span class="diag-toggle" aria-hidden="true">+</span>
    </summary>
    <div class="diag-body">
      <div class="diag-head">
        <p class="clock">{i18n.t("nowAt", [clock.weekday, formatClock(now.getTime(), now)])} · {i18n.t("diagnosticDay", [clock.day])}</p>
        <button class="copy" onclick={copyReport}>{copied ? i18n.t("copied") : i18n.t("copyReport")}</button>
      </div>
      {#if recent.length}
        <ol class="events">
          {#each recent as entry, index (`${entry.at}-${index}`)}
            <li>
              <time>{formatClock(entry.at, now)}</time>
              <span>{describeEntry(entry, now)}</span>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="empty-events">{i18n.t("emptyJournal")}</p>
      {/if}
    </div>
  </details>
</main>

<style>
  main {
    position: relative;
    max-width: 920px;
    margin: 0 auto;
    padding: 28px 28px 56px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  main::before {
    content: "";
    position: absolute;
    inset: 0 0 auto 0;
    height: 420px;
    background: radial-gradient(55% 70% at 78% 0%, rgba(255, 255, 255, 0.055) 0%, transparent 70%);
    pointer-events: none;
    z-index: -1;
  }

  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: 32px;
  }

  .top-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border-radius: 99px;
    box-shadow: inset 0 0 0 1px #262626;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--soft);
    text-decoration: none;
    transition:
      color 0.16s,
      box-shadow 0.16s,
      background-color 0.16s;
  }

  .top-link:hover {
    color: var(--ink);
    background: var(--fg);
    box-shadow: inset 0 0 0 1px var(--fg);
  }

  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(290px, 0.8fr);
    gap: 44px;
    align-items: end;
    padding: 26px 2px 8px;
  }

  .hero-copy {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

  h1 {
    margin: 0;
    display: flex;
    flex-direction: column;
    font-size: clamp(42px, 5.4vw, 62px);
    line-height: 0.94;
    letter-spacing: -0.015em;
    text-wrap: balance;
  }

  .hero-dim {
    color: var(--mute);
  }

  .hero-copy p {
    margin: 0;
    max-width: 52ch;
    font-size: 13px;
    line-height: 1.7;
    color: var(--soft);
  }

  .specimen {
    border-radius: 24px;
    padding: 18px 18px 16px;
    background:
      radial-gradient(110% 80% at 100% 0%, #191919 0%, transparent 58%),
      linear-gradient(160deg, #111111 0%, #0a0a0a 100%);
    box-shadow:
      inset 0 0 0 1px #262626,
      inset 0 1px 0 #303030;
  }

  .specimen-top,
  .specimen-foot {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
  }

  .specimen-rule {
    font-size: 11px;
    color: var(--soft);
  }

  .specimen-main {
    display: flex;
    align-items: flex-end;
    gap: 10px;
    margin: 18px 0 16px;
  }

  .specimen-num {
    font-size: 86px;
    line-height: 0.76;
  }

  .specimen-unit {
    font-size: 10px;
    line-height: 1.35;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--mute);
    max-width: 8ch;
  }

  .specimen-dots {
    display: grid;
    grid-template-columns: repeat(20, 1fr);
    gap: 6px;
    padding: 12px 0 14px;
    border-top: 1px solid #232323;
    border-bottom: 1px solid #232323;
  }

  .specimen-dots i {
    aspect-ratio: 1;
    border-radius: 50%;
    background: #2b2b2b;
    transition: background-color 0.2s;
  }

  .specimen-dots i.on {
    background: var(--fg);
  }

  .specimen-foot {
    padding-top: 11px;
    font-size: 10px;
    color: var(--mute);
    letter-spacing: 0.02em;
  }

  .steps {
    list-style: none;
    margin: 8px 0 10px;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 26px;
    border-top: 1px solid var(--line);
    padding-top: 16px;
  }

  .steps li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }

  .step-n {
    font-size: 15px;
    line-height: 1.5;
    color: var(--mute);
  }

  .steps b {
    display: block;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.4;
  }

  .steps p {
    margin: 3px 0 0;
    font-size: 11.5px;
    line-height: 1.55;
    color: var(--mute);
  }

  .save-error {
    margin: 0;
    padding: 11px 16px;
    border-radius: 14px;
    background: var(--fg);
    color: var(--ink);
    font-size: 12px;
    font-weight: 700;
  }

  .panel {
    background: var(--panel);
    border-radius: 24px;
    padding: 22px 24px;
    box-shadow: inset 0 0 0 1px var(--line);
  }

  .panel-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 20px;
  }

  .panel-head.compact {
    align-items: center;
  }

  h2 {
    margin: 5px 0 0;
    font-size: 20px;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  .panel-hint {
    font-size: 11px;
    line-height: 1.4;
    color: var(--mute);
    text-align: right;
  }

  .sites {
    list-style: none;
    margin: 16px 0 0;
    padding: 0;
  }

  .sites li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 38px auto;
    align-items: center;
    gap: 18px;
    padding: 16px 0;
    border-top: 1px solid var(--line);
  }

  .site-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .site-domain {
    font-size: 14px;
    font-weight: 700;
    line-height: 1.3;
    letter-spacing: -0.005em;
    overflow-wrap: anywhere;
  }

  .site-state {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--mute);
  }

  .state-dot {
    width: 5px;
    height: 5px;
    flex: none;
    border-radius: 50%;
    background: #5b5b5b;
  }

  .blocked .state-dot {
    background: var(--fg);
    box-shadow: 0 0 0 3px rgba(244, 244, 240, 0.14);
  }

  .blocked .site-state {
    color: var(--soft);
  }

  .editor {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .stepper {
    display: flex;
    align-items: center;
    height: 40px;
    padding: 0 4px;
    gap: 1px;
    border-radius: 99px;
    background: #090909;
    box-shadow: inset 0 0 0 1px #272727;
  }

  .stepper > button {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--soft);
    font-size: 17px;
    line-height: 1;
    transition:
      background-color 0.14s,
      color 0.14s;
  }

  .stepper > button:hover {
    background: var(--fg);
    color: var(--ink);
  }

  .minutes-field {
    display: flex;
    align-items: baseline;
    gap: 3px;
    padding: 4px 6px;
    border-radius: 9px;
    cursor: text;
  }

  .minutes-field:focus-within {
    box-shadow: 0 0 0 2px var(--fg);
  }

  .minutes-field input {
    width: 42px;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--fg);
    font-family: "Doto", monospace;
    font-weight: 900;
    font-size: 23px;
    line-height: 1;
    text-align: right;
    font-variant-numeric: tabular-nums;
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .minutes-field input:focus-visible {
    outline: none;
  }

  .minutes-field input::-webkit-outer-spin-button,
  .minutes-field input::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
  }

  .minutes-field span {
    font-size: 10px;
    color: var(--mute);
    letter-spacing: 0.02em;
  }

  .per {
    font-size: 11px;
    color: var(--mute);
    white-space: nowrap;
  }

  .select-wrap {
    position: relative;
    display: inline-flex;
  }

  .select-wrap::after {
    content: "";
    position: absolute;
    top: 50%;
    right: 15px;
    width: 6px;
    height: 6px;
    border-right: 1.5px solid var(--soft);
    border-bottom: 1.5px solid var(--soft);
    transform: translateY(-70%) rotate(45deg);
    pointer-events: none;
  }

  .select-wrap select {
    appearance: none;
    height: 40px;
    min-width: 82px;
    padding: 0 32px 0 15px;
    border: 0;
    border-radius: 99px;
    background: #090909;
    box-shadow: inset 0 0 0 1px #272727;
    color: var(--fg);
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    transition: box-shadow 0.14s;
  }

  .select-wrap select:hover {
    box-shadow: inset 0 0 0 1px #4a4a4a;
  }

  .select-wrap select:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px var(--fg);
  }

  .select-wrap option {
    background: #121212;
    color: var(--fg);
  }

  .remove {
    justify-self: end;
    min-width: 30px;
    height: 30px;
    padding: 0 7px;
    display: grid;
    place-items: center;
    border-radius: 99px;
    color: var(--mute);
    font-size: 17px;
    line-height: 1;
    transition:
      color 0.14s,
      background-color 0.14s,
      box-shadow 0.14s;
  }

  .remove:hover {
    color: var(--fg);
    background: var(--raised);
  }

  .remove.confirm {
    padding: 0 11px;
    background: var(--fg);
    color: var(--ink);
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    white-space: nowrap;
  }

  .empty {
    margin: 16px 0 2px;
    padding: 18px;
    border-radius: 16px;
    background: #080808;
    box-shadow: inset 0 0 0 1px var(--line);
  }

  .empty-title {
    margin: 0 0 5px;
    font-size: 13px;
    font-weight: 700;
  }

  .empty-body {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--mute);
  }

  .add-row {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 4px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }

  .add-plus {
    width: 30px;
    height: 30px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px #2d2d2d;
    color: var(--soft);
    font-size: 17px;
    line-height: 1;
  }

  .add-row input {
    flex: 1;
    min-width: 0;
    height: 42px;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--fg);
    font-size: 13px;
  }

  .add-row input::placeholder {
    color: #6f6f6f;
  }

  .add-submit {
    height: 38px;
    padding: 0 18px;
    font-size: 11px;
  }

  .error {
    margin: 10px 0 0 42px;
    font-size: 11px;
    color: var(--fg);
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    align-items: stretch;
  }

  .pref {
    padding: 20px 24px;
  }

  .pref-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 20px;
    margin-top: 12px;
  }

  .pref-title {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.4;
  }

  .pref p {
    margin: 5px 0 0;
    max-width: 40ch;
    font-size: 11.5px;
    line-height: 1.6;
    color: var(--mute);
  }

  .facts {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .facts li {
    position: relative;
    padding-left: 16px;
    font-size: 11.5px;
    line-height: 1.55;
    color: var(--soft);
  }

  .facts li::before {
    content: "";
    position: absolute;
    left: 2px;
    top: 0.62em;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--fg);
  }

  .diag {
    margin-top: 4px;
    border-radius: 18px;
    background: #080808;
    box-shadow: inset 0 0 0 1px #181818;
    padding: 0 20px;
  }

  .diag summary {
    list-style: none;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    cursor: pointer;
  }

  .diag summary::-webkit-details-marker {
    display: none;
  }

  .diag-meta {
    margin-left: auto;
    font-size: 10px;
    color: var(--mute);
    letter-spacing: 0.02em;
  }

  .diag-toggle {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px #2b2b2b;
    font-size: 14px;
    line-height: 1;
    color: var(--soft);
    transition: transform 0.2s var(--ease);
  }

  .diag[open] .diag-toggle {
    transform: rotate(45deg);
  }

  .diag-body {
    padding: 4px 0 18px;
    border-top: 1px solid #181818;
  }

  .diag-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding-top: 14px;
  }

  .clock {
    margin: 0;
    font-size: 11px;
    line-height: 1.5;
    color: var(--mute);
  }

  .copy {
    flex: none;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--soft);
    transition: color 0.14s;
  }

  .copy:hover {
    color: var(--fg);
  }

  .events {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
  }

  .events li {
    display: grid;
    grid-template-columns: 68px 1fr;
    gap: 12px;
    padding: 6px 0;
    border-top: 1px solid #161616;
    font-size: 11px;
    line-height: 1.5;
    color: var(--soft);
  }

  .events time {
    color: var(--mute);
    font-variant-numeric: tabular-nums;
  }

  .empty-events {
    margin: 12px 0 0;
    font-size: 11px;
    color: var(--mute);
  }

  @media (max-width: 820px) {
    .hero {
      grid-template-columns: 1fr;
      gap: 26px;
      align-items: start;
    }

    .specimen {
      max-width: 380px;
    }

    .sites li {
      grid-template-columns: minmax(0, 1fr) 38px auto;
    }

    .site-main {
      grid-column: 1 / 2;
    }

    .editor {
      grid-column: 1 / -1;
      grid-row: 2;
      justify-content: flex-start;
    }

    .sites li > :global(svg) {
      grid-column: 2;
      grid-row: 1;
    }
  }

  @media (max-width: 640px) {
    main {
      padding: 20px 16px 44px;
    }

    .steps {
      grid-template-columns: 1fr;
      gap: 14px;
    }

    .pair {
      grid-template-columns: 1fr;
    }

    .panel {
      padding: 18px;
      border-radius: 20px;
    }

    .panel-head {
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
    }

    .panel-hint {
      text-align: left;
    }

    .sites li {
      column-gap: 10px;
    }

    .editor {
      flex-wrap: wrap;
    }

    .add-row {
      flex-wrap: wrap;
    }

    .add-submit {
      width: 100%;
    }

    .diag-meta {
      display: none;
    }
  }
</style>
