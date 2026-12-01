// Shared by index.html and settings.html: storage, time zone math, search.

// ---------- Time zones ----------

// Canonical ID as this browser spells it (Chrome says Asia/Calcutta for
// Asia/Kolkata), or null if the zone isn't supported. Compare zones with this.
const canonCache = new Map();
function canon(zone) {
    if (!zone) return null;
    if (!canonCache.has(zone)) {
        let id = null;
        try { id = new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone; } catch {}
        canonCache.set(zone, id);
    }
    return canonCache.get(zone);
}

const LOCAL = canon(Intl.DateTimeFormat().resolvedOptions().timeZone) || 'UTC';

// Cities people look for that aren't a time zone ID themselves.
const ALIASES = [
    ['San Jose', 'America/Los_Angeles'], ['San Francisco', 'America/Los_Angeles'],
    ['Seattle', 'America/Los_Angeles'], ['Portland', 'America/Los_Angeles'],
    ['Las Vegas', 'America/Los_Angeles'], ['San Diego', 'America/Los_Angeles'],
    ['Salt Lake City', 'America/Denver'], ['Dallas', 'America/Chicago'],
    ['Houston', 'America/Chicago'], ['Austin', 'America/Chicago'],
    ['Minneapolis', 'America/Chicago'], ['Washington', 'America/New_York'],
    ['Boston', 'America/New_York'], ['Atlanta', 'America/New_York'],
    ['Miami', 'America/New_York'], ['Philadelphia', 'America/New_York'],
    ['Montreal', 'America/Toronto'], ['Ottawa', 'America/Toronto'],
    ['Calgary', 'America/Edmonton'], ['Rio de Janeiro', 'America/Sao_Paulo'],
    ['Reykjavik', 'Atlantic/Reykjavik'], ['Edinburgh', 'Europe/London'],
    ['Manchester', 'Europe/London'], ['Bergen', 'Europe/Oslo'],
    ['Trondheim', 'Europe/Oslo'], ['Stavanger', 'Europe/Oslo'],
    ['Tromsø', 'Europe/Oslo'], ['Kristiansand', 'Europe/Oslo'],
    ['Gothenburg', 'Europe/Stockholm'], ['Göteborg', 'Europe/Stockholm'],
    ['Malmö', 'Europe/Stockholm'], ['Aarhus', 'Europe/Copenhagen'],
    ['Munich', 'Europe/Berlin'], ['Frankfurt', 'Europe/Berlin'],
    ['Hamburg', 'Europe/Berlin'], ['Barcelona', 'Europe/Madrid'],
    ['Milan', 'Europe/Rome'], ['Geneva', 'Europe/Zurich'],
    ['Krakow', 'Europe/Warsaw'], ['Kyiv', 'Europe/Kyiv'],
    ['Saint Petersburg', 'Europe/Moscow'], ['Tel Aviv', 'Asia/Jerusalem'],
    ['Abu Dhabi', 'Asia/Dubai'], ['Mumbai', 'Asia/Kolkata'],
    ['Delhi', 'Asia/Kolkata'], ['New Delhi', 'Asia/Kolkata'],
    ['Bangalore', 'Asia/Kolkata'], ['Bengaluru', 'Asia/Kolkata'],
    ['Kolkata', 'Asia/Kolkata'], ['Chennai', 'Asia/Kolkata'],
    ['Hyderabad', 'Asia/Kolkata'], ['Ho Chi Minh City', 'Asia/Ho_Chi_Minh'],
    ['Hanoi', 'Asia/Bangkok'], ['Beijing', 'Asia/Shanghai'],
    ['Shenzhen', 'Asia/Shanghai'], ['Osaka', 'Asia/Tokyo'],
    ['Kyoto', 'Asia/Tokyo'], ['Busan', 'Asia/Seoul'],
    ['Canberra', 'Australia/Sydney'], ['Wellington', 'Pacific/Auckland'],
    ['Cape Town', 'Africa/Johannesburg'], ['Kathmandu', 'Asia/Kathmandu'],
];

// Browsers still report some zones by old IDs (Chrome: Asia/Calcutta); show
// today's city names for those.
const RENAMED = {
    'Asia/Calcutta': 'Kolkata', 'Asia/Saigon': 'Ho Chi Minh City', 'Asia/Katmandu': 'Kathmandu',
    'Asia/Rangoon': 'Yangon', 'Europe/Kiev': 'Kyiv', 'Asia/Ulan_Bator': 'Ulaanbaatar',
    'America/Godthab': 'Nuuk', 'Atlantic/Faeroe': 'Faroe Islands', 'Asia/Dacca': 'Dhaka',
};

function cityOf(zone) {
    if (RENAMED[zone]) return RENAMED[zone];
    const fixed = /^Etc\/GMT([+-]\d+)$/.exec(zone);
    if (fixed) return offsetLabel(-60 * Number(fixed[1]));
    if (zone === 'UTC' || zone === 'Etc/UTC' || zone === 'Etc/GMT') return 'UTC';
    return zone.split('/').pop().replace(/_/g, ' ');
}

const fmtCache = new Map();
function fmt(key, make) {
    if (!fmtCache.has(key)) fmtCache.set(key, make());
    return fmtCache.get(key);
}

// Wall clock in a zone: { y, mo, d, h, mi, s, off } with off in minutes east of UTC.
function wall(zone, date) {
    const parts = fmt('wall|' + zone, () => new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
    })).formatToParts(date);
    const n = (type) => Number(parts.find((p) => p.type === type).value);
    const name = fmt('off|' + zone, () => new Intl.DateTimeFormat('en-US', {
        timeZone: zone, timeZoneName: 'longOffset',
    })).formatToParts(date).find((p) => p.type === 'timeZoneName').value;
    const m = /([+-])(\d{1,2}):?(\d{2})?/.exec(name); // "GMT+05:30", or "GMT" for UTC
    const off = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
    return { y: n('year'), mo: n('month'), d: n('day'), h: n('hour') % 24, mi: n('minute'), s: n('second'), off };
}

const pad = (n) => String(n).padStart(2, '0');
const MINUS = '−';

function signed(min) {
    const a = Math.abs(min);
    return (min < 0 ? MINUS : '+') + Math.floor(a / 60) + (a % 60 ? ':' + pad(a % 60) : '');
}
function offsetLabel(min) { return min ? 'UTC' + signed(min) : 'UTC'; }

// "14:05" / "2:05 PM"; `short` drops ":00" in 12-hour mode ("2 PM").
function clockText(w, h12, short = false) {
    if (!h12) return pad(w.h) + ':' + pad(w.mi);
    const h = w.h % 12 || 12;
    const ap = w.h < 12 ? 'AM' : 'PM';
    return (short && !w.mi ? h : h + ':' + pad(w.mi)) + ' ' + ap;
}

// Hours used for colouring, as whole hours 0-23; ranges are [start, end) and
// may wrap past midnight. Work wins over awake; outside awake is night.
// The defaults give work 08-17, morning/evening 07-08 and 17-23, night 23-07.
const DEFAULT_HOURS = { workStart: 8, workEnd: 17, dayStart: 7, dayEnd: 23 };

function normHours(h) {
    if (!h || typeof h !== 'object') return null;
    const out = {};
    for (const k in DEFAULT_HOURS) {
        const v = Number(h[k]);
        out[k] = Number.isInteger(v) && v >= 0 && v <= 24 ? v % 24 : DEFAULT_HOURS[k];
    }
    return out;
}

function inRange(h, start, end) {
    return start <= end ? h >= start && h < end : h >= start || h < end;
}

// Day band for an hour: 'work', 'edge' (morning/evening) or 'night'.
function band(h, hours = DEFAULT_HOURS) {
    if (inRange(h, hours.workStart, hours.workEnd)) return 'work';
    if (inRange(h, hours.dayStart, hours.dayEnd)) return 'edge';
    return 'night';
}

// ---------- Search ----------

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let INDEX = null;
function buildIndex() {
    const zones = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).slice();
    if (!zones.includes('UTC')) zones.push('UTC');
    const seen = new Set();
    const out = [];
    const add = (label, zone) => {
        const id = canon(zone);
        if (!id) return;
        const key = fold(label) + '|' + id;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ label, zone, key: fold(label), id: fold(zone) });
    };
    for (const z of zones) add(cityOf(z), z);
    for (const [label, zone] of ALIASES) add(label, zone);
    return out;
}

// Matches city names, zone IDs ("america/den") and fixed offsets ("UTC+5").
function search(q) {
    q = fold(q.trim());
    if (!q) return [];
    // "UTC+5", "gmt-3", "+2": whole-hour fixed offsets (Etc/GMT-5 is UTC+5).
    const off = /^(?:utc|gmt)?\s*([+\-−])\s*(\d{1,2})$/.exec(q);
    if (off) {
        const hours = Number(off[2]) * (off[1] === '+' ? 1 : -1);
        if (hours >= -12 && hours <= 14) {
            const zone = hours === 0 ? 'UTC' : 'Etc/GMT' + (hours > 0 ? '-' : '+') + Math.abs(hours);
            if (canon(zone)) return [{ label: offsetLabel(hours * 60), zone }];
        }
    }
    INDEX ||= buildIndex();
    const scored = [];
    for (const e of INDEX) {
        let score;
        if (e.key.startsWith(q)) score = 0;
        else if (e.key.split(/[\s-]/).some((w) => w.startsWith(q))) score = 1;
        else if (e.key.includes(q)) score = 2;
        else if (q.length > 2 && e.id.includes(q.replace(/ /g, '_'))) score = 3;
        else continue;
        scored.push([score, e]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1].label.localeCompare(b[1].label));
    return scored.slice(0, 8).map(([, e]) => e);
}

// ---------- Settings ----------
// Same keys and shapes as the first version so saved settings carry over:
// locations: [{ id, name, timeZone }], hourFormat: "24" | "12", screenFlash: bool
// (now read as gentle protection).
// Added since: showLocal, showClocks, seconds, signage, dim (bools, see TOGGLES), theme
// (theme.js), lang (i18n.js), protection (PROTECTIONS; replaces screenFlash),
// hours (DEFAULT_HOURS shape) and per-location `hours` overriding it.

// First visit: your own city, then New York, Berlin and Kolkata (skipping
// any that share your time zone).
function defaultLocations() {
    const list = [{ name: cityOf(LOCAL), timeZone: LOCAL }];
    for (const [name, timeZone] of [['New York', 'America/New_York'], ['Berlin', 'Europe/Berlin'], ['Kolkata', 'Asia/Kolkata']]) {
        if (canon(timeZone) && !list.some((l) => canon(l.timeZone) === canon(timeZone))) list.push({ name, timeZone });
    }
    return list;
}

function readJSON(key, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(key));
        return v ?? fallback;
    } catch {
        return fallback;
    }
}

function getLocations() {
    const list = readJSON('locations', null);
    return (Array.isArray(list) ? list : defaultLocations())
        .filter((l) => l && canon(l.timeZone))
        .map((l) => ({
            name: String(l.name || '').trim() || cityOf(l.timeZone),
            timeZone: l.timeZone,
            hours: normHours(l.hours),
        }));
}

function setLocations(list) {
    localStorage.setItem('locations', JSON.stringify(
        list.map((l, i) => ({ id: 'clock-' + i, name: l.name, timeZone: l.timeZone, ...(l.hours && { hours: l.hours }) }))));
}

function getHours() { return normHours(readJSON('hours', null)) || { ...DEFAULT_HOURS }; }
function setHours(h) { localStorage.setItem('hours', JSON.stringify(h)); }

function getHourFormat() { return localStorage.getItem('hourFormat') === '12' ? '12' : '24'; }
function setHourFormat(f) { localStorage.setItem('hourFormat', f); }

// On/off settings and their defaults.
const TOGGLES = { showLocal: true, showClocks: true, seconds: false, signage: false, dim: false };
function getToggle(key) {
    const v = readJSON(key, TOGGLES[key]);
    return typeof v === 'boolean' ? v : TOGGLES[key];
}
function setToggle(key, on) { localStorage.setItem(key, JSON.stringify(on)); }

// Burn-in protection: 'gentle' slowly moves the picture. There used to be a
// colour flash too ('flash', and before that screenFlash: true); it did
// nothing against burn-in, so those now read as 'gentle'.
const PROTECTIONS = ['none', 'gentle'];
function getProtection() {
    const v = localStorage.getItem('protection');
    if (PROTECTIONS.includes(v)) return v;
    if (v === 'flash') return 'gentle';
    return readJSON('screenFlash', false) === true ? 'gentle' : 'none';
}
function setProtection(v) {
    localStorage.setItem('protection', v);
    localStorage.removeItem('screenFlash');
}

const THEMES = ['auto', 'light', 'dark', 'hacker', 'christmas'];
function getTheme() { const v = localStorage.getItem('theme'); return THEMES.includes(v) ? v : 'auto'; }

// What Santa says in the Christmas theme: `santaSays` holds the device's own
// lines (JSON array; empty = he says nothing); without it he uses the defaults
// in the page's language. Lines are trimmed, empty ones dropped, at most
// SANTA_LINES of SANTA_LEN characters. Saving the defaults removes the key, so
// the defaults keep following the language.
const SANTA_LINES = 10, SANTA_LEN = 30;
const santaDefaults = () => t('santaSaysDefault').split('\n');
function cleanSantaSays(list) {
    return (Array.isArray(list) ? list : [])
        .filter((x) => typeof x === 'string')
        .map((x) => x.replace(/\s+/g, ' ').trim().slice(0, SANTA_LEN).trim())
        .filter(Boolean)
        .slice(0, SANTA_LINES);
}
function customSantaSays() {
    const v = readJSON('santaSays', null);
    return Array.isArray(v) ? cleanSantaSays(v) : null;
}
function getSantaSays() { return customSantaSays() ?? santaDefaults(); }
function setSantaSays(lines) {
    const list = cleanSantaSays(lines);
    if (list.join('\n') === santaDefaults().join('\n')) localStorage.removeItem('santaSays');
    else localStorage.setItem('santaSays', JSON.stringify(list));
}

const SETTINGS_KEYS = ['locations', 'hourFormat', 'screenFlash', 'protection', 'showLocal', 'showClocks',
    'seconds', 'signage', 'dim', 'theme', 'lang', 'hours', 'santaSays'];
// Also stored, and kept by a reset: presets, activePreset, presetBack (see Presets).
function resetSettings() { for (const k of SETTINGS_KEYS) localStorage.removeItem(k); }

// ---------- Share links ----------
//
// "Share setup" puts the settings in the URL fragment of the clock page.
// Opening such a link applies it once: it's saved to localStorage, stripped
// from the address bar and an undo toast is shown. The link describes the
// whole setup; anything left out gets its default. Links are a public
// contract: only add keys, never change the meaning of existing ones.
// Format: `&`-separated `key=value`:
//
//   p=Europe/Oslo_Trondheim~America/Los+Angeles_San+Jose__9-17-7-23
//        places, `~`-separated, in order. Each is `zone[_name[_hours]]`:
//        zone is the time zone ID with `_` written as `+` (IDs have no
//        spaces; a real `+`, as in Etc/GMT+5, is `%2B`); name is left empty
//        when it's the zone's own city name; hours as for h=. Always written,
//        `p=` alone means no places.
//   h=8-17-7-23   hours: work start-end, awake start-end (whole hours)
//   f=12          12-hour clock
//   o=cs          on/off settings that are on: l = show your time zone,
//                 c = show clocks, s = seconds, k = signage (no buttons or
//                 pointer; for screens nobody touches), d = dim outside working
//                 hours. Written only if they differ from the defaults (l and c on).
//   t=hacker      theme: light, dark, hacker or christmas (auto if left out)
//   b=gentle      screen protection: gentle (none if left out; the retired
//                 b=flash reads as gentle)
//   l=no          language, always written: "auto" is resolved to what the
//                 sender sees, so the setup looks the same everywhere.
//   a=Team+Asia   the name of the sender's preset; left out for the default
//                 names. The recipient's preset gets it.
//   s=Ho+ho+ho%21_God+jul%21
//                 what Santa says (Christmas theme), `_`-separated lines
//                 escaped like names; `s=` alone means he says nothing.
//                 Written only with t=christmas and only if the sender
//                 changed them from the defaults.
//
// The recipient opens a link as a preset (see openSetup): t=, l=, b=, s= and the
// screen letters k and d of o= are the device's, applied only by a link that
// turns signage on (setting up a wall screen).
//
// Links use only letters, digits and `-_~+%&=/` (and `.` inside zones):
// chat apps decide where a pasted link ends and many stop at `,` or `:` or
// trim trailing `.!)'`, so names escape those. Unknown keys, unknown zones and
// malformed parts are ignored.

const OPT_LETTERS = { l: 'showLocal', c: 'showClocks', s: 'seconds', k: 'signage', d: 'dim' };

const encName = (n) => encodeURIComponent(n)
    .replace(/[!'()*._~]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, '+');
const decName = (n) => {
    try { return decodeURIComponent(n.replace(/\+/g, ' ')); } catch { return ''; }
};
const encZone = (z) => z.replace(/\+/g, '%2B').replace(/_/g, '+');
const decZone = (z) => {
    try { return decodeURIComponent(z.replace(/\+/g, '_')); } catch { return ''; }
};
const encHours = (h) => [h.workStart, h.workEnd, h.dayStart, h.dayEnd].join('-');
const decHours = (v) => {
    const n = v.split('-');
    if (n.length !== 4) return null;
    return normHours({ workStart: n[0], workEnd: n[1], dayStart: n[2], dayEnd: n[3] });
};
const sameHours = (a, b) => encHours(a) === encHours(b);

function encPlace(l, withHours = true) {
    let tok = encZone(l.timeZone);
    const hrs = withHours && l.hours;
    const name = l.name === cityOf(l.timeZone) ? '' : encName(l.name);
    if (name || hrs) tok += '_' + name;
    if (hrs) tok += '_' + encHours(l.hours);
    return tok;
}
function decPlace(tok) {
    const [z, name = '', hrs = ''] = tok.split('_');
    const zone = decZone(z);
    if (!canon(zone)) return null;
    return {
        name: decName(name).trim().slice(0, 60) || cityOf(zone),
        timeZone: zone,
        hours: hrs ? decHours(hrs) : null,
    };
}

// Places are split on ~. Some apps re-encode a link's ~ as %7E when they
// pass it on; a name's own ~ is %7E too, so split there only where a time
// zone follows. A zone keeps its / as is (or is UTC), while a name's / is
// %2F, so a name like "A~Europe/Paris" stays whole.
const zoneAhead = (part) => {
    const z = part.split('_')[0];
    return (z.includes('/') || z === 'UTC') && !!canon(decZone(z));
};
function splitPlaces(v) {
    return (v ? v.split('~') : []).flatMap((tok) => tok.split(/%7E/i).reduce((acc, part) => {
        if (acc.length && !zoneAhead(part)) acc[acc.length - 1] += '%7E' + part;
        else acc.push(part);
        return acc;
    }, []));
}

function encodeSetup() {
    const parts = [];
    parts.push('p=' + getLocations().map((l) => encPlace(l)).join('~'));
    const hours = getHours();
    if (!sameHours(hours, DEFAULT_HOURS)) parts.push('h=' + encHours(hours));
    if (getHourFormat() === '12') parts.push('f=12');
    const opts = Object.keys(OPT_LETTERS).filter((c) => getToggle(OPT_LETTERS[c])).join('');
    const defaults = Object.keys(OPT_LETTERS).filter((c) => TOGGLES[OPT_LETTERS[c]]).join('');
    if (opts !== defaults) parts.push('o=' + opts);
    if (getTheme() !== 'auto') parts.push('t=' + getTheme());
    const says = getTheme() === 'christmas' && customSantaSays();
    if (says) parts.push('s=' + says.map(encName).join('_')); // [] is a list too: s= alone
    if (getProtection() !== 'none') parts.push('b=' + getProtection());
    parts.push('l=' + currentLang());
    const name = activePreset().name;
    if (!DEFAULT_PRESET_NAMES.includes(name)) parts.push('a=' + encName(name));
    return parts.join('&');
}

function shareUrl() {
    return new URL('./', location.href).href + '#' + encodeSetup();
}

// Settings from a link as { key: raw localStorage value, or null to remove }.
function decodeSetup(hash) {
    const out = {};
    for (const k of SETTINGS_KEYS) out[k] = null;
    let isSetup = false;
    for (const part of hash.split('&')) {
        const i = part.indexOf('=');
        if (i < 0) continue;
        const k = part.slice(0, i), v = part.slice(i + 1);
        if (k === 'p') {
            isSetup = true;
            const places = splitPlaces(v).map(decPlace).filter(Boolean);
            out.locations = JSON.stringify(places.map((l, n) => ({
                id: 'clock-' + n, name: l.name, timeZone: l.timeZone, ...(l.hours && { hours: l.hours }),
            })));
        } else if (k === 'h') {
            const h = decHours(v);
            if (h && !sameHours(h, DEFAULT_HOURS)) out.hours = JSON.stringify(h);
        } else if (k === 'f') {
            if (v === '12') out.hourFormat = '12';
        } else if (k === 'o') {
            for (const [c, key] of Object.entries(OPT_LETTERS)) {
                const on = v.includes(c);
                if (on !== TOGGLES[key]) out[key] = JSON.stringify(on);
            }
        } else if (k === 't') {
            if (THEMES.includes(v) && v !== 'auto') out.theme = v;
        } else if (k === 'b') {
            if (v === 'gentle' || v === 'flash') out.protection = 'gentle';
        } else if (k === 'l') {
            if (I18N[v]) out.lang = v;
        } else if (k === 's') {
            out.santaSays = JSON.stringify(cleanSantaSays(v.split('_').map(decName)));
        }
    }
    return isSetup ? out : null; // not one of our links without p=
}

// The preset name a setup link carries (a=), or ''.
function decodeSetupName(hash) {
    const part = hash.split('&').find((x) => x.startsWith('a='));
    return part ? cleanName(decName(part.slice(2))) : '';
}

// Shared times: a moment or a block of hours picked in the table, sent to
// someone else. They use their own keys and never touch the recipient's
// settings (a link with w= is not a setup link, even with other keys):
//   w=29751840    start, in whole minutes since 1970-01-01 UTC
//   n=2           length in whole hours, 1-24; left out for a single moment
//   m=Europe/Oslo~America/Los+Angeles_San+Jose
//                 the sender's places, as in p= but without hours
function encodeTime(start, hours, places) {
    const parts = ['w=' + Math.floor(start / 60e3)];
    if (hours) parts.push('n=' + hours);
    if (places.length) parts.push('m=' + places.map((l) => encPlace(l, false)).join('~'));
    return parts.join('&');
}

function timeUrl(start, hours, places) {
    return new URL('./', location.href).href + '#' + encodeTime(start, hours, places);
}

// { start: ms, hours: 0-24, places: [{ name, timeZone }] }, or null.
function decodeTime(hash) {
    const v = {};
    for (const part of hash.split('&')) {
        const i = part.indexOf('=');
        if (i > 0) v[part.slice(0, i)] = part.slice(i + 1);
    }
    if (!/^\d{1,9}$/.test(v.w || '')) return null;
    const n = Number(v.n);
    return {
        start: Number(v.w) * 60e3,
        hours: Number.isInteger(n) && n >= 1 && n <= 24 ? n : 0,
        places: splitPlaces(v.m).map(decPlace).filter(Boolean).slice(0, 20)
            .map(({ name, timeZone }) => ({ name, timeZone })),
    };
}

// Writes { key: value|null } to localStorage; returns what was there before.
function writeSettings(values) {
    const before = {};
    for (const k in values) {
        before[k] = localStorage.getItem(k);
        if (values[k] == null) localStorage.removeItem(k);
        else localStorage.setItem(k, values[k]);
    }
    return before;
}

// ---------- Presets ----------
//
// A preset is a named copy of the settings that say what to show
// (PRESET_KEYS: places, hours, clock options), so one device can keep a setup
// per team and open a shared link without losing its own. The look and the
// wall-screen settings (DEVICE_KEYS) belong to the device, not to a preset.
//
// The preset in use lives in the plain keys, so everything else reads them
// as before. `presets` is [{ id, name, values, shared?, temp? }] (values as
// raw localStorage strings) and `activePreset` the id in use; that preset's
// `values` are refreshed from the plain keys whenever presets are read, so
// they're never stale. A `temp` preset is a shared setup opened from a link
// and not kept yet: it's dropped when you switch away, and `presetBack` is
// the id to go back to. A first visit, or a device from before presets, gets
// one preset named "My setup" holding what it had.

const PRESET_KEYS = ['locations', 'hours', 'hourFormat', 'showLocal', 'showClocks', 'seconds'];
const DEVICE_KEYS = SETTINGS_KEYS.filter((k) => !PRESET_KEYS.includes(k));
// Default names, in every language: shown in the current language and never
// sent in links.
const MY_SETUP_NAMES = Object.values(I18N).map((s) => s.mySetup);
const SHARED_SETUP_NAMES = Object.values(I18N).map((s) => s.sharedSetup);
const DEFAULT_PRESET_NAMES = [...MY_SETUP_NAMES, ...SHARED_SETUP_NAMES];
function presetName(p) {
    const n = cleanName(p.name);
    if (MY_SETUP_NAMES.includes(n) || (!n && !p.shared)) return t('mySetup');
    if (SHARED_SETUP_NAMES.includes(n) || !n) return t('sharedSetup');
    return n;
}

// A device that has never been set up (read before anything writes presets).
// A link opened there is applied in full and kept, as before presets: that's
// how a kiosk that loads a link on every start was set up.
let NEW_DEVICE = localStorage.getItem('presets') === null && localStorage.getItem('locations') === null;

const newPresetId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const cleanName = (n) => String(n ?? '').trim().slice(0, 40);

function liveValues() {
    const v = {};
    for (const k of PRESET_KEYS) v[k] = localStorage.getItem(k);
    return v;
}

// { list, id }: every preset, and the id of the one in use.
function getPresets() {
    let list = readJSON('presets', null);
    list = (Array.isArray(list) ? list : []).filter((p) => p && typeof p.id === 'string'
        && p.values && typeof p.values === 'object');
    let id = localStorage.getItem('activePreset');
    const fresh = !list.length;
    if (fresh) list = [{ id: newPresetId(), name: t('mySetup'), values: {} }];
    if (!list.some((p) => p.id === id)) id = list[0].id;
    for (const p of list) p.name = presetName(p);
    list.find((p) => p.id === id).values = liveValues();
    if (fresh) savePresets({ list, id });
    return { list, id };
}

function savePresets({ list, id }) {
    localStorage.setItem('presets', JSON.stringify(list));
    localStorage.setItem('activePreset', id);
}

const activePreset = (s = getPresets()) => s.list.find((p) => p.id === s.id);

// Puts preset `id` in use: its values go to the plain keys, and a temp
// preset that isn't the one chosen is dropped.
function usePreset(s, id) {
    s.list = s.list.filter((p) => !p.temp || p.id === id);
    const p = s.list.find((x) => x.id === id);
    const values = {};
    for (const k of PRESET_KEYS) values[k] = p.values[k] ?? null;
    writeSettings(values);
    s.id = id;
    if (!p.temp) localStorage.removeItem('presetBack');
    savePresets(s);
    return p;
}

function switchPreset(id) {
    const s = getPresets();
    if (s.list.some((p) => p.id === id) && id !== s.id) usePreset(s, id);
}

// A copy of the preset in use, put in use under a new name.
function duplicatePreset() {
    const s = getPresets();
    let n = s.list.length + 1;
    const taken = new Set(s.list.map((p) => p.name));
    while (taken.has(t('presetN', { n }))) n++;
    const p = { id: newPresetId(), name: t('presetN', { n }), values: { ...activePreset(s).values } };
    s.list.push(p);
    usePreset(s, p.id);
    return p;
}

function renamePreset(id, name) {
    const s = getPresets();
    const p = s.list.find((x) => x.id === id);
    if (p && cleanName(name)) { p.name = cleanName(name); savePresets(s); }
}

// The last preset can't be deleted; deleting the one in use moves to another.
function deletePreset(id) {
    const s = getPresets();
    if (s.list.length < 2) return;
    if (id === s.id) usePreset(s, s.list.find((p) => p.id !== id && !p.temp).id);
    s.list = s.list.filter((p) => p.id !== id);
    savePresets(s);
}

// Keeps the shared setup that's being looked at as a preset of its own.
function keepShared() {
    const s = getPresets();
    const p = activePreset(s);
    if (!p.temp) return;
    delete p.temp;
    localStorage.removeItem('presetBack');
    savePresets(s);
}

// Leaves the shared setup for the preset that was in use before it.
function backFromShared() {
    const s = getPresets();
    const back = s.list.find((p) => p.id === localStorage.getItem('presetBack') && !p.temp)
        || s.list.find((p) => !p.temp);
    if (back) usePreset(s, back.id);
    else { delete activePreset(s).temp; savePresets(s); }
}

// The preset that "Back" goes to while a shared setup is being looked at.
function presetBackName(s = getPresets()) {
    const back = s.list.find((p) => p.id === localStorage.getItem('presetBack') && !p.temp)
        || s.list.find((p) => !p.temp);
    return back ? back.name : '';
}

// What a preset shows, independent of how it's stored, so a link can be
// matched against the presets already there.
function presetSig(values) {
    const json = (k) => { try { return JSON.parse(values[k]); } catch { return null; } };
    const toggle = (k) => { const v = json(k); return typeof v === 'boolean' ? v : TOGGLES[k]; };
    const locs = Array.isArray(json('locations')) ? json('locations') : defaultLocations();
    return JSON.stringify([
        locs.filter((l) => l && canon(l.timeZone)).map((l) => {
            const h = normHours(l.hours);
            return [canon(l.timeZone), String(l.name || '').trim() || cityOf(l.timeZone), h && encHours(h)];
        }),
        encHours(normHours(json('hours')) || DEFAULT_HOURS),
        values.hourFormat === '12',
        toggle('showLocal'), toggle('showClocks'), toggle('seconds'),
    ]);
}

// Opens a setup link (decodeSetup's values, and the name from a=).
// A preset showing the same is put in use. Otherwise the link becomes a temp
// preset to look at, keep or leave, unless it's for a wall screen (signage
// in the link or on the device): nobody is there to choose, and the screen
// loads the same link on every start, so it's kept straight away. Only a
// link that turns signage on, or one opened on a new device (NEW_DEVICE),
// sets up the device's look and screen settings.
// Returns 'same', 'switched', 'shared' (temp) or 'kept'.
function openSetup(values, name) {
    const screen = values.signage === 'true' || NEW_DEVICE;
    if (screen) {
        const device = {};
        for (const k of DEVICE_KEYS) device[k] = values[k];
        writeSettings(device);
    }
    const part = {};
    for (const k of PRESET_KEYS) part[k] = values[k];
    const s = getPresets();
    const sig = presetSig(part);
    const match = s.list.find((p) => presetSig(p.values) === sig);
    if (match) {
        if (match.id === s.id) return 'same';
        usePreset(s, match.id);
        return 'switched';
    }
    const cur = activePreset(s);
    // A new device: the link becomes its one preset instead of a second one.
    if (NEW_DEVICE && !cur.temp) {
        cur.values = part;
        if (cleanName(name)) cur.name = cleanName(name);
        usePreset(s, cur.id);
        NEW_DEVICE = false;
        return 'kept';
    }
    const temp = !screen && !getToggle('signage');
    const p = { id: newPresetId(), name: cleanName(name) || t('sharedSetup'), values: part, shared: true };
    if (temp) p.temp = true;
    s.list.push(p);
    if (temp && !cur.temp) localStorage.setItem('presetBack', cur.id);
    usePreset(s, p.id);
    return temp ? 'shared' : 'kept';
}

// ---------- Offline ----------

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------- Toast ----------
// Both pages have a #toast with #toast-text and #toast-action.

let toastTimer;
function showToast(text, action, ms = 4000) {
    document.getElementById('toast-text').textContent = text;
    const btn = document.getElementById('toast-action');
    btn.hidden = !action;
    if (action) {
        btn.textContent = action.label;
        btn.onclick = () => { hideToast(); action.run(); };
    }
    const toastEl = document.getElementById('toast');
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms);
}
function hideToast() {
    const toastEl = document.getElementById('toast');
    toastEl.classList.remove('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 300);
}
