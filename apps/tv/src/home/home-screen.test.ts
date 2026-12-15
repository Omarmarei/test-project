import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { CatalogItem } from '@lablo/core';
import type { KeyItemsRequest, LastChannel, LoadedProfile, RecentItem, RecentRequest, SourceRecord } from '@lablo/data';
import type { Reminder } from '@lablo/data/client';
import type { Focus, ItemBinding } from '@lablo/ui';
import { LAYOUT, bindFocus, createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { ProgrammeDialog } from '../guide/ProgrammeDialog';
import { appI18n, loadLanguage } from '../i18n';
import type { Timers } from '../live/live-state';
import type { ShelfId } from './home-state';
import { HOME, HOME_CHANNELS, HOME_COMING, HOME_CONTINUE, HOME_DETAILS, HOME_HEADER, HOME_MORE, HOME_MOVIES, HOME_SERIES, SHELF_ORDER, createHome } from './home-state';
import { HomeScreen, MORE_TEXT, SHELF_TITLES, comingWhen } from './HomeScreen';
import type { MoreTile } from './home-more';
import { MORE_ICONS } from './more-icons';
import { HeaderButtons } from '../live/HeaderButtons';
import { HEADER_HOME } from '../live/live-state';

/**
 * Home as drawn (RELAY step 28b1): the page in each state and its tiles, called as functions over
 * a real Home (its components are not expanded). The e2e draws the mock's catalog in English and
 * Arabic; this covers what the mock has none of.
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
const props = (v: VNode): Props => v.props as Props;
const byClass = (root: unknown, cls: string): VNode[] => walk(root).filter((v) => String(props(v).class ?? '').split(' ').indexOf(cls) !== -1);
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => props(v)['data-testid'] === id || props(v).testId === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(props(node as VNode).children);
};

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

function made(kind: 'movie' | 'series', n: number, name: string, url = ''): CatalogItem {
  return {
    key: `x:s1:${kind}:${n}`,
    src: 's1',
    kind,
    name,
    normName: '',
    group: '',
    url,
    logo: `http://img.test/${n}.jpg`,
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

const S1: SourceRecord = { id: 's1', type: 'm3u', name: 'Home', url: 'http://lists.test/a.m3u', added: 1 };
/** Left part way: a playlist's episode (its mark under its name) and a movie. */
const LEFT = [made('series', 1, 'Lablo Show S01 E02', 'http://lists.test/e.mp4'), made('movie', 2, 'Sintel')];

/** Timers that run when `rest` says (the view rested). */
function heldTimers() {
  let waiting: (() => void)[] = [];
  const timers: Timers = {
    set: (run) => {
      waiting.push(run);
      return waiting.length;
    },
    clear: () => {
      waiting = [];
    },
  };
  return {
    timers,
    rest(): void {
      const run = waiting;
      waiting = [];
      for (const r of run) r();
    },
  };
}

/** A channel played last (step 28b2): its name ends like an episode's, which a channel tile keeps whole. */
const CHANNEL: LastChannel = {
  item: { ...made('movie', 7, 'Lablo News S01 E02'), key: 'x:s1:live:7', kind: 'live', logo: 'http://img.test/live/7.png' },
  number: 7,
  category: { src: 's1', name: 'News' },
  index: 6,
  started: 1,
};

/** The page's clock: a Monday, 18:05 on the TV's own clock (local time: "Today" is the TV's day). */
const NOW = new Date(2026, 10, 16, 18, 5).getTime();
const MIN = 60_000;
const at = (date: Date): number => date.getTime() / MIN;

/** Live channels as the catalog gives them (step 68e2): one with a logo, one without. */
const LOGO = { ...made('movie', 8, 'Lablo Test 1'), key: 'x:s1:live:8', kind: 'live' as const, logo: 'http://img.test/live/8.png' };
const BARE = { ...made('movie', 9, 'Lablo Test 2'), key: 'x:s1:live:9', kind: 'live' as const, logo: null };
const LIVE: Record<string, CatalogItem> = { [LOGO.key]: LOGO, [BARE.key]: BARE };

/** "Coming up for you"'s reminders: on air, later today, tomorrow (a Tuesday), and an untitled one. */
const REMINDERS: Reminder[] = [
  { key: BARE.key, start: at(new Date(2026, 10, 16, 18, 0)), end: at(new Date(2026, 10, 16, 19, 0)), title: 'Clock and Tone' },
  { key: LOGO.key, start: at(new Date(2026, 10, 16, 21, 30)), end: at(new Date(2026, 10, 16, 22, 0)), title: 'Evening news' },
  { key: LOGO.key, start: at(new Date(2026, 10, 17, 9, 0)), end: at(new Date(2026, 10, 17, 10, 0)), title: '' },
];

async function draw(
  options: { movies?: number; series?: number; left?: boolean; fail?: boolean; hold?: boolean; channels?: LastChannel[]; reminders?: Reminder[]; header?: { who?: boolean; kids?: boolean }; more?: readonly MoreTile[] } = {},
) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 6 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const recent = (kind: 'movie' | 'series', n: number): RecentItem[] => {
    const out: RecentItem[] = [];
    for (let i = 0; i < n; i += 1) out.push({ added: 100 - i, item: made(kind, 10 + i, `${kind} ${i}`) });
    return out;
  };
  const engine = {
    profile: (): Promise<LoadedProfile | null> => {
      if (options.hold === true) return new Promise<LoadedProfile | null>(() => undefined);
      return options.fail === true ? Promise.reject(new Error('worker gone')) : Promise.resolve({ doc: { v: 6, sources: [S1] }, newer: false, migratedFrom: null });
    },
    recent: (req: RecentRequest): Promise<RecentItem[]> => Promise.resolve(req.kind === 'movie' ? recent('movie', options.movies ?? 3) : recent('series', options.series ?? 2)),
    // ("Recent channels", step 38b: the query worker gives every live key asked; the ones it knows whole, step 68e2.)
    itemsByKey: (req: KeyItemsRequest): Promise<CatalogItem[]> => Promise.resolve(req.kind === 'live' ? req.keys.map((key) => LIVE[key] ?? ({ key } as CatalogItem)) : LEFT.filter((i) => i.kind === req.kind)),
    programme: () => Promise.resolve(null),
  };
  const shares: Record<string, number> = { [LEFT[0]!.key]: 0.25 };
  const progress = { version: signal(0), share: (k: string) => shares[k], unfinished: () => (options.left === false ? [] : LEFT.map((i) => i.key)) };
  const warn = console.warn;
  console.warn = () => undefined;
  const clock = heldTimers();
  const channels = options.channels;
  const list = signal<readonly Reminder[]>(options.reminders ?? []);
  const coming = { list, reminders: { has: () => true, toggle: () => 'removed' as const }, watch: () => undefined };
  const home = createHome({
    nav,
    engine,
    timers: clock.timers,
    clock: () => NOW,
    progress,
    ...(options.more === undefined ? {} : { more: { tiles: () => Promise.resolve(options.more!), open: () => undefined, hide: () => undefined, used: signal(0) } }),
    ...(channels === undefined ? {} : { channels: { recent: () => channels } }),
    ...(options.reminders === undefined ? {} : { coming }),
    ...(options.header === undefined
      ? {}
      : {
          header: {
            guide: () => undefined,
            movies: () => undefined,
            series: () => undefined,
            search: () => undefined,
            settings: () => undefined,
            ...(options.header.who === true ? { switchViewer: () => undefined } : {}),
            ...(options.header.kids === true ? { kids: true } : {}),
          },
        }),
  });
  home.open();
  await flush();
  console.warn = warn;
  const binding = bindFocus(nav);
  const focus = (): Focus => nav.snapshot();
  return {
    nav,
    home,
    rest: clock.rest,
    page: (locale = 'en-US', clockAt = NOW) => HomeScreen({ home, i18n: appI18n(locale, { isolate: false }), binding, focus: focus(), clock: clockAt }),
  };
}

const item = (state: ItemBinding['state']): ItemBinding => ({ state, onHover: () => undefined, onPress: () => undefined });
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });

/** A shelf's tile `i` as its VirtualList draws it. */
function tile(page: unknown, shelf: ShelfId, i: number, state: ItemBinding['state'] = 'idle'): VNode {
  const list = byTestId(page, `home-${shelf}`)[0]!;
  return (props(list).renderItem as (i: number, item: ItemBinding) => VNode)(i, item(state));
}

describe('Home as drawn (step 28b1)', () => {
  it('titles every shelf in both catalogs', () => {
    expect(Object.keys(SHELF_TITLES)).toEqual(SHELF_ORDER.slice());
    expect(SHELF_ORDER.map((s) => en.t(SHELF_TITLES[s]))).toEqual(['Coming up for you', 'Continue watching', 'Recent channels', 'Recently added movies', 'Recently updated series', 'Get more from Lablo']);
    expect(SHELF_ORDER.map((s) => ar.t(SHELF_TITLES[s]))).toEqual(['برامج قادمة لك', 'متابعة المشاهدة', 'القنوات الأخيرة', 'أفلام أضيفت حديثًا', 'مسلسلات حُدّثت مؤخرًا', 'استفد أكثر من لابلو']);
    expect([en.t('home.open'), ar.t('home.open'), en.t('home.title'), ar.t('home.title')]).toEqual(['Home', 'الرئيسية', 'Home', 'الرئيسية']);
  });

  it('draws the header, then the two shelves in view, each its title over its tiles', async () => {
    const t = await draw();
    const page = t.page();
    expect(props(page as VNode)).toMatchObject({
      class: 'home',
      'data-testid': 'home-screen',
      'data-ready': 'true',
      'data-status': 'ready',
      'data-shelves': 'continue movies series',
      'data-top': 0,
      'data-language': 'en',
      'data-screen': 'home',
      'data-zone': 'continue',
      'data-index': 0,
    });
    expect(textOf(byClass(page, 'home__title'))).toBe('Home');
    expect(textOf(byTestId(page, 'home-clock'))).not.toBe('');
    const shelves = byClass(page, 'home__shelf');
    expect(shelves.map((s) => props(s)['data-testid'])).toEqual(['home-shelf-continue', 'home-shelf-movies']);
    expect(shelves.map((s) => s.key)).toEqual([HOME_CONTINUE, HOME_MOVIES]);
    expect(byClass(page, 'home__shelf-title').map(textOf)).toEqual(['Continue watching', 'Recently added movies']);
    const list = byTestId(page, 'home-continue')[0]!;
    expect(props(list)).toMatchObject({ zone: HOME_CONTINUE, itemSize: LAYOUT.posterWidth, gap: HOME.tileGap, class: 'home__tiles' });
    // In Arabic: its words.
    expect(byClass(t.page('ar-SA'), 'home__shelf-title').map(textOf)).toEqual(['متابعة المشاهدة', 'أفلام أضيفت حديثًا']);
    expect(props(t.page('ar-SA') as VNode)['data-language']).toBe('ar');
    // Down to the series: the shelves move.
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    const moved = t.page();
    expect(props(moved as VNode)).toMatchObject({ 'data-top': 1, 'data-zone': HOME_SERIES });
    expect(byClass(moved, 'home__shelf-title').map(textOf)).toEqual(['Recently added movies', 'Recently updated series']);
  });

  it('draws the live header\'s buttons in its header, "Live TV" where "Home" sits (step 96p1); none without them', async () => {
    const buttonsOf = (page: unknown): VNode | undefined => walk(page).find((v) => v.type === HeaderButtons);
    // (Its buttons, the component called as a function.)
    const expand = (buttons: VNode): unknown => HeaderButtons(buttons.props as unknown as Parameters<typeof HeaderButtons>[0]);
    const ids = (buttons: VNode): unknown[] =>
      walk(expand(buttons))
        .map((v) => props(v).testId)
        .filter((id) => id !== undefined);
    const t = await draw({ header: {} });
    const header = byClass(t.page(), 'home__header')[0]!;
    const buttons = buttonsOf(header)!;
    expect(props(buttons)).toMatchObject({ on: 'home', kids: false, viewerSwitch: false });
    expect(ids(buttons)).toEqual(['home-guide', 'home-movies', 'home-series', 'home-live', 'home-search', 'home-settings']);
    const drawn = expand(buttons);
    expect(props(byTestId(drawn, 'home-live')[0]!).label).toBe('Live TV');
    // On the header's zone: UP from the first shelf focuses "Guide"; "Live TV" is the live header's "Home" place.
    t.nav.handle('UP');
    const focused = expand(buttonsOf(t.page())!);
    expect(props(byTestId(focused, 'home-guide')[0]!).state).toBe('focused');
    expect(props(byTestId(focused, 'home-live')[0]!).state).toBe('idle');
    t.home.screen.value!.focus(HOME_HEADER, HEADER_HOME);
    const onLive = expand(buttonsOf(t.page())!);
    expect(props(byTestId(onLive, 'home-live')[0]!).state).toBe('focused');
    // In Arabic: its words.
    const arabic = expand(buttonsOf(t.page('ar-SA'))!);
    expect(props(byTestId(arabic, 'home-live')[0]!).label).toBe('البث المباشر');
    // "Who's watching?" last; a kids viewer's header has no "Settings".
    const who = await draw({ header: { who: true } });
    expect(ids(buttonsOf(who.page())!)).toEqual(['home-guide', 'home-movies', 'home-series', 'home-live', 'home-search', 'home-settings', 'home-who']);
    const kids = await draw({ header: { who: true, kids: true } });
    expect(props(buttonsOf(kids.page())!)).toMatchObject({ kids: true, viewerSwitch: true });
    expect(ids(buttonsOf(kids.page())!)).toEqual(['home-guide', 'home-movies', 'home-series', 'home-live', 'home-search', 'home-who']);
    // Without them: the title and the clock alone.
    const none = await draw();
    expect(buttonsOf(none.page())).toBeUndefined();
  });

  it("draws a tile's poster tile: the name (an episode's mark under it), its bar, its state", async () => {
    const t = await draw();
    const page = t.page();
    const episode = tile(page, HOME_CONTINUE, 0, 'focused');
    expect(props(episode)).toMatchObject({ poster: true, title: 'Lablo Show', subtitle: 'S01 E02', progress: 0.25, state: 'focused', testId: 'home-continue-0' });
    // No poster yet (asked at the rest): its title on its background.
    expect(props(episode).image).toBeUndefined();
    expect(props(episode).onImageLoad).toBeUndefined();
    const film = tile(page, HOME_CONTINUE, 1);
    expect(props(film)).toMatchObject({ title: 'Sintel', subtitle: undefined, progress: undefined, testId: 'home-continue-1' });
    // Past the shelf's end: an empty tile.
    expect(props(tile(page, HOME_CONTINUE, 5))).toMatchObject({ title: '', subtitle: undefined });
    expect(props(tile(page, HOME_MOVIES, 2))).toMatchObject({ title: 'movie 2', testId: 'home-movies-2' });
  });

  it("draws \"Recent channels\" as a row of channel tiles: the logo whole, the name whole, no bar (step 28b2)", async () => {
    const t = await draw({ left: false, channels: [CHANNEL] });
    const page = t.page();
    expect(props(page as VNode)['data-shelves']).toBe('channels movies series');
    const shelf = byTestId(page, 'home-shelf-channels')[0]!;
    expect(props(shelf).class).toBe('home__shelf home__shelf--channels');
    expect(byClass(page, 'home__shelf-title').map(textOf)).toEqual(['Recent channels', 'Recently added movies']);
    expect(byClass(t.page('ar-SA'), 'home__shelf-title').map(textOf)).toEqual(['القنوات الأخيرة', 'أفلام أضيفت حديثًا']);
    const list = byTestId(page, 'home-channels')[0]!;
    expect(props(list)).toMatchObject({ zone: HOME_CHANNELS, itemSize: LAYOUT.tileWidth, gap: HOME.tileGap, class: 'home__tiles home__tiles--channels' });
    const channel = tile(page, HOME_CHANNELS, 0, 'focused');
    expect(props(channel)).toMatchObject({ class: 'home__channel', title: 'Lablo News S01 E02', state: 'focused', testId: 'home-channels-0' });
    expect(props(channel).poster).toBeUndefined();
    expect(props(channel).subtitle).toBeUndefined();
    expect(props(channel).progress).toBeUndefined();
    expect(props(channel).image).toBeUndefined();
    // Past the shelf's end: an empty tile.
    expect(props(tile(page, HOME_CHANNELS, 3))).toMatchObject({ title: '' });
    // The other shelves keep their poster tiles.
    expect(props(byTestId(page, 'home-movies')[0]!)).toMatchObject({ itemSize: LAYOUT.posterWidth, class: 'home__tiles' });
    expect(props(byTestId(page, 'home-shelf-movies')[0]!).class).toBe('home__shelf');
    // Its logo once the view rested; the screen tells Home when it loads or fails.
    t.rest();
    const rested = tile(t.page(), HOME_CHANNELS, 0);
    expect(props(rested).image).toBe('http://img.test/live/7.png');
    // (The movies' posters download too.)
    const downloading = t.home.pending.value;
    (props(rested).onImageLoad as () => void)();
    expect(t.home.pending.value).toBe(downloading - 1);
    const failing = await draw({ left: false, channels: [CHANNEL] });
    failing.rest();
    (props(tile(failing.page(), HOME_CHANNELS, 0)).onImageError as () => void)();
    expect(props(tile(failing.page(), HOME_CHANNELS, 0)).image).toBeUndefined();
  });

  it('draws a poster once the view rested, and tells Home when it loads or fails', async () => {
    const t = await draw();
    t.rest();
    const page = t.page();
    const first = props(tile(page, HOME_CONTINUE, 0));
    expect(first.image).toBe('http://img.test/1.jpg');
    expect(props(page as VNode)['data-pending']).toBe(5);
    (first.onImageLoad as () => void)();
    expect(t.home.pending.value).toBe(4);
    const second = props(tile(t.page(), HOME_CONTINUE, 1));
    (second.onImageError as () => void)();
    // Failed: its title on its background from now on.
    expect(props(tile(t.page(), HOME_CONTINUE, 1)).image).toBeUndefined();
    expect(props(tile(t.page(), HOME_CONTINUE, 0)).image).toBe('http://img.test/1.jpg');
  });

  it('says it loads, that there is nothing yet, or that the read failed with "Try again"', async () => {
    const loading = await draw({ hold: true });
    const wait = loading.page();
    expect(props(wait as VNode)).toMatchObject({ 'data-ready': 'false', 'data-status': 'loading' });
    expect(props(byTestId(wait, 'home-spinner')[0]!).label).toBe('Loading Home');
    expect(byClass(wait, 'home__shelf')).toEqual([]);
    const empty = await draw({ movies: 0, series: 0, left: false });
    const none = empty.page();
    expect(props(none as VNode)['data-status']).toBe('empty');
    expect(textOf(byTestId(none, 'home-empty'))).toBe('What you watch and what your sources add shows up here.');
    expect(textOf(byTestId(empty.page('ar-SA'), 'home-empty'))).toBe('يظهر هنا ما تشاهده وما تضيفه مصادرك.');
    const failed = await draw({ fail: true });
    const page = failed.page();
    expect(textOf(byTestId(page, 'home-failed'))).toContain("Couldn't read your sources.");
    expect(props(byTestId(page, 'home-retry')[0]!)).toMatchObject({ label: 'Try again', variant: 'primary', state: 'focused' });
  });

  it('draws nothing once closed', async () => {
    const t = await draw();
    t.nav.handle('BACK');
    expect(t.page()).toBeNull();
  });
});

describe('"Coming up for you" as drawn (step 68e2)', () => {
  it('says when a programme starts: "On now" once started, else "Today" or the short weekday, and its time', () => {
    const today = at(new Date(2026, 10, 16, 21, 30));
    expect(comingWhen(en, today, NOW)).toBe(`Today ${en.time(new Date(today * MIN))}`);
    expect(comingWhen(ar, today, NOW)).toBe(`اليوم ${ar.time(new Date(today * MIN))}`);
    // Late tonight is still today; past midnight, the weekday.
    const late = at(new Date(2026, 10, 16, 23, 59));
    expect(comingWhen(en, late, NOW)).toBe(`Today ${en.time(new Date(late * MIN))}`);
    const tomorrow = at(new Date(2026, 10, 17, 0, 0));
    expect(comingWhen(en, tomorrow, NOW)).toBe(`Tue ${en.time(new Date(tomorrow * MIN))}`);
    expect(comingWhen(ar, tomorrow, NOW)).toBe(`${ar.weekday(new Date(tomorrow * MIN), 'short')} ${ar.time(new Date(tomorrow * MIN))}`);
    expect(ar.weekday(new Date(tomorrow * MIN), 'short')).toBe('الثلاثاء');
    // A week on: its weekday, the same as today's.
    const week = at(new Date(2026, 10, 23, 9, 0));
    expect(comingWhen(en, week, NOW)).toBe(`Mon ${en.time(new Date(week * MIN))}`);
    // Started at this very minute, or before: on now.
    expect(comingWhen(en, NOW / MIN, NOW)).toBe('On now');
    expect(comingWhen(en, NOW / MIN - 30, NOW)).toBe('On now');
    expect(comingWhen(ar, NOW / MIN, NOW)).toBe('يُعرض الآن');
    expect(comingWhen(en, NOW / MIN, NOW - 1)).not.toBe('On now');
  });

  it(`gives the tile its own "Today": French's short "Auj." (step 84f: "Aujourd'hui 18 h 08" was cut at Larger text)`, async () => {
    // A French catalog reads English until fr.js has loaded.
    expect(await loadLanguage('fr')).toBe('fr');
    expect(await loadLanguage('es')).toBe('es');
    const fr = appI18n('fr-CA', { isolate: false });
    const es = appI18n('es-US', { isolate: false });
    const today = at(new Date(2026, 10, 16, 21, 30));
    expect(comingWhen(fr, today, NOW)).toBe(`Auj. ${fr.time(new Date(today * MIN))}`);
    expect(comingWhen(es, today, NOW)).toBe(`Hoy ${es.time(new Date(today * MIN))}`);
    // "My teams" keeps the whole word.
    expect(fr.t('follows.today')).toBe("Aujourd'hui");
  });

  it("draws it first, as channel tiles: the programme's title over when it starts, the channel's name until its logo shows", async () => {
    const t = await draw({ reminders: REMINDERS });
    const page = t.page();
    expect(props(page as VNode)).toMatchObject({ 'data-shelves': 'coming continue movies series', 'data-zone': HOME_COMING });
    expect(byClass(page, 'home__shelf-title').map(textOf)).toEqual(['Coming up for you', 'Continue watching']);
    expect(byClass(t.page('ar-SA'), 'home__shelf-title').map(textOf)).toEqual(['برامج قادمة لك', 'متابعة المشاهدة']);
    expect(props(byTestId(page, 'home-shelf-coming')[0]!).class).toBe('home__shelf home__shelf--channels');
    // Where its programmes come from, beside its title only (step 96q1).
    expect(byTestId(page, 'home-coming-note').map(textOf)).toEqual(['From your reminders and My teams']);
    expect(byTestId(t.page('ar-SA'), 'home-coming-note').map(textOf)).toEqual(['من تذكيراتك و«فرقي»']);
    expect(byClass(page, 'home__shelf-head')).toHaveLength(1);
    expect(props(byTestId(page, 'home-coming')[0]!)).toMatchObject({ zone: HOME_COMING, itemSize: LAYOUT.tileWidth, gap: HOME.tileGap, class: 'home__tiles home__tiles--channels' });
    // On air: "On now"; no logo: the channel's name at the top, the provider's text.
    const onAir = tile(page, HOME_COMING, 0, 'focused');
    expect(props(onAir)).toMatchObject({ class: 'home__programme', title: 'Clock and Tone', subtitle: 'On now', state: 'focused', testId: 'home-coming-0' });
    expect(props(onAir).image).toBeUndefined();
    expect(props(onAir).poster).toBeUndefined();
    expect(props(onAir).progress).toBeUndefined();
    const name = props(onAir).badge as VNode;
    expect(props(name)).toMatchObject({ class: 'home__programme-channel', dir: 'auto', translate: false });
    expect(textOf(name)).toBe('Lablo Test 2');
    // Later today, then tomorrow untitled: "No title".
    const later = tile(page, HOME_COMING, 1);
    expect(props(later)).toMatchObject({ title: 'Evening news', subtitle: comingWhen(en, REMINDERS[1]!.start, NOW) });
    expect(props(later).subtitle).toMatch(/^Today /);
    const untitled = tile(page, HOME_COMING, 2);
    expect(props(untitled)).toMatchObject({ title: 'No title', subtitle: comingWhen(en, REMINDERS[2]!.start, NOW) });
    expect(props(tile(t.page('ar-SA'), HOME_COMING, 2)).title).toBe('بلا عنوان');
    expect(props(tile(t.page('ar-SA'), HOME_COMING, 0)).subtitle).toBe('يُعرض الآن');
    // The clock's minute moves: the words follow it.
    expect(props(tile(t.page('en-US', REMINDERS[1]!.start * MIN), HOME_COMING, 1)).subtitle).toBe('On now');
    // Past the shelf's end: an empty tile.
    expect(props(tile(page, HOME_COMING, 4))).toMatchObject({ title: '', subtitle: undefined, badge: undefined });
    // Its logo once the view rested (the name goes); a logo that failed brings the name back.
    t.rest();
    const rested = tile(t.page(), HOME_COMING, 1);
    expect(props(rested).image).toBe('http://img.test/live/8.png');
    expect(props(rested).badge).toBeUndefined();
    expect(props(tile(t.page(), HOME_COMING, 0)).badge).toBeDefined();
    const downloading = t.home.pending.value;
    (props(rested).onImageLoad as () => void)();
    expect(t.home.pending.value).toBe(downloading - 1);
    (props(tile(t.page(), HOME_COMING, 2)).onImageError as () => void)();
    const failed = tile(t.page(), HOME_COMING, 1);
    expect(props(failed).image).toBeUndefined();
    expect(textOf(props(failed).badge)).toBe('Lablo Test 1');
  });

  it("draws a programme's details over Home: the guide's dialog, on OK", async () => {
    const t = await draw({ reminders: REMINDERS });
    const dialog = (): VNode | undefined => walk(t.page()).find((v) => v.type === ProgrammeDialog);
    expect(props(dialog()!).details).toBe(t.home.details);
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    await flush();
    const page = t.page();
    expect(props(page as VNode)).toMatchObject({ 'data-screen': HOME_DETAILS, 'data-zone': 'actions' });
    expect(t.home.details!.shown.value!.target.title).toBe('Evening news');
    // The shelves still draw under it.
    expect(byClass(page, 'home__shelf-title').map(textOf)).toEqual(['Coming up for you', 'Continue watching']);
    // Without main's reminders: no dialog.
    const without = await draw();
    expect(walk(without.page()).some((v) => v.type === ProgrammeDialog)).toBe(false);
  });
});

describe('"Get more from Lablo" as drawn (step 96q1)', () => {
  const FOUR = ['follow', 'prayer', 'phone', 'hide'] as const;

  it('draws landscape tiles of our own words, each with its icon, "Hide this row" last', async () => {
    const t = await draw({ movies: 0, left: false, more: FOUR });
    t.nav.handle('DOWN');
    const page = t.page();
    expect(props(page as VNode)).toMatchObject({ 'data-shelves': 'series more', 'data-zone': HOME_MORE });
    expect(props(byTestId(page, 'home-shelf-more')[0]!).class).toBe('home__shelf home__shelf--channels');
    expect(props(byTestId(page, 'home-more')[0]!)).toMatchObject({ zone: HOME_MORE, itemSize: LAYOUT.tileWidth, class: 'home__tiles home__tiles--channels' });
    const first = tile(page, HOME_MORE, 0, 'focused');
    expect(props(first)).toMatchObject({ ours: true, title: 'Follow a team or a show', state: 'focused', testId: 'home-more-follow', badge: MORE_ICONS.follow });
    expect(props(first).image).toBeUndefined();
    expect([0, 1, 2, 3].map((i) => props(tile(page, HOME_MORE, i)).title)).toEqual(['Follow a team or a show', 'Prayer times for your city', 'Use your phone as a remote', 'Hide this row']);
    expect([0, 1, 2, 3].map((i) => props(tile(t.page('ar-SA'), HOME_MORE, i)).title)).toEqual(['تابع فريقًا أو برنامجًا', 'مواقيت الصلاة لمدينتك', 'استخدم هاتفك جهاز تحكم', 'إخفاء هذا الصف']);
    expect(tile(page, HOME_MORE, 4)).toBeNull();
    // The other shelves show: no empty line.
    expect(byTestId(page, 'home-empty')).toEqual([]);
    expect(byTestId(page, 'home-coming-note')).toEqual([]);
  });

  it('has an icon of its own for each tile, hidden from a screen reader', () => {
    const tiles = Object.keys(MORE_TEXT) as MoreTile[];
    expect(tiles).toEqual(['follow', 'prayer', 'phone', 'viewers', 'hide']);
    expect(Object.keys(MORE_ICONS)).toEqual(tiles);
    for (const name of tiles) expect(props(MORE_ICONS[name] as VNode)['aria-hidden']).toBe('true');
    expect(new Set(tiles.map((name) => props(props(MORE_ICONS[name] as VNode).children as VNode).d)).size).toBe(tiles.length);
    expect(new Set(tiles.map((name) => en.t(MORE_TEXT[name]))).size).toBe(tiles.length);
  });

  it('says the empty line above it when it is the only shelf', async () => {
    const t = await draw({ movies: 0, series: 0, left: false, more: FOUR });
    const page = t.page();
    expect(props(page as VNode)).toMatchObject({ 'data-status': 'ready', 'data-shelves': 'more' });
    expect(byTestId(page, 'home-empty').map(textOf)).toEqual(['What you watch and what your sources add shows up here.']);
    expect(byTestId(page, 'home-shelf-more')).toHaveLength(1);
  });
});
