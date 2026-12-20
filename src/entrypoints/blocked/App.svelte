<script lang="ts">
  import * as v from "valibot";
  import { i18n } from "#i18n";
  import { untrack } from "svelte";
  import { browser } from "wxt/browser";

  import Logo from "@/components/Logo.svelte";
  import { embedOf } from "@/lib/embed";
  import { formatClock, formatCountdown, formatMinutes, formatRule } from "@/lib/format";
  import { hostOf, matchSite, statusOf } from "@/lib/rules";
  import { loadSnapshot, type Snapshot } from "@/lib/snapshot";

  let { initial, url }: { initial: Snapshot; url: string | null } = $props();

  let snapshot = $state(untrack(() => initial));
  let now = $state(new Date());
  let showingPost = $state(false);
  let postFrame: HTMLIFrameElement | undefined = $state();
  let postHeight = $state(320);

  const host = $derived(url ? hostOf(url) : null);
  const site = $derived(host ? matchSite(snapshot.config.sites, host) : undefined);
  const status = $derived(site ? statusOf(snapshot, site, now) : null);
  const post = $derived(url ? embedOf(url) : null);
  const countdown = $derived(status?.kind === "blocked" && status.until !== null ? formatCountdown((status.until - now.getTime()) / 1000) : "0m");

  const postLabels = $derived(
    post?.kind === "post"
      ? { title: i18n.t("embeddedPost"), show: i18n.t("viewPost"), hide: i18n.t("hidePost") }
      : { title: i18n.t("embeddedProfile"), show: i18n.t("viewProfile"), hide: i18n.t("hideProfile") },
  );

  const cycleView = $derived.by(() => {
    if (!site || status?.kind !== "blocked" || status.reason !== "limit" || !status.cycle) {
      return null;
    }

    const periodMs = site.periodMinutes * 60_000;
    const elapsed = Math.min(periodMs, Math.max(0, now.getTime() - status.cycle.start));
    const usePercent = Math.min(100, (site.minutes / site.periodMinutes) * 100);

    return {
      usePercent,
      pausePercent: Math.max(0, 100 - usePercent),
      progress: Math.min(100, (elapsed / periodMs) * 100),
    };
  });

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date();
    }, 1000);

    return () => clearInterval(timer);
  });

  $effect(() => {
    const reload = async () => {
      snapshot = await loadSnapshot(new Date());
    };

    browser.storage.onChanged.addListener(reload);

    return () => browser.storage.onChanged.removeListener(reload);
  });

  $effect(() => {
    if (url && status?.kind !== "blocked") {
      location.replace(url);
    }
  });

  function measurePost(event: MessageEvent) {
    if (!post || !postFrame || event.source !== postFrame.contentWindow) {
      return;
    }

    const parsed = v.safeParse(post.height, event.data);

    if (parsed.success) {
      postHeight = parsed.output;
    }
  }

  async function closeTab() {
    const tab = await browser.tabs.getCurrent();

    if (tab?.id !== undefined) {
      await browser.tabs.remove(tab.id);
    }
  }
</script>

<svelte:window onmessage={measurePost} />

<main>
  <div class="top">
    <Logo />
    <span class="domain">{site?.domain ?? host ?? ""}</span>
  </div>

  {#if status?.kind === "blocked" && site}
    {#if showingPost && post}
      <div class="post">
        <iframe bind:this={postFrame} src={post.src} title={postLabels.title} style:height="{postHeight}px"></iframe>
      </div>
    {:else}
      <section class="wall" aria-label={i18n.t("blocked")}>
        <div class="eyebrow">
          <span class="eyebrow-line" aria-hidden="true"></span>
          <span>{status.reason === "always" ? i18n.t("alwaysBlocked") : i18n.t("nextCycleIn")}</span>
        </div>

        <div class="count doto" class:small={countdown.length > 5}>{countdown}</div>

        {#if status.reason === "limit" && status.until !== null}
          <p class="release">
            {i18n.t("releaseAt", [formatClock(status.until, now), formatMinutes(site.minutes)])}
          </p>
        {:else}
          <p class="release">{i18n.t("alwaysZeroBody")}</p>
        {/if}

        {#if cycleView}
          <div class="cycle" role="img" aria-label={i18n.t("cycleAria", [formatMinutes(site.minutes), formatMinutes(site.periodMinutes)])}>
            <div class="track" aria-hidden="true">
              <div class="use" style="width: {cycleView.usePercent}%"></div>
              <div class="pause" style="left: {cycleView.usePercent}%; width: {cycleView.pausePercent}%"></div>
              <i class="marker" style="left: {cycleView.progress}%"></i>
            </div>
            <div class="cycle-labels" aria-hidden="true">
              <span><b>{formatMinutes(site.minutes)}</b> {i18n.t("cycleUse")}</span>
              <span>{formatMinutes(site.periodMinutes - site.minutes)} {i18n.t("cyclePause")}</span>
              <span>{formatMinutes(site.periodMinutes)} {i18n.t("cycleTotal")}</span>
            </div>
          </div>
        {/if}
      </section>
    {/if}

    <div class="bottom">
      <div class="why">
        {#if showingPost}
          <p class="reason">{post?.kind === "profile" ? i18n.t("postOnlyProfile") : i18n.t("postOnly")}</p>
          <p class="rule">{formatRule(site.minutes, site.periodMinutes)} · {site.domain}</p>
        {:else if status.reason === "always"}
          <p class="reason">{i18n.t("blockedReasonAlways", [site.domain])}</p>
          <p class="rule">{i18n.t("yourRule", [formatRule(site.minutes, site.periodMinutes)])}</p>
        {:else}
          <p class="reason">{i18n.t("blockedReason", [formatMinutes(site.minutes), site.domain])}</p>
          <p class="rule">{i18n.t("yourRule", [formatRule(site.minutes, site.periodMinutes)])}</p>
        {/if}
      </div>

      <div class="actions">
        <button class="pill pill-primary" onclick={closeTab}>{i18n.t("closeTab")}</button>
        {#if post}
          <button class="pill pill-secondary" onclick={() => (showingPost = !showingPost)}>
            {showingPost ? postLabels.hide : postLabels.show}
          </button>
        {/if}
      </div>
    </div>
  {:else}
    <div class="opening"><span class="doto">{i18n.t("opening")}</span></div>
  {/if}
</main>

<style>
  :global(body) {
    min-height: 100vh;
    background:
      radial-gradient(circle, #171717 1px, transparent 1.4px) 0 0 / 22px 22px,
      radial-gradient(80% 60% at 50% 20%, #0d0d0d 0%, transparent 70%),
      var(--bg);
  }

  main {
    position: relative;
    min-height: 100vh;
    max-width: 920px;
    margin: 0 auto;
    padding: 32px 28px 36px;
    display: flex;
    flex-direction: column;
  }

  main::before {
    content: "";
    position: absolute;
    inset: 0;
    background: radial-gradient(60% 50% at 50% 45%, rgba(5, 5, 5, 0.94) 0%, rgba(5, 5, 5, 0.55) 55%, transparent 100%);
    pointer-events: none;
    z-index: -1;
  }

  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }

  .domain {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: var(--soft);
  }

  .wall {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 48px 0 40px;
  }

  .eyebrow {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.18em;
    color: var(--soft);
  }

  .eyebrow-line {
    width: 28px;
    height: 1px;
    background: var(--soft);
  }

  .count {
    margin: 20px 0 20px;
    font-size: clamp(92px, 18vw, 186px);
    line-height: 0.8;
    letter-spacing: -0.015em;
    color: var(--fg);
    white-space: nowrap;
  }

  .count.small {
    font-size: clamp(68px, 13vw, 140px);
    line-height: 0.95;
  }

  .release {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--soft);
  }

  .cycle {
    margin-top: 44px;
    max-width: 580px;
  }

  .track {
    position: relative;
    height: 10px;
    border-radius: 99px;
    background: #141414;
    box-shadow: inset 0 0 0 1px #252525;
  }

  .use {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 99px 0 0 99px;
    background: var(--fg);
    transition: width 0.3s var(--ease);
  }

  .pause {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 0 99px 99px 0;
    background: repeating-linear-gradient(90deg, #343434 0 2px, transparent 2px 7px);
    overflow: hidden;
  }

  .marker {
    position: absolute;
    top: -6px;
    width: 2px;
    height: 22px;
    margin-left: -1px;
    border-radius: 99px;
    background: var(--fg);
    box-shadow: 0 0 0 4px rgba(5, 5, 5, 0.9);
    transition: left 0.4s linear;
  }

  .cycle-labels {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 16px;
    margin-top: 14px;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.09em;
    color: var(--mute);
  }

  .cycle-labels span:nth-child(2) {
    text-align: center;
  }

  .cycle-labels span:last-child {
    text-align: right;
  }

  .cycle-labels b {
    color: var(--fg);
    font-weight: 700;
  }

  .bottom {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 32px;
    padding-top: 24px;
    border-top: 1px solid var(--line);
  }

  .why {
    max-width: 52ch;
  }

  .reason {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--soft);
  }

  .rule {
    margin: 8px 0 0;
    font-size: 11px;
    line-height: 1.5;
    color: var(--mute);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    flex: none;
  }

  .actions .pill {
    height: 46px;
    padding: 0 24px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .post {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 36px 0 28px;
  }

  .post iframe {
    width: 100%;
    max-width: 550px;
    border: 0;
    border-radius: 16px;
    color-scheme: light;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6);
  }

  .opening {
    flex: 1;
    display: grid;
    place-items: center;
    font-size: 28px;
    color: var(--mute);
  }

  @media (max-width: 700px) {
    main {
      padding: 22px 18px 26px;
    }

    .wall {
      padding: 40px 0 32px;
    }

    .count {
      margin: 16px 0 16px;
    }

    .cycle {
      margin-top: 34px;
    }

    .bottom {
      flex-direction: column;
      align-items: flex-start;
      gap: 20px;
    }

    .actions {
      width: 100%;
    }

    .actions .pill {
      flex: 1;
      padding: 0 16px;
    }

    .cycle-labels {
      grid-template-columns: 1fr 1fr;
    }

    .cycle-labels span:nth-child(2) {
      text-align: right;
    }

    .cycle-labels span:last-child {
      display: none;
    }
  }
</style>
