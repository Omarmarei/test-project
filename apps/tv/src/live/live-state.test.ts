import { signal } from '@preact/signals';
import type { CatalogItem, ContentKey, ContentKind, EpgProgramme } from '@lablo/core';
import type { CategoryInfo, EpgNowNext, LastChannel, LoadedProfile, ShortEpgNowNext, SourceRecord } from '@lablo/data';
import type { KeyItemsRequest, LockState, NumberRequest, NumberedChannel } from '@lablo/data/client';
import { channelEditsOf } from '@lablo/data/client';
import type { Intent, RootBackPolicy } from '@lablo/platform-api';
import type { Viewport } from '@lablo/ui';
import { LARGE_TEXT_ROWS, LAYOUT, SCREEN, listHeight, setRowScale, shownRowSize, shownRows } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FocusedChannel } from '../data/engine';
import { POSTER_TIERS } from '../movies/posters';
import type { ChannelView, Density, Logos } from '../player/appearance';
import type { SearchFrom } from '../search/search-state';
import type { LiveEngine, LiveOptions, LiveRow, RailRef, Timers } from './live-state';
import {
  CHANNELS_VISIBLE,
  CHUNK_CACHE,
  COMPACT_GAP,
  COMPACT_ROW,
  COMPACT_VISIBLE,
  GRID_COLUMNS,
  GRID_GAP,
  GRID_NARROW_COLUMNS,
  GRID_ROWS,
  channelRows,
  channelShape,
  liveSizes,
  HEADER_GUIDE,
  HEADER_HOME,
  HEADER_MOVIES,
  HEADER_SEARCH,
  HEADER_SERIES,
  HEADER_SETTINGS,
  HEADER_WHO,
  whoAt,
  GUIDE_DELAY_MS,
  GUIDE_TTL_MS,
  LIVE,
  LIVE_BODY,
  PREVIEW_DELAY_MS,
  RAIL_VISIBLE,
  createLive,
  KEY_BATCH,
  allEntry,
  categoryKey,
  categoryParts,
  entryOrAll,
  findEntry,
  groupNameKey,
  lockFocus,
  previewBox,
  railEntries,
  searchFrom,
} from './live-state';

const MINUTE = 60_000;
/** 2026-11-03 20:00:30 UTC: half a minute past a minute boundary. */
const T0 = Date.UTC(2026, 10, 3, 20, 0, 30);

function item(src: string, catIdx: number, n: number, chno: number | null = null): CatalogItem {
  return {
    key: `x:${src}:live:${catIdx}-${n}`,
    src,
    kind: 'live',
    name: `Channel ${src} ${catIdx}-${n}`,
    normName: '',
    group: '',
    url: `http://panel.test/live/u/p/${catIdx * 10_000 + n}.ts`,
    logo: null,
    epgId: null,
    tvgName: null,
    matchName: null,
    chno,
    tvgShift: 0,
    catchup: null,
    radio: false,
    hints: null,
  };
}

function info(catIdx: number, name: string, chunks: number[]): CategoryInfo {
  return { catIdx, name, count: chunks.reduce((a, b) => a + b, 0), chunks };
}

const S1: SourceRecord = { id: 's1', type: 'm3u', name: 'Home', url: 'http://lists.test/a.m3u', added: 1 };
const S2: SourceRecord = {
  id: 's2',
  type: 'xtream',
  name: 'Panel',
  account: { base: 'http://panel.test', username: 'u', password: 'p' },
  added: 2,
};

/** s1: News (3, numbered 7–9 by the provider), an empty group, Sports (1,200); s2: Kids (2). */
const CATEGORIES: Record<string, CategoryInfo[]> = {
  s1: [info(0, 'News', [3]), info(1, '', []), info(2, 'Sports', [500, 500, 200])],
  s2: [info(0, 'Kids', [2])],
};

function chunkItems(src: string, catIdx: number, chunk: number): CatalogItem[] {
  const cat = CATEGORIES[src]?.find((c) => c.catIdx === catIdx);
  const size = cat?.chunks[chunk] ?? 0;
  const out: CatalogItem[] = [];
  for (let slot = 0; slot < size; slot += 1) {
    const n = chunk * 500 + slot;
    out.push(item(src, catIdx, n, src === 's1' && catIdx === 0 ? 7 + n : null));
  }
  return out;
}

const programme = (title: string, start: number, end: number): EpgProgramme => ({
  start,
  end,
  title,
  sub: '',
  desc: '',
  category: '',
  episode: '',
  flags: 0,
});

interface Held<T> {
  readonly arg: unknown;
  resolve(value: T): void;
  reject(error: unknown): void;
}

/** A data engine that answers at once, or holds the answers of the kinds in `hold`. */
class FakeEngine implements LiveEngine {
  profileDoc: LoadedProfile | null = { doc: { v: 2, sources: [S1, S2] }, newer: false, migratedFrom: null };
  failProfile = false;
  hold = new Set<'profile' | 'chunk' | 'nowNext' | 'focus' | 'keys' | 'numbered'>();
  readonly held: Record<string, Held<unknown>[]> = { profile: [], chunk: [], nowNext: [], focus: [], keys: [], numbered: [] };
  /** Each `itemsByKey` asked (step 35c). */
  readonly keyCalls: KeyItemsRequest[] = [];
  failKeys = false;
  readonly chunkCalls: string[] = [];
  readonly nowNextCalls: ContentKey[][] = [];
  readonly focusCalls: (FocusedChannel | null)[] = [];
  activity = 0;
  failChunks = false;
  /** The stored categories and their chunks (a test swaps in a refreshed catalog, step 22a). */
  catalog: Record<string, CategoryInfo[]> = CATEGORIES;
  items: (src: string, catIdx: number, chunk: number) => CatalogItem[] = chunkItems;
  /** The answer a focused channel gets (default: no guide, no panel). */
  focusAnswer: (channel: FocusedChannel) => ShortEpgNowNext = (channel) => ({
    key: channel.key,
    epgSrc: null,
    channel: null,
    method: null,
    now: null,
    next: null,
    from: 'none',
    cached: false,
  });

  /** Each `numbered` asked (step 36b). */
  readonly numberedCalls: NumberRequest[] = [];
  /** Parental control as the worker says (step 38b; absent: an engine without it). */
  lockState?: () => Promise<LockState>;
  failNumbered = false;
  /** The channel the user numbered (default: none). */
  numberedAnswer: (req: NumberRequest) => NumberedChannel | null = () => null;

  private answer<T>(kind: 'profile' | 'chunk' | 'nowNext' | 'focus' | 'keys' | 'numbered', arg: unknown, value: () => T): Promise<T> {
    if (!this.hold.has(kind)) {
      try {
        return Promise.resolve(value());
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise<T>((resolve, reject) => {
      this.held[kind]!.push({ arg, resolve: resolve as (v: unknown) => void, reject });
    });
  }

  profile(): Promise<LoadedProfile | null> {
    return this.answer('profile', null, () => {
      if (this.failProfile) throw new Error('no IndexedDB');
      return this.profileDoc;
    });
  }

  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]> {
    expect(kind).toBe('live');
    return Promise.resolve(this.catalog[src] ?? []);
  }

  chunk(src: string, kind: ContentKind, catIdx: number, chunk: number): Promise<CatalogItem[]> {
    expect(kind).toBe('live');
    this.chunkCalls.push(`${src}|${catIdx}|${chunk}`);
    return this.answer('chunk', `${src}|${catIdx}|${chunk}`, () => {
      if (this.failChunks) throw new Error('read failed');
      return this.items(src, catIdx, chunk);
    });
  }

  /** The items of `req.keys` the catalog has, in the order asked, as the query worker gives them (step 35c). */
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]> {
    expect(req.kind).toBe('live');
    expect(req.keys.length).toBeLessThanOrEqual(KEY_BATCH);
    this.keyCalls.push(req);
    return this.answer('keys', req, () => {
      if (this.failKeys) throw new Error('read failed');
      const out: CatalogItem[] = [];
      for (const key of req.keys) {
        const m = /^x:(\w+):live:(\d+)-(\d+)$/.exec(key);
        if (m === null || req.sources.indexOf(m[1]!) === -1 || out.length === req.limit) continue;
        const n = Number(m[3]);
        const found = this.items(m[1]!, Number(m[2]), Math.floor(n / 500))[n % 500];
        if (found !== undefined && found.key === key) out.push(found);
      }
      return out;
    });
  }

  numbered(req: NumberRequest): Promise<NumberedChannel | null> {
    this.numberedCalls.push(req);
    return this.answer('numbered', req, () => {
      if (this.failNumbered) throw new Error('read failed');
      return this.numberedAnswer(req);
    });
  }

  nowNext(keys: ContentKey[], at?: number): Promise<EpgNowNext[]> {
    this.nowNextCalls.push(keys.slice());
    return this.answer('nowNext', keys, () =>
      keys.map((key, i) => {
        const minute = Math.floor((at ?? 0) / MINUTE);
        const guided = i % 2 === 0;
        return {
          key,
          epgSrc: guided ? 'g1' : null,
          channel: guided ? key : null,
          method: guided ? 'id' : null,
          now: guided ? programme(`Now on ${key}`, minute - 10, minute + 5) : null,
          next: guided ? programme(`Next on ${key}`, minute + 5, minute + 65) : null,
        } as EpgNowNext;
      }),
    );
  }

  focusChannel(channel: FocusedChannel | null): Promise<ShortEpgNowNext | null> {
    this.focusCalls.push(channel);
    // The real engine settles the focus before with null.
    for (const waiting of this.held.focus!.splice(0)) waiting.resolve(null);
    if (channel === null) return Promise.resolve(null);
    return this.answer('focus', channel, () => this.focusAnswer(channel));
  }

  noteActivity(): void {
    this.activity += 1;
  }
}

/** Timers run by hand, with a clock that `advance` moves; each fires `late` ms after its time. */
function manualTimers(start: number, late = 0) {
  let now = start;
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
    now: () => now,
    pending: () => queue.length,
    advance(ms: number): void {
      const end = now + ms;
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = Math.min(end, next.at + late);
        next.run();
      }
      now = end;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

async function setup(
  options: {
    rootBack?: RootBackPolicy;
    engine?: FakeEngine;
    settle?: boolean;
    play?: (index: number) => void;
    playOver?: (row: LiveRow, guess: number) => void;
    startCategory?: RailRef;
    listChanging?: () => void;
    openSettings?: () => void;
    openGuide?: (row: number) => void;
    openMovies?: () => void;
    openSeries?: () => void;
    openSearch?: (from: SearchFrom) => void;
    openRemote?: () => void;
    openHome?: () => void;
    switchViewer?: () => void;
    viewer?: LiveOptions['viewer'];
    kids?: boolean;
    lockEntry?: () => void;
    favourite?: (item: CatalogItem) => void;
    preview?: (index: number | null) => void;
    previews?: boolean;
    density?: Density;
    screen?: Viewport;
    logos?: Logos;
    view?: ChannelView;
    tier?: () => 'full' | 'low';
    channels?: { recent(): readonly LastChannel[] };
  } = {},
) {
  const engine = options.engine ?? new FakeEngine();
  const clock = manualTimers(T0);
  const exitApp = vi.fn();
  const live = createLive({
    platform: { rootBackPolicy: () => options.rootBack ?? 'exit-dialog', exitApp },
    engine,
    now: clock.now,
    timers: clock.timers,
    ...(options.play === undefined ? {} : { play: options.play }),
    ...(options.playOver === undefined ? {} : { playOver: options.playOver }),
    ...(options.startCategory === undefined ? {} : { startCategory: options.startCategory }),
    ...(options.listChanging === undefined ? {} : { listChanging: options.listChanging }),
    ...(options.openSettings === undefined ? {} : { openSettings: options.openSettings }),
    ...(options.openGuide === undefined ? {} : { openGuide: options.openGuide }),
    ...(options.openMovies === undefined ? {} : { openMovies: options.openMovies }),
    ...(options.openSeries === undefined ? {} : { openSeries: options.openSeries }),
    ...(options.openRemote === undefined ? {} : { openRemote: options.openRemote }),
    ...(options.openSearch === undefined ? {} : { openSearch: options.openSearch }),
    ...(options.openHome === undefined ? {} : { openHome: options.openHome }),
    ...(options.switchViewer === undefined ? {} : { switchViewer: options.switchViewer }),
    ...(options.viewer === undefined ? {} : { viewer: options.viewer }),
    ...(options.kids === undefined ? {} : { kids: options.kids }),
    ...(options.lockEntry === undefined ? {} : { lockEntry: options.lockEntry }),
    ...(options.favourite === undefined ? {} : { favourite: options.favourite }),
    ...(options.preview === undefined ? {} : { preview: options.preview }),
    ...(options.previews === undefined ? {} : { previews: options.previews }),
    ...(options.density === undefined ? {} : { density: options.density }),
    ...(options.screen === undefined ? {} : { screen: options.screen }),
    ...(options.logos === undefined ? {} : { logos: options.logos }),
    ...(options.view === undefined ? {} : { view: options.view }),
    ...(options.tier === undefined ? {} : { tier: options.tier }),
    ...(options.channels === undefined ? {} : { channels: options.channels }),
  });
  if (options.settle !== false) await flush();
  const at = (): string => {
    const f = live.nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) live.nav.handle(key);
    await flush();
  };
  /** The window's rows as `number name`, `…` while loading (the zone's rows in view: the density's, step 82c2). */
  const rows = (): string[] => {
    const top = live.home.position('channels').top;
    const visible = (live.home.zone('channels') as { visible: number }).visible;
    const out: string[] = [];
    for (let i = top; i < top + visible; i += 1) {
      const row = live.row(i);
      if (live.row(i) === null && i >= (live.home.zone('channels') as { count: number }).count) break;
      out.push(row === null ? '…' : `${row.number} ${row.item.name}`);
    }
    return out;
  };
  return { live, engine, clock, exitApp, at, press, rows };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the live screen’s layout numbers', () => {
  it('fits 12 categories and 9 channel rows under the header in the 1920x1080 safe area', () => {
    expect(LIVE.width).toBe(1728);
    expect(LIVE_BODY).toBe(SCREEN.height - 2 * SCREEN.safeY - 80);
    expect(RAIL_VISIBLE).toBe(12);
    expect(CHANNELS_VISIBLE).toBe(9);
    expect(listHeight(RAIL_VISIBLE, LAYOUT.railHeight, LIVE.railGap)).toBeLessThanOrEqual(LIVE_BODY);
    expect(listHeight(RAIL_VISIBLE + 1, LAYOUT.railHeight, LIVE.railGap)).toBeGreaterThan(LIVE_BODY);
    expect(listHeight(CHANNELS_VISIBLE, LAYOUT.rowHeight, LIVE.rowGap)).toBeLessThanOrEqual(LIVE_BODY);
    expect(listHeight(CHANNELS_VISIBLE + 1, LAYOUT.rowHeight, LIVE.rowGap)).toBeGreaterThan(LIVE_BODY);
    expect(LIVE.railWidth + LIVE.columnGap).toBeLessThan(LIVE.width / 2);
  });

  it('keeps every row with the storage line under the header (step 39s1)', () => {
    const body = LIVE_BODY - LIVE.storageLine;
    expect(listHeight(RAIL_VISIBLE, LAYOUT.railHeight, LIVE.railGap)).toBeLessThanOrEqual(body);
    expect(listHeight(CHANNELS_VISIBLE, LAYOUT.rowHeight, LIVE.rowGap)).toBeLessThanOrEqual(body);
    expect(listHeight(COMPACT_VISIBLE, COMPACT_ROW, COMPACT_GAP)).toBeLessThanOrEqual(body);
  });

  it('fits 15 compact rows (step 82c2), 12 with Larger text, each with room for the number\'s line inside its ring', () => {
    expect(channelRows('normal')).toEqual({ visible: CHANNELS_VISIBLE, size: LAYOUT.rowHeight, gap: LIVE.rowGap });
    expect(channelRows('compact')).toEqual({ visible: 15, size: 52, gap: 4 });
    expect(COMPACT_VISIBLE).toBe(15);
    expect(listHeight(COMPACT_VISIBLE + 1, COMPACT_ROW, COMPACT_GAP)).toBeGreaterThan(LIVE_BODY - LIVE.storageLine);
    // The number's line (the heading's, 44 px; 55 px with Larger text) inside the 4 px ring.
    expect(COMPACT_ROW - 8).toBeGreaterThanOrEqual(44);
    setRowScale(LARGE_TEXT_ROWS);
    try {
      expect(shownRows(COMPACT_VISIBLE)).toBe(12);
      expect(shownRowSize(COMPACT_VISIBLE, COMPACT_ROW, COMPACT_GAP)).toBe(66);
      expect(shownRowSize(COMPACT_VISIBLE, COMPACT_ROW, COMPACT_GAP) - 8).toBeGreaterThanOrEqual(55);
    } finally {
      setRowScale(1);
    }
  });
});

describe('railEntries', () => {
  it('starts with every channel, then lists each category with channels, source by source', () => {
    const entries = railEntries([
      { src: 's1', categories: CATEGORIES.s1! },
      { src: 's2', categories: CATEGORIES.s2! },
    ]);
    expect(entries.map((e) => [e.kind, e.name, e.count, e.allStart])).toEqual([
      ['all', '', 1205, 0],
      ['category', 'News', 3, 0],
      ['category', 'Sports', 1200, 3],
      ['category', 'Kids', 2, 1203],
    ]);
    expect(entries[0]!.parts.map((p) => `${p.src}|${p.catIdx}`)).toEqual(['s1|0', 's1|2', 's2|0']);
    expect(entries[2]!.parts).toEqual([{ src: 's1', catIdx: 2, chunks: [500, 500, 200], first: 3 }]);
  });

  it('is empty when no source has a live channel', () => {
    expect(railEntries([])).toEqual([]);
    expect(railEntries([{ src: 's1', categories: [info(0, 'Empty', [])] }])).toEqual([]);
  });

  it("tags a group with its source's name when another source has a group of that name (step 36d)", () => {
    const entries = railEntries([
      { src: 's1', name: 'Home', categories: [info(0, 'News', [3]), info(1, 'Sports', [2]), info(2, 'Kids', [1]), info(3, 'News', [4]), info(4, '', [1])] },
      { src: 's2', name: 'لوحة', categories: [info(0, ' SPORTS ', [5]), info(1, 'Movies', [1]), info(2, 'Kids', [2]), info(3, '', [2])] },
      // A source without a name: no tag of its own, the others' tags still tell them apart.
      { src: 's3', name: '', categories: [info(0, 'Kids', [1])] },
    ]);
    expect(entries.map((e) => [e.name, e.source])).toEqual([
      ['', undefined],
      // s1's two "News": one source, no tag.
      ['News', undefined],
      ['Sports', 'Home'],
      ['Kids', 'Home'],
      ['News', undefined],
      // Two sources' groups without a name ("Other channels").
      ['', 'Home'],
      [' SPORTS ', 'لوحة'],
      ['Movies', undefined],
      ['Kids', 'لوحة'],
      ['', 'لوحة'],
      ['Kids', undefined],
    ]);
    // No field when untagged; a tagged entry keeps everything else.
    expect(Object.keys(entries[1]!)).toEqual(['kind', 'name', 'count', 'parts', 'allStart']);
    expect(Object.keys(entries[10]!)).toEqual(['kind', 'name', 'count', 'parts', 'allStart']);
    expect(entries[2]).toEqual({ kind: 'category', name: 'Sports', count: 2, parts: [{ src: 's1', catIdx: 1, chunks: [2], first: 3 }], allStart: 3, source: 'Home' });
    expect(entries[0]!.parts.map((p) => `${p.src}|${p.catIdx}`)).toEqual(['s1|0', 's1|1', 's1|2', 's1|3', 's1|4', 's2|0', 's2|1', 's2|2', 's2|3', 's3|0']);
  });

  it('tags by the groups on the rail, in its order: not a hidden group, nor one with every channel hidden (step 36d)', () => {
    const sources = [
      { src: 's1', name: 'Home', categories: [info(0, 'News', [3]), info(1, 'Sports', [2])] },
      { src: 's2', name: 'Panel', categories: [info(0, 'News', [2]), { ...info(1, 'Sports', [2]), hidden: [0, 1] }] },
    ];
    expect(railEntries(sources).map((e) => [e.name, e.source])).toEqual([
      ['', undefined],
      ['News', 'Home'],
      ['Sports', undefined],
      ['News', 'Panel'],
    ]);
    const hidden = { lists: [], hidden: [{ src: 's2', name: 'News' }], order: [] };
    expect(railEntries(sources, hidden).map((e) => [e.name, e.source])).toEqual([
      ['', undefined],
      ['News', undefined],
      ['Sports', undefined],
    ]);
    // The user's order puts s2's "News" first: each keeps its own source.
    const ordered = { lists: [], hidden: [], order: [{ src: 's2', name: 'News' }] };
    expect(railEntries(sources, ordered).map((e) => [e.name, e.source, e.parts[0]?.src])).toEqual([
      // ("All channels" starts with the first group in the rail's order.)
      ['', undefined, 's2'],
      ['News', 'Panel', 's2'],
      ['News', 'Home', 's1'],
      ['Sports', undefined, 's1'],
    ]);
  });

  it('tags nothing without the sources\' names (Settings\' "Channel groups" names every source itself)', () => {
    const entries = railEntries([
      { src: 's1', categories: [info(0, 'News', [3])] },
      { src: 's2', categories: [info(0, 'News', [2])] },
    ]);
    expect(entries.map((e) => 'source' in e)).toEqual([false, false, false]);
  });
});

describe('groupNameKey (step 36d)', () => {
  const nbsp = String.fromCharCode(160);
  const ideographic = String.fromCharCode(0x3000);

  it('reads a name in lower case, each run of blanks as one space, none at the ends', () => {
    expect(groupNameKey('Sports')).toBe('sports');
    expect(groupNameKey(`  SPORTS \t HD${nbsp}`)).toBe('sports hd');
    expect(groupNameKey(`a${ideographic}${ideographic}bc`)).toBe('a bc');
    expect(groupNameKey(`a${nbsp}bc`)).toBe('a bc');
    expect(groupNameKey('a  bc')).toBe('a bc');
    expect(groupNameKey(' a bc')).toBe('a bc');
    expect(groupNameKey('a!b')).toBe('a!b');
    expect(groupNameKey('رياضة  عربية')).toBe('رياضة عربية');
    expect(groupNameKey('')).toBe('');
    expect(groupNameKey(' \n ')).toBe('');
  });
});

describe('the live screen', () => {
  it('starts on the first channel of every channel, reading only the chunks around the window', async () => {
    const t = await setup({ settle: false });
    expect(t.live.status.value).toBe('loading');
    expect(t.at()).toBe('live · channels -1');
    await flush();
    expect(t.live.status.value).toBe('ready');
    expect(t.live.rail.value.map((e) => e.name)).toEqual(['', 'News', 'Sports', 'Kids']);
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · channels 0');
    // Rows -9 to 18: News's chunk and Sports's first.
    expect(t.engine.chunkCalls).toEqual(['s1|0|0', 's1|2|0']);
    expect(t.rows()).toEqual([
      '7 Channel s1 0-0',
      '8 Channel s1 0-1',
      '9 Channel s1 0-2',
      '4 Channel s1 2-0',
      '5 Channel s1 2-1',
      '6 Channel s1 2-2',
      '7 Channel s1 2-3',
      '8 Channel s1 2-4',
      '9 Channel s1 2-5',
    ]);
    // The fake engine answers the focus at once (the real one waits 600 ms: see the pending test).
    expect(t.live.pending.value).toBe(0);
  });

  it('reads the next chunks as the list pages down, and keeps at most CHUNK_CACHE of them', async () => {
    const t = await setup();
    for (let i = 0; i < 60; i += 1) await t.press('CH_DOWN');
    expect(t.live.home.position('channels').index).toBe(540);
    expect(t.engine.chunkCalls).toEqual(['s1|0|0', 's1|2|0', 's1|2|1']);
    expect(t.rows()[0]).toBe('541 Channel s1 2-537');
    await t.press('CH_DOWN', 'CH_DOWN', 'CH_DOWN', 'CH_DOWN', 'CH_DOWN', 'CH_DOWN', 'CH_DOWN');
    for (let i = 0; i < 80; i += 1) await t.press('CH_DOWN');
    expect(t.engine.chunkCalls).toEqual(['s1|0|0', 's1|2|0', 's1|2|1', 's1|2|2', 's2|0|0']);
    expect(t.rows()).toEqual(['1197 Channel s1 2-1193'].concat(t.rows().slice(1)));
    expect(t.rows()[t.rows().length - 1]).toBe('1205 Channel s2 0-1');
    // Back to the top: the first chunks are still kept (5 of at most 8).
    for (let i = 0; i < 140; i += 1) await t.press('CH_UP');
    expect(t.at()).toBe('live · channels 0');
    expect(t.engine.chunkCalls).toHaveLength(5);
    expect(CHUNK_CACHE).toBe(8);
  });

  it("tags two sources' groups of one name with the sources' names, as the profile names them (step 36d)", async () => {
    const engine = new FakeEngine();
    CATEGORIES.s3 = [info(0, 'news', [2]), info(1, 'Kids ', [1])];
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2, { ...S2, id: 's3', name: 'Second' }] }, newer: false, migratedFrom: null };
    try {
      const t = await setup({ engine });
      expect(t.live.rail.value.map((e) => [e.name, e.source])).toEqual([
        ['', undefined],
        ['News', 'Home'],
        ['Sports', undefined],
        ['Kids', 'Panel'],
        ['news', 'Second'],
        ['Kids ', 'Second'],
      ]);
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it('drops the least recently used chunks beyond CHUNK_CACHE', async () => {
    const engine = new FakeEngine();
    // Twelve categories of one chunk each, 20 channels apart from each other.
    CATEGORIES.s3 = Array.from({ length: 12 }, (_v, i) => info(i, `C${i}`, [20]));
    engine.profileDoc = { doc: { v: 2, sources: [{ ...S1, id: 's3' }] }, newer: false, migratedFrom: null };
    try {
      const t = await setup({ engine });
      for (let i = 0; i < 230; i += 1) await t.press('DOWN');
      expect(t.engine.chunkCalls.length).toBe(12);
      // Going back to the top reads the first chunks again: they were dropped on the way down.
      for (let i = 0; i < 230; i += 1) await t.press('UP');
      expect(t.engine.chunkCalls.length).toBeGreaterThan(12);
      expect(t.engine.chunkCalls.slice(12)).toContain('s3|0|0');
      expect(t.rows()[0]).toBe('1 Channel s3 0-0');
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it("reads the rows a touch list's scroll shows, and keeps the focused row's chunk (step 102d)", async () => {
    const engine = new FakeEngine();
    // Twelve categories of one chunk each, 20 channels apart from each other.
    CATEGORIES.s3 = Array.from({ length: 12 }, (_v, i) => info(i, `C${i}`, [20]));
    engine.profileDoc = { doc: { v: 2, sources: [{ ...S1, id: 's3' }] }, newer: false, migratedFrom: null };
    try {
      const t = await setup({ engine });
      for (let top = 0; top <= 240; top += 9) {
        t.live.home.scrollTo('channels', top);
        await flush();
      }
      // The focus stayed on the first row; the view shows the last rows, each read as it came into view.
      expect(t.at()).toBe('live · channels 0');
      expect(t.live.home.position('channels').top).toBe(240 - CHANNELS_VISIBLE);
      expect(engine.chunkCalls).toHaveLength(12);
      expect(t.rows()[0]).toBe(`${241 - CHANNELS_VISIBLE} Channel s3 11-${20 - CHANNELS_VISIBLE}`);
      expect(t.rows().every((r) => r !== '…')).toBe(true);
      // Back to the top: the dropped chunks are read again, but not the focused row's, kept the whole way.
      for (let top = 240; top > -9; top -= 9) {
        t.live.home.scrollTo('channels', Math.max(0, top));
        await flush();
      }
      expect(engine.chunkCalls.slice(12)).toContain('s3|1|0');
      expect(engine.chunkCalls.slice(12)).not.toContain('s3|0|0');
      expect(t.rows()[0]).toBe('1 Channel s3 0-0');
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it('reads one window ahead either way, across category boundaries', async () => {
    const engine = new FakeEngine();
    // Three categories of 10: rows 0-9, 10-19, 20-29.
    CATEGORIES.s3 = [info(0, 'A', [10]), info(1, 'B', [10]), info(2, 'C', [10])];
    engine.profileDoc = { doc: { v: 2, sources: [{ ...S1, id: 's3' }] }, newer: false, migratedFrom: null };
    try {
      const t = await setup({ engine });
      // Rows 0-8 on show, 9-17 read ahead: A and B, not C.
      expect(engine.chunkCalls).toEqual(['s3|0|0', 's3|1|0']);
      // At the bottom (rows 21-29 on show), rows 12-20 above are read too: B is still kept, C is read.
      await t.press('CH_DOWN', 'CH_DOWN', 'CH_DOWN', 'CH_DOWN');
      expect(t.live.home.position('channels').top).toBe(21);
      expect(engine.chunkCalls).toEqual(['s3|0|0', 's3|1|0', 's3|2|0']);
      expect(t.rows()[0]).toBe('22 Channel s3 2-1');
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it('reads the window above too after a jump (the focus set from code)', async () => {
    const engine = new FakeEngine();
    // Five categories of 10: rows 0-49.
    CATEGORIES.s3 = Array.from({ length: 5 }, (_v, i) => info(i, `C${i}`, [10]));
    engine.profileDoc = { doc: { v: 2, sources: [{ ...S1, id: 's3' }] }, newer: false, migratedFrom: null };
    try {
      const t = await setup({ engine });
      t.live.home.focus('channels', 45);
      await flush();
      // Rows 37-45 on show: 28-36 above (C and D) and 46-49 below (E).
      expect(t.live.home.position('channels').top).toBe(37);
      expect(engine.chunkCalls.slice(2).sort()).toEqual(['s3|2|0', 's3|3|0', 's3|4|0']);
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it('keeps every chunk the window needs, even more than CHUNK_CACHE, and reads each once', async () => {
    const engine = new FakeEngine();
    // Thirty categories of one channel: the window and its read-ahead need 18 chunks.
    CATEGORIES.s3 = Array.from({ length: 30 }, (_v, i) => info(i, `C${i}`, [1]));
    engine.profileDoc = { doc: { v: 2, sources: [{ ...S1, id: 's3' }] }, newer: false, migratedFrom: null };
    try {
      const t = await setup({ engine });
      await flush();
      expect(engine.chunkCalls).toHaveLength(18);
      expect(new Set(engine.chunkCalls).size).toBe(18);
      expect(t.rows()).toHaveLength(CHANNELS_VISIBLE);
      expect(t.rows().every((r) => r !== '…')).toBe(true);
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it('keeps the clock on the minute although timers fire late', async () => {
    const engine = new FakeEngine();
    const clock = manualTimers(T0, 7);
    const live = createLive({ platform: { rootBackPolicy: () => 'exit-dialog', exitApp: () => undefined }, engine, now: clock.now, timers: clock.timers });
    await flush();
    clock.advance(60 * MINUTE);
    // Each tick is 7 ms late, and the next one is aimed at the next minute again.
    expect(live.clock.value % MINUTE).toBe(7);
    expect(live.clock.value - (live.clock.value % MINUTE)).toBe(Date.UTC(2026, 10, 3, 21, 0, 0));
  });

  it('drops a chunk that arrives for the load before a reload, while the reload still reads the profile', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['chunk']);
    const t = await setup({ engine });
    const old = engine.held.chunk!.splice(0);
    expect(old).toHaveLength(2);
    engine.hold = new Set(['profile']);
    t.live.reload();
    for (const held of old) held.resolve([item('s9', 0, 0)]);
    await flush();
    engine.hold = new Set();
    engine.held.profile![0]!.resolve(engine.profileDoc);
    await flush();
    // The reload read the chunks again: the old answer was not kept.
    expect(t.rows()[0]).toBe('7 Channel s1 0-0');
  });

  it('does not ask again for rows whose now/next is still on its way', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['nowNext']);
    const t = await setup({ engine });
    t.clock.advance(GUIDE_DELAY_MS);
    expect(engine.nowNextCalls).toHaveLength(1);
    // The minute ticks while the answer is still out: nothing new to ask.
    t.clock.advance(MINUTE);
    expect(engine.nowNextCalls).toHaveLength(1);
    expect(t.live.pending.value).toBe(1);
    engine.held.nowNext![0]!.resolve([]);
    await flush();
    expect(t.live.pending.value).toBe(0);
  });

  it('asks now/next for the rows on show once the window rests, and shows the answers', async () => {
    const t = await setup();
    expect(t.engine.nowNextCalls).toEqual([]);
    t.clock.advance(GUIDE_DELAY_MS - 1);
    expect(t.engine.nowNextCalls).toEqual([]);
    t.clock.advance(1);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(1);
    expect(t.engine.nowNextCalls[0]).toHaveLength(CHANNELS_VISIBLE);
    expect(t.engine.nowNextCalls[0]![0]).toBe('x:s1:live:0-0');
    const first = t.live.row(0)!.item.key;
    expect(t.live.guide(first)?.now?.title).toBe(`Now on ${first}`);
    expect(t.live.guide(t.live.row(1)!.item.key)?.now).toBeNull();
    const before = t.live.version.value;

    // Scrolling: one request, for where the window stops.
    await t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    t.clock.advance(GUIDE_DELAY_MS / 2);
    await t.press('DOWN', 'DOWN');
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(2);
    // The window moved 4 rows: only the 4 new rows are asked.
    expect(t.engine.nowNextCalls[1]).toEqual(['x:s1:live:2-6', 'x:s1:live:2-7', 'x:s1:live:2-8', 'x:s1:live:2-9']);
    expect(t.live.version.value).toBeGreaterThan(before);
  });

  it('asks again when a programme has ended (on the minute tick) or the answer is old', async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(1);
    // The minute ticks 30 s in: nothing has ended yet.
    t.clock.advance(MINUTE / 2);
    await flush();
    expect(t.live.clock.value).toBe(Date.UTC(2026, 10, 3, 20, 1, 0));
    expect(t.engine.nowNextCalls).toHaveLength(1);
    // The guided programmes end at 20:05: those 5 rows are asked again then.
    t.clock.advance(4 * MINUTE);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(2);
    expect(t.engine.nowNextCalls[1]).toEqual(['x:s1:live:0-0', 'x:s1:live:0-2', 'x:s1:live:2-1', 'x:s1:live:2-3', 'x:s1:live:2-5']);
    // Rows without a guide are asked again once GUIDE_TTL_MS has passed, at the next tick (20:06).
    expect(GUIDE_TTL_MS).toBe(5 * MINUTE);
    t.clock.advance(MINUTE);
    await flush();
    expect(t.engine.nowNextCalls[2]).toEqual(['x:s1:live:0-1', 'x:s1:live:2-0', 'x:s1:live:2-2', 'x:s1:live:2-4']);
  });

  it('shows a category on OK, numbered by its place in every channel, and goes back to the rail', async () => {
    const t = await setup();
    await t.press('LEFT');
    expect(t.at()).toBe('live · rail 0');
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(2);
    expect(t.at()).toBe('live · channels 0');
    expect(t.rows()[0]).toBe('4 Channel s1 2-0');
    expect((t.live.home.zone('channels') as { count: number }).count).toBe(1200);
    await t.press('DOWN', 'DOWN');
    // Back from the list: the rail, on the category on show.
    await t.press('UP', 'BACK');
    expect(t.at()).toBe('live · rail 2');
    await t.press('DOWN', 'OK');
    expect(t.live.category.value).toBe(3);
    expect(t.rows()).toEqual(['1204 Channel s2 0-0', '1205 Channel s2 0-1']);
    // The list starts at its top again.
    expect(t.live.home.position('channels').top).toBe(0);
    await t.press('LEFT', 'UP', 'UP', 'UP', 'OK');
    expect(t.live.category.value).toBe(0);
    expect(t.rows()[0]).toBe('7 Channel s1 0-0');
  });

  it('mirrors LEFT and RIGHT in Arabic: the rail is at the inline start', async () => {
    const t = await setup();
    t.live.nav.setDir('rtl');
    await t.press('LEFT');
    expect(t.at()).toBe('live · channels 0');
    await t.press('RIGHT');
    expect(t.at()).toBe('live · rail 0');
    await t.press('LEFT');
    expect(t.at()).toBe('live · channels 0');
  });

  it('follows the platform from the rail: an exit dialog, or the launcher', async () => {
    const t = await setup();
    await t.press('BACK');
    expect(t.at()).toBe('live · rail 0');
    await t.press('BACK');
    expect(t.at()).toBe('exit · buttons 0');
    await t.press('OK');
    expect(t.at()).toBe('live · rail 0');
    expect(t.exitApp).not.toHaveBeenCalled();
    await t.press('BACK', 'RIGHT', 'OK');
    expect(t.exitApp).toHaveBeenCalledTimes(1);
    expect(t.live.exitRequested.value).toBe(true);

    const webos = await setup({ rootBack: 'platform-back' });
    await webos.press('BACK', 'BACK');
    expect(webos.exitApp).toHaveBeenCalledTimes(1);
    expect(webos.at()).toBe('live · rail 0');
  });

  it('marks the channel OK picks', async () => {
    const t = await setup();
    await t.press('DOWN', 'OK');
    expect(t.live.selected.value).toBe('x:s1:live:0-1');
    expect(t.at()).toBe('live · channels 1');
  });

  it("asks the focused channel's short EPG through its source, and shows a panel's answer", async () => {
    const engine = new FakeEngine();
    engine.focusAnswer = (channel) => ({
      key: channel.key,
      epgSrc: null,
      channel: null,
      method: null,
      now: programme('From the panel', 0, 1),
      next: null,
      from: channel.key.indexOf('s2') !== -1 ? 'panel' : 'guide',
      cached: false,
    });
    const t = await setup({ engine });
    expect(engine.focusCalls).toEqual([{ key: 'x:s1:live:0-0', url: 'http://panel.test/live/u/p/0.ts', source: { type: 'm3u', url: S1.url } }]);
    // A guide's answer is the same as now/next's: not taken from here.
    expect(t.live.guide('x:s1:live:0-0')).toBeUndefined();
    await t.press('DOWN');
    expect(engine.focusCalls.map((c) => c?.key)).toEqual(['x:s1:live:0-0', 'x:s1:live:0-1']);
    await t.press('LEFT');
    expect(engine.focusCalls[2]).toBeNull();
    // A pointer-free OK on Kids: the panel's channel.
    await t.press('DOWN', 'DOWN', 'DOWN', 'OK');
    const kid = engine.focusCalls[3]!;
    expect(kid.key).toBe('x:s2:live:0-0');
    expect(kid.source).toEqual({ type: 'xtream', account: { base: 'http://panel.test', username: 'u', password: 'p' } });
    expect(t.live.guide(kid.key)?.now?.title).toBe('From the panel');
    // The same channel again (a re-render, a click on it): not asked twice.
    t.live.home.focus('channels', 0);
    await flush();
    expect(engine.focusCalls).toHaveLength(4);
  });

  it("asks no short EPG for a channel of a file from the phone, which has no link or panel (step 31d2b1)", async () => {
    const engine = new FakeEngine();
    engine.profileDoc = { doc: { v: 8, sources: [{ id: 's1', type: 'm3u-file', name: 'Home', added: 1 }, S2] }, newer: false, migratedFrom: null };
    const t = await setup({ engine });
    expect(t.at()).toBe('live · channels 0');
    expect(engine.focusCalls).toEqual([]);
    // The panel's channels still are.
    await t.press('LEFT', 'DOWN', 'DOWN', 'DOWN', 'OK');
    expect(engine.focusCalls[engine.focusCalls.length - 1]).toMatchObject({ key: 'x:s2:live:0-0', source: { type: 'xtream' } });
  });

  it('asks no short EPG for a channel of a source without its login (step 32d4a)', async () => {
    const engine = new FakeEngine();
    const sources = [
      { id: 's1', type: 'm3u', name: 'Home', url: null, origin: 'http://lists.test', added: 1 },
      { id: 's2', type: 'xtream', name: 'Panel', account: null, base: 'http://panel.test', added: 2 },
    ];
    engine.profileDoc = { doc: { v: 9, sources }, newer: false, migratedFrom: null };
    const t = await setup({ engine });
    expect(t.at()).toBe('live · channels 0');
    await t.press('LEFT', 'DOWN', 'DOWN', 'DOWN', 'OK');
    expect(t.at()).toBe('live · channels 0');
    expect(engine.focusCalls.filter((c) => c !== null)).toEqual([]);
  });

  it('counts every request in flight, the focus wait included, back to 0', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['focus']);
    const t = await setup({ engine });
    expect(t.live.pending.value).toBe(1);
    t.clock.advance(GUIDE_DELAY_MS);
    expect(t.live.pending.value).toBe(2);
    await flush();
    expect(t.live.pending.value).toBe(1);
    engine.held.focus![0]!.resolve(null);
    await flush();
    expect(t.live.pending.value).toBe(0);
    // Moving settles the old focus (the engine answers it with null) and starts a new wait.
    await t.press('DOWN');
    expect(t.live.pending.value).toBe(1);
    await t.press('LEFT');
    expect(t.live.pending.value).toBe(0);
  });

  it('drops answers that arrive after a reload or after it is disposed', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await setup({ engine });
    t.live.reload();
    expect(engine.held.profile).toHaveLength(2);
    // The second load answers first; the first one's late answer changes nothing.
    engine.held.profile![1]!.resolve(engine.profileDoc);
    await flush();
    expect(t.live.status.value).toBe('ready');
    const version = t.live.version.value;
    engine.held.profile![0]!.resolve({ doc: { v: 2, sources: [] }, newer: false, migratedFrom: null });
    await flush();
    expect(t.live.status.value).toBe('ready');
    expect(t.live.rail.value).toHaveLength(4);

    engine.hold = new Set(['nowNext', 'chunk']);
    await t.press('CH_DOWN', 'CH_DOWN', 'CH_DOWN');
    t.clock.advance(GUIDE_DELAY_MS);
    expect(engine.held.nowNext).toHaveLength(1);
    t.live.dispose();
    expect(t.clock.pending()).toBe(0);
    expect(engine.focusCalls[engine.focusCalls.length - 1]).toBeNull();
    for (const held of engine.held.nowNext!) held.resolve([]);
    for (const held of engine.held.chunk!) held.resolve([]);
    await flush();
    expect(t.live.version.value).toBe(version);
  });

  it('drops a chunk answer for a load that was replaced', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['chunk']);
    const t = await setup({ engine });
    expect(engine.held.chunk).toHaveLength(2);
    engine.hold = new Set();
    t.live.reload();
    await flush();
    // The reload read both chunks again, and they arrived.
    expect(t.rows()[0]).toBe('7 Channel s1 0-0');
    const version = t.live.version.value;
    for (const held of engine.held.chunk!) held.resolve([item('s9', 0, 0)]);
    await flush();
    expect(t.live.version.value).toBe(version);
    expect(t.rows()[0]).toBe('7 Channel s1 0-0');
  });

  it('shows "Try again" when the categories cannot be read, and loads on OK', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = new FakeEngine();
    engine.failProfile = true;
    const t = await setup({ engine });
    expect(t.live.status.value).toBe('failed');
    expect(t.at()).toBe('live · retry 0');
    expect(warn).toHaveBeenCalled();
    // A failed request counts as answered too.
    expect(t.live.pending.value).toBe(0);
    engine.failProfile = false;
    await t.press('OK');
    expect(t.live.status.value).toBe('ready');
    expect((t.live.home.zone('retry') as { count: number }).count).toBe(0);
    expect(t.at()).toBe('live · channels 0');
  });

  it('keeps a row empty when its chunk cannot be read, and asks again when the window moves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = new FakeEngine();
    engine.failChunks = true;
    const t = await setup({ engine });
    expect(t.live.row(0)).toBeNull();
    expect(warn).toHaveBeenCalled();
    engine.failChunks = false;
    await t.press('DOWN');
    expect(t.rows()[0]).toBe('7 Channel s1 0-0');
  });

  it('is empty, with Back still leaving, when no source has a live channel', async () => {
    const engine = new FakeEngine();
    engine.profileDoc = { doc: { v: 2, sources: [] }, newer: false, migratedFrom: null };
    const t = await setup({ engine });
    expect(t.live.status.value).toBe('empty');
    expect(t.at()).toBe('live · channels -1');
    await t.press('OK', 'BACK');
    expect(t.at()).toBe('exit · buttons 0');
  });

  it('passes remote activity to the engine (a running refresh pauses)', async () => {
    const t = await setup();
    t.live.activity();
    t.live.activity();
    expect(t.engine.activity).toBe(2);
  });
});

/** Answers every chunk read the engine holds. */
function answerChunks(engine: FakeEngine): void {
  for (const held of engine.held.chunk!.splice(0)) {
    const [src, catIdx, chunk] = String(held.arg).split('|');
    held.resolve(chunkItems(src!, Number(catIdx), Number(chunk)));
  }
}

describe("the player's list (RELAY step 20a)", () => {
  it('opens the player on the row OK picks, loaded or not', async () => {
    const opened: number[] = [];
    const t = await setup({ play: (index) => opened.push(index) });
    await t.press('DOWN', 'OK');
    expect(opened).toEqual([1]);
    expect(t.live.selected.value).toBe('x:s1:live:0-1');
    t.engine.hold.add('chunk');
    t.live.focusRow(1100);
    await t.press('OK');
    // Its chunk is still on its way: the player reads the row itself.
    expect(t.live.row(1100)).toBeNull();
    expect(opened).toEqual([1, 1100]);
    expect(t.at()).toBe('live · channels 1100');
  });

  it("reads a row the window never showed, sharing a read that's on its way", async () => {
    const t = await setup();
    expect(t.live.list.count()).toBe(1205);
    t.engine.hold.add('chunk');
    const first = t.live.list.load(1100);
    const second = t.live.list.load(1100);
    await flush();
    expect(t.engine.chunkCalls.filter((c) => c === 's1|2|2')).toEqual(['s1|2|2']);
    answerChunks(t.engine);
    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual({ item: expect.objectContaining({ name: 'Channel s1 2-1097' }), number: 1101 });
    expect(b).toEqual(a);
    expect(t.live.list.row(1100)).toEqual(a);
    expect(await t.live.list.load(1100)).toEqual(a);
    expect(await t.live.list.load(-1)).toBeNull();
    expect(await t.live.list.load(1205)).toBeNull();
  });

  it("finds a channel by its number: the provider's, else its place, from the guessed chunk outwards", async () => {
    const t = await setup();
    // News is numbered 7–9 by the provider, every other row by its place in "All channels": rows
    // 1 and 7 both say 8, and the guessed row's chunk is read first.
    expect(await t.live.list.find(8)).toBe(7);
    expect(await t.live.list.find(4)).toBe(3);
    const before = t.engine.chunkCalls.length;
    expect(await t.live.list.find(1101)).toBe(1100);
    expect(t.engine.chunkCalls.slice(before)).toEqual(['s1|2|2']);
    // No row is numbered 1: every chunk is read, the guessed one first, then outwards.
    const from = t.engine.chunkCalls.length;
    expect(await t.live.list.find(1)).toBe(-1);
    expect(t.engine.chunkCalls.slice(from)).toEqual(['s1|2|1', 's1|2|2', 's2|0|0']);
    expect(await t.live.list.find(0)).toBe(-1);
    expect(await t.live.list.find(9999)).toBe(-1);
    expect(await t.live.list.find(1205)).toBe(1204);
    // In News, the provider's numbers.
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(1);
    expect(await t.live.list.find(8)).toBe(1);
    expect(await t.live.list.find(1)).toBe(-1);
    // In a category, a row without a provider number keeps its place in "All channels".
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(2);
    expect(await t.live.list.find(4)).toBe(0);
    expect(await t.live.list.find(1203)).toBe(1199);
    expect(await t.live.list.find(1204)).toBe(-1);
  });

  it('drops a search when the list reloads under it', async () => {
    const t = await setup();
    t.engine.hold.add('chunk');
    const found = t.live.list.find(1);
    await flush();
    t.live.reload();
    for (const held of t.engine.held.chunk!.splice(0)) held.resolve([]);
    expect(await found).toBe(-1);
  });

  it('asks now/next for one channel, once while it is on its way, and again when it is old', async () => {
    const t = await setup();
    const key = 'x:s1:live:2-1097';
    t.engine.hold.add('nowNext');
    t.live.list.askGuide(key);
    t.live.list.askGuide(key);
    expect(t.engine.nowNextCalls.filter((keys) => keys.indexOf(key) !== -1)).toEqual([[key]]);
    t.engine.held.nowNext!.splice(0).forEach((held) => held.resolve([{ key, epgSrc: 'g1', channel: key, method: 'id', now: null, next: null }]));
    await flush();
    expect(t.live.list.guide(key)).toMatchObject({ key, epgSrc: 'g1' });
    t.live.list.askGuide(key);
    expect(t.engine.nowNextCalls.filter((keys) => keys.indexOf(key) !== -1)).toHaveLength(1);
    t.clock.advance(GUIDE_TTL_MS);
    t.live.list.askGuide(key);
    expect(t.engine.nowNextCalls.filter((keys) => keys.indexOf(key) !== -1)).toHaveLength(2);
  });

  it('has no rows to zap through until the list is ready', async () => {
    const engine = new FakeEngine();
    engine.hold.add('profile');
    const t = await setup({ engine });
    expect(t.live.list.count()).toBe(0);
    expect(await t.live.list.load(0)).toBeNull();
    expect(await t.live.list.find(1)).toBe(-1);
  });
});

describe('the start on the last channel (RELAY step 20c1)', () => {
  const SPORTS_KEY = 'x:s1:live:2-1097';

  it('shows the category the last channel played from, by its source and name, and names the one on show', async () => {
    const sports = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    expect(sports.live.category.value).toBe(2);
    expect(sports.live.shownCategory()).toEqual({ src: 's1', name: 'Sports' });
    expect(sports.at()).toBe('live · channels 0');
    expect(sports.rows()[0]).toBe('4 Channel s1 2-0');
    expect((await setup({ startCategory: { src: 's2', name: 'Kids' } })).live.shownCategory()).toEqual({ src: 's2', name: 'Kids' });
    // Gone, another source's, or none: "All channels".
    for (const ref of [{ src: 's1', name: 'Movies' }, { src: 's2', name: 'News' }, null]) {
      const t = await setup({ startCategory: ref });
      expect(t.live.category.value).toBe(0);
      expect(t.live.shownCategory()).toBeNull();
    }
    // Only the first load: a reload keeps the category picked since.
    sports.live.home.focus('rail', 1);
    await sports.press('OK');
    expect(sports.live.shownCategory()).toEqual({ src: 's1', name: 'News' });
    sports.live.reload();
    await flush();
    expect(sports.live.shownCategory()).toEqual({ src: 's1', name: 'News' });
  });

  it('keeps the wish for the load that succeeds, after one that failed', async () => {
    const engine = new FakeEngine();
    engine.failProfile = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await setup({ engine, startCategory: { src: 's1', name: 'Sports' } });
    expect(t.live.status.value).toBe('failed');
    expect(t.live.shownCategory()).toBeNull();
    engine.failProfile = false;
    t.live.reload();
    await flush();
    expect(t.live.shownCategory()).toEqual({ src: 's1', name: 'Sports' });
  });

  it('names the categories by source and name', () => {
    const entries = railEntries([
      { src: 's1', categories: CATEGORIES['s1']! },
      { src: 's2', categories: [info(0, 'News', [1]), info(1, '', [1])] },
    ]);
    expect(findEntry(entries, { src: 's2', name: 'News' })).toBe(3);
    expect(findEntry(entries, { src: 's1', name: 'News' })).toBe(1);
    expect(findEntry(entries, { src: 's2', name: '' })).toBe(4);
    expect(findEntry(entries, { src: 's1', name: '' })).toBe(-1);
    expect(findEntry(entries, { src: 's3', name: 'News' })).toBe(-1);
  });

  it("finds the channel's row once the list is in, from its last row outwards", async () => {
    const engine = new FakeEngine();
    engine.hold.add('profile');
    const t = await setup({ engine });
    // Asked before the list is in: it waits for it.
    const early = t.live.list.locate(SPORTS_KEY, 1100);
    await flush();
    engine.held.profile!.splice(0).forEach((held) => held.resolve(engine.profileDoc));
    await flush();
    expect(await early).toBe(1100);
    // The guess's chunk is read first: the chunk between it and the window's never is.
    expect(engine.chunkCalls).toContain('s1|2|2');
    expect(engine.chunkCalls).not.toContain('s1|2|1');
    // It moved: found from the guess outwards (the guess's chunk is the window's, already read).
    const from = engine.chunkCalls.length;
    expect(await t.live.list.locate(SPORTS_KEY, 5)).toBe(1100);
    expect(engine.chunkCalls.slice(from)).toEqual(['s1|2|1', 's1|2|2']);
    // A row past the end: from the last chunk inwards (the window's two chunks are the screen's own).
    const past = engine.chunkCalls.length;
    expect(await t.live.list.locate('x:s1:live:0-2', 9999)).toBe(2);
    expect(engine.chunkCalls.slice(past)).toEqual(['s2|0|0', 's1|2|2', 's1|2|1']);
    expect(await t.live.list.locate('x:s1:live:9-9', 0)).toBe(-1);
    expect(await t.live.list.locate('x:s2:live:0-1', -5)).toBe(1204);
  });

  it('finds it in the category on show', async () => {
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    expect(await t.live.list.locate(SPORTS_KEY, 0)).toBe(1097);
    expect(await t.live.list.locate('x:s2:live:0-1', 0)).toBe(-1);
  });

  it("gives -1 for a list that couldn't load, reloaded under it, or was disposed", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = new FakeEngine();
    failing.failProfile = true;
    const failed = await setup({ engine: failing });
    expect(await failed.live.list.locate('x:s1:live:0-2', 2)).toBe(-1);
    const t = await setup();
    t.engine.hold.add('chunk');
    const found = t.live.list.locate(SPORTS_KEY, 1100);
    await flush();
    t.live.reload();
    for (const held of t.engine.held.chunk!.splice(0)) held.resolve(chunkItems('s1', 2, 2));
    expect(await found).toBe(-1);
    const engine = new FakeEngine();
    engine.hold.add('profile');
    const gone = await setup({ engine });
    const asked = gone.live.list.locate('x:s1:live:0-2', 2);
    gone.live.dispose();
    engine.held.profile!.splice(0).forEach((held) => held.resolve(engine.profileDoc));
    expect(await asked).toBe(-1);
  });

  it('marks the moment its categories are in, once per load that succeeds', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    performance.clearMarks('lablo:live-ready');
    const t = await setup();
    expect(performance.getEntriesByName('lablo:live-ready')).toHaveLength(1);
    t.engine.failProfile = true;
    t.live.reload();
    await flush();
    expect(performance.getEntriesByName('lablo:live-ready')).toHaveLength(1);
    t.engine.failProfile = false;
    t.live.reload();
    await flush();
    expect(performance.getEntriesByName('lablo:live-ready')).toHaveLength(2);
  });
});

/**
 * A refreshed catalog (step 22a): s1's empty group is gone, so its Sports group is now catIdx 1
 * (named `sports`), with a new channel first; every other channel keeps its key. s2 is unchanged,
 * or gone with `withKids: false`.
 */
function refreshedCatalog(sports = 'Sports', withKids = true): { catalog: Record<string, CategoryInfo[]>; items: (src: string, catIdx: number, chunk: number) => CatalogItem[] } {
  return {
    catalog: { s1: [info(0, 'News', [3]), info(1, sports, [500, 500, 201])], ...(withKids ? { s2: [info(0, 'Kids', [2])] } : {}) },
    items: (src, catIdx, chunk) => {
      if (src !== 's1' || catIdx !== 1) return chunkItems(src, catIdx, chunk);
      const size = [500, 500, 201][chunk] ?? 0;
      const out: CatalogItem[] = [];
      for (let slot = 0; slot < size; slot += 1) {
        const n = chunk * 500 + slot;
        out.push(n === 0 ? { ...item('s1', 1, 0), key: 'x:s1:live:new', name: 'New channel' } : item('s1', 2, n - 1));
      }
      return out;
    },
  };
}

function swapCatalog(engine: FakeEngine, refreshed: ReturnType<typeof refreshedCatalog>): void {
  engine.catalog = refreshed.catalog;
  engine.items = refreshed.items;
}

const settleAll = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await flush();
};

describe('a catalog refresh while the screen shows (RELAY step 22a)', () => {
  it('reads it again without the loading screen, on the same category, and finds the focused channel', async () => {
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    expect(t.live.category.value).toBe(2);
    t.live.focusRow(600);
    await flush();
    expect(t.live.row(600)?.item.key).toBe('x:s1:live:2-600');
    const version = t.live.version.value;
    swapCatalog(t.engine, refreshedCatalog());
    const reads = t.engine.chunkCalls.length;
    t.live.catalogChanged();
    // No spinner: the old rows show while the new categories are read.
    expect(t.live.status.value).toBe('ready');
    expect(t.live.pending.value).toBeGreaterThan(0);
    await settleAll();
    expect(t.live.status.value).toBe('ready');
    expect(t.live.rail.value.map((e) => `${e.name}:${e.count}`)).toEqual([':1206', 'News:3', 'Sports:1201', 'Kids:2']);
    expect(t.live.category.value).toBe(2);
    expect(t.at()).toBe('live · channels 601');
    expect(t.live.row(601)?.item.key).toBe('x:s1:live:2-600');
    expect(t.live.row(600)?.item.key).toBe('x:s1:live:2-599');
    // Chunks of the new catalog only.
    expect(t.engine.chunkCalls.slice(reads).every((c) => c.startsWith('s1|1|'))).toBe(true);
    expect(t.live.version.value).toBeGreaterThan(version);
    await t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.live.pending.value).toBe(0);
  });

  it('shows every channel when its category is gone, and finds the focused channel there', async () => {
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    t.live.focusRow(600);
    await flush();
    swapCatalog(t.engine, refreshedCatalog('Sport'));
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.category.value).toBe(0);
    // News (3), then Sport: the new channel, then the old 600 at 3 + 1 + 600.
    expect(t.at()).toBe('live · channels 604');
    expect(t.live.row(604)?.item.key).toBe('x:s1:live:2-600');
  });

  it('keeps every channel on show as it was', async () => {
    const t = await setup();
    t.live.focusRow(1203);
    await flush();
    expect(t.live.row(1203)?.item.key).toBe('x:s2:live:0-0');
    swapCatalog(t.engine, refreshedCatalog());
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · channels 1204');
    expect(t.live.row(1204)?.item.key).toBe('x:s2:live:0-0');
  });

  it('leaves the focus on its row when its channel is gone', async () => {
    const t = await setup();
    t.live.focusRow(1);
    await flush();
    const refreshed = refreshedCatalog();
    swapCatalog(t.engine, {
      catalog: refreshed.catalog,
      items: (src, catIdx, chunk) => refreshed.items(src, catIdx, chunk).map((i) => (i.key === 'x:s1:live:0-1' ? { ...i, key: 'x:s1:live:0-9' } : i)),
    });
    t.live.catalogChanged();
    await settleAll();
    expect(t.at()).toBe('live · channels 1');
    expect(t.live.row(1)?.item.key).toBe('x:s1:live:0-9');
  });

  it('leaves the focus on its row when its channel is gone, inside the shorter list', async () => {
    const t = await setup();
    t.live.focusRow(1204);
    await flush();
    swapCatalog(t.engine, refreshedCatalog('Sports', false));
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.rail.value[0]!.count).toBe(1204);
    expect(t.at()).toBe('live · channels 1203');
  });

  it('follows the channel the focus is on when the new list comes, unless the focus moves while its row is found', async () => {
    const answerChunks = (engine: FakeEngine): void => {
      engine.hold.delete('chunk');
      for (const held of engine.held.chunk!.splice(0)) {
        const [src, catIdx, chunk] = String(held.arg).split('|');
        held.resolve(engine.items(src!, Number(catIdx), Number(chunk)));
      }
    };
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    t.live.focusRow(600);
    await flush();
    swapCatalog(t.engine, refreshedCatalog());
    t.engine.hold.add('profile');
    t.live.catalogChanged();
    // Moved while the categories are read: the channel it is on when they come is followed.
    await t.press('DOWN');
    t.engine.hold.delete('profile');
    t.engine.held.profile!.splice(0).forEach((held) => held.resolve(t.engine.profileDoc));
    await settleAll();
    expect(t.at()).toBe('live · channels 602');
    expect(t.live.row(602)?.item.key).toBe('x:s1:live:2-601');

    const u = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    u.live.focusRow(600);
    await flush();
    swapCatalog(u.engine, refreshedCatalog());
    u.engine.hold.add('chunk');
    u.live.catalogChanged();
    await settleAll();
    // The new list is in and its row is being found: a move now wins.
    await u.press('UP');
    expect(u.at()).toBe('live · channels 599');
    answerChunks(u.engine);
    await settleAll();
    expect(u.at()).toBe('live · channels 599');
  });

  it('leaves a focus on the rail alone', async () => {
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    t.live.focusRow(600);
    await t.press('BACK');
    expect(t.at()).toBe('live · rail 2');
    swapCatalog(t.engine, refreshedCatalog());
    t.live.catalogChanged();
    await settleAll();
    expect(t.at()).toBe('live · rail 2');
    expect(t.live.category.value).toBe(2);
  });

  it('tells the player first, while the old rows can still be read, and once per refresh', async () => {
    const seen: (string | undefined)[] = [];
    let live: ReturnType<typeof createLive> | null = null;
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' }, listChanging: () => seen.push(live?.row(600)?.item.key) });
    live = t.live;
    t.live.focusRow(600);
    await flush();
    swapCatalog(t.engine, refreshedCatalog());
    t.engine.hold.add('profile');
    t.live.catalogChanged();
    t.live.catalogChanged();
    t.engine.hold.delete('profile');
    t.engine.held.profile!.splice(0).forEach((held) => held.resolve(t.engine.profileDoc));
    await settleAll();
    expect(seen).toEqual(['x:s1:live:2-600']);
    // The player's search waits for the new list.
    expect(await t.live.list.locate('x:s1:live:2-600', 600)).toBe(601);
  });

  it("makes the player's search wait for the new list", async () => {
    const t = await setup({ startCategory: { src: 's1', name: 'Sports' } });
    swapCatalog(t.engine, refreshedCatalog());
    t.engine.hold.add('profile');
    t.live.catalogChanged();
    const found = t.live.list.locate('x:s1:live:2-10', 10);
    await flush();
    t.engine.hold.delete('profile');
    t.engine.held.profile!.splice(0).forEach((held) => held.resolve(t.engine.profileDoc));
    expect(await found).toBe(11);
  });

  it('is empty when the refresh left no live channel', async () => {
    const t = await setup();
    t.engine.catalog = {};
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.status.value).toBe('empty');
    expect(t.live.rail.value).toEqual([]);
    expect(t.live.list.count()).toBe(0);
    expect(t.live.home.zone('channels')).toMatchObject({ count: 0 });
  });

  it('loads a screen that is still loading, or failed, the usual way', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = new FakeEngine();
    engine.hold.add('profile');
    const t = await setup({ engine, settle: false, startCategory: { src: 's1', name: 'Sports' } });
    t.live.catalogChanged();
    expect(t.live.status.value).toBe('loading');
    expect(engine.held.profile).toHaveLength(2);
    engine.hold.delete('profile');
    engine.held.profile!.splice(0).forEach((held) => held.resolve(engine.profileDoc));
    await settleAll();
    expect(t.live.status.value).toBe('ready');
    // The start's wish holds for the load that succeeds.
    expect(t.live.category.value).toBe(2);

    const failing = new FakeEngine();
    failing.failProfile = true;
    const f = await setup({ engine: failing });
    expect(f.live.status.value).toBe('failed');
    failing.failProfile = false;
    f.live.catalogChanged();
    expect(f.live.status.value).toBe('loading');
    await settleAll();
    expect(f.live.status.value).toBe('ready');
  });

  it('shows "Try again" when the new categories cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await setup();
    t.engine.failProfile = true;
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.status.value).toBe('failed');
    expect(t.at()).toBe('live · retry 0');
    expect(warn).toHaveBeenCalledWith('The live categories could not be read', expect.any(Error));
    // The player's search doesn't wait for ever.
    expect(await t.live.list.locate('x:s1:live:0-0', 0)).toBe(-1);
  });

  it('reads the rows on show again from the new catalog', async () => {
    const t = await setup();
    expect(t.live.row(0)?.item.name).toBe('Channel s1 0-0');
    const refreshed = refreshedCatalog();
    swapCatalog(t.engine, {
      catalog: refreshed.catalog,
      items: (src, catIdx, chunk) => refreshed.items(src, catIdx, chunk).map((i) => (src === 's1' && catIdx === 0 ? { ...i, name: `${i.name} (new)` } : i)),
    });
    t.live.catalogChanged();
    await settleAll();
    expect(t.at()).toBe('live · channels 0');
    expect(t.live.row(0)?.item.name).toBe('Channel s1 0-0 (new)');
  });

  it('reads only the window of a list that was empty', async () => {
    const engine = new FakeEngine();
    engine.catalog = {};
    const t = await setup({ engine });
    expect(t.live.status.value).toBe('empty');
    engine.catalog = CATEGORIES;
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.status.value).toBe('ready');
    expect(t.at()).toBe('live · channels 0');
    expect(engine.chunkCalls).toEqual(['s1|0|0', 's1|2|0']);
  });

  it('drops the failure of a refresh that a reload replaced', async () => {
    const t = await setup();
    t.engine.hold.add('profile');
    t.live.catalogChanged();
    t.live.reload();
    t.engine.hold.delete('profile');
    const [first, second] = t.engine.held.profile!.splice(0);
    second!.resolve(t.engine.profileDoc);
    await settleAll();
    first!.reject(new Error('no IndexedDB'));
    await settleAll();
    expect(t.live.status.value).toBe('ready');
  });

  it('drops the answer of a refresh that a reload or dispose replaced', async () => {
    const t = await setup();
    t.engine.hold.add('profile');
    t.live.catalogChanged();
    t.live.reload();
    expect(t.live.status.value).toBe('loading');
    t.engine.hold.delete('profile');
    const [first, second] = t.engine.held.profile!.splice(0);
    second!.resolve(t.engine.profileDoc);
    await settleAll();
    expect(t.live.status.value).toBe('ready');
    swapCatalog(t.engine, refreshedCatalog());
    first!.resolve(t.engine.profileDoc);
    await settleAll();
    // The old catalog's rail.
    expect(t.live.rail.value.map((e) => e.count)).toEqual([1205, 3, 1200, 2]);

    const d = await setup();
    d.engine.hold.add('profile');
    d.live.catalogChanged();
    d.live.dispose();
    swapCatalog(d.engine, refreshedCatalog());
    d.engine.held.profile!.splice(0).forEach((held) => held.resolve(d.engine.profileDoc));
    await settleAll();
    expect(d.live.rail.value.map((e) => e.count)).toEqual([1205, 3, 1200, 2]);
    d.live.catalogChanged();
    expect(d.engine.held.profile).toHaveLength(0);
  });

  it('keeps now/next it has (the channels keep their keys)', async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.live.guide('x:s1:live:0-0')?.now?.title).toBe('Now on x:s1:live:0-0');
    swapCatalog(t.engine, refreshedCatalog());
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.guide('x:s1:live:0-0')?.now?.title).toBe('Now on x:s1:live:0-0');
  });
});

describe('a guide refresh while the screen shows (RELAY step 22a)', () => {
  const WINDOW = Array.from({ length: CHANNELS_VISIBLE }, (_, i) => (i < 3 ? `x:s1:live:0-${i}` : `x:s1:live:2-${i - 3}`));

  it("asks now/next again for the rows on show once the window rests; each row keeps its answer until then", async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toEqual([WINDOW]);
    t.engine.hold.add('nowNext');
    t.live.guidesChanged();
    t.clock.advance(GUIDE_DELAY_MS - 1);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(1);
    t.clock.advance(1);
    await flush();
    expect(t.engine.nowNextCalls).toEqual([WINDOW, WINDOW]);
    expect(t.live.guide('x:s1:live:0-0')?.now?.title).toBe('Now on x:s1:live:0-0');
    const held = t.engine.held.nowNext!.splice(0)[0]!;
    held.resolve(WINDOW.map((key) => ({ key, epgSrc: 'g2', channel: key, method: 'id', now: programme(`New on ${key}`, 0, 1e9), next: null })));
    await flush();
    expect(t.live.guide('x:s1:live:0-0')?.now?.title).toBe('New on x:s1:live:0-0');
    // Fresh again: the next rest asks nothing.
    t.engine.hold.delete('nowNext');
    await t.press('DOWN');
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(2);
  });

  it('shows an answer asked before the swap, then asks again', async () => {
    const engine = new FakeEngine();
    engine.hold.add('nowNext');
    const t = await setup({ engine });
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(engine.nowNextCalls).toEqual([WINDOW]);
    t.live.guidesChanged();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    // Still on its way: not asked twice.
    expect(engine.nowNextCalls).toEqual([WINDOW]);
    engine.hold.delete('nowNext');
    engine.held.nowNext!.splice(0)[0]!.resolve(WINDOW.map((key) => ({ key, epgSrc: null, channel: null, method: null, now: programme('Old', 0, 1e9), next: null })));
    await flush();
    expect(t.live.guide(WINDOW[0]!)?.now?.title).toBe('Old');
    t.clock.advance(GUIDE_DELAY_MS - 1);
    await flush();
    expect(engine.nowNextCalls).toHaveLength(1);
    t.clock.advance(1);
    await flush();
    expect(engine.nowNextCalls).toEqual([WINDOW, WINDOW]);
    expect(t.live.guide(WINDOW[0]!)?.now?.title).toBe(`Now on ${WINDOW[0]!}`);
  });

  it("asks again for the player's channels too: the newest four", async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    const extra = ['x:s1:live:2-500', 'x:s1:live:2-501', 'x:s1:live:2-502', 'x:s1:live:2-503', 'x:s1:live:2-504'];
    for (const key of extra) t.live.list.askGuide(key);
    await flush();
    expect(t.engine.nowNextCalls.slice(1)).toEqual(extra.map((key) => [key]));
    // Asked again: the newest, not a fifth.
    t.live.list.askGuide(extra[3]!);
    t.live.guidesChanged();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls.at(-1)).toEqual([...WINDOW, extra[1], extra[2], extra[4], extra[3]]);
  });

  it("asks a channel of the player's once: not while on its way, not when fresh, not twice when on show", async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    t.engine.hold.add('nowNext');
    t.live.list.askGuide('x:s1:live:2-500');
    await t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    // Row 9 came into the window; the player's channel is still on its way.
    expect(t.engine.nowNextCalls.slice(1)).toEqual([['x:s1:live:2-500'], ['x:s1:live:2-6']]);
    t.engine.hold.delete('nowNext');
    for (const held of t.engine.held.nowNext!.splice(0)) held.resolve((held.arg as ContentKey[]).map((key) => ({ key, epgSrc: null, channel: null, method: null, now: programme('On', 0, 1e9), next: null })));
    await flush();
    await t.press('DOWN');
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls.slice(3)).toEqual([['x:s1:live:2-7']]);
    // A channel on show the player asked for (fresh, so not asked now) is asked once after a swap.
    const shown = t.live.row(10)!.item.key;
    t.live.list.askGuide(shown);
    t.live.guidesChanged();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    const last = t.engine.nowNextCalls.at(-1)!;
    expect(last.filter((key) => key === shown)).toEqual([shown]);
    expect(last.filter((key) => key === 'x:s1:live:2-500')).toEqual(['x:s1:live:2-500']);
  });

  it("keeps the player's channels fresh at the minute tick once their programme ended", async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    t.live.list.askGuide('x:s1:live:2-500');
    await flush();
    const calls = t.engine.nowNextCalls.length;
    // The fake's programmes end 5 minutes after the minute they were asked in.
    t.clock.advance(6 * MINUTE);
    await flush();
    expect(t.engine.nowNextCalls.slice(calls).some((keys) => keys.indexOf('x:s1:live:2-500') !== -1)).toBe(true);
  });

  it("asks again for a panel's answer that came from before the swap", async () => {
    const engine = new FakeEngine();
    engine.hold.add('focus');
    const key = 'x:s1:live:0-0';
    engine.focusAnswer = (channel) => ({ key: channel.key, epgSrc: null, channel: null, method: null, now: programme('Panel now', 0, 1e9), next: null, from: 'panel', cached: false });
    const t = await setup({ engine });
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    t.live.guidesChanged();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(engine.nowNextCalls).toEqual([WINDOW, WINDOW]);
    const focus = engine.held.focus!.splice(0)[0]!;
    focus.resolve(engine.focusAnswer(focus.arg as FocusedChannel));
    await flush();
    expect(t.live.guide(key)?.now?.title).toBe('Panel now');
    // The next minute tick asks for it again (it predates the new guide), and for nothing else.
    t.clock.advance(MINUTE);
    await flush();
    expect(engine.nowNextCalls.slice(2)).toEqual([[key]]);
  });

  it('asks nothing while the screen loads, failed, or after dispose', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = new FakeEngine();
    failing.failProfile = true;
    const f = await setup({ engine: failing });
    f.live.guidesChanged();
    f.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(failing.nowNextCalls).toEqual([]);
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    t.live.dispose();
    t.live.guidesChanged();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(1);
  });
});

describe("the header's Guide and Settings buttons (RELAY steps 22b2 and 23c)", () => {
  it('is reached with UP from the first row of the list or the rail; DOWN and Back go back there', async () => {
    const t = await setup();
    await t.press('DOWN', 'UP');
    expect(t.at()).toBe('live · channels 0');
    await t.press('UP');
    expect(t.at()).toBe('live · header 0');
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 0');
    await t.press('UP', 'BACK');
    expect(t.at()).toBe('live · channels 0');
    // From the rail, on the category it shows.
    await t.press('LEFT', 'DOWN', 'DOWN', 'OK', 'LEFT', 'UP', 'UP', 'UP');
    expect(t.at()).toBe('live · header 0');
    await t.press('DOWN');
    expect(t.at()).toBe('live · rail 0');
    await t.press('UP', 'BACK');
    expect(t.at()).toBe('live · rail 0');
    // Back from the rail still follows the platform.
    await t.press('BACK');
    expect(t.at()).toBe('exit · buttons 0');
  });

  it('goes back to the row the pointer left, in the zone it left', async () => {
    const t = await setup();
    await t.press('DOWN', 'DOWN', 'DOWN');
    t.live.nav.pointer(true);
    expect(t.live.home.hover('header', 0)).toBe(true);
    expect(t.at()).toBe('live · header 0');
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 3');
    await t.press('LEFT', 'DOWN');
    t.live.nav.pointer(true);
    t.live.home.hover('header', 0);
    await t.press('BACK');
    expect(t.at()).toBe('live · rail 1');
  });

  it('opens the settings on OK, and nothing else does', async () => {
    const openSettings = vi.fn();
    const t = await setup({ openSettings });
    await t.press('OK', 'LEFT', 'OK');
    expect(openSettings).not.toHaveBeenCalled();
    // "Guide" first, "Movies" (step 26a), "Series" (step 27a), "Home" (step 28b1), "Search" (step 28a), then "Settings" at the header's end.
    expect([HEADER_GUIDE, HEADER_MOVIES, HEADER_SERIES, HEADER_HOME, HEADER_SEARCH, HEADER_SETTINGS]).toEqual([0, 1, 2, 3, 4, 5]);
    await t.press('RIGHT', 'UP', 'OK');
    expect(t.at()).toBe('live · header 0');
    expect(openSettings).not.toHaveBeenCalled();
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 1');
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 2');
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 3');
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 4');
    expect(openSettings).not.toHaveBeenCalled();
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 5');
    expect(openSettings).toHaveBeenCalledTimes(1);
    // A screen pushed from the header and closed: DOWN goes back to the list.
    const pushed = await setup({ openSettings: () => pushed.live.nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 1 }] }) });
    await pushed.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(pushed.at()).toBe('settings · items 0');
    await pushed.press('BACK');
    expect(pushed.at()).toBe('live · header 5');
    await pushed.press('DOWN');
    expect(pushed.at()).toBe('live · channels 0');
    // Without a settings screen, OK there does nothing.
    const bare = await setup();
    await bare.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(bare.at()).toBe('live · header 5');
    // "Settings" is the header's end: no seventh button without a viewer switch (step 81c3).
    expect(bare.live.viewerSwitch).toBe(false);
    await bare.press('RIGHT');
    expect(bare.at()).toBe('live · header 5');
  });

  it('has "Who’s watching?" last in the header with a viewer switch, and OK on it switches (RELAY step 81c3)', async () => {
    const switchViewer = vi.fn();
    const openSettings = vi.fn();
    const viewer = signal({ name: 'Zed', place: 2, colour: 1 });
    const t = await setup({ switchViewer, openSettings, viewer });
    expect(HEADER_WHO).toBe(6);
    expect(t.live.viewerSwitch).toBe(true);
    // The viewer watching, for that button's circle (step 96u2).
    expect(t.live.viewer).toBe(viewer);
    await t.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 5');
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(switchViewer).not.toHaveBeenCalled();
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 6');
    expect(switchViewer).toHaveBeenCalledTimes(1);
    expect(openSettings).toHaveBeenCalledTimes(1);
    // The header's end: no further button.
    await t.press('RIGHT');
    expect(t.at()).toBe('live · header 6');
    // DOWN goes back to the list, as from the other buttons.
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 0');
  });

  it('has no "Settings" in a kids viewer’s header: "Who’s watching?" takes its place (RELAY step 81e2)', async () => {
    expect(whoAt(false)).toBe(HEADER_WHO);
    expect(whoAt(true)).toBe(HEADER_SETTINGS);
    const switchViewer = vi.fn();
    const openSettings = vi.fn();
    const t = await setup({ switchViewer, openSettings, kids: true });
    expect(t.live.kids).toBe(true);
    expect(t.live.viewerSwitch).toBe(true);
    // Search, then "Who's watching?" at the end: OK on it switches, and nothing opens Settings.
    await t.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 4');
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 5');
    expect(switchViewer).toHaveBeenCalledTimes(1);
    await t.press('RIGHT', 'OK');
    expect(t.at()).toBe('live · header 5');
    expect(switchViewer).toHaveBeenCalledTimes(2);
    expect(openSettings).not.toHaveBeenCalled();
    // An adult's header keeps both (`kids` false, as unset).
    const adult = await setup({ switchViewer, openSettings, kids: false });
    expect(adult.live.kids).toBe(false);
    await adult.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(openSettings).toHaveBeenCalledTimes(1);
    await adult.press('RIGHT');
    expect(adult.at()).toBe('live · header 6');
    expect((await setup()).live.kids).toBe(false);
  });

  it('opens the movies on OK on "Movies", whatever the list is doing (RELAY step 26a)', async () => {
    const openMovies = vi.fn();
    const openSettings = vi.fn();
    const openGuide = vi.fn();
    const t = await setup({ openMovies, openSettings, openGuide });
    await t.press('UP', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 1');
    expect(openMovies).toHaveBeenCalledTimes(1);
    expect(openSettings).not.toHaveBeenCalled();
    expect(openGuide).not.toHaveBeenCalled();
    // While the list still loads (the guide waits for it; the movies read their own data).
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openMovies, openGuide });
    loading.live.home.focus('header', HEADER_MOVIES);
    await loading.press('OK');
    expect(openMovies).toHaveBeenCalledTimes(2);
    loading.live.home.focus('header', HEADER_GUIDE);
    await loading.press('OK');
    expect(openGuide).not.toHaveBeenCalled();
  });

  it("opens the guide on the list's focused row from elsewhere, as the header's \"Guide\" does (Home's \"Guide\", step 96p1)", async () => {
    const openGuide = vi.fn();
    const t = await setup({ openGuide });
    await t.press('DOWN', 'DOWN');
    t.live.openGuide();
    expect(openGuide).toHaveBeenCalledTimes(1);
    expect(openGuide).toHaveBeenLastCalledWith(2);
    // While the list still loads: none.
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openGuide });
    loading.live.openGuide();
    expect(openGuide).toHaveBeenCalledTimes(1);
  });

  it('opens the series on OK on "Series", whatever the list is doing (RELAY step 27a)', async () => {
    const openMovies = vi.fn();
    const openSeries = vi.fn();
    const openSettings = vi.fn();
    const openGuide = vi.fn();
    const t = await setup({ openMovies, openSeries, openSettings, openGuide });
    await t.press('UP', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 2');
    expect(openSeries).toHaveBeenCalledTimes(1);
    expect(openMovies).not.toHaveBeenCalled();
    expect(openSettings).not.toHaveBeenCalled();
    expect(openGuide).not.toHaveBeenCalled();
    // "Movies" opens the movies alone.
    await t.press('LEFT', 'OK');
    expect(openMovies).toHaveBeenCalledTimes(1);
    expect(openSeries).toHaveBeenCalledTimes(1);
    // While the list still loads (the series read their own data, as the movies do).
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openSeries, openGuide });
    loading.live.home.focus('header', HEADER_SERIES);
    await loading.press('OK');
    expect(openSeries).toHaveBeenCalledTimes(2);
    expect(openGuide).not.toHaveBeenCalled();
    // Without a series screen, OK there does nothing.
    const bare = await setup();
    await bare.press('UP', 'RIGHT', 'RIGHT', 'OK');
    expect(bare.at()).toBe('live · header 2');
  });

  it('opens the search on OK on "Search", whatever the list is doing (RELAY step 28a)', async () => {
    const openSearch = vi.fn();
    const openSeries = vi.fn();
    const openSettings = vi.fn();
    const openGuide = vi.fn();
    const t = await setup({ openSearch, openSeries, openSettings, openGuide });
    await t.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 4');
    expect(openSearch).toHaveBeenCalledTimes(1);
    expect(openSeries).not.toHaveBeenCalled();
    expect(openSettings).not.toHaveBeenCalled();
    expect(openGuide).not.toHaveBeenCalled();
    // "Settings" opens the settings alone.
    await t.press('RIGHT', 'OK');
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(openSearch).toHaveBeenCalledTimes(1);
    // While the list still loads (the search reads its own data).
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openSearch, openGuide });
    loading.live.home.focus('header', HEADER_SEARCH);
    await loading.press('OK');
    expect(openSearch).toHaveBeenCalledTimes(2);
    expect(openGuide).not.toHaveBeenCalled();
    // Without a search screen, OK there does nothing.
    const bare = await setup();
    await bare.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(bare.at()).toBe('live · header 4');
  });

  it('opens Home on OK on "Home", whatever the list is doing (RELAY step 28b1)', async () => {
    const openHome = vi.fn();
    const openSearch = vi.fn();
    const openSeries = vi.fn();
    const openSettings = vi.fn();
    const openGuide = vi.fn();
    const t = await setup({ openHome, openSearch, openSeries, openSettings, openGuide });
    await t.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('live · header 3');
    expect(openHome).toHaveBeenCalledTimes(1);
    expect(openSeries).not.toHaveBeenCalled();
    expect(openSearch).not.toHaveBeenCalled();
    expect(openSettings).not.toHaveBeenCalled();
    expect(openGuide).not.toHaveBeenCalled();
    // "Series" before it and "Search" after it open their own screens alone.
    await t.press('LEFT', 'OK', 'RIGHT', 'RIGHT', 'OK');
    expect(openSeries).toHaveBeenCalledTimes(1);
    expect(openSearch).toHaveBeenCalledTimes(1);
    expect(openHome).toHaveBeenCalledTimes(1);
    // While the list still loads (Home reads its own data).
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openHome, openGuide });
    loading.live.home.focus('header', HEADER_HOME);
    await loading.press('OK');
    expect(openHome).toHaveBeenCalledTimes(2);
    expect(openGuide).not.toHaveBeenCalled();
    // A Home pushed from the header and closed: the header keeps "Home"; DOWN goes back to the list.
    const pushed = await setup({ openHome: () => pushed.live.nav.push({ id: 'home', zones: [{ kind: 'list', id: 'continue', axis: 'horizontal', count: 1 }] }) });
    await pushed.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(pushed.at()).toBe('home · continue 0');
    await pushed.press('BACK');
    expect(pushed.at()).toBe('live · header 3');
    await pushed.press('DOWN');
    expect(pushed.at()).toBe('live · channels 0');
    // Without Home, OK there does nothing.
    const bare = await setup();
    await bare.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(bare.at()).toBe('live · header 3');
  });

  it('says when the newest load is in (the guide waits on it after a catalog swap)', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await setup({ engine });
    let ready = 0;
    void t.live.list.ready().then(() => {
      ready += 1;
    });
    await flush();
    expect(ready).toBe(0);
    engine.held.profile!.shift()!.resolve(engine.profileDoc);
    await flush();
    expect(ready).toBe(1);
    expect(t.live.status.value).toBe('ready');
    // A catalog swap: settled once its categories are in.
    t.live.catalogChanged();
    void t.live.list.ready().then(() => {
      ready += 1;
    });
    await flush();
    expect(ready).toBe(1);
    engine.held.profile!.shift()!.resolve(engine.profileDoc);
    await flush();
    expect(ready).toBe(2);
  });

  it("opens the guide on OK on Guide, on the list's focused row, only while the list has channels", async () => {
    const openGuide = vi.fn();
    const openSettings = vi.fn();
    const t = await setup({ openGuide, openSettings });
    await t.press('UP', 'OK');
    expect(t.at()).toBe('live · header 0');
    expect(openGuide).toHaveBeenCalledWith(0);
    // From the rail: the row the list has focused.
    await t.press('DOWN', 'DOWN', 'DOWN', 'LEFT', 'UP', 'OK');
    expect(t.at()).toBe('live · header 0');
    expect(openGuide).toHaveBeenLastCalledWith(2);
    // A category's list: its own row.
    await t.press('DOWN', 'DOWN', 'DOWN', 'OK', 'DOWN', 'UP', 'UP', 'OK');
    expect(t.live.category.value).toBe(2);
    expect(openGuide).toHaveBeenLastCalledWith(0);
    expect(openGuide).toHaveBeenCalledTimes(3);
    expect(openSettings).not.toHaveBeenCalled();

    // Not while the screen loads, has failed, or has no channels.
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openGuide });
    await loading.press('UP', 'OK');
    expect(loading.at()).toBe('live · header 0');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = new FakeEngine();
    failing.failProfile = true;
    const failed = await setup({ engine: failing, openGuide });
    await failed.press('UP', 'OK');
    const none = new FakeEngine();
    none.catalog = {};
    const empty = await setup({ engine: none, openGuide });
    expect(empty.live.status.value).toBe('empty');
    await empty.press('UP', 'OK');
    expect(openGuide).toHaveBeenCalledTimes(3);
  });

  it("takes the colour keys (RELAY step 39b): green as the Guide key, blue the search, red the focused channel's favourites", async () => {
    const openGuide = vi.fn();
    const openSearch = vi.fn();
    const favourite = vi.fn();
    const t = await setup({ openGuide, openSearch, favourite });
    // Red on a channel: its item; the focus stays on the row.
    await t.press('DOWN', 'RED');
    expect(t.at()).toBe('live · channels 1');
    expect(favourite).toHaveBeenCalledTimes(1);
    expect(favourite.mock.calls[0]![0]).toBe(t.live.row(1)!.item);
    // Green: the guide on the list's row, as the Guide key.
    expect(t.live.nav.handle('GREEN')).toBe('screen');
    expect(openGuide).toHaveBeenLastCalledWith(1);
    // Blue: the search, from the list, the rail and the header; red in the rail or the header:
    // nothing, the key taken all the same.
    await t.press('BLUE', 'LEFT');
    expect(t.at()).toBe('live · rail 0');
    expect(t.live.nav.handle('RED')).toBe('screen');
    await t.press('BLUE', 'UP');
    expect(t.at()).toBe('live · header 0');
    expect(t.live.nav.handle('RED')).toBe('screen');
    await t.press('BLUE');
    expect(openSearch).toHaveBeenCalledTimes(3);
    expect(openSearch).toHaveBeenLastCalledWith({ kind: 'live' });
    expect(favourite).toHaveBeenCalledTimes(1);
    // Without the app's callbacks, the keys do nothing.
    const bare = await setup();
    await bare.press('RED', 'BLUE', 'GREEN', 'YELLOW');
    expect(bare.at()).toBe('live · channels 0');
  });

  it('opens the search on the channels and the category on show, by "Search" and by blue (step 92e)', async () => {
    const openSearch = vi.fn();
    const t = await setup({ openSearch });
    // "All channels": the kind alone.
    await t.press('BLUE');
    expect(openSearch).toHaveBeenLastCalledWith({ kind: 'live' });
    // News: its one part.
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(1);
    await t.press('BLUE');
    const news = { kind: 'live', category: { name: 'News', parts: [{ src: 's1', catIdx: 0 }] } };
    expect(openSearch).toHaveBeenLastCalledWith(news);
    t.live.home.focus('header', HEADER_SEARCH);
    await t.press('OK');
    expect(openSearch).toHaveBeenLastCalledWith(news);
    // The second source's Kids.
    t.live.home.focus('rail', 3);
    await t.press('OK', 'BLUE');
    expect(openSearch).toHaveBeenLastCalledWith({ kind: 'live', category: { name: 'Kids', parts: [{ src: 's2', catIdx: 0 }] } });
    expect(openSearch).toHaveBeenCalledTimes(4);
  });

  it('gives Search a provider’s category alone: every other rail entry, or none, is the kind (step 92e)', () => {
    const part = { src: 's1', catIdx: 4, chunks: [3], first: 10 };
    expect(searchFrom('live', { kind: 'category', name: 'Action', parts: [part, { ...part, src: 's2', catIdx: 0 }] })).toEqual({
      kind: 'live',
      category: { name: 'Action', parts: [{ src: 's1', catIdx: 4 }, { src: 's2', catIdx: 0 }] },
    });
    // A group the playlist didn't name: its name stays empty (the screen says "Other …").
    expect(searchFrom('movie', { kind: 'category', name: '', parts: [part] })).toEqual({ kind: 'movie', category: { name: '', parts: [{ src: 's1', catIdx: 4 }] } });
    for (const kind of ['all', 'list', 'recent', 'locked', 'continue', 'watched']) expect(searchFrom('series', { kind, name: 'x', parts: [part] })).toEqual({ kind: 'series' });
    expect(searchFrom('live', { kind: 'category', name: 'Empty', parts: [] })).toEqual({ kind: 'live' });
    expect(searchFrom('movie', undefined)).toEqual({ kind: 'movie' });
  });

  it('opens the phone remote on the yellow key from any zone (RELAY step 78a1), the focus staying where it was', async () => {
    const openRemote = vi.fn();
    const t = await setup({ openRemote });
    await t.press('DOWN');
    expect(t.live.nav.handle('YELLOW')).toBe('screen');
    expect(t.at()).toBe('live · channels 1');
    await t.press('LEFT', 'YELLOW');
    expect(t.at()).toBe('live · rail 0');
    await t.press('UP', 'YELLOW');
    expect(t.at()).toBe('live · header 0');
    expect(openRemote).toHaveBeenCalledTimes(3);
  });

  it("opens the guide on the Guide key from any zone, on the list's focused row, only while the list has channels (RELAY step 39a)", async () => {
    const openGuide = vi.fn();
    const t = await setup({ openGuide });
    await t.press('DOWN', 'GUIDE');
    expect(t.at()).toBe('live · channels 1');
    expect(openGuide).toHaveBeenLastCalledWith(1);
    // From the rail and the header: the list's row; the focus stays where it was.
    await t.press('DOWN', 'LEFT', 'GUIDE');
    expect(t.at()).toBe('live · rail 0');
    expect(openGuide).toHaveBeenLastCalledWith(2);
    await t.press('UP', 'RIGHT', 'GUIDE');
    expect(t.at()).toBe('live · header 1');
    expect(openGuide).toHaveBeenLastCalledWith(2);
    expect(openGuide).toHaveBeenCalledTimes(3);
    // Not while the screen loads or has no channels; the key is taken all the same.
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine, openGuide });
    expect(loading.live.nav.handle('GUIDE')).toBe('screen');
    const none = new FakeEngine();
    none.catalog = {};
    const empty = await setup({ engine: none, openGuide });
    expect(empty.live.nav.handle('GUIDE')).toBe('screen');
    expect(openGuide).toHaveBeenCalledTimes(3);
    // Without a guide, the key does nothing.
    const bare = await setup();
    await bare.press('GUIDE');
    expect(bare.at()).toBe('live · channels 0');
  });

  it('gives a stored channel’s place in the provider’s whole list, as the list numbers it (step 96p2: a search hit’s number)', async () => {
    const t = await setup();
    // News (3) first, the empty category counts nothing, Sports (1200) from 3, then the second source's Kids from 1203.
    expect(t.live.placeOf({ src: 's1', catIdx: 0, chunk: 0, slot: 2 })).toBe(2);
    expect(t.live.placeOf({ src: 's1', catIdx: 2, chunk: 1, slot: 5 })).toBe(508);
    expect(t.live.placeOf({ src: 's2', catIdx: 0, chunk: 0, slot: 1 })).toBe(1204);
    // The list's own numbers agree: Sports' first row is 4 (place 3), Kids' second is 1205.
    await t.press('LEFT', 'DOWN', 'DOWN', 'DOWN', 'OK');
    expect(t.rows()[1]).toBe('1205 Channel s2 0-1');
    // A category with no channels, or one the sources don't have: -1.
    expect(t.live.placeOf({ src: 's1', catIdx: 1, chunk: 0, slot: 0 })).toBe(-1);
    expect(t.live.placeOf({ src: 's9', catIdx: 0, chunk: 0, slot: 0 })).toBe(-1);
    // Nothing loaded yet: -1.
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const loading = await setup({ engine });
    expect(loading.live.placeOf({ src: 's1', catIdx: 0, chunk: 0, slot: 2 })).toBe(-1);
  });

  it('asks no short guide while it has the focus', async () => {
    const t = await setup();
    expect(t.engine.focusCalls.map((c) => c?.key ?? null)).toEqual(['x:s1:live:0-0']);
    await t.press('UP');
    expect(t.engine.focusCalls.map((c) => c?.key ?? null)).toEqual(['x:s1:live:0-0', null]);
    await t.press('DOWN');
    expect(t.engine.focusCalls.map((c) => c?.key ?? null)).toEqual(['x:s1:live:0-0', null, 'x:s1:live:0-0']);
  });

  it('is reached while the screen loads, and from "Try again"; DOWN stays while nothing is below', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await setup({ engine });
    expect(t.at()).toBe('live · channels -1');
    await t.press('UP');
    expect(t.at()).toBe('live · header 0');
    await t.press('DOWN');
    expect(t.at()).toBe('live · header 0');
    // Back with nothing below: the platform's (the exit dialog).
    await t.press('BACK');
    expect(t.at()).toBe('exit · buttons 0');

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = new FakeEngine();
    failing.failProfile = true;
    const f = await setup({ engine: failing });
    expect(f.at()).toBe('live · retry 0');
    await f.press('UP');
    expect(f.at()).toBe('live · header 0');
    await f.press('DOWN');
    expect(f.at()).toBe('live · retry 0');
  });
});

describe('a channel the search found (RELAY step 28a)', () => {
  const sports700 = { key: 'x:s1:live:2-700', src: 's1', catIdx: 2, chunk: 1, slot: 200 };

  it("shows the channel's category, focuses its row and plays it, under the screen on top", async () => {
    const play = vi.fn();
    const t = await setup({ play });
    t.live.nav.push({ id: 'search', zones: [{ kind: 'list', id: 'results', axis: 'vertical', count: 3 }] });
    expect(await t.live.playFound(sports700)).toBe(true);
    expect(t.live.category.value).toBe(2);
    expect(t.live.home.position('channels').index).toBe(700);
    expect(t.live.selected.value).toBe('x:s1:live:2-700');
    expect(play).toHaveBeenCalledWith(700);
    expect(t.at()).toBe('search · results 0');
    await t.press('BACK');
    expect(t.at()).toBe('live · channels 700');
    expect(t.live.row(700)?.item.key).toBe('x:s1:live:2-700');
    // The first category: its own entry, not "All channels" (which starts with it).
    expect(await t.live.playFound({ key: 'x:s1:live:0-2', src: 's1', catIdx: 0, chunk: 0, slot: 2 })).toBe(true);
    expect(t.live.category.value).toBe(1);
    expect(play).toHaveBeenLastCalledWith(2);
    // Another source's category with the same index: the source decides.
    expect(await t.live.playFound({ key: 'x:s2:live:0-1', src: 's2', catIdx: 0, chunk: 0, slot: 1 })).toBe(true);
    expect(t.live.category.value).toBe(3);
    expect(t.at()).toBe('live · channels 1');
    expect(play).toHaveBeenLastCalledWith(1);
  });

  it('hands a programme to the player with the row (step 68d2: a match\u2019s "Start over" over "My teams")', async () => {
    const play = vi.fn();
    const t = await setup({ play });
    const programme = { start: 100, end: 160, title: 'On air' };
    expect(await t.live.playFound(sports700, programme)).toBe(true);
    expect(play).toHaveBeenCalledWith(700, programme);
    expect(t.live.selected.value).toBe('x:s1:live:2-700');
    expect(t.live.home.position('channels').index).toBe(700);
    // Without one: the row alone, as the search plays it.
    expect(await t.live.playFound({ key: 'x:s1:live:0-2', src: 's1', catIdx: 0, chunk: 0, slot: 2 })).toBe(true);
    expect(play.mock.calls[1]).toEqual([2]);
    // A channel gone: nothing plays.
    expect(await t.live.playFound({ ...sports700, key: 'x:s1:live:2-9999' }, programme)).toBe(false);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("keeps the screen's own zone when it isn't the list: Back from the search lands on the header", async () => {
    const play = vi.fn();
    const t = await setup({ play });
    await t.press('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('live · header 4');
    t.live.nav.push({ id: 'search', zones: [{ kind: 'list', id: 'results', axis: 'vertical', count: 3 }] });
    expect(await t.live.playFound(sports700)).toBe(true);
    expect(play).toHaveBeenCalledWith(700);
    await t.press('BACK');
    expect(t.at()).toBe('live · header 4');
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 700');
    // A channel gone: the header keeps the focus all the same.
    t.live.home.focus('header', HEADER_SEARCH);
    t.live.nav.push({ id: 'search', zones: [{ kind: 'list', id: 'results', axis: 'vertical', count: 3 }] });
    expect(await t.live.playFound({ ...sports700, key: 'x:s1:live:2-9999' })).toBe(false);
    await t.press('BACK');
    expect(t.at()).toBe('live · header 4');
    // Back from a player over the search (its `closed` focuses the row it played): the same.
    t.live.nav.push({ id: 'search', zones: [{ kind: 'list', id: 'results', axis: 'vertical', count: 3 }] });
    t.live.focusRow(5);
    await t.press('BACK');
    expect(t.at()).toBe('live · header 4');
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 5');
    // On top, the row takes the focus (Back from a player or the guide opened from the list).
    t.live.home.focus('header', HEADER_SEARCH);
    t.live.focusRow(7);
    expect(t.at()).toBe('live · channels 7');
  });

  it("reads from the hit's chunk first, and finds a hit of an older catalog by its key", async () => {
    const play = vi.fn();
    const t = await setup({ play });
    t.engine.chunkCalls.length = 0;
    expect(await t.live.playFound({ key: 'x:s1:live:2-1100', src: 's1', catIdx: 2, chunk: 2, slot: 100 })).toBe(true);
    expect(play).toHaveBeenCalledWith(1100);
    expect(t.engine.chunkCalls).not.toContain('s1|2|1');
    // The place moved (an older catalog's hit), or its chunk is gone: the category is read for the key.
    expect(await t.live.playFound({ ...sports700, slot: 203 })).toBe(true);
    expect(await t.live.playFound({ ...sports700, chunk: 9, slot: 0 })).toBe(true);
    expect(play.mock.calls.map((c) => c[0])).toEqual([1100, 700, 700]);
  });

  it('plays nothing for a channel gone, a category gone, or a list that failed', async () => {
    const play = vi.fn();
    const t = await setup({ play });
    expect(await t.live.playFound({ ...sports700, key: 'x:s1:live:2-9999' })).toBe(false);
    expect(await t.live.playFound({ ...sports700, src: 's3' })).toBe(false);
    expect(await t.live.playFound({ ...sports700, catIdx: 1 })).toBe(false);
    expect(play).not.toHaveBeenCalled();
    const engine = new FakeEngine();
    engine.failProfile = true;
    const failed = await setup({ engine, play });
    expect(failed.live.status.value).toBe('failed');
    expect(await failed.live.playFound(sports700)).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it('waits for the load running now', async () => {
    const play = vi.fn();
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await setup({ engine, play });
    let played: boolean | null = null;
    void t.live.playFound(sports700).then((value) => {
      played = value;
    });
    await flush();
    expect(played).toBe(null);
    engine.held.profile!.shift()!.resolve(engine.profileDoc);
    await flush();
    await flush();
    expect(played).toBe(true);
    expect(play).toHaveBeenCalledWith(700);
  });
});

describe('a channel played before (RELAY step 28b2)', () => {
  const sports700 = 'x:s1:live:2-700';

  it('shows the category it played from, by name, focuses its row and plays it, under Home', async () => {
    const play = vi.fn();
    const t = await setup({ play });
    await t.press('UP', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('live · header 3');
    t.live.nav.push({ id: 'home', zones: [{ kind: 'list', id: 'channels', axis: 'horizontal', count: 3 }] });
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, sports700, 700)).toBe(true);
    expect(t.live.category.value).toBe(2);
    expect(t.live.home.position('channels').index).toBe(700);
    expect(t.live.selected.value).toBe(sports700);
    expect(play).toHaveBeenCalledWith(700);
    expect(t.at()).toBe('home · channels 0');
    // Under Home the header keeps the focus: Back from Home lands on "Home".
    await t.press('BACK');
    expect(t.at()).toBe('live · header 3');
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 700');
    // Another source's category: its own entry.
    expect(await t.live.playKept({ src: 's2', name: 'Kids' }, 'x:s2:live:0-1', 1)).toBe(true);
    expect(t.live.category.value).toBe(3);
    expect(play).toHaveBeenLastCalledWith(1);
  });

  it('finds its row from the one it had, by its key, when the list moved', async () => {
    const play = vi.fn();
    const t = await setup({ play });
    t.engine.chunkCalls.length = 0;
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, 'x:s1:live:2-1100', 1100)).toBe(true);
    expect(play).toHaveBeenCalledWith(1100);
    // Its row's chunk first: the chunk before it is never read.
    expect(t.engine.chunkCalls).not.toContain('s1|2|1');
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, sports700, 650)).toBe(true);
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, sports700, 5000)).toBe(true);
    expect(play.mock.calls.map((c) => c[0])).toEqual([1100, 700, 700]);
  });

  it('plays from "All channels" when it played from there, or when its category is gone', async () => {
    const play = vi.fn();
    const t = await setup({ play });
    await t.press('RIGHT');
    expect(await t.live.playKept(null, sports700, 703)).toBe(true);
    expect(t.live.category.value).toBe(0);
    expect(play).toHaveBeenLastCalledWith(703);
    expect(t.at()).toBe('live · channels 703');
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, sports700, 700)).toBe(true);
    expect(t.live.category.value).toBe(2);
    // Renamed: "All channels", the channel found there.
    expect(await t.live.playKept({ src: 's1', name: 'Sport' }, sports700, 700)).toBe(true);
    expect(t.live.category.value).toBe(0);
    expect(play).toHaveBeenLastCalledWith(703);
  });

  it('plays nothing for a channel gone from its entry, or a list that failed', async () => {
    const play = vi.fn();
    const t = await setup({ play });
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, 'x:s1:live:2-9999', 700)).toBe(false);
    // Its category on show, at its top.
    expect(t.live.category.value).toBe(2);
    expect(t.at()).toBe('live · channels 0');
    // Not in the category it played from any more: not looked for elsewhere.
    expect(await t.live.playKept({ src: 's1', name: 'News' }, sports700, 0)).toBe(false);
    expect(play).not.toHaveBeenCalled();
    const engine = new FakeEngine();
    engine.failProfile = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = await setup({ engine, play });
    expect(failed.live.status.value).toBe('failed');
    expect(await failed.live.playKept(null, sports700, 703)).toBe(false);
    expect(failed.at()).toBe('live · retry 0');
    expect(play).not.toHaveBeenCalled();
  });

  it('waits for the load running now', async () => {
    const play = vi.fn();
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await setup({ engine, play });
    let played: boolean | null = null;
    void t.live.playKept({ src: 's1', name: 'Sports' }, sports700, 700).then((value) => {
      played = value;
    });
    await flush();
    expect(played).toBe(null);
    engine.held.profile!.shift()!.resolve(engine.profileDoc);
    await flush();
    await flush();
    expect(played).toBe(true);
    expect(play).toHaveBeenCalledWith(700);
  });
});

describe('favourites lists and groups (RELAY step 35c)', () => {
  const SOURCES = [
    { src: 's1', categories: CATEGORIES.s1! },
    { src: 's2', categories: CATEGORIES.s2! },
  ];
  /** Sports 5, a channel the catalog doesn't have, Kids 1, News 2 (numbered 9 by the provider). */
  const MINE = { id: 'l1', name: 'Mine', keys: ['x:s1:live:2-5', 'x:s1:live:2-9999', 'x:s2:live:0-1', 'x:s1:live:0-2'] };
  const EMPTY = { id: 'l2', name: null, keys: [] };
  const profileWith = (extra: Record<string, unknown>): LoadedProfile => ({ doc: { v: 2, sources: [S1, S2], ...extra }, newer: false, migratedFrom: null });
  const listsEngine = (extra: Record<string, unknown> = { favouriteLists: [MINE, EMPTY] }): FakeEngine => {
    const engine = new FakeEngine();
    engine.profileDoc = profileWith(extra);
    return engine;
  };

  it('puts the lists after "All channels", the ordered groups first, and leaves hidden ones out of the rail and "All channels"', () => {
    const entries = railEntries(SOURCES, {
      lists: [MINE, EMPTY],
      hidden: [{ src: 's1', name: 'News' }],
      order: [
        { src: 's1', name: 'Gone' },
        { src: 's2', name: 'Kids' },
        { src: 's1', name: 'News' },
      ],
    });
    expect(entries.map((e) => [e.kind, e.name, e.count, e.allStart])).toEqual([
      ['all', '', 1202, 0],
      ['list', 'Mine', 4, 0],
      ['list', '', 0, 0],
      ['category', 'Kids', 2, 1203],
      ['category', 'Sports', 1200, 3],
    ]);
    // "All channels" in the rail's order; each part keeps its place in the provider's whole list (News counted).
    expect(entries[0]!.parts.map((p) => `${p.src}|${p.catIdx}|${p.first}`)).toEqual(['s2|0|1203', 's1|2|3']);
    expect(entries[1]!.list).toBe(MINE);
    expect(entries[2]!.parts).toEqual([]);
    // Nothing to show at all: no rail, whatever the lists hold.
    expect(railEntries([], { lists: [MINE], hidden: [], order: [] })).toEqual([]);
    // Every group hidden: "All channels" empty, the lists still there.
    const hiddenAll = railEntries(SOURCES, {
      lists: [EMPTY],
      hidden: [
        { src: 's1', name: 'News' },
        { src: 's1', name: 'Sports' },
        { src: 's2', name: 'Kids' },
      ],
      order: [],
    });
    expect(hiddenAll.map((e) => [e.kind, e.count])).toEqual([
      ['all', 0],
      ['list', 0],
    ]);
  });

  it("keeps the provider's order for a second group of the same name, and for groups the order doesn't name", () => {
    const twice = [{ src: 's1', categories: [info(0, 'News', [3]), info(1, 'Sports', [2]), info(2, 'News', [4])] }];
    const entries = railEntries(twice, { lists: [], hidden: [], order: [{ src: 's1', name: 'Sports' }, { src: 's1', name: 'News' }] });
    expect(entries.map((e) => `${e.name}|${e.allStart}`)).toEqual(['|0', 'Sports|3', 'News|0', 'News|5']);
    // A group of another source with that name isn't the ordered or the hidden one.
    const other = railEntries(SOURCES, { lists: [], hidden: [{ src: 's2', name: 'News' }], order: [{ src: 's2', name: 'Sports' }] });
    expect(other.map((e) => e.name)).toEqual(['', 'News', 'Sports', 'Kids']);
  });

  it('finds a list by its id, and a group only among the groups', () => {
    const named = { id: 'l3', name: 'Kids', keys: [] };
    const entries = railEntries(SOURCES, { lists: [MINE, EMPTY, named], hidden: [], order: [] });
    expect(findEntry(entries, { list: 'l2' })).toBe(2);
    expect(findEntry(entries, { list: 'l3' })).toBe(3);
    expect(findEntry(entries, { list: 'gone' })).toBe(-1);
    expect(findEntry(entries, { src: 's2', name: 'Kids' })).toBe(6);
    expect(findEntry(entries, { src: 's1', name: 'Mine' })).toBe(-1);
  });

  it("shows a list's channels read by key, numbered by their place in it, and reads no chunk for it", async () => {
    const play = vi.fn();
    const t = await setup({ engine: listsEngine(), play });
    expect(t.live.rail.value.map((e) => e.kind)).toEqual(['all', 'list', 'list', 'category', 'category', 'category']);
    expect(t.live.lists.value).toEqual([MINE, EMPTY]);
    const chunksBefore = t.engine.chunkCalls.length;
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(1);
    expect(t.engine.keyCalls).toEqual([{ keys: MINE.keys, kind: 'live', sources: ['s1', 's2'], limit: 4 }]);
    // The channel the catalog doesn't have leaves a gap; News 2 is 4 here, not the provider's 9.
    expect(t.rows()).toEqual(['1 Channel s1 2-5', '3 Channel s2 0-1', '4 Channel s1 0-2']);
    expect(t.live.list.count()).toBe(3);
    expect(t.engine.chunkCalls.length).toBe(chunksBefore);
    expect(t.live.shownCategory()).toEqual({ list: 'l1' });
    expect(await t.live.list.find(3)).toBe(1);
    expect(await t.live.list.find(4)).toBe(2);
    expect(await t.live.list.find(2)).toBe(-1);
    expect(await t.live.list.find(9)).toBe(-1);
    expect(await t.live.list.find(0)).toBe(-1);
    expect(await t.live.list.locate('x:s2:live:0-1', 0)).toBe(1);
    expect(await t.live.list.locate('x:s1:live:2-6', 0)).toBe(-1);
    expect(await t.live.list.load(2)).toEqual({ item: expect.objectContaining({ key: 'x:s1:live:0-2' }), number: 4 });
    expect(await t.live.list.load(3)).toBeNull();
    // OK plays its row; now/next is asked for its rows on show.
    await t.press('RIGHT', 'DOWN', 'OK');
    expect(play).toHaveBeenCalledWith(1);
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls[t.engine.nowNextCalls.length - 1]).toEqual(['x:s1:live:2-5', 'x:s2:live:0-1', 'x:s1:live:0-2']);
    // An empty list shows no row and asks nothing.
    await t.press('BACK', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(2);
    expect(t.engine.keyCalls.length).toBe(1);
    expect(t.live.list.count()).toBe(0);
    expect(t.live.status.value).toBe('ready');
  });

  it('reads a long list in batches of 100 keys, and finds rows once they are in', async () => {
    const keys: string[] = [];
    for (let n = 0; n < 250; n += 1) keys.push(`x:s1:live:2-${n}`);
    const t = await setup({ engine: listsEngine({ favouriteLists: [{ id: 'big', name: 'Big', keys }] }) });
    t.engine.hold.add('keys');
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.engine.keyCalls.map((r) => [r.keys.length, r.limit, r.keys[0]])).toEqual([
      [100, 100, 'x:s1:live:2-0'],
      [100, 100, 'x:s1:live:2-100'],
      [50, 50, 'x:s1:live:2-200'],
    ]);
    // Nothing until every batch is in.
    expect(t.live.list.count()).toBe(0);
    expect(t.live.pending.value).toBeGreaterThanOrEqual(3);
    const found = t.live.list.find(250);
    const loading = t.live.list.load(249);
    const version = t.live.version.value;
    for (const held of t.engine.held.keys!.splice(0)) {
      const req = held.arg as KeyItemsRequest;
      held.resolve(req.keys.map((key) => chunkItems('s1', 2, 0)[Number(key.split('-')[1])]!));
    }
    expect(await found).toBe(249);
    expect(await loading).toEqual({ item: expect.objectContaining({ key: 'x:s1:live:2-249' }), number: 250 });
    // The rows draw again once they are in.
    expect(t.live.version.value).toBeGreaterThan(version);
    expect(t.live.list.count()).toBe(250);
    expect((t.live.home.zone('channels') as { count: number }).count).toBe(250);
    expect(t.rows()[0]).toBe('1 Channel s1 2-0');
  });

  it('drops a list read, and a number search in it, when another entry shows before the answer', async () => {
    const t = await setup({ engine: listsEngine() });
    t.engine.hold.add('keys');
    await t.press('LEFT', 'DOWN', 'OK');
    const found = t.live.list.find(1);
    // Back to "All channels" before the list's channels come.
    await t.press('BACK', 'UP', 'OK');
    expect(t.live.category.value).toBe(0);
    for (const held of t.engine.held.keys!.splice(0)) held.resolve([item('s1', 2, 5)]);
    expect(await found).toBe(-1);
    await flush();
    expect(t.live.list.count()).toBe(1205);
    expect((t.live.home.zone('channels') as { count: number }).count).toBe(1205);
    expect(t.rows()[0]).toBe('7 Channel s1 0-0');
  });

  it('drops a number search in a list whose read is in, when a reload comes before it resumes', async () => {
    const t = await setup({ engine: listsEngine() });
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.list.count()).toBe(3);
    const late = t.live.list.find(3);
    t.live.reload();
    expect(await late).toBe(-1);
  });

  it("shows no rows, and finds none, when a list's channels can't be read", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = listsEngine();
    engine.failKeys = true;
    const t = await setup({ engine });
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.list.count()).toBe(0);
    expect(await t.live.list.find(1)).toBe(-1);
    expect(await t.live.list.load(0)).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it("numbers \"All channels\" and each group by the provider's whole list, with groups hidden and moved", async () => {
    const t = await setup({ engine: listsEngine({ hiddenGroups: [{ src: 's1', name: 'News' }], groupOrder: [{ src: 's2', name: 'Kids' }] }) });
    expect(t.live.rail.value.map((e) => e.name)).toEqual(['', 'Kids', 'Sports']);
    // Place 1002 (Sports' slot 999) is row 1001 here: its chunk is read first, and only it.
    const first = t.engine.chunkCalls.length;
    expect(await t.live.list.find(1003)).toBe(1001);
    expect(t.engine.chunkCalls.slice(first)).toEqual(['s1|2|1']);
    expect(t.rows().slice(0, 3)).toEqual(['1204 Channel s2 0-0', '1205 Channel s2 0-1', '4 Channel s1 2-0']);
    expect(await t.live.list.find(1205)).toBe(1);
    expect(await t.live.list.find(4)).toBe(2);
    expect(await t.live.list.find(1203)).toBe(1201);
    // News (hidden) holds places 1–3: no row has them. Its own numbers 7–9 are Sports' places too.
    expect(await t.live.list.find(1)).toBe(-1);
    expect(await t.live.list.find(3)).toBe(-1);
    expect(await t.live.list.find(8)).toBe(6);
    // The number entry starts at the chunk its place gives.
    const before = t.engine.chunkCalls.length;
    expect(await t.live.list.find(1101)).toBe(1099);
    expect(t.engine.chunkCalls.slice(before)).toEqual(['s1|2|2']);
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.rows()).toEqual(['1204 Channel s2 0-0', '1205 Channel s2 0-1']);
  });

  it('reads the lists again after an edit, on the entry on show, with the chunks kept', async () => {
    const changing = vi.fn();
    const t = await setup({ engine: listsEngine(), listChanging: changing });
    const chunks = t.engine.chunkCalls.length;
    // On "All channels": the chunks read stay (a catalog swap reads them again).
    t.engine.profileDoc = profileWith({ favouriteLists: [MINE, { id: 'l2', name: null, keys: ['x:s2:live:0-0'] }] });
    await t.live.listsChanged();
    await flush();
    expect(t.engine.chunkCalls.length).toBe(chunks);
    expect(changing).toHaveBeenCalledTimes(1);
    expect(t.live.rail.value[2]!.count).toBe(1);
    expect(t.live.lists.value[1]!.keys).toEqual(['x:s2:live:0-0']);
    // On a list: it is read again, by its id, wherever it moved.
    await t.press('LEFT', 'DOWN', 'DOWN', 'OK');
    expect(t.rows()).toEqual(['1 Channel s2 0-0']);
    t.engine.profileDoc = profileWith({ favouriteLists: [{ id: 'l2', name: 'Renamed', keys: ['x:s2:live:0-0', 'x:s2:live:0-1'] }, MINE] });
    await t.live.listsChanged();
    await flush();
    expect(t.live.category.value).toBe(1);
    expect(t.rows()).toEqual(['1 Channel s2 0-0', '2 Channel s2 0-1']);
    // Its list gone: "All channels".
    t.engine.profileDoc = profileWith({ favouriteLists: [MINE] });
    await t.live.listsChanged();
    await flush();
    expect(t.live.category.value).toBe(0);
    expect(t.live.lists.value).toEqual([MINE]);
  });

  it('reads the list on show again by key after a catalog swap', async () => {
    const t = await setup({ engine: listsEngine() });
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.engine.keyCalls.length).toBe(1);
    t.live.catalogChanged();
    await flush();
    expect(t.engine.keyCalls.length).toBe(2);
    expect(t.live.category.value).toBe(1);
    expect(t.live.list.count()).toBe(3);
  });

  it('starts on the list the last channel played from, and plays a kept channel from its list', async () => {
    const play = vi.fn();
    const t = await setup({ engine: listsEngine(), startCategory: { list: 'l1' }, play });
    expect(t.live.category.value).toBe(1);
    expect(t.rows()).toEqual(['1 Channel s1 2-5', '3 Channel s2 0-1', '4 Channel s1 0-2']);
    await t.press('BACK', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(5);
    expect(await t.live.playKept({ list: 'l1' }, 'x:s1:live:0-2', 0)).toBe(true);
    expect(t.live.category.value).toBe(1);
    expect(play).toHaveBeenLastCalledWith(2);
    // A list gone: "All channels".
    expect(await t.live.playKept({ list: 'gone' }, 'x:s2:live:0-1', 0)).toBe(true);
    expect(t.live.category.value).toBe(0);
    expect(play).toHaveBeenLastCalledWith(1204);
  });

  it('plays a channel the search found from its group with lists in the rail', async () => {
    const play = vi.fn();
    const t = await setup({ engine: listsEngine({ favouriteLists: [MINE], hiddenGroups: [{ src: 's1', name: 'News' }] }), play });
    expect(await t.live.playFound({ key: 'x:s1:live:2-700', src: 's1', catIdx: 2, chunk: 1, slot: 200 })).toBe(true);
    expect(t.live.category.value).toBe(2);
    expect(play).toHaveBeenLastCalledWith(700);
  });
});

describe('a channel of a hidden group (RELAY step 35d)', () => {
  const MINE = { id: 'l1', name: 'Mine', keys: ['x:s1:live:2-5', 'x:s1:live:0-2'] };
  const hiddenEngine = (hidden: { src: string; name: string }[]): FakeEngine => {
    const engine = new FakeEngine();
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2], favouriteLists: [MINE], hiddenGroups: hidden }, newer: false, migratedFrom: null };
    return engine;
  };
  /** A channel of s1's category `catIdx` as the search or Home gives it: in its group by name. */
  const of = (catIdx: number, n: number, group: string, chno: number | null = null): CatalogItem => ({ ...item('s1', catIdx, n, chno), group });

  it('finds every category with channels, by source and index, with its place in the provider’s whole list (steps 35d and 36b)', () => {
    const sources = [
      { src: 's1', categories: CATEGORIES.s1! },
      { src: 's2', categories: CATEGORIES.s2! },
    ];
    expect([...categoryParts(sources).entries()]).toEqual([
      ['s1|0', { src: 's1', catIdx: 0, chunks: [3], first: 0 }],
      ['s1|2', { src: 's1', catIdx: 2, chunks: [500, 500, 200], first: 3 }],
      ['s2|0', { src: 's2', catIdx: 0, chunks: [2], first: 1203 }],
    ]);
    expect(categoryKey('s2', 0)).toBe('s2|0');
    expect(categoryParts([]).size).toBe(0);
    // One without channels is never a part; a repeated name has its own.
    const twice = categoryParts([{ src: 's1', categories: [info(0, 'A', []), info(1, 'A', [4]), info(2, 'A', [5])] }]);
    expect([...twice.values()]).toEqual([
      { src: 's1', catIdx: 1, chunks: [4], first: 0 },
      { src: 's1', catIdx: 2, chunks: [5], first: 4 },
    ]);
  });

  it('plays a search hit there over the list on show, at its focused row, numbered by its place in the whole list', async () => {
    const play = vi.fn();
    const playOver = vi.fn();
    const t = await setup({ engine: hiddenEngine([{ src: 's1', name: 'Sports' }]), play, playOver });
    await t.press('RIGHT', 'DOWN', 'DOWN');
    expect(t.at()).toBe('live · channels 2');
    const found = of(2, 700, 'Sports');
    expect(await t.live.playFound({ key: found.key, src: 's1', catIdx: 2, chunk: 1, slot: 200, item: found })).toBe(true);
    expect(playOver).toHaveBeenCalledWith({ item: found, number: 704 }, 2);
    expect(play).not.toHaveBeenCalled();
    // The list on show stays as it was.
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · channels 2');
    // Its own number when the provider gives one; a chunk the category doesn't have counts from its top.
    const numbered = of(2, 3, 'Sports', 42);
    expect(await t.live.playFound({ key: numbered.key, src: 's1', catIdx: 2, chunk: 0, slot: 3, item: numbered })).toBe(true);
    expect(playOver).toHaveBeenLastCalledWith({ item: numbered, number: 42 }, 2);
    expect(await t.live.playFound({ key: found.key, src: 's1', catIdx: 2, chunk: 9, slot: 4, item: found })).toBe(true);
    expect(playOver).toHaveBeenLastCalledWith({ item: found, number: 8 }, 2);
    // A programme to start over (step 68d2): over the list it plays live (no catch-up there).
    expect(await t.live.playFound({ key: found.key, src: 's1', catIdx: 2, chunk: 1, slot: 200, item: found }, { start: 1, end: 2, title: 'x' })).toBe(true);
    expect(playOver).toHaveBeenLastCalledWith({ item: found, number: 704 }, 2);
    expect(play).not.toHaveBeenCalled();
  });

  it('plays nothing for a hit whose category is gone or not hidden, or without its item', async () => {
    const playOver = vi.fn();
    const t = await setup({ engine: hiddenEngine([{ src: 's1', name: 'Sports' }]), playOver });
    // Without the item, or with a group that isn't hidden (the category gone).
    expect(await t.live.playFound({ key: 'x:s1:live:2-1', src: 's1', catIdx: 2, chunk: 0, slot: 1 })).toBe(false);
    expect(await t.live.playFound({ key: 'x:s1:live:7-1', src: 's1', catIdx: 7, chunk: 0, slot: 1, item: of(7, 1, 'Weather') })).toBe(false);
    // Another source's group of that name isn't hidden.
    expect(await t.live.playFound({ key: 'x:s2:live:5-1', src: 's2', catIdx: 5, chunk: 0, slot: 1, item: { ...of(5, 1, 'Sports'), src: 's2' } })).toBe(false);
    expect(playOver).not.toHaveBeenCalled();
    // Without the app's `playOver`: nothing either.
    const bare = await setup({ engine: hiddenEngine([{ src: 's1', name: 'Sports' }]) });
    expect(await bare.live.playFound({ key: 'x:s1:live:2-1', src: 's1', catIdx: 2, chunk: 0, slot: 1, item: of(2, 1, 'Sports') })).toBe(false);
  });

  it('plays a recent channel there over the list with its kept number, unless a list holds it', async () => {
    const play = vi.fn();
    const playOver = vi.fn();
    const t = await setup({ engine: hiddenEngine([{ src: 's1', name: 'News' }]), play, playOver });
    const news = of(0, 2, 'News', 9);
    const kept = { item: news, number: 9 };
    expect(await t.live.playKept({ src: 's1', name: 'News' }, news.key, 2, kept)).toBe(true);
    expect(playOver).toHaveBeenCalledWith(kept, 0);
    expect(play).not.toHaveBeenCalled();
    expect(t.live.category.value).toBe(0);
    // Kept from "All channels": the same.
    const unnumbered = of(0, 2, 'News');
    expect(await t.live.playKept(null, unnumbered.key, 2, { item: unnumbered, number: 31 })).toBe(true);
    expect(playOver).toHaveBeenLastCalledWith({ item: unnumbered, number: 31 }, 0);
    // From a list that holds it: in the list.
    expect(await t.live.playKept({ list: 'l1' }, 'x:s1:live:0-2', 0, { item: unnumbered, number: 2 })).toBe(true);
    expect(t.live.category.value).toBe(1);
    expect(play).toHaveBeenLastCalledWith(1);
    expect(playOver).toHaveBeenCalledTimes(2);
    // A group that isn't hidden: as before (its channel found in its group).
    const kids = { ...item('s2', 0, 1), group: 'Kids' };
    expect(await t.live.playKept({ src: 's2', name: 'Kids' }, kids.key, 1, { item: kids, number: 4 })).toBe(true);
    expect(playOver).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledTimes(2);
    // Played over a list (the list it was kept with) that doesn't hold it, or one deleted since: over the list again.
    const over = of(0, 3, 'News');
    expect(await t.live.playKept({ list: 'l1' }, over.key, 0, { item: over, number: 4 })).toBe(true);
    // (At the list's focused row: the row the list played last.)
    expect(playOver).toHaveBeenLastCalledWith({ item: over, number: 4 }, 1);
    expect(await t.live.playKept({ list: 'gone' }, over.key, 0, { item: over, number: 4 })).toBe(true);
    expect(playOver).toHaveBeenCalledTimes(4);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('follows the hidden groups as the profile is read again', async () => {
    const playOver = vi.fn();
    const engine = hiddenEngine([]);
    const t = await setup({ engine, playOver });
    const news = of(0, 2, 'News', 9);
    // Not hidden: it plays from its group.
    expect(await t.live.playKept({ src: 's1', name: 'News' }, news.key, 2, { item: news, number: 9 })).toBe(true);
    expect(playOver).not.toHaveBeenCalled();
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2], hiddenGroups: [{ src: 's1', name: 'News' }] }, newer: false, migratedFrom: null };
    await t.live.listsChanged();
    expect(await t.live.playKept({ src: 's1', name: 'News' }, news.key, 2, { item: news, number: 9 })).toBe(true);
    expect(playOver).toHaveBeenCalledTimes(1);
  });
});

describe('channels the user changed (RELAY step 36b)', () => {
  /** A changed channel's entry as the profile keeps it (step 36a1). */
  const changed = (key: string, change: { hidden?: true; name?: string; number?: number }): Record<string, unknown> => ({
    key,
    src: key.split(':')[1],
    kind: 'live',
    normName: '',
    added: 1,
    missingSince: null,
    ...change,
  });
  /** Sports' places 1, 600 and 1,199 hidden (600 numbered 60), both of Kids'; Sports 2-3 renamed, 2-5 numbered 50. */
  const EDITS = [
    changed('x:s1:live:2-1', { hidden: true }),
    changed('x:s1:live:2-600', { hidden: true, number: 60 }),
    changed('x:s1:live:2-1199', { hidden: true }),
    changed('x:s2:live:0-0', { hidden: true }),
    changed('x:s2:live:0-1', { hidden: true }),
    changed('x:s1:live:2-3', { name: 'My Three' }),
    changed('x:s1:live:2-5', { number: 50 }),
  ];
  const parse = (key: string): { src: string; catIdx: number; n: number } => {
    const m = /^x:(\w+):live:(\d+)-(\d+)$/.exec(key)!;
    return { src: m[1]!, catIdx: Number(m[2]), n: Number(m[3]) };
  };

  /**
   * A data engine serving the profile's changes as the query worker does (step 36a2): hidden
   * channels out of the served chunks and in each category's `hidden`, the user's names and
   * numbers on every item, lists holding hidden channels too, and `numbered`.
   */
  function changedEngine(edits: readonly Record<string, unknown>[] = EDITS, extra: Record<string, unknown> = {}): FakeEngine {
    const engine = new FakeEngine();
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2], channelEdits: edits, ...extra }, newer: false, migratedFrom: null };
    const changes = () => channelEditsOf(engine.profileDoc!.doc);
    const shown = (item: CatalogItem): CatalogItem => {
      const mine = changes().find((e) => e.key === item.key);
      return mine === undefined ? item : { ...item, name: mine.name ?? item.name, chno: mine.number ?? item.chno };
    };
    const hiddenIn = (src: string, catIdx: number): number[] =>
      changes()
        .filter((e) => e.hidden === true && parse(e.key).src === src && parse(e.key).catIdx === catIdx)
        .map((e) => parse(e.key).n)
        .sort((a, b) => a - b);
    const stored = (key: string): CatalogItem | undefined => {
      const { src, catIdx, n } = parse(key);
      return chunkItems(src, catIdx, Math.floor(n / 500))[n % 500];
    };
    engine.categories = (src) =>
      Promise.resolve(
        (CATEGORIES[src] ?? []).map((c) => {
          const hidden = hiddenIn(src, c.catIdx);
          return hidden.length === 0 ? c : { ...c, hidden };
        }),
      );
    engine.items = (src, catIdx, chunk) => {
      const hidden = hiddenIn(src, catIdx);
      return chunkItems(src, catIdx, chunk)
        .filter((it) => hidden.indexOf(parse(it.key).n) === -1)
        .map(shown);
    };
    engine.itemsByKey = (req) => {
      const out: CatalogItem[] = [];
      for (const key of req.keys) {
        const it = stored(key);
        if (it !== undefined && req.sources.indexOf(it.src) !== -1) out.push(shown(it));
      }
      return Promise.resolve(out);
    };
    engine.numberedAnswer = (req) => {
      const mine = changes().find((e) => e.number === req.number && req.sources.indexOf(e.src) !== -1);
      const it = mine === undefined ? undefined : stored(mine.key);
      if (mine === undefined || it === undefined) return null;
      const { src, catIdx, n } = parse(mine.key);
      return { src, kind: 'live', gen: 1, catIdx, chunk: Math.floor(n / 500), slot: n % 500, item: shown(it), hidden: mine.hidden === true };
    };
    return engine;
  }

  it("leaves hidden channels out of the rail's counts, keeps their places, and leaves out a group with none shown", () => {
    const sources = [
      { src: 's1', categories: [info(0, 'News', [3]), info(1, '', []), { ...info(2, 'Sports', [500, 500, 200]), hidden: [1, 600, 1199] }] },
      { src: 's2', categories: [{ ...info(0, 'Kids', [2]), hidden: [0, 1] }, info(1, 'Films', [4])] },
    ];
    const entries = railEntries(sources);
    expect(entries.map((e) => `${e.name} ${e.count}`)).toEqual([' 1204', 'News 3', 'Sports 1197', 'Films 4']);
    expect(entries[2]!.parts).toEqual([{ src: 's1', catIdx: 2, chunks: [500, 500, 200], first: 3, hidden: [1, 600, 1199] }]);
    // (No field without hidden channels.)
    expect(Object.keys(entries[1]!.parts[0]!)).toEqual(['src', 'catIdx', 'chunks', 'first']);
    // Kids' places count: Films starts after them.
    expect(entries[3]!.parts[0]!.first).toBe(1205);
    expect(entries[3]!.allStart).toBe(1205);
    expect(entries[0]!.parts.map((p) => `${p.src}|${p.catIdx}`)).toEqual(['s1|0', 's1|2', 's2|1']);
    // Every category with channels is a part, Kids too.
    expect(categoryParts(sources).get('s2|0')).toEqual({ src: 's2', catIdx: 0, chunks: [2], first: 1203, hidden: [0, 1] });
  });

  it('shows the rows without the hidden channels, every other number where it was, and the names and numbers as served', async () => {
    const t = await setup({ engine: changedEngine() });
    expect(t.live.rail.value.map((e) => `${e.name} ${e.count}`)).toEqual([' 1200', 'News 3', 'Sports 1197']);
    expect(t.live.list.count()).toBe(1200);
    expect(t.rows()).toEqual([
      '7 Channel s1 0-0',
      '8 Channel s1 0-1',
      '9 Channel s1 0-2',
      '4 Channel s1 2-0',
      '6 Channel s1 2-2',
      '7 My Three',
      '8 Channel s1 2-4',
      '50 Channel s1 2-5',
      '10 Channel s1 2-6',
    ]);
    const shown = async (i: number): Promise<string | null> => {
      const row = await t.live.list.load(i);
      return row === null ? null : `${row.number} ${row.item.name}`;
    };
    // Around place 600 (hidden) and at the end (place 1,199 hidden).
    expect(await shown(601)).toBe('603 Channel s1 2-599');
    expect(await shown(602)).toBe('605 Channel s1 2-601');
    expect(await shown(1199)).toBe('1202 Channel s1 2-1198');
    expect(await shown(1200)).toBeNull();
    await t.press('LEFT', 'DOWN', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(2);
    expect(t.live.list.count()).toBe(1197);
    expect(t.rows().slice(0, 3)).toEqual(['4 Channel s1 2-0', '6 Channel s1 2-2', '7 My Three']);
  });

  it("finds the channel the user numbered first, then the provider's numbers; a renumbered or hidden one isn't found by its old number", async () => {
    const t = await setup({ engine: changedEngine() });
    // The user's 50 at its row, from where it is stored (its chunk is in: nothing read).
    const before = t.engine.chunkCalls.length;
    expect(await t.live.list.find(50)).toBe(7);
    expect(t.engine.chunkCalls.length).toBe(before);
    expect(t.engine.numberedCalls).toEqual([{ number: 50, sources: ['s1', 's2'] }]);
    // The provider's: 6 is place 5's. 9 is News 0-2's: 2-5, numbered 9 by its place, is 50 now.
    expect(await t.live.list.find(6)).toBe(4);
    expect(await t.live.list.find(9)).toBe(2);
    // Place 4 (old number 5) is hidden: no row has it.
    expect(await t.live.list.find(5)).toBe(-1);
    // The user's 60 is hidden: the channel itself, to play over the list.
    expect(await t.live.list.find(60)).toEqual({ item: expect.objectContaining({ key: 'x:s1:live:2-600', chno: 60 }), number: 60 });
    // In News: 50 isn't there, so the provider's 50 is looked for (none). A hidden one plays over any list.
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(1);
    expect(await t.live.list.find(50)).toBe(-1);
    expect(await t.live.list.find(8)).toBe(1);
    expect(await t.live.list.find(60)).toMatchObject({ number: 60 });
    expect(t.engine.numberedCalls.map((c) => c.number)).toEqual([50, 6, 9, 5, 60, 50, 8, 60]);
  });

  it("finds the user's number from an older catalog's address by the channel's key", async () => {
    const engine = changedEngine();
    const answer = engine.numberedAnswer;
    // The worker's address is a slot off (the catalog moved since): row 8 is 2-6.
    engine.numberedAnswer = (req) => {
      const found = answer(req);
      return found === null ? null : { ...found, slot: found.slot + 1 };
    };
    const t = await setup({ engine });
    expect(t.live.row(8)?.item.key).toBe('x:s1:live:2-6');
    expect(await t.live.list.find(50)).toBe(7);
  });

  it("finds the user's number before a provider's number that is the same", async () => {
    const t = await setup({ engine: changedEngine([changed('x:s1:live:2-5', { number: 8 })]) });
    // News 0-1 is the provider's 8; Sports 2-5 the user's.
    expect(t.rows()[1]).toBe('8 Channel s1 0-1');
    expect(t.rows()[8]).toBe('8 Channel s1 2-5');
    expect(await t.live.list.find(8)).toBe(8);
    // Not in the list on show: the provider's.
    await t.press('LEFT', 'DOWN', 'OK');
    expect(await t.live.list.find(8)).toBe(1);
  });

  it("looks for the provider's numbers when the lookup fails, and asks nothing in a favourites list or a list not ready", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await setup({ engine: changedEngine(EDITS, { favouriteLists: [{ id: 'l1', name: 'Mine', keys: ['x:s1:live:2-1', 'x:s1:live:0-0'] }] }) });
    t.engine.failNumbered = true;
    expect(await t.live.list.find(6)).toBe(4);
    // (The served 50 is a row's number all the same.)
    expect(await t.live.list.find(50)).toBe(7);
    expect(warn).toHaveBeenCalledWith('A channel number could not be looked up', expect.any(Error));
    // A favourites list numbers by its places; it holds a hidden channel too.
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(1);
    expect(t.rows()).toEqual(['1 Channel s1 2-1', '2 Channel s1 0-0']);
    const asked = t.engine.numberedCalls.length;
    expect(await t.live.list.find(2)).toBe(1);
    expect(t.engine.numberedCalls).toHaveLength(asked);
    // Before the list is in.
    const early = await setup({ engine: changedEngine(), settle: false });
    expect(await early.live.list.find(50)).toBe(-1);
    expect(early.engine.numberedCalls).toEqual([]);
  });

  it('drops a number lookup when the list reloads, or another entry shows, before its answer', async () => {
    const t = await setup({ engine: changedEngine() });
    t.engine.hold.add('numbered');
    const answer = t.engine.numberedAnswer({ number: 50, sources: ['s1', 's2'] });
    const found = t.live.list.find(50);
    await flush();
    expect(t.live.pending.value).toBe(1);
    // The new list is in (2-5 is its row 7 too) before the answer comes.
    t.live.reload();
    await flush();
    expect(t.live.status.value).toBe('ready');
    t.engine.held.numbered![0]!.resolve(answer);
    expect(await found).toBe(-1);
    // Sports shows (2-5 is its row 4) before the answer comes.
    const again = t.live.list.find(50);
    await flush();
    await t.press('LEFT', 'DOWN', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(2);
    t.engine.held.numbered![1]!.resolve(answer);
    expect(await again).toBe(-1);
  });

  it('plays a hidden channel the search found over the list, numbered by its own number or its place', async () => {
    const play = vi.fn();
    const playOver = vi.fn();
    const t = await setup({ engine: changedEngine(), play, playOver });
    await t.press('RIGHT', 'DOWN', 'DOWN');
    expect(t.at()).toBe('live · channels 2');
    const hit = (n: number, chno: number | null = null): CatalogItem => ({ ...item('s1', 2, n, chno), group: 'Sports' });
    const h1 = hit(1);
    expect(await t.live.playFound({ key: h1.key, src: 's1', catIdx: 2, chunk: 0, slot: 1, item: h1 })).toBe(true);
    expect(playOver).toHaveBeenCalledWith({ item: h1, number: 5 }, 2);
    // The user's number (the served item carries it).
    const h600 = hit(600, 60);
    expect(await t.live.playFound({ key: h600.key, src: 's1', catIdx: 2, chunk: 1, slot: 100, item: h600 })).toBe(true);
    expect(playOver).toHaveBeenLastCalledWith({ item: h600, number: 60 }, 2);
    // A group with every channel hidden (Kids) is out of the rail: the same.
    const kid = { ...item('s2', 0, 1), group: 'Kids' };
    expect(await t.live.playFound({ key: kid.key, src: 's2', catIdx: 0, chunk: 0, slot: 1, item: kid })).toBe(true);
    expect(playOver).toHaveBeenLastCalledWith({ item: kid, number: 1205 }, 2);
    expect(play).not.toHaveBeenCalled();
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · channels 2');
    // Without its item: nothing.
    expect(await t.live.playFound({ key: h1.key, src: 's1', catIdx: 2, chunk: 0, slot: 1 })).toBe(false);
    expect(playOver).toHaveBeenCalledTimes(3);
  });

  it('plays a channel the search found at its row among the shown ones, reading its own chunk first', async () => {
    const play = vi.fn();
    const t = await setup({ engine: changedEngine(), play });
    t.engine.chunkCalls.length = 0;
    // Sports 2-999: places 1 and 600 hidden before it, so row 997, the last of the second chunk served.
    expect(await t.live.playFound({ key: 'x:s1:live:2-999', src: 's1', catIdx: 2, chunk: 1, slot: 499 })).toBe(true);
    expect(t.live.category.value).toBe(2);
    expect(play).toHaveBeenCalledWith(997);
    expect(t.live.row(997)?.item.key).toBe('x:s1:live:2-999');
    // Its own chunk first (rows 499-997 now; the next one's first row is 998).
    expect(t.engine.chunkCalls[0]).toBe('s1|2|1');
    // An older catalog's address: found by its key.
    expect(await t.live.playFound({ key: 'x:s1:live:2-700', src: 's1', catIdx: 2, chunk: 9, slot: 0 })).toBe(true);
    expect(play).toHaveBeenLastCalledWith(698);
    // A channel the user renumbered (not hidden): in its group too.
    expect(await t.live.playFound({ key: 'x:s1:live:2-5', src: 's1', catIdx: 2, chunk: 0, slot: 5 })).toBe(true);
    expect(play).toHaveBeenLastCalledWith(4);
  });

  it('plays a recent channel the user hid over the list with its kept number, unless its list holds it', async () => {
    const play = vi.fn();
    const playOver = vi.fn();
    const t = await setup({ engine: changedEngine(EDITS, { favouriteLists: [{ id: 'l1', name: 'Mine', keys: ['x:s1:live:2-1'] }] }), play, playOver });
    const kept = { item: { ...item('s1', 2, 1), group: 'Sports' }, number: 5 };
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, kept.item.key, 1, kept)).toBe(true);
    expect(playOver).toHaveBeenCalledWith(kept, 0);
    expect(play).not.toHaveBeenCalled();
    // Kept from "All channels": the same.
    expect(await t.live.playKept(null, kept.item.key, 4, kept)).toBe(true);
    expect(playOver).toHaveBeenCalledTimes(2);
    // From its list, which holds it: there.
    expect(await t.live.playKept({ list: 'l1' }, kept.item.key, 0, kept)).toBe(true);
    expect(t.live.category.value).toBe(1);
    expect(play).toHaveBeenCalledWith(0);
    expect(playOver).toHaveBeenCalledTimes(2);
    // One the user didn't hide: in its group.
    const other = { item: { ...item('s1', 2, 2), group: 'Sports' }, number: 6 };
    expect(await t.live.playKept({ src: 's1', name: 'Sports' }, other.item.key, 1, other)).toBe(true);
    expect(t.live.category.value).toBe(3);
    expect(play).toHaveBeenLastCalledWith(1);
    expect(playOver).toHaveBeenCalledTimes(2);
    // Without the app's `playOver`: nothing (no row holds it).
    const bare = await setup({ engine: changedEngine() });
    expect(await bare.live.playKept(null, kept.item.key, 4, kept)).toBe(false);
  });

  it('reads everything again after an edit: the rows, the counts, and the focused channel at its new row', async () => {
    const changing = vi.fn();
    const engine = changedEngine();
    const t = await setup({ engine, listChanging: changing });
    await t.press('DOWN', 'DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('live · channels 4');
    expect(t.live.row(4)?.item.key).toBe('x:s1:live:2-2');
    const chunks = engine.chunkCalls.length;
    // 2-0 hidden too, 2-2 renamed.
    engine.profileDoc = {
      doc: { v: 2, sources: [S1, S2], channelEdits: [...EDITS, changed('x:s1:live:2-0', { hidden: true }), changed('x:s1:live:2-2', { name: 'Two' })] },
      newer: false,
      migratedFrom: null,
    };
    await t.live.channelsChanged();
    await flush();
    expect(changing).toHaveBeenCalledTimes(1);
    // The chunks read before are read again.
    expect(engine.chunkCalls.slice(chunks)).toEqual(expect.arrayContaining(['s1|0|0', 's1|2|0']));
    expect(t.live.rail.value.map((e) => e.count)).toEqual([1199, 3, 1196]);
    // The focused channel is a row up, with its new name; the numbers after the hidden ones stay.
    expect(t.at()).toBe('live · channels 3');
    expect(t.rows()).toEqual([
      '7 Channel s1 0-0',
      '8 Channel s1 0-1',
      '9 Channel s1 0-2',
      '6 Two',
      '7 My Three',
      '8 Channel s1 2-4',
      '50 Channel s1 2-5',
      '10 Channel s1 2-6',
      '11 Channel s1 2-7',
    ]);
  });
});

/** s1's Sports locked by the query worker (step 38b): adult, or locked by the user. */
function lockedCatalog(): Record<string, CategoryInfo[]> {
  return { s1: [info(0, 'News', [3]), info(1, '', []), { ...info(2, 'Sports', [500, 500, 200]), adult: true, locked: true }], s2: [info(0, 'Kids', [2])] };
}

describe('parental control on the rail (RELAY step 38b)', () => {
  const sources = (): { src: string; categories: CategoryInfo[] }[] => {
    const catalog = lockedCatalog();
    return [
      { src: 's1', categories: catalog.s1! },
      { src: 's2', categories: catalog.s2! },
    ];
  };

  it('leaves a locked group out while the session is locked, its places kept, and ends with "Locked groups"', () => {
    const entries = railEntries(sources(), undefined, { unlocked: false, entry: true });
    expect(entries.map((e) => [e.kind, e.name, e.count, e.allStart, e.opened, e.unlocked])).toEqual([
      ['all', '', 5, 0, undefined, undefined],
      ['category', 'News', 3, 0, undefined, undefined],
      // Kids keeps its numbers: Sports' 1,200 places still count.
      ['category', 'Kids', 2, 1203, undefined, undefined],
      ['locked', '', 0, 0, undefined, false],
    ]);
    expect(entries[0]!.parts.map((p) => `${p.src}|${p.catIdx}`)).toEqual(['s1|0', 's2|0']);
    expect(entries[3]!.parts).toEqual([]);
    // No entry when the kind has nothing locked; none either by default, which is a locked session.
    expect(railEntries(sources(), undefined, { unlocked: false, entry: false }).map((e) => e.kind)).toEqual(['all', 'category', 'category']);
    expect(railEntries(sources()).map((e) => e.name)).toEqual(['', 'News', 'Kids']);
  });

  it('shows a locked group in its place with an open lock once unlocked, and ends with "Lock again"', () => {
    const entries = railEntries(sources(), undefined, { unlocked: true, entry: true });
    expect(entries.map((e) => [e.kind, e.name, e.count, e.allStart, e.opened, e.unlocked])).toEqual([
      ['all', '', 1205, 0, undefined, undefined],
      ['category', 'News', 3, 0, undefined, undefined],
      ['category', 'Sports', 1200, 3, true, undefined],
      ['category', 'Kids', 2, 1203, undefined, undefined],
      ['locked', '', 0, 0, undefined, true],
    ]);
    expect(entries[0]!.parts.map((p) => `${p.src}|${p.catIdx}`)).toEqual(['s1|0', 's1|2', 's2|0']);
  });

  it("keeps a locked group's open lock when it carries its source's name, and leaves out a hidden one even unlocked", () => {
    const entries = railEntries(
      [
        { src: 's1', name: 'Home', categories: [{ ...info(0, 'Adults', [2]), locked: true }, info(1, 'News', [1])] },
        { src: 's2', name: 'Panel', categories: [info(0, 'Adults', [1])] },
      ],
      { lists: [], hidden: [{ src: 's1', name: 'News' }], order: [] },
      { unlocked: true, entry: true },
    );
    expect(entries.map((e) => [e.name, e.source, e.opened])).toEqual([
      ['', undefined, undefined],
      ['Adults', 'Home', true],
      ['Adults', 'Panel', undefined],
      ['', undefined, undefined],
    ]);
  });

  it('finds where the focus goes after an unlock or a relock (`lockFocus`)', () => {
    const unlocked = railEntries(sources(), undefined, { unlocked: true, entry: true });
    expect(lockFocus(unlocked, true)).toBe(2);
    const locked = railEntries(sources(), undefined, { unlocked: false, entry: true });
    expect(lockFocus(locked, false)).toBe(3);
    // Unlocked with no group that came back (a locked channel only): "Lock again".
    expect(lockFocus(locked, true)).toBe(3);
    expect(lockFocus(railEntries(sources(), undefined, { unlocked: false, entry: false }), false)).toBe(-1);
    expect(lockFocus([], true)).toBe(-1);
  });

  async function lockedSetup(state: LockState, lockEntry = vi.fn()) {
    const engine = new FakeEngine();
    engine.catalog = lockedCatalog();
    let now = state;
    engine.lockState = () => Promise.resolve(now);
    const t = await setup({ engine, lockEntry });
    return {
      ...t,
      lockEntry,
      set: (next: LockState): void => {
        now = next;
      },
    };
  }

  it('reads the session with the categories: out of sight while locked, OK on "Locked groups" asks the app', async () => {
    const t = await lockedSetup({ pin: true, unlocked: false, kinds: ['live'] });
    expect(t.live.rail.value.map((e) => [e.kind, e.name])).toEqual([
      ['all', ''],
      ['category', 'News'],
      ['category', 'Kids'],
      ['locked', ''],
    ]);
    expect(t.live.list.count()).toBe(5);
    await t.press('BACK', 'DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('live · rail 3');
    await t.press('OK');
    expect(t.lockEntry).toHaveBeenCalledTimes(1);
    // The list on show stays "All channels".
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · rail 3');
    // Kids' channels keep their numbers.
    await t.press('UP', 'OK');
    expect(t.rows()[0]).toBe('1204 Channel s2 0-0');
  });

  it('reads everything again after an unlock, its focus on the first group that came back; on "Locked groups" after a relock', async () => {
    const t = await lockedSetup({ pin: true, unlocked: false, kinds: ['live'] });
    await t.press('BACK', 'DOWN', 'DOWN', 'DOWN');
    t.set({ pin: true, unlocked: true, kinds: ['live'] });
    await t.live.lockChanged(true);
    await flush();
    expect(t.live.rail.value.map((e) => e.name)).toEqual(['', 'News', 'Sports', 'Kids', '']);
    expect(t.at()).toBe('live · rail 2');
    expect(t.live.list.count()).toBe(1205);
    // Sports shown, then locked again: the list falls back to "All channels", the focus to "Locked groups".
    await t.press('OK');
    expect(t.live.category.value).toBe(2);
    await t.press('BACK');
    t.set({ pin: true, unlocked: false, kinds: ['live'] });
    await t.live.lockChanged(false);
    await flush();
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · rail 3');
  });

  it('leaves the focus where it is after an unlock when it is in the list or under another screen', async () => {
    const t = await lockedSetup({ pin: true, unlocked: false, kinds: ['live'] });
    await t.press('DOWN');
    expect(t.at()).toBe('live · channels 1');
    t.set({ pin: true, unlocked: true, kinds: ['live'] });
    await t.live.lockChanged(true);
    await flush();
    expect(t.at()).toBe('live · channels 1');
    await t.press('BACK');
    t.live.nav.push({ id: 'movies', zones: [{ kind: 'list', id: 'rail', axis: 'vertical', count: 3 }] });
    t.set({ pin: true, unlocked: false, kinds: ['live'] });
    await t.live.lockChanged(false);
    await flush();
    t.live.nav.pop();
    await flush();
    expect(t.at()).toBe('live · rail 0');
  });

  it('shows "All channels" when a load lands on "Locked groups"', async () => {
    const engine = new FakeEngine();
    const t = await setup({ engine });
    await t.press('BACK', 'DOWN', 'DOWN', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(3);
    // The read fails, then "Try again" reads Sports locked: the fourth entry is "Locked groups" now.
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.failProfile = true;
    t.live.catalogChanged();
    await flush();
    expect(t.live.status.value).toBe('failed');
    engine.failProfile = false;
    engine.catalog = lockedCatalog();
    engine.lockState = () => Promise.resolve({ pin: false, unlocked: false, kinds: ['live'] });
    t.live.reload();
    await flush();
    expect(t.live.rail.value[3]!.kind).toBe('locked');
    expect(t.live.category.value).toBe(0);
    expect(t.live.list.count()).toBe(5);
  });

  it("keeps locked groups out with no entry when the session can't be read, or the engine has no locks", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = new FakeEngine();
    engine.catalog = lockedCatalog();
    engine.lockState = () => Promise.reject(new Error('worker gone'));
    const t = await setup({ engine });
    expect(t.live.rail.value.map((e) => e.name)).toEqual(['', 'News', 'Kids']);
    expect(warn).toHaveBeenCalled();
    const bare = new FakeEngine();
    bare.catalog = lockedCatalog();
    const u = await setup({ engine: bare });
    expect(u.live.rail.value.map((e) => e.name)).toEqual(['', 'News', 'Kids']);
    // Only another kind has something locked: no entry here.
    const movies = new FakeEngine();
    movies.catalog = lockedCatalog();
    movies.lockState = () => Promise.resolve({ pin: true, unlocked: false, kinds: ['movie'] });
    const v = await setup({ engine: movies });
    expect(v.live.rail.value.map((e) => e.kind)).toEqual(['all', 'category', 'category']);
  });
});

describe('the preview while browsing (RELAY step 67b)', () => {
  /** A live screen whose preview asks are recorded (`null`: it ends). */
  const previewed = async (options: Parameters<typeof setup>[0] = {}) => {
    const asked: (number | null)[] = [];
    const t = await setup({ ...options, preview: (index) => asked.push(index) });
    return { ...t, asked };
  };

  it("puts the box at the body's inline end, top-aligned with the list; mirrored in Arabic, lower under the storage line", () => {
    expect(previewBox(false, false)).toEqual({ x: 1184, y: 134, width: 640, height: 360 });
    expect(previewBox(true, false)).toEqual({ x: 96, y: 134, width: 640, height: 360 });
    expect(previewBox(false, true)).toEqual({ x: 1184, y: 170, width: 640, height: 360 });
    expect(previewBox(true, true)).toEqual({ x: 96, y: 170, width: 640, height: 360 });
    // The rail, the list (584 px) and the box fill the content box, 32 px apart; the box is 16:9.
    expect(LIVE.railWidth + LIVE.columnGap + 584 + LIVE.columnGap + LIVE.previewWidth).toBe(LIVE.width);
    expect(LIVE.previewWidth * 9).toBe(LIVE.previewHeight * 16);
  });

  it('plays the focused channel once the focus has rested on its row for PREVIEW_DELAY_MS', async () => {
    expect(PREVIEW_DELAY_MS).toBe(600);
    const t = await previewed();
    expect(t.at()).toBe('live · channels 0');
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(t.asked).toEqual([]);
    t.clock.advance(1);
    expect(t.asked).toEqual([0]);
    // Nothing more while it rests.
    t.clock.advance(10 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
  });

  it("never starts or ends a preview on a touch list's scroll; the wheel, which moves the focus, does (step 102d)", async () => {
    const engine = new FakeEngine();
    // Twelve categories of one chunk each: a scroll to the end goes past CHUNK_CACHE chunks.
    CATEGORIES.s3 = Array.from({ length: 12 }, (_v, i) => info(i, `C${i}`, [20]));
    engine.profileDoc = { doc: { v: 2, sources: [{ ...S1, id: 's3' }] }, newer: false, migratedFrom: null };
    try {
      const t = await previewed({ engine });
      t.clock.advance(PREVIEW_DELAY_MS);
      expect(t.asked).toEqual([0]);
      // Down through all twelve chunks (more than CHUNK_CACHE) and back, resting on each view.
      for (const top of [...Array.from({ length: 27 }, (_v, i) => i * 9), 120, 0]) {
        t.live.home.scrollTo('channels', top);
        await flush();
        t.clock.advance(2 * PREVIEW_DELAY_MS);
      }
      expect(engine.chunkCalls).toHaveLength(12);
      expect(t.asked).toEqual([0]);
      expect(t.at()).toBe('live · channels 0');
      expect(t.live.nav.wheel(3)).toBe(true);
      expect(t.at()).toBe('live · channels 3');
      expect(t.asked).toEqual([0, null]);
      t.clock.advance(PREVIEW_DELAY_MS);
      expect(t.asked).toEqual([0, null, 3]);
    } finally {
      delete CATEGORIES.s3;
    }
  });

  it('starts nothing for a move inside the wait: the wait starts again on the new row', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS - 100);
    await t.press('DOWN', 'DOWN');
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(t.asked).toEqual([]);
    t.clock.advance(1);
    expect(t.asked).toEqual([2]);
  });

  it('ends a preview as soon as the focus moves, and plays the next row after its own wait', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    await t.press('DOWN');
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(1);
    expect(t.asked).toEqual([0, null, 1]);
    // A page of the list: one end, one wait.
    await t.press('CH_DOWN', 'CH_DOWN');
    const row = t.live.nav.snapshot().index;
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 1, null, row]);
  });

  it('ends it on the rail, the header or any screen over the list, and waits again back on the list', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    await t.press('LEFT');
    expect(t.at()).toBe('live · rail 0');
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
    await t.press('RIGHT');
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 0]);
    await t.press('UP');
    expect(t.at()).toBe('live · header 0');
    expect(t.asked).toEqual([0, null, 0, null]);
    await t.press('DOWN');
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 0, null, 0]);
    // A screen over the list (the guide, Settings, a dialog, the PIN pad, the player), even one whose zone has the list's name.
    t.live.nav.push({ id: 'guide', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] });
    await flush();
    expect(t.asked).toEqual([0, null, 0, null, 0, null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 0, null, 0, null]);
    t.live.nav.pop();
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 0, null, 0, null, 0]);
  });

  it('ends nothing and starts no wait on the rail or the header when nothing previews', async () => {
    const t = await previewed();
    await t.press('LEFT', 'UP', 'DOWN', 'RIGHT');
    expect(t.asked).toEqual([]);
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
  });

  it('previews nothing while the list loads, has no channels or failed', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await previewed({ engine });
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([]);
    engine.held.profile![0]!.resolve(engine.profileDoc);
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    // A reload ("Try again") ends it with the list.
    engine.hold = new Set(['profile']);
    t.live.reload();
    await flush();
    expect(t.live.status.value).toBe('loading');
    expect(t.asked).toEqual([0, null]);

    const none = new FakeEngine();
    none.catalog = {};
    const empty = await previewed({ engine: none });
    expect(empty.live.status.value).toBe('empty');
    empty.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(empty.asked).toEqual([]);

    const broken = new FakeEngine();
    broken.failProfile = true;
    const failed = await previewed({ engine: broken });
    expect(failed.live.status.value).toBe('failed');
    failed.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(failed.asked).toEqual([]);
  });

  it('ends it when a refresh leaves no live channel under a favourites list on show', async () => {
    const engine = new FakeEngine();
    const mine = { id: 'l1', name: 'Mine', keys: ['x:s1:live:0-0', 'x:s1:live:0-1'] };
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2], favouriteLists: [mine] }, newer: false, migratedFrom: null };
    const t = await previewed({ engine });
    await t.press('LEFT', 'DOWN', 'OK');
    expect(t.at()).toBe('live · channels 0');
    expect(t.live.row(0)?.item.key).toBe('x:s1:live:0-0');
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    engine.catalog = {};
    t.live.catalogChanged();
    await settleAll();
    expect(t.live.status.value).toBe('empty');
    expect(t.asked).toEqual([0, null]);
  });

  it("waits for a row's chunk before the wait starts, and keeps the wait through new data on the same row", async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['chunk']);
    const t = await previewed({ engine });
    expect(t.live.row(0)).toBeNull();
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([]);
    const news = engine.held.chunk!.find((h) => h.arg === 's1|0|0')!;
    const sports = engine.held.chunk!.find((h) => h.arg === 's1|2|0')!;
    news.resolve(chunkItems('s1', 0, 0));
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS - 100);
    // Another chunk comes in the wait: the row is the same, the wait goes on.
    sports.resolve(chunkItems('s1', 2, 0));
    await flush();
    expect(t.asked).toEqual([]);
    t.clock.advance(100);
    expect(t.asked).toEqual([0]);
    // Focused again (a re-render, a click on it): nothing changes.
    t.live.home.focus('channels', 0);
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
  });

  it('ends it for a row whose chunk is still on its way', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    t.engine.hold = new Set(['chunk']);
    t.live.home.focus('channels', 700);
    await flush();
    expect(t.live.row(700)).toBeNull();
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
    for (const held of t.engine.held.chunk!.splice(0)) held.resolve(chunkItems('s1', 2, 1));
    await flush();
    expect(t.live.row(700)).not.toBeNull();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 700]);
  });

  it('keeps a preview whose channel a refresh moved to another row; ends one whose row has another channel now', async () => {
    const t = await previewed({ startCategory: { src: 's1', name: 'Sports' } });
    t.live.focusRow(600);
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([600]);
    swapCatalog(t.engine, refreshedCatalog());
    t.live.catalogChanged();
    await settleAll();
    expect(t.at()).toBe('live · channels 601');
    // Asked again at its new row (step 67c): the player compares the row's request with the preview's.
    expect(t.asked).toEqual([600, 601]);
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([600, 601]);

    const u = await previewed();
    u.live.focusRow(1);
    await flush();
    u.clock.advance(PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([1]);
    const refreshed = refreshedCatalog();
    swapCatalog(u.engine, {
      catalog: refreshed.catalog,
      items: (src, catIdx, chunk) => refreshed.items(src, catIdx, chunk).map((i) => (i.key === 'x:s1:live:0-1' ? { ...i, key: 'x:s1:live:0-9' } : i)),
    });
    u.live.catalogChanged();
    await settleAll();
    expect(u.at()).toBe('live · channels 1');
    expect(u.asked).toEqual([1, null]);
    u.clock.advance(PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([1, null, 1]);
  });

  it("plays the channel's row as it is when the wait ends: a refresh in the wait moved it", async () => {
    const t = await previewed({ startCategory: { src: 's1', name: 'Sports' } });
    t.live.focusRow(600);
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS - 100);
    swapCatalog(t.engine, refreshedCatalog());
    t.live.catalogChanged();
    await settleAll();
    expect(t.at()).toBe('live · channels 601');
    expect(t.asked).toEqual([]);
    t.clock.advance(100);
    expect(t.asked).toEqual([601]);
  });

  it('waits again after a reload that came while a refresh looked for the channel', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    t.engine.hold = new Set(['chunk']);
    t.live.catalogChanged();
    await settleAll();
    t.live.reload();
    await settleAll();
    expect(t.asked).toEqual([0, null]);
    t.engine.hold = new Set();
    for (const held of t.engine.held.chunk!.splice(0)) {
      const [src, catIdx, chunk] = String(held.arg).split('|');
      held.resolve(t.engine.items(src!, Number(catIdx), Number(chunk)));
    }
    await settleAll();
    expect(t.at()).toBe('live · channels 0');
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 0]);
  });

  it('ends a preview and its wait when the screen is disposed', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    t.live.dispose();
    expect(t.asked).toEqual([0, null]);

    const u = await previewed();
    u.clock.advance(PREVIEW_DELAY_MS - 1);
    u.live.dispose();
    expect(u.clock.pending()).toBe(0);
    u.clock.advance(PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([]);
  });

  it('sets no wait without a preview to play', async () => {
    const t = await setup();
    const timers = t.clock.pending();
    await t.press('DOWN');
    expect(t.clock.pending()).toBe(timers);
  });
});

describe("the preview's channels, Back from the player and what may preview (RELAY step 67c)", () => {
  /** A live screen whose preview asks are recorded (`null`: it ends). */
  const previewed = async (options: Parameters<typeof setup>[0] = {}) => {
    const asked: (number | null)[] = [];
    const t = await setup({ ...options, preview: (index) => asked.push(index) });
    return { ...t, asked };
  };
  /** A locked channel as the profile keeps it (step 38a: `ChannelEdit.locked`). */
  const lockedChannel = (key: string): Record<string, unknown> => ({ key, src: key.split(':')[1], kind: 'live', normName: '', added: 1, missingSince: null, locked: true });
  /**
   * An unlocked session's catalog (step 38b): s1 has News (3), Late (2, served adult) and Sports
   * (2, served locked); s2 has Kids (2). The items carry their group's name, as the query worker's
   * do. "All channels": News at rows 0–2, Late at 3–4, Sports at 5–6, Kids at 7–8.
   */
  const guardedEngine = (edits: Record<string, unknown>[] = []): FakeEngine => {
    const engine = new FakeEngine();
    engine.catalog = {
      s1: [info(0, 'News', [3]), { ...info(1, 'Late', [2]), adult: true }, { ...info(2, 'Sports', [2]), locked: true }],
      s2: [info(0, 'Kids', [2])],
    };
    engine.items = (src, catIdx, chunk) => {
      const cat = engine.catalog[src]!.find((c) => c.catIdx === catIdx)!;
      const out: CatalogItem[] = [];
      for (let n = 0; n < (cat.chunks[chunk] ?? 0); n += 1) out.push({ ...item(src, catIdx, chunk * 500 + n), group: cat.name });
      return out;
    };
    engine.lockState = () => Promise.resolve({ pin: true, unlocked: true, kinds: ['live'] });
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2], channelEdits: edits }, newer: false, migratedFrom: null };
    return engine;
  };

  it('never previews a radio channel: no wait on its row, and a preview ends on it', async () => {
    const engine = new FakeEngine();
    engine.items = (src, catIdx, chunk) => chunkItems(src, catIdx, chunk).map((i) => (i.key === 'x:s1:live:0-1' ? { ...i, radio: true } : i));
    const t = await previewed({ engine });
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    await t.press('DOWN');
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
    expect(t.live.mayPreview(t.live.row(1)!)).toBe(false);
    expect(t.live.mayPreview(t.live.row(0)!)).toBe(true);
    await t.press('DOWN');
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 2]);
  });

  it("never previews a channel of a group served adult or locked (an unlocked session's), nor one the user locked", async () => {
    const t = await previewed({ engine: guardedEngine([lockedChannel('x:s2:live:0-1')]) });
    expect(t.live.list.count()).toBe(9);
    const may = (): boolean[] => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => t.live.mayPreview(t.live.row(i)!));
    expect(may()).toEqual([true, true, true, false, false, false, false, true, false]);
    // Walking the list: a wait only on the rows that may preview.
    for (let i = 0; i < 8; i += 1) {
      t.clock.advance(PREVIEW_DELAY_MS);
      await t.press('DOWN');
    }
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 1, null, 2, null, 7, null]);
    // Another source's group of the same name isn't the locked one.
    expect(t.live.mayPreview({ item: { ...item('s2', 0, 0), group: 'Sports' }, number: 1 })).toBe(true);
    expect(t.live.mayPreview({ item: { ...item('s1', 0, 0), group: 'Sports' }, number: 1 })).toBe(false);
  });

  it('ends a preview when its channel becomes one that may not preview under the focus (the user locked it)', async () => {
    const engine = guardedEngine();
    const t = await previewed({ engine });
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    engine.profileDoc = { doc: { v: 2, sources: [S1, S2], channelEdits: [lockedChannel('x:s1:live:0-0')] }, newer: false, migratedFrom: null };
    t.live.channelsChanged();
    await settleAll();
    expect(t.at()).toBe('live · channels 0');
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
  });

  it('is on with no wait when Back kept the player\'s stream in the box: a move ends it at once', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    // OK: the player's screen over the list.
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    await flush();
    expect(t.asked).toEqual([0, null]);
    // Back on row 2 (the player zapped there), its stream kept in the box.
    t.live.nav.pop();
    t.live.focusRow(2, true);
    await flush();
    expect(t.at()).toBe('live · channels 2');
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
    await t.press('DOWN');
    expect(t.asked).toEqual([0, null, null]);
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, null, 3]);
  });

  it("ends the kept stream when the focus can't be on that row: under another screen, on a channel that may not preview", async () => {
    const t = await previewed();
    t.live.nav.push({ id: 'search', zones: [{ kind: 'list', id: 'results', axis: 'vertical', count: 3 }] });
    await flush();
    t.live.focusRow(2, true);
    await flush();
    expect(t.asked).toEqual([null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([null]);

    const engine = new FakeEngine();
    engine.items = (src, catIdx, chunk) => chunkItems(src, catIdx, chunk).map((i) => (i.key === 'x:s1:live:0-1' ? { ...i, radio: true } : i));
    const u = await previewed({ engine });
    u.live.focusRow(1, true);
    await flush();
    expect(u.asked).toEqual([null]);
    u.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([null]);

    // Without the stream kept: the wait as ever.
    const v = await previewed();
    v.live.focusRow(2);
    await flush();
    v.clock.advance(PREVIEW_DELAY_MS);
    expect(v.asked).toEqual([2]);
  });

  it('starts the focused channel\'s wait again when what may preview changed (the gate or the refusal lifted)', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    t.live.previewChanged();
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(1);
    expect(t.asked).toEqual([0, null, 0]);
    // On the rail: nothing to wait for.
    await t.press('LEFT');
    t.live.previewChanged();
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 0, null]);
  });

  it('asks the preview again at its row once a refresh found its channel there; not while it waits', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    swapCatalog(t.engine, refreshedCatalog());
    t.live.catalogChanged();
    await settleAll();
    expect(t.at()).toBe('live · channels 0');
    expect(t.asked).toEqual([0, 0]);

    const u = await previewed();
    u.clock.advance(PREVIEW_DELAY_MS - 1);
    swapCatalog(u.engine, refreshedCatalog());
    u.live.catalogChanged();
    await settleAll();
    expect(u.asked).toEqual([]);
    u.clock.advance(1);
    expect(u.asked).toEqual([0]);
  });
});

describe('the setting "Preview while browsing" (RELAY step 67c2)', () => {
  /** A live screen whose preview asks are recorded (`null`: it ends). */
  const previewed = async (options: Parameters<typeof setup>[0] = {}) => {
    const asked: (number | null)[] = [];
    const t = await setup({ ...options, preview: (index) => asked.push(index) });
    return { ...t, asked };
  };

  it('is on unless main says otherwise', async () => {
    const t = await previewed();
    expect(t.live.previews.value).toBe(true);
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
  });

  it('off from the start: no channel may preview, so no row waits and nothing plays', async () => {
    const t = await previewed({ previews: false });
    expect(t.live.previews.value).toBe(false);
    expect(t.live.mayPreview(t.live.row(0)!)).toBe(false);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    await t.press('DOWN');
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([]);
    // Back from the player with it off: the kept stream ends (main's `keep` asks `mayPreview` too).
    t.live.focusRow(2, true);
    await flush();
    expect(t.asked).toEqual([null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([null]);
  });

  it('turned off: a preview ends at once and no wait starts; on again: the focused channel\'s wait starts with no move', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    t.live.setPreviews(false);
    expect(t.live.previews.value).toBe(false);
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    await t.press('DOWN');
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
    expect(t.live.mayPreview(t.live.row(0)!)).toBe(false);
    t.live.setPreviews(true);
    expect(t.live.previews.value).toBe(true);
    expect(t.live.mayPreview(t.live.row(0)!)).toBe(true);
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(1);
    expect(t.asked).toEqual([0, null, 1]);
  });

  it('turned off within the wait: nothing plays; the same value again restarts nothing', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    t.live.setPreviews(false);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([]);
    t.live.setPreviews(false);
    expect(t.asked).toEqual([]);

    const u = await previewed();
    u.clock.advance(PREVIEW_DELAY_MS - 1);
    u.live.setPreviews(true);
    u.clock.advance(1);
    expect(u.asked).toEqual([0]);
    // On and playing: on again neither ends it nor asks it again.
    u.live.setPreviews(true);
    u.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([0]);
  });

  it('turned on under Settings: the wait starts once the list is back on show', async () => {
    const t = await previewed({ previews: false });
    t.live.nav.push({ id: 'player-settings', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 10 }] });
    await flush();
    t.live.setPreviews(true);
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([]);
    t.live.nav.pop();
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
  });
});

describe('the preview at scale (RELAY step 67d1)', () => {
  /** A seeded walk's next number below `n` (the same walk on every run; the generator's high bits: its low ones cycle). */
  const walker = (seed: number) => (n: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor(seed / 65536) % n;
  };

  it('asks only for the rows the focus rested on for the wait once read, each ended before the next: 300 keys over 1,205 channels, the reads coming in mid-rest', async () => {
    const engine = new FakeEngine();
    const asks: { readonly index: number | null; readonly at: number }[] = [];
    let now = (): number => 0;
    const t = await setup({ engine, preview: (index) => asks.push({ index, at: now() }) });
    now = t.clock.now;
    expect((t.live.home.zone('channels') as { count: number }).count).toBe(1205);
    const random = walker(20261129);
    // Gaps around the wait, its edges among them: mostly inside it (keys held or pressed fast), a quarter at or past it.
    const SHORT = [0, 30, 120, 250, 400, 550, PREVIEW_DELAY_MS - 1];
    const LONG = [PREVIEW_DELAY_MS, PREVIEW_DELAY_MS + 1, 900, 2500];
    const gap = (): number => (random(4) === 0 ? LONG[random(LONG.length)]! : SHORT[random(SHORT.length)]!);
    // From now on each chunk read waits, and comes in halfway through the next rest of 120 ms or
    // more (fast keys outrun the reads): new rows come in while the focus rests on one.
    engine.hold = new Set(['chunk']);
    /** Rests in which reads came in. */
    let readsIn = 0;
    const release = async (): Promise<void> => {
      const reads = engine.held.chunk!.splice(0);
      if (reads.length > 0) readsIn += 1;
      for (const read of reads) {
        const [src, cat, chunk] = (read.arg as string).split('|');
        read.resolve(engine.items(src!, Number(cat), Number(chunk)));
      }
      await flush();
    };
    /** Where the focus was, from when, and since when its row was read (the oracle's segments). */
    type Segment = { readonly path: string; readonly from: number; readAt: number | null };
    const rowOf = (path: string): number | null => {
      const m = /^live · channels (\d+)$/.exec(path);
      return m === null ? null : Number(m[1]);
    };
    const segmentAt = (path: string): Segment => {
      const row = rowOf(path);
      return { path, from: t.clock.now(), readAt: row !== null && t.live.row(row) !== null ? t.clock.now() : null };
    };
    const segments: Segment[] = [segmentAt(t.at())];
    /** A rest of `ms`: the reads asked so far come in halfway, unless it is shorter than a read. */
    const rest = async (ms: number): Promise<void> => {
      const half = Math.floor(ms / 2);
      t.clock.advance(half);
      if (ms >= 120) await release();
      const last = segments[segments.length - 1]!;
      const row = rowOf(last.path);
      if (last.readAt === null && row !== null && t.live.row(row) !== null) last.readAt = t.clock.now();
      t.clock.advance(ms - half);
    };
    const passed = new Set<string>();
    for (let k = 0; k < 300; k += 1) {
      await rest(gap());
      const here = t.at();
      // On the rail, back to the list (a rail move would change the category); on the header, back down.
      let key: Intent;
      if (here.indexOf('live · rail') === 0) key = 'RIGHT';
      else if (here.indexOf('live · header') === 0) key = 'DOWN';
      else {
        const roll = random(20);
        // Down the list on the whole, by rows and pages, so it crosses its chunks.
        key = roll < 7 ? 'DOWN' : roll < 9 ? 'UP' : roll < 15 ? 'CH_DOWN' : roll < 17 ? 'CH_UP' : 'LEFT';
      }
      await t.press(key);
      const path = t.at();
      passed.add(path);
      if (path !== segments[segments.length - 1]!.path) segments.push(segmentAt(path));
    }
    await rest(gap());
    const end = t.clock.now();

    // The oracle: a rest of the wait or longer on a channel row, from when its row is read, asks
    // for it at the wait's end; the move after it ends it.
    const expected: { index: number | null; at: number }[] = [];
    /** Rows the focus passed within the wait (or before they were read): none of them may ask. */
    let passedBy = 0;
    segments.forEach((segment, i) => {
      const until = i + 1 < segments.length ? segments[i + 1]!.from : end;
      const row = rowOf(segment.path);
      if (row === null) return;
      if (segment.readAt === null || until - segment.readAt < PREVIEW_DELAY_MS) {
        passedBy += 1;
        return;
      }
      expected.push({ index: row, at: segment.readAt + PREVIEW_DELAY_MS });
      if (i + 1 < segments.length) expected.push({ index: null, at: until });
    });
    expect(asks).toEqual(expected);
    // Each preview ended before the next one asked: never two rows in a row.
    for (let i = 1; i < asks.length; i += 1) expect(asks[i - 1]!.index === null || asks[i]!.index === null).toBe(true);
    // The walk went far and both ways: many rows passed within the wait, rests at or past it, and
    // a chunk read coming in during a rest (a landing on a row not read yet: the next test).
    expect([...passed].filter((p) => p.indexOf('live · channels') === 0).length).toBeGreaterThan(100);
    expect(passedBy).toBeGreaterThan(150);
    expect(asks.filter((a) => a.index !== null).length).toBeGreaterThan(30);
    expect(readsIn).toBeGreaterThan(0);
  });

  it("starts a row's wait only once its chunk is in, however long the read takes, and starts nothing for a row the focus left meanwhile", async () => {
    const engine = new FakeEngine();
    const asked: (number | null)[] = [];
    const t = await setup({ engine, preview: (index) => asked.push(index) });
    /** The reads held so far come in. */
    const release = async (): Promise<void> => {
      engine.hold = new Set();
      for (const read of engine.held.chunk!.splice(0)) {
        const [src, cat, chunk] = (read.arg as string).split('|');
        read.resolve(engine.items(src!, Number(cat), Number(chunk)));
      }
      await flush();
    };
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(asked).toEqual([0]);
    // The reads now wait: page jumps land on rows not read yet.
    engine.hold = new Set(['chunk']);
    for (let i = 0; i < 70; i += 1) await t.press('CH_DOWN');
    const far = t.live.nav.snapshot().index;
    expect(far).toBeGreaterThan(600);
    expect(t.live.row(far)).toBeNull();
    expect(asked).toEqual([0, null]);
    t.clock.advance(5 * PREVIEW_DELAY_MS);
    expect(asked).toEqual([0, null]);
    // Its chunk comes in: the wait starts then, and the row plays after it.
    await release();
    expect(t.live.row(far)).not.toBeNull();
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(asked).toEqual([0, null]);
    t.clock.advance(1);
    expect(asked).toEqual([0, null, far]);
    // New rows coming in while it plays (the player's list reads the last row, another source's) change nothing.
    engine.hold = new Set(['chunk']);
    void t.live.list.load(1204);
    await flush();
    expect(engine.held.chunk).toHaveLength(1);
    await release();
    t.clock.advance(2 * PREVIEW_DELAY_MS);
    expect(asked).toEqual([0, null, far]);

    // A row still being read when the focus leaves the list: its chunk coming in starts nothing.
    engine.hold = new Set(['chunk']);
    for (let i = 0; i < 45; i += 1) await t.press('CH_DOWN');
    const later = t.live.nav.snapshot().index;
    expect(later).toBeGreaterThan(1002);
    expect(t.live.row(later)).toBeNull();
    expect(asked).toEqual([0, null, far, null]);
    await t.press('LEFT');
    expect(t.at()).toBe('live · rail 0');
    await release();
    t.clock.advance(5 * PREVIEW_DELAY_MS);
    expect(asked).toEqual([0, null, far, null]);
    // Back on the list, on that row: it waits and plays.
    await t.press('RIGHT');
    expect(t.at()).toBe(`live · channels ${later}`);
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(asked).toEqual([0, null, far, null, later]);
  });
});

describe('a preview left resting (RELAY step 67d2)', () => {
  /** A live screen whose preview asks are recorded (`null`: it ends). */
  const previewed = async (options: Parameters<typeof setup>[0] = {}) => {
    const asked: (number | null)[] = [];
    const t = await setup({ ...options, preview: (index) => asked.push(index) });
    return { ...t, asked };
  };
  /** A key as the remote sends it: told as activity first, then handled. */
  const key = async (t: Awaited<ReturnType<typeof previewed>>, ...keys: Intent[]): Promise<void> => {
    for (const k of keys) {
      t.live.activity();
      t.live.nav.handle(k);
    }
    await flush();
  };

  it('the player ended it: the box is told, the reason shows, and no wait starts until a key', async () => {
    const t = await previewed();
    expect(t.live.previewRest.value).toBeNull();
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    t.live.restPreview('idle');
    expect(t.asked).toEqual([0, null]);
    expect(t.live.previewRest.value).toBe('idle');
    t.clock.advance(10 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
  });

  it("a key starts the focused channel's wait again, and the reason goes", async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    t.live.restPreview('sleep');
    expect(t.live.previewRest.value).toBe('sleep');
    await key(t, 'INFO');
    expect(t.live.previewRest.value).toBeNull();
    t.clock.advance(PREVIEW_DELAY_MS - 1);
    expect(t.asked).toEqual([0, null]);
    t.clock.advance(1);
    expect(t.asked).toEqual([0, null, 0]);
  });

  it("a key that moves starts the new row's wait; one to the rail starts none, and back on the list it waits", async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    t.live.restPreview('idle');
    await key(t, 'DOWN');
    t.clock.advance(PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null, 1]);

    const u = await previewed();
    u.clock.advance(PREVIEW_DELAY_MS);
    u.live.restPreview('idle');
    await key(u, 'LEFT');
    expect(u.at()).toBe('live · rail 0');
    expect(u.live.previewRest.value).toBeNull();
    u.clock.advance(10 * PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([0, null]);
    await key(u, 'RIGHT');
    u.clock.advance(PREVIEW_DELAY_MS);
    expect(u.asked).toEqual([0, null, 0]);
  });

  it('nothing but a key starts it again: new now/next, a catalog swap, what may preview changing', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    t.live.restPreview('idle');
    t.live.guidesChanged();
    await flush();
    t.live.catalogChanged();
    await flush();
    t.clock.advance(PREVIEW_DELAY_MS);
    await flush();
    t.live.previewChanged();
    t.clock.advance(10 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0, null]);
    expect(t.live.previewRest.value).toBe('idle');
  });

  it('a key while a preview plays, or with none ended, changes nothing', async () => {
    const t = await previewed();
    t.clock.advance(PREVIEW_DELAY_MS);
    t.live.activity();
    t.clock.advance(10 * PREVIEW_DELAY_MS);
    expect(t.asked).toEqual([0]);
    expect(t.live.previewRest.value).toBeNull();
  });
});

describe('"List density" (RELAY step 82c2)', () => {
  const visible = (t: { live: { home: { zone(id: string): unknown } } }): number => (t.live.home.zone('channels') as { visible: number }).visible;

  it('starts Compact with 15 rows in view: the zone, the rows read and their now/next', async () => {
    const t = await setup({ density: 'compact' });
    expect(t.live.density.value).toBe('compact');
    expect(visible(t)).toBe(15);
    expect(t.rows()).toHaveLength(15);
    expect(t.rows().every((r) => r !== '…')).toBe(true);
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(1);
    expect(t.engine.nowNextCalls[0]).toHaveLength(15);
    // Normal (absent) is 9.
    const normal = await setup();
    expect(normal.live.density.value).toBe('normal');
    expect(visible(normal)).toBe(CHANNELS_VISIBLE);
  });

  it('a change from Settings makes the zone again around the focused row, reads the rows now in view and asks their now/next', async () => {
    const t = await setup();
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls.map((keys) => keys.length)).toEqual([9]);
    await t.press(...Array.from({ length: 12 }, () => 'DOWN' as const));
    expect(t.at()).toBe('live · channels 12');
    expect(t.live.home.position('channels').top).toBe(4);
    // The moves' now/next asked: nothing waits when the density changes.
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    const before = t.engine.nowNextCalls.length;
    t.live.setDensity('compact');
    await flush();
    expect(t.live.density.value).toBe('compact');
    expect(visible(t)).toBe(15);
    // The focused row was in view: the window stays where it was, six rows longer.
    expect(t.at()).toBe('live · channels 12');
    expect(t.live.home.position('channels').top).toBe(4);
    expect(t.rows()).toHaveLength(15);
    expect(t.rows().every((r) => r !== '…')).toBe(true);
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(before + 1);
    expect(t.engine.nowNextCalls[before]).toContain(t.live.row(18)!.item.key);
    // Down to row 14, then Normal again: the window moves only as far as the focused row needs.
    await t.press('DOWN', 'DOWN');
    expect(t.live.home.position('channels').top).toBe(4);
    t.live.setDensity('normal');
    await flush();
    expect(visible(t)).toBe(CHANNELS_VISIBLE);
    expect(t.at()).toBe('live · channels 14');
    expect(t.live.home.position('channels').top).toBe(6);
    // The same value again changes nothing.
    const zone = t.live.home.zone('channels');
    t.live.setDensity('normal');
    expect(t.live.home.zone('channels')).toBe(zone);
  });

  it('with Larger text a compact window shows 12 rows: the focus scrolls by them', async () => {
    setRowScale(LARGE_TEXT_ROWS);
    try {
      const t = await setup({ density: 'compact' });
      await t.press(...Array.from({ length: 12 }, () => 'DOWN' as const));
      expect(t.at()).toBe('live · channels 12');
      expect(t.live.home.position('channels').top).toBe(1);
    } finally {
      setRowScale(1);
    }
  });
});

describe('the screen drawn on (RELAY step 102d3)', () => {
  /** A tall touch screen: 1744 px of body, 680 px of list beside the rail. */
  const TALL: Viewport = { width: 1200, height: 1920, safeX: 24, safeY: 48 };
  const visible = (t: { live: { home: { zone(id: string): unknown } } }, id = 'channels'): number => (t.live.home.zone(id) as { visible: number }).visible;

  it("gives the TV's sizes for its screen, and a tall screen's for its own", () => {
    expect(liveSizes(SCREEN)).toEqual({ body: LIVE_BODY, rail: RAIL_VISIBLE, channels: 9, compact: 15, gridColumns: 4, gridNarrowColumns: 2, gridRows: 5 });
    expect(RAIL_VISIBLE).toBe(12);
    // 1744 px: 18 rows of 88 + 8, 24 chips of 64 + 8, 30 compact rows under the storage line; 2 columns of tiles, 1 beside the preview (none fits), 10 rows.
    expect(liveSizes(TALL)).toEqual({ body: 1744, rail: 24, channels: 18, compact: 30, gridColumns: 2, gridNarrowColumns: 1, gridRows: 10 });
    expect(channelRows('compact', liveSizes(TALL)).visible).toBe(30);
    expect(channelShape('grid', 'normal', true, liveSizes(TALL))).toEqual({ grid: true, columns: 1, rows: 10 });
  });

  it('starts with the sizes of the screen it is given: the zones, the rows read and their now/next', async () => {
    const t = await setup({ screen: TALL });
    expect(t.live.sizes.value).toEqual(liveSizes(TALL));
    expect(visible(t)).toBe(18);
    expect(visible(t, 'rail')).toBe(24);
    expect(t.rows()).toHaveLength(18);
    expect(t.rows().every((r) => r !== '…')).toBe(true);
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls.map((keys) => keys.length)).toEqual([18]);
  });

  it('a new screen makes the rail and the list again around the focused row, reads the rows now in view and asks their now/next', async () => {
    const t = await setup();
    await t.press(...Array.from({ length: 12 }, () => 'DOWN' as const));
    expect(t.live.home.position('channels').top).toBe(4);
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    const before = t.engine.nowNextCalls.length;
    t.live.setScreen(TALL);
    await flush();
    expect(t.live.sizes.value).toEqual(liveSizes(TALL));
    expect(visible(t)).toBe(18);
    expect(visible(t, 'rail')).toBe(24);
    // The focus stays; the window, 9 rows longer, stays where it was.
    expect(t.at()).toBe('live · channels 12');
    expect(t.live.home.position('channels').top).toBe(4);
    expect(t.rows()).toHaveLength(18);
    expect(t.rows().every((r) => r !== '…')).toBe(true);
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls).toHaveLength(before + 1);
    expect(t.engine.nowNextCalls[before]).toContain(t.live.row(21)!.item.key);
    // Back on the TV's: 9 rows, the window as far as the focused row needs.
    await t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('live · channels 22');
    t.live.setScreen(SCREEN);
    expect(visible(t)).toBe(CHANNELS_VISIBLE);
    expect(visible(t, 'rail')).toBe(RAIL_VISIBLE);
    expect(t.at()).toBe('live · channels 22');
    expect(t.live.home.position('channels').top).toBe(14);
  });

  it("makes the grid again with the new screen's columns and rows", async () => {
    const t = await setup({ view: 'grid', previews: false });
    expect((t.live.home.zone('channels') as { columns: number }).columns).toBe(GRID_COLUMNS);
    t.live.setScreen(TALL);
    const zone = t.live.home.zone('channels') as { columns: number; visibleRows: number };
    expect(zone.columns).toBe(2);
    expect(zone.visibleRows).toBe(10);
  });
});

describe('"Channel logos" (RELAY step 82c3)', () => {
  /** Every channel with a logo of its own. */
  const withLogos = (): FakeEngine => {
    const engine = new FakeEngine();
    engine.items = (src, catIdx, chunk) => chunkItems(src, catIdx, chunk).map((i) => ({ ...i, logo: `http://img.test/${i.key}.png` }));
    return engine;
  };
  const logoOf = (t: { live: { row(i: number): LiveRow | null } }, i: number): string => t.live.row(i)!.item.logo!;
  /** The rows in view (0-8) whose logo the screen gives. */
  const drawn = (t: { live: { row(i: number): LiveRow | null; logo(url: string | null): string | undefined } }): number[] =>
    Array.from({ length: CHANNELS_VISIBLE }, (_, i) => i).filter((i) => t.live.logo(logoOf(t, i)) !== undefined);

  it('off by default: no row is given a logo, however long the window rests', async () => {
    const t = await setup({ engine: withLogos() });
    expect(t.live.logos.value).toBe('off');
    t.clock.advance(POSTER_TIERS.full.restMs * 4);
    await flush();
    expect(drawn(t)).toEqual([]);
    expect(t.live.logo(null)).toBeUndefined();
  });

  it('on at the start: once the window rests, the rows on show get theirs, the focused row first, six at a time', async () => {
    const t = await setup({ engine: withLogos(), logos: 'large' });
    expect(t.live.logos.value).toBe('large');
    // The rows are in, the window hasn't rested yet: empty plates.
    expect(drawn(t)).toEqual([]);
    t.clock.advance(POSTER_TIERS.full.restMs - 1);
    expect(drawn(t)).toEqual([]);
    const before = t.live.version.value;
    t.clock.advance(1);
    expect(drawn(t)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.live.logo(logoOf(t, 0))).toBe(logoOf(t, 0));
    // The rows draw again.
    expect(t.live.version.value).toBeGreaterThan(before);
    // One arrives (its row draws again): the next one in view starts.
    const loaded = t.live.version.value;
    t.live.logoLoaded(logoOf(t, 3));
    expect(t.live.version.value).toBeGreaterThan(loaded);
    expect(drawn(t)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // A channel without a logo is never given one.
    expect(t.live.logo(null)).toBeUndefined();
  });

  it('a key holds the logos still waiting: none starts while the keys go down, the new rows in view at the next rest', async () => {
    const t = await setup({ engine: withLogos(), logos: 'small' });
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(drawn(t)).toEqual([0, 1, 2, 3, 4, 5]);
    await t.press('DOWN', 'DOWN');
    // The six downloading go on; one that arrives starts nothing new while the keys go down.
    t.live.logoLoaded(logoOf(t, 0));
    expect(t.live.logo(logoOf(t, 6))).toBeUndefined();
    t.clock.advance(POSTER_TIERS.full.restMs - 1);
    expect(t.live.logo(logoOf(t, 6))).toBeUndefined();
    // The window rests: the focused row's and the others' in view (the one loaded draws at once).
    t.clock.advance(1);
    expect(t.live.logo(logoOf(t, 6))).toBe(logoOf(t, 6));
    expect(t.live.logo(logoOf(t, 0))).toBe(logoOf(t, 0));
  });

  it('the focused row comes first: a window resting on row 12 asks its logo before the rows above it', async () => {
    const t = await setup({ engine: withLogos(), logos: 'large', tier: () => 'low' });
    await t.press(...Array.from({ length: 12 }, () => 'DOWN' as const));
    expect(t.at()).toBe('live · channels 12');
    const top = t.live.home.position('channels').top;
    expect(top).toBe(4);
    // The low tier: a longer rest, two at a time.
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(t.live.logo(logoOf(t, 12))).toBeUndefined();
    t.clock.advance(POSTER_TIERS.low.restMs - POSTER_TIERS.full.restMs);
    const given = Array.from({ length: CHANNELS_VISIBLE }, (_, i) => top + i).filter((i) => t.live.logo(logoOf(t, i)) !== undefined);
    expect(given).toEqual([4, 12]);
  });

  it('a failed logo stays an empty plate; Off forgets them all and asks nothing; on again asks the rows at the next rest', async () => {
    const t = await setup({ engine: withLogos(), logos: 'large' });
    t.clock.advance(POSTER_TIERS.full.restMs);
    t.live.logoLoaded(logoOf(t, 0));
    t.live.logoFailed(logoOf(t, 1));
    expect(t.live.logo(logoOf(t, 1))).toBeUndefined();
    // A later rest doesn't ask it again.
    await t.press('DOWN');
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(t.live.logo(logoOf(t, 1))).toBeUndefined();
    expect(t.live.logo(logoOf(t, 0))).toBe(logoOf(t, 0));
    // Off: nothing given, nothing remembered, no rest asks.
    const before = t.live.version.value;
    t.live.setLogos('off');
    expect(t.live.logos.value).toBe('off');
    expect(t.live.version.value).toBeGreaterThan(before);
    expect(drawn(t)).toEqual([]);
    await t.press('DOWN');
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(drawn(t)).toEqual([]);
    // The same value again changes nothing.
    const off = t.live.version.value;
    t.live.setLogos('off');
    expect(t.live.version.value).toBe(off);
    // Small, from Settings: the boxes at once (the rows draw again), the logos once the window rests, the failed one asked again.
    t.live.setLogos('small');
    expect(t.live.version.value).toBeGreaterThan(off);
    expect(t.live.logo(logoOf(t, 2))).toBeUndefined();
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(t.live.logo(logoOf(t, 2))).toBe(logoOf(t, 2));
    expect(t.live.logo(logoOf(t, 1))).toBe(logoOf(t, 1));
  });

  it('closing the screen for good forgets the logos and stops a rest still waiting', async () => {
    const t = await setup({ engine: withLogos(), logos: 'large' });
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(drawn(t)).toHaveLength(6);
    await t.press('DOWN');
    t.live.dispose();
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(drawn(t)).toEqual([]);
  });
});

describe('"Channel view" (RELAY step 82d)', () => {
  const zone = (t: { live: { home: { zone(id: string): unknown } } }): Record<string, unknown> => t.live.home.zone('channels') as Record<string, unknown>;
  /** Every channel with a logo of its own. */
  const withLogos = (): FakeEngine => {
    const engine = new FakeEngine();
    engine.items = (src, catIdx, chunk) => chunkItems(src, catIdx, chunk).map((i) => ({ ...i, logo: `http://img.test/${i.key}.png` }));
    return engine;
  };
  const logoOf = (t: { live: { row(i: number): LiveRow | null } }, i: number): string => t.live.row(i)!.item.logo!;
  /** Of the first `n` channels, those whose logo the screen gives. */
  const drawn = (t: { live: { row(i: number): LiveRow | null; logo(url: string | null): string | undefined } }, n: number): number[] =>
    Array.from({ length: n }, (_, i) => i).filter((i) => t.live.logo(logoOf(t, i)) !== undefined);

  it('lays tiles out by the layout constants: 4 columns in the list\'s area, 2 beside the preview, 5 rows under the storage line', () => {
    expect([GRID_COLUMNS, GRID_NARROW_COLUMNS, GRID_ROWS, GRID_GAP]).toEqual([4, 2, 5, 24]);
    const across = (n: number): number => n * LAYOUT.tileWidth + (n - 1) * GRID_GAP;
    const area = LIVE.width - LIVE.railWidth - LIVE.columnGap;
    expect(across(GRID_COLUMNS)).toBeLessThanOrEqual(area);
    expect(across(GRID_COLUMNS + 1)).toBeGreaterThan(area);
    expect(across(GRID_NARROW_COLUMNS)).toBeLessThanOrEqual(area - LIVE.columnGap - LIVE.previewWidth);
    expect(across(GRID_NARROW_COLUMNS + 1)).toBeGreaterThan(area - LIVE.columnGap - LIVE.previewWidth);
    expect(listHeight(GRID_ROWS, LAYOUT.tileHeight, GRID_GAP)).toBeLessThanOrEqual(LIVE_BODY - LIVE.storageLine);
    expect(listHeight(GRID_ROWS + 1, LAYOUT.tileHeight, GRID_GAP)).toBeGreaterThan(LIVE_BODY - LIVE.storageLine);
    expect(channelShape('grid', 'compact', true)).toEqual({ grid: true, columns: 2, rows: 5 });
    expect(channelShape('grid', 'normal', false)).toEqual({ grid: true, columns: 4, rows: 5 });
    expect(channelShape('list', 'compact', true)).toEqual({ grid: false, columns: 1, rows: COMPACT_VISIBLE });
  });

  it('starts in the grid: a grid zone of 2 columns beside the preview (4 without it), 5 rows, now/next asked for every tile in view', async () => {
    const t = await setup({ view: 'grid' });
    expect(t.live.view.value).toBe('grid');
    expect(zone(t)).toMatchObject({ kind: 'grid', columns: 2, visibleRows: 5, neighbours: { start: 'rail', up: 'header' } });
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls[0]).toHaveLength(10);
    expect(t.engine.nowNextCalls[0]).toContain(t.live.row(9)!.item.key);
    const wide = await setup({ view: 'grid', previews: false });
    expect(zone(wide)).toMatchObject({ kind: 'grid', columns: 4, visibleRows: 5 });
    wide.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(wide.engine.nowNextCalls[0]).toHaveLength(20);
    // The list (absent) is a list.
    const list = await setup();
    expect(list.live.view.value).toBe('list');
    expect(zone(list)).toMatchObject({ kind: 'list', visible: CHANNELS_VISIBLE });
  });

  it('moves as a grid: along a row, down a row, from the first column to the rail and back, a window on CH_DOWN', async () => {
    const t = await setup({ view: 'grid', previews: false });
    expect(t.at()).toBe('live · channels 0');
    await t.press('RIGHT', 'RIGHT', 'DOWN');
    expect(t.at()).toBe('live · channels 6');
    await t.press('LEFT', 'LEFT');
    expect(t.at()).toBe('live · channels 4');
    await t.press('LEFT');
    expect(t.at()).toMatch(/^live · rail /);
    await t.press('RIGHT');
    expect(t.at()).toBe('live · channels 4');
    await t.press('CH_DOWN');
    expect(t.at()).toBe('live · channels 24');
    expect(t.live.home.position('channels').top).toBe(5);
    // The new window's rows read and their now/next asked: tiles 20-39.
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    const last = t.engine.nowNextCalls[t.engine.nowNextCalls.length - 1]!;
    expect(last).toContain(t.live.row(20)!.item.key);
    expect(last).toContain(t.live.row(39)!.item.key);
    expect(last).not.toContain(t.live.row(19)!.item.key);
  });

  it('a change from Settings makes the zone again around the focused channel; the preview\'s column changes the grid\'s columns', async () => {
    const t = await setup();
    await t.press(...Array.from({ length: 12 }, () => 'DOWN' as const));
    expect(t.at()).toBe('live · channels 12');
    t.live.setView('grid');
    await flush();
    expect(t.live.view.value).toBe('grid');
    expect(zone(t)).toMatchObject({ kind: 'grid', columns: 2, visibleRows: 5 });
    expect(t.at()).toBe('live · channels 12');
    const inView = (): boolean => {
      const top = t.live.home.position('channels').top * (zone(t)['columns'] as number);
      return top <= 12 && 12 < top + 5 * (zone(t)['columns'] as number);
    };
    expect(inView()).toBe(true);
    // Its tiles' now/next asked (no focus moved).
    t.clock.advance(GUIDE_DELAY_MS);
    await flush();
    expect(t.engine.nowNextCalls[t.engine.nowNextCalls.length - 1]).toContain(t.live.row(12)!.item.key);
    // "Preview while browsing" off: 4 columns, the focus kept.
    t.live.setPreviews(false);
    await flush();
    expect(zone(t)).toMatchObject({ kind: 'grid', columns: 4 });
    expect(t.at()).toBe('live · channels 12');
    expect(inView()).toBe(true);
    t.live.setPreviews(true);
    expect(zone(t)).toMatchObject({ kind: 'grid', columns: 2 });
    // The list again.
    t.live.setView('list');
    await flush();
    expect(zone(t)).toMatchObject({ kind: 'list', visible: CHANNELS_VISIBLE });
    expect(t.at()).toBe('live · channels 12');
    // The same value again changes nothing; in the list, the preview's column leaves the zone as it is.
    const same = t.live.home.zone('channels');
    t.live.setView('list');
    t.live.setPreviews(false);
    expect(t.live.home.zone('channels')).toBe(same);
  });

  it('asks the grid\'s logos with "Channel logos" Off, the focused tile first; the list with them off forgets them, the grid keeps them when they go off', async () => {
    const t = await setup({ engine: withLogos(), view: 'grid' });
    expect(t.live.logos.value).toBe('off');
    expect(drawn(t, 10)).toEqual([]);
    t.clock.advance(POSTER_TIERS.full.restMs);
    expect(drawn(t, 10)).toEqual([0, 1, 2, 3, 4, 5]);
    t.live.logoLoaded(logoOf(t, 0));
    expect(drawn(t, 10)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Logos on, then off again: the grid's stay.
    t.live.setLogos('small');
    t.live.setLogos('off');
    expect(drawn(t, 10)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // The list with its logos off forgets them, and no rest asks them again.
    t.live.setView('list');
    await flush();
    expect(drawn(t, 10)).toEqual([]);
    t.clock.advance(POSTER_TIERS.full.restMs * 2);
    expect(drawn(t, 10)).toEqual([]);
    // With logos on, the list keeps the grid's.
    const on = await setup({ engine: withLogos(), view: 'grid', logos: 'large' });
    on.clock.advance(POSTER_TIERS.full.restMs);
    on.live.setView('list');
    await flush();
    expect(drawn(on, 10)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('"Recently watched" (RELAY step 92b)', () => {
  /** A channel as the player memory keeps it, played with `number` from `category` (kept with the name it had: the rows show the worker's). */
  const kept = (src: string, catIdx: number, n: number, number: number, category: RailRef = null): LastChannel =>
    ({ item: { ...item(src, catIdx, n), name: 'As it was' }, number, category, index: n, started: 1 }) as LastChannel;
  // (Kept with 2, its place in a list: the row shows the provider's number, 8.)
  const news1 = kept('s1', 0, 1, 2, null);
  const sports700 = kept('s1', 2, 700, 701, { src: 's1', name: 'Sports' });
  const kids0 = kept('s2', 0, 0, 1204);
  const sports5 = kept('s1', 2, 5, 6, { src: 's1', name: 'Sports' });

  /** The player memory's channels, newest first: a new array after each change, as the memory gives. */
  function memory(start: LastChannel[]) {
    let channels: readonly LastChannel[] = start;
    return {
      recent: (): readonly LastChannel[] => channels,
      tuned(channel: LastChannel): void {
        channels = [channel].concat(channels.filter((c) => c.item.key !== channel.item.key));
      },
    };
  }

  const names = (t: { live: { rail: { value: readonly { kind: string; name: string; count: number }[] } } }): string[] =>
    t.live.rail.value.map((e) => `${e.kind} ${e.name} ${e.count}`.replace('  ', ' '));

  it('railEntries: first, before "All channels", while it holds a channel; none on a rail without channels', () => {
    const sources = [
      { src: 's1', categories: CATEGORIES.s1! },
      { src: 's2', categories: CATEGORIES.s2! },
    ];
    const lists = [{ id: 'l1', name: 'Mine', keys: ['x:s1:live:0-0'] }];
    expect(railEntries(sources, { lists, hidden: [], order: [] }, { unlocked: false, entry: true }, 3).map((e) => `${e.kind} ${e.count}`)).toEqual([
      'recent 3',
      'all 1205',
      'list 1',
      'category 3',
      'category 1200',
      'category 2',
      'locked 0',
    ]);
    expect(railEntries(sources, undefined, undefined, 0).map((e) => e.kind)).toEqual(['all', 'category', 'category', 'category']);
    expect(railEntries([{ src: 's1', categories: [info(0, 'Empty', [])] }], undefined, undefined, 3)).toEqual([]);
    // "All channels" after it; a ref that names nothing (or none) is "All channels".
    const rail = railEntries(sources, undefined, undefined, 2);
    expect(allEntry(rail)).toBe(1);
    expect(allEntry(railEntries(sources))).toBe(0);
    expect(allEntry([])).toBe(0);
    expect(entryOrAll(rail, null)).toBe(1);
    expect(entryOrAll(rail, { src: 's1', name: 'Gone' })).toBe(1);
    expect(entryOrAll(rail, { src: 's1', name: 'Sports' })).toBe(3);
  });

  it('lists the channels played last, newest first, each numbered by its provider or as it played; the start stays on "All channels"', async () => {
    const t = await setup({ channels: memory([sports700, news1, kids0]) });
    expect(names(t)).toEqual(['recent 3', 'all 1205', 'category News 3', 'category Sports 1200', 'category Kids 2']);
    // One read, in the memory's order, from the stored sources.
    expect(t.engine.keyCalls.map((c) => [c.keys, c.sources, c.limit])).toEqual([[['x:s1:live:2-700', 'x:s1:live:0-1', 'x:s2:live:0-0'], ['s1', 's2'], 3]]);
    expect(t.live.category.value).toBe(1);
    expect(t.live.list.count()).toBe(1205);
    await t.press('BACK');
    expect(t.at()).toBe('live · rail 1');
    await t.press('UP', 'OK');
    expect(t.live.category.value).toBe(0);
    expect(t.rows()).toEqual(['701 Channel s1 2-700', '8 Channel s1 0-1', '1204 Channel s2 0-0']);
    // Number entry finds its rows by those numbers.
    expect(await t.live.list.find(8)).toBe(1);
    expect(await t.live.list.find(2)).toBe(-1);
  });

  it('has no entry without the memory, with nothing played, or when nothing played is still there (a removed source, a channel gone)', async () => {
    const none = await setup();
    expect(none.live.rail.value[0]!.kind).toBe('all');
    expect(none.engine.keyCalls).toEqual([]);
    const empty = await setup({ channels: memory([]) });
    expect(names(empty)[0]).toBe('all 1205');
    expect(empty.engine.keyCalls).toEqual([]);
    // A removed source's channel isn't asked; one gone from its catalog isn't given.
    const gone = await setup({ channels: memory([kept('s9', 0, 1, 1), kept('s1', 0, 99, 99)]) });
    expect(gone.engine.keyCalls.map((c) => c.keys)).toEqual([['x:s1:live:0-99']]);
    expect(names(gone)[0]).toBe('all 1205');
    expect(gone.live.category.value).toBe(0);
    // A read that fails: no entry, and the list still loads.
    const engine = new FakeEngine();
    engine.failKeys = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = await setup({ engine, channels: memory([news1]) });
    expect(failed.live.status.value).toBe('ready');
    expect(names(failed)[0]).toBe('all 1205');
    expect(warn).toHaveBeenCalledWith('"Recently watched" could not be read', expect.any(Error));
  });

  it('starts on the last channel\'s category, past the entry; "All channels" when it is gone; "Locked groups" lists "All channels"', async () => {
    const t = await setup({ channels: memory([news1]), startCategory: { src: 's1', name: 'Sports' } });
    expect(t.live.category.value).toBe(3);
    const gone = await setup({ channels: memory([news1]), startCategory: { src: 's1', name: 'Gone' } });
    expect(gone.live.category.value).toBe(1);
    // A channel played before from "All channels": that entry, past "Recently watched".
    const play = vi.fn();
    const kept1 = await setup({ channels: memory([news1]), play });
    await kept1.press('BACK', 'UP', 'OK');
    expect(await kept1.live.playKept(null, 'x:s1:live:2-5', 0)).toBe(true);
    expect(kept1.live.category.value).toBe(1);
    expect(play).toHaveBeenLastCalledWith(8);
  });

  it('is read again once the screen is on top after the player, never while another screen is: the entry comes, the list on show stays', async () => {
    const kept1 = memory([]);
    const t = await setup({ channels: kept1 });
    expect(names(t)[0]).toBe('all 1205');
    await t.press('DOWN', 'DOWN');
    expect(t.at()).toBe('live · channels 2');
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    kept1.tuned(news1);
    await t.press('RIGHT');
    await flush();
    // Nothing while the player is on top.
    expect(t.engine.keyCalls).toEqual([]);
    t.live.nav.pop();
    await flush();
    expect(t.engine.keyCalls.map((c) => c.keys)).toEqual([['x:s1:live:0-1']]);
    expect(names(t)).toEqual(['recent 1', 'all 1205', 'category News 3', 'category Sports 1200', 'category Kids 2']);
    // "All channels" stays on show, the focus on its row; Back finds it on the rail.
    expect(t.live.category.value).toBe(1);
    expect(t.at()).toBe('live · channels 2');
    // The rail's remembered place moved with "All channels": LEFT finds it too, not the new entry.
    expect(t.live.nav.top.position('rail').index).toBe(1);
    await t.press('LEFT');
    expect(t.at()).toBe('live · rail 1');
    await t.press('RIGHT');
    expect(t.at()).toBe('live · channels 2');
    // Browsing reads nothing more while nothing played.
    await t.press('DOWN', 'UP', 'BACK');
    expect(t.at()).toBe('live · rail 1');
    expect(t.engine.keyCalls.length).toBe(1);
    // A second play: the same entry takes it first, the rail's focus stays on its entry.
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    kept1.tuned(sports700);
    t.live.nav.pop();
    await flush();
    expect(names(t)[0]).toBe('recent 2');
    expect(t.at()).toBe('live · rail 1');
    expect(t.engine.keyCalls.map((c) => c.keys)).toEqual([['x:s1:live:0-1'], ['x:s1:live:2-700', 'x:s1:live:0-1']]);
  });

  it('moves the rail\'s focus with its entry when the entry comes while the rail has the focus', async () => {
    const kept1 = memory([]);
    const t = await setup({ channels: kept1 });
    await t.press('BACK', 'DOWN', 'DOWN', 'OK');
    expect(t.live.category.value).toBe(2);
    await t.press('BACK');
    expect(t.at()).toBe('live · rail 2');
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    kept1.tuned(kids0);
    t.live.nav.pop();
    await flush();
    expect(t.at()).toBe('live · rail 3');
    expect(t.live.category.value).toBe(3);
    expect(t.live.rail.value[3]!.name).toBe('Sports');
  });

  it('on show: takes the new order after the player, the focus on its channel; stays on show through a catalog refresh', async () => {
    const kept1 = memory([sports700, news1, kids0]);
    const play = vi.fn();
    const t = await setup({ channels: kept1, play });
    await t.press('BACK', 'UP', 'OK', 'DOWN', 'DOWN');
    expect(t.at()).toBe('live · channels 2');
    await t.press('OK');
    expect(play).toHaveBeenLastCalledWith(2);
    // From "Recently watched" a channel is kept with its own group.
    const row = t.live.row(2)!;
    expect(t.live.shownCategory({ ...row.item, group: 'Kids' })).toEqual({ src: 's2', name: 'Kids' });
    expect(t.live.shownCategory()).toBeNull();
    // The player opens on it: the list doesn't move under it (a catalog refresh keeps the rows as read).
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    kept1.tuned(kids0);
    t.engine.catalog = { ...CATEGORIES };
    t.live.catalogChanged();
    await flush();
    expect(t.live.category.value).toBe(0);
    expect(t.rows()).toEqual(['701 Channel s1 2-700', '8 Channel s1 0-1', '1204 Channel s2 0-0']);
    // Back on top: the new order, the focus on the channel that played.
    t.live.nav.pop();
    await flush();
    expect(t.rows()).toEqual(['1204 Channel s2 0-0', '701 Channel s1 2-700', '8 Channel s1 0-1']);
    expect(t.at()).toBe('live · channels 0');
    // A fourth channel on top.
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    kept1.tuned(sports5);
    t.live.nav.pop();
    await flush();
    expect(names(t)[0]).toBe('recent 4');
    expect(t.rows()).toEqual(['6 Channel s1 2-5', '1204 Channel s2 0-0', '701 Channel s1 2-700', '8 Channel s1 0-1']);
    expect(t.at()).toBe('live · channels 1');
    // A catalog refresh on top: still "Recently watched".
    t.live.catalogChanged();
    await flush();
    expect(t.live.category.value).toBe(0);
    expect(t.live.list.count()).toBe(4);
  });

  it('leaves a locked channel out while the session is locked (the worker gives none), and takes it in after an unlock', async () => {
    const engine = new FakeEngine();
    engine.catalog = lockedCatalog();
    let unlocked = false;
    engine.lockState = () => Promise.resolve({ pin: true, unlocked, kinds: ['live'] });
    const give = engine.itemsByKey.bind(engine);
    // The query worker leaves locked channels out while the session is locked (lock-view.ts).
    engine.itemsByKey = (req) => give(req).then((found) => (unlocked ? found : found.filter((i) => !i.key.startsWith('x:s1:live:2-'))));
    const t = await setup({ engine, channels: memory([sports700, news1]) });
    expect(names(t)).toEqual(['recent 1', 'all 5', 'category News 3', 'category Kids 2', 'locked 0']);
    await t.press('BACK', 'UP', 'OK');
    expect(t.rows()).toEqual(['8 Channel s1 0-1']);
    unlocked = true;
    await t.live.lockChanged(true);
    await flush();
    expect(t.live.category.value).toBe(0);
    expect(t.rows()).toEqual(['701 Channel s1 2-700', '8 Channel s1 0-1']);
    // Only locked channels: no entry, "All channels" on show.
    unlocked = false;
    const only = await setup({ engine, channels: memory([sports700]) });
    expect(names(only)[0]).toBe('all 5');
  });

  it('gone from under the focus after the player: "All channels" from its first row', async () => {
    const engine = new FakeEngine();
    const kept1 = memory([news1]);
    const t = await setup({ engine, channels: kept1 });
    await t.press('BACK', 'UP', 'OK');
    expect(t.live.category.value).toBe(0);
    await t.press('BACK');
    expect(t.at()).toBe('live · rail 0');
    t.live.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 6 }] });
    // The channel played from there is gone from the catalog meanwhile.
    kept1.tuned(kept('s1', 0, 99, 99));
    engine.items = (src, catIdx, chunk) => chunkItems(src, catIdx, chunk).filter((i) => i.key !== 'x:s1:live:0-1');
    t.live.nav.pop();
    await flush();
    expect(names(t)[0]).toBe('all 1205');
    expect(t.live.category.value).toBe(0);
    expect(t.at()).toBe('live · rail 0');
    expect(t.live.list.count()).toBe(1205);
  });
});
