// RELAY step 96r0: main's host of search.js (the headers' "Search", the blue key, Home).
import type { Navigator } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { EN } from '../i18n/en';
import { EN_SEARCH } from '../i18n/en-search';
import type { ENGLISH } from '../i18n/english';
import { LOADED } from '../i18n/loaded';
import type { SearchFile } from '../search/search';
import type { SearchFrom, SearchOptions } from '../search/search-state';
import { SEARCH_FIELD, SEARCH_SCREEN } from '../search/search-state';
import { SearchScreen } from '../search/SearchScreen';
import { TV_VIEWS } from '../tv-views';
import { SEARCH_LOADING, createSearchHost } from './search-file';

const never = (): Promise<never> => new Promise<never>(() => undefined);

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const NEWS: SearchFrom = { kind: 'movie', category: { name: 'Action', parts: [{ src: 's1', catIdx: 2 }] } };

/** A search.js whose search only counts what main asks of it. */
function fake(nav: Navigator) {
  const open = vi.fn<(from?: SearchFrom) => void>(() => void nav.push({ id: SEARCH_SCREEN, zones: [{ kind: 'list', id: SEARCH_FIELD, axis: 'vertical', count: 1 }] }));
  const catalogChanged = vi.fn();
  return { open, catalogChanged, file: { search: { open, catalogChanged }, screens: [SEARCH_SCREEN], Screen: SearchScreen } as unknown as SearchFile };
}

/** `load` is given the fake's file; without it the host loads the app's search.js. */
function setup(load?: (file: SearchFile, options: SearchOptions) => Promise<SearchFile>) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const given: SearchOptions = {
    nav,
    engine: { profile: never, find: never, items: never, nowNext: never, editProfile: never },
    select: () => undefined,
    platform: { textKey: () => null, onSoftKeyboard: () => () => undefined },
    place: () => 7,
  };
  const made = fake(nav);
  return { nav, given, made, host: createSearchHost(load === undefined ? { ...given, load: TV_VIEWS.files.search } : { ...given, load: (options) => load(made.file, options) }) };
}

describe("main's host of search.js (RELAY step 96r0)", () => {
  it("opens the app's search on the field after its loading screen, and paints its screen", async () => {
    const t = setup();
    t.host.open(NEWS);
    expect(t.nav.top.id).toBe(SEARCH_LOADING);
    expect(t.host.file.id).toBe(SEARCH_LOADING);
    await vi.waitFor(() => expect(t.nav.top.id).toBe(SEARCH_SCREEN));
    expect(t.nav.top.active).toBe(SEARCH_FIELD);
    const file = t.host.file.loaded.peek()!;
    expect(file.screens).toEqual([SEARCH_SCREEN]);
    expect(file.Screen).toBe(SearchScreen);
    // Where it was opened reaches it: the kind is the filter chosen, the category narrows.
    expect(file.search.filter.peek()).toBe('movie');
    expect(file.search.scope.peek()).toEqual(NEWS.category);
    // Back leaves the live list, not the loading screen.
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe('live');
  });

  it("adds search.js's English words as the file opens, before its screen paints (step 102c)", async () => {
    const kept = LOADED.en;
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    try {
      expect(LOADED.en['search.field']).toBeUndefined();
      const t = setup();
      t.host.open(NEWS);
      await vi.waitFor(() => expect(t.nav.top.id).toBe(SEARCH_SCREEN));
      expect(LOADED.en).toEqual({ ...EN, ...EN_SEARCH });
    } finally {
      LOADED.en = kept;
    }
  });

  it('gives search.js what main gave, makes the search once, and opens at once after that', async () => {
    const asked: SearchOptions[] = [];
    const t = setup((file, options) => {
      asked.push(options);
      return Promise.resolve(file);
    });
    t.host.open(NEWS);
    await settle();
    expect(asked).toEqual([t.given]);
    expect(t.made.open.mock.calls).toEqual([[NEWS]]);
    t.nav.handle('BACK');
    t.host.open();
    expect(t.nav.top.id).toBe(SEARCH_SCREEN);
    expect(t.made.open.mock.calls).toEqual([[NEWS], [undefined]]);
    expect(asked).toHaveLength(1);
  });

  it('opens nothing when Back leaves the loading screen, and keeps the file for the next time', async () => {
    let give: () => void = () => undefined;
    const t = setup((file) => new Promise((resolve) => (give = () => resolve(file))));
    t.host.open(NEWS);
    t.nav.handle('BACK');
    give();
    await settle();
    expect(t.nav.top.id).toBe('live');
    expect(t.made.open).not.toHaveBeenCalled();
    t.host.open();
    expect(t.nav.top.id).toBe(SEARCH_SCREEN);
  });

  it('tells the search of a catalog swap once it is in, and loads nothing for one', async () => {
    const load = vi.fn((file: SearchFile) => Promise.resolve(file));
    const t = setup(load);
    t.host.catalogChanged();
    await settle();
    expect(load).not.toHaveBeenCalled();
    t.host.open();
    await settle();
    expect(t.made.catalogChanged).not.toHaveBeenCalled();
    t.host.catalogChanged();
    expect(t.made.catalogChanged).toHaveBeenCalledTimes(1);
  });
});
