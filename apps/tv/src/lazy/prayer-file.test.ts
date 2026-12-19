import { signal } from '@preact/signals';
import type { PrayerDoc } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EN } from '../i18n/en';
import { EN_PRAYER } from '../i18n/en-prayer';
import type { ENGLISH } from '../i18n/english';
import { LOADED } from '../i18n/loaded';
import { openPrayer } from '../prayer/prayer';
import type { PrayerFile } from '../prayer/prayer';
import { createPrayerClock } from '../prayer/prayer-clock';
import { playerActs } from '../prayer/prayer-acts';
import { ramadanCountdown } from '../prayer/ramadan';
import { loadPrayerWhenOn } from './prayer-file';

const MAKKAH: PrayerDoc = { city: { id: 104515, latitude: 21.43, longitude: 39.83 }, method: 'ummAlQura' } as PrayerDoc;
const FILE: PrayerFile = openPrayer();

/** Lets the promise callbacks queued so far run. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A load answered by hand: each call's promise, resolved or rejected by the test. */
function manual() {
  const pending: { resolve: (file: PrayerFile) => void; reject: (error: Error) => void }[] = [];
  return {
    load: (): Promise<PrayerFile> => new Promise<PrayerFile>((resolve, reject) => pending.push({ resolve, reject })),
    pending,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("main's loader of prayer.js (RELAY step 96a)", () => {
  it('gives the clock, the Pause and Mute, and the countdown, the modules main.js no longer holds', () => {
    expect(FILE).toEqual({ createPrayerClock, playerActs, ramadanCountdown });
  });

  it('loads nothing while the feature is off or no city is chosen, then once, the first time the settings are set', async () => {
    const active = signal<PrayerDoc | null>(null);
    const loads = manual();
    const opened: PrayerFile[] = [];
    loadPrayerWhenOn({ active, load: loads.load, opened: (file) => opened.push(file) });
    expect(loads.pending).toHaveLength(0);
    active.value = MAKKAH;
    expect(loads.pending).toHaveLength(1);
    // A change while it loads, off and on again: still the one load.
    active.value = null;
    active.value = { ...MAKKAH, method: 'mwl' } as PrayerDoc;
    expect(loads.pending).toHaveLength(1);
    expect(opened).toEqual([]);
    loads.pending[0]!.resolve(FILE);
    await settle();
    expect(opened).toEqual([FILE]);
    // In: no load again, whatever the settings do.
    active.value = null;
    active.value = MAKKAH;
    expect(loads.pending).toHaveLength(1);
    expect(opened).toEqual([FILE]);
  });

  it('loads at once when the settings are set already (a start with prayer times on)', async () => {
    const loads = manual();
    const opened: PrayerFile[] = [];
    loadPrayerWhenOn({ active: signal<PrayerDoc | null>(MAKKAH), load: loads.load, opened: (file) => opened.push(file) });
    expect(loads.pending).toHaveLength(1);
    loads.pending[0]!.resolve(FILE);
    await settle();
    expect(opened).toEqual([FILE]);
  });

  it('after a failed load, warns, opens nothing, and asks again at the next change of the settings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const active = signal<PrayerDoc | null>(MAKKAH);
    const loads = manual();
    const opened: PrayerFile[] = [];
    loadPrayerWhenOn({ active, load: loads.load, opened: (file) => opened.push(file) });
    loads.pending[0]!.reject(new Error('no memory'));
    await settle();
    expect(opened).toEqual([]);
    expect(warn).toHaveBeenCalledWith('prayer.js could not be loaded', new Error('no memory'));
    expect(loads.pending).toHaveLength(1);
    // Off asks nothing; on again asks again.
    active.value = null;
    expect(loads.pending).toHaveLength(1);
    active.value = MAKKAH;
    expect(loads.pending).toHaveLength(2);
    loads.pending[1]!.resolve(FILE);
    await settle();
    expect(opened).toEqual([FILE]);
  });

  it('stops watching once its end is called: a later setting loads nothing', () => {
    const active = signal<PrayerDoc | null>(null);
    const loads = manual();
    const stop = loadPrayerWhenOn({ active, load: loads.load, opened: () => undefined });
    stop();
    active.value = MAKKAH;
    expect(loads.pending).toHaveLength(0);
  });
});

describe("prayer.js's English words (step 102d3)", () => {
  it("join the app's English as the file opens, before a card is made", () => {
    const kept = LOADED.en;
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    try {
      expect(LOADED.en['prayerAlert.notice']).toBeUndefined();
      openPrayer();
      expect(LOADED.en).toEqual({ ...EN, ...EN_PRAYER });
    } finally {
      LOADED.en = kept;
    }
  });
});
