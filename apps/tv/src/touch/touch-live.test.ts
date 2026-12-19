import { signal } from '@preact/signals';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../i18n';
import { SEARCH_LOADING } from '../lazy/search-file';
import type { RailEntry } from '../live/live-state';
import type { TabHosts, TouchTabId } from './touch-live';
import { TOUCH_TABS, backToLive, libraryKindOf, openLibrary, pickTab, tabOf, touchTabs } from './touch-live';

/**
 * A live navigator's stack: `BACK` closes the top screen as its own close would, except a screen in
 * `stuck` (a Back it takes without leaving). Every screen's object is new, as the navigator's are.
 */
function fakeNav(ids: string[], stuck: readonly string[] = [], inGrid: readonly string[] = []) {
  // A screen in `inGrid` has its focus in a grid, whose Back goes to its rail first (the movies').
  const stack = ids.map((id) => ({ id, zone: inGrid.indexOf(id) === -1 ? 'rail' : 'grid' }));
  const handle = vi.fn((intent: string) => {
    if (intent !== 'BACK') throw new Error(`unexpected ${intent}`);
    const top = stack[stack.length - 1]!;
    if (top.zone === 'grid') top.zone = 'rail';
    else if (stack.length > 1 && stuck.indexOf(top.id) === -1) stack.pop();
    return 'screen' as const;
  });
  return {
    nav: {
      get top() {
        return stack[stack.length - 1]! as never;
      },
      snapshot: () => ({ screen: stack[stack.length - 1]!.id, zone: stack[stack.length - 1]!.zone, index: 0 }) as never,
      handle,
    },
    handle,
    ids: () => stack.map((screen) => screen.id),
  };
}

const ENTRY = { kind: 'category', name: 'News', parts: [{ src: 2, catIdx: 7 }] } as unknown as RailEntry;

function hosts(ids: string[], stuck: readonly string[] = []) {
  const fake = fakeNav(ids, stuck);
  const live = { nav: fake.nav as never, openGuide: vi.fn(), rail: signal([{ kind: 'all' } as unknown as RailEntry, ENTRY]), category: signal(1) };
  const home = { open: vi.fn() };
  const movies = { open: vi.fn() };
  const series = { open: vi.fn() };
  const searchPage = { open: vi.fn() };
  const all: TabHosts = { live, home, movies, series, searchPage };
  return { fake, live, home, movies, series, searchPage, all };
}

describe('the touch tab bar (step 103b1)', () => {
  it('names each screen of the live navigator by its tab', () => {
    const cases: Array<[string, TouchTabId]> = [
      ['live', 'live'],
      ['settings', 'live'],
      ['player', 'live'],
      ['home', 'home'],
      ['home-programme', 'home'],
      ['guide', 'guide'],
      ['programme', 'guide'],
      ['guide-now', 'guide'],
      ['movies', 'library'],
      ['series', 'library'],
      ['movie', 'library'],
      ['show', 'library'],
      [SEARCH_LOADING, 'search'],
      ['search', 'live'],
    ];
    for (const [screen, tab] of cases) expect([screen, tabOf(screen, [])]).toEqual([screen, tab]);
    expect(tabOf('search', ['search'])).toBe('search');
  });

  it('goes back a screen at a time to the live screen, each by its own Back', () => {
    const fake = fakeNav(['live', 'movies', 'movie']);
    expect(backToLive(fake.nav)).toBe(true);
    expect(fake.ids()).toEqual(['live']);
    expect(fake.handle).toHaveBeenCalledTimes(2);
  });

  it('keeps pressing Back while a Back moves the focus inside its screen (the movies: grid, rail, closed)', () => {
    const fake = fakeNav(['live', 'movies'], [], ['movies']);
    expect(backToLive(fake.nav)).toBe(true);
    expect(fake.ids()).toEqual(['live']);
    expect(fake.handle).toHaveBeenCalledTimes(2);
  });

  it('presses nothing on the live screen (its Back asks to leave the app)', () => {
    const fake = fakeNav(['live']);
    expect(backToLive(fake.nav)).toBe(true);
    expect(fake.handle).not.toHaveBeenCalled();
  });

  it('stops at a screen that keeps its place on Back, and says so', () => {
    const fake = fakeNav(['live', 'guide', 'pin'], ['pin']);
    expect(backToLive(fake.nav)).toBe(false);
    expect(fake.handle).toHaveBeenCalledTimes(1);
    expect(fake.ids()).toEqual(['live', 'guide', 'pin']);
  });

  it('opens each tab from the live screen with its own opening', () => {
    const h = hosts(['live']);
    pickTab('home', 'live', h.all);
    pickTab('guide', 'live', h.all);
    pickTab('library', 'live', h.all);
    pickTab('search', 'live', h.all);
    expect(h.home.open).toHaveBeenCalledTimes(1);
    expect(h.live.openGuide).toHaveBeenCalledTimes(1);
    expect(h.movies.open).toHaveBeenCalledTimes(1);
    // Search starts in the group on show, as the header's button does.
    expect(h.searchPage.open).toHaveBeenCalledWith({ kind: 'live', category: { name: 'News', parts: [{ src: 2, catIdx: 7 }] } });
  });

  it('opens the Library on the poster screen last shown: series when it was (step 103f2)', () => {
    const h = hosts(['live']);
    pickTab('library', 'live', { ...h.all, library: 'series' });
    expect(h.series.open).toHaveBeenCalledTimes(1);
    expect(h.movies.open).not.toHaveBeenCalled();
    pickTab('library', 'live', { ...h.all, library: 'movie' });
    expect(h.movies.open).toHaveBeenCalledTimes(1);
  });

  it("swaps the Library's poster screen from its chips: the one shown closed first (step 103f2)", () => {
    const h = hosts(['live', 'movies']);
    openLibrary('series', h.all);
    expect(h.fake.ids()).toEqual(['live']);
    expect(h.series.open).toHaveBeenCalledTimes(1);
    const back = hosts(['live', 'series']);
    openLibrary('movie', { ...back.all, library: 'series' });
    expect(back.fake.ids()).toEqual(['live']);
    expect(back.movies.open).toHaveBeenCalledTimes(1);
    expect(back.series.open).not.toHaveBeenCalled();
  });

  it("knows the Library's poster screens by their kind (step 103f2)", () => {
    expect(libraryKindOf('movies')).toBe('movie');
    expect(libraryKindOf('series')).toBe('series');
    expect(libraryKindOf('movie')).toBeNull();
    expect(libraryKindOf('live')).toBeNull();
  });

  it('closes the screen shown before it opens another tab', () => {
    const h = hosts(['live', 'movies', 'movie']);
    pickTab('guide', 'library', h.all);
    expect(h.fake.ids()).toEqual(['live']);
    expect(h.live.openGuide).toHaveBeenCalledTimes(1);
  });

  it('opens nothing over a screen it could not close', () => {
    const h = hosts(['live', 'pin'], ['pin']);
    pickTab('home', 'live', h.all);
    expect(h.home.open).not.toHaveBeenCalled();
  });

  it('leaves the tab shown alone, but the Live tab goes back to the live screen', () => {
    const h = hosts(['live', 'home']);
    pickTab('home', 'home', h.all);
    expect(h.fake.handle).not.toHaveBeenCalled();
    expect(h.home.open).not.toHaveBeenCalled();
    const settings = hosts(['live', 'settings']);
    pickTab('live', 'live', settings.all);
    expect(settings.fake.ids()).toEqual(['live']);
  });

  it('names the tabs in the language shown, "Library" from touch.js\'s words', () => {
    expect(touchTabs(appI18n('en-US')).map((tab) => [tab.id, tab.label])).toEqual([
      ['home', 'Home'],
      ['live', 'Live TV'],
      ['guide', 'Guide'],
      ['library', 'Library'],
      ['search', 'Search'],
    ]);
    expect(touchTabs(appI18n('ar-SA')).map((tab) => tab.id)).toEqual([...TOUCH_TABS]);
    expect(touchTabs(appI18n('ar-SA'))[3]!.label).toBe('المكتبة');
  });
});
