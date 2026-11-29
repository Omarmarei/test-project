import type { GuideScanRequest, LoadedProfile } from '@lablo/data';
import type { ProgrammeMatch, Reminder } from '@lablo/data/client';
import { REMINDER_AUTO_MAX } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GuideTextMatches } from '../data/engine';
import { createFollowReminders, followCandidates } from './follow-reminders';

const MINUTE = 60_000;
/** Now: minute 1,000,000 (epoch minutes), in ms. */
const NOW = 1_000_000 * MINUTE;
/** A match `n` minutes from now on channel `key`. */
const match = (n: number, key = 'x:s1:live:1', title = `Clock ${n}`): ProgrammeMatch => ({ key, start: 1_000_000 + n, end: 1_000_000 + n + 30, title });
const answer = (text: string, matches: ProgrammeMatch[]): GuideTextMatches => ({ text, matches, capped: false });
const profileOf = (follows: unknown): LoadedProfile => ({ doc: { v: 9, follows } as unknown as LoadedProfile['doc'], newer: false, migratedFrom: null });

interface Held<T> {
  resolve(value: T): void;
  reject(error: unknown): void;
}

function setup() {
  const profiles: Held<LoadedProfile | null>[] = [];
  const scans: (Held<GuideTextMatches[]> & { request: GuideScanRequest })[] = [];
  const added: Reminder[][] = [];
  const runs = createFollowReminders({
    engine: {
      profile: () => new Promise((resolve, reject) => profiles.push({ resolve, reject })),
      guideMatches: (request) => new Promise((resolve, reject) => scans.push({ request, resolve, reject })),
    },
    reminders: {
      addAll: (list) => {
        added.push(list.slice());
        return list.length > 0;
      },
    },
    clock: () => NOW,
  });
  return { runs, profiles, scans, added };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('followCandidates (RELAY step 68e1)', () => {
  it('merges every text’s matches whose alert minute is ahead, each programme once, by start then key', () => {
    const got = followCandidates([answer('a', [match(-5), match(1), match(2), match(30, 'x:s1:live:9')]), answer('b', [match(30, 'x:s1:live:2'), match(2), match(10)])], NOW);
    expect(got.map((r) => `${r.key}@${r.start - 1_000_000}`)).toEqual(['x:s1:live:1@2', 'x:s1:live:1@10', 'x:s1:live:2@30', 'x:s1:live:9@30']);
    expect(got[0]).toEqual(match(2));
    expect(followCandidates([answer('a', [match(1)])], NOW - 1)).toEqual([match(1)]);
  });

  it(`gives the soonest ${REMINDER_AUTO_MAX}`, () => {
    const many: ProgrammeMatch[] = [];
    for (let i = 0; i < REMINDER_AUTO_MAX + 5; i += 1) many.push(match(10 + i));
    const got = followCandidates([answer('a', many.slice().reverse())], NOW);
    expect(got).toHaveLength(REMINDER_AUTO_MAX);
    expect(got[0]).toEqual(match(10));
    expect(got[REMINDER_AUTO_MAX - 1]).toEqual(match(10 + REMINDER_AUTO_MAX - 1));
  });

  it('is none for no answers, or none ahead', () => {
    expect(followCandidates([], NOW)).toEqual([]);
    expect(followCandidates([answer('a', [match(-5), match(0)])], NOW)).toEqual([]);
  });
});

describe('"Remind me of all"’s runs (RELAY step 68e1)', () => {
  it('scans nothing without a profile, without texts, or without a switch on', async () => {
    for (const profile of [null, profileOf(undefined), profileOf([{ text: 'Clock' }, { text: 'Bars', remind: false }])]) {
      const t = setup();
      const done = t.runs.run();
      t.profiles[0]!.resolve(profile);
      await done;
      expect(t.scans).toHaveLength(0);
      expect(t.added).toHaveLength(0);
    }
  });

  it('scans the texts with the switch on, once, at its clock, and adds their candidates', async () => {
    const t = setup();
    const done = t.runs.run();
    t.profiles[0]!.resolve(profileOf([{ text: 'Clock', remind: true }, { text: 'Bars' }, { text: 'Tone', remind: true }]));
    await flush();
    expect(t.scans.map((s) => s.request)).toEqual([{ texts: ['Clock', 'Tone'], at: NOW }]);
    t.scans[0]!.resolve([answer('Clock', [match(-5), match(20)]), answer('Tone', [match(20), match(10, 'x:s1:live:4')])]);
    await done;
    expect(t.added).toEqual([[match(10, 'x:s1:live:4'), match(20)]]);
  });

  it('runs one at a time: calls meanwhile share one more run after it', async () => {
    const t = setup();
    const first = t.runs.run();
    const second = t.runs.run();
    const third = t.runs.run();
    expect(second).toBe(third);
    expect(t.profiles).toHaveLength(1);
    t.profiles[0]!.resolve(profileOf([{ text: 'Clock', remind: true }]));
    await flush();
    expect(t.profiles).toHaveLength(1);
    t.scans[0]!.resolve([answer('Clock', [match(10)])]);
    await first;
    await flush();
    expect(t.profiles).toHaveLength(2);
    t.profiles[1]!.resolve(profileOf([]));
    await second;
    expect(t.added).toEqual([[match(10)]]);
    // Nothing running: a new call starts at once.
    void t.runs.run();
    expect(t.profiles).toHaveLength(3);
  });

  it('a call during the run that followed makes one more after it', async () => {
    const t = setup();
    const first = t.runs.run();
    const second = t.runs.run();
    t.profiles[0]!.resolve(profileOf([]));
    await first;
    await flush();
    // The second run is going: a call now waits for it, then runs.
    expect(t.profiles).toHaveLength(2);
    const third = t.runs.run();
    expect(third).not.toBe(second);
    t.profiles[1]!.resolve(profileOf([]));
    await second;
    await flush();
    expect(t.profiles).toHaveLength(3);
    t.profiles[2]!.resolve(profileOf([]));
    await third;
  });

  it('logs a failed read or scan, and the next run tries again', async () => {
    const t = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const one = t.runs.run();
    t.profiles[0]!.reject(new Error('worker gone'));
    await one;
    const two = t.runs.run();
    t.profiles[1]!.resolve(profileOf([{ text: 'Clock', remind: true }]));
    await flush();
    t.scans[0]!.reject(new Error('extras gone'));
    await two;
    expect(warn).toHaveBeenCalledTimes(2);
    expect(t.added).toHaveLength(0);
    const three = t.runs.run();
    t.profiles[2]!.resolve(profileOf([{ text: 'Clock', remind: true }]));
    await flush();
    t.scans[1]!.resolve([answer('Clock', [match(10)])]);
    await three;
    expect(t.added).toEqual([[match(10)]]);
  });
});
