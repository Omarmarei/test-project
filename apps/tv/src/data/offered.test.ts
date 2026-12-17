import { signal } from '@preact/signals';
import type { SyncRunRequest, SyncRunResult, TvAnswerRequest, TvAnswers } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import { STORE_COUNTRY_KEY, createOffered, offeredSync } from './offered';

const OFFER = { countries: ['EG', 'US'] };

describe('createOffered', () => {
  it('follows the config’s list and the store’s country: offered while either isn’t known', async () => {
    const offer = signal<{ countries: string[] } | null>(null);
    const offered = createOffered({ storeCountry: () => Promise.resolve('SA') }, () => offer.value);
    const seen: boolean[] = [];
    offered.notOffered.subscribe((no) => seen.push(no));
    expect(offered.country.value).toBeNull();
    offer.value = OFFER;
    expect(offered.notOffered.value).toBe(false);
    expect(await offered.read()).toBe('SA');
    expect([offered.country.value, offered.notOffered.value]).toEqual(['SA', true]);
    offer.value = { countries: ['SA'] };
    offer.value = OFFER;
    offer.value = null;
    expect(seen).toEqual([false, true, false, true, false]);
  });

  it('a read with no answer keeps the country known before; a later answer replaces it; a TV with no store names none', async () => {
    const answers = ['SA', null, 'EG'];
    const offered = createOffered({ storeCountry: () => Promise.resolve(answers.shift()!) }, () => OFFER);
    await offered.read();
    expect(await offered.read()).toBe('SA');
    expect(offered.notOffered.value).toBe(true);
    expect(await offered.read()).toBe('EG');
    expect(offered.notOffered.value).toBe(false);
    const none = createOffered({}, () => OFFER);
    expect([await none.read(), none.notOffered.value]).toEqual([null, false]);
  });
});

describe('the country kept for the next start', () => {
  const storage = (items: Record<string, string> = {}) => ({
    items,
    getItem: (key: string) => items[key] ?? null,
    setItem: (key: string, value: string) => void (items[key] = value),
    removeItem: (key: string) => void delete items[key],
  });

  it('is known before the store answers, and a new answer replaces it', async () => {
    const disk = storage();
    await createOffered({ storeCountry: () => Promise.resolve('SA') }, () => OFFER, disk).read();
    expect(disk.items).toEqual({ [STORE_COUNTRY_KEY]: 'SA' });
    const next = createOffered({ storeCountry: () => Promise.resolve('EG') }, () => OFFER, disk);
    expect([next.country.value, next.notOffered.value]).toEqual(['SA', true]);
    await next.read();
    expect([next.country.value, next.notOffered.value, disk.items[STORE_COUNTRY_KEY]]).toEqual(['EG', false, 'EG']);
    // No answer leaves it as it was.
    await createOffered({ storeCountry: () => Promise.resolve(null) }, () => OFFER, disk).read();
    expect(disk.items[STORE_COUNTRY_KEY]).toBe('EG');
  });

  it('a storage that throws is as good as none', async () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => undefined };
    const offered = createOffered({ storeCountry: () => Promise.resolve('SA') }, () => OFFER, broken);
    expect(offered.country.value).toBeNull();
    expect(await offered.read()).toBe('SA');
  });
});

describe('offeredSync', () => {
  const YES: TvAnswers = { v: 1, sync: { yes: true, at: 1, lang: 'en-US' } };
  const NO: TvAnswers = { v: 1, sync: { yes: false, at: 1, lang: 'en-US' } };
  const SYNCED: SyncRunResult = { state: 'gone' };

  function setup(notOffered: boolean, kept: TvAnswers) {
    const runs: SyncRunRequest[] = [];
    const said: TvAnswerRequest[] = [];
    let reads = 0;
    const run = offeredSync(
      {
        syncNow: (request) => {
          runs.push(request);
          return Promise.resolve(SYNCED);
        },
        answerTv: (request) => {
          said.push(request);
          return Promise.resolve(request.yes ? YES : NO);
        },
      },
      () => {
        reads += 1;
        return Promise.resolve(kept);
      },
      () => notOffered,
    );
    return { run, runs, said, reads: () => reads };
  }

  it('where Lablo is offered: the worker’s run, its request and its answer', async () => {
    const t = setup(false, YES);
    const request = { base: 'http://127.0.0.1:1', on: true, lang: 'en-US' };
    expect(await t.run(request)).toBe(SYNCED);
    expect([t.runs, t.said, t.reads()]).toEqual([[request], [], 0]);
  });

  it('where it isn’t: no run; the answer says whether the sync is on', async () => {
    for (const [kept, state] of [[YES, 'none'], [NO, 'off'], [{ v: 1 }, 'off']] as const) {
      const t = setup(true, kept);
      expect(await t.run({ base: 'http://127.0.0.1:1' })).toEqual({ state });
      expect([t.runs, t.said, t.reads()]).toEqual([[], [], 1]);
    }
  });

  it('where it isn’t: a switch turned is kept as this TV’s answer, with the words’ language', async () => {
    for (const [on, state] of [[true, 'none'], [false, 'off']] as const) {
      const t = setup(true, on ? NO : YES);
      expect(await t.run({ base: 'http://127.0.0.1:1', on, lang: 'ar-SA' })).toEqual({ state });
      expect([t.runs, t.said, t.reads()]).toEqual([[], [{ questions: ['sync'], yes: on, lang: 'ar-SA' }], 0]);
    }
  });
});
