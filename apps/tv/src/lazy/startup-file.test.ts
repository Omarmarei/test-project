import type { LoadedProfile } from '@lablo/data';
import type { ViewerAnswer } from '@lablo/data/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackupStart } from '../backup/backup-start';
import { BackupStartApp } from '../backup/BackupStartApp';
import { EN } from '../i18n/en';
import { EN_VIEWERS } from '../i18n/en-viewers';
import type { ENGLISH } from '../i18n/english';
import { LOADED } from '../i18n/loaded';
import { createWho } from '../startup/who';
import { WhoApp } from '../startup/WhoApp';
import type { UnaskedEngine } from './startup-file';
import { TV_VIEWS } from '../tv-views';
import { startUnasked } from './startup-file';

/** The TV's startup.js (tv-views.tsx, step 102b). */
const loadStartup = TV_VIEWS.files.startup;

describe("main's loader of startup.js (RELAY step 81c1)", () => {
  const kept = LOADED.en;
  afterEach(() => {
    LOADED.en = kept;
  });

  it('gives "Looking for your backup" and "Welcome back" from the file', async () => {
    const file = await loadStartup();
    expect(file.createBackupStart).toBe(createBackupStart);
    expect(file.BackupStartApp).toBe(BackupStartApp);
  });

  it('gives the "Who\'s watching?" picker, and adds its English words as the file opens (step 81c2)', async () => {
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    expect(LOADED.en['viewers.pickTitle']).toBeUndefined();
    const file = await loadStartup();
    expect(file.createWho).toBe(createWho);
    expect(file.WhoApp).toBe(WhoApp);
    expect(LOADED.en).toEqual({ ...EN, ...EN_VIEWERS });
  });
});

describe("a start whose picker didn't load (RELAY step 96u)", () => {
  const ME = { id: 'main', name: null, colour: 0, kind: 'adult' };
  const GROWN = { id: 'grown', name: null, colour: 2, kind: 'adult' };
  const KID = { id: 'kid', name: null, colour: 1, kind: 'kids' };
  const KID2 = { id: 'kid2', name: null, colour: 3, kind: 'kids' };
  const PIN = { salt: 's', hash: 'h' };
  const profileOf = (viewers: unknown, parental: unknown, kids = false): LoadedProfile => ({ doc: { v: 10, viewers, parental } as never, newer: false, migratedFrom: null, ...(kids ? { kids: true as const } : {}) });
  const KIDS_VIEW = profileOf([ME, KID], PIN, true);

  /** An engine that answers `setViewer` with `answers[id]` (default `ok`), then `read`; what it was asked. */
  function engineOf(answers: Record<string, ViewerAnswer['result'] | Error> = {}, read: LoadedProfile | null = KIDS_VIEW): UnaskedEngine & { asked: string[] } {
    const asked: string[] = [];
    return {
      asked,
      setViewer(id) {
        asked.push(id);
        const answer = answers[id] ?? 'ok';
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ result: answer, waitMs: 0 });
      },
      profile() {
        asked.push('profile');
        return Promise.resolve(read);
      },
    };
  }

  it('goes on as the viewer stored when no PIN guards an adult, asking the worker nothing', async () => {
    for (const profile of [
      profileOf([ME, KID], undefined),
      profileOf([ME, KID], { ...PIN, adults: false }),
      profileOf([ME, GROWN], PIN),
      profileOf(undefined, PIN),
      // The stored viewer is a kids viewer already.
      profileOf([ME, KID], PIN, true),
    ]) {
      const engine = engineOf();
      expect(await startUnasked(engine, profile)).toBe(profile);
      expect(engine.asked).toEqual([]);
    }
  });

  it('starts as the first kids viewer, never as the adult stored', async () => {
    const engine = engineOf();
    expect(await startUnasked(engine, profileOf([ME, GROWN, KID, KID2], PIN))).toBe(KIDS_VIEW);
    expect(engine.asked).toEqual(['kid', 'profile']);
  });

  it('passes over entries that are no viewer, and goes on as stored when no kids viewer is one', async () => {
    const second = engineOf({ kid: 'no-viewer' });
    expect(await startUnasked(second, profileOf([ME, null, 'x', KID, KID2], PIN))).toBe(KIDS_VIEW);
    expect(second.asked).toEqual(['kid', 'kid2', 'profile']);
    const none = engineOf({ kid: 'no-viewer' });
    const stored = profileOf([ME, KID], PIN);
    expect(await startUnasked(none, stored)).toBe(stored);
  });

  it("fails rather than start as an adult: the switch failed, or the view read isn't a kids viewer's", async () => {
    const guarded = profileOf([ME, KID], PIN);
    await expect(startUnasked(engineOf({ kid: new Error('worker gone') }), guarded)).rejects.toThrow('worker gone');
    await expect(startUnasked(engineOf({}, null), guarded)).rejects.toThrow('could not be read');
    await expect(startUnasked(engineOf({}, guarded), guarded)).rejects.toThrow('could not be read');
  });
});
