# world-clock

World clock with a 24-hour planner at clock.apphub.casa. Main use: office wall
screens left running for weeks; phones and laptops second.

## Layout

No build, no dependencies, no third-party requests (system fonts, plus
self-hosted VT323 in `fonts/` for the hacker theme — SIL OFL, keep
`fonts/OFL-VT323.txt`; Dancing Script Bold for the Christmas theme's
headings only, never the times or table — SIL OFL, keep
`fonts/OFL-DancingScript.txt`), so it works offline. Keep it that way.

- `index.html` + `script.js` — clocks and the 24-hour table.
- `settings.html` + `settings.js` — settings page: one column, two from
  1200 px (`.settings-grid` with two `.col`s). Places reorder by dragging
  the grip (pointer events, so touch too) or with arrow keys on it. The
  "Install as app" card uses `beforeinstallprompt` where offered (Chrome,
  Edge), else shows how via the browser menu; hidden when already installed.
- `common.js` — time zone math, search, settings storage, share links,
  the toast (`showToast`). Shared.
- `i18n.js` — all UI strings (`en`, `no`; same keys in both) and `t()` /
  `applyI18n()`, wired via `data-i18n`, `-html`, `-title`, `-aria`, `-placeholder`.
- `theme.js` — loaded in `<head>` so the theme applies before first paint.
- `styles.css` — one stylesheet; themes are `[data-theme]` blocks of CSS
  variables. The fill-the-screen layout is the `min-width: 900px and
  min-height: 560px` media block; `fitTable()` shrinks table text if 24 rows
  still don't fit, but not below `MIN_TD_PX` (13 px): then the table scrolls
  inside its card (`.table-scroll.scrolls`, sticky headings) and goes back to
  the top after a minute left alone. Below 760 px tall the clocks shrink more.
- Christmas theme (dark: warm brown, cream text, metallic gold `--gold-metal`
  for headings and buttons, a static CSS bokeh background; red and green only
  in the drawings): the drawings that move (Santa, manger, elves, and
  a tree `<template>` that `script.js` copies into each `.d-tree`) are inline
  SVG in `index.html`, animated from `styles.css`; `decor/` holds the static
  tiles (lights, snow edges). The sleigh (five reindeer with two-segment legs)
  and the snow (`.snowfall` canvas, `snowfall()` in `script.js`, ~30 fps,
  max 80 crystals) are after javalin.io's Christmas theme. Santa flies by the
  CSS animation `fly` (150 s loop); the top-bar Santa button (Christmas only,
  hidden with reduced motion) and the S key restart it via `sendSanta()` in
  `script.js`; while he's in view they add a one-pass copy instead
  (`.d-santa.extra`, `fly-once`, at most 15). `sleighDust()` drops gold
  `.s-dust` sparkles behind every sleigh in view, into the front layer. `sayNext()` picks a new
  line each time the speech bubble pops up and sizes the bubble to it. Only `index.html` has the `.decor` layers (back:
  behind everything; front: the elves), so settings gets the colours only.
  Animate with transform/opacity only (wall screens), and SVG parts inside a
  `transform="translate(...)"` group take `transform-origin` in that group's
  own coordinates.
- `sw.js`, `manifest.webmanifest`, `icons/` — offline/PWA.

## Deploy

Cloudflare **Pages** project `world-clock` (not a Worker), output dir = repo
root. Push to `main` deploys production (clock.apphub.casa, clock.haxxor.xyz);
every branch gets `https://<branch>.world-clock-en0.pages.dev`. Iterate on a
branch and check the preview before touching `main`. Agent sessions can read
Pages deployments via the Cloudflare API but can't change anything.

Pages serves pretty URLs: `/settings.html` 308-redirects to `/settings`,
`/index.html` to `/`. Use `curl -L` when checking a preview, and remember it
when touching the service worker.

## Settings (`localStorage`)

Plain keys, compatible with the first version: `locations`
(`[{ id, name, timeZone, hours? }]`), `hourFormat` (`"24"`/`"12"`),
`showLocal`, `showClocks`, `seconds`, `signage`, `dim` (JSON bools, defaults
in `TOGGLES`), `protection` (`none`/`gentle`; the retired `flash` and the old
`screenFlash: true` read as `gentle`), `theme` (`auto`/`light`/`dark`/`hacker`/`christmas`),
`lang` (`auto`/`en`/`no`), `hours` (`DEFAULT_HOURS` shape), `santaSays` (what Santa
says in the Christmas theme: JSON array of lines, `[]` = nothing, absent = the defaults in the
page's language, `santaSaysDefault` in `i18n.js`; a device key, shared as `s=` only
with `t=christmas`). Every key must be listed in `SETTINGS_KEYS`
(reset, share-link import and undo rely on it). Render user text with
`textContent` — names (places and presets) can come from share links.

Presets (`common.js`, "Presets"): `PRESET_KEYS` (places, hours, hour format,
showLocal, showClocks, seconds) belong to a preset; the rest (`DEVICE_KEYS`:
theme, lang, signage, protection, dim) to the device. The preset in use stays
in the plain keys above, so nothing else needs to know about presets;
`presets` (`[{ id, name, values, shared?, temp? }]`), `activePreset` and
`presetBack` are stored beside them, and `getPresets()` refreshes the active
preset's `values` from the plain keys on every read. Existing devices get one
"My setup" preset on first load. Default names (`mySetup`, `sharedSetup`) are
shown in the current language and never put in links. Changes save to the
preset in use at once; the settings page remembers where you started (`start`
in `settings.js`) to show "Changed", offer Undo changes, and make "Save as
new" move the changes to the new preset and put the old one back. A new key belongs in
`SETTINGS_KEYS` and, if it says what to show rather than how this screen
behaves, in `PRESET_KEYS` too.

First visit (no `locations` key): your own city, New York, Berlin, Kolkata
(`defaultLocations()`, skipping duplicates of your zone); "show your time
zone" is on by default.

Hours: whole hours 0–23, ranges `[start, end)` that may wrap midnight; work wins
over awake, outside awake is night. Defaults 08–17 / 07–23 reproduce the
original colouring exactly.

## Share links

`encodeSetup()` / `decodeSetup()` in `common.js`; the format is documented
above them. Links are a **public contract**: only add keys, never change the
meaning of existing ones. The clock page opens a link once (`takeHash` →
`openSetup`) and strips the fragment: a link matching a preset puts that one in
use; a new one becomes a temp preset with a banner in the top bar (Keep / Back
to …), unless it's for a wall screen (signage in the link or on the device),
where it's kept straight away. A link opened on a device never set up
(`NEW_DEVICE`) is applied in full as its only preset, as before presets
(kiosks loading a link on every start). Otherwise only a link with signage on
applies the device keys (theme, language, screen settings). `a=` carries the preset name.

Shared times (`encodeTime()` / `decodeTime()`: `w=` start in minutes since
epoch, `n=` hours, `m=` sender's places) are a separate link kind under the
same contract: never written to settings, shown in the `#shared` banner, kept
in the address bar until closed. A link with `w=` is never a setup link.

Selection in the table: `sel` in `script.js` holds row instants, not row
indexes, so it survives the hourly rebuild (`clampSelection`). The action bar
sits in the table head on large screens and is moved to `<body>` on small ones
(the card's `backdrop-filter` breaks `position: fixed` inside it).

## Time zones

- Compare zones via `canon()` — Chrome reports legacy IDs (`Asia/Calcutta` for
  `Asia/Kolkata`). Display names for such legacy IDs come from `RENAMED`.
- Offsets come from `longOffset` so half-hour zones work; day labels compare
  calendar dates, not offsets.
- `Etc/GMT-5` is UTC**+5** (POSIX sign flip).
- Table rows are real instants (`start + i h`), so DST changes and dates come
  out right; don't go back to `setHours`.
- Extra searchable cities go in `ALIASES`.

## Service worker

Network-first for everything (the app is several files; cache-first would mix
new HTML with old JS). The network fetch uses `cache: 'no-cache'`: on
clock.apphub.casa Cloudflare's zone Browser Cache TTL (4 h) overrides Pages'
`max-age=0` for CSS/JS, so a plain `fetch` would serve stale files from the
HTTP cache. Cache keys are normalised to the pretty URLs; redirected
responses are never served to navigations. Bump `CACHE` only when changing the
precache list or strategy. Wall screens also reload around 04:00 if the app
files changed (`checkForUpdate` in `script.js`) — add new app files to both
`PRECACHE` and `APP_FILES`.

## Testing

Serve the repo root over http (`python3 -m http.server`) and drive it with
Playwright: set `timezoneId` (e.g. `Europe/Oslo`) on the context, use
`page.clock.install()` for fixed dates (DST: late March/October in Europe,
late September/early April in Auckland), and block service workers locally
(`serviceWorkers: 'block'`) unless testing them. Check viewports from 320 px
phones to 3840×2160 — on screens ≥ 900×560 the page must not scroll. Offline
behaviour is best tested on the Pages preview, where the redirects exist.
Stop the local server with `fuser -k 8765/tcp`.
