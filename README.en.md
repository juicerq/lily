<img src="public/icon.svg" width="64" height="64" alt="Lily logo">

# Lily

[Português](README.md) · English · [Español](README.es.md)

Only X minutes of each site every Y of time.

A Firefox and Zen extension with a monochrome interface and data stored in your browser. Built with Svelte 5, TypeScript and WXT.

[Download the latest version](https://github.com/juicerq/lily/releases/latest) · [Rules and architecture (Portuguese)](docs/spec.md) · [MIT license](LICENSE)

Available in English, Spanish and Brazilian Portuguese. The interface follows your browser language, with English for unsupported languages. Dates follow the interface language; times use 24-hour notation in your local time zone, and the week starts on Monday.

## How it works

Set how much time each site may take in a cycle: for example, 10 minutes of YouTube every 1h. The cycle starts on first use after the previous cycle expired. When the 10 minutes run out, Lily blocks the site until the hour is complete; unused minutes expire.

- **Rule per site:** X minutes every Y of time, with cycles of 30 min, 1h, 2h, 4h, 8h, 12h or 24h. X must be less than Y. A limit of 0 always blocks the site.
- **On-demand cycle:** starts on first use after the previous cycle. If the tab stays active across the boundary, the new cycle starts exactly at the boundary.
- **Usage tracking:** counts in the active tab of the focused window. Pauses after 60s without interaction, unless media is playing.
- **Warnings:** a notification 1 min before a site’s time runs out.

### Your week

The week page opens with the total and one column of dots per day, where each dot stands for a few minutes. The table shows time and blocked attempts for each site on each day, and the map shows the hours when they happened. Click a site to highlight only its data. Save or copy a PNG receipt showing only listed sites.

![Week page with dot columns per day, a site by day table, an hour map and PNG receipt](docs/images/week.png)

Open it from the popup or settings. History keeps the last 12 weeks.

### In the browser bar

The popup shows the current tab’s time left in the cycle, with one dot per minute for limits of 5 to 30 minutes, each site’s rule and when the next cycle begins.

<img src="docs/images/popup.png" width="340" alt="Lily popup with 6 minutes left on Twitch in this cycle and the rule of 10 minutes every 1 hour">

### When it is time to stop

The block page shows the countdown to the next cycle, how much of the cycle is use and how much is pause, and explains the site’s rule. If someone shares an X or Instagram post, “View just this post” shows that post without the feed or unlocking the site. Instagram profiles work the same way with “View just this profile”.

![YouTube block page with countdown to the new cycle, dots for use and pause in the cycle and close tab action](docs/images/blocked.png)

The screenshots use the real extension interface with sample data.

## Install

### Zen

1. Download the `.xpi` file from [Releases](https://github.com/juicerq/lily/releases/latest).
2. In `about:config`, set `xpinstall.signatures.required` to `false` to allow the unsigned package.
3. In `about:addons`, open the gear menu → **Install Add-on From File** and choose the `.xpi`.

After installation, the browser checks [`updates.json`](updates.json) for new versions published in this repository.

### Firefox

Requires Firefox 140 or newer.

## Privacy

Settings, usage counters, the last 12 weeks of history and diagnostics stay in local browser storage. History includes time by domain for sites outside your list to suggest new sites; it never leaves your browser, and the exported image shows only listed sites. Lily does not send usage data to servers, uses no analytics and bundles its fonts. The browser checks GitHub to update installations from the `.xpi`. Embedded posts or profiles load from X or Instagram when you choose to view them.

Permissions allow Lily to observe tabs and navigation to track usage and redirect blocked sites, detect inactivity, schedule limit and warning alarms, store data and show notifications. See the [specification (Portuguese)](docs/spec.md).

## License

Code is under the [MIT license](LICENSE). Doto and Space Mono fonts are distributed under the SIL Open Font License; their license texts are in [`public/fonts`](public/fonts).
