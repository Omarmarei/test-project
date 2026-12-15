import type { VNode } from 'preact';
import type { CatalogItem, ContentKey, ContentKind, SearchHit, SearchResult } from '@lablo/core';
import type { EpgNowNext, ItemRef, LoadedProfile, SearchRequest } from '@lablo/data';
import { emptyProfile } from '@lablo/data';
import type { Focus, ItemBinding } from '@lablo/ui';
import { LAYOUT, bindFocus, createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n, loadLanguage } from '../i18n';
import type { SearchFrom } from './search-state';
import { SEARCH, createSearch } from './search-state';
import { SearchScreen, SearchTile, countText, scopeText, searchHint } from './SearchScreen';

/**
 * The search screen as drawn (RELAY step 28a; tiles and the kind filter, step 92d): the page in
 * each state and its tiles, called as functions over a real search (their components are not
 * expanded). The e2e draws the mock's catalog in English and Arabic; this covers what the mock
 * has none of.
 */

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const byClass = (root: unknown, cls: string): VNode[] => walk(root).filter((v) => String((v.props as Props).class ?? '').split(' ').indexOf(cls) !== -1);
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => (v.props as Props)['data-testid'] === id || (v.props as Props).testId === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};
const props = (node: VNode | undefined): Props => node!.props as Props;

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

function found(kind: ContentKind, name: string, url = 'http://panel.test/1.ts', logo: string | null = null): CatalogItem {
  return {
    key: `x:s1:${kind}:${name}`,
    src: 's1',
    kind,
    name,
    normName: name.toLowerCase(),
    group: '',
    url,
    logo,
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

/** The catalog: a channel, a movie with a poster, a show and a playlist's episode. */
const ITEMS: CatalogItem[] = [
  found('live', 'قناة الاختبار'),
  found('movie', 'Sintel', 'http://panel.test/2.mp4', 'http://img.test/sintel.jpg'),
  found('series', 'Lablo Test Series', ''),
  found('series', 'Lablo Show S01 E01'),
];

function hit(i: number): SearchHit {
  return { src: 's1', kind: ITEMS[i]!.kind, gen: 1, index: i, catIdx: 0, chunk: 0, slot: i, match: 'word', favourite: false };
}

interface Options {
  /** Hits per kind (default: the catalog's of that kind), each of its items again and again; `total` matched per kind. */
  readonly count?: number;
  readonly total?: number;
  readonly fail?: boolean;
  readonly hold?: boolean;
  /** Opened from a screen (step 92e). */
  readonly from?: SearchFrom;
  /** The channel's number from the provider (its `chno`), and its place in the provider's whole list (step 96p2; default: none, unknown). */
  readonly chno?: number;
  readonly place?: number;
  /** The viewer's recent searches (step 96p3; default: none). */
  readonly searches?: string[];
}

async function draw(options: Options = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 5 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const engine = {
    profile: (): Promise<LoadedProfile | null> =>
      Promise.resolve({ doc: options.searches === undefined ? emptyProfile() : { ...emptyProfile(), searches: options.searches }, newer: false, migratedFrom: null }),
    editProfile: (): Promise<boolean> => Promise.resolve(true),
    find: (req: SearchRequest): Promise<SearchResult> => {
      if (options.fail === true) return Promise.reject(new Error('worker gone'));
      if (options.hold === true) return new Promise<SearchResult>(() => undefined);
      const mine: number[] = [];
      ITEMS.forEach((item, i) => {
        if (req.kinds === undefined || req.kinds.indexOf(item.kind) !== -1) mine.push(i);
      });
      const count = options.count ?? mine.length;
      const hits: SearchHit[] = [];
      for (let i = 0; i < count && mine.length > 0; i += 1) hits.push(hit(mine[i % mine.length]!));
      return Promise.resolve({ query: req.query, hits, total: options.total ?? count });
    },
    items: (refs: ItemRef[]): Promise<(CatalogItem | null)[]> =>
      Promise.resolve(refs.map((r) => (r.slot === 0 && options.chno !== undefined ? { ...ITEMS[0]!, chno: options.chno } : (ITEMS[r.slot] ?? null)))),
    // The channel's programme on now (step 96p2).
    nowNext: (keys: ContentKey[]): Promise<EpgNowNext[]> =>
      Promise.resolve(keys.map((key) => ({ key, epgSrc: 's1', channel: 'c', method: null, now: { start: 0, end: 5000, title: 'نشرة الأخبار', sub: '', desc: '', category: '', episode: '', flags: 0 }, next: null }))),
  };
  let rest: (() => void) | null = null;
  const timers = {
    set: (run: () => void): unknown => {
      rest = run;
      return 1;
    },
    clear: (): void => {
      rest = null;
    },
  };
  const search = createSearch({
    nav,
    engine,
    select: () => undefined,
    platform: { textKey: () => null, onSoftKeyboard: () => () => undefined },
    timers,
    now: () => 1000,
    place: (at) => (options.place === undefined || at.kind !== 'live' ? -1 : options.place),
  });
  search.open(options.from);
  await flush();
  const binding = bindFocus(nav);
  const focus = (): Focus => nav.snapshot();
  return {
    nav,
    search,
    page: (locale = 'en-US') => SearchScreen({ search, i18n: appI18n(locale, { isolate: false }), binding, focus: focus() }),
    rest: (): void => rest?.(),
  };
}

const item = (state: ItemBinding['state']): ItemBinding => ({ state, onHover: () => undefined, onPress: () => undefined });
const ar = appI18n('ar-SA', { isolate: false });

describe('the search screen as drawn (steps 28a and 92d)', () => {
  it('draws the recent searches while nothing is typed (step 96p3): a row each as typed, then "Clear recent searches"', async () => {
    const none = await draw();
    expect(none.page()!.props['data-recent']).toBe(0);
    expect(byTestId(none.page(), 'search-recent')).toEqual([]);
    const t = await draw({ searches: ['قناة الأخبار', 'Sport'] });
    t.nav.handle('DOWN');
    const page = t.page();
    expect(page!.props).toMatchObject({ 'data-recent': 2, 'data-zone': 'recent', 'data-index': 0 });
    expect(textOf(byClass(byTestId(page, 'search-recent'), 'search__shelf-title'))).toBe('Recent searches');
    const rows = [0, 1].map((i) => props(byTestId(page, `search-recent-${i}`)[0]));
    expect(rows.map((r) => [r.name, r.state])).toEqual([
      ['قناة الأخبار', 'focused'],
      ['Sport', 'idle'],
    ]);
    expect(props(byTestId(page, 'search-recent-clear')[0])).toMatchObject({ name: 'Clear recent searches', state: 'idle' });
    expect(props(byTestId(t.page('ar-SA'), 'search-recent-clear')[0]).name).toBe('مسح عمليات البحث الأخيرة');
    expect(textOf(byClass(byTestId(t.page('ar-SA'), 'search-recent'), 'search__shelf-title'))).toBe('عمليات البحث الأخيرة');
    // Typed: none drawn.
    t.search.setQuery('x');
    expect(byTestId(t.page(), 'search-recent')).toEqual([]);
    expect(t.page()!.props['data-recent']).toBe(0);
  });

  it('draws nothing once closed', async () => {
    const t = await draw();
    t.nav.handle('BACK');
    expect(t.page()).toBeNull();
  });

  it('opens with the title, the field and its hint, the filters with "All" chosen, and no count or tiles', async () => {
    const t = await draw();
    const page = t.page();
    expect(page!.props).toMatchObject({ 'data-testid': 'search-screen', 'data-status': 'idle', 'data-answered': '', 'data-filter': 'all', 'data-layout': 'all', 'data-rows': '', 'data-count': 0, 'data-total': 0, 'data-pending': 0, 'data-editing': '', 'data-screen': 'search', 'data-zone': 'field', 'data-index': 0 });
    expect(textOf(byClass(page, 'search__title'))).toBe('Search');
    const [field] = byTestId(page, 'search-field');
    expect(field!.props).toMatchObject({ id: 'search-field', label: 'Channels, movies and series', value: '', hint: 'Part of a name, in any language', error: null });
    const filters = ['all', 'live', 'movie', 'series'].map((f) => props(byTestId(page, `search-filter-${f}`)[0]));
    expect(filters.map((f) => [f.label, f.selected, f.state])).toEqual([
      // (The zone's place: where RIGHT from the field lands.)
      ['All', true, 'memory'],
      ['Channels', false, 'idle'],
      ['Movies', false, 'idle'],
      ['Series', false, 'idle'],
    ]);
    expect(['all', 'live', 'movie', 'series'].map((f) => props(byTestId(t.page('ar-SA'), `search-filter-${f}`)[0]).label)).toEqual(['الكل', 'القنوات', 'أفلام', 'مسلسلات']);
    expect(byTestId(page, 'search-count')).toHaveLength(0);
    expect(byTestId(page, 'search-spinner')).toHaveLength(0);
    expect(byClass(page, 'search__body')).toHaveLength(0);
    expect(byTestId(page, 'search-results')).toHaveLength(0);
    // The focus on a filter.
    t.nav.handle('RIGHT');
    expect(props(byTestId(t.page(), 'search-filter-all')[0]).state).toBe('focused');
  });

  it('spins while the first answer is on its way', async () => {
    const t = await draw({ hold: true });
    t.search.setQuery('lablo');
    await flush();
    const page = t.page();
    expect((page!.props as Props)['data-status']).toBe('searching');
    expect(byTestId(page, 'search-spinner')).toHaveLength(1);
    expect((byTestId(page, 'search-field')[0]!.props as Props).value).toBe('lablo');
  });

  it('counts the results in the header, and draws "All" as a row per kind with its title and count, two in view', async () => {
    const t = await draw();
    t.search.setQuery('lablo');
    await flush();
    const page = t.page();
    expect(page!.props).toMatchObject({ 'data-status': 'ready', 'data-answered': 'lablo', 'data-layout': 'all', 'data-rows': 'live movie series', 'data-top': 0, 'data-count': 4, 'data-total': 4 });
    expect(textOf(byTestId(page, 'search-count'))).toBe('4 results');
    expect(props(byTestId(page, 'search-count')[0])['data-n']).toBe(4);
    expect(textOf(byTestId(t.page('ar-SA'), 'search-count'))).toBe('4 نتائج');
    // Channels and Movies in view; Series below.
    expect(byClass(page, 'search__shelf').map((s) => props(s)['data-testid'])).toEqual(['search-row-live', 'search-row-movie']);
    expect(textOf(byClass(byTestId(page, 'search-row-live'), 'search__shelf-name'))).toBe('Channels');
    expect(textOf(byTestId(page, 'search-row-live-count'))).toBe('1');
    expect(byTestId(page, 'search-live')[0]!.props).toMatchObject({ zone: 'live', itemSize: LAYOUT.tileWidth, gap: SEARCH.tileGap, screen: t.search.screen.value });
    expect(byTestId(page, 'search-movie')[0]!.props).toMatchObject({ zone: 'movie', itemSize: LAYOUT.posterWidth, gap: SEARCH.tileGap });
    expect(byTestId(page, 'search-results')).toHaveLength(0);
    // Down to the shows: Movies and Series in view.
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    const below = t.page('ar-SA');
    expect((below!.props as Props)['data-top']).toBe(1);
    expect(byClass(below, 'search__shelf').map((s) => props(s)['data-testid'])).toEqual(['search-row-movie', 'search-row-series']);
    expect(textOf(byClass(byTestId(below, 'search-row-series'), 'search__shelf-name'))).toBe('المسلسلات');
    expect(textOf(byTestId(below, 'search-row-series-count'))).toBe('2');
  });

  it('draws a kind alone as a grid of its tiles', async () => {
    const t = await draw();
    t.search.setQuery('lablo');
    t.search.setFilter('movie');
    await flush();
    const page = t.page();
    expect(page!.props).toMatchObject({ 'data-filter': 'movie', 'data-layout': 'movie', 'data-rows': 'movie', 'data-count': 1 });
    expect(props(byTestId(page, 'search-filter-movie')[0]).selected).toBe(true);
    expect(props(byTestId(page, 'search-filter-all')[0]).selected).toBe(false);
    expect(byClass(page, 'search__shelf')).toHaveLength(0);
    expect(byTestId(page, 'search-results')[0]!.props).toMatchObject({ zone: 'results', itemWidth: LAYOUT.posterWidth, itemHeight: LAYOUT.posterHeight, columnGap: SEARCH.tileGap, rowGap: SEARCH.tileGap });
    t.search.setFilter('live');
    await flush();
    expect(byTestId(t.page(), 'search-results')[0]!.props).toMatchObject({ itemWidth: LAYOUT.tileWidth, itemHeight: LAYOUT.tileHeight });
  });

  it('names the category Search was opened on, with "Search everything", until it is dropped (step 92e)', async () => {
    // (A French or Spanish catalog reads English until its file has loaded.)
    expect(await loadLanguage('fr')).toBe('fr');
    expect(await loadLanguage('es')).toBe('es');
    const t = await draw({ from: { kind: 'movie', category: { name: 'Action', parts: [{ src: 's1', catIdx: 0 }] } } });
    t.search.setQuery('lablo');
    await flush();
    const page = t.page();
    expect(page!.props).toMatchObject({ 'data-filter': 'movie', 'data-scoped': 'true', 'data-layout': 'movie', 'data-zone': 'field' });
    expect(props(byTestId(page, 'search-filter-movie')[0]).selected).toBe(true);
    expect(textOf(byTestId(page, 'search-scope-name'))).toBe('In Action');
    expect(textOf(byTestId(t.page('ar-SA'), 'search-scope-name'))).toBe('في Action');
    expect(textOf(byTestId(t.page('fr-FR'), 'search-scope-name'))).toBe('Dans Action');
    expect(textOf(byTestId(t.page('es-ES'), 'search-scope-name'))).toBe('En Action');
    const button = (locale?: string): Props => props(byTestId(t.page(locale), 'search-everything')[0]);
    // (The zone's place: its one button.)
    expect([button().label, button().state, button('ar-SA').label, button('fr-FR').label, button('es-ES').label]).toEqual(['Search everything', 'memory', 'ابحث في كل شيء', 'Tout rechercher', 'Buscar en todo']);
    // The line sits between the field and the grid.
    const order = walk(page)
      .map((v) => (v.props as Props)['data-testid'] ?? (v.props as Props).testId)
      .filter((id) => id === 'search-field' || id === 'search-scope' || id === 'search-results');
    expect(order).toEqual(['search-field', 'search-scope', 'search-results']);
    // DOWN from the field: the button has the focus.
    t.nav.handle('DOWN');
    expect(button().state).toBe('focused');
    expect((t.page()!.props as Props)['data-zone']).toBe('scope');
    // OK on it: "All", no line, the focus on the field.
    t.nav.handle('OK');
    await flush();
    const wide = t.page();
    expect(wide!.props).toMatchObject({ 'data-filter': 'all', 'data-scoped': 'false', 'data-layout': 'all', 'data-zone': 'field' });
    expect(byTestId(wide, 'search-scope')).toHaveLength(0);
    expect(byTestId(wide, 'search-everything')).toHaveLength(0);
  });

  it('names a group the playlist didn’t name as its screen’s rail does (step 92e)', () => {
    const en = appI18n('en-US', { isolate: false });
    const unnamed = { name: '', parts: [{ src: 's1', catIdx: 3 }] };
    expect([scopeText(en, unnamed, 'live'), scopeText(en, unnamed, 'movie'), scopeText(en, unnamed, 'series')]).toEqual(['In Other channels', 'In Other movies', 'In Other series']);
    expect(scopeText(ar, unnamed, 'movie')).toBe(`في ${ar.t('movies.noGroup')}`);
    expect(scopeText(en, { name: 'Drama', parts: [] }, 'series')).toBe('In Drama');
  });

  it('draws no category line when Search opens on a kind alone, or for another filter', async () => {
    const t = await draw({ from: { kind: 'live' } });
    expect(t.page()!.props).toMatchObject({ 'data-filter': 'live', 'data-scoped': 'false' });
    expect(byTestId(t.page(), 'search-scope')).toHaveLength(0);
    const u = await draw({ from: { kind: 'series', category: { name: 'Drama', parts: [{ src: 's1', catIdx: 2 }] } } });
    expect(byTestId(u.page(), 'search-scope')).toHaveLength(1);
    u.search.setFilter('movie');
    await flush();
    expect(byTestId(u.page(), 'search-scope')).toHaveLength(0);
  });

  it('says how many matched when a list is cut', async () => {
    const t = await draw({ count: 200, total: 5432 });
    t.search.setFilter('movie');
    t.search.setQuery('a');
    await flush();
    expect(textOf(byTestId(t.page(), 'search-count'))).toBe('The best 200 of 5,432');
    expect(countText(ar, t.search)).toBe('أفضل 200 من 5,432');
    // "All": every kind's.
    t.search.setFilter('all');
    await flush();
    expect(textOf(byTestId(t.page(), 'search-count'))).toBe('The best 600 of 16,296');
    expect(textOf(byTestId(t.page(), 'search-row-live-count'))).toBe('5,432');
  });

  it('says when nothing has the words, and when the search failed', async () => {
    const none = await draw({ count: 0 });
    none.search.setQuery('zzz');
    await flush();
    expect(textOf(byTestId(none.page(), 'search-count'))).toBe('0 results');
    expect((byTestId(none.page(), 'search-field')[0]!.props as Props).hint).toBe('Nothing has these words.');
    expect(byClass(none.page(), 'search__body')).toHaveLength(0);
    expect(searchHint(ar, none.search)).toBe('لا يوجد ما يحتوي هذه الكلمات.');
    // One found: the hint stays.
    const one = await draw({ count: 1 });
    one.search.setFilter('live');
    one.search.setQuery('lablo');
    await flush();
    expect(textOf(byTestId(one.page(), 'search-count'))).toBe('1 result');
    expect((byTestId(one.page(), 'search-field')[0]!.props as Props).hint).toBe('Part of a name, in any language');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = await draw({ fail: true });
    failed.search.setQuery('zzz');
    await flush();
    const page = failed.page();
    expect((byTestId(page, 'search-field')[0]!.props as Props).error).toBe("Couldn't search your sources.");
    expect((byTestId(page, 'search-field')[0]!.props as Props).hint).toBe('Part of a name, in any language');
    expect(byTestId(page, 'search-count')).toHaveLength(0);
    vi.restoreAllMocks();
  });

  it('draws a channel’s tile with its logo’s place, a poster with its image once at rest, and a playlist episode’s mark under its name', async () => {
    const t = await draw();
    t.search.setQuery('lablo');
    await flush();
    const channel = SearchTile({ search: t.search, kind: 'live', index: 0, item: item('focused') });
    expect(channel.props).toMatchObject({ class: 'search__channel', title: 'قناة الاختبار', keepEnd: true, image: undefined, onImageLoad: undefined, state: 'focused', testId: 'result-live-0' });
    // No number (no `chno`, its place unknown), and no programme before the view rests.
    expect(props(channel).badge).toBeUndefined();
    expect(props(channel).subtitle).toBeUndefined();
    // The poster waits for the view to rest.
    expect(SearchTile({ search: t.search, kind: 'movie', index: 0, item: item('idle') }).props).toMatchObject({ poster: true, title: 'Sintel', subtitle: undefined, image: undefined, testId: 'result-movie-0' });
    t.rest();
    // (The programmes on now come in.)
    await flush();
    // The channel's programme on now, the provider's text (step 96p2).
    expect(SearchTile({ search: t.search, kind: 'live', index: 0, item: item('idle') }).props).toMatchObject({ subtitle: 'نشرة الأخبار', providerSubtitle: true });
    const movie = SearchTile({ search: t.search, kind: 'movie', index: 0, item: item('memory') });
    expect(movie.props).toMatchObject({ poster: true, image: 'http://img.test/sintel.jpg', state: 'memory' });
    expect(t.search.pending.value).toBe(1);
    (props(movie).onImageLoad as () => void)();
    expect(t.search.pending.value).toBe(0);
    // A failed image: the name on the tile's background from then on.
    (props(movie).onImageError as () => void)();
    expect(props(SearchTile({ search: t.search, kind: 'movie', index: 0, item: item('idle') })).image).toBeUndefined();
    expect(SearchTile({ search: t.search, kind: 'series', index: 0, item: item('idle') }).props).toMatchObject({ poster: true, title: 'Lablo Test Series', subtitle: undefined, testId: 'result-series-0' });
    expect(SearchTile({ search: t.search, kind: 'series', index: 1, item: item('idle') }).props).toMatchObject({ title: 'Lablo Show', subtitle: 'S01 E01' });
    // A tile not read yet: its box alone.
    expect(SearchTile({ search: t.search, kind: 'series', index: 9, item: item('idle') }).props).toMatchObject({ title: '', subtitle: undefined, image: undefined });
  });

  it('numbers a channel’s tile in its badge corner as the live list does: the provider’s number, else its place (step 96p2, W7)', async () => {
    const badge = async (options: Options): Promise<string | undefined> => {
      const t = await draw(options);
      t.search.setQuery('lablo');
      await flush();
      const tile = SearchTile({ search: t.search, kind: 'live', index: 0, item: item('idle') });
      const mark = props(tile).badge as VNode | undefined;
      if (mark !== undefined) expect(props(mark).class).toBe('search__number');
      return mark === undefined ? undefined : textOf(mark);
    };
    // Its `chno` (the provider's, or the one the user gave it) wins over its place.
    expect(await badge({ chno: 12, place: 40 })).toBe('12');
    // Without one: its place in the provider's whole list, counted from 1.
    expect(await badge({ place: 40 })).toBe('41');
    expect(await badge({ place: 0 })).toBe('1');
    // Neither: no badge.
    expect(await badge({})).toBeUndefined();
  });
});
