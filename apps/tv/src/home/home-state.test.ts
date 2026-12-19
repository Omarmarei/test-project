import { effect, signal } from '@preact/signals';
import type { EpgProgramme, CatalogItem, DeviceTier } from '@lablo/core';
import type { KeyItemsRequest, LastChannel, LoadedProfile, ProgrammeRequest, RecentItem, RecentRequest, SourceRecord } from '@lablo/data';
import type { Reminder } from '@lablo/data/client';
import type { Intent } from '@lablo/platform-api';
import type { Viewport } from '@lablo/ui';
import { LAYOUT, SCREEN, createNavigator, fits } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { DetailsFollow, DetailsTarget } from '../guide/programme-details';
import { DETAILS_SCREEN } from '../guide/programme-details';
import type { Timers } from '../live/live-state';
import { HEADER_GUIDE, HEADER_HOME, HEADER_MOVIES, HEADER_SEARCH, HEADER_SERIES, HEADER_SETTINGS, HEADER_WHO, LIVE, LIVE_BODY } from '../live/live-state';
import { CONTINUE_MAX } from '../movies/movies-state';
import { POSTER_TIERS } from '../movies/posters';
import { FOLLOW_DETAILS } from '../settings/follows-page';
import type { MoreTile } from './home-more';
import type { HomeComing, HomeEngine, HomeHeader, HomeOptions, ShelfId } from './home-state';
import {
  HOME_HEADER,
  CHANNEL_SHELF_HEIGHT,
  CHANNEL_TILES,
  HOME,
  HOME_BODY,
  HOME_CHANNELS,
  HOME_COMING,
  HOME_CONTINUE,
  HOME_DETAILS,
  HOME_MORE,
  HOME_MOVIES,
  HOME_RETRY,
  HOME_SCREEN,
  HOME_SERIES,
  HOME_SHELF_MAX,
  HOME_SHELVES,
  HOME_TILES,
  SHELF_HEIGHT,
  SHELF_ORDER,
  TV_HOME,
  createHome,
  homeSizes,
  landscapeShelf,
  mergeByKeys,
  tilesInView,
} from './home-state';

type Kind = 'movie' | 'series';

/** Item `n` of `kind` from source `src` (a show by default: no URL; `episode`: a playlist's, with one). */
function entry(src: string, kind: Kind, n: number, options: { logo?: boolean; label?: string; episode?: boolean } = {}): CatalogItem {
  const { logo = true, label = '', episode = false } = options;
  return {
    key: `x:${src}:${kind}:${n}`,
    src,
    kind,
    name: `${kind === 'movie' ? 'Movie' : 'Show'} ${label}${n}`,
    normName: '',
    group: '',
    url: kind === 'movie' || episode ? `http://panel.test/${kind}/u/p/${n}.mp4` : '',
    logo: logo ? `http://img.test/${src}/${kind}/${n}.jpg` : null,
    epgId: null,
    tvgName: null,
    matchName: null,
    chno: null,
    tvgShift: 0,
    catchup: null,
    radio: false,
    hints: null,
  };
}

/** Live channel `n` of `src` as the player memory keeps it, played from `category` at row `index`. */
function chan(src: string, n: number, category: LastChannel['category'] = { src, name: 'News' }, index = n): LastChannel {
  return {
    item: { ...entry(src, 'movie', n), key: `x:${src}:live:${n}`, kind: 'live', name: `Live ${src} ${n}`, url: `http://panel.test/live/u/p/${n}.ts`, logo: `http://img.test/${src}/live/${n}.png` },
    number: n,
    category,
    index,
    started: 100 + n,
  };
}

/** The viewer watching, for "Who's watching?" (step 96u2). */
const VIEWER = signal({ name: 'Zed', place: 2, colour: 1 });

const S1: SourceRecord = { id: 's1', type: 'm3u', name: 'Home', url: 'http://lists.test/a.m3u', added: 1 };
const S2: SourceRecord = { id: 's2', type: 'xtream', name: 'Panel', account: { base: 'http://panel.test', username: 'u', password: 'p' }, added: 2 };

interface Held<T> {
  readonly arg: string;
  resolve(value: T): void;
  reject(error: unknown): void;
}

/** A data engine that answers at once, or holds the answers of the kinds in `hold`. */
class FakeEngine implements HomeEngine {
  profileDoc: LoadedProfile | null = { doc: { v: 6, sources: [S1, S2] }, newer: false, migratedFrom: null };
  failProfile = false;
  failRecent = false;
  failKeys = false;
  hold = new Set<'profile' | 'recent' | 'keys' | 'live' | 'programme'>();
  readonly held: { profile: Held<LoadedProfile | null>[]; recent: Held<RecentItem[]>[]; keys: Held<CatalogItem[]>[]; live: Held<CatalogItem[]>[]; programme: Held<EpgProgramme | null>[] } = {
    profile: [],
    recent: [],
    keys: [],
    live: [],
    programme: [],
  };
  /** The details' reads of a programme (step 68e2). */
  readonly programmeCalls: ProgrammeRequest[] = [];

  programme(req: ProgrammeRequest): Promise<EpgProgramme | null> {
    this.programmeCalls.push(req);
    if (this.hold.has('programme')) return new Promise((resolve, reject) => this.held.programme.push({ arg: req.key, resolve, reject }));
    return Promise.resolve(null);
  }
  /** What `recent` gives for each kind (default: none). */
  newest: Record<Kind, RecentItem[]> = { movie: [], series: [] };
  /** The catalog's items by key, as `itemsByKey` finds them (default: none). */
  known: Record<string, CatalogItem> = {};
  readonly recentCalls: RecentRequest[] = [];
  readonly keyCalls: KeyItemsRequest[] = [];
  /** "Recent channels"' asks (step 38b). */
  readonly liveCalls: KeyItemsRequest[] = [];

  profile(): Promise<LoadedProfile | null> {
    if (this.hold.has('profile')) return new Promise((resolve, reject) => this.held.profile.push({ arg: '', resolve, reject }));
    return this.failProfile ? Promise.reject(new Error('no IndexedDB')) : Promise.resolve(this.profileDoc);
  }

  recent(req: RecentRequest): Promise<RecentItem[]> {
    this.recentCalls.push(req);
    const found = (this.newest[req.kind as Kind] ?? []).slice(0, req.limit ?? 100);
    if (this.hold.has('recent')) return new Promise((resolve, reject) => this.held.recent.push({ arg: req.kind, resolve, reject }));
    return this.failRecent ? Promise.reject(new Error('read failed')) : Promise.resolve(found);
  }

  /** Live keys the query worker keeps back ("Recent channels", step 38b: locked, or gone); it gives every other live key asked. */
  withheld = new Set<string>();

  /** As the query worker: the first `limit` keys known, of the kind and the sources asked, in the order asked. */
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]> {
    if (req.kind === 'live') {
      this.liveCalls.push(req);
      const given: CatalogItem[] = [];
      // (A live channel the catalog knows comes whole, from the sources asked: "Coming up for you" draws its logo and name.)
      for (const key of req.keys) {
        const item = this.known[key];
        if (this.withheld.has(key) || given.length >= req.limit || (item !== undefined && req.sources.indexOf(item.src) === -1)) continue;
        given.push(item ?? ({ key } as CatalogItem));
      }
      if (this.hold.has('live')) return new Promise((resolve, reject) => this.held.live.push({ arg: 'live', resolve, reject }));
      return this.failKeys ? Promise.reject(new Error('read failed')) : Promise.resolve(given);
    }
    this.keyCalls.push(req);
    const found: CatalogItem[] = [];
    for (const key of req.keys) {
      const item = this.known[key];
      if (item !== undefined && item.kind === req.kind && req.sources.indexOf(item.src) !== -1 && found.length < req.limit) found.push(item);
    }
    if (this.hold.has('keys')) return new Promise((resolve, reject) => this.held.keys.push({ arg: req.kind, resolve, reject }));
    return this.failKeys ? Promise.reject(new Error('read failed')) : Promise.resolve(found);
  }
}

/** Timers run by hand, with a clock that `advance` moves. */
function manualTimers() {
  let now = 0;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: Timers = {
    set: (run, ms) => {
      seq += 1;
      queue.push({ id: seq, at: now + ms, run });
      return seq;
    },
    clear: (handle) => {
      const i = queue.findIndex((t) => t.id === handle);
      if (i !== -1) queue.splice(i, 1);
    },
  };
  return {
    timers,
    pending: () => queue.length,
    advance(ms: number): void {
      const end = now + ms;
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = next.at;
        next.run();
      }
      now = end;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

/** The places as `unfinished` gives them; `set` changes them as a save does (the version bumps). */
function places(keys: string[]) {
  const version = signal(0);
  let list = keys;
  const shares: Record<string, number> = {};
  return {
    progress: { version, share: (k: string) => shares[k], unfinished: () => list.slice() },
    shares,
    set(next: string[]): void {
      list = next;
      version.value += 1;
    },
  };
}

/** `n` dated items of `kind` from s2, newest first. */
function dated(kind: Kind, n: number, label = ''): RecentItem[] {
  const out: RecentItem[] = [];
  for (let i = 0; i < n; i += 1) out.push({ added: 1000 - i, item: entry('s2', kind, i, { label }) });
  return out;
}

/** Movies 0–2 and shows 0–2 left part way (s1 and s2), all known to the catalog. */
const LEFT = [entry('s1', 'movie', 50), entry('s2', 'series', 60), entry('s2', 'movie', 51), entry('s1', 'series', 61, { episode: true }), entry('s2', 'series', 62)];
const keyOf = (i: number): string => LEFT[i]!.key;

async function setup(
  options: {
    engine?: FakeEngine;
    tier?: DeviceTier;
    select?: (item: CatalogItem) => void;
    open?: boolean;
    progress?: HomeOptions['progress'] | null;
    left?: string[];
    /** The channels played last (step 28b2); absent: no memory. */
    channels?: LastChannel[];
    play?: (channel: LastChannel) => void;
    /** Main's reminders (step 68e2); absent: no "Coming up for you". */
    reminders?: Reminder[];
    follow?: DetailsFollow;
    /** The header's buttons (step 96p1): `true` for spies on every one; `who` adds "Who's watching?". Absent: none. */
    header?: { who?: boolean; kids?: boolean } | true;
    /** "Get more from Lablo"'s tiles (step 96q1); absent: no such shelf. */
    more?: readonly MoreTile[];
    /** The screen drawn on at the start (step 102d3); absent: the TV's. */
    screen?: Viewport;
  } = {},
) {
  const engine = options.engine ?? new FakeEngine();
  if (options.engine === undefined) {
    engine.newest = { movie: dated('movie', 3), series: dated('series', 2) };
    for (const item of LEFT) engine.known[item.key] = item;
  }
  const clock = manualTimers();
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 6 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
    now: () => 0,
  });
  nav.top.focus('header', 3);
  const kept = places(options.left ?? [keyOf(0), keyOf(1), keyOf(2)]);
  const select = options.select ?? vi.fn();
  const play = options.play ?? vi.fn();
  const progress = options.progress === null ? undefined : (options.progress ?? kept.progress);
  // The player memory's channels played last: a new list after each channel played, as `tuned` does.
  let recent: readonly LastChannel[] = options.channels ?? [];
  const memory = { recent: () => recent };
  // Main's reminders (step 68e2): "Reminder set" in the details takes one out of the list, "Remind me" adds it back.
  const list = signal<readonly Reminder[]>(options.reminders ?? []);
  let now = NOW;
  const toggles: DetailsTarget[] = [];
  const coming: HomeComing = {
    list,
    reminders: {
      has: (target) => list.value.some((r) => r.key === target.key && r.start === target.start),
      toggle: (target) => {
        toggles.push(target);
        const had = list.peek().some((r) => r.key === target.key && r.start === target.start);
        list.value = had ? list.peek().filter((r) => r.key !== target.key || r.start !== target.start) : sorted(list.peek().concat([{ key: target.key, start: target.start, end: target.end, title: target.title }]));
        return had ? 'removed' : 'added';
      },
    },
    follow: options.follow,
    watch: vi.fn(),
  };
  const wanted = options.header === true ? {} : options.header;
  // Each button's spy; "Guide" writes down whether Home had closed when it ran.
  const guideAfterClose: boolean[] = [];
  const opens = {
    guide: vi.fn(() => guideAfterClose.push(home.screen.peek() === null && nav.snapshot().screen === 'live')),
    movies: vi.fn(),
    series: vi.fn(),
    search: vi.fn(),
    settings: vi.fn(),
    switchViewer: vi.fn(),
  };
  const header: HomeHeader | undefined =
    wanted === undefined
      ? undefined
      : {
          guide: opens.guide,
          movies: opens.movies,
          series: opens.series,
          search: opens.search,
          settings: opens.settings,
          ...(wanted.who === true ? { switchViewer: opens.switchViewer, viewer: VIEWER } : {}),
          ...(wanted.kids === true ? { kids: true } : {}),
        };
  // "Get more from Lablo" (step 96q1): the tiles main gives now, each OK written down, and the docs it was asked with.
  let tiles: readonly MoreTile[] | Error = options.more ?? [];
  const docs: unknown[] = [];
  const used = signal(0);
  const more = {
    tiles: vi.fn((doc: unknown) => {
      docs.push(doc);
      return tiles instanceof Error ? Promise.reject(tiles) : Promise.resolve(tiles);
    }),
    open: vi.fn(),
    hide: vi.fn(),
    used,
  };
  const setMore = (next: readonly MoreTile[] | Error): void => {
    tiles = next;
  };
  const home = createHome({
    nav,
    engine,
    timers: clock.timers,
    clock: () => now,
    ...(options.more === undefined ? {} : { more }),
    select,
    play,
    ...(options.reminders === undefined ? {} : { coming }),
    ...(options.channels === undefined ? {} : { channels: memory }),
    ...(options.tier === undefined ? {} : { tier: () => options.tier! }),
    ...(progress === undefined ? {} : { progress }),
    ...(header === undefined ? {} : { header }),
    ...(options.screen === undefined ? {} : { screen: options.screen }),
  });
  if (options.open !== false) {
    home.open();
    await flush();
  }
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await flush();
  };
  /** The names on a shelf, `…` for none, up to `n` tiles. */
  const shelf = (id: ShelfId, n = 25): string[] => {
    const out: string[] = [];
    for (let i = 0; i < n && home.item(id, i) !== null; i += 1) out.push(home.item(id, i)!.name);
    return out;
  };
  /** The tiles of `id` in `[from, to)` that draw a poster. */
  const withPosters = (id: ShelfId, from: number, to: number): number[] => {
    const out: number[] = [];
    for (let i = from; i < to; i += 1) if (home.poster(id, i) !== undefined) out.push(i);
    return out;
  };
  /** The view rests: its posters are asked. */
  const rest = async (): Promise<void> => {
    clock.advance(POSTER_TIERS[options.tier ?? 'full'].restMs);
    await flush();
  };
  /** The details over Home, a save while they show (the places change), then closed onto it. */
  const away = async (next: string[] | null): Promise<void> => {
    nav.push({ id: 'movie', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }] });
    await flush();
    if (next !== null) kept.set(next);
    await flush();
    nav.pop();
    await flush();
  };
  /** The player over Home playing `channel` (the memory puts it first), then Back onto Home. */
  const played = async (channel: LastChannel): Promise<void> => {
    nav.push({ id: 'player', zones: [{ kind: 'list', id: 'seek', axis: 'horizontal', count: 1 }] });
    await flush();
    const next = [channel];
    for (const c of recent) if (c.item.key !== channel.item.key) next.push(c);
    recent = next;
    nav.pop();
    await flush();
  };
  /** The memory's list changes without a play (for the guards). */
  const setRecent = (next: LastChannel[]): void => {
    recent = next;
  };
  /** The wall clock (ms) from now on. */
  const setNow = (ms: number): void => {
    now = ms;
  };
  /** "Coming up for you"'s titles, up to `n` tiles. */
  const titles = (n = 25): string[] => {
    const out: string[] = [];
    for (let i = 0; i < n && home.programme(i) !== null; i += 1) out.push(home.programme(i)!.title);
    return out;
  };
  return { engine, clock, nav, home, kept, select, play, at, press, shelf, withPosters, rest, away, played, setRecent, list, coming, toggles, setNow, titles, opens, guideAfterClose, more, setMore, docs, used };
}

/** The tests' wall clock: 2026-11-30 18:00 UTC. */
const NOW = Date.UTC(2026, 10, 30, 18, 0);
const NOW_MIN = NOW / 60_000;

/** Reminders by start then key, as main's store keeps them. */
function sorted(list: readonly Reminder[]): Reminder[] {
  return list.slice().sort((a, b) => a.start - b.start || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Live channel `n` of `src` as the catalog gives it (`catchup`: a 7-day archive). */
function live(src: string, n: number, options: { logo?: boolean; catchup?: boolean } = {}): CatalogItem {
  return {
    ...entry(src, 'movie', n),
    key: `x:${src}:live:${n}`,
    kind: 'live',
    name: `Channel ${src} ${n}`,
    url: `http://panel.test:8080/live/u/p/${n}.ts`,
    logo: options.logo === false ? null : `http://img.test/${src}/live/${n}.png`,
    catchup: options.catchup === true ? { mode: 'xc', days: 7, source: null } : null,
  };
}

/** A reminder on channel `n` of `src`, starting `from` minutes after NOW, `length` minutes long. */
function rem(src: string, n: number, from: number, title: string, length = 30): Reminder {
  return { key: `x:${src}:live:${n}`, start: NOW_MIN + from, end: NOW_MIN + from + length, title };
}

/** An engine that knows live channels `items` (and the default shelves' items). */
function knowing(...items: CatalogItem[]): FakeEngine {
  const engine = new FakeEngine();
  engine.newest = { movie: dated('movie', 3), series: dated('series', 2) };
  for (const item of LEFT) engine.known[item.key] = item;
  for (const item of items) engine.known[item.key] = item;
  return engine;
}

describe('Home (RELAY step 28b1): the layout', () => {
  it('fits two shelves of 8 posters under the header in the safe area', () => {
    expect(HOME_BODY).toBe(LIVE_BODY);
    expect(SHELF_HEIGHT).toBe(HOME.titleHeight + HOME.titleGap + LAYOUT.posterHeight);
    expect(SHELF_HEIGHT).toBe(332);
    expect(HOME_SHELVES).toBe(2);
    expect(HOME_SHELVES).toBe(fits(HOME_BODY, SHELF_HEIGHT, HOME.shelfGap));
    expect(HOME_BODY - (2 * SHELF_HEIGHT + HOME.shelfGap)).toBeGreaterThanOrEqual(0);
    expect(HOME_TILES).toBe(8);
    expect(8 * LAYOUT.posterWidth + 7 * HOME.tileGap).toBeLessThanOrEqual(LIVE.width);
    // home.css uses the same numbers.
    expect(HOME).toEqual({ headerHeight: 56, headerGap: 24, titleHeight: 44, titleGap: 12, tileGap: 24, shelfGap: 32 });
    expect(SHELF_ORDER).toEqual([HOME_COMING, HOME_CONTINUE, HOME_CHANNELS, HOME_MOVIES, HOME_SERIES, HOME_MORE]);
    expect(HOME_SHELF_MAX).toBe(20);
    expect(CONTINUE_MAX).toBe(HOME_SHELF_MAX);
  });

  it('fits a shelf of 6 channel tiles with any other shelf, and never three shelves (step 28b2)', () => {
    expect(CHANNEL_SHELF_HEIGHT).toBe(HOME.titleHeight + HOME.titleGap + LAYOUT.tileHeight);
    expect(CHANNEL_SHELF_HEIGHT).toBe(204);
    expect(CHANNEL_TILES).toBe(6);
    expect(CHANNEL_TILES).toBe(fits(LIVE.width, LAYOUT.tileWidth, HOME.tileGap));
    expect(6 * LAYOUT.tileWidth + 5 * HOME.tileGap).toBeLessThanOrEqual(LIVE.width);
    expect(SHELF_ORDER.map((id) => tilesInView(id))).toEqual([6, 8, 6, 8, 8, 6]);
    expect(SHELF_ORDER.filter(landscapeShelf)).toEqual([HOME_COMING, HOME_CHANNELS, HOME_MORE]);
    // The poster shelves are the tallest: two of anything fit, three of the shortest don't.
    expect(CHANNEL_SHELF_HEIGHT).toBeLessThan(SHELF_HEIGHT);
    expect(HOME_BODY - (CHANNEL_SHELF_HEIGHT + 2 * SHELF_HEIGHT + 2 * HOME.shelfGap)).toBeLessThan(0);
  });
});

describe('Home (RELAY step 102d3c): the screen drawn on', () => {
  /** 1280x1000 with 5% margins: 5 posters or 4 channel tiles across, still two shelves down. */
  const NARROW: Viewport = { width: 1280, height: 1000, safeX: 64, safeY: 50 };
  /** 1920x720: one shelf down. */
  const SHORT: Viewport = { width: 1920, height: 720, safeX: 96, safeY: 36 };

  it('gives the shelves and tiles in view on a screen: the TV’s are the constants, at least one of each', () => {
    expect(homeSizes(SCREEN)).toEqual({ shelves: 2, tiles: 8, channelTiles: 6 });
    expect(TV_HOME).toEqual({ shelves: HOME_SHELVES, tiles: HOME_TILES, channelTiles: CHANNEL_TILES });
    expect(homeSizes(NARROW)).toEqual({ shelves: 2, tiles: 5, channelTiles: 4 });
    expect(homeSizes(SHORT)).toEqual({ shelves: 1, tiles: 8, channelTiles: 6 });
    expect(homeSizes({ width: 200, height: 200, safeX: 10, safeY: 10 })).toEqual({ shelves: 1, tiles: 1, channelTiles: 1 });
    expect(SHELF_ORDER.map((id) => tilesInView(id, homeSizes(NARROW)))).toEqual([4, 5, 4, 5, 5, 4]);
  });

  it('opens with the screen it is given: its shelves’ zones and the shelves in view', async () => {
    const t = await setup({ screen: SHORT });
    const shown = t.home.screen.value!;
    expect(t.home.sizes.value).toEqual(homeSizes(SHORT));
    expect(shown.zone(HOME_MOVIES)).toMatchObject({ visible: 8 });
    // One shelf in view: DOWN moves the shelves with the focus.
    await t.press('DOWN');
    expect([t.at(), t.home.top.value]).toEqual(['home · movies 0', 1]);
  });

  it('takes a new screen while open: the zones made again around the focus, the shelves in view kept on it; closed, at the next open', async () => {
    const t = await setup();
    await t.press('DOWN');
    expect([t.at(), t.home.top.value]).toEqual(['home · movies 0', 0]);
    t.home.setScreen(SHORT);
    const shown = t.home.screen.value!;
    expect(t.home.sizes.value).toEqual(homeSizes(SHORT));
    expect([t.at(), t.home.top.value]).toEqual(['home · movies 0', 1]);
    // The view rested: a new screen waits for the next rest (the posters of the new view).
    await t.rest();
    const waiting = t.clock.pending();
    t.home.setScreen(NARROW);
    expect(t.clock.pending()).toBe(waiting + 1);
    expect(shown.zone(HOME_MOVIES)).toMatchObject({ visible: 5 });
    expect(shown.zone(HOME_CONTINUE)).toMatchObject({ visible: 5, count: 3 });
    expect(t.at()).toBe('home · movies 0');
    // Back on the TV: two shelves, the last two (no gap under the last); UP shows the first again.
    t.home.setScreen(SCREEN);
    expect([t.at(), t.home.top.value, shown.zone(HOME_MOVIES)]).toMatchObject(['home · movies 0', 1, { visible: 8 }]);
    await t.press('UP');
    expect([t.at(), t.home.top.value]).toEqual(['home · continue 0', 0]);
  });

  it('takes a screen while closed at its next open', async () => {
    const t = await setup({ open: false });
    t.home.setScreen(SHORT);
    expect(t.home.screen.value).toBeNull();
    t.home.open();
    await flush();
    expect(t.home.screen.value!.zone(HOME_MOVIES)).toMatchObject({ visible: 8 });
    await t.press('DOWN');
    expect(t.home.top.value).toBe(1);
  });
});

describe('mergeByKeys', () => {
  const a = [entry('s1', 'movie', 1), entry('s1', 'movie', 3)];
  const b = [entry('s1', 'series', 2), entry('s1', 'series', 4)];
  const keys = ['x:s1:movie:1', 'x:s1:series:2', 'x:s9:movie:9', 'x:s1:movie:3', 'x:s1:series:4'];

  it("merges two lists back into the keys' order, skipping the keys neither found", () => {
    expect(mergeByKeys(keys, a, b, 20).map((i) => i.key)).toEqual(['x:s1:movie:1', 'x:s1:series:2', 'x:s1:movie:3', 'x:s1:series:4']);
    expect(mergeByKeys(keys, b, a, 20).map((i) => i.key)).toEqual(['x:s1:movie:1', 'x:s1:series:2', 'x:s1:movie:3', 'x:s1:series:4']);
  });

  it('stops at `max`, and with either list empty', () => {
    expect(mergeByKeys(keys, a, b, 3).map((i) => i.key)).toEqual(['x:s1:movie:1', 'x:s1:series:2', 'x:s1:movie:3']);
    expect(mergeByKeys(keys, a, b, 0)).toEqual([]);
    expect(mergeByKeys(keys, [], b, 20).map((i) => i.key)).toEqual(['x:s1:series:2', 'x:s1:series:4']);
    expect(mergeByKeys(keys, a, [], 20).map((i) => i.key)).toEqual(['x:s1:movie:1', 'x:s1:movie:3']);
    expect(mergeByKeys([], a, b, 20)).toEqual([]);
  });
});

describe('Home (RELAY step 28b1): the shelves', () => {
  it('opens on "Continue watching", then the newest movies and the series updated last, read once each', async () => {
    const t = await setup();
    expect(t.home.screen.value).not.toBeNull();
    expect(t.home.status.value).toBe('ready');
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe(`${HOME_SCREEN} · continue 0`);
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Movie 50', 'Show 60', 'Movie 51']);
    expect(t.shelf(HOME_MOVIES)).toEqual(['Movie 0', 'Movie 1', 'Movie 2']);
    expect(t.shelf(HOME_SERIES)).toEqual(['Show 0', 'Show 1']);
    // Each shelf's zone holds its tiles, `HOME_TILES` in view.
    const screen = t.home.screen.value!;
    expect(screen.zone(HOME_CONTINUE)).toMatchObject({ kind: 'list', axis: 'horizontal', count: 3, visible: HOME_TILES });
    expect(screen.zone(HOME_MOVIES)).toMatchObject({ count: 3 });
    expect(screen.zone(HOME_SERIES)).toMatchObject({ count: 2 });
    expect(screen.zone(HOME_RETRY)).toMatchObject({ count: 0 });
    // One `itemsByKey` per kind with every key left part way, from the profile's sources; one `recent` per kind.
    const keys = [keyOf(0), keyOf(1), keyOf(2)];
    expect(t.engine.keyCalls).toEqual([
      { keys, kind: 'movie', sources: ['s1', 's2'], limit: CONTINUE_MAX },
      { keys, kind: 'series', sources: ['s1', 's2'], limit: CONTINUE_MAX },
    ]);
    expect(t.engine.recentCalls).toEqual([
      { sources: ['s1', 's2'], kind: 'movie', limit: HOME_SHELF_MAX },
      { sources: ['s1', 's2'], kind: 'series', limit: HOME_SHELF_MAX },
    ]);
    // The rest's wait, then the posters downloading.
    expect(t.home.pending.value).toBe(1);
    await t.rest();
    expect(t.home.pending.value).toBe(6);
  });

  it('shows "loading" until every read is in', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['recent']);
    const t = await setup({ engine });
    expect(t.home.status.value).toBe('loading');
    expect(t.home.shelves.value).toEqual([]);
    expect(t.home.pending.value).toBe(1);
    // Keys while the profile is still out: nothing else is read (no "Continue watching" alone), no poster asked.
    const slow = new FakeEngine();
    slow.hold = new Set(['profile']);
    const u = await setup({ engine: slow });
    await u.press('RIGHT', 'DOWN', 'LEFT');
    await u.rest();
    expect(slow.keyCalls).toEqual([]);
    expect(u.home.status.value).toBe('loading');
    expect(u.home.pending.value).toBe(1);
    // Back while it loads closes it.
    await t.press('BACK');
    expect(t.home.screen.value).toBeNull();
    expect(t.at()).toBe('live · header 3');
  });

  it('merges the movies and the shows left part way into the places\' order, at most 20', async () => {
    const engine = new FakeEngine();
    const keys: string[] = [];
    for (let n = 0; n < 30; n += 1) {
      const item = entry(n % 3 === 0 ? 's1' : 's2', n % 2 === 0 ? 'movie' : 'series', n);
      engine.known[item.key] = item;
      keys.push(item.key);
    }
    // A key no catalog lists (a removed source's, or a panel show's episode) drops out.
    keys.splice(1, 0, 'x:s9:movie:99', 'x:s1:episode:7');
    const t = await setup({ engine, left: keys });
    const want: string[] = [];
    for (let n = 0; n < 20; n += 1) want.push(`${n % 2 === 0 ? 'Movie' : 'Show'} ${n}`);
    expect(t.shelf(HOME_CONTINUE)).toEqual(want);
    expect(t.home.screen.value!.zone(HOME_CONTINUE)).toMatchObject({ count: 20 });
  });

  it('keeps 20 tiles a shelf at most', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 30), series: dated('series', 25) };
    const t = await setup({ engine, left: [] });
    expect(t.shelf(HOME_MOVIES)).toHaveLength(20);
    expect(t.shelf(HOME_SERIES)).toHaveLength(20);
  });

  it('hides an empty shelf: nothing left part way opens on the newest movies', async () => {
    const t = await setup({ left: [] });
    expect(t.home.shelves.value).toEqual([HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe('home · movies 0');
    // Nothing to ask with no places.
    expect(t.engine.keyCalls).toEqual([]);
    // UP from the first shelf shown goes nowhere (the empty one is skipped).
    await t.press('UP');
    expect(t.at()).toBe('home · movies 0');
    const shows = new FakeEngine();
    shows.newest = { movie: [], series: dated('series', 2) };
    const only = await setup({ engine: shows, left: ['x:s1:movie:404'] });
    expect(only.home.shelves.value).toEqual([HOME_SERIES]);
    expect(only.at()).toBe('home · series 0');
    expect(only.home.top.value).toBe(0);
    // Asked, found nothing.
    expect(only.engine.keyCalls).toHaveLength(2);
  });

  it('says there is nothing yet when every shelf is empty; Back closes it', async () => {
    const engine = new FakeEngine();
    const t = await setup({ engine, left: [] });
    expect(t.home.status.value).toBe('empty');
    expect(t.home.shelves.value).toEqual([]);
    expect(t.at()).toBe('home · continue -1');
    await t.press('OK', 'RIGHT', 'DOWN');
    expect(t.select).not.toHaveBeenCalled();
    await t.press('BACK');
    expect(t.home.screen.value).toBeNull();
    expect(t.at()).toBe('live · header 3');
  });

  it('reads the shelves without the places: no "Continue watching", no bars', async () => {
    const t = await setup({ progress: null });
    expect(t.home.shelves.value).toEqual([HOME_MOVIES, HOME_SERIES]);
    expect(t.engine.keyCalls).toEqual([]);
    expect(t.home.progress(HOME_MOVIES, 0)).toBeUndefined();
  });

  it('reads the profile with no sources as no shelves', async () => {
    const engine = new FakeEngine();
    engine.profileDoc = null;
    const t = await setup({ engine, left: [keyOf(0)] });
    expect(t.home.status.value).toBe('empty');
    expect(t.engine.recentCalls[0]!.sources).toEqual([]);
  });

  it('says the read failed and tries again on OK', async () => {
    const engine = new FakeEngine();
    engine.failRecent = true;
    engine.newest = { movie: dated('movie', 2), series: [] };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await setup({ engine, left: [] });
    expect(t.home.status.value).toBe('failed');
    expect(t.home.shelves.value).toEqual([]);
    expect(t.at()).toBe('home · retry 0');
    expect(t.home.screen.value!.zone(HOME_MOVIES)).toMatchObject({ count: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    await t.rest();
    expect(t.home.pending.value).toBe(0);
    engine.failRecent = false;
    await t.press('OK');
    expect(t.home.status.value).toBe('ready');
    expect(t.at()).toBe('home · movies 0');
    expect(t.home.screen.value!.zone(HOME_RETRY)).toMatchObject({ count: 0 });
    // A failed "Continue watching" fails the screen too.
    engine.failKeys = true;
    const keys = await setup({ engine, left: [keyOf(0)] });
    expect(keys.home.status.value).toBe('failed');
    // So does the profile.
    const profile = new FakeEngine();
    profile.failProfile = true;
    const none = await setup({ engine: profile });
    expect(none.home.status.value).toBe('failed');
    warn.mockRestore();
  });

  it("draws a tile's bar again when a place is saved", async () => {
    const t = await setup();
    let runs = 0;
    const stop = effect(() => {
      t.home.progress(HOME_CONTINUE, 0);
      runs += 1;
    });
    expect(runs).toBe(1);
    t.kept.set([keyOf(0), keyOf(1), keyOf(2)]);
    expect(runs).toBe(2);
    stop();
  });

  it('loads the posters by the tier of each opening', async () => {
    let tier: DeviceTier = 'full';
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 8), series: [] };
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 6 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined, now: () => 0 });
    const clock = manualTimers();
    const home = createHome({ nav, engine, timers: clock.timers, tier: () => tier });
    home.open();
    await flush();
    clock.advance(POSTER_TIERS.full.restMs);
    expect(home.pending.value).toBe(6);
    nav.handle('BACK');
    tier = 'low';
    home.open();
    await flush();
    clock.advance(POSTER_TIERS.low.restMs);
    expect(home.pending.value).toBe(2);
  });

  it('draws the bars of what was left part way, on every shelf', async () => {
    const t = await setup();
    t.kept.shares[keyOf(1)] = 0.4;
    t.kept.shares['x:s2:movie:1'] = 0.7;
    expect(t.home.progress(HOME_CONTINUE, 1)).toBe(0.4);
    expect(t.home.progress(HOME_CONTINUE, 0)).toBeUndefined();
    expect(t.home.progress(HOME_MOVIES, 1)).toBe(0.7);
    expect(t.home.progress(HOME_MOVIES, 7)).toBeUndefined();
  });
});

describe('Home (RELAY step 28b1): keys', () => {
  it('moves along a shelf and between shelves, each keeping its place; UP from the first and DOWN from the last go nowhere', async () => {
    const t = await setup();
    await t.press('UP');
    expect(t.at()).toBe('home · continue 0');
    await t.press('RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · continue 2');
    await t.press('RIGHT');
    expect(t.at()).toBe('home · continue 2');
    await t.press('DOWN');
    expect(t.at()).toBe('home · movies 0');
    await t.press('RIGHT', 'DOWN', 'RIGHT');
    expect(t.at()).toBe('home · series 1');
    await t.press('DOWN');
    expect(t.at()).toBe('home · series 1');
    await t.press('UP');
    expect(t.at()).toBe('home · movies 1');
    await t.press('UP');
    expect(t.at()).toBe('home · continue 2');
    await t.press('LEFT');
    expect(t.at()).toBe('home · continue 1');
  });

  it('keeps the focused shelf in view, moving the shelves as little as it can', async () => {
    const t = await setup();
    expect(t.home.top.value).toBe(0);
    await t.press('DOWN');
    expect(t.home.top.value).toBe(0);
    await t.press('DOWN');
    expect(t.at()).toBe('home · series 0');
    expect(t.home.top.value).toBe(1);
    await t.press('UP');
    expect(t.home.top.value).toBe(1);
    await t.press('UP');
    expect(t.home.top.value).toBe(0);
    // Down to the series and up one: the series gone on a swap, the shelves come down (no gap under the last).
    await t.press('DOWN', 'DOWN', 'UP');
    expect(t.at()).toBe('home · movies 0');
    expect(t.home.top.value).toBe(1);
    t.engine.newest = { movie: dated('movie', 3), series: [] };
    t.home.catalogChanged();
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES]);
    expect(t.at()).toBe('home · movies 0');
    expect(t.home.top.value).toBe(0);
  });

  it('follows a touch list scroll (step 102d): the shelves move, the focus stays, new shelves keep the view until the focus moves', async () => {
    const t = await setup();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    t.home.scrollTo(1);
    expect([t.at(), t.home.top.value]).toEqual(['home · continue 0', 1]);
    // Within the shelves: no gap under the last, none above the first.
    t.home.scrollTo(5);
    expect(t.home.top.value).toBe(1);
    t.home.scrollTo(-3);
    expect(t.home.top.value).toBe(0);
    t.home.scrollTo(1);
    // A shelf's own scroll along it leaves the shelves where they are.
    t.home.screen.value!.scrollTo(HOME_MOVIES, 2);
    await flush();
    expect([t.at(), t.home.top.value]).toEqual(['home · continue 0', 1]);
    // New shelves: the view kept.
    t.home.catalogChanged();
    await flush();
    expect([t.at(), t.home.top.value]).toEqual(['home · continue 0', 1]);
    // The focus moves: the shelves come back to it.
    await t.press('RIGHT');
    expect([t.at(), t.home.top.value]).toEqual(['home · continue 1', 0]);
    // A scroll from the last shelf, then a key that leaves the focus where it was (the wall): the view stays.
    await t.press('DOWN', 'DOWN');
    expect([t.at(), t.home.top.value]).toEqual(['home · series 0', 1]);
    t.home.scrollTo(0);
    await t.press('LEFT');
    expect([t.at(), t.home.top.value]).toEqual(['home · series 0', 0]);
    await t.press('UP');
    expect([t.at(), t.home.top.value]).toEqual(['home · movies 0', 0]);
  });

  it('opens a tile on OK: `select` with its item, whatever its kind; Back from it returns to the tile', async () => {
    const t = await setup();
    await t.press('RIGHT', 'OK');
    expect(t.select).toHaveBeenLastCalledWith(LEFT[1]);
    await t.press('DOWN', 'OK');
    expect(t.select).toHaveBeenLastCalledWith(t.home.item(HOME_MOVIES, 0));
    expect(t.home.item(HOME_MOVIES, 0)!.kind).toBe('movie');
    await t.press('DOWN', 'OK');
    expect(t.select).toHaveBeenLastCalledWith(t.home.item(HOME_SERIES, 0));
    expect(t.select).toHaveBeenCalledTimes(3);
    await t.away(null);
    expect(t.at()).toBe('home · series 0');
  });

  it('closes on Back, from any shelf, onto the header; nothing is held then', async () => {
    const t = await setup({ channels: [chan('s1', 1)] });
    await t.press('DOWN', 'DOWN', 'RIGHT', 'BACK');
    expect(t.home.screen.value).toBeNull();
    expect(t.at()).toBe('live · header 3');
    expect(t.home.item(HOME_MOVIES, 0)).toBeNull();
    expect(t.home.item(HOME_CHANNELS, 0)).toBeNull();
    expect(t.home.shelves.value).toEqual([]);
    expect(t.home.pending.value).toBe(0);
    // It opens again on the first shelf's first tile, read again.
    t.home.open();
    await flush();
    expect(t.at()).toBe('home · continue 0');
    expect(t.engine.recentCalls).toHaveLength(4);
    // Opening an open Home does nothing.
    t.home.open();
    await flush();
    expect(t.engine.recentCalls).toHaveLength(4);
    expect(t.nav.snapshot().depth).toBe(2);
  });
});

describe("Home (RELAY step 96p1, ux-pass W6): the header's buttons", () => {
  const count = (t: Awaited<ReturnType<typeof setup>>): number => {
    const zone = t.home.screen.value!.zone(HOME_HEADER);
    return zone.kind === 'list' ? zone.count : -1;
  };

  it('has the live header\'s buttons: 6, 7 with "Who\'s watching?", one less for a kids viewer; none without `header`', async () => {
    const plain = await setup({ header: true });
    expect(count(plain)).toBe(6);
    expect(plain.home.header).toEqual({ kids: false, viewerSwitch: false });
    const who = await setup({ header: { who: true } });
    expect(count(who)).toBe(7);
    expect(who.home.header).toEqual({ kids: false, viewerSwitch: true, viewer: VIEWER });
    const kids = await setup({ header: { who: true, kids: true } });
    expect(count(kids)).toBe(6);
    expect(kids.home.header).toEqual({ kids: true, viewerSwitch: true, viewer: VIEWER });
    const none = await setup();
    expect(count(none)).toBe(0);
    expect(none.home.header).toBeNull();
    // Without them, UP from the first shelf goes nowhere, as before.
    await none.press('UP');
    expect(none.at()).toBe('home · continue 0');
  });

  it('goes UP from the first shelf shown to the header and DOWN back to that shelf, each keeping its place', async () => {
    const t = await setup({ header: true });
    await t.press('RIGHT', 'UP');
    expect(t.at()).toBe('home · header 0');
    await t.press('RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · header 2');
    await t.press('DOWN');
    expect(t.at()).toBe('home · continue 1');
    await t.press('DOWN', 'UP', 'UP');
    expect(t.at()).toBe('home · header 2');
    // Nothing left part way: the first shelf shown is the newest movies'.
    const later = await setup({ header: true, left: [] });
    expect(later.at()).toBe('home · movies 0');
    await later.press('UP');
    expect(later.at()).toBe('home · header 0');
    await later.press('DOWN');
    expect(later.at()).toBe('home · movies 0');
    // "Coming up for you" first (step 68e2): from it.
    const coming = await setup({ header: true, engine: knowing(live('s1', 1)), reminders: [rem('s1', 1, 60, 'Later')], left: [] });
    expect(coming.at()).toBe('home · coming 0');
    await coming.press('UP');
    expect(coming.at()).toBe('home · header 0');
    await coming.press('DOWN');
    expect(coming.at()).toBe('home · coming 0');
  });

  it('opens each button\'s screen over Home on OK; "Live TV" closes Home, as Back does', async () => {
    const t = await setup({ header: { who: true } });
    t.home.screen.value!.focus(HOME_HEADER, HEADER_MOVIES);
    await t.press('OK');
    expect(t.opens.movies).toHaveBeenCalledTimes(1);
    t.home.screen.value!.focus(HOME_HEADER, HEADER_SERIES);
    await t.press('OK');
    expect(t.opens.series).toHaveBeenCalledTimes(1);
    t.home.screen.value!.focus(HOME_HEADER, HEADER_SEARCH);
    await t.press('OK');
    expect(t.opens.search).toHaveBeenCalledTimes(1);
    t.home.screen.value!.focus(HOME_HEADER, HEADER_SETTINGS);
    await t.press('OK');
    expect(t.opens.settings).toHaveBeenCalledTimes(1);
    t.home.screen.value!.focus(HOME_HEADER, HEADER_WHO);
    await t.press('OK');
    expect(t.opens.switchViewer).toHaveBeenCalledTimes(1);
    // Each opened over Home: it is still open, and nothing else ran.
    expect(t.home.screen.value).not.toBeNull();
    expect(t.opens.guide).not.toHaveBeenCalled();
    expect(t.opens.movies).toHaveBeenCalledTimes(1);
    expect(t.opens.series).toHaveBeenCalledTimes(1);
    expect(t.opens.search).toHaveBeenCalledTimes(1);
    expect(t.opens.settings).toHaveBeenCalledTimes(1);
    t.home.screen.value!.focus(HOME_HEADER, HEADER_HOME);
    await t.press('OK');
    expect(t.home.screen.value).toBeNull();
    expect(t.at()).toBe('live · header 3');
    expect(t.home.shelves.value).toEqual([]);
    expect(t.opens.guide).not.toHaveBeenCalled();
    // A kids viewer's "Who's watching?" sits where "Settings" was.
    const kids = await setup({ header: { who: true, kids: true } });
    kids.home.screen.value!.focus(HOME_HEADER, HEADER_SETTINGS);
    await kids.press('OK');
    expect(kids.opens.switchViewer).toHaveBeenCalledTimes(1);
    expect(kids.opens.settings).not.toHaveBeenCalled();
  });

  it('closes Home before it opens the guide: "Guide", the green key and the Guide key', async () => {
    const t = await setup({ header: true });
    await t.press('UP');
    expect(t.at()).toBe(`home · header ${HEADER_GUIDE}`);
    await t.press('OK');
    expect(t.opens.guide).toHaveBeenCalledTimes(1);
    expect(t.guideAfterClose).toEqual([true]);
    expect(t.home.screen.value).toBeNull();
    for (const key of ['GREEN', 'GUIDE'] as const) {
      t.home.open();
      await flush();
      await t.press(key);
      expect(t.home.screen.value).toBeNull();
    }
    expect(t.guideAfterClose).toEqual([true, true, true]);
    expect(t.opens.search).not.toHaveBeenCalled();
  });

  it('opens the search on the blue key from a shelf; without the buttons the colour keys do nothing', async () => {
    const t = await setup({ header: true });
    await t.press('DOWN', 'BLUE');
    expect(t.opens.search).toHaveBeenCalledTimes(1);
    expect(t.at()).toBe('home · movies 0');
    const none = await setup();
    for (const key of ['GREEN', 'GUIDE', 'BLUE'] as const) await none.press(key);
    expect(none.at()).toBe('home · continue 0');
    expect(none.home.screen.value).not.toBeNull();
  });

  it('keeps a focus in the header through a read: the first one (UP while it loads), a swap, a refresh, a failure', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 3), series: dated('series', 2) };
    for (const item of LEFT) engine.known[item.key] = item;
    engine.hold = new Set(['profile']);
    const t = await setup({ header: true, engine });
    expect(t.home.status.value).toBe('loading');
    await t.press('UP', 'RIGHT');
    expect(t.at()).toBe('home · header 1');
    engine.hold = new Set();
    engine.held.profile.shift()!.resolve(engine.profileDoc);
    await flush();
    expect(t.home.status.value).toBe('ready');
    expect(t.at()).toBe('home · header 1');
    // A catalog swap reads every shelf again.
    t.home.catalogChanged();
    await flush();
    expect(t.engine.recentCalls.length).toBeGreaterThan(2);
    expect(t.at()).toBe('home · header 1');
    // "Continue watching" read again (a save while a screen was over Home).
    await t.away([keyOf(3)]);
    expect(t.shelf(HOME_CONTINUE, 5)).toEqual([LEFT[3]!.name]);
    expect(t.at()).toBe('home · header 1');
    // A failed read: "Try again" waits under it.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.failRecent = true;
    t.home.catalogChanged();
    await flush();
    expect(t.home.status.value).toBe('failed');
    expect(t.at()).toBe('home · header 1');
    await t.press('DOWN');
    expect(t.at()).toBe('home · retry 0');
    await t.press('UP');
    expect(t.at()).toBe('home · header 1');
    warn.mockRestore();
  });

  it('leaves the shelves where they are while the focus is in the header (a pointer there)', async () => {
    const t = await setup({ header: true });
    await t.press('DOWN', 'DOWN');
    expect(t.home.top.value).toBe(1);
    t.home.screen.value!.focus(HOME_HEADER, HEADER_SEARCH);
    await flush();
    expect(t.at()).toBe(`home · header ${HEADER_SEARCH}`);
    expect(t.home.top.value).toBe(1);
    await t.press('DOWN');
    expect(t.at()).toBe('home · continue 0');
    expect(t.home.top.value).toBe(0);
  });
});

describe('Home (RELAY step 28b1): read again', () => {
  it('reads "Continue watching" again when back on top after a save: the focus follows its item', async () => {
    const t = await setup();
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect(t.select).toHaveBeenLastCalledWith(LEFT[2]);
    // Played: it is the newest now.
    await t.away([keyOf(2), keyOf(0), keyOf(1)]);
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Movie 51', 'Movie 50', 'Show 60']);
    expect(t.at()).toBe('home · continue 0');
    // The other shelves are not read again.
    expect(t.engine.recentCalls).toHaveLength(2);
    expect(t.engine.keyCalls).toHaveLength(4);
    // Back on top with nothing saved: nothing is read.
    await t.away(null);
    expect(t.engine.keyCalls).toHaveLength(4);
  });

  it('keeps the place of an item gone, clamped; with the shelf gone, the first shelf\'s first tile', async () => {
    const t = await setup();
    await t.press('RIGHT', 'RIGHT');
    // Watched to its end: gone.
    await t.away([keyOf(0), keyOf(1)]);
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Movie 50', 'Show 60']);
    expect(t.at()).toBe('home · continue 1');
    await t.away([]);
    expect(t.home.shelves.value).toEqual([HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe('home · movies 0');
    expect(t.home.top.value).toBe(0);
  });

  it('adds the shelf when something is left part way from another shelf: the focus stays on its tile, in view', async () => {
    const t = await setup({ left: [] });
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('home · series 1');
    expect(t.home.top.value).toBe(0);
    // Its key not in the catalogs (yet): still no shelf.
    await t.away(['x:s2:series:1']);
    expect(t.home.shelves.value).toEqual([HOME_MOVIES, HOME_SERIES]);
    expect(t.engine.keyCalls).toHaveLength(2);
    t.engine.known['x:s2:series:1'] = entry('s2', 'series', 1);
    // (Known after the read: read again on the next save.)
    await t.away(['x:s2:series:1', 'x:s2:movie:404']);
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Show 1']);
    expect(t.at()).toBe('home · series 1');
    expect(t.home.top.value).toBe(1);
  });

  it('reads every shelf again on a catalog swap, the focus on its item', async () => {
    const t = await setup();
    await t.press('DOWN', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · movies 2');
    // A newer movie came first.
    t.engine.newest = { movie: [{ added: 2000, item: entry('s2', 'movie', 9) }].concat(dated('movie', 3)), series: dated('series', 2) };
    t.home.catalogChanged();
    expect(t.home.status.value).toBe('ready');
    await flush();
    expect(t.shelf(HOME_MOVIES)).toEqual(['Movie 9', 'Movie 0', 'Movie 1', 'Movie 2']);
    expect(t.at()).toBe('home · movies 3');
    expect(t.engine.recentCalls).toHaveLength(4);
    expect(t.engine.keyCalls).toHaveLength(4);
    // Its item gone: the same place (clamped).
    t.engine.newest = { movie: dated('movie', 2, 'new '), series: dated('series', 2) };
    t.home.catalogChanged();
    await flush();
    expect(t.shelf(HOME_MOVIES)).toEqual(['Movie new 0', 'Movie new 1']);
    expect(t.at()).toBe('home · movies 1');
    // Its shelf gone: the first shelf's first tile.
    t.engine.newest = { movie: [], series: dated('series', 2) };
    t.home.catalogChanged();
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_SERIES]);
    expect(t.at()).toBe('home · continue 0');
  });

  it('reads again from the loading screen on a swap while it loads or after a failure, and not at all once closed', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 2), series: [] };
    engine.hold = new Set(['recent']);
    const t = await setup({ engine, left: [] });
    t.home.catalogChanged();
    expect(t.home.status.value).toBe('loading');
    // The first load's answers are dropped; the swap's are taken.
    for (const held of engine.held.recent.splice(0, 2)) held.resolve([]);
    await flush();
    expect(t.home.status.value).toBe('loading');
    for (const held of engine.held.recent.splice(0)) held.resolve(engine.newest[held.arg as Kind]);
    await flush();
    expect(t.home.status.value).toBe('ready');
    expect(t.at()).toBe('home · movies 0');
    // A failure, then a swap: read again.
    engine.hold = new Set();
    engine.failRecent = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.home.catalogChanged();
    await flush();
    expect(t.home.status.value).toBe('failed');
    // Nothing of the shelves before is held: "Try again" alone.
    expect(t.home.shelves.value).toEqual([]);
    expect(t.home.item(HOME_MOVIES, 0)).toBeNull();
    expect(t.home.screen.value!.zone(HOME_MOVIES)).toMatchObject({ count: 0 });
    expect(t.at()).toBe('home · retry 0');
    engine.failRecent = false;
    t.home.catalogChanged();
    await flush();
    expect(t.home.status.value).toBe('ready');
    warn.mockRestore();
    // Empty, then a swap brings movies: from the loading screen, on the first.
    engine.newest = { movie: [], series: [] };
    t.home.catalogChanged();
    await flush();
    expect(t.home.status.value).toBe('empty');
    engine.newest = { movie: dated('movie', 1), series: [] };
    engine.hold = new Set(['recent']);
    t.home.catalogChanged();
    expect(t.home.status.value).toBe('loading');
    await flush();
    for (const held of engine.held.recent.splice(0)) held.resolve(engine.newest[held.arg as Kind]);
    await flush();
    expect(t.at()).toBe('home · movies 0');
    engine.hold = new Set();
    // Closed: nothing is read.
    await t.press('BACK');
    const calls = engine.recentCalls.length;
    t.home.catalogChanged();
    await flush();
    expect(engine.recentCalls).toHaveLength(calls);
  });

  it('drops an answer for a closed screen, a disposed one, or a read a swap overtook', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 2), series: [] };
    engine.hold = new Set(['profile']);
    const t = await setup({ engine, left: [] });
    await t.press('BACK');
    engine.held.profile[0]!.resolve(engine.profileDoc);
    await flush();
    expect(t.home.screen.value).toBeNull();
    expect(t.home.item(HOME_MOVIES, 0)).toBeNull();
    // Open again, then disposed while it reads.
    t.home.open();
    t.home.dispose();
    engine.held.profile[1]!.resolve(engine.profileDoc);
    await flush();
    expect(t.home.item(HOME_MOVIES, 0)).toBeNull();
    expect(t.home.status.value).toBe('loading');
    // A failure after a close: dropped too.
    const failing = new FakeEngine();
    failing.hold = new Set(['profile']);
    const f = await setup({ engine: failing });
    await f.press('BACK');
    failing.held.profile[0]!.reject(new Error('gone'));
    await flush();
    expect(f.home.status.value).toBe('loading');
    // A "Continue watching" read that a swap overtook.
    const keys = new FakeEngine();
    keys.newest = { movie: dated('movie', 2), series: [] };
    for (const item of LEFT) keys.known[item.key] = item;
    const k = await setup({ engine: keys });
    keys.hold = new Set(['keys']);
    await k.away([keyOf(1)]);
    expect(keys.held.keys).toHaveLength(2);
    keys.hold = new Set();
    k.home.catalogChanged();
    await flush();
    expect(k.shelf(HOME_CONTINUE)).toEqual(['Show 60']);
    for (const held of keys.held.keys.splice(0)) held.resolve([]);
    await flush();
    expect(k.shelf(HOME_CONTINUE)).toEqual(['Show 60']);
  });

  it('drops a failed read that a swap overtook, or that came after a dispose', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 2), series: [] };
    engine.hold = new Set(['profile']);
    const t = await setup({ engine, left: [] });
    t.home.catalogChanged();
    engine.held.profile[0]!.reject(new Error('old'));
    await flush();
    expect(t.home.status.value).toBe('loading');
    engine.held.profile[1]!.resolve(engine.profileDoc);
    await flush();
    expect(t.home.status.value).toBe('ready');
    const u = await setup({ engine, left: [] });
    u.home.dispose();
    engine.held.profile[2]!.reject(new Error('late'));
    await flush();
    expect(u.home.status.value).toBe('loading');
    expect(u.home.screen.value!.zone(HOME_RETRY)).toMatchObject({ count: 0 });
  });

  it('takes the newest of two "Continue watching" reads', async () => {
    const t = await setup();
    t.engine.hold = new Set(['keys']);
    await t.away([keyOf(1)]);
    await t.away([keyOf(2)]);
    expect(t.engine.held.keys).toHaveLength(4);
    const older = t.engine.held.keys.splice(0, 2);
    for (const held of t.engine.held.keys.splice(0)) held.resolve(held.arg === 'movie' ? [LEFT[2]!] : []);
    await flush();
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Movie 51']);
    for (const held of older) held.resolve(held.arg === 'movie' ? [] : [LEFT[1]!]);
    await flush();
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Movie 51']);
  });

  it('reads nothing on a swap once disposed', async () => {
    const t = await setup();
    t.home.dispose();
    t.home.catalogChanged();
    await flush();
    expect(t.engine.recentCalls).toHaveLength(2);
    expect(t.home.pending.value).toBe(0);
  });

  it("drops a refresh's answer once disposed", async () => {
    const t = await setup();
    t.engine.hold = new Set(['keys']);
    await t.away([keyOf(1)]);
    t.home.dispose();
    for (const held of t.engine.held.keys.splice(0)) held.resolve([LEFT[1]!]);
    await flush();
    expect(t.home.item(HOME_CONTINUE, 0)).toBeNull();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
  });

  it("drops a refresh's answer once closed, and logs a refresh that failed", async () => {
    const t = await setup();
    t.engine.hold = new Set(['keys']);
    await t.away([keyOf(1)]);
    await t.press('BACK');
    for (const held of t.engine.held.keys.splice(0)) held.resolve([LEFT[1]!]);
    await flush();
    expect(t.home.item(HOME_CONTINUE, 0)).toBeNull();
    const u = await setup();
    u.engine.failKeys = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await u.away([keyOf(1)]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(u.shelf(HOME_CONTINUE)).toEqual(['Movie 50', 'Show 60', 'Movie 51']);
    warn.mockRestore();
  });
});

describe('Home (RELAY step 28b2): recent channels', () => {
  it('lists the channels played last from the stored sources after "Continue watching", newest first', async () => {
    const t = await setup({ channels: [chan('s2', 1), chan('s3', 2), chan('s1', 3)] });
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_CHANNELS, HOME_MOVIES, HOME_SERIES]);
    // s3 isn't stored (a removed source): its channel is left out.
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s2 1', 'Live s1 3']);
    expect(t.home.item(HOME_CHANNELS, 0)).toEqual(chan('s2', 1).item);
    expect(t.home.item(HOME_CHANNELS, 2)).toBeNull();
    expect(t.at()).toBe('home · continue 0');
    await t.press('DOWN');
    expect(t.at()).toBe('home · channels 0');
    await t.press('DOWN');
    expect(t.at()).toBe('home · movies 0');
    await t.press('UP', 'UP');
    expect(t.at()).toBe('home · continue 0');
  });

  it('lists 20 channels at most, counting only the stored sources\' ones', async () => {
    const many = [chan('s3', 90), chan('s3', 91), chan('s3', 92)];
    for (let n = 0; n < 25; n += 1) many.push(chan('s1', n));
    const t = await setup({ channels: many });
    const names = t.shelf(HOME_CHANNELS);
    expect(names).toHaveLength(HOME_SHELF_MAX);
    expect(names[0]).toBe('Live s1 0');
    expect(names[19]).toBe('Live s1 19');
  });

  it("leaves out the channels the query worker keeps back (step 38b: locked, or gone), asking once for the stored sources' keys", async () => {
    const engine = new FakeEngine();
    engine.withheld.add('x:s1:live:2');
    const t = await setup({ engine, channels: [chan('s1', 1), chan('s3', 9), chan('s1', 2), chan('s2', 3)] });
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 1', 'Live s2 3']);
    expect(engine.liveCalls).toEqual([{ keys: ['x:s1:live:1', 'x:s1:live:2', 'x:s2:live:3'], kind: 'live', sources: ['s1', 's2'], limit: 3 }]);
    // Every one kept back: no shelf. None from a stored source: nothing asked.
    const all = new FakeEngine();
    all.withheld.add('x:s1:live:1');
    expect((await setup({ engine: all, channels: [chan('s1', 1)] })).home.shelves.value).not.toContain(HOME_CHANNELS);
    const none = new FakeEngine();
    await setup({ engine: none, channels: [chan('s3', 1)] });
    expect(none.liveCalls).toEqual([]);
  });

  it('fills its 20 tiles past the channels kept back (step 38b)', async () => {
    const engine = new FakeEngine();
    engine.withheld.add('x:s1:live:0');
    engine.withheld.add('x:s1:live:5');
    const many: LastChannel[] = [];
    for (let n = 0; n < 25; n += 1) many.push(chan('s1', n));
    const t = await setup({ engine, channels: many });
    const names = t.shelf(HOME_CHANNELS);
    expect(names).toHaveLength(HOME_SHELF_MAX);
    expect(names[0]).toBe('Live s1 1');
    expect(names[4]).toBe('Live s1 6');
    expect(names[19]).toBe('Live s1 21');
  });

  it('reads them again through the query worker back on top (step 38b), dropping a read a load came after', async () => {
    const engine = new FakeEngine();
    const t = await setup({ engine, channels: [chan('s1', 1)], left: [] });
    // A channel played, locked since (an unlock is over): back on top it isn't listed.
    engine.withheld.add('x:s1:live:2');
    await t.played(chan('s1', 2));
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 1']);
    // A read held, then a load (a catalog swap) reads them too: the older answer is dropped.
    engine.withheld.clear();
    engine.hold.add('live');
    await t.played(chan('s1', 3));
    engine.hold.delete('live');
    t.home.catalogChanged();
    await flush();
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 3', 'Live s1 2', 'Live s1 1']);
    engine.held.live[0]!.resolve([{ key: 'x:s1:live:1' } as CatalogItem]);
    await flush();
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 3', 'Live s1 2', 'Live s1 1']);
  });

  it("fails like its other reads when the query worker can't give the channels (step 38b)", async () => {
    const engine = new FakeEngine();
    engine.failKeys = true;
    const t = await setup({ engine, channels: [chan('s1', 1)], left: [] });
    expect(t.home.status.value).toBe('failed');
  });

  it('hides the shelf with no channel played, or without the memory; opens on it with nothing left part way', async () => {
    expect((await setup({ channels: [] })).home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect((await setup()).home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    const t = await setup({ channels: [chan('s1', 1)], left: [] });
    expect(t.home.shelves.value).toEqual([HOME_CHANNELS, HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe('home · channels 0');
    // Only channels: Home isn't empty.
    const engine = new FakeEngine();
    const only = await setup({ engine, channels: [chan('s2', 4)], left: [] });
    expect(only.home.status.value).toBe('ready');
    expect(only.home.shelves.value).toEqual([HOME_CHANNELS]);
  });

  it('plays a channel on OK: `play` with it as kept; back on top, it leads the shelf with the focus on it', async () => {
    const channels = [chan('s1', 1), chan('s2', 2, null, 40), chan('s1', 3)];
    const t = await setup({ channels });
    await t.press('DOWN', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · channels 2');
    await t.press('OK');
    expect(t.play).toHaveBeenCalledWith(channels[2]);
    expect(t.select).not.toHaveBeenCalled();
    await t.played(channels[2]!);
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 3', 'Live s1 1', 'Live s2 2']);
    expect(t.at()).toBe('home · channels 0');
    // Another, from the middle: the same.
    await t.press('RIGHT', 'OK');
    expect(t.play).toHaveBeenLastCalledWith(channels[0]);
    await t.played(channels[0]!);
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 1', 'Live s1 3', 'Live s2 2']);
    expect(t.at()).toBe('home · channels 0');
    // OK on a movie still opens its details.
    await t.press('DOWN', 'OK');
    expect(t.select).toHaveBeenCalledTimes(1);
    expect(t.play).toHaveBeenCalledTimes(2);
  });

  it('adds the shelf when the first channel is played from elsewhere on Home, keeping the focus on its tile', async () => {
    const t = await setup({ channels: [] });
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('home · movies 1');
    await t.played(chan('s1', 7));
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_CHANNELS, HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe('home · movies 1');
    expect(t.home.top.value).toBe(1);
  });

  it('reads the channels again only when they changed, and only with shelves on show', async () => {
    const t = await setup({ channels: [chan('s1', 1)] });
    const shown = t.home.shelves.value;
    await t.away(null);
    await t.press('RIGHT');
    expect(t.home.shelves.value).toBe(shown);
    // A save: "Continue watching" alone is read again; the channels stay.
    await t.away([keyOf(1)]);
    expect(t.shelf(HOME_CONTINUE)).toEqual([LEFT[1]!.name]);
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 1']);
    // Nothing on Home: nothing is read on top again (no tile to keep).
    const engine = new FakeEngine();
    const empty = await setup({ engine, channels: [], left: [] });
    expect(empty.home.status.value).toBe('empty');
    empty.setRecent([chan('s1', 2)]);
    await empty.away(null);
    expect(empty.home.status.value).toBe('empty');
    expect(empty.home.shelves.value).toEqual([]);
    // It is read at the next opening.
    await empty.press('BACK');
    empty.home.open();
    await flush();
    expect(empty.home.shelves.value).toEqual([HOME_CHANNELS]);
  });

  it('reads the channels again on a catalog swap: a removed source\'s go, the focus kept in place', async () => {
    const t = await setup({ channels: [chan('s1', 1), chan('s2', 2), chan('s1', 3)] });
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('home · channels 1');
    t.engine.profileDoc = { doc: { v: 7, sources: [S1] }, newer: false, migratedFrom: null };
    t.home.catalogChanged();
    await flush();
    expect(t.shelf(HOME_CHANNELS)).toEqual(['Live s1 1', 'Live s1 3']);
    expect(t.at()).toBe('home · channels 1');
  });

  it("asks the channels' logos for the 6 tiles in view, the focused shelf first", async () => {
    const many: LastChannel[] = [];
    for (let n = 0; n < 10; n += 1) many.push(chan('s1', n));
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 12), series: [] };
    const t = await setup({ engine, channels: many, left: [] });
    expect(t.at()).toBe('home · channels 0');
    await t.rest();
    expect(t.withPosters(HOME_CHANNELS, 0, 10)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([]);
    for (let round = 0; round < 5; round += 1) {
      for (const id of [HOME_CHANNELS, HOME_MOVIES] as const) for (let i = 0; i < 12; i += 1) {
        const url = t.home.poster(id, i);
        if (url !== undefined) t.home.posterLoaded(url);
      }
    }
    expect(t.withPosters(HOME_CHANNELS, 0, 10)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(t.home.poster(HOME_CHANNELS, 0)).toBe('http://img.test/s1/live/0.png');
    // Along the shelf: 6 in view, so the view moves at the seventh.
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.home.screen.value!.position(HOME_CHANNELS).top).toBe(0);
    await t.press('RIGHT');
    expect(t.home.screen.value!.position(HOME_CHANNELS)).toMatchObject({ index: 6, top: 1 });
  });
});

describe('Home (RELAY step 28b1): the posters', () => {
  it('asks the posters of the tiles in view once the view rests, the focused shelf first, a few at a time', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 12), series: dated('series', 12) };
    for (const item of LEFT) engine.known[item.key] = item;
    const t = await setup({ engine });
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([]);
    expect(t.home.pending.value).toBe(1);
    // Each change of the posters draws the tiles again.
    let drawn = t.home.version.value;
    await t.rest();
    expect(t.home.version.value).toBe(drawn + 1);
    drawn = t.home.version.value;
    t.home.posterLoaded(t.home.poster(HOME_CONTINUE, 0)!);
    expect(t.home.version.value).toBe(drawn + 1);
    t.home.posterFailed(t.home.poster(HOME_CONTINUE, 1)!);
    expect(t.home.version.value).toBe(drawn + 2);
    // (Two settled: two more start.)
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2, 3, 4]);
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([0, 2]);
    expect(t.home.pending.value).toBe(6);
    for (let round = 0; round < 5; round += 1) {
      for (const id of SHELF_ORDER) for (let i = 0; i < 12; i += 1) {
        const url = t.home.poster(id, i);
        if (url !== undefined) t.home.posterLoaded(url);
      }
    }
    // The tiles in view only: 8 of the movies, none of the shelf out of view.
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(t.withPosters(HOME_SERIES, 0, 12)).toEqual([]);
    expect(t.home.pending.value).toBe(0);
    // Down to the series: the shelves move, its posters first.
    await t.press('DOWN', 'DOWN');
    expect(t.home.pending.value).toBe(1);
    await t.rest();
    expect(t.withPosters(HOME_SERIES, 0, 12)).toEqual([0, 1, 2, 3, 4, 5]);
    // The movies' posters loaded before draw at once.
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([]);
    // Along the shelf: the view moves, the posters in view.
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.home.screen.value!.position(HOME_SERIES).top).toBe(2);
    await t.rest();
    for (let round = 0; round < 5; round += 1) for (let i = 0; i < 12; i += 1) {
      const url = t.home.poster(HOME_SERIES, i);
      if (url !== undefined) t.home.posterLoaded(url);
    }
    expect(t.withPosters(HOME_SERIES, 0, 12)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('asks the posters of the shelves a touch list scrolled into view (step 102d), the focus left where it is', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 12), series: dated('series', 12) };
    for (const item of LEFT) engine.known[item.key] = item;
    const t = await setup({ engine });
    await t.rest();
    const loadAll = (): void => {
      for (let round = 0; round < 5; round += 1)
        for (const id of SHELF_ORDER)
          for (let i = 0; i < 12; i += 1) {
            const url = t.home.poster(id, i);
            if (url !== undefined) t.home.posterLoaded(url);
          }
    };
    loadAll();
    expect(t.withPosters(HOME_SERIES, 0, 12)).toEqual([]);
    t.home.scrollTo(1);
    expect(t.home.pending.value).toBe(1);
    await t.rest();
    loadAll();
    expect(t.at()).toBe('home · continue 0');
    expect(t.withPosters(HOME_SERIES, 0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(t.home.pending.value).toBe(0);
  });

  it('draws the title of a poster that failed; the low tier rests longer and asks two at a time', async () => {
    const t = await setup({ tier: 'low' });
    t.clock.advance(POSTER_TIERS.full.restMs);
    await flush();
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([]);
    t.clock.advance(POSTER_TIERS.low.restMs - POSTER_TIERS.full.restMs);
    await flush();
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([0, 1]);
    const url = t.home.poster(HOME_CONTINUE, 0)!;
    t.home.posterFailed(url);
    expect(t.home.poster(HOME_CONTINUE, 0)).toBeUndefined();
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([1, 2]);
    expect(POSTER_TIERS.low).toEqual({ restMs: 300, parallel: 2 });
  });

  it("asks the focused shelf's posters first when it is the lower one in view", async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 12), series: [] };
    for (const item of LEFT) engine.known[item.key] = item;
    const t = await setup({ engine });
    await t.press('DOWN');
    await t.rest();
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.withPosters(HOME_CONTINUE, 0, 3)).toEqual([]);
  });

  it('rests again after a "Continue watching" read that came after the rest', async () => {
    const t = await setup();
    await t.rest();
    t.engine.hold = new Set(['keys']);
    t.engine.known['x:s2:movie:70'] = entry('s2', 'movie', 70);
    await t.away(['x:s2:movie:70', keyOf(1), keyOf(2)]);
    await t.rest();
    expect(t.clock.pending()).toBe(0);
    for (const held of t.engine.held.keys.splice(0)) held.resolve(held.arg === 'movie' ? [t.engine.known['x:s2:movie:70']!, LEFT[2]!] : [LEFT[1]!]);
    await flush();
    expect(t.shelf(HOME_CONTINUE)).toEqual(['Movie 70', 'Show 60', 'Movie 51']);
    expect(t.clock.pending()).toBe(1);
    await t.rest();
    expect(t.home.poster(HOME_CONTINUE, 0)).toBe('http://img.test/s2/movie/70.jpg');
  });

  it('asks no poster for keys on a screen over it', async () => {
    const t = await setup();
    await t.rest();
    t.nav.push({ id: 'movie', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }] });
    await t.press('RIGHT');
    expect(t.clock.pending()).toBe(0);
  });

  it('starts no poster while keys go down: the ones waiting wait for the next rest', async () => {
    const engine = new FakeEngine();
    engine.newest = { movie: dated('movie', 12), series: dated('series', 2) };
    for (const item of LEFT) engine.known[item.key] = item;
    const t = await setup({ engine });
    await t.rest();
    // Six under way, five of the movies waiting.
    expect(t.home.pending.value).toBe(6);
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2]);
    await t.press('DOWN');
    // The six under way go on; the rest timer runs again.
    expect(t.home.pending.value).toBe(7);
    t.home.posterLoaded(t.home.poster(HOME_CONTINUE, 0)!);
    // (Held: no movie starts in its place until the rest.)
    expect(t.home.pending.value).toBe(6);
    expect(t.withPosters(HOME_MOVIES, 0, 12)).toEqual([0, 1, 2]);
    expect(t.withPosters(HOME_SERIES, 0, 2)).toEqual([]);
  });

  it('counts a poster that failed out of the downloads', async () => {
    const t = await setup();
    await t.rest();
    // Every poster in view under way, none waiting.
    expect(t.home.pending.value).toBe(6);
    t.home.posterFailed(t.home.poster(HOME_MOVIES, 2)!);
    expect(t.home.pending.value).toBe(5);
    t.home.posterLoaded(t.home.poster(HOME_MOVIES, 1)!);
    expect(t.home.pending.value).toBe(4);
  });

  it('forgets the posters and the rest on a close and a dispose', async () => {
    const t = await setup();
    expect(t.clock.pending()).toBe(1);
    await t.press('BACK');
    expect(t.clock.pending()).toBe(0);
    expect(t.home.pending.value).toBe(0);
    // Posters downloading, then a close: none counted.
    const r = await setup();
    await r.rest();
    expect(r.home.pending.value).toBe(6);
    await r.press('BACK');
    expect(r.home.pending.value).toBe(0);
    const d = await setup();
    await d.rest();
    d.home.dispose();
    expect(d.home.pending.value).toBe(0);
    const u = await setup();
    u.home.dispose();
    expect(u.clock.pending()).toBe(0);
    expect(u.home.item(HOME_CONTINUE, 0)).toBeNull();
    // Disposed: it opens no more, follows no focus, and a second dispose does nothing.
    u.home.open();
    u.home.dispose();
    expect(u.home.screen.value).not.toBeNull();
    await u.press('RIGHT');
    expect(u.clock.pending()).toBe(0);
    // Disposed while closed: it opens no more.
    const c = await setup({ open: false });
    c.home.dispose();
    c.home.open();
    await flush();
    expect(c.home.screen.value).toBeNull();
    expect(c.nav.snapshot().depth).toBe(1);
    expect(c.engine.recentCalls).toEqual([]);
  });
});

describe('Home (RELAY step 68e2): "Coming up for you"', () => {
  const A = live('s1', 1);
  const B = live('s2', 2, { catchup: true });
  const MIN = 60_000;

  it("lists main's reminders first, soonest first, each with its channel, and opens on it", async () => {
    const t = await setup({ engine: knowing(A, B), reminders: [rem('s1', 1, 30, 'First'), rem('s2', 2, 90, 'Second'), rem('s1', 1, 200, 'Third')] });
    expect(t.home.shelves.value).toEqual([HOME_COMING, HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(t.titles()).toEqual(['First', 'Second', 'Third']);
    expect(t.home.programme(1)).toEqual(rem('s2', 2, 90, 'Second'));
    expect(t.home.item(HOME_COMING, 1)).toEqual(B);
    expect(t.home.item(HOME_COMING, 2)).toEqual(A);
    expect(t.home.programme(3)).toBeNull();
    expect(t.home.item(HOME_COMING, 3)).toBeNull();
    // One read for the channels: each key once, from the stored sources.
    expect(t.engine.liveCalls).toEqual([{ keys: [A.key, B.key], kind: 'live', sources: ['s1', 's2'], limit: 2 }]);
    expect(t.at()).toBe('home · coming 0');
    await t.press('RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · coming 2');
    await t.press('DOWN');
    expect(t.at()).toBe('home · continue 0');
    await t.press('UP', 'UP');
    expect(t.at()).toBe('home · coming 2');
    // Its tiles are channel tiles: 6 in view.
    expect(tilesInView(HOME_COMING)).toBe(CHANNEL_TILES);
  });

  it('leaves out the ended ones and the channels the query worker keeps back or a removed source has; 20 at most', async () => {
    const gone = live('s3', 4);
    const old = live('s1', 5);
    const engine = knowing(A, B, gone, old);
    engine.withheld.add(B.key);
    const t = await setup({
      engine,
      reminders: [rem('s1', 5, -60, 'Ended', 60), rem('s1', 1, -30, 'Ends in a minute', 31), rem('s2', 2, 5, 'Kept back'), rem('s3', 4, 6, 'Removed source'), rem('s1', 1, 10, 'Next')],
    });
    expect(t.titles()).toEqual(['Ends in a minute', 'Next']);
    // An ended one's channel isn't asked for it.
    expect(engine.liveCalls).toEqual([{ keys: [A.key, B.key, gone.key], kind: 'live', sources: ['s1', 's2'], limit: 3 }]);
    const many: Reminder[] = [];
    for (let n = 1; n <= 25; n += 1) many.push(rem('s1', 1, n, `R${n}`));
    const u = await setup({ engine: knowing(A), reminders: many });
    const titles = u.titles();
    expect(titles).toHaveLength(HOME_SHELF_MAX);
    expect(titles[0]).toBe('R1');
    expect(titles[19]).toBe('R20');
  });

  it("hides the shelf with no reminder, none not ended, none given, or without main's reminders; asks nothing then", async () => {
    const none = await setup({ engine: knowing(A), reminders: [] });
    expect(none.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(none.engine.liveCalls).toEqual([]);
    expect(none.at()).toBe('home · continue 0');
    // Ended at this minute: gone.
    const ended = await setup({ engine: knowing(A), reminders: [rem('s1', 1, -30, 'Ended', 30)] });
    expect(ended.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(ended.engine.liveCalls).toEqual([]);
    const held = knowing(A);
    held.withheld.add(A.key);
    expect((await setup({ engine: held, reminders: [rem('s1', 1, 30, 'Locked')] })).home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    const without = await setup({ engine: knowing(A) });
    expect(without.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(without.home.details).toBeNull();
    without.list.value = [rem('s1', 1, 30, 'Not listened to')];
    await flush();
    expect(without.engine.liveCalls).toEqual([]);
    // Only reminders: Home isn't empty.
    const engine = new FakeEngine();
    engine.known[A.key] = A;
    const only = await setup({ engine, reminders: [rem('s1', 1, 30, 'Only')], left: [] });
    expect(only.home.status.value).toBe('ready');
    expect(only.home.shelves.value).toEqual([HOME_COMING]);
  });

  it("fails like the other reads when the channels can't be read", async () => {
    const engine = knowing(A);
    engine.failKeys = true;
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First')], left: [] });
    expect(t.home.status.value).toBe('failed');
  });

  it('has "Follow" second in the details over Home, and hands the title over once they close (step 96q2)', async () => {
    const open = vi.fn();
    const t = await setup({ engine: knowing(A, B), reminders: [rem('s1', 1, 30, 'First'), rem('s2', 2, 90, 'Second')], follow: { has: () => Promise.resolve(false), open } });
    await t.press('RIGHT', 'OK');
    const details = t.home.details!;
    expect(details.actions(details.shown.value!.target)).toEqual(['remind', 'follow', 'watch', 'close']);
    await t.press('RIGHT', 'OK');
    expect(open.mock.calls).toEqual([['Second']]);
    expect(t.at()).toBe('home · coming 1');
    expect(t.coming.watch).not.toHaveBeenCalled();
  });

  it('opens the guide\'s details over Home on OK, under their own id: to come, "Remind me" first, no "Guide channel"', async () => {
    const engine = knowing(A, B);
    engine.hold.add('programme');
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First'), rem('s2', 2, 90, 'Second')] });
    expect(HOME_DETAILS).not.toBe(DETAILS_SCREEN);
    expect(HOME_DETAILS).not.toBe(FOLLOW_DETAILS);
    await t.press('RIGHT', 'OK');
    expect(t.nav.snapshot().screen).toBe(HOME_DETAILS);
    const details = t.home.details!;
    const target = details.shown.value!.target;
    expect(target).toEqual({ key: B.key, channel: { name: B.name }, start: NOW_MIN + 90, end: NOW_MIN + 120, title: 'Second', archive: false, coming: true, onAir: false });
    expect(details.actions(target)).toEqual(['remind', 'watch', 'close']);
    expect(details.reminded()).toBe(true);
    expect(engine.programmeCalls).toEqual([{ key: B.key, start: NOW_MIN + 90 }]);
    // Its read counts in `pending`.
    const before = t.home.pending.value;
    engine.held.programme[0]!.resolve(null);
    await flush();
    expect(t.home.pending.value).toBe(before - 1);
    expect(details.shown.value!.status).toBe('read');
    expect(t.select).not.toHaveBeenCalled();
    expect(t.play).not.toHaveBeenCalled();
    // Back closes it onto its tile; "Close" too.
    await t.press('BACK');
    expect(t.at()).toBe('home · coming 1');
    engine.hold.delete('programme');
    await t.press('OK', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('home · coming 1');
    expect(t.coming.watch).not.toHaveBeenCalled();
    // "Watch the channel": the dialog closes, then `watch` plays the channel live.
    await t.press('OK', 'RIGHT', 'OK');
    expect(t.at()).toBe('home · coming 1');
    expect(t.coming.watch).toHaveBeenCalledWith(B.key, null);
  });

  it('on air at OK: "Watch live" and, from the archive, "Start over"; each goes to `watch` once the dialog has closed', async () => {
    const t = await setup({ engine: knowing(A, B), reminders: [rem('s2', 2, -10, 'On air'), rem('s1', 1, -5, 'Also on air')] });
    await t.press('OK');
    let target = t.home.details!.shown.value!.target;
    expect(target).toEqual({ key: B.key, channel: { name: B.name }, start: NOW_MIN - 10, end: NOW_MIN + 20, title: 'On air', archive: true, coming: false, onAir: true });
    expect(t.home.details!.actions(target)).toEqual(['live', 'startOver', 'close']);
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('home · coming 0');
    expect(t.coming.watch).toHaveBeenCalledWith(B.key, { start: NOW_MIN - 10, end: NOW_MIN + 20, title: 'On air' });
    await t.press('OK', 'OK');
    expect(t.coming.watch).toHaveBeenLastCalledWith(B.key, null);
    // Without an archive: "Watch live" alone.
    await t.press('RIGHT', 'OK');
    target = t.home.details!.shown.value!.target;
    expect(target).toMatchObject({ key: A.key, archive: false, coming: false, onAir: true });
    expect(t.home.details!.actions(target)).toEqual(['live', 'close']);
  });

  it('takes the buttons from the clock at OK: started since the read, on air; ended, the past ones', async () => {
    const t = await setup({ engine: knowing(A), reminders: [rem('s1', 1, 30, 'Soon')] });
    const shown = (): DetailsTarget => t.home.details!.shown.value!.target;
    t.setNow(NOW + 30 * MIN - 1);
    await t.press('OK');
    expect(shown()).toMatchObject({ coming: true, onAir: false });
    await t.press('BACK');
    t.setNow(NOW + 30 * MIN);
    await t.press('OK');
    expect(shown()).toMatchObject({ coming: false, onAir: true });
    await t.press('BACK');
    t.setNow(NOW + 60 * MIN - 1);
    await t.press('OK');
    expect(shown()).toMatchObject({ coming: false, onAir: true });
    await t.press('BACK');
    t.setNow(NOW + 60 * MIN);
    await t.press('OK');
    expect(shown()).toMatchObject({ coming: false, onAir: false, archive: false });
    expect(t.home.details!.actions(shown())).toEqual(['watch', 'close']);
    await t.press('OK');
    expect(t.coming.watch).toHaveBeenCalledWith(A.key, null);
  });

  it('reads the shelf again under the dialog when "Reminder set" takes one out; the dialog stays, Back lands on the tile in its place', async () => {
    const t = await setup({ engine: knowing(A, B), reminders: [rem('s1', 1, 30, 'First'), rem('s2', 2, 90, 'Second'), rem('s1', 1, 200, 'Third')] });
    await t.press('RIGHT', 'OK', 'OK');
    expect(t.toggles).toHaveLength(1);
    expect(t.toggles[0]).toMatchObject({ key: B.key, start: NOW_MIN + 90 });
    expect(t.titles()).toEqual(['First', 'Third']);
    expect(t.nav.snapshot().screen).toBe(HOME_DETAILS);
    expect(t.home.details!.reminded()).toBe(false);
    expect(t.engine.liveCalls).toHaveLength(2);
    // "Remind me" puts it back, "Reminder set" takes it out again.
    await t.press('OK');
    expect(t.titles()).toEqual(['First', 'Second', 'Third']);
    await t.press('OK');
    expect(t.titles()).toEqual(['First', 'Third']);
    await t.press('BACK');
    expect(t.at()).toBe('home · coming 1');
    expect(t.home.programme(1)!.title).toBe('Third');
  });

  it("reads the shelf again when main's list changes, on top or under the player: the focus stays on its programme", async () => {
    const t = await setup({ engine: knowing(A, B), reminders: [rem('s1', 1, 30, 'First'), rem('s2', 2, 90, 'Second')] });
    await t.press('RIGHT');
    t.list.value = sorted(t.list.peek().concat([rem('s2', 2, 10, 'Sooner')]));
    await flush();
    expect(t.titles()).toEqual(['Sooner', 'First', 'Second']);
    expect(t.at()).toBe('home · coming 2');
    // Another on the same channel, later: the focus stays on its programme, not on its channel.
    t.list.value = sorted(t.list.peek().concat([rem('s2', 2, 300, 'Later')]));
    await flush();
    expect(t.titles()).toEqual(['Sooner', 'First', 'Second', 'Later']);
    expect(t.at()).toBe('home · coming 2');
    // Under the player (an alert's minute takes the first out): read, the focus kept, Back on it.
    t.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'seek', axis: 'horizontal', count: 1 }] });
    t.list.value = t.list.peek().slice(1);
    await flush();
    expect(t.titles()).toEqual(['First', 'Second', 'Later']);
    t.nav.pop();
    await flush();
    expect(t.at()).toBe('home · coming 1');
    // Its programme gone: its place, clamped; the shelf gone: the first shelf's first tile.
    t.list.value = t.list.peek().slice(0, 1);
    await flush();
    expect(t.titles()).toEqual(['First']);
    expect(t.at()).toBe('home · coming 0');
    t.list.value = [];
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe('home · continue 0');
    // (The last read had nothing to ask.)
    expect(t.engine.liveCalls).toHaveLength(5);
  });

  it('adds the shelf to an empty Home, and above the others with the focus kept on its tile', async () => {
    const engine = new FakeEngine();
    engine.known[A.key] = A;
    const t = await setup({ engine, reminders: [], left: [] });
    expect(t.home.status.value).toBe('empty');
    t.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    expect(t.home.status.value).toBe('ready');
    expect(t.home.shelves.value).toEqual([HOME_COMING]);
    expect(t.at()).toBe('home · coming 0');
    const u = await setup({ engine: knowing(A), reminders: [] });
    await u.press('DOWN', 'RIGHT');
    expect(u.at()).toBe('home · movies 1');
    expect(u.home.top.value).toBe(0);
    u.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    expect(u.home.shelves.value).toEqual([HOME_COMING, HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(u.at()).toBe('home · movies 1');
    expect(u.home.top.value).toBe(1);
  });

  it('reads nothing while closed, loading or failed; a change while the load read is read after it', async () => {
    const engine = knowing(A, B);
    engine.hold.add('live');
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First')] });
    expect(t.home.status.value).toBe('loading');
    t.list.value = sorted(t.list.peek().concat([rem('s2', 2, 60, 'Second')]));
    await flush();
    expect(engine.liveCalls).toHaveLength(1);
    engine.hold.delete('live');
    engine.held.live[0]!.resolve([A]);
    await flush();
    // The load showed what it read, then read the change.
    expect(engine.liveCalls).toHaveLength(2);
    expect(t.titles()).toEqual(['First', 'Second']);
    // Failed: nothing until "Try again".
    engine.failKeys = true;
    t.home.catalogChanged();
    await flush();
    expect(t.home.status.value).toBe('failed');
    const failedCalls = engine.liveCalls.length;
    t.list.value = t.list.peek().slice(1);
    await flush();
    expect(engine.liveCalls).toHaveLength(failedCalls);
    engine.failKeys = false;
    await t.press('OK');
    expect(t.titles()).toEqual(['Second']);
    // Closed: nothing; opened again, read.
    await t.press('BACK');
    expect(t.home.screen.value).toBeNull();
    const closedCalls = engine.liveCalls.length;
    t.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    expect(engine.liveCalls).toHaveLength(closedCalls);
    t.home.open();
    await flush();
    expect(t.titles()).toEqual(['First']);
  });

  it('takes the newest of two reads, and drops one that a load or a dispose came after', async () => {
    const engine = knowing(A, B);
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First')] });
    engine.hold.add('live');
    t.list.value = sorted(t.list.peek().concat([rem('s2', 2, 60, 'Second')]));
    t.list.value = t.list.peek().slice(1);
    await flush();
    expect(engine.held.live).toHaveLength(2);
    engine.held.live[1]!.resolve([B]);
    await flush();
    expect(t.titles()).toEqual(['Second']);
    engine.held.live[0]!.resolve([A, B]);
    await flush();
    expect(t.titles()).toEqual(['Second']);
    // A read, then a load (a catalog swap): the read's answer is dropped.
    t.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    engine.hold.delete('live');
    t.home.catalogChanged();
    await flush();
    expect(t.titles()).toEqual(['First']);
    engine.held.live[2]!.resolve([]);
    await flush();
    expect(t.titles()).toEqual(['First']);
    // A read, then a dispose: dropped; a change after it reads nothing.
    engine.hold.add('live');
    t.list.value = [rem('s2', 2, 60, 'Second')];
    await flush();
    t.home.dispose();
    engine.held.live[3]!.resolve([B]);
    await flush();
    // (A dispose forgets the shelves.)
    expect(t.titles()).toEqual([]);
    const calls = engine.liveCalls.length;
    t.list.value = [rem('s1', 1, 45, 'After')];
    await flush();
    expect(engine.liveCalls).toHaveLength(calls);
  });

  it('drops a read of an empty Home that closed or was disposed meanwhile', async () => {
    const engine = new FakeEngine();
    engine.known[A.key] = A;
    const t = await setup({ engine, reminders: [], left: [] });
    expect(t.home.status.value).toBe('empty');
    engine.hold.add('live');
    t.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    await t.press('BACK');
    engine.held.live[0]!.resolve([A]);
    await flush();
    expect(t.home.programme(0)).toBeNull();
    const other = new FakeEngine();
    other.known[A.key] = A;
    const u = await setup({ engine: other, reminders: [], left: [] });
    other.hold.add('live');
    u.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    u.home.dispose();
    other.held.live[0]!.resolve([A]);
    await flush();
    expect(u.home.programme(0)).toBeNull();
  });

  it('drops a read whose Home closed, and logs one that failed', async () => {
    const engine = knowing(A, B);
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First')] });
    engine.hold.add('live');
    t.list.value = [rem('s2', 2, 60, 'Second')];
    await flush();
    await t.press('BACK');
    engine.held.live[0]!.resolve([B]);
    await flush();
    expect(t.home.screen.value).toBeNull();
    expect(t.home.shelves.value).toEqual([]);
    engine.hold.delete('live');
    t.home.open();
    await flush();
    expect(t.titles()).toEqual(['Second']);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.failKeys = true;
    t.list.value = [rem('s1', 1, 30, 'First')];
    await flush();
    expect(warn).toHaveBeenCalledWith('"Coming up for you" could not be read', expect.any(Error));
    expect(t.titles()).toEqual(['Second']);
    expect(t.home.status.value).toBe('ready');
    warn.mockRestore();
  });

  it('reads the shelf again on a catalog swap, the focus on its programme', async () => {
    const engine = knowing(A, B);
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First'), rem('s2', 2, 90, 'Second')] });
    await t.press('RIGHT');
    engine.hold.add('live');
    t.list.value = sorted(t.list.peek().concat([rem('s1', 1, 10, 'Sooner')]));
    await flush();
    engine.hold.delete('live');
    // (The load reads it too: the read held is dropped.)
    t.home.catalogChanged();
    await flush();
    expect(t.titles()).toEqual(['Sooner', 'First', 'Second']);
    expect(t.at()).toBe('home · coming 2');
    engine.held.live[0]!.resolve([]);
    await flush();
    expect(t.titles()).toEqual(['Sooner', 'First', 'Second']);
  });

  it("drops the details' read once Home is disposed", async () => {
    const engine = knowing(A);
    engine.hold.add('programme');
    const t = await setup({ engine, reminders: [rem('s1', 1, 30, 'First')] });
    await t.press('OK');
    t.home.dispose();
    engine.held.programme[0]!.resolve(null);
    await flush();
    expect(t.home.details!.shown.value!.status).toBe('reading');
  });

  it("asks the channels' logos for the 6 tiles in view, the shelf first; a channel with none asks nothing", async () => {
    const items: CatalogItem[] = [];
    const reminders: Reminder[] = [];
    for (let n = 0; n < 8; n += 1) {
      items.push(live('s1', 10 + n, { logo: n !== 3 }));
      reminders.push(rem('s1', 10 + n, 10 + n, `R${n}`));
    }
    const t = await setup({ engine: knowing(...items), reminders });
    await t.rest();
    expect(t.withPosters(HOME_COMING, 0, 8)).toEqual([0, 1, 2, 4, 5]);
    expect(t.home.poster(HOME_COMING, 0)).toBe(items[0]!.logo);
  });
});

describe('"Get more from Lablo" (step 96q1, ux-pass L6)', () => {
  const FOUR = ['follow', 'phone', 'viewers', 'hide'] as const;
  const invites = (home: { invite(i: number): MoreTile | null }): (MoreTile | null)[] => [0, 1, 2, 3, 4].map((i) => home.invite(i));

  it("is the last shelf, with main's tiles for the profile as read, and draws no poster", async () => {
    const t = await setup({ more: FOUR });
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES, HOME_MORE]);
    expect(invites(t.home)).toEqual(['follow', 'phone', 'viewers', 'hide', null]);
    expect(t.docs).toEqual([t.engine.profileDoc!.doc]);
    expect(t.at()).toBe('home · continue 0');
    await t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('home · more 0');
    expect(t.home.top.value).toBe(2);
    await t.rest();
    expect(t.home.item(HOME_MORE, 0)).toBeNull();
    expect(t.home.poster(HOME_MORE, 0)).toBeUndefined();
    // (The series shelf's two posters, in view above it.)
    expect(t.home.pending.value).toBe(2);
    // Four tiles, then the row's end.
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · more 3');
  });

  it('opens the feature of the tile on OK, and never a movie', async () => {
    const t = await setup({ left: [], more: FOUR });
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.more.open.mock.calls).toEqual([['follow']]);
    await t.press('RIGHT', 'OK', 'RIGHT', 'OK');
    expect(t.more.open.mock.calls).toEqual([['follow'], ['phone'], ['viewers']]);
    expect(t.more.hide).not.toHaveBeenCalled();
    expect(t.select).not.toHaveBeenCalled();
  });

  it('has no such shelf without it (a kids viewer), or with no tile', async () => {
    const without = await setup();
    expect(without.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(without.home.invite(0)).toBeNull();
    const none = await setup({ more: [] });
    expect(none.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
  });

  it('takes the place of the empty screen when nothing else shows, the first invitation focused', async () => {
    const engine = new FakeEngine();
    const t = await setup({ engine, left: [], more: FOUR });
    expect(t.home.status.value).toBe('ready');
    expect(t.home.shelves.value).toEqual([HOME_MORE]);
    expect(t.at()).toBe('home · more 0');
  });

  it('reads the tiles again when a screen over Home closes: the used one goes, the focus on its place', async () => {
    const t = await setup({ more: FOUR });
    await t.press('DOWN', 'DOWN', 'DOWN', 'RIGHT');
    expect(t.more.tiles).toHaveBeenCalledTimes(1);
    const version = t.home.shelves.value;
    // Nothing used there: nothing changes.
    await t.away(null);
    expect(t.more.tiles).toHaveBeenCalledTimes(2);
    expect(t.home.shelves.value).toBe(version);
    // Moving along Home asks nothing.
    await t.press('RIGHT', 'LEFT');
    expect(t.more.tiles).toHaveBeenCalledTimes(2);
    t.setMore(['follow', 'viewers', 'hide']);
    await t.away(null);
    expect(invites(t.home)).toEqual(['follow', 'viewers', 'hide', null, null]);
    expect(t.at()).toBe('home · more 1');
    // The tile before the focused one used: the focus stays on its own tile.
    t.setMore(['viewers', 'hide']);
    await t.away(null);
    expect(t.at()).toBe('home · more 0');
    // A feature dropped again (a followed team removed): its tile is back.
    t.setMore(['follow', 'viewers', 'hide']);
    await t.away(null);
    expect(t.at()).toBe('home · more 1');
  });

  it("reads them again when a feature was used with no screen over Home (the prayer offer's card)", async () => {
    const t = await setup({ more: ['follow', 'prayer', 'phone', 'hide'] });
    t.setMore(FOUR);
    t.used.value += 1;
    await flush();
    expect(invites(t.home)).toEqual(['follow', 'phone', 'viewers', 'hide', null]);
    // Closed: nothing is read.
    await t.press('BACK');
    const asked = t.more.tiles.mock.calls.length;
    t.used.value += 1;
    await flush();
    expect(t.more.tiles).toHaveBeenCalledTimes(asked);
  });

  it('brings the row back on an empty Home once there is a feature to offer', async () => {
    const engine = new FakeEngine();
    const t = await setup({ engine, left: [], more: [] });
    expect(t.home.status.value).toBe('empty');
    t.setMore(['follow', 'hide']);
    await t.away(null);
    expect(t.home.shelves.value).toEqual([HOME_MORE]);
    expect(t.at()).toBe('home · more 0');
  });

  it('"Hide this row" takes the row away at once, for good, the focus on the shelf above at its place', async () => {
    const t = await setup({ more: FOUR });
    await t.press('DOWN', 'DOWN', 'RIGHT', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('home · more 3');
    await t.press('OK');
    expect(t.more.hide).toHaveBeenCalledTimes(1);
    expect(t.more.open).not.toHaveBeenCalled();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(t.at()).toBe('home · series 1');
    expect(t.home.top.value).toBe(1);
    // Main still gives tiles (the mark not written yet): none shows, on a return or at the next opening.
    await t.away(null);
    t.used.value += 1;
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    await t.press('BACK');
    t.home.open();
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
  });

  it('"Hide this row" on a Home with nothing else: the empty screen, the focus on the header\'s "Live TV"', async () => {
    const t = await setup({ engine: new FakeEngine(), left: [], more: ['follow', 'hide'], header: true });
    await t.press('RIGHT', 'OK');
    expect(t.home.status.value).toBe('empty');
    expect(t.home.shelves.value).toEqual([]);
    expect(t.at()).toBe(`home · header ${HEADER_HOME}`);
    // With no header, nothing to focus: Back still closes it.
    const bare = await setup({ engine: new FakeEngine(), left: [], more: ['follow', 'hide'] });
    await bare.press('RIGHT', 'OK');
    expect(bare.home.status.value).toBe('empty');
    await bare.press('BACK');
    expect(bare.home.screen.value).toBeNull();
  });

  it('drops a read still out when the row is hidden, and one a catalog swap replaced', async () => {
    const t = await setup({ more: FOUR });
    let answer: (tiles: readonly MoreTile[]) => void = () => undefined;
    t.more.tiles.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await t.press('DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT');
    await t.away(null);
    await t.press('OK');
    answer(['viewers', 'hide']);
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    const other = await setup({ more: FOUR });
    other.more.tiles.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await other.away(null);
    other.setMore(['phone', 'hide']);
    other.home.catalogChanged();
    await flush();
    answer(['viewers', 'hide']);
    await flush();
    expect(invites(other.home).slice(0, 2)).toEqual(['phone', 'hide']);
  });

  it('keeps the row away when it was hidden while a catalog swap read every shelf', async () => {
    const t = await setup({ more: FOUR });
    let answer: (tiles: readonly MoreTile[]) => void = () => undefined;
    await t.press('DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT');
    t.more.tiles.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    t.home.catalogChanged();
    await flush();
    expect(t.more.tiles).toHaveBeenCalledTimes(2);
    await t.press('OK');
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    answer(['viewers', 'hide']);
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
  });

  it("shows the other shelves when main can't give the tiles, and keeps those on show after a failed read", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await setup({ more: FOUR, open: false });
    t.setMore(new Error('no country'));
    t.home.open();
    await flush();
    expect(t.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES]);
    expect(warn).toHaveBeenCalledTimes(1);
    const kept = await setup({ more: FOUR });
    kept.engine.failProfile = true;
    await kept.away(null);
    expect(kept.home.shelves.value).toEqual([HOME_CONTINUE, HOME_MOVIES, HOME_SERIES, HOME_MORE]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('stops following the features once disposed', async () => {
    const t = await setup({ more: FOUR });
    t.home.dispose();
    t.used.value += 1;
    await flush();
    expect(t.more.tiles).toHaveBeenCalledTimes(1);
  });
});
