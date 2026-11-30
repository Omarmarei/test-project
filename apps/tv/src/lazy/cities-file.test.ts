// RELAY step 69c1: main's loader of cities.js.
import { describe, expect, it } from 'vitest';
import type { CityBook } from '../cities/city-book';
import { createCitiesLoader, loadCities } from './cities-file';

const BOOK = { cities: [] } as unknown as CityBook;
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

describe('loadCities', () => {
  it("loads the app's own cities.js (cities.ts) once", async () => {
    const book = await loadCities();
    expect(book.search('makkah')[0]?.id).toBe(104515);
    expect(await loadCities()).toBe(book);
  });
});
