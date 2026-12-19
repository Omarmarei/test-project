/**
 * Onboarding (RELAY step 13c) in an old engine: what a TV opens on its first start (no
 * `?screen=`), walked by the remote's keys from the built bundle on file://, once in English
 * and once in Arabic. e2e/onboarding.spec.ts walks the same flow in current Chromium; here it
 * runs in Chromium 68:
 * 1. A fresh start: the app's database is deleted from a blank page of the same file:// origin
 *    (`BLANK_URL`), so no earlier run's source skips onboarding. The start waits for the
 *    profile from the query worker (a spinner, `data-ready="false"`); the walk times it.
 * 2. Language (English, or ArrowRight to العربية: `<html dir="rtl">` after it), the terms'
 *    "I agree" (ArrowRight from their first key point, LEFT in Arabic), "New here", the free trial (a store build that never had a config counts its own, so it is
 *    always asked here; the buttons' row is mirrored in Arabic: LEFT goes to "Not now" there),
 *    "Your choices" (ArrowUp to the backup's row, OK turns it on; the reports stay off), source
 *    type (ArrowDown to the M3U link), the form.
 * 3. OK on the playlist field gives its input DOM focus (what opens a TV's keyboard). The link
 *    to the harness's fixture playlist is typed without `http://` (the form adds it) as CDP
 *    `char` events: `Input.insertText` is missing in Chromium 53. Backspace deletes inside the
 *    field instead of going back, and OK (key 13) ends the edit.
 * 4. "Add source": loading, then done with the fixture's counts (`data-n`), through the real
 *    data workers. The profile read back from IndexedDB holds the source `s1` and the language.
 * 5. "Start watching" opens the one viewer's "Who's watching?" (step 96w: the store build always
 *    introduces it, once), the focus on its own "Start watching", every word in its box; OK there
 *    opens the live screen (RELAY step 14a) in the language picked, with the
 *    fixture's live channels, and a relaunch skips onboarding to it. The walk leaves the live
 *    screen only once its data requests have all answered (`data-pending="0"`): leaving while
 *    the workers were still in the database once left Chromium 53 (on CI) with a delete that
 *    never answered.
 * 6. The live screen by the TV's keys (RELAY step 14c, live.ts): ArrowDown, CH− (a window of 9
 *    rows further), CH+, to the rail (LEFT, or RIGHT in Arabic), down to the fifth category, OK
 *    (its channels), Back to the rail, and Back again: the exit dialog on Tizen ("Stay" closes
 *    it), `PalmSystem.platformBack()` on webOS. The rail, the rows and now/next are checked
 *    against the fixture and its guide.
 * 7. The grid guide (RELAY step 23e, guide.ts): back to the list's first channel, UP to the
 *    header's "Guide", OK; then ArrowDown, a programme on (RIGHT, or LEFT in Arabic), CH−, three
 *    programmes on (the view moves past now), six back (the view gone by, step 25c), and Back to
 *    the list. At each step every cell, slot label and the now line is measured against
 *    GUIDE_LAYOUT from the timeline's inline start, the cells are checked against the fixture's
 *    guide, and the archive marks against its channels' catch-up (`markFailures`).
 * 8. The movies screen (RELAY step 26b, movies.ts): CH+ and up to the list's first channel, up to
 *    the header, along it to "Movies" (RIGHT, or LEFT in Arabic), OK; then ArrowDown, CH− (a page
 *    of 3 rows), a tile along the row, twice towards the inline start to the rail, down to the
 *    Arabic category, OK, Back to the rail and Back to the header. At each step in the screen its
 *    grid is measured against MOVIES_LAYOUT from the inline start, each tile's title and poster
 *    checked against the fixture (the posters drawn, decoded at their files' size; the movies
 *    without one, or whose poster fails, show the title), and the rail and the focused tile.
 * 9. The settings (RELAY step 35e, settings.js) and Settings › "Prayer times" (step 69e1w): down
 *    to its row, OK (no city yet: one row), OK, which loads cities.js and opens the city picker;
 *    OK gives its field DOM focus, the city's name is typed as `char` events (`mecca`, or «مكة»
 *    in Arabic: Makkah alone), OK ends the edit on the first result, OK picks it, and the page
 *    shows its ten rows with Makkah's id on the city's. The picker is measured by its own boxes
 *    (the field, the title, the rows; a name cut). Back twice to the header.
 * Each screen on the way is measured as in the e2e test (1920x1080, the safe area, no label
 * cut), and the form, done, who-intro, live, category, (Tizen) exit, guide, movies, settings, city picker and
 * prayer screens are saved as screenshots.
 * At every step the focus engine (`window.__LABLO_TEST__`, step 14b) and the screen drawing it
 * must agree.
 *
 * The steps, the probes and the evaluation are unit-tested; `runOnboarding` drives a real
 * engine over CDP.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CdpClient } from './cdp';
import type { Engine } from './engines';
import { chromeMajor } from './engines';
import type { DataCheck, ListedCategory, ListedFilmCategory } from './fixture';
import { FIXTURE_ORIGIN } from './fixture';
import { SAFE_AREA, VIEWPORT, list } from './gallery';
import type { GridView } from './guide';
import { GRID_VIEW_FUNCTION, GUIDE_BOXES, GUIDE_COMPACT_SHAPE, GUIDE_LABELS, GUIDE_NORMAL, GUIDE_ROWS, GUIDE_SLOT, cursorFailures, gridFailures, markFailures, programmeStart, scheduleFailures, utcTime } from './guide';
import type { LiveView } from './live';
import type { LookId, LookView } from './looks';
import { LOOKS, LOOK_VIEW_FUNCTION, SEED_RESULT, lookFailures, lookOf, seedExpression } from './looks';
import type { MoviesView } from './movies';
import { MOVIES_BOXES, MOVIES_LABELS, MOVIES_VIEW_FUNCTION, moviesFailures } from './movies';
import { CHANNELS_VISIBLE, LIVE_BOXES, LIVE_CATEGORY, LIVE_LABELS, LIVE_VIEW_FUNCTION, PLATFORM_BACK_STUB, TV_KEYS, listedEntry, railFailures, rowFailures, rowsFilled, shownCount, unfilledRows } from './live';
import type { FontScript, RunOptions, TvPlatform } from './scenario';
import { FONT_FACES_FUNCTION, delay, evaluateFonts, fontsSettled, pressKey, readProbe, waitForProbe, watchErrors } from './scenario';

export type WalkLanguage = 'en' | 'ar';
/** English first: the engine's own locale is English, so English is the language preselected. */
export const WALK_LANGUAGES: readonly WalkLanguage[] = ['en', 'ar'];

/** What a TV opens: no `?screen=`, so the start screen (apps/tv/src/data/params.ts `readScreen`). */
export function onboardingUrl(variant: string, platform: TvPlatform): string {
  return `file:///app/${variant}/${platform}/index.html?keyboard=native`;
}

/** A page of the apps' file:// origin with no app on it, next to the staged variants. */
export const BLANK_PAGE = 'blank.html';
export const BLANK_URL = `file:///app/${BLANK_PAGE}`;

export function stageBlankPage(root: string): void {
  writeFileSync(path.join(root, BLANK_PAGE), '<!DOCTYPE html>\n<title>Lablo engines: a page with no app</title>\n');
}

/** The app's database (packages/data `DB_NAME`), its profile store and the profile's key. */
export const APP_DATABASE = { name: 'lablo', profileStore: 'profile', profileKey: 'current', answersStore: 'kv', answersKey: 'tv.answers' } as const;

/** The playlist field's input (apps/tv onboarding `fieldDomId('playlist')`). */
export const PLAYLIST_INPUT = 'onboarding-playlist';

/** The fixture playlist's link as a user types it: no `http://`, the form adds it. */
export function playlistLink(check: Pick<DataCheck, 'file'>): string {
  return `${FIXTURE_ORIGIN.replace(/^http:\/\//, '')}/${check.file}`;
}

/** The name the form gives a source without one: the link's host. */
export const SOURCE_NAME = new URL(FIXTURE_ORIGIN).hostname;

/** The boxes and labels of `layout()` in e2e/onboarding.spec.ts (test/engines-onboarding.test.ts keeps them equal). */
export const LAYOUT_BOXES = '.z-button, .onboarding__type, .z-field, .z-progress, .z-spinner, .onboarding__title, .onboarding__text, .onboarding__note, .onboarding__counts, .onboarding__steps, .onboarding__mark';
export const LAYOUT_LABELS = '.z-button__label, .onboarding__type-label, .onboarding__title, .z-field__label, .z-field__note';

/** The city picker's boxes and labels (step 69e1w; apps/tv cities/city-picker.css): the field, the title, each city's row; a name cut. */
export const CITY_BOXES = '.z-field, .city-picker__title, .city-picker__row';
export const CITY_LABELS = '.city-picker__title, .z-field__label, .z-field__note, .city-picker__name';

/** The intro's boxes and labels (step 96w; apps/tv startup/who.css): the title, its line, the tiles, "Start watching"; a name cut. */
export const WHO_BOXES = '.who__title, .who__line, .who__tile, .z-button';
export const WHO_LABELS = '.who__title, .who__line, .who__name, .z-button__label';

/** Onboarding and the live screen as the harness sees them. */
export interface WalkState extends LiveView {
  readonly href: string;
  /** The document the walk marked before navigating away (`STALE_MARK`): not the relaunched page yet. */
  readonly stale: boolean;
  readonly userAgent: string;
  readonly bootError: string;
  /** `[data-testid=onboarding][data-ready=true]`: the profile has been read and a screen shows. */
  readonly onboarding: boolean;
  /** `[data-testid=live][data-status=ready]`: the live screen shows its channels. */
  readonly live: boolean;
  /** The live screen has no data request in flight (`data-pending="0"`): its workers are done with the database. */
  readonly liveIdle: boolean;
  /**
   * The live screen's channel count for the category on show (its header's `data-n`; null elsewhere,
   * and while the licence's countdown holds the header's slot: `shownCount` reads the rail's chip then).
   */
  readonly liveCount: number | null;
  /** `[data-testid=guide-screen][data-ready=true]`: the grid guide shows (RELAY step 23e). */
  readonly guide: boolean;
  /** The guide has no data request in flight and no ask waiting for the view to rest (`data-pending="0"`). */
  readonly guideIdle: boolean;
  /** The guide's time cursor (`data-time`, UTC minutes; null elsewhere). */
  readonly time: number | null;
  /** The grid's first row (`data-top`; null elsewhere). */
  readonly gridTop: number | null;
  /** The grid as drawn (null: no guide screen). */
  readonly grid: GridView | null;
  /** `[data-testid=movies-screen][data-status=ready]`: the movies screen shows its grid (RELAY step 26b). */
  readonly movies: boolean;
  /** The movies screen has no read, rest or poster download in flight (`data-pending="0"`). */
  readonly moviesIdle: boolean;
  /** The movies screen's rail entry on show and its grid's first row (null elsewhere). */
  readonly moviesCategory: number | null;
  readonly moviesTop: number | null;
  /** The movies screen as drawn (null: none). */
  readonly films: MoviesView | null;
  /** `[data-testid=settings-screen]`: the settings show, their file loaded (RELAY step 35e: settings.js). */
  readonly settings: boolean;
  /** `[data-testid=who-start]`: "Who's watching?" shows as the one viewer's intro, startup.js loaded (RELAY step 96w). */
  readonly intro: boolean;
  /** `[data-testid=city-picker][data-ready=true]`: the city picker shows, cities.js loaded (RELAY step 69c2). */
  readonly picker: boolean;
  /** The picker's field text (`data-query`), how many cities it found (`data-count`), and the first one's GeoNames id (null elsewhere). */
  readonly query: string | null;
  readonly found: number | null;
  readonly firstCity: string | null;
  /** Settings › "Prayer times" (RELAY step 69e1): its row count, and its city row's `data-value` (the city's id; '' with none set; null elsewhere). */
  readonly prayerRows: number | null;
  readonly city: string | null;
  /** `data-screen`, `data-zone`, `data-index` and `data-language` of onboarding, the live screen or the guide; onboarding's and the picker's `data-editing`. */
  readonly screen: string | null;
  readonly zone: string | null;
  readonly index: number | null;
  readonly editing: string | null;
  readonly language: string | null;
  /** The focus engine's `screen/zone/index` (`window.__LABLO_TEST__.focusPath()`; null without the hook or a screen). */
  readonly hook: string | null;
  /** `<html dir>`. */
  readonly dir: string;
  /** `document.activeElement`: its id, or its tag name without one. */
  readonly active: string | null;
  /** What the playlist field holds (null when it isn't on screen). */
  readonly value: string | null;
  /** The loading screen's `data-phase`, and the failed screen's `data-code`. */
  readonly phase: string | null;
  readonly error: string | null;
  /** The done screen's `data-n`: live, films, series (null elsewhere). */
  readonly counts: readonly [number, number, number] | null;
  readonly viewport: readonly [number, number];
  readonly scroll: readonly [number, number];
  readonly outside: readonly string[];
  readonly cut: readonly string[];
  readonly fontsStatus: string | null;
  readonly fonts: string | null;
  /** The live screen's look: the theme's marks and colours, its rows or tiles (step 82f; null elsewhere). */
  readonly look: LookView | null;
}

/** Evaluated inside the page on every engine, so it is plain ES5 (a unit test parses it at ecmaVersion 5). */
export const WALK_EXPRESSION = `(function () {
  ${FONT_FACES_FUNCTION}
  ${LIVE_VIEW_FUNCTION}
  ${GRID_VIEW_FUNCTION}
  ${MOVIES_VIEW_FUNCTION}
  ${LOOK_VIEW_FUNCTION}
  var SAFE = ${JSON.stringify(SAFE_AREA)};
  function all(selector) {
    return Array.prototype.slice.call(document.querySelectorAll(selector));
  }
  function name(el) {
    return el.getAttribute('class') + ': ' + (el.textContent || '').slice(0, 40);
  }
  function count(id) {
    var el = document.querySelector('[data-testid="' + id + '"]');
    return el ? Number(el.getAttribute('data-n')) : null;
  }
  var root = document.documentElement;
  var ob = document.querySelector('[data-testid="onboarding"]');
  var live = document.querySelector('[data-testid="live"]');
  var guide = document.querySelector('[data-testid="guide-screen"]');
  var movies = document.querySelector('[data-testid="movies-screen"]');
  var settings = document.querySelector('[data-testid="settings-screen"]') || document.querySelector('[data-testid="lazy-loading"]');
  var picker = document.querySelector('[data-testid="city-picker"]');
  var who = document.querySelector('[data-testid="who"]');
  var shown = ob || live || guide || movies || settings || picker || who;
  var outside = [];
  all(live ? '${LIVE_BOXES}' : guide ? '${GUIDE_BOXES}' : movies ? '${MOVIES_BOXES}' : picker ? '${CITY_BOXES}' : who ? '${WHO_BOXES}' : '${LAYOUT_BOXES}').forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (r.left < SAFE.left || r.top < SAFE.top || r.right > SAFE.right + 0.5 || r.bottom > SAFE.bottom + 0.5) outside.push(name(el));
  });
  var cut = all(live ? '${LIVE_LABELS}' : guide ? '${GUIDE_LABELS}' : movies ? '${MOVIES_LABELS}' : picker ? '${CITY_LABELS}' : who ? '${WHO_LABELS}' : '${LAYOUT_LABELS}')
    .filter(function (el) { return el.scrollWidth > el.clientWidth + 1; })
    .map(name);
  var view = liveView(live);
  var grid = gridView(guide);
  var films = moviesView(movies);
  var time = guide ? guide.getAttribute('data-time') : null;
  var hook = window.__LABLO_TEST__;
  var liveCount = live ? live.querySelector('[data-testid="live-meta"] [data-n]') : null;
  var input = document.getElementById('${PLAYLIST_INPUT}');
  var editor = ob || picker;
  var firstCity = picker ? picker.querySelector('[data-testid="city-0"]') : null;
  var prayer = document.querySelector('[data-testid="prayer-times"]');
  var cityRow = document.querySelector('[data-testid="prayer-city"]');
  var status = document.querySelector('[data-testid="load-status"]');
  var error = document.querySelector('[data-testid="load-error"]');
  var active = document.activeElement;
  var done = count('done-live');
  var boot = document.getElementById('boot-error');
  return JSON.stringify({
    href: location.href,
    stale: window.__labloStale === true,
    userAgent: navigator.userAgent,
    bootError: boot ? boot.textContent : '',
    onboarding: ob !== null && ob.getAttribute('data-ready') === 'true',
    live: live !== null && live.getAttribute('data-status') === 'ready',
    liveIdle: live !== null && live.getAttribute('data-status') === 'ready' && live.getAttribute('data-pending') === '0',
    liveCount: liveCount ? Number(liveCount.getAttribute('data-n')) : null,
    guide: guide !== null && guide.getAttribute('data-ready') === 'true',
    guideIdle: guide !== null && guide.getAttribute('data-ready') === 'true' && guide.getAttribute('data-pending') === '0',
    time: time === null || time === '' ? null : Number(time),
    gridTop: grid ? grid.top : null,
    grid: grid,
    movies: movies !== null && movies.getAttribute('data-status') === 'ready',
    moviesIdle: movies !== null && movies.getAttribute('data-status') === 'ready' && movies.getAttribute('data-pending') === '0',
    moviesCategory: films ? films.category : null,
    moviesTop: films ? films.top : null,
    films: films,
    settings: document.querySelector('[data-testid="settings-screen"]') !== null,
    intro: who !== null && who.querySelector('[data-testid="who-start"]') !== null,
    picker: picker !== null && picker.getAttribute('data-ready') === 'true',
    query: picker ? picker.getAttribute('data-query') : null,
    found: picker ? Number(picker.getAttribute('data-count')) : null,
    firstCity: firstCity ? firstCity.getAttribute('data-id') : null,
    prayerRows: prayer ? Number(prayer.getAttribute('data-count')) : null,
    city: cityRow ? cityRow.getAttribute('data-value') : null,
    screen: shown ? shown.getAttribute('data-screen') : null,
    zone: shown ? shown.getAttribute('data-zone') : null,
    index: shown && shown.hasAttribute('data-index') ? Number(shown.getAttribute('data-index')) : null,
    editing: editor ? editor.getAttribute('data-editing') : null,
    language: shown ? shown.getAttribute('data-language') : null,
    hook: hook && hook.focusPath ? hook.focusPath() : null,
    category: view.category,
    top: view.top,
    heading: view.heading,
    licence: view.licence,
    chips: view.chips,
    rows: view.rows,
    railSide: view.railSide,
    dialog: view.dialog,
    platformBack: view.platformBack,
    clock: view.clock,
    dir: root.getAttribute('dir') || '',
    active: active ? active.id || active.tagName : null,
    value: input ? input.value : null,
    phase: status ? status.getAttribute('data-phase') : null,
    error: error ? error.getAttribute('data-code') : null,
    counts: done === null ? null : [done, count('done-movies'), count('done-series')],
    viewport: [window.innerWidth, window.innerHeight],
    scroll: [root.scrollWidth, root.scrollHeight],
    outside: outside,
    cut: cut,
    fontsStatus: document.fonts ? document.fonts.status : null,
    fonts: fonts(),
    look: lookView(live)
  });
})()`;

/**
 * The app's config run is over (`window.__LABLO_TEST__.configIdle()`, step 30c1): none in progress
 * and none due; and no backup worker runs (`backupIdle()`, step 32c2: the look-up at a start with
 * no profile, an upload). True on a page without the hook (the blank page, a page that failed to
 * boot), and for a part the hook doesn't have.
 */
export const CONFIG_IDLE = `(function () {
  var hook = window.__LABLO_TEST__;
  var config = !hook || typeof hook.configIdle !== 'function' || hook.configIdle() === true;
  var backup = !hook || typeof hook.backupIdle !== 'function' || hook.backupIdle() === true;
  return JSON.stringify(config && backup);
})()`;

/** The longest a config run takes: its worker's start, the cached copy, the 3 s fetch, the write. */
export const CONFIG_IDLE_TIMEOUT_MS = 10_000;

/**
 * Waits (at most `CONFIG_IDLE_TIMEOUT_MS`) until the app's config worker, and any backup worker
 * (step 32c2), is out of the database before the walk leaves a page. The app starts one after its first screen paints (step 30b2); a
 * walk that fails right after a relaunch left that page while the worker was in IndexedDB, and
 * on Chromium 53 every later delete of the database stayed `pending` (CI, 2026-11-17).
 */
export async function untilConfigIdle(client: CdpClient): Promise<void> {
  await waitForProbe<boolean>(client, CONFIG_IDLE, (idle) => idle, CONFIG_IDLE_TIMEOUT_MS);
}

/** Marks the page before a relaunch: the same address loads again, and the old page must not count. */
export const STALE_MARK = `(function () { window.__labloStale = true; return JSON.stringify(true); })()`;

/**
 * Deletes the app's database from the blank page, then (`RESET_RESULT`) reads how it went:
 * `ok`, `error: <name>`, or `blocked` while a connection is still open (then `ok` once it closes).
 */
export const RESET_EXPRESSION = `(function () {
  window.__labloReset = 'pending';
  var request = indexedDB.deleteDatabase('${APP_DATABASE.name}');
  request.onsuccess = function () { window.__labloReset = 'ok'; };
  request.onerror = function () { window.__labloReset = 'error: ' + (request.error ? request.error.name : 'unknown'); };
  request.onblocked = function () { window.__labloReset = 'blocked'; };
  return JSON.stringify(location.href);
})()`;
export const RESET_RESULT = `JSON.stringify({ href: location.href, reset: window.__labloReset || 'none' })`;

/** Records each loading phase the screen shows (as `recordPhases` in the e2e test), from before "Add source". */
export const PHASES_EXPRESSION = `(function () {
  var seen = [];
  window.__labloPhases = seen;
  new MutationObserver(function () {
    var el = document.querySelector('[data-testid="load-status"]');
    var phase = el ? el.getAttribute('data-phase') : null;
    if (phase && seen[seen.length - 1] !== phase) seen.push(phase);
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
  return JSON.stringify(seen);
})()`;
export const PHASES_RESULT = `JSON.stringify(window.__labloPhases || null)`;

/** The stored profile, as much of it as the walk checks (never the link or a login). */
export interface StoredProfile {
  /** `[id, type, name]` of each source; null when there is no profile at all. */
  readonly sources: ReadonlyArray<readonly [string, string, string]> | null;
  readonly language: string | null;
  /** This TV's own answers to setup's questions (`kv`'s `tv.answers`), as `ANSWERED` puts them; `none` without a profile. */
  readonly answers: string;
  /** What went wrong reading it. */
  readonly error?: string;
}

/** What the walks answer: the trial started, the backup on, the reports left off. */
export const ANSWERED = 'trial yes, backup yes, reports no';

/**
 * Reads the profile from IndexedDB once the app has opened the database (an open without a
 * version before that would create an empty one). `PROFILE_RESULT` polls for the answer.
 */
export const PROFILE_EXPRESSION = `(function () {
  window.__labloProfile = null;
  function done(value) { window.__labloProfile = JSON.stringify(value); }
  function failed(error) { done({ sources: null, language: null, answers: 'none', error: String(error && error.name || error) }); }
  var open = indexedDB.open('${APP_DATABASE.name}');
  open.onerror = function () { failed(open.error); };
  open.onsuccess = function () {
    var db = open.result;
    try {
      var tx = db.transaction(['${APP_DATABASE.profileStore}', '${APP_DATABASE.answersStore}']);
      var request = tx.objectStore('${APP_DATABASE.profileStore}').get('${APP_DATABASE.profileKey}');
      var said = tx.objectStore('${APP_DATABASE.answersStore}').get('${APP_DATABASE.answersKey}');
      tx.oncomplete = function () {
        db.close();
        var doc = request.result ? request.result.doc : null;
        if (!doc) return done({ sources: null, language: null, answers: 'none' });
        var onboarding = doc.onboarding || {};
        var given = said.result || {};
        function word(answer) { return answer ? (answer.yes ? 'yes' : 'no') : 'unasked'; }
        done({
          sources: (doc.sources || []).map(function (s) { return [s.id, s.type, s.name]; }),
          language: onboarding.language === undefined ? null : onboarding.language,
          answers: 'trial ' + word(given.trialId) + ', backup ' + word(given.backup) + ', reports ' + word(given.reports)
        });
      };
      tx.onerror = function () { db.close(); failed(tx.error); };
    } catch (error) {
      db.close();
      failed(error);
    }
  };
  return JSON.stringify('reading');
})()`;
export const PROFILE_RESULT = `(function () { return window.__labloProfile || null; })()`;

/** Where the walk must be after a step: every field given must match. */
export interface Expectation {
  readonly onboarding?: boolean;
  readonly live?: boolean;
  readonly liveIdle?: boolean;
  readonly screen?: string;
  readonly zone?: string;
  readonly index?: number;
  /** The field being edited (`''`: none). */
  readonly editing?: string;
  /** `document.activeElement`'s id (or tag name). */
  readonly active?: string;
  readonly value?: string;
  readonly language?: string;
  readonly dir?: string;
  /** The live screen: the rail entry on show, the list's first row, the exit dialog, the webOS exits. */
  readonly category?: number;
  readonly top?: number;
  readonly dialog?: boolean;
  readonly platformBack?: number;
  /** The guide screen: it shows and has its data, the grid's first row, the time cursor (UTC minutes). */
  readonly guide?: boolean;
  readonly guideIdle?: boolean;
  readonly gridTop?: number;
  readonly time?: number;
  /** The movies screen: it shows and has settled, the rail entry on show, the grid's first row. */
  readonly movies?: boolean;
  readonly moviesIdle?: boolean;
  readonly moviesCategory?: number;
  readonly moviesTop?: number;
  /** The settings show (their file loaded, step 35e). */
  readonly settings?: boolean;
  /** "Who's watching?" shows as the one viewer's intro (step 96w). */
  readonly intro?: boolean;
  /** The city picker shows (cities.js loaded, step 69c2); the text in its field, the cities found, the first one's id. */
  readonly picker?: boolean;
  readonly query?: string;
  readonly found?: number;
  readonly firstCity?: string;
  /** Settings › "Prayer times" (step 69e1): its rows, and the city set ('' for none). */
  readonly prayerRows?: number;
  readonly city?: string;
}

export type Key = { readonly key: string; readonly keyCode: number };
/** The screens a walk saves: the typed form, the done screen, the one viewer's intro, the live screen, a category, the exit dialog (Tizen), the guide as it opens, later on and earlier, the movies screen and a category of it, the settings, the city picker with the city typed, and the prayer page with it set. */
export type WalkShot = 'form' | 'done' | 'who-intro' | 'live' | 'category' | 'exit' | 'guide' | 'guide-later' | 'guide-earlier' | 'movies' | 'movies-category' | 'settings' | 'cities' | 'prayer' | LookId | 'guide-compact' | 'file-done';
export const KEY = {
  enter: { key: 'Enter', keyCode: 13 },
  up: { key: 'ArrowUp', keyCode: 38 },
  down: { key: 'ArrowDown', keyCode: 40 },
  left: { key: 'ArrowLeft', keyCode: 37 },
  right: { key: 'ArrowRight', keyCode: 39 },
  backspace: { key: 'Backspace', keyCode: 8 },
} as const satisfies Record<string, Key>;

export type StepId =
  | 'start'
  | 'pick-arabic'
  | 'language'
  | 'to-agree'
  | 'agree'
  | 'new-here'
  | 'trial-other'
  | 'trial-back'
  | 'trial'
  | 'backup-on'
  | 'choices'
  | 'source-m3u'
  | 'source'
  | 'open-field'
  | 'type'
  | 'backspace'
  | 'end-edit'
  | 'to-add'
  | 'add'
  | 'pick-file'
  | 'who-intro'
  | 'start-watching'
  | 'relaunch'
  | 'live-down'
  | 'live-page-down'
  | 'live-page-up'
  | 'live-rail'
  | 'live-pick'
  | 'live-category'
  | 'live-back'
  | 'live-exit'
  | 'live-stay'
  | 'guide-list'
  | 'guide-header'
  | 'guide-open'
  | 'guide-down'
  | 'guide-next'
  | 'guide-page'
  | 'guide-later'
  | 'guide-earlier'
  | 'guide-back'
  | 'movies-list'
  | 'movies-header'
  | 'movies-to'
  | 'movies-open'
  | 'movies-down'
  | 'movies-page'
  | 'movies-next'
  | 'movies-rail'
  | 'movies-pick'
  | 'movies-category'
  | 'movies-back'
  | 'movies-close'
  | 'settings-to'
  | 'settings-open'
  | 'settings-prayer'
  | 'prayer-open'
  | 'city-open'
  | 'city-edit'
  | 'city-type'
  | 'city-done'
  | 'city-pick'
  | LookId
  | 'look-guide-header'
  | 'look-guide-open'
  | 'look-guide-back'
  | 'prayer-close'
  | 'settings-close';

/**
 * How a step checks the grid once there (RELAY step 23e): `open`, the screen as it opens (the
 * cursor on now, the view from its slot, the now line); `now`, the view still holding now;
 * `later`, the view moved on past now (no now line); `earlier` (step 25c), the view gone by
 * before now (no now line), with archive marks drawn. Each also measures the grid and checks its
 * rows, the focused cell and the archive marks.
 */
export type GridCheck = 'open' | 'now' | 'later' | 'earlier';

export interface WalkStep {
  readonly id: StepId;
  /** What the step does, for failure messages. */
  readonly label: string;
  /** Navigate to the app first (a start or a relaunch). */
  readonly navigate?: boolean;
  /** Evaluated in the page before the keys (a stand-in for a TV API). */
  readonly before?: string;
  /** Remote keys pressed, in order. */
  readonly keys?: readonly Key[];
  /** Typed into the input with DOM focus (CDP `char` events), after the keys. */
  readonly type?: string;
  readonly expect: Expectation;
  /** Measure the screen once there (and wait for its fonts): its name in failure messages. */
  readonly layout?: string;
  /** Check the live screen's rail and header against the fixture once there. */
  readonly rail?: boolean;
  /** Check the live screen's rows against the fixture once there (and wait for each to answer). */
  readonly rows?: boolean;
  /** Check the guide's grid once there: its geometry, its rows against the fixture, the focus. */
  readonly grid?: GridCheck;
  /** The guide's view the grid check expects (step 82f): Compact; the normal view without. */
  readonly compactGuide?: boolean;
  /** The rail entry whose channels the guide lists: `GUIDE_ENTRY` without (the looks' guide lists "All channels"). */
  readonly guideEntry?: number;
  /**
   * Before the step's start (step 82f): the stored profile's `player.options`, written from the
   * blank page (`seedExpression`); the step must `navigate`.
   */
  readonly seed?: Readonly<Record<string, string>>;
  /** Check the look's colours and its rows or tiles on the live screen once there (step 82f). */
  readonly look?: LookId;
  /**
   * The scripts whose faces a measured screen must have loaded (default Latin and Arabic: the
   * walk's screens draw both). An English look draws no Arabic, so the engine never loads an
   * Arabic face there (step 82f, seen on Chromium 68).
   */
  readonly fonts?: readonly FontScript[];
  /** Check the movies screen once there: its grid's geometry, its tiles and posters against the fixture, the rail, the focus. */
  readonly films?: boolean;
  /**
   * The keys move the guide's time cursor this many programmes on, along a row with the
   * fixture's hourly programmes: the step expects the cursor at that programme's start, worked
   * out from the cursor before the keys (`timeAfter`).
   */
  readonly along?: number;
  /** Save a screenshot of the screen once there. */
  readonly shot?: WalkShot;
  /** Which timeout applies: a start, a key, the load, or a key on the live screen (which waits for its data). */
  readonly wait: 'boot' | 'key' | 'load' | 'live';
}

/** The terms by keys, shared by every walk that passes them: from their first key point to "New here". */
export function agreeSteps(language: WalkLanguage) {
  const next = language === 'ar' ? KEY.left : KEY.right;
  return [
    { id: 'to-agree', label: `${next.key} to "I agree"`, keys: [next], expect: { screen: 'agree', zone: 'actions', index: 0 }, wait: 'key' },
    { id: 'agree', label: 'OK on "I agree"', keys: [KEY.enter], expect: { screen: 'used', zone: 'rows', index: 0 }, wait: 'key' },
  ] as const satisfies readonly WalkStep[];
}

/**
 * Setup's questions by keys, shared by every walk that passes them: from "New here" to the
 * source screen. The trial's comes first; "Your choices" opens with both rows off and "Continue"
 * focused. What was turned on is read from the stored answers (`ANSWERED`).
 */
export const QUESTION_STEPS = {
  // ("New here" waits a moment for the config, so this one gets a start's time.)
  newHere: { id: 'new-here', label: 'OK on "New here"', keys: [KEY.enter], expect: { screen: 'trial', zone: 'actions', index: 0 }, wait: 'boot' },
  trial: { id: 'trial', label: 'OK on "Start the trial"', keys: [KEY.enter], expect: { screen: 'choices', zone: 'actions', index: 0 }, wait: 'key' },
  backupOn: { id: 'backup-on', label: 'ArrowUp twice to the backup and OK', keys: [KEY.up, KEY.up, KEY.enter], expect: { screen: 'choices', zone: 'rows', index: 0 }, wait: 'key' },
  choices: { id: 'choices', label: 'ArrowDown twice to "Continue" and OK', keys: [KEY.down, KEY.down, KEY.enter], expect: { screen: 'source', zone: 'types', index: 0 }, wait: 'key' },
} as const satisfies Record<string, WalkStep>;

/**
 * The walk, by keys only. The engine's own locale is English, so English is preselected; in
 * Arabic the app is right to left after the pick, and LEFT/RIGHT swap along a row. The live
 * screen's CH+, CH− and Back keys are the platform's own.
 */
export function walkSteps(language: WalkLanguage, link: string, platform: TvPlatform): WalkStep[] {
  const ar = language === 'ar';
  const next = ar ? KEY.left : KEY.right;
  const back = ar ? KEY.right : KEY.left;
  const [toAgree, agreed] = agreeSteps(language);
  /** The live screen in the language picked, on the first channel. */
  const onLive: Expectation = { screen: 'live', zone: 'channels', index: 0, language, dir: ar ? 'rtl' : 'ltr' };
  const steps: WalkStep[] = [
    {
      id: 'start',
      label: 'the first start',
      navigate: true,
      expect: { onboarding: true, screen: 'language', zone: 'languages', index: 0, language: 'en' },
      layout: 'language',
      wait: 'boot',
    },
  ];
  if (ar) {
    steps.push({ id: 'pick-arabic', label: 'ArrowRight to العربية', keys: [KEY.right], expect: { screen: 'language', index: 1 }, wait: 'key' });
  }
  steps.push(
    {
      id: 'language',
      label: ar ? 'OK on العربية' : 'OK on English',
      keys: [KEY.enter],
      expect: { screen: 'agree', zone: 'points', index: 0, language, dir: ar ? 'rtl' : 'ltr' },
      layout: 'agree',
      wait: 'key',
    },
    toAgree,
    { ...agreed, layout: 'used' },
    { ...QUESTION_STEPS.newHere, layout: 'trial' },
    { id: 'trial-other', label: `${next.key} to "Not now"`, keys: [next], expect: { screen: 'trial', index: 1 }, wait: 'key' },
    { id: 'trial-back', label: `${back.key} back to "Start the trial"`, keys: [back], expect: { screen: 'trial', index: 0 }, wait: 'key' },
    { ...QUESTION_STEPS.trial, layout: 'choices' },
    { ...QUESTION_STEPS.backupOn, layout: 'choices, the backup on' },
    { ...QUESTION_STEPS.choices, layout: 'source' },
    // Step 96f1 (S1): "Use your phone" is the first row, then Xtream, then the M3U link.
    { id: 'source-m3u', label: 'ArrowDown twice to the M3U link', keys: [KEY.down, KEY.down], expect: { screen: 'source', index: 2 }, wait: 'key' },
    { id: 'source', label: 'OK on the M3U link', keys: [KEY.enter], expect: { screen: 'form', zone: 'fields', index: 0, value: '' }, wait: 'key' },
    {
      id: 'open-field',
      label: 'OK on the playlist field',
      keys: [KEY.enter],
      expect: { screen: 'form', editing: PLAYLIST_INPUT, active: PLAYLIST_INPUT },
      wait: 'key',
    },
    { id: 'type', label: `typing "${link}x"`, type: `${link}x`, expect: { editing: PLAYLIST_INPUT, value: `${link}x` }, wait: 'key' },
    {
      id: 'backspace',
      label: 'Backspace in the field',
      keys: [KEY.backspace],
      expect: { screen: 'form', editing: PLAYLIST_INPUT, active: PLAYLIST_INPUT, value: link },
      wait: 'key',
    },
    {
      id: 'end-edit',
      label: 'OK (key 13) in the field',
      keys: [KEY.enter],
      expect: { screen: 'form', zone: 'fields', index: 1, editing: '', active: 'BODY', value: link },
      layout: 'form',
      shot: 'form',
      wait: 'key',
    },
    { id: 'to-add', label: 'ArrowDown twice to "Add source"', keys: [KEY.down, KEY.down], expect: { screen: 'form', zone: 'actions', index: 0 }, wait: 'key' },
    { id: 'add', label: 'OK on "Add source"', keys: [KEY.enter], expect: { screen: 'done', zone: 'actions', index: 0 }, layout: 'done', shot: 'done', wait: 'load' },
    { ...introStep(language), shot: 'who-intro' },
    {
      id: 'start-watching',
      label: 'OK on the intro\'s "Start watching"',
      keys: [KEY.enter],
      expect: { ...onLive, live: true, liveIdle: true },
      shot: 'live',
      wait: 'boot',
    },
    {
      id: 'relaunch',
      label: 'the relaunch',
      navigate: true,
      expect: { ...onLive, live: true, liveIdle: true, onboarding: false, category: 0, top: 0 },
      layout: 'live',
      rail: true,
      rows: true,
      wait: 'boot',
    },
  );
  steps.push(
    ...liveSteps(language, platform),
    ...guideSteps(language, platform),
    ...moviesSteps(language, platform),
    ...settingsSteps(language, platform),
    ...lookSteps(language, platform),
  );
  return steps;
}

/** "Start watching" on the done screen: the one viewer's intro (step 96w), measured, the focus on its own "Start watching". The pairing walks that go on past the done screen take it too. */
export function introStep(language: WalkLanguage) {
  return {
    id: 'who-intro',
    label: 'OK on "Start watching"',
    keys: [KEY.enter],
    expect: { screen: 'who', zone: 'start', index: 0, intro: true, language, dir: language === 'ar' ? 'rtl' : 'ltr' },
    layout: 'intro',
    wait: 'boot',
  } as const satisfies WalkStep;
}

/** The rail entry whose channels the guide lists: the category the live steps end on. */
export const GUIDE_ENTRY = LIVE_CATEGORY;

/**
 * The grid guide by keys (RELAY step 23e), from the rail where the live steps end (category 5):
 * to the list's first channel, UP to the header's "Guide" (its first button), OK. In the grid:
 * ArrowDown, a programme on, CH− (a page of 9 rows), three programmes on, so the view moves past
 * now, six back, so the view is all gone by and draws the archive marks (step 25c: row 15 of the
 * page has catch-up), and Back to the list on the channel the guide had focused. Time runs to
 * the inline end: RIGHT in English, LEFT in Arabic. The steps along the time are on rows 1 and
 * 10, whose channels have the fixture's hourly programmes (onboarding.test.ts checks it).
 */
export function guideSteps(language: WalkLanguage, platform: TvPlatform): WalkStep[] {
  const tv = TV_KEYS[platform];
  const ar = language === 'ar';
  // The list is at the rail's inline end, and later programmes too.
  const toList = ar ? KEY.left : KEY.right;
  const later = ar ? KEY.left : KEY.right;
  const earlier = ar ? KEY.right : KEY.left;
  const paged = 1 + GUIDE_ROWS;
  const onGuide = (index: number, top: number): Expectation => ({ screen: 'guide', zone: 'grid', index, guide: true, guideIdle: true, gridTop: top, language, dir: ar ? 'rtl' : 'ltr' });
  const onLive = (zone: string, index: number, more: Expectation = {}): Expectation => ({ screen: 'live', zone, index, live: true, liveIdle: true, ...more });
  return [
    { id: 'guide-list', label: `${toList.key} to the list`, keys: [toList], expect: onLive('channels', 0, { category: GUIDE_ENTRY, top: 0 }), wait: 'live' },
    { id: 'guide-header', label: 'ArrowUp to the header\'s "Guide"', keys: [KEY.up], expect: onLive('header', 0, { category: GUIDE_ENTRY }), wait: 'live' },
    { id: 'guide-open', label: 'OK on "Guide"', keys: [KEY.enter], expect: onGuide(0, 0), layout: 'guide', grid: 'open', shot: 'guide', wait: 'live' },
    { id: 'guide-down', label: 'ArrowDown in the grid', keys: [KEY.down], expect: onGuide(1, 0), grid: 'now', wait: 'live' },
    { id: 'guide-next', label: `${later.key} to the next programme`, keys: [later], along: 1, expect: onGuide(1, 0), grid: 'now', wait: 'live' },
    { id: 'guide-page', label: `CH− (key ${tv.chDown.keyCode}) in the grid`, keys: [tv.chDown], expect: onGuide(paged, GUIDE_ROWS), layout: 'paged guide', grid: 'now', wait: 'live' },
    {
      id: 'guide-later',
      label: `${later.key} three programmes on`,
      keys: [later, later, later],
      along: 3,
      expect: onGuide(paged, GUIDE_ROWS),
      layout: 'later guide',
      grid: 'later',
      shot: 'guide-later',
      wait: 'live',
    },
    {
      id: 'guide-earlier',
      label: `${earlier.key} six programmes back`,
      keys: [earlier, earlier, earlier, earlier, earlier, earlier],
      along: -6,
      expect: onGuide(paged, GUIDE_ROWS),
      layout: 'earlier guide',
      grid: 'earlier',
      shot: 'guide-earlier',
      wait: 'live',
    },
    { id: 'guide-back', label: `Back (key ${tv.back.keyCode}) to the list`, keys: [tv.back], expect: onLive('channels', paged, { category: GUIDE_ENTRY }), rows: true, wait: 'live' },
  ];
}

/** The movies screen's rail entry the walk opens: the fixture's Arabic movies (fixture.ts `ARABIC_FILMS`). */
export const FILMS_ENTRY = 2;
/** The grid's columns and rows in view (apps/tv `MOVIES.columns`, `MOVIES_ROWS`): CH± page by the rows. */
export const FILM_COLUMNS = 6;
export const FILM_ROWS = 3;

/**
 * The movies screen by keys (RELAY step 26b), from the list where the guide steps end (row 10 of
 * category 5): CH+ and ArrowUp to the first channel, ArrowUp to the header, along it to "Movies"
 * (the second button: RIGHT, or LEFT in Arabic), OK. In the grid: ArrowDown, CH− (a page of 3
 * rows), a tile along the row, twice towards the inline start to the rail (the second press
 * leaves the first column), down to the Arabic category, OK (its movies), Back to the rail, and
 * Back again, which closes the screen on the header's "Movies".
 */
export function moviesSteps(language: WalkLanguage, platform: TvPlatform): WalkStep[] {
  const tv = TV_KEYS[platform];
  const ar = language === 'ar';
  const along = ar ? KEY.left : KEY.right;
  const toRail = ar ? KEY.right : KEY.left;
  const dir = ar ? 'rtl' : 'ltr';
  const onMovies = (zone: string, index: number, more: Expectation): Expectation => ({ screen: 'movies', zone, index, movies: true, moviesIdle: true, language, dir, ...more });
  const onLive = (zone: string, index: number, more: Expectation = {}): Expectation => ({ screen: 'live', zone, index, live: true, liveIdle: true, category: GUIDE_ENTRY, ...more });
  const down = FILM_COLUMNS;
  const paged = down + FILM_ROWS * FILM_COLUMNS;
  return [
    { id: 'movies-list', label: `CH+ (key ${tv.chUp.keyCode}) and ArrowUp to the first channel`, keys: [tv.chUp, KEY.up], expect: onLive('channels', 0, { top: 0 }), wait: 'live' },
    { id: 'movies-header', label: 'ArrowUp to the header', keys: [KEY.up], expect: onLive('header', 0), wait: 'live' },
    { id: 'movies-to', label: `${along.key} to "Movies"`, keys: [along], expect: onLive('header', 1), wait: 'live' },
    { id: 'movies-open', label: 'OK on "Movies"', keys: [KEY.enter], expect: onMovies('grid', 0, { moviesCategory: 0, moviesTop: 0 }), layout: 'movies', films: true, shot: 'movies', wait: 'live' },
    { id: 'movies-down', label: 'ArrowDown in the grid', keys: [KEY.down], expect: onMovies('grid', down, { moviesCategory: 0, moviesTop: 0 }), films: true, wait: 'live' },
    {
      id: 'movies-page',
      label: `CH− (key ${tv.chDown.keyCode}) in the grid`,
      keys: [tv.chDown],
      expect: onMovies('grid', paged, { moviesCategory: 0, moviesTop: FILM_ROWS }),
      layout: 'paged movies',
      films: true,
      wait: 'live',
    },
    { id: 'movies-next', label: `${along.key} along the row`, keys: [along], expect: onMovies('grid', paged + 1, { moviesCategory: 0, moviesTop: FILM_ROWS }), films: true, wait: 'live' },
    { id: 'movies-rail', label: `${toRail.key} twice to the rail`, keys: [toRail, toRail], expect: onMovies('rail', 0, { moviesCategory: 0, moviesTop: FILM_ROWS }), films: true, wait: 'live' },
    { id: 'movies-pick', label: `ArrowDown ${FILMS_ENTRY} times to category ${FILMS_ENTRY}`, keys: [KEY.down, KEY.down], expect: onMovies('rail', FILMS_ENTRY, { moviesCategory: 0 }), wait: 'live' },
    {
      id: 'movies-category',
      label: `OK on category ${FILMS_ENTRY}`,
      keys: [KEY.enter],
      expect: onMovies('grid', 0, { moviesCategory: FILMS_ENTRY, moviesTop: 0 }),
      layout: 'movies category',
      films: true,
      shot: 'movies-category',
      wait: 'live',
    },
    { id: 'movies-back', label: `Back (key ${tv.back.keyCode}) to the rail`, keys: [tv.back], expect: onMovies('rail', FILMS_ENTRY, { moviesCategory: FILMS_ENTRY }), films: true, wait: 'live' },
    { id: 'movies-close', label: `Back (key ${tv.back.keyCode}) on the rail`, keys: [tv.back], expect: { ...onLive('header', 1), movies: false }, wait: 'live' },
  ];
}

/** The live header's "Settings": its last button (apps/tv `HEADER_SETTINGS`). */
export const HEADER_SETTINGS = 5;

/**
 * Settings' "Prayer times" row (step 69e1): in sections since step 96d, "Licence" on top (the
 * harness's built app counts the trial) and one viewer, so apps/tv's
 * `settingsOrder((item) => item !== 'viewers', true).indexOf('prayer')`.
 */
export const SETTINGS_PRAYER = 12;

/** The city picker's field input (apps/tv `CITY_FIELD_ID`, step 69c2): the text editor gives it DOM focus. */
export const CITY_INPUT = 'city-field';

/** What each walk types into the picker: Makkah's name as a viewer would type it, in the walk's language. */
export const CITY_QUERY: Readonly<Record<WalkLanguage, string>> = { en: 'mecca', ar: 'مكة' };

/** Makkah's GeoNames id: the one city either text finds, and the city row's `data-value` once picked. */
export const MAKKAH = '104515';

/**
 * The prayer page's rows once a city is set (apps/tv `PRAYER_ROWS`): the prayer feature's switch
 * (step 69h), the city, every prayer's alert (step 96t), the six times, "Calculation" (step 96t),
 * the Hijri date and its adjust (step 69f2), the Ramadan countdown and "Remove the city" (step 69h).
 */
export const PRAYER_PAGE_ROWS = 14;
/** The prayer page's rows with no city yet (apps/tv `NO_CITY_ROWS`): the switch, the city's, the Hijri date and its adjust. */
export const PRAYER_EMPTY_ROWS = 4;
/** The row the prayer page opens on while the feature is on (apps/tv `CITY_ROW`): the city's, below the switch (step 69h). */
export const PRAYER_CITY_ROW = 1;
/**
 * Settings by keys (RELAY step 35e), from the header's "Movies" where the movies steps end: along
 * the header to "Settings" (its last button), OK, which loads settings.js by a script tag the
 * first time (the loader at the top of main.js) and opens the settings on their first row. Then
 * "Prayer times" (step 69e1w): down to its row, OK (no city yet: the switch, the city's row, focused, and the Hijri date's two), OK, which
 * loads cities.js the same way and opens the city picker on its field (step 69c2); OK gives the
 * field's input DOM focus, the city's name is typed as `char` events (`mecca`, or «مكة» in the
 * Arabic walk: one city, Makkah), OK ends the edit on the first result, and OK picks it: back on
 * the page, now its fifteen rows with Makkah's id on the city's (focused). Back to the settings on that row,
 * and Back to the header's "Settings".
 */
export function settingsSteps(language: WalkLanguage, platform: TvPlatform): WalkStep[] {
  const tv = TV_KEYS[platform];
  const ar = language === 'ar';
  const along = ar ? KEY.left : KEY.right;
  const dir = ar ? 'rtl' : 'ltr';
  const onLive = (index: number, more: Expectation = {}): Expectation => ({ screen: 'live', zone: 'header', index, live: true, liveIdle: true, category: GUIDE_ENTRY, ...more });
  const onPicker = (zone: string, more: Expectation): Expectation => ({ screen: 'city-picker', zone, index: 0, picker: true, ...more, language, dir });
  const moves = HEADER_SETTINGS - 1;
  const query = CITY_QUERY[language];
  return [
    { id: 'settings-to', label: `${along.key} ${moves} times to "Settings"`, keys: Array.from({ length: moves }, () => along), expect: onLive(HEADER_SETTINGS), wait: 'live' },
    {
      id: 'settings-open',
      label: 'OK on "Settings" (settings.js loads)',
      keys: [KEY.enter],
      expect: { screen: 'settings', zone: 'items', index: 0, settings: true, language, dir },
      shot: 'settings',
      wait: 'load',
    },
    {
      id: 'settings-prayer',
      label: `ArrowDown ${SETTINGS_PRAYER} times to "Prayer times"`,
      keys: Array.from({ length: SETTINGS_PRAYER }, () => KEY.down),
      expect: { screen: 'settings', zone: 'items', index: SETTINGS_PRAYER, settings: true, language, dir },
      wait: 'key',
    },
    {
      id: 'prayer-open',
      label: 'OK on "Prayer times"',
      keys: [KEY.enter],
      expect: { screen: 'prayer-times', zone: 'rows', index: PRAYER_CITY_ROW, settings: true, prayerRows: PRAYER_EMPTY_ROWS, city: '', language, dir },
      wait: 'key',
    },
    { id: 'city-open', label: 'OK on "Choose your city" (cities.js loads)', keys: [KEY.enter], expect: onPicker('field', { editing: '' }), wait: 'load' },
    { id: 'city-edit', label: 'OK on the city field', keys: [KEY.enter], expect: onPicker('field', { editing: CITY_INPUT, active: CITY_INPUT }), wait: 'key' },
    {
      id: 'city-type',
      label: `typing "${query}" (char events)`,
      type: query,
      expect: onPicker('field', { editing: CITY_INPUT, active: CITY_INPUT, query, found: 1, firstCity: MAKKAH }),
      layout: 'city picker',
      shot: 'cities',
      wait: 'key',
    },
    { id: 'city-done', label: 'OK to end the edit', keys: [KEY.enter], expect: onPicker('results', { editing: '', active: 'BODY', found: 1, firstCity: MAKKAH }), wait: 'key' },
    {
      id: 'city-pick',
      label: 'OK on the first city',
      keys: [KEY.enter],
      expect: { screen: 'prayer-times', zone: 'rows', index: PRAYER_CITY_ROW, settings: true, picker: false, prayerRows: PRAYER_PAGE_ROWS, city: MAKKAH, language, dir },
      shot: 'prayer',
      wait: 'key',
    },
    {
      id: 'prayer-close',
      label: `Back (key ${tv.back.keyCode}) to the settings`,
      keys: [tv.back],
      expect: { screen: 'settings', zone: 'items', index: SETTINGS_PRAYER, settings: true, language, dir },
      wait: 'key',
    },
    { id: 'settings-close', label: `Back (key ${tv.back.keyCode}) to the header`, keys: [tv.back], expect: { ...onLive(HEADER_SETTINGS), settings: false }, wait: 'live' },
  ];
}

/**
 * Step 82's looks (RELAY step 82f), after the settings steps: a relaunch a look on the profile's
 * `player.options` seeded from the blank page (looks.ts `LOOKS`), each on the live screen's first
 * channel of "All channels" (nothing was played, so nothing resumes), measured, and checked for
 * the look's colours and its rows or tiles. After the last (Black, "Guide density: Compact"), the
 * guide by keys: UP to the header's "Guide", OK, the grid at GUIDE_COMPACT from the list's first
 * row (its rows against the fixture's "All channels"), and Back to the list.
 */
export function lookSteps(language: WalkLanguage, platform: TvPlatform): WalkStep[] {
  const tv = TV_KEYS[platform];
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const onLive = (zone: string, index: number): Expectation => ({ screen: 'live', zone, index, live: true, liveIdle: true, category: 0, language, dir });
  // In English the looks' screens draw no Arabic text: Chromium 68 left both Arabic faces unloaded.
  const fonts: Pick<WalkStep, 'fonts'> = language === 'ar' ? {} : { fonts: ['la'] };
  const steps: WalkStep[] = [];
  for (const look of LOOKS) {
    steps.push({
      id: look.id,
      label: `the relaunch with ${look.label}`,
      seed: look.options,
      navigate: true,
      expect: { ...onLive('channels', 0), onboarding: false, top: 0 },
      layout: `${look.theme} look's live`,
      ...fonts,
      look: look.id,
      shot: look.id,
      wait: 'boot',
    });
    if (!look.guide) continue;
    steps.push(
      { id: 'look-guide-header', label: 'ArrowUp to the header\'s "Guide"', keys: [KEY.up], expect: onLive('header', 0), wait: 'live' },
      {
        id: 'look-guide-open',
        label: 'OK on "Guide" at Guide density Compact',
        keys: [KEY.enter],
        expect: { screen: 'guide', zone: 'grid', index: 0, guide: true, guideIdle: true, gridTop: 0, language, dir },
        layout: 'compact guide',
        ...fonts,
        grid: 'open',
        compactGuide: true,
        guideEntry: 0,
        shot: 'guide-compact',
        wait: 'live',
      },
      { id: 'look-guide-back', label: `Back (key ${tv.back.keyCode}) to the list`, keys: [tv.back], expect: onLive('channels', 0), wait: 'live' },
    );
  }
  return steps;
}

/**
 * Where an `along` step's keys take the cursor from `time` (UTC minutes): the start of the
 * programme `along` on (back when negative) from the one holding it (the fixture's are hourly, on the hour).
 */
export const timeAfter = (time: number, along: number): number => programmeStart(time) + along * 60;

/**
 * The step as the walk runs it, given the guide's cursor read before its keys: an `along` step
 * expects the cursor where they take it (`-1`, which never lands, when it could not be read).
 */
export function withCursor(step: WalkStep, before: number | null): WalkStep {
  if (step.along === undefined) return step;
  return { ...step, expect: { ...step.expect, time: before === null ? -1 : timeAfter(before, step.along) } };
}

/**
 * The live screen by keys, from its first channel after the relaunch. Every step waits for the
 * screen's data requests to answer (`data-pending="0"`), so the walk never leaves it busy.
 */
export function liveSteps(language: WalkLanguage, platform: TvPlatform): WalkStep[] {
  const tv = TV_KEYS[platform];
  // The rail is at the inline start: LEFT of the list, or RIGHT of it in Arabic.
  const toRail = language === 'ar' ? KEY.right : KEY.left;
  const at = (zone: string, index: number, more: Expectation = {}): Expectation => ({ screen: 'live', zone, index, live: true, liveIdle: true, ...more });
  const steps: WalkStep[] = [
    { id: 'live-down', label: 'ArrowDown in the list', keys: [KEY.down], expect: at('channels', 1, { top: 0 }), wait: 'live' },
    {
      id: 'live-page-down',
      label: `CH− (key ${tv.chDown.keyCode})`,
      keys: [tv.chDown],
      expect: at('channels', 1 + CHANNELS_VISIBLE, { top: CHANNELS_VISIBLE }),
      layout: 'paged live',
      rows: true,
      wait: 'live',
    },
    { id: 'live-page-up', label: `CH+ (key ${tv.chUp.keyCode})`, keys: [tv.chUp], expect: at('channels', 1, { top: 0 }), wait: 'live' },
    { id: 'live-rail', label: `${toRail.key} to the rail`, keys: [toRail], expect: at('rail', 0, { category: 0 }), wait: 'live' },
    {
      id: 'live-pick',
      label: `ArrowDown ${LIVE_CATEGORY} times to category ${LIVE_CATEGORY}`,
      keys: Array.from({ length: LIVE_CATEGORY }, () => KEY.down),
      expect: at('rail', LIVE_CATEGORY, { category: 0 }),
      wait: 'live',
    },
    {
      id: 'live-category',
      label: `OK on category ${LIVE_CATEGORY}`,
      keys: [KEY.enter],
      expect: at('channels', 0, { category: LIVE_CATEGORY, top: 0 }),
      layout: 'category',
      rail: true,
      rows: true,
      shot: 'category',
      wait: 'live',
    },
    { id: 'live-back', label: `Back (key ${tv.back.keyCode}) to the rail`, keys: [tv.back], expect: at('rail', LIVE_CATEGORY, { category: LIVE_CATEGORY }), wait: 'live' },
  ];
  if (platform === 'tizen') {
    steps.push(
      {
        id: 'live-exit',
        label: `Back (key ${tv.back.keyCode}) on the rail`,
        keys: [tv.back],
        expect: { screen: 'exit', zone: 'buttons', index: 0, live: true, dialog: true },
        layout: 'exit dialog',
        shot: 'exit',
        wait: 'live',
      },
      { id: 'live-stay', label: 'OK on "Stay"', keys: [KEY.enter], expect: at('rail', LIVE_CATEGORY, { category: LIVE_CATEGORY, dialog: false }), wait: 'live' },
    );
  } else {
    steps.push({
      id: 'live-exit',
      label: `Back (key ${tv.back.keyCode}) on the rail`,
      before: PLATFORM_BACK_STUB,
      keys: [tv.back],
      expect: at('rail', LIVE_CATEGORY, { category: LIVE_CATEGORY, dialog: false, platformBack: 1 }),
      wait: 'live',
    });
  }
  return steps;
}

export function matches(state: WalkState, expect: Expectation): boolean {
  return (Object.keys(expect) as Array<keyof Expectation>).every((key) => expect[key] === state[key]);
}

/** The focus the screen on show draws, as a path (null: no screen draws one). */
export const drawnPath = (state: Pick<WalkState, 'screen' | 'zone' | 'index'>): string | null =>
  state.screen === null ? null : `${state.screen}/${state.zone ?? '-'}/${state.index ?? '-'}`;

/**
 * Why a step whose expectation holds has not landed yet (null: it has): the focus engine and the
 * screen disagree, a measured screen's fonts are still loading, or rows still wait for their data.
 */
export function settling(step: Pick<WalkStep, 'layout' | 'rows' | 'fonts'>, state: WalkState): string | null {
  const drawn = drawnPath(state);
  if (drawn !== null && state.hook !== drawn) return `the screen draws ${drawn}, but the focus engine is at ${state.hook ?? 'nothing'}`;
  if (step.layout !== undefined && (state.fontsStatus === 'loading' || !fontsSettled(state.fonts, step.fonts))) {
    return `the fonts did not settle (${state.fontsStatus ?? '-'}: ${state.fonts ?? '-'})`;
  }
  if (step.rows === true && !rowsFilled(state)) return `the rows never filled in: ${unfilledRows(state)}`;
  return null;
}

/** `form · fields 0, editing onboarding-playlist, DOM focus on onboarding-playlist, link "…"`. */
export function describeState(state: WalkState): string {
  const parts: string[] = [];
  if (state.bootError.trim() !== '') parts.push(`boot error: ${state.bootError.trim().split('\n').join(' | ')}`);
  if (state.live) parts.push(state.liveIdle ? 'the live screen' : 'the live screen, its data requests still running');
  if (state.guide) parts.push(state.guideIdle ? 'the guide' : 'the guide, its data requests still running');
  if (state.screen !== null) parts.push(`${state.screen} · ${state.zone ?? '-'} ${state.index ?? '-'}`);
  else if (!state.live) parts.push(state.onboarding ? 'onboarding' : 'no screen yet');
  if (state.screen !== null && !state.onboarding && !state.live && !state.guide && !state.movies && !state.settings && !state.picker && !state.intro) parts.push('not ready');
  const drawn = drawnPath(state);
  if (drawn !== null && state.hook !== drawn) parts.push(`the focus engine at ${state.hook ?? 'nothing'}`);
  if (state.live) parts.push(`category ${state.category ?? '-'}, rows from ${state.top ?? '-'}`);
  if (state.guide) {
    parts.push(`rows from ${state.gridTop ?? '-'}, view from ${state.grid === null ? '-' : utcTime(state.grid.view)}, the cursor at ${state.time === null ? '-' : utcTime(state.time)}`);
  }
  if (state.movies) parts.push(`${state.moviesIdle ? 'the movies screen' : 'the movies screen, its reads or posters still running'}: category ${state.moviesCategory ?? '-'}, rows from ${state.moviesTop ?? '-'}`);
  if (state.settings) parts.push('the settings');
  if (state.intro) parts.push("the one viewer's intro");
  if (state.picker) parts.push(`the city picker: "${state.query ?? ''}", ${state.found ?? 'none'} found${state.firstCity === null ? '' : `, ${state.firstCity} first`}`);
  // (Other walks' states, read before step 69e1w, may lack the page's fields.)
  if (typeof state.prayerRows === 'number') {
    parts.push(`the prayer page: ${state.prayerRows} row${state.prayerRows === 1 ? '' : 's'}, ${typeof state.city === 'string' && state.city !== '' ? `city ${state.city} set` : 'no city set'}`);
  }
  if (state.dialog) parts.push('the exit dialog');
  if (state.platformBack > 0) parts.push(`platformBack() called ${state.platformBack} time${state.platformBack === 1 ? '' : 's'}`);
  if (state.editing !== null && state.editing !== '') parts.push(`editing ${state.editing}`);
  if (state.active !== null && state.active !== 'BODY') parts.push(`DOM focus on ${state.active}`);
  else parts.push('no DOM focus');
  if (state.value !== null) parts.push(`link "${state.value}"`);
  if (state.language !== null) parts.push(`language ${state.language}, dir="${state.dir}"`);
  if (state.phase !== null) parts.push(`loading: ${state.phase}`);
  if (state.error !== null) parts.push(`the load failed: ${state.error}`);
  return parts.join(', ');
}

export function describeExpectation(expect: Expectation): string {
  const parts: string[] = [];
  if (expect.live === true) parts.push(expect.liveIdle === true ? 'the live screen, its data requests answered' : 'the live screen');
  if (expect.guide === true) parts.push(expect.guideIdle === true ? 'the guide, its data requests answered' : 'the guide');
  if (expect.onboarding === false) parts.push('no onboarding');
  if (expect.screen !== undefined) parts.push(`${expect.screen} · ${expect.zone ?? '*'} ${expect.index ?? '*'}`);
  else if (expect.index !== undefined) parts.push(`item ${expect.index}`);
  if (expect.editing !== undefined) parts.push(expect.editing === '' ? 'no edit' : `editing ${expect.editing}`);
  if (expect.active !== undefined) parts.push(expect.active === 'BODY' ? 'no DOM focus' : `DOM focus on ${expect.active}`);
  if (expect.value !== undefined) parts.push(`link "${expect.value}"`);
  if (expect.language !== undefined) parts.push(`language ${expect.language}${expect.dir === undefined ? '' : `, dir="${expect.dir}"`}`);
  if (expect.category !== undefined || expect.top !== undefined) parts.push(`category ${expect.category ?? '*'}, rows from ${expect.top ?? '*'}`);
  if (expect.gridTop !== undefined) parts.push(`rows from ${expect.gridTop}`);
  if (expect.movies === true) parts.push(expect.moviesIdle === true ? 'the movies screen, its reads and posters done' : 'the movies screen');
  if (expect.movies === false) parts.push('no movies screen');
  if (expect.settings === true) parts.push('the settings');
  if (expect.settings === false) parts.push('no settings');
  if (expect.intro === true) parts.push("the one viewer's intro");
  if (expect.picker === true) parts.push('the city picker');
  if (expect.picker === false) parts.push('no city picker');
  if (expect.query !== undefined) parts.push(`"${expect.query}" in its field`);
  if (expect.found !== undefined) parts.push(`${expect.found} ${expect.found === 1 ? 'city' : 'cities'} found`);
  if (expect.firstCity !== undefined) parts.push(`city ${expect.firstCity} first`);
  if (expect.prayerRows !== undefined) parts.push(`the prayer page with ${expect.prayerRows} row${expect.prayerRows === 1 ? '' : 's'}`);
  if (expect.city !== undefined) parts.push(expect.city === '' ? 'no city set' : `city ${expect.city} set`);
  if (expect.moviesCategory !== undefined || expect.moviesTop !== undefined) parts.push(`movies category ${expect.moviesCategory ?? '*'}, rows from ${expect.moviesTop ?? '*'}`);
  if (expect.time !== undefined) parts.push(`the cursor at ${expect.time < 0 ? 'the programme the keys lead to (the cursor before the keys was not read)' : utcTime(expect.time)}`);
  if (expect.dialog !== undefined) parts.push(expect.dialog ? 'the exit dialog' : 'no exit dialog');
  if (expect.platformBack !== undefined) parts.push(`platformBack() called ${expect.platformBack} time${expect.platformBack === 1 ? '' : 's'}`);
  return parts.join(', ');
}

/**
 * Has the step landed? Its expectation holds, the focus engine agrees with the screen, a
 * measured screen's fonts have settled, and checked rows have their data.
 */
export function stepLanded(step: Pick<WalkStep, 'expect' | 'layout' | 'rows'>, state: WalkState): boolean {
  return matches(state, step.expect) && settling(step, state) === null;
}

/**
 * A step can't land any more: the app failed at boot, the load failed, or the start has already
 * decided on onboarding where it had to skip it (a relaunch that lost the source).
 */
export const stepStuck = (step: Pick<WalkStep, 'expect'>, state: WalkState): boolean =>
  state.bootError.trim() !== '' || state.error !== null || (step.expect.onboarding === false && state.onboarding);

export interface StepRecord {
  readonly id: StepId;
  readonly label: string;
  readonly expect: Expectation;
  readonly layout: string | null;
  readonly met: boolean;
  /** The last state read (null if the page could never be read). */
  readonly state: WalkState | null;
  /** From the step's first key (or navigation) to the state that met it. */
  readonly ms: number;
}

export interface Walk {
  readonly language: WalkLanguage;
  /** The app walked: its live screen's keys and exit are the platform's. */
  readonly platform: TvPlatform;
  /** How deleting the app's database before the walk went: `ok`, or what stopped it. */
  readonly reset: string;
  /** The steps that ran, in order; the walk stops at the first one that didn't land. */
  readonly steps: readonly StepRecord[];
  /** The loading phases seen (null when the load never started). */
  readonly phases: readonly string[] | null;
  readonly profile: StoredProfile | null;
  readonly screenshots: readonly string[];
  readonly screenshotError: string | null;
}

export interface OnboardingRun {
  readonly platform: TvPlatform;
  readonly url: string;
  readonly walks: readonly Walk[];
  /** How deleting the database after the last walk went (`ok`): later runs in the engine start without the source. */
  readonly cleanup: string;
  readonly exceptions: readonly string[];
  readonly durationMs: number;
}

/** What the fixture playlist gives the done screen: live channels, films, series. */
export function expectedCounts(check: Pick<DataCheck, 'live' | 'movies'>): readonly [number, number, number] {
  return [check.live, check.movies, 0];
}

/** The screen checks of one state: the TV's canvas, no scroll, the safe area, no label cut. */
export function screenFailures(state: WalkState): string[] {
  const failures: string[] = [];
  const [width, height] = state.viewport;
  if (width !== VIEWPORT.width || height !== VIEWPORT.height) {
    failures.push(`the viewport is ${width}x${height}, expected ${VIEWPORT.width}x${VIEWPORT.height}`);
  } else if (state.scroll[0] !== width || state.scroll[1] !== height) {
    failures.push(`the page scrolls: it is ${state.scroll[0]}x${state.scroll[1]}`);
  }
  if (state.outside.length > 0) failures.push(`outside the safe area: ${list(state.outside)}`);
  if (state.cut.length > 0) failures.push(`labels cut: ${list(state.cut)}`);
  return failures;
}

export const stepTime = (walk: Walk, id: StepId): number | null => {
  const step = walk.steps.find((s) => s.id === id);
  return step?.met === true ? step.ms : null;
};

/** What a walk must show: the done screen's counts, and the live screen's categories (fixture.ts `liveCategories`). */
export interface WalkCheck extends Pick<DataCheck, 'live' | 'movies'> {
  readonly categories: readonly ListedCategory[];
  /** The movies screen's categories (fixture.ts `movieCategories`, RELAY step 26b). */
  readonly films: readonly ListedFilmCategory[];
}

/** The live screen's rail and rows once a step is there: what the fixture says it must show. */
function liveFailures(step: WalkStep, state: WalkState, check: WalkCheck, language: WalkLanguage): string[] {
  const failures: string[] = [];
  if (step.rail === true) {
    failures.push(...railFailures(state, check.categories, language));
    const entry = state.category === null ? null : listedEntry(check.categories, state.category);
    const count = shownCount(state, state.liveCount);
    if (entry !== null && count !== entry.channels.length) {
      failures.push(`the header counts ${count ?? 'no'} channels, expected ${entry.channels.length}`);
    }
  }
  if (step.rows === true) failures.push(...rowFailures(state, check.categories, language));
  return failures;
}

/**
 * The grid once a step is there (RELAY step 23e): everything where GUIDE_LAYOUT says, its rows
 * against the fixture (the category the live steps ended on), one focused cell holding the
 * cursor, and the now line where the page's clock says, or gone once the view has moved on.
 */
export function guideFailures(step: Pick<WalkStep, 'grid' | 'compactGuide' | 'guideEntry'>, state: WalkState, check: Pick<WalkCheck, 'categories'>, language: WalkLanguage): string[] {
  if (step.grid === undefined) return [];
  const g = state.grid;
  if (g === null) return ['the guide draws no grid'];
  const shape = step.compactGuide === true ? GUIDE_COMPACT_SHAPE : GUIDE_NORMAL;
  // The fixture always has the category (onboarding.test.ts opens it).
  const entry = listedEntry(check.categories, step.guideEntry ?? GUIDE_ENTRY)!;
  const failures = [...gridFailures(g, state.dir, shape), ...scheduleFailures(g, entry, language, shape), ...cursorFailures(g, state.index, state.time)];
  // The screen's clock is its last minute tick: up to a minute behind the page's.
  const clock = Math.floor(state.clock / 60_000);
  const marks = markFailures(g, entry, language, clock, state.dir === 'rtl');
  failures.push(...marks.failures);
  if (g.now !== null && Math.abs(g.now.minute - clock) > 1) failures.push(`the now line is at ${utcTime(g.now.minute)}, but the page's clock says ${utcTime(clock)}`);
  if (step.grid === 'later') {
    if (g.now !== null) failures.push(`the view (from ${utcTime(g.view)}) still draws the now line`);
    if (g.view <= clock) failures.push(`the view starts at ${utcTime(g.view)}, expected after now (${utcTime(clock)}): it never moved on`);
  } else if (step.grid === 'earlier') {
    if (g.now !== null) failures.push(`the view (from ${utcTime(g.view)}) still draws the now line`);
    if (g.view + shape.span > clock) failures.push(`the view ends at ${utcTime(g.view + shape.span)}, expected by now (${utcTime(clock)}): it never went back`);
    // (The page has a channel with catch-up: the check above must have marks to check.)
    if (marks.marks === 0) failures.push('the view draws no archive marks, though its rows have catch-up');
  } else if (g.now === null) {
    failures.push(`no now line, though the view (from ${utcTime(g.view)}) holds now (${utcTime(clock)})`);
  }
  if (step.grid === 'open' && state.time !== null) {
    if (Math.abs(state.time - clock) > 1) failures.push(`the cursor opened at ${utcTime(state.time)}, expected now (${utcTime(clock)})`);
    if (!(state.time >= g.view && state.time - g.view < GUIDE_SLOT)) failures.push(`the view starts at ${utcTime(g.view)}, expected the start of the cursor's slot (${utcTime(state.time)})`);
  }
  return failures;
}

/** Everything wrong with one walk; empty means it passed. */
export function evaluateWalk(walk: Walk, check: WalkCheck): string[] {
  if (walk.reset !== 'ok') return [`the app's database could not be deleted before the walk (${walk.reset})`];
  const failures: string[] = [];
  const { language } = walk;
  const steps = walkSteps(language, '', walk.platform);
  const first = walk.steps[0];
  if (first?.state != null) failures.push(...evaluateFonts(first.state.fonts));
  for (const step of walk.steps) {
    const spec = steps.find((s) => s.id === step.id);
    if (!step.met) {
      const reason = step.state !== null && spec !== undefined && matches(step.state, step.expect) ? settling(spec, step.state) : null;
      const saw = step.state === null ? 'the page could not be read' : (reason ?? describeState(step.state));
      failures.push(`${step.label}: expected ${describeExpectation(step.expect)}; saw ${saw}`);
      return failures;
    }
    if (step.layout !== null && step.state !== null) failures.push(...screenFailures(step.state).map((f) => `on the ${step.layout} screen: ${f}`));
    if (spec !== undefined && step.state !== null) {
      failures.push(...liveFailures(spec, step.state, check, language).map((f) => `${step.label}: ${f}`));
      failures.push(...guideFailures(spec, step.state, check, language).map((f) => `${step.label}: ${f}`));
      if (spec.films === true) failures.push(...moviesFailures(step.state.films, step.state, check.films, language).map((f) => `${step.label}: ${f}`));
      if (spec.look !== undefined) failures.push(...lookFailures(lookOf(spec.look), step.state.look, step.state.dir).map((f) => `${step.label}: ${f}`));
    }
    if (step.id === 'add' && step.state !== null) {
      const want = expectedCounts(check);
      const got = step.state.counts;
      if (got === null || got.join() !== want.join()) {
        failures.push(`done: counts (live, films, series) ${got === null ? 'missing' : got.join(', ')}, expected ${want.join(', ')}`);
      }
      const phases = walk.phases ?? [];
      for (const phase of ['download', 'guide']) {
        if (!phases.includes(phase)) failures.push(`loading: the ${phase} phase never showed (saw ${phases.length === 0 ? 'none' : phases.join(', ')})`);
      }
      failures.push(...profileFailures(walk.profile, language));
    }
    const listed = step.state === null ? null : shownCount(step.state, step.state.liveCount);
    if (step.id === 'start-watching' && step.state !== null && listed !== check.live) {
      failures.push(`${step.label}: the live screen lists ${listed ?? 'no'} channels, expected ${check.live}`);
    }
  }
  if (walk.steps.length < steps.length) failures.push(`only ${walk.steps.length} of ${steps.length} steps ran`);
  if (walk.screenshotError !== null) failures.push(`screenshot: ${walk.screenshotError}`);
  return failures;
}

/** The profile after the load: the one source, as `s1` with the host's name, and the answers given. */
export function profileFailures(profile: StoredProfile | null, language: WalkLanguage): string[] {
  if (profile === null) return ['the stored profile could not be read'];
  if (profile.error !== undefined) return [`the stored profile could not be read: ${profile.error}`];
  const failures: string[] = [];
  const want = `s1,m3u,${SOURCE_NAME}`;
  const sources = profile.sources === null ? 'no profile' : profile.sources.map((s) => s.join(',')).join('; ') || 'none';
  if (sources !== want) failures.push(`the stored profile has the sources ${sources}, expected ${want}`);
  if (profile.language !== language || profile.answers !== ANSWERED) {
    failures.push(`the stored answers are language ${profile.language ?? '-'}, ${profile.answers}, expected ${language}, ${ANSWERED}`);
  }
  return failures;
}

/** Everything wrong with one onboarding run; empty means it passed. The Arabic walk's failures say so. */
export function evaluateOnboarding(run: OnboardingRun, engine: Pick<Engine, 'major'>, check: WalkCheck): string[] {
  const failures: string[] = [];
  const userAgent = run.walks.flatMap((w) => w.steps).find((s) => s.state !== null)?.state?.userAgent ?? null;
  if (userAgent === null) failures.push('the page state could not be read at all');
  else {
    const major = chromeMajor(userAgent);
    if (major !== engine.major) failures.push(`the engine reports Chrome ${major ?? '?'} ("${userAgent}"), expected ${engine.major}`);
  }
  for (const language of WALK_LANGUAGES) {
    const walk = run.walks.find((w) => w.language === language);
    const prefix = language === 'ar' ? 'in Arabic: ' : '';
    if (walk === undefined) failures.push(`${prefix}the walk did not run`);
    else failures.push(...evaluateWalk(walk, check).map((f) => `${prefix}${f}`));
  }
  if (run.cleanup !== 'ok') failures.push(`the app's database could not be deleted after the walks (${run.cleanup})`);
  for (const exception of run.exceptions) failures.push(`uncaught: ${exception}`);
  return failures;
}

/** Long enough for the focus ring's transition (`--motion-fast`, 120 ms) to end before a screenshot. */
const SETTLE_MS = 400;
const RESET_TIMEOUT_MS = 20_000;

export interface OnboardingOptions extends RunOptions {
  readonly loadTimeoutMs: number;
  /** A key on the live screen: the focus moves, then its rows' data and the 600 ms focus wait answer. */
  readonly liveTimeoutMs: number;
  /** Where a walk's screenshot goes (null: none). */
  readonly screenshot: ((language: WalkLanguage, screen: WalkShot) => string) | null;
  readonly save: (file: string, png: Buffer) => void;
}

/** The page's address, and whether it is the document marked before navigating away (`STALE_MARK`). */
export const PAGE_STATE = `JSON.stringify({ href: location.href, stale: window.__labloStale === true })`;

/**
 * Deletes the app's database from the blank page (no app page open, or the delete would wait for
 * it). The page may be the blank page already (a walk's clean-up, then the next run's reset), so
 * it is marked first: until the new document replaces it, the old one answers with the same
 * address, and a delete started there is lost with it (seen on Chromium 53, 2026-11-05).
 */
export async function resetDatabase(client: CdpClient): Promise<string> {
  await untilConfigIdle(client);
  await readProbe<boolean>(client, STALE_MARK);
  await client.send('Page.navigate', { url: BLANK_URL });
  const blank = await waitForProbe<{ href: string; stale: boolean }>(client, PAGE_STATE, (page) => page.href === BLANK_URL && !page.stale, 5_000);
  if (!blank.met) return `the blank page did not open (at ${blank.state === null ? 'nothing' : `${blank.state.href}${blank.state.stale ? ', the old page' : ''}`})`;
  await readProbe<string>(client, RESET_EXPRESSION);
  const done = await waitForProbe<{ href: string; reset: string }>(
    client,
    RESET_RESULT,
    (r) => r.href === BLANK_URL && (r.reset === 'ok' || r.reset.startsWith('error')),
    RESET_TIMEOUT_MS,
  );
  return done.state?.reset ?? 'no answer';
}

/**
 * Writes `options` as the stored profile's `player.options` from the blank page (RELAY step 82f),
 * where no worker holds the profile, as `resetDatabase` deletes the database there: `ok`, or
 * what stopped it. The step that seeds then starts the app again (its `navigate`).
 */
export async function seedProfile(client: CdpClient, options: Readonly<Record<string, string>>): Promise<string> {
  await untilConfigIdle(client);
  await readProbe<boolean>(client, STALE_MARK);
  await client.send('Page.navigate', { url: BLANK_URL });
  const blank = await waitForProbe<{ href: string; stale: boolean }>(client, PAGE_STATE, (page) => page.href === BLANK_URL && !page.stale, 5_000);
  if (!blank.met) return `the blank page did not open (at ${blank.state === null ? 'nothing' : `${blank.state.href}${blank.state.stale ? ', the old page' : ''}`})`;
  await readProbe<string>(client, seedExpression(options, APP_DATABASE));
  const done = await waitForProbe<string>(client, SEED_RESULT, (r) => r === 'ok' || r.startsWith('error'), RESET_TIMEOUT_MS);
  return done.state ?? 'no answer';
}

/** Types `text` into the input with DOM focus as `char` key events (Chromium 53 had no `Input.insertText`; 68 types the same way). */
export async function typeText(client: CdpClient, text: string): Promise<void> {
  for (const ch of text) await client.send('Input.dispatchKeyEvent', { type: 'char', text: ch, unmodifiedText: ch, key: ch });
}

/** One walk in one language: a fresh database, then the steps until one doesn't land. */
async function walkOnce(
  client: CdpClient,
  platform: TvPlatform,
  url: string,
  language: WalkLanguage,
  link: string,
  options: OnboardingOptions,
  watch: ReturnType<typeof watchErrors>,
): Promise<Walk> {
  const reset = await resetDatabase(client);
  const records: StepRecord[] = [];
  const screenshots: string[] = [];
  let screenshotError: string | null = null;
  let phases: string[] | null = null;
  let profile: StoredProfile | null = null;
  if (reset !== 'ok') return { language, platform, reset, steps: records, phases, profile, screenshots, screenshotError };

  const timeouts = { boot: options.bootTimeoutMs, key: options.keyTimeoutMs, load: options.loadTimeoutMs, live: options.liveTimeoutMs };
  for (const spec of walkSteps(language, link, platform)) {
    const started = Date.now();
    if (spec.id === 'add') await readProbe<string[]>(client, PHASES_EXPRESSION);
    // A step along the guide's time expects the cursor where its keys take it from where it is.
    const step = spec.along === undefined ? spec : withCursor(spec, (await readProbe<WalkState>(client, WALK_EXPRESSION))?.time ?? null);
    if (step.seed !== undefined) {
      const seeded = await seedProfile(client, step.seed);
      if (seeded !== 'ok') {
        records.push({ id: step.id, label: `${step.label} (its seed: ${seeded})`, expect: step.expect, layout: step.layout ?? null, met: false, state: null, ms: Date.now() - started });
        break;
      }
    }
    if (step.navigate === true) {
      await untilConfigIdle(client);
      await readProbe<boolean>(client, STALE_MARK);
      await client.send('Page.navigate', { url });
    }
    if (step.before !== undefined) await readProbe<unknown>(client, step.before);
    for (const key of step.keys ?? []) await pressKey(client, key);
    if (step.type !== undefined) await typeText(client, step.type);
    const timeout = timeouts[step.wait];
    const landed = await waitForProbe<WalkState>(
      client,
      WALK_EXPRESSION,
      (state) => state.href === url && !state.stale && (stepLanded(step, state) || stepStuck(step, state) || watch.erroredOut()),
      timeout,
    );
    const met = landed.state !== null && landed.state.href === url && !landed.state.stale && stepLanded(step, landed.state);
    records.push({ id: step.id, label: step.label, expect: step.expect, layout: step.layout ?? null, met, state: landed.state, ms: Date.now() - started });
    if (step.id === 'add') phases = await readProbe<string[]>(client, PHASES_RESULT);
    if (!met) break;
    if (step.shot !== undefined && options.screenshot !== null) {
      const file = options.screenshot(language, step.shot);
      await delay(SETTLE_MS);
      try {
        const shot = await client.send<{ data?: string }>('Page.captureScreenshot', { format: 'png' });
        if (shot.data === undefined || shot.data === '') throw new Error('the engine returned no image');
        options.save(file, Buffer.from(shot.data, 'base64'));
        screenshots.push(file);
      } catch (error) {
        screenshotError ??= error instanceof Error ? error.message : String(error);
      }
    }
    if (step.id === 'add') {
      await readProbe<string>(client, PROFILE_EXPRESSION);
      profile = (await waitForProbe<StoredProfile>(client, PROFILE_RESULT, () => true, options.keyTimeoutMs)).state;
    }
  }
  return { language, platform, reset, steps: records, phases, profile, screenshots, screenshotError };
}

/**
 * Walks onboarding at `url` in English, then in Arabic, each from a fresh database and on to
 * the live screen's keys, and deletes the database again at the end, so later runs in the engine
 * start without this source. The caller enables the Page and Runtime domains once per
 * connection, and starts the engine full screen (`TV_SCREEN_FLAGS`).
 */
export async function runOnboarding(
  client: CdpClient,
  platform: TvPlatform,
  url: string,
  check: Pick<DataCheck, 'file'>,
  options: OnboardingOptions,
): Promise<OnboardingRun> {
  const started = Date.now();
  const watch = watchErrors(client);
  const walks: Walk[] = [];
  try {
    for (const language of WALK_LANGUAGES) walks.push(await walkOnce(client, platform, url, language, playlistLink(check), options, watch));
    const cleanup = await resetDatabase(client);
    return { platform, url, walks, cleanup, exceptions: watch.errors(), durationMs: Date.now() - started };
  } finally {
    watch.stop();
  }
}
