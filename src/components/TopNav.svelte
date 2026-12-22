<script lang="ts">
  import { i18n } from "#i18n";

  import Logo from "@/components/Logo.svelte";

  let { page }: { page: "week" | "options" } = $props();
</script>

<header>
  <Logo />
  <nav aria-label={i18n.t("mainNav")}>
    <a href="/week.html" aria-current={page === "week" ? "page" : undefined}>{i18n.t("week")}</a>
    <a href="/options.html" aria-current={page === "options" ? "page" : undefined}>{i18n.t("settings")}</a>
  </nav>
</header>

<style>
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    min-height: 32px;
  }

  nav {
    display: flex;
    gap: 4px;
  }

  a {
    padding: 7px 13px;
    border-radius: 99px;
    font-size: 12px;
    color: var(--mute);
    text-decoration: none;
    transition: color 0.16s;
  }

  a:hover {
    color: var(--fg);
  }

  a[aria-current] {
    color: var(--fg);
    font-weight: 700;
    box-shadow: inset 0 0 0 1px var(--dim);
  }
</style>
