// RELAY step 69c1: main's loader of cities.js; step 69c2: the picker's host.
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { City, CityBook } from '../cities/city-book';
import type { CitiesFile } from '../cities/cities';
import type { CityChoice, CityPicker } from '../cities/city-picker';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import { TV_VIEWS } from '../tv-views';
import { CITIES_LOADING, createCitiesLoader, createCityPickerHost } from './cities-file';
import { LOADING_RETRY } from './lazy-file';

const BOOK = { cities: [] } as unknown as CityBook;
/** What the fake picker gives for a pick (step 69e1). */
const CHOICE: CityChoice = { city: { id: 7, label: { en: 'Seven, Saudi Arabia', ar: 'سبعة، السعودية' }, country: 'SA', latitude: 1, longitude: 2 }, method: 'ummAlQura' };
const OTHER = { cities: [] } as unknown as CityBook;

/** A file load the test settles by hand. */
function pending(): { file: () => Promise<CityBook>; asks: () => number; resolve: (book: CityBook) => void; reject: (error: Error) => void } {
  const settles: Array<{ resolve: (book: CityBook) => void; reject: (error: Error) => void }> = [];
  return {
    file: () => new Promise<CityBook>((resolve, reject) => settles.push({ resolve, reject })),
    asks: () => settles.length,
    resolve: (book) => settles[settles.length - 1]!.resolve(book),
    reject: (error) => settles[settles.length - 1]!.reject(error),
  };
}

describe('createCitiesLoader', () => {
  it('loads the file once, and keeps what it gave', async () => {
    const load = pending();
    const loader = createCitiesLoader(load.file);
    expect(loader.loaded()).toBeNull();
    expect(load.asks()).toBe(0);
    const first = loader.load();
    expect(load.asks()).toBe(1);
    expect(loader.loaded()).toBeNull();
    load.resolve(BOOK);
    await expect(first).resolves.toBe(BOOK);
    expect(loader.loaded()).toBe(BOOK);
    await expect(loader.load()).resolves.toBe(BOOK);
    expect(load.asks()).toBe(1);
  });

  it('answers asks while it loads with the same load', async () => {
    const load = pending();
    const loader = createCitiesLoader(load.file);
    const one = loader.load();
    const two = loader.load();
    expect(two).toBe(one);
    expect(load.asks()).toBe(1);
    load.resolve(BOOK);
    await expect(two).resolves.toBe(BOOK);
  });

  it('forgets a failed load: the next ask loads again', async () => {
    const load = pending();
    const loader = createCitiesLoader(load.file);
    const failed = loader.load();
    load.reject(new Error('cities.js did not load'));
    await expect(failed).rejects.toThrow('cities.js did not load');
    expect(loader.loaded()).toBeNull();
    const again = loader.load();
    expect(again).not.toBe(failed);
    expect(load.asks()).toBe(2);
    load.resolve(OTHER);
    await expect(again).resolves.toBe(OTHER);
    expect(loader.loaded()).toBe(OTHER);
  });

  it('turns a file that throws into a failed load', async () => {
    let asks = 0;
    const loader = createCitiesLoader(() => {
      asks += 1;
      if (asks === 1) throw new Error('no script');
      return Promise.resolve(BOOK);
    });
    await expect(loader.load()).rejects.toThrow('no script');
    await expect(loader.load()).resolves.toBe(BOOK);
  });
});

describe("the TV's cities.js (tv-views.tsx, step 102b)", () => {
  it("loads the app's own cities.js (cities.ts) once through the loader", async () => {
    const loader = createCitiesLoader(TV_VIEWS.files.cities);
    const file = await loader.load();
    expect(file.book.search('makkah')[0]?.id).toBe(104515);
    expect(await loader.load()).toBe(file);
    // The same file gives the picker (step 69c2).
    expect(file.screens).toEqual(['city-picker']);
  });
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

/** Timers that never fire: the loading screen stays quiet. */
const still: SchedulerTimers = { set: () => 0, clear: () => undefined };

function host(country: () => Promise<string | null> = () => Promise.resolve('SA')) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 6 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const open = vi.fn<(answer: (city: City | null) => void) => void>();
  const choice = vi.fn(() => CHOICE);
  const picker = { open, choice } as unknown as CityPicker;
  const createPicker = vi.fn(() => picker);
  const file = { book: BOOK, createPicker, Picker: () => null, screens: ['city-picker'] } as unknown as CitiesFile;
  let asks = 0;
  let settle: { resolve: (file: CitiesFile) => void; reject: (error: Error) => void } | null = null;
  const load = (): Promise<CitiesFile> => {
    asks += 1;
    return new Promise<CitiesFile>((resolve, reject) => (settle = { resolve, reject }));
  };
  const platform = { textKey: () => null, onSoftKeyboard: () => () => undefined };
  const made = createCityPickerHost({ nav, platform, country, load, timers: still });
  const path = (): string => {
    const f = nav.snapshot();
    return `${f.screen}/${f.zone}/${f.index}`;
  };
  return { nav, made, file, picker, open, choice, createPicker, platform, path, asks: () => asks, settle: () => settle! };
}

describe('createCityPickerHost (step 69c2)', () => {
  it('shows the loading screen on the first pick, then makes the picker once and opens it', async () => {
    const t = host();
    t.made.pick(() => undefined);
    expect(t.made.file.id).toBe(CITIES_LOADING);
    expect(t.path()).toBe(`${CITIES_LOADING}/${LOADING_RETRY}/-1`);
    expect(t.asks()).toBe(1);
    expect(t.open).not.toHaveBeenCalled();
    t.settle().resolve(t.file);
    await flush();
    expect(t.createPicker).toHaveBeenCalledTimes(1);
    expect(t.createPicker).toHaveBeenCalledWith({ nav: t.nav, platform: t.platform, country: 'SA' });
    expect(t.open).toHaveBeenCalledTimes(1);
    expect(t.path()).toBe('live/header/0');
    expect(t.made.file.loaded.value).toEqual({ file: t.file, picker: t.picker });
    // The next pick opens at once, on the same picker.
    t.made.pick(() => undefined);
    expect(t.open).toHaveBeenCalledTimes(2);
    expect(t.createPicker).toHaveBeenCalledTimes(1);
    expect(t.asks()).toBe(1);
  });

  it('opens the picker with no country on a TV that can’t say it (step 96t)', async () => {
    const t = host(() => Promise.resolve(null));
    t.made.pick(() => undefined);
    t.settle().resolve(t.file);
    await flush();
    expect(t.createPicker).toHaveBeenCalledWith({ nav: t.nav, platform: t.platform, country: null });
    expect(t.open).toHaveBeenCalledTimes(1);
  });

  it("answers the picker's choice for the city picked (step 69e1), and null on Back", async () => {
    const t = host();
    const answers: Array<CityChoice | null> = [];
    t.made.pick((choice) => answers.push(choice));
    t.settle().resolve(t.file);
    await flush();
    const picked = { id: 7 } as City;
    t.open.mock.calls[0]![0](picked);
    expect(t.choice).toHaveBeenCalledWith(picked);
    t.made.pick((choice) => answers.push(choice));
    t.open.mock.calls[1]![0](null);
    expect(answers).toEqual([CHOICE, null]);
    expect(t.choice).toHaveBeenCalledTimes(1);
  });

  it('opens nothing after Back closes the loading screen, and loads again after a failure', async () => {
    const t = host();
    t.made.pick(() => undefined);
    t.nav.back();
    expect(t.path()).toBe('live/header/0');
    t.settle().reject(new Error('cities.js did not load'));
    await flush();
    expect(t.createPicker).not.toHaveBeenCalled();
    expect(t.open).not.toHaveBeenCalled();
    t.made.pick(() => undefined);
    expect(t.asks()).toBe(2);
    t.settle().resolve(t.file);
    await flush();
    expect(t.open).toHaveBeenCalledTimes(1);
  });
});
