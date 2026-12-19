import type { CatalogItem, ContentKey, ContentKind, DeviceTier, SearchHit, SearchResult } from '@lablo/core';
import type { CancelToken, EpgNowNext, ItemRef, LoadedProfile, ProfileDoc, ProfileEdit, SearchRequest, SourceRecord } from '@lablo/data';
import { CancelError, applyProfileEdit, emptyProfile } from '@lablo/data';
import type { Intent, KeyLike, TextKey } from '@lablo/platform-api';
import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { EditableLike, Viewport } from '@lablo/ui';
import { LAYOUT, SCREEN, createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Timers } from '../live/live-state';
import { LIVE } from '../live/live-state';
import type { SearchEngine } from './search-state';
import {
  SEARCH,
  SEARCH_BODY,
  SEARCH_FIELD,
  SEARCH_FIELD_ID,
  SEARCH_FILTERS,
  SEARCH_FILTER_ORDER,
  SEARCH_KINDS,
  SEARCH_RECENT,
  SEARCH_RESULTS,
  SEARCH_ROWS_SHOWN,
  SEARCH_ROW_HEIGHT,
  SEARCH_SCOPE,
  SEARCH_SCREEN,
  createSearch,
  gridRowsShown,
  rowsShown,
  searchBody,
  tilesAcross,
} from './search-state';

const S1: SourceRecord = { id: 's1', type: 'm3u', name: 'Home', url: 'http://lists.test/a.m3u', added: 1 };
const S2: SourceRecord = {
  id: 's2',
  type: 'xtream',
  name: 'Panel',
  account: { base: 'http://panel.test', username: 'u', password: 'p' },
  added: 2,
};

/** Item `i` of the fake catalog: 300 channels, then 100 movies, then 50 series. */
function kindOf(i: number): ContentKind {
  return i < 300 ? 'live' : i < 400 ? 'movie' : 'series';
}

function catalogItem(i: number): CatalogItem {
  const kind = kindOf(i);
  return {
    key: `x:s1:${kind}:${i}`,
    src: 's1',
    kind,
    name: `Lablo ${kind} ${i}`,
    normName: `lablo ${kind} ${i}`,
    group: `Group ${i % 3}`,
    url: kind === 'series' ? '' : `http://panel.test/${i}.ts`,
    logo: `http://img.test/${i}.png`,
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

const CATALOG: CatalogItem[] = [];
for (let i = 0; i < 450; i += 1) CATALOG.push(catalogItem(i));

function hitOf(i: number): SearchHit {
  // (Its category is its group's: `Group ${i % 3}`.)
  return { src: 's1', kind: kindOf(i), gen: 1, index: i, catIdx: i % 3, chunk: Math.floor(i / 500), slot: i % 500, match: 'word', favourite: false };
}

type Kind = 'profile' | 'find' | 'items' | 'nowNext';

interface Held {
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
}

/** The data engine: the catalog's names searched by their words in the kinds asked, each call held or failed on demand. */
class FakeEngine implements SearchEngine {
  doc: ProfileDoc = { ...emptyProfile(), sources: [S1, S2] };
  readonly finds: SearchRequest[] = [];
  readonly tokens: CancelToken[] = [];
  readonly reads: number[][] = [];
  profiles = 0;
  /** Whether a held search rejects when its token is cancelled (the RPC client does). */
  honoursCancel = true;
  readonly fail = new Set<Kind>();
  hold = new Set<Kind>();
  readonly held: Record<Kind, Held[]> = { profile: [], find: [], items: [], nowNext: [] };
  /** Each now/next call: its keys' catalog numbers and its time. */
  readonly guideAsks: { readonly keys: number[]; readonly at: number | undefined }[] = [];
  /** The time the programmes on now end (every channel's but the fifth's, which has no guide). */
  showEnds = 20_000;
  /** The profile's edits (step 96p3), each applied to `doc` as the query worker does. */
  readonly edits: ProfileEdit[] = [];
  /** A kids viewer watching: its edits are refused (query-service's `KIDS_EDITS`). */
  kids = false;

  private answer<T>(kind: Kind, value: () => T, cancel?: CancelToken): Promise<T> {
    const run = (): T => {
      if (this.fail.has(kind)) throw new Error(`${kind} failed`);
      return value();
    };
    if (!this.hold.has(kind)) {
      try {
        return Promise.resolve(run());
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise<T>((resolve, reject) => {
      if (cancel !== undefined && this.honoursCancel) cancel.onCancel(() => reject(new CancelError()));
      this.held[kind].push({
        resolve: () => {
          try {
            resolve(run());
          } catch (error) {
            reject(error);
          }
        },
        reject,
      });
    });
  }

  profile(): Promise<LoadedProfile | null> {
    this.profiles += 1;
    return this.answer('profile', () => ({ doc: this.doc, newer: false, migratedFrom: null }));
  }

  find(req: SearchRequest, cancel?: CancelToken): Promise<SearchResult> {
    this.finds.push(req);
    if (cancel !== undefined) this.tokens.push(cancel);
    // As the RPC client: a search cancelled before it is sent is never sent.
    if (cancel?.cancelled === true) return Promise.reject(new CancelError());
    return this.answer(
      'find',
      () => {
        const words = req.query.toLowerCase().split(' ').filter((w) => w !== '');
        const found: SearchHit[] = [];
        for (const item of CATALOG) {
          if (req.kinds !== undefined && req.kinds.indexOf(item.kind) === -1) continue;
          const hit = hitOf(CATALOG.indexOf(item));
          if (req.categories !== undefined && !req.categories.some((c) => c.src === hit.src && c.kind === hit.kind && c.catIdx === hit.catIdx)) continue;
          if (words.every((w) => item.normName.indexOf(w) !== -1)) found.push(hit);
        }
        return { query: req.query, hits: found.slice(0, req.limit), total: found.length };
      },
      cancel,
    );
  }

  items(refs: ItemRef[]): Promise<(CatalogItem | null)[]> {
    this.reads.push(refs.map((r) => r.chunk * 500 + r.slot));
    // Each ref must be its hit's place, whole.
    const at = (r: ItemRef): CatalogItem | null => {
      const i = r.chunk * 500 + r.slot;
      const want = hitOf(i);
      return r.src === want.src && r.kind === want.kind && r.gen === want.gen && r.catIdx === want.catIdx ? (CATALOG[i] ?? null) : null;
    };
    return this.answer('items', () => refs.map(at));
  }

  nowNext(keys: ContentKey[], at?: number): Promise<EpgNowNext[]> {
    const numbers = keys.map((key) => Number(key.split(':')[3]));
    this.guideAsks.push({ keys: numbers, at });
    return this.answer('nowNext', () =>
      keys.map((key, i) => {
        const n = numbers[i]!;
        const now = n === 4 ? null : { start: 0, end: this.showEnds, title: `Show ${n}`, sub: '', desc: '', category: '', episode: '', flags: 0 };
        return { key, epgSrc: now === null ? null : 's1', channel: now === null ? null : `c${n}`, method: null, now, next: null };
      }),
    );
  }

  editProfile(edit: ProfileEdit): Promise<boolean> {
    this.edits.push(edit);
    const next = this.kids ? null : applyProfileEdit(this.doc, edit);
    if (next !== null) this.doc = next;
    return Promise.resolve(next !== null);
  }

  /** The first tile of each read, by its catalog number. */
  pages(): number[] {
    return this.reads.map((r) => r[0]!);
  }

  /** Lets every held search go. */
  release(): void {
    this.held.find.splice(0).forEach((h) => h.resolve());
  }
}

/** The images' rest timer: run by hand. */
class FakeTimers implements Timers {
  private next = 1;
  readonly waiting = new Map<number, () => void>();

  set(run: () => void): unknown {
    const id = this.next++;
    this.waiting.set(id, run);
    return id;
  }

  clear(handle: unknown): void {
    this.waiting.delete(handle as number);
  }

  run(): void {
    const due = Array.from(this.waiting.values());
    this.waiting.clear();
    due.forEach((run) => run());
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

function setup(engine = new FakeEngine(), tier: DeviceTier = 'full', screen?: ReadonlySignal<Viewport>) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 5 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
    now: () => 0,
  });
  // The navigator's listeners held (the screen's and its editor's).
  let following = 0;
  const subscribe = nav.subscribe.bind(nav);
  vi.spyOn(nav, 'subscribe').mockImplementation((listener) => {
    following += 1;
    const stop = subscribe(listener);
    return () => {
      following -= 1;
      stop();
    };
  });
  const select = vi.fn();
  const input: EditableLike & { focused: number; blurred: number } = {
    focused: 0,
    blurred: 0,
    focus() {
      this.focused += 1;
    },
    blur() {
      this.blurred += 1;
    },
  };
  const find = vi.fn((id: string) => (id === SEARCH_FIELD_ID ? input : null));
  const platform = {
    textKey: (event: KeyLike): TextKey | null => (event.key === 'Enter' ? 'done' : event.key === 'Escape' ? 'close' : null),
    onSoftKeyboard: () => () => undefined,
  };
  const timers = new FakeTimers();
  const search = createSearch({ nav, engine, select, platform, find, now: () => 10_000, tier: () => tier, timers, ...(screen === undefined ? {} : { screen }) });
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await flush();
  };
  /** Kind `kind`'s tiles `from` to `to - 1` by their catalog numbers (`-` for one not read). */
  const tiles = (kind: ContentKind, from: number, to: number): string[] => {
    const out: string[] = [];
    for (let i = from; i < to; i += 1) {
      const tile = search.item(kind, i);
      out.push(tile === null ? '-' : tile.key.split(':')[3]!);
    }
    return out;
  };
  /** Kind `kind`'s tiles `from` to `to - 1` with an image to draw, by their catalog numbers. */
  const images = (kind: ContentKind, from: number, to: number): number[] => {
    const out: number[] = [];
    for (let i = from; i < to; i += 1) {
      const url = search.image(kind, i);
      if (url !== undefined) out.push(Number(url.split('/').pop()!.split('.')[0]));
    }
    return out;
  };
  return { nav, engine, select, input, search, timers, at, press, tiles, images, following: () => following };
}

/** Opens the screen and lets the profile's read land. */
async function opened(engine = new FakeEngine(), tier: DeviceTier = 'full', screen?: ReadonlySignal<Viewport>) {
  const t = setup(engine, tier, screen);
  t.search.open();
  await flush();
  return t;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the search screen’s layout numbers', () => {
  it('fits two rows of "All", or a kind’s grid, under the header and the field with its filters', () => {
    expect(SEARCH_BODY).toBe(SCREEN.height - 2 * SCREEN.safeY - 56 - 24 - 150 - 16);
    expect(SEARCH_BODY).toBe(726);
    expect(SEARCH_ROW_HEIGHT).toBe(44 + 12 + LAYOUT.posterHeight);
    expect(SEARCH_ROWS_SHOWN).toBe(2);
    // The two tallest rows fit, so any two do (a channel row is shorter).
    expect(2 * SEARCH_ROW_HEIGHT + SEARCH.rowGap).toBeLessThanOrEqual(SEARCH_BODY);
    // Six channel tiles or eight posters across; four rows of channels or two of posters down.
    expect(SEARCH_KINDS.map((kind) => [tilesAcross(kind), gridRowsShown(kind)])).toEqual([
      [6, 4],
      [8, 2],
      [8, 2],
    ]);
    expect(6 * LAYOUT.tileWidth + 5 * SEARCH.tileGap).toBeLessThanOrEqual(LIVE.width);
    expect(8 * LAYOUT.posterWidth + 7 * SEARCH.tileGap).toBeLessThanOrEqual(LIVE.width);
    expect(4 * LAYOUT.tileHeight + 3 * SEARCH.tileGap).toBeLessThanOrEqual(SEARCH_BODY);
    expect([SEARCH.page, SEARCH.limit]).toEqual([20, 200]);
    expect([SEARCH_SCREEN, SEARCH_FIELD, SEARCH_FILTERS, SEARCH_RESULTS, SEARCH_SCOPE, SEARCH_FIELD_ID]).toEqual(['search', 'field', 'filters', 'results', 'scope', 'search-field']);
    expect(SEARCH_FILTER_ORDER).toEqual(['all', 'live', 'movie', 'series']);
  });

  it('keeps two rows of posters under a category’s line, and three of channels (step 92e)', () => {
    expect([SEARCH.scopeHeight, SEARCH.scopeGap]).toEqual([LAYOUT.railHeight, 16]);
    expect(SEARCH_KINDS.map((kind) => gridRowsShown(kind, true))).toEqual([3, 2, 2]);
    const under = SEARCH_BODY - SEARCH.scopeHeight - SEARCH.scopeGap;
    expect(3 * LAYOUT.tileHeight + 2 * SEARCH.tileGap).toBeLessThanOrEqual(under);
    expect(4 * LAYOUT.tileHeight + 3 * SEARCH.tileGap).toBeGreaterThan(under);
    expect(2 * LAYOUT.posterHeight + SEARCH.tileGap).toBeLessThanOrEqual(under);
  });
});

describe('the search screen opened from a screen (step 92e)', () => {
  const ACTION = { name: 'Group 1', parts: [{ src: 's1', catIdx: 1 }] };

  it('opens on the screen’s kind inside the category on show, and counts only its items', async () => {
    const t = setup();
    t.search.open({ kind: 'movie', category: ACTION });
    await flush();
    expect(t.at()).toBe('search · field 0');
    expect([t.search.filter.value, t.search.layout.value, t.search.scope.value]).toEqual(['movie', 'movie', ACTION]);
    t.search.setQuery('lablo');
    await flush();
    expect(t.engine.finds).toEqual([{ query: 'lablo', kinds: ['movie'], sources: ['s1', 's2'], limit: 200, categories: [{ src: 's1', kind: 'movie', catIdx: 1 }] }]);
    // The movies 300–399 of group 1: 301, 304, … 397.
    expect([t.search.count.value, t.search.total.value, t.search.rows.value, t.search.zoneOf('movie')]).toEqual([33, 33, ['movie'], SEARCH_RESULTS]);
    expect(t.tiles('movie', 0, 3)).toEqual(['301', '304', '307']);
    // DOWN to the line's button, DOWN to the grid; UP back through it to the field; Back from the button to the field.
    await t.press('DOWN');
    expect(t.at()).toBe('search · scope 0');
    await t.press('DOWN');
    expect(t.at()).toBe('search · results 0');
    await t.press('UP');
    expect(t.at()).toBe('search · scope 0');
    await t.press('UP');
    expect(t.at()).toBe('search · field 0');
    await t.press('RIGHT', 'DOWN');
    expect(t.at()).toBe('search · scope 0');
    await t.press('BACK');
    expect(t.at()).toBe('search · field 0');
  });

  it('searches everything on the line’s button: "All", no category, the focus on the field', async () => {
    const t = setup();
    t.search.open({ kind: 'movie', category: ACTION });
    await flush();
    t.search.setQuery('lablo');
    await flush();
    t.engine.finds.length = 0;
    await t.press('DOWN', 'OK');
    expect(t.at()).toBe('search · field 0');
    expect([t.search.filter.value, t.search.scope.value]).toEqual(['all', null]);
    expect(t.engine.finds).toEqual(SEARCH_KINDS.map((kind) => ({ query: 'lablo', kinds: [kind], sources: ['s1', 's2'], limit: 200 })));
    expect([t.search.layout.value, t.search.count.value, t.search.total.value]).toEqual(['all', 350, 450]);
    // The line is gone: DOWN goes to the first row.
    await t.press('DOWN');
    expect(t.at()).toBe('search · live 0');
    // A second widen does nothing.
    t.search.widen();
    await flush();
    expect(t.engine.finds.length).toBe(3);
  });

  it('moves the focus off the emptied line at once, before the wider answer is in', async () => {
    const t = setup();
    t.search.open({ kind: 'movie', category: ACTION });
    await flush();
    t.search.setQuery('lablo');
    await flush();
    t.engine.hold = new Set(['find']);
    await t.press('DOWN');
    expect(t.at()).toBe('search · scope 0');
    await t.press('OK');
    // (The answer is held: the field has the focus already, not the line's button that is gone.)
    expect(t.search.scope.value).toBe(null);
    expect(t.at()).toBe('search · field 0');
    t.engine.release();
    await flush();
    expect([t.search.layout.value, t.at()]).toEqual(['all', 'search · field 0']);
  });

  it('drops the category for another filter, and keeps it for the same one', async () => {
    const t = setup();
    t.search.open({ kind: 'movie', category: ACTION });
    await flush();
    t.search.setQuery('lablo');
    await flush();
    t.engine.finds.length = 0;
    t.search.setFilter('movie');
    await flush();
    expect([t.engine.finds.length, t.search.scope.value]).toEqual([0, ACTION]);
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('search · filters 3');
    expect(t.engine.finds).toEqual([{ query: 'lablo', kinds: ['series'], sources: ['s1', 's2'], limit: 200 }]);
    expect([t.search.scope.value, t.search.count.value]).toEqual([null, 50]);
    await t.press('DOWN');
    expect(t.at()).toBe('search · results 0');
  });

  it('narrows by kind alone from a list (no category), and reads a scoped grid’s window by its three rows', async () => {
    const t = setup();
    t.search.open({ kind: 'live' });
    await flush();
    expect([t.search.filter.value, t.search.layout.value, t.search.scope.value]).toEqual(['live', 'live', null]);
    t.search.setQuery('lablo');
    await flush();
    expect(t.engine.finds).toEqual([{ query: 'lablo', kinds: ['live'], sources: ['s1', 's2'], limit: 200 }]);
    // Four rows of six in view, and a window after: the first three pages.
    expect(t.engine.pages()).toEqual([0, 20, 40]);
    await t.press('DOWN');
    expect(t.at()).toBe('search · results 0');

    const scoped = setup();
    scoped.search.open({ kind: 'live', category: { name: 'Group 0', parts: [{ src: 's1', catIdx: 0 }] } });
    await flush();
    scoped.search.setQuery('lablo');
    await flush();
    // Three rows of six under the line, and a window after: two pages (channels 0, 3, … then 60, 63, …).
    expect(scoped.engine.pages()).toEqual([0, 60]);
    expect([scoped.search.count.value, scoped.search.total.value]).toEqual([100, 100]);
  });

  it('takes a category in several parts, and opens with none when it has no part', async () => {
    const t = setup();
    t.search.open({ kind: 'series', category: { name: 'Drama', parts: [{ src: 's1', catIdx: 0 }, { src: 's2', catIdx: 4 }] } });
    await flush();
    t.search.setQuery('lablo');
    await flush();
    expect(t.engine.finds.pop()!.categories).toEqual([
      { src: 's1', kind: 'series', catIdx: 0 },
      { src: 's2', kind: 'series', catIdx: 4 },
    ]);
    // The shows 400–449 of group 0 (402, 405, … 447); the hits are all the first source's.
    expect(t.search.count.value).toBe(16);

    const none = setup();
    none.search.open({ kind: 'movie', category: { name: 'Empty', parts: [] } });
    await flush();
    expect([none.search.filter.value, none.search.scope.value]).toEqual(['movie', null]);
  });

  it('opens without the last opening’s category or kind', async () => {
    const t = setup();
    t.search.open({ kind: 'movie', category: ACTION });
    await flush();
    await t.press('BACK');
    expect(t.search.screen.value).toBeNull();
    t.search.open();
    await flush();
    expect([t.search.filter.value, t.search.layout.value, t.search.scope.value]).toEqual(['all', 'all', null]);
    await t.press('DOWN');
    expect(t.at()).toBe('search · field 0');
  });
});

describe('the search screen', () => {
  it('opens on the field with nothing typed and "All" chosen, and OK there opens the keyboard', async () => {
    const t = await opened();
    expect(t.at()).toBe('search · field 0');
    expect(t.search.screen.value).not.toBeNull();
    expect([t.search.status.value, t.search.query.value, t.search.filter.value, t.search.layout.value, t.search.count.value, t.search.total.value]).toEqual(['idle', '', 'all', 'all', 0, 0]);
    expect(t.search.rows.value).toEqual([]);
    expect(t.engine.profiles).toBe(1);
    expect(t.engine.finds).toEqual([]);
    // The filters at the field's end, and back; nothing below.
    await t.press('RIGHT');
    expect(t.at()).toBe('search · filters 0');
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('search · filters 3');
    await t.press('DOWN');
    expect(t.at()).toBe('search · filters 3');
    await t.press('LEFT', 'LEFT', 'LEFT', 'LEFT');
    expect(t.at()).toBe('search · field 0');
    await t.press('DOWN');
    expect(t.at()).toBe('search · field 0');
    await t.press('OK');
    expect(t.input.focused).toBe(1);
    expect(t.search.editor.editing.value).toBe(SEARCH_FIELD_ID);
    // A second open while it shows does nothing.
    t.search.open();
    expect(t.engine.profiles).toBe(1);
  });

  it('searches each change of the text once per kind with "All", each row with its own count, and reads only the first pages', async () => {
    const t = await opened();
    t.search.setQuery('lablo');
    expect(t.search.status.value).toBe('searching');
    await flush();
    expect(t.engine.finds).toEqual(SEARCH_KINDS.map((kind) => ({ query: 'lablo', kinds: [kind], sources: ['s1', 's2'], limit: 200 })));
    // The three asks share one cancel.
    expect(new Set(t.engine.tokens).size).toBe(1);
    expect([t.search.status.value, t.search.answered.value, t.search.layout.value, t.search.count.value, t.search.total.value]).toEqual(['ready', 'lablo', 'all', 350, 450]);
    expect(t.search.rows.value).toEqual(['live', 'movie', 'series']);
    expect(SEARCH_KINDS.map((kind) => [t.search.listed(kind), t.search.matched(kind), t.search.zoneOf(kind)])).toEqual([
      [200, 300, 'live'],
      [100, 100, 'movie'],
      [50, 50, 'series'],
    ]);
    // Each row's window and one window after it: its first page alone.
    expect(t.engine.pages()).toEqual([0, 300, 400]);
    expect(t.tiles('live', 0, 21)).toEqual([...Array.from({ length: 20 }, (_v, i) => String(i)), '-']);
    expect(t.tiles('movie', 0, 2)).toEqual(['300', '301']);
    expect(t.tiles('series', 19, 21)).toEqual(['419', '-']);
    expect(t.search.hit('series', 3)).toEqual(hitOf(403));
    expect(t.search.hit('live', 200)).toBeNull();
    // A kind with nothing has no row.
    t.search.setQuery('movie 31');
    await flush();
    expect(t.search.rows.value).toEqual(['movie']);
    expect([t.search.count.value, t.search.total.value, t.search.listed('live'), t.search.matched('live')]).toEqual([11, 11, 0, 0]);
    expect(t.tiles('movie', 0, 3)).toEqual(['310', '311', '312']);
  });

  it('searches the filter’s kind alone as a grid; a refilter keeps the text, and the focus on its button', async () => {
    const t = await opened();
    // Nothing typed: a filter searches nothing.
    t.search.setFilter('series');
    await flush();
    expect([t.search.filter.value, t.search.layout.value, t.engine.finds.length]).toEqual(['series', 'series', 0]);
    t.search.setFilter('all');
    t.search.setQuery('lablo');
    await flush();
    t.engine.finds.length = 0;
    t.engine.reads.length = 0;
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('search · filters 2');
    expect(t.engine.finds).toEqual([{ query: 'lablo', kinds: ['movie'], sources: ['s1', 's2'], limit: 200 }]);
    expect([t.search.query.value, t.search.filter.value, t.search.layout.value, t.search.status.value]).toEqual(['lablo', 'movie', 'movie', 'ready']);
    expect(t.search.rows.value).toEqual(['movie']);
    expect([t.search.count.value, t.search.total.value, t.search.listed('live'), t.search.zoneOf('movie')]).toEqual([100, 100, 0, SEARCH_RESULTS]);
    // The grid: 8 across, two rows in view, so its first page (and the second for the window after).
    expect(t.engine.pages()).toEqual([300, 320]);
    // DOWN past the empty rows to the grid; DOWN a row; UP to the field, RIGHT to the filter chosen.
    await t.press('DOWN');
    expect(t.at()).toBe('search · results 0');
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('search · results 9');
    await t.press('UP', 'UP');
    expect(t.at()).toBe('search · field 0');
    await t.press('RIGHT');
    expect(t.at()).toBe('search · filters 2');
    // The same filter again searches nothing; "Series" takes the shows and a playlist's episodes (the worker's `series`).
    await t.press('OK');
    expect(t.engine.finds.length).toBe(1);
    await t.press('RIGHT', 'OK');
    expect(t.engine.finds.pop()).toEqual({ query: 'lablo', kinds: ['series'], sources: ['s1', 's2'], limit: 200 });
    expect([t.search.count.value, t.search.listed('series'), t.search.listed('movie')]).toEqual([50, 50, 0]);
    // Back to "All": a row per kind again, from the start.
    await t.press('LEFT', 'LEFT', 'LEFT', 'OK');
    expect(t.at()).toBe('search · filters 0');
    expect([t.search.layout.value, t.search.count.value]).toEqual(['all', 350]);
    expect(t.search.rows.value).toEqual(['live', 'movie', 'series']);
    await t.press('DOWN');
    expect(t.at()).toBe('search · live 0');
  });

  it('moves between the filters and the rows: DOWN to the first row with tiles, UP from the rows to the field, Back to the field', async () => {
    const t = await opened();
    t.search.setQuery('movie');
    await flush();
    await t.press('RIGHT', 'RIGHT', 'DOWN');
    expect(t.at()).toBe('search · movie 0');
    await t.press('DOWN');
    expect(t.at()).toBe('search · movie 0');
    await t.press('UP');
    expect(t.at()).toBe('search · field 0');
    await t.press('RIGHT', 'BACK');
    expect(t.at()).toBe('search · field 0');
    expect(t.search.screen.value).not.toBeNull();
    // "All"'s rows: two in view, the view following the focus.
    t.search.setQuery('lablo');
    await flush();
    await t.press('DOWN');
    expect([t.at(), t.search.top.value]).toEqual(['search · live 0', 0]);
    await t.press('RIGHT', 'RIGHT', 'DOWN');
    expect([t.at(), t.search.top.value]).toEqual(['search · movie 0', 0]);
    await t.press('DOWN');
    expect([t.at(), t.search.top.value]).toEqual(['search · series 0', 1]);
    await t.press('DOWN', 'UP');
    expect([t.at(), t.search.top.value]).toEqual(['search · movie 0', 1]);
    // Each row keeps its place.
    await t.press('UP');
    expect([t.at(), t.search.top.value]).toEqual(['search · live 2', 0]);
    await t.press('UP');
    expect(t.at()).toBe('search · field 0');
  });

  it('follows the screen drawn on (step 102d3c): rows, tiles and grid rows from it, an open search laid out again at its places', async () => {
    const short: Viewport = { width: 1920, height: 720, safeX: 96, safeY: 36 };
    const narrow: Viewport = { width: 1280, height: 1080, safeX: 64, safeY: 54 };
    // The sizes: the TV's are the constants; at least one of each.
    expect(searchBody(SCREEN)).toBe(SEARCH_BODY);
    expect([rowsShown(), rowsShown(short), rowsShown(narrow)]).toEqual([SEARCH_ROWS_SHOWN, 1, 2]);
    expect(SEARCH_KINDS.map((kind) => [tilesAcross(kind, narrow), gridRowsShown(kind, false, short), gridRowsShown(kind, false, narrow), gridRowsShown(kind, true, narrow)])).toEqual([
      [4, 2, 4, 3],
      [5, 1, 2, 2],
      [5, 1, 2, 2],
    ]);
    const tiny = { width: 200, height: 200, safeX: 10, safeY: 10 };
    expect([rowsShown(tiny), tilesAcross('movie', tiny), gridRowsShown('live', true, tiny)]).toEqual([1, 1, 1]);

    const drawnOn = signal<Viewport>(short);
    const t = await opened(new FakeEngine(), 'full', drawnOn);
    expect(t.search.drawnOn.value).toBe(short);
    t.search.setQuery('lablo');
    await flush();
    await t.press('DOWN');
    const shown = t.search.screen.value!;
    expect(shown.zone('movie')).toMatchObject({ visible: 8 });
    // One row of "All" in view: DOWN moves the rows with the focus.
    await t.press('DOWN');
    expect([t.at(), t.search.top.value]).toEqual(['search · movie 0', 1]);
    await t.press('RIGHT', 'RIGHT');
    // A new screen: the rows' tiles from it, the focus kept on its tile; two rows in view, the last two (no gap under the last).
    drawnOn.value = narrow;
    expect(t.search.drawnOn.value).toBe(narrow);
    expect([shown.zone('live'), shown.zone('movie')]).toMatchObject([{ visible: 4 }, { visible: 5 }]);
    expect([t.at(), t.search.top.value]).toEqual(['search · movie 2', 1]);
    // Back up to the channels: both rows' tiles in view from the first.
    await t.press('UP');
    expect([t.at(), t.search.top.value]).toEqual(['search · live 0', 0]);
    // A kind's grid: its columns and rows from the screen.
    t.search.setFilter('movie');
    await flush();
    expect(shown.zone(SEARCH_RESULTS)).toMatchObject({ columns: 5, visibleRows: 2 });
    drawnOn.value = short;
    expect(shown.zone(SEARCH_RESULTS)).toMatchObject({ columns: 8, visibleRows: 1 });
    // Disposed: a new screen changes nothing.
    t.search.dispose();
    drawnOn.value = narrow;
    expect(t.search.drawnOn.value).toBe(short);
  });

  it('follows a touch list scroll (step 102d): "All"\'s rows and a kind\'s grid move, the focus stays until it moves', async () => {
    const t = await opened();
    t.search.setQuery('lablo');
    await flush();
    await t.press('DOWN');
    expect(t.search.rows.value).toEqual(['live', 'movie', 'series']);
    t.search.scrollTo(1);
    expect([t.at(), t.search.top.value]).toEqual(['search · live 0', 1]);
    t.search.scrollTo(9);
    expect(t.search.top.value).toBe(1);
    // A row's own scroll along it leaves the rows where they are.
    t.search.screen.value!.scrollTo('movie', 3);
    await flush();
    expect([t.at(), t.search.top.value]).toEqual(['search · live 0', 1]);
    // The focus moves: the rows come back to it.
    await t.press('RIGHT');
    expect([t.at(), t.search.top.value]).toEqual(['search · live 1', 0]);
    // Another answer starts at the top.
    t.search.scrollTo(1);
    t.search.setQuery('lablo 1');
    await flush();
    expect(t.search.top.value).toBe(0);
    // A kind's grid: its zone's view moves, the focus stays on the field.
    t.search.setQuery('lablo');
    t.search.setFilter('movie');
    await flush();
    expect(t.at()).toBe('search · field 0');
    t.search.scrollTo(2);
    expect(t.search.screen.value!.position(SEARCH_RESULTS).top).toBe(2);
    expect(t.at()).toBe('search · field 0');
  });

  it('keeps the last tiles while the next text or filter is searched, and drops older answers', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('movie');
    await flush();
    engine.hold = new Set(['find']);
    t.search.setQuery('movie 3');
    t.search.setQuery('movie 31');
    expect(t.search.status.value).toBe('searching');
    expect([t.search.answered.value, t.search.count.value]).toEqual(['movie', 100]);
    expect(t.tiles('movie', 0, 2)).toEqual(['300', '301']);
    // The search before each new one is cancelled (here before the profile's read let it go; the
    // first had answered: cancelling it does nothing).
    await flush();
    expect(engine.tokens.map((token) => token.cancelled)).toEqual([true, true, true, true, true, true, false, false, false]);
    expect(engine.held.find.length).toBe(3);
    // The rows come only once every kind has answered.
    engine.held.find.shift()!.resolve();
    engine.held.find.shift()!.resolve();
    await flush();
    expect(t.search.status.value).toBe('searching');
    engine.release();
    await flush();
    expect([t.search.answered.value, t.search.count.value]).toEqual(['movie 31', 11]);
    // A refilter keeps the tiles as laid out until its answer comes.
    t.search.setFilter('movie');
    expect([t.search.status.value, t.search.layout.value, t.search.rows.value]).toEqual(['searching', 'all', ['movie']]);
    await flush();
    engine.release();
    await flush();
    expect([t.search.status.value, t.search.layout.value, t.search.count.value]).toEqual(['ready', 'movie', 11]);
    // An engine that answers a cancelled search anyway: the older answer is dropped.
    engine.honoursCancel = false;
    t.search.setFilter('series');
    await flush();
    t.search.setQuery('series 44');
    await flush();
    engine.held.find.pop()!.resolve();
    await flush();
    expect([t.search.answered.value, t.search.count.value]).toEqual(['series 44', 10]);
    engine.held.find.pop()!.resolve();
    await flush();
    expect([t.search.answered.value, t.search.count.value]).toEqual(['series 44', 10]);
  });

  it('searches nothing for spaces, and clears the tiles when the text is gone', async () => {
    const t = await opened();
    t.search.setQuery('live 1');
    await flush();
    expect(t.search.count.value).toBeGreaterThan(0);
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('search · live 1');
    t.search.setQuery('   ');
    await flush();
    expect(t.engine.finds.length).toBe(3);
    expect([t.search.status.value, t.search.answered.value, t.search.count.value, t.search.total.value]).toEqual(['idle', '', 0, 0]);
    expect(t.search.rows.value).toEqual([]);
    expect(t.search.item('live', 0)).toBeNull();
    expect(t.search.hit('live', 0)).toBeNull();
    // The focus leaves the empty row for the field, and DOWN finds no row.
    expect(t.at()).toBe('search · field 0');
    await t.press('DOWN');
    expect(t.at()).toBe('search · field 0');
  });

  it('starts new text’s tiles at the start, and reads the pages around each row’s window as it moves', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    await t.press('DOWN');
    expect(t.at()).toBe('search · live 0');
    // To tile 13: the window is tiles 8–13, so tiles 2–19 are wanted: the first page.
    for (let i = 0; i < 13; i += 1) await t.press('RIGHT');
    expect(t.at()).toBe('search · live 13');
    expect(engine.pages()).toEqual([0]);
    // To tile 15: the window is tiles 10–15, so tiles 4–21: the second page too.
    await t.press('RIGHT', 'RIGHT');
    expect(engine.pages()).toEqual([0, 20]);
    expect(t.tiles('live', 19, 22)).toEqual(['19', '20', '21']);
    // A held page shows its tiles once it comes; an answer for older text is dropped.
    engine.hold = new Set(['items']);
    for (let i = 0; i < 20; i += 1) await t.press('RIGHT');
    expect(t.tiles('live', 40, 41)).toEqual(['-']);
    engine.held.items.shift()!.resolve();
    await flush();
    expect(t.tiles('live', 40, 41)).toEqual(['40']);
    for (let i = 0; i < 20; i += 1) await t.press('RIGHT');
    expect(engine.held.items.length).toBe(1);
    t.search.setQuery('live 2');
    await flush();
    expect(t.at()).toBe('search · live 0');
    engine.held.items.shift()!.resolve();
    await flush();
    expect(t.search.item('live', 60)).toBeNull();
    // The new text's first page is asked (held), and taken when it comes.
    expect(t.tiles('live', 0, 1)).toEqual(['-']);
    engine.held.items.shift()!.resolve();
    await flush();
    expect(t.tiles('live', 0, 2)).toEqual(['2', '12']);
  });

  it('reads the new text’s first pages alone, never the pages around where the last text’s rows stood', async () => {
    const t = await opened();
    t.search.setQuery('lablo');
    await flush();
    await t.press('DOWN');
    for (let i = 0; i < 13; i += 1) await t.press('RIGHT');
    await t.press('DOWN');
    for (let i = 0; i < 45; i += 1) await t.press('RIGHT');
    expect(t.at()).toBe('search · movie 45');
    t.engine.reads.length = 0;
    // The movies alone now. The zones are laid out one at a time (the channels' row first, which tells the
    // navigator's listeners), and none asks a page before all are: not the movies' around tile 45.
    t.search.setQuery('lablo movie');
    await flush();
    expect([t.at(), t.search.rows.value]).toEqual(['search · movie 0', ['movie']]);
    expect(t.engine.pages()).toEqual([300]);
  });

  it('reads a grid’s window and one window either side, by rows', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setFilter('live');
    t.search.setQuery('live');
    await flush();
    // Four rows of six in view: tiles 0–23, and 24–47 after them.
    expect(engine.pages()).toEqual([0, 20, 40]);
    await t.press('DOWN');
    for (let i = 0; i < 5; i += 1) await t.press('DOWN');
    // Row 5 at the bottom of the view: rows 2–5 (tiles 12–35), so tiles 0–59.
    expect(t.at()).toBe('search · results 30');
    expect(engine.pages()).toEqual([0, 20, 40]);
    await t.press('DOWN');
    // Rows 3–6 (tiles 18–41): tiles 0–65, the fourth page.
    expect(engine.pages()).toEqual([0, 20, 40, 60]);
    expect(t.tiles('live', 60, 62)).toEqual(['60', '61']);
  });

  it('opens a tile’s item with its hit on OK, in a row or a grid, and nothing for a tile not read yet', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('movie');
    await flush();
    await t.press('DOWN', 'RIGHT', 'OK');
    expect(t.select).toHaveBeenCalledTimes(1);
    expect(t.select).toHaveBeenCalledWith(CATALOG[301], hitOf(301));
    // The screen stays on the stack under what opened.
    expect(t.at()).toBe('search · movie 1');
    t.search.setQuery('lablo');
    t.search.setFilter('series');
    await flush();
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.at()).toBe('search · results 8');
    expect(t.select).toHaveBeenLastCalledWith(CATALOG[408], hitOf(408));
    engine.hold = new Set(['items']);
    t.search.setQuery('series 4');
    await flush();
    // New text lists from the start, the focus staying in the grid.
    expect(t.at()).toBe('search · results 0');
    await t.press('OK');
    expect(t.select).toHaveBeenCalledTimes(2);
  });

  it('goes from the results to the field on Back, and closes from the field', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    await t.press('DOWN', 'RIGHT', 'BACK');
    expect(t.at()).toBe('search · field 0');
    expect(t.search.screen.value).not.toBeNull();
    // Closed with a search on its way: it is cancelled, and its answer dropped.
    engine.hold = new Set(['find']);
    engine.honoursCancel = false;
    t.search.setQuery('movie');
    await flush();
    await t.press('BACK');
    expect(t.at()).toBe('live · header 0');
    expect(t.search.screen.value).toBeNull();
    expect(engine.tokens.pop()!.cancelled).toBe(true);
    // Typing after it closed searches nothing (the field shows only with the screen), nor does a catalog swap or a filter.
    t.search.setQuery('series');
    t.search.setFilter('series');
    await flush();
    expect(engine.finds.length).toBe(6);
    t.search.catalogChanged();
    await flush();
    expect(engine.finds.length).toBe(6);
    // The live screen's keys go on with the search closed.
    await t.press('RIGHT');
    expect(t.at()).toBe('live · header 1');
    // Opened again: empty, "All", and a late answer of the last opening changes nothing.
    t.search.open();
    await flush();
    expect([t.search.status.value, t.search.query.value, t.search.filter.value, t.search.answered.value, t.search.count.value, t.search.total.value]).toEqual(['idle', '', 'all', '', 0, 0]);
    expect(t.search.item('movie', 0)).toBeNull();
    expect(t.search.hit('movie', 0)).toBeNull();
    engine.release();
    await flush();
    expect([t.search.status.value, t.search.count.value]).toEqual(['idle', 0]);
    t.search.setQuery('series');
    await flush();
    engine.release();
    await flush();
    expect([t.search.answered.value, t.search.count.value]).toEqual(['series', 50]);
  });

  it('says a search failed, keeping no tiles, when any kind’s fails; the next text searches again', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.fail.add('find');
    t.search.setQuery('live 1');
    await flush();
    expect([t.search.status.value, t.search.answered.value, t.search.count.value, t.search.total.value]).toEqual(['failed', '', 0, 0]);
    expect(t.search.item('live', 0)).toBeNull();
    engine.fail.delete('find');
    t.search.setQuery('live 12');
    await flush();
    expect([t.search.status.value, t.search.count.value]).toEqual(['ready', 13]);
    // One kind of three failing fails the search.
    engine.hold = new Set(['find']);
    t.search.setQuery('lablo');
    await flush();
    engine.held.find.shift()!.resolve();
    engine.held.find.shift()!.reject(new Error('gone'));
    engine.release();
    await flush();
    expect([t.search.status.value, t.search.count.value]).toEqual(['failed', 0]);
  });

  it('leaves a tile empty when its page can’t be read, and asks it again only for a move', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.fail.add('items');
    t.search.setQuery('movie');
    await flush();
    expect(t.search.status.value).toBe('ready');
    expect(t.search.item('movie', 0)).toBeNull();
    engine.fail.delete('items');
    await t.press('DOWN');
    expect(t.tiles('movie', 0, 1)).toEqual(['300']);
  });

  it('searches with no source when the profile can’t be read', async () => {
    const engine = new FakeEngine();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.fail.add('profile');
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    expect(engine.finds[0]!.sources).toEqual([]);
  });

  it('waits for the profile before the first search, reads it at each opening, and counts the rest in `pending`', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['profile']);
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    expect(engine.finds).toEqual([]);
    expect(t.search.pending.value).toBe(2);
    engine.held.profile.shift()!.resolve();
    await flush();
    expect(engine.finds.length).toBe(3);
    // The images wait for the view to rest.
    expect(t.search.pending.value).toBe(1);
    t.timers.run();
    // (No image loads in a test: each one asked stays in flight.) And the channels' programmes on now (step 96p2), until they come.
    expect(t.search.pending.value).toBe(7);
    await flush();
    expect(t.search.pending.value).toBe(6);
    t.search.imageLoaded('http://img.test/0.png');
    expect(t.search.pending.value).toBe(5);
    await t.press('BACK');
    expect(t.search.pending.value).toBe(5 - 5);
    t.search.open();
    expect(engine.profiles).toBe(2);
  });

  it('draws the images of the tiles in view once the view rests, the focused row’s first, and starts none while the keys go down', async () => {
    const t = await opened();
    t.search.setQuery('lablo');
    await flush();
    expect(t.images('live', 0, 200)).toEqual([]);
    t.timers.run();
    // Six at a time: the channels in view (rows "live" and "movie" are in view; "series" isn't).
    expect(t.images('live', 0, 200)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.images('movie', 0, 100)).toEqual([]);
    const drawn = t.search.drawn.value;
    t.search.imageLoaded('http://img.test/0.png');
    t.search.imageFailed('http://img.test/1.png');
    expect(t.search.drawn.value).toBe(drawn + 2);
    expect(t.images('live', 0, 200)).toEqual([0, 2, 3, 4, 5]);
    expect(t.images('movie', 0, 100)).toEqual([300, 301]);
    // Down to the movies: a key starts nothing; once at rest, the movies come first.
    await t.press('DOWN', 'DOWN');
    expect(t.at()).toBe('search · movie 0');
    expect(t.timers.waiting.size).toBe(1);
    t.timers.run();
    // (The channels downloading go on: they are still in view.)
    expect(t.images('movie', 0, 100)).toEqual([300, 301]);
    ['2', '3', '4', '5'].forEach((n) => t.search.imageLoaded(`http://img.test/${n}.png`));
    expect(t.images('movie', 0, 100)).toEqual([300, 301, 302, 303, 304, 305]);
    // The shows below come into view with their row.
    await t.press('DOWN');
    t.timers.run();
    expect(t.search.top.value).toBe(1);
    ['300', '301', '302', '303', '304', '305'].forEach((n) => t.search.imageLoaded(`http://img.test/${n}.png`));
    expect(t.images('series', 0, 50)).toEqual([400, 401, 402, 403, 404, 405]);
    expect(t.images('live', 0, 200)).toEqual([]);
  });

  it('asks the programmes on now of the channels in view once the view rests, in one call, and again only when one ended (step 96p2, W7)', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('lablo');
    await flush();
    // Nothing before the rest.
    expect(engine.guideAsks).toEqual([]);
    expect(t.search.onNow(0)).toBeUndefined();
    t.timers.run();
    // The six channels in view, at the screen's time; never the movies in view below them.
    expect(engine.guideAsks).toEqual([{ keys: [0, 1, 2, 3, 4, 5], at: 10_000 }]);
    expect(t.search.pending.value).toBeGreaterThan(0);
    const drawn = t.search.drawn.value;
    await flush();
    expect(t.search.drawn.value).toBe(drawn + 1);
    expect([0, 1, 2, 3, 4, 5].map((i) => t.search.onNow(i))).toEqual(['Show 0', 'Show 1', 'Show 2', 'Show 3', undefined, 'Show 5']);
    // A move inside the view asks nothing; one that shows the seventh asks it alone.
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('search · live 1');
    t.timers.run();
    expect(engine.guideAsks).toHaveLength(1);
    for (let i = 2; i <= 6; i += 1) await t.press('RIGHT');
    expect(t.at()).toBe('search · live 6');
    t.timers.run();
    expect(engine.guideAsks.slice(1)).toEqual([{ keys: [6], at: 10_000 }]);
    // Movies' tiles have no programme.
    expect(engine.guideAsks.every((ask) => ask.keys.every((n) => n < 300))).toBe(true);
  });

  it('asks a channel again once its programme ended, never one with no guide, and drops answers for a closed screen (step 96p2)', async () => {
    const engine = new FakeEngine();
    // (The screen's time is 10 000: every programme on now ended.)
    engine.showEnds = 9_000;
    const t = await opened(engine);
    t.search.setQuery('lablo');
    await flush();
    t.timers.run();
    await flush();
    await t.press('DOWN');
    expect(t.at()).toBe('search · live 0');
    t.timers.run();
    // Again, but the fifth (no guide, nothing to come).
    expect(engine.guideAsks.map((ask) => ask.keys)).toEqual([
      [0, 1, 2, 3, 4, 5],
      [0, 1, 2, 3, 5],
    ]);
    await flush();
    // An answer on its way when the screen closes is dropped; the next opening asks again.
    engine.hold.add('nowNext');
    await t.press('RIGHT');
    t.timers.run();
    expect(engine.held.nowNext).toHaveLength(1);
    await t.press('BACK', 'BACK');
    expect(t.search.screen.value).toBeNull();
    // (Asked before the close, it comes after the next opening.)
    engine.showEnds = 20_000;
    t.search.open();
    t.search.setQuery('lablo');
    await flush();
    engine.held.nowNext.splice(0).forEach((h) => h.resolve());
    await flush();
    expect(t.search.onNow(0)).toBeUndefined();
    engine.hold.delete('nowNext');
    t.timers.run();
    expect(engine.guideAsks.map((ask) => ask.keys).slice(3)).toEqual([[0, 1, 2, 3, 4, 5]]);
    await flush();
    expect(t.search.onNow(0)).toBe('Show 0');
  });

  it('asks two images at a time on a low tier', async () => {
    const t = await opened(new FakeEngine(), 'low');
    t.search.setQuery('movie');
    await flush();
    t.timers.run();
    expect(t.images('movie', 0, 100)).toEqual([300, 301]);
  });

  it('searches the text again after a catalog swap, keeping the focus’s tile', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    // Nothing typed: nothing to search.
    t.search.catalogChanged();
    await flush();
    expect(engine.finds).toEqual([]);
    t.search.setQuery('movie');
    await flush();
    await t.press('DOWN', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('search · movie 2');
    engine.hold = new Set(['find']);
    t.search.catalogChanged();
    expect(t.search.status.value).toBe('ready');
    await flush();
    engine.release();
    await flush();
    expect(engine.finds.map((f) => f.query)).toEqual(['movie', 'movie', 'movie', 'movie', 'movie', 'movie']);
    expect(t.at()).toBe('search · movie 2');
    expect(t.search.status.value).toBe('ready');
    // The swapped catalog has nothing for the text: the focus leaves the empty row for the field.
    t.search.setQuery('movie 999');
    t.search.catalogChanged();
    await flush();
    engine.release();
    await flush();
    expect(t.search.count.value).toBe(0);
    expect(t.at()).toBe('search · field 0');
    // Closed: nothing.
    await t.press('BACK');
    expect(t.search.screen.value).toBeNull();
    const finds = engine.finds.length;
    t.search.catalogChanged();
    expect(engine.finds.length).toBe(finds);
  });

  it('moves down from the field to the first row with tiles when the keyboard says done', async () => {
    const t = await opened();
    await t.press('OK');
    const field = t.search.editor.field(SEARCH_FIELD_ID);
    field.onEditInput();
    t.search.setQuery('movie 31');
    await flush();
    field.onEditKey({ key: 'Enter', keyCode: 13, preventDefault: () => undefined, stopPropagation: () => undefined });
    await flush();
    expect(t.at()).toBe('search · movie 0');
    expect(t.input.blurred).toBe(1);
  });

  it('cancels its search and follows nothing once disposed', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    engine.hold = new Set(['find']);
    t.search.setQuery('live');
    await flush();
    t.search.dispose();
    expect(engine.tokens[0]!.cancelled).toBe(true);
    // A cancelled search's rejection changes nothing.
    expect(t.search.status.value).toBe('searching');
    expect(t.timers.waiting.size).toBe(0);
    engine.honoursCancel = false;
    t.search.open();
    expect(engine.profiles).toBe(1);
    t.search.catalogChanged();
    t.search.setFilter('movie');
    await flush();
    expect(engine.finds.length).toBe(3);
    // It lets go of the navigator (its editor too).
    expect(t.following()).toBe(0);
    // Closed after the dispose, it opens no more.
    await t.press('BACK');
    expect(t.at()).toBe('live · header 0');
    t.search.open();
    await flush();
    expect(t.at()).toBe('live · header 0');
    expect([t.search.screen.value, engine.profiles]).toEqual([null, 1]);
  });

  it('drops the answers that come after the dispose, and reads no page for the keys after it', async () => {
    const engine = new FakeEngine();
    engine.honoursCancel = false;
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    await t.press('DOWN');
    engine.hold = new Set(['find', 'items']);
    for (let i = 0; i < 20; i += 1) await t.press('RIGHT');
    expect(engine.held.items.length).toBe(1);
    t.search.setQuery('live 1');
    await flush();
    t.search.dispose();
    engine.release();
    engine.held.items.shift()!.resolve();
    await flush();
    expect([t.search.answered.value, t.search.count.value]).toEqual(['live', 200]);
    expect(t.search.item('live', 20)).toBeNull();
    engine.hold = new Set();
    const reads = engine.reads.length;
    for (let i = 0; i < 20; i += 1) await t.press('RIGHT');
    expect(engine.reads.length).toBe(reads);
  });

  it('asks the window and one window either side after a catalog swap, and no page past the end', async () => {
    const engine = new FakeEngine();
    const t = await opened(engine);
    t.search.setQuery('movie');
    await flush();
    await t.press('DOWN');
    for (let i = 0; i < 30; i += 1) await t.press('RIGHT');
    expect(t.at()).toBe('search · movie 30');
    engine.reads.length = 0;
    // The window is tiles 23–30: tiles 15–38 are wanted (one window before it, one after), pages 0 and 1.
    t.search.catalogChanged();
    await flush();
    expect(engine.pages()).toEqual([300, 320]);
    // To the last tile: the last page, and none after it.
    for (let i = 30; i < 99; i += 1) await t.press('RIGHT');
    expect(t.at()).toBe('search · movie 99');
    expect(t.tiles('movie', 98, 100)).toEqual(['398', '399']);
    expect(engine.reads.every((r) => r.length > 0)).toBe(true);
    for (let i = 0; i < 99; i += 1) await t.press('LEFT');
    expect(t.at()).toBe('search · movie 0');
    await t.press('UP');
    expect(t.at()).toBe('search · field 0');
  });

  it('asks the new answer’s first page even while the last one’s is on its way, and draws each page read', async () => {
    const engine = new FakeEngine();
    engine.hold = new Set(['items']);
    const t = await opened(engine);
    t.search.setQuery('live');
    await flush();
    expect(engine.held.items.length).toBe(1);
    t.search.setQuery('movie');
    await flush();
    expect(engine.held.items.length).toBe(2);
    const drawn = t.search.drawn.value;
    engine.held.items.pop()!.resolve();
    await flush();
    expect(t.search.drawn.value).toBe(drawn + 1);
    expect(t.tiles('movie', 0, 1)).toEqual(['300']);
    // The older answer's page, coming last, is dropped.
    engine.held.items.pop()!.resolve();
    await flush();
    expect(t.search.drawn.value).toBe(drawn + 1);
    expect(t.tiles('movie', 0, 1)).toEqual(['300']);
    // An older answer's page that fails changes nothing either: the new one's isn't asked twice.
    t.search.setQuery('live');
    await flush();
    t.search.setQuery('series');
    await flush();
    expect(engine.held.items.length).toBe(2);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.held.items.shift()!.reject(new Error('gone'));
    await flush();
    await t.press('DOWN');
    expect(engine.held.items.length).toBe(1);
  });
});

describe('recent searches (step 96p3, ux-pass W8)', () => {
  const recentCount = (t: ReturnType<typeof setup>): number => {
    const zone = t.search.screen.value!.zone(SEARCH_RECENT);
    return zone.kind === 'list' ? zone.count : -1;
  };
  const last = (engine: FakeEngine): string => engine.finds[engine.finds.length - 1]!.query;

  it("lists the viewer's searches under the empty field, then Clear; DOWN goes to them, OK types one and searches it", async () => {
    const engine = new FakeEngine();
    engine.doc = { ...engine.doc, searches: ['movie 30', 'series'] };
    const t = await opened(engine);
    expect(t.search.recent.value).toEqual(['movie 30', 'series']);
    expect(recentCount(t)).toBe(3);
    expect(t.at()).toBe('search · field 0');
    await t.press('DOWN');
    expect(t.at()).toBe('search · recent 0');
    await t.press('DOWN', 'DOWN');
    expect(t.at()).toBe('search · recent 2');
    // UP from the first goes to the field (the category's line is empty), and so does Back.
    await t.press('UP', 'UP', 'UP');
    expect(t.at()).toBe('search · field 0');
    await t.press('DOWN', 'BACK');
    expect(t.at()).toBe('search · field 0');
    expect(t.search.screen.value).not.toBeNull();
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.search.query.value).toBe('series');
    expect(last(engine)).toBe('series');
    // Typed: no recent searches, the focus on the field; DOWN goes to the tiles.
    expect(t.search.recent.value).toEqual([]);
    expect(recentCount(t)).toBe(0);
    expect(t.at()).toBe('search · field 0');
    await t.press('DOWN');
    expect(t.at()).toBe('search · series 0');
    // Picked, not opened: nothing kept.
    expect(engine.edits).toEqual([]);
  });

  it('hides them while something is typed, and shows them again when the field is empty', async () => {
    const engine = new FakeEngine();
    engine.doc = { ...engine.doc, searches: ['news'] };
    engine.hold.add('profile');
    const t = await opened(engine);
    // Typed before the profile is read: none on show once it is.
    t.search.setQuery('lab');
    engine.held.profile.splice(0).forEach((h) => h.resolve());
    await flush();
    expect(t.search.recent.value).toEqual([]);
    t.search.setQuery('');
    await flush();
    expect(t.search.recent.value).toEqual(['news']);
    expect(recentCount(t)).toBe(2);
  });

  it('keeps the text when a tile found for it is opened, not as it is typed; the next opening lists it first', async () => {
    const engine = new FakeEngine();
    engine.doc = { ...engine.doc, searches: ['old'] };
    const t = await opened(engine);
    t.search.setQuery('m');
    t.search.setQuery('movie 3');
    await flush();
    expect(engine.edits).toEqual([]);
    await t.press('DOWN', 'OK');
    expect(t.select).toHaveBeenCalledTimes(1);
    expect(engine.edits).toEqual([{ kind: 'search', text: 'movie 3' }]);
    expect(engine.doc.searches).toEqual(['movie 3', 'old']);
    // Back to the field, the text gone: the kept one first.
    await t.press('BACK');
    t.search.setQuery('');
    await flush();
    expect(t.search.recent.value).toEqual(['movie 3', 'old']);
    await t.press('BACK');
    expect(t.search.screen.value).toBeNull();
    t.search.open();
    await flush();
    expect(t.search.recent.value).toEqual(['movie 3', 'old']);
  });

  it("keeps none for a kids viewer: its edit is refused, and none show", async () => {
    const engine = new FakeEngine();
    engine.kids = true;
    const t = await opened(engine);
    expect(recentCount(t)).toBe(0);
    t.search.setQuery('movie 3');
    await flush();
    await t.press('DOWN', 'OK');
    expect(engine.edits).toEqual([{ kind: 'search', text: 'movie 3' }]);
    await t.press('BACK');
    t.search.setQuery('');
    await flush();
    expect(t.search.recent.value).toEqual([]);
    // DOWN from the field passes the empty zone.
    await t.press('DOWN');
    expect(t.at()).toBe('search · field 0');
  });

  it('clears them on the last row: the field goes from the profile, the focus to the field', async () => {
    const engine = new FakeEngine();
    engine.doc = { ...engine.doc, searches: ['news', 'sport'] };
    const t = await opened(engine);
    await t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('search · recent 2');
    await t.press('OK');
    expect(engine.edits).toEqual([{ kind: 'searchesClear' }]);
    expect(engine.doc).not.toHaveProperty('searches');
    expect(t.search.recent.value).toEqual([]);
    expect(t.at()).toBe('search · field 0');
    expect(t.search.query.value).toBe('');
  });
});
