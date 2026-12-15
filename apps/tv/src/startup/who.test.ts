import type { VNode } from 'preact';
import type { LoadedProfile, ProfileEdit, Viewer } from '@lablo/data';
import type { LockState, UnlockAnswer, ViewerAnswer } from '@lablo/data/client';
import { stripIsolates } from '@lablo/core';
import type { Intent } from '@lablo/platform-api';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { PIN_SCREEN } from '../parental/parental';
import type { StartPinCheck } from '../settings/settings';
import { VIEWER_CANCEL, VIEWER_NAME, VIEWER_OK } from './name-form';
import type { Who, WhoEngine, WhoOptions } from './who';
import { WHO_FORGOT, WHO_INTRO, WHO_SCREEN, WHO_START, WHO_ZONE, createWho } from './who';
import { AVATARS } from './avatars';
import { WhoView } from './WhoApp';

// RELAY step 81c2: "Who's watching?" at the start, when the profile has more than one viewer.

const KIDS = { lists: [], groups: [] };
const HOUSE: Viewer[] = [
  { id: 'main', name: 'Quill', colour: 3, kind: 'adult' },
  { id: 'kid', name: 'Kid', colour: 1, kind: 'kids', kids: KIDS },
  { id: 'grown', name: null, colour: 5, kind: 'adult' },
];

function profileOf(viewers: unknown[] | undefined, language: string | null = 'en', mark = 'stored', more: { parental?: unknown; kids?: true } = {}): LoadedProfile {
  return {
    doc: { v: 10, mark, onboarding: { language, disclaimerAt: 1, consent: true }, sources: [{ id: 's1', type: 'm3u' }], viewers, parental: more.parental } as never,
    newer: false,
    migratedFrom: null,
    ...(more.kids === true ? { kids: true as const } : {}),
  };
}

type Settle<T> = { resolve(value: T): void; reject(error: unknown): void };

/** A data engine whose answers the test settles. */
class FakeEngine implements WhoEngine {
  viewerAsk: Settle<string> | null = null;
  switches: { id: string; pin: string | undefined; chosen: boolean | undefined; settle: Settle<ViewerAnswer> }[] = [];
  profileReads: Settle<LoadedProfile | null>[] = [];
  viewer(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.viewerAsk = { resolve, reject };
    });
  }
  setViewer(id: string, pin?: string, chosen?: boolean): Promise<ViewerAnswer> {
    return new Promise((resolve, reject) => {
      this.switches.push({ id, pin, chosen, settle: { resolve, reject } });
    });
  }
  profile(): Promise<LoadedProfile | null> {
    return new Promise((resolve, reject) => {
      this.profileReads.push({ resolve, reject });
    });
  }
  adds: { viewer: { id: string; name: string | null; colour: number }; pin: string | undefined; settle: Settle<ViewerAnswer> }[] = [];
  addViewer(viewer: { id: string; name: string | null; colour: number }, pin?: string): Promise<ViewerAnswer> {
    return new Promise((resolve, reject) => {
      this.adds.push({ viewer, pin, settle: { resolve, reject } });
    });
  }
  edits: { edit: ProfileEdit; settle: Settle<boolean> }[] = [];
  editProfile(edit: ProfileEdit): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.edits.push({ edit, settle: { resolve, reject } });
    });
  }
  lockState(): Promise<LockState> {
    return Promise.reject(new Error('not asked'));
  }
  unlock(): Promise<UnlockAnswer> {
    return Promise.reject(new Error('not asked'));
  }
  checkPin(): Promise<UnlockAnswer> {
    return Promise.reject(new Error('not asked: the pad checks through setViewer'));
  }
  setPin(): Promise<boolean> {
    return Promise.reject(new Error('not asked'));
  }
  relock(): Promise<void> {
    return Promise.reject(new Error('not asked'));
  }
}

/** A TV's keyboard that never opens, and no input to find. */
const KEYS: Pick<WhoOptions, 'platform' | 'find'> = { platform: { textKey: () => null, onSoftKeyboard: () => () => undefined }, find: () => null };

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

interface Setup {
  engine: FakeEngine;
  who: Who;
  profile: LoadedProfile;
  warned: string[];
  /** What `done` settled with (`undefined` until it does). */
  ended: () => LoadedProfile | undefined;
}

function setup(viewers: unknown[] | undefined = HOUSE, language: string | null = 'en', profile = profileOf(viewers, language), chosen?: boolean): Setup {
  const engine = new FakeEngine();
  const warned: string[] = [];
  const who = createWho({ ...KEYS, engine, profile, chosen, newId: () => 'new', warn: (message) => warned.push(message) });
  let ended: LoadedProfile | undefined;
  void who.done.then((value) => {
    ended = value;
  });
  return { engine, who, profile, warned, ended: () => ended };
}

/** The picker up, the viewer stored on this TV known. */
async function ready(stored = 'main', viewers: unknown[] = HOUSE): Promise<Setup> {
  const s = setup(viewers);
  s.engine.viewerAsk!.resolve(stored);
  await flush();
  return s;
}

const focusOf = (who: Who): [string, string, number] => {
  const f = who.nav.snapshot();
  return [f.screen, f.zone, f.index];
};

const press = (who: Who, ...intents: Intent[]): void => {
  for (const intent of intents) who.nav.handle(intent);
};

const typePin = (who: Who, pin: string): void => {
  for (const digit of pin) who.nav.handle(`DIGIT_${digit}` as Intent);
};

describe('createWho: the tiles (RELAY step 81c2)', () => {
  it("shows the profile's viewers, the main one first, with the focus on the viewer stored once it is known", async () => {
    const s = setup();
    expect(s.who.viewers.value.map((v) => v.id)).toEqual(['main', 'kid', 'grown']);
    expect(s.who.ready.value).toBe(false);
    expect(s.who.language).toBe('en');
    // Nothing is taken before the stored viewer is known.
    press(s.who, 'OK');
    await flush();
    expect(s.engine.switches).toEqual([]);
    expect(s.ended()).toBeUndefined();
    s.engine.viewerAsk!.resolve('grown');
    await flush();
    expect(s.who.ready.value).toBe(true);
    expect(s.who.stored.value).toBe('grown');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 2]);
    press(s.who, 'LEFT');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 1]);
  });

  it('starts on the main viewer when the stored one is gone, or when it cannot be read', async () => {
    const gone = await ready('nobody');
    expect(gone.who.stored.value).toBe('main');
    expect(focusOf(gone.who)).toEqual([WHO_SCREEN, WHO_ZONE, 0]);
    const s = setup();
    s.engine.viewerAsk!.reject(new Error('worker gone'));
    await flush();
    expect(s.who.ready.value).toBe(true);
    expect(s.who.stored.value).toBe('main');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 0]);
    expect(s.warned).toEqual(['The viewer watching could not be read']);
  });

  it('asks nothing when only one viewer is readable: the start goes on with the profile read', async () => {
    const s = setup([{ id: 'main', name: null, colour: 0, kind: 'adult' }, { id: 'BAD ID', name: 'x', colour: 0, kind: 'adult' }]);
    await flush();
    expect(s.who.viewers.value).toHaveLength(1);
    expect(s.ended()).toBe(s.profile);
    expect(s.engine.viewerAsk).toBeNull();
  });

  it("is in the profile's language (null: the TV's)", () => {
    expect(setup(HOUSE, 'ar').who.language).toBe('ar');
    expect(setup(HOUSE, null).who.language).toBeNull();
  });
});

describe('createWho: a pick (RELAY step 81c2)', () => {
  it('ends at once on the viewer stored, with the profile read: no switch', async () => {
    const s = await ready('kid');
    press(s.who, 'OK');
    await flush();
    expect(s.engine.switches).toEqual([]);
    expect(s.ended()).toBe(s.profile);
  });

  it("switches to another viewer, then reads the profile again: the start goes on with that viewer's view", async () => {
    const s = await ready('main');
    press(s.who, 'RIGHT', 'RIGHT', 'OK');
    expect(s.who.busy.value).toBe(true);
    expect(s.engine.switches.map((x) => [x.id, x.pin])).toEqual([['grown', undefined]]);
    // A second OK or Back while the worker answers does nothing.
    press(s.who, 'OK', 'BACK');
    await flush();
    expect(s.engine.switches).toHaveLength(1);
    expect(s.ended()).toBeUndefined();
    s.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    expect(s.engine.profileReads).toHaveLength(1);
    expect(s.who.busy.value).toBe(true);
    expect(s.ended()).toBeUndefined();
    const read = profileOf(HOUSE, 'en', 'grown');
    s.engine.profileReads[0]!.resolve(read);
    await flush();
    expect(s.who.busy.value).toBe(false);
    expect(s.ended()).toBe(read);
  });

  it('goes on as the viewer stored when the picked one is gone, or the worker fails', async () => {
    const gone = await ready('main');
    press(gone.who, 'RIGHT', 'OK');
    gone.engine.switches[0]!.settle.resolve({ result: 'no-viewer', waitMs: 0 });
    await flush();
    expect(gone.engine.profileReads).toEqual([]);
    expect(gone.ended()).toBe(gone.profile);
    const failed = await ready('main');
    press(failed.who, 'RIGHT', 'OK');
    failed.engine.switches[0]!.settle.reject(new Error('worker gone'));
    await flush();
    expect(failed.ended()).toBe(failed.profile);
    expect(failed.who.busy.value).toBe(false);
    expect(failed.warned).toEqual(['The viewer could not be switched']);
  });

  it('goes on with the profile read before when the read after the switch fails (or finds none)', async () => {
    const s = await ready('main');
    press(s.who, 'RIGHT', 'OK');
    s.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    s.engine.profileReads[0]!.reject(new Error('worker gone'));
    await flush();
    expect(s.ended()).toBe(s.profile);
    expect(s.warned).toEqual(['The profile could not be read after the viewer was picked']);
    const none = await ready('main');
    press(none.who, 'RIGHT', 'OK');
    none.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    none.engine.profileReads[0]!.resolve(null);
    await flush();
    expect(none.ended()).toBe(none.profile);
  });

  it('goes on as the viewer stored on Back', async () => {
    const s = await ready('kid');
    press(s.who, 'RIGHT', 'BACK');
    await flush();
    expect(s.engine.switches).toEqual([]);
    expect(s.ended()).toBe(s.profile);
  });

  it('settles no more once disposed', async () => {
    const s = await ready('main');
    press(s.who, 'RIGHT', 'OK');
    s.who.dispose();
    s.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    expect(s.engine.profileReads).toEqual([]);
    press(s.who, 'BACK');
    await flush();
    expect(s.ended()).toBeUndefined();
  });
});

describe("createWho: leaving a kids viewer for an adult asks the PIN (RELAY step 81c2)", () => {
  /** On the kids viewer, the main one picked: the worker answers `pin`, the pad opens. */
  async function asked(): Promise<Setup> {
    const s = await ready('kid');
    press(s.who, 'LEFT', 'OK');
    expect(s.engine.switches.map((x) => [x.id, x.pin])).toEqual([['main', undefined]]);
    s.engine.switches[0]!.settle.resolve({ result: 'pin', waitMs: 0 });
    await flush();
    return s;
  }

  it('opens a PIN pad whose check is the switch: wrong stays on the pad, the right PIN goes on', async () => {
    const s = await asked();
    expect(s.who.nav.top.id).toBe(PIN_SCREEN);
    expect(s.who.parental.pad.value).toEqual({ purpose: 'check', typed: 0, problem: null, busy: false });
    expect(s.who.busy.value).toBe(false);
    typePin(s.who, '0000');
    expect(s.engine.switches.map((x) => [x.id, x.pin])).toEqual([
      ['main', undefined],
      ['main', '0000'],
    ]);
    s.engine.switches[1]!.settle.resolve({ result: 'wrong', waitMs: 0 });
    await flush();
    expect(s.who.parental.pad.value).toMatchObject({ problem: 'wrong', typed: 0 });
    expect(s.engine.profileReads).toEqual([]);
    typePin(s.who, '4821');
    s.engine.switches[2]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    expect(s.who.parental.pad.value).toBeNull();
    expect(s.who.nav.top.id).toBe(WHO_SCREEN);
    const read = profileOf(HOUSE, 'en', 'main view');
    s.engine.profileReads[0]!.resolve(read);
    await flush();
    expect(s.ended()).toBe(read);
  });

  it("shows the worker's wait on the pad", async () => {
    const s = await asked();
    typePin(s.who, '1111');
    s.engine.switches[1]!.settle.resolve({ result: 'wait', waitMs: 60_000 });
    await flush();
    expect(s.who.parental.pad.value).toMatchObject({ problem: 'wait' });
    expect(s.ended()).toBeUndefined();
    // The pad waits as long as the worker said: digits do nothing meanwhile.
    typePin(s.who, '2222');
    expect(s.engine.switches).toHaveLength(2);
  });

  it('goes on (the profile read again) when the viewer went while the pad was up', async () => {
    const s = await asked();
    typePin(s.who, '4821');
    s.engine.switches[1]!.settle.resolve({ result: 'no-viewer', waitMs: 0 });
    await flush();
    expect(s.who.parental.pad.value).toBeNull();
    s.engine.profileReads[0]!.resolve(s.profile);
    await flush();
    expect(s.ended()).toBe(s.profile);
  });

  it('comes back to the tiles on Back, where another pick works', async () => {
    const s = await asked();
    press(s.who, 'BACK');
    expect(s.who.nav.top.id).toBe(WHO_SCREEN);
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 0]);
    expect(s.ended()).toBeUndefined();
    // Kids to kids, or the kids viewer again: no PIN.
    press(s.who, 'RIGHT', 'OK');
    await flush();
    expect(s.ended()).toBe(s.profile);
  });
});

describe('createWho: every adult needs the PIN with a kids viewer in the household (RELAY step 96u)', () => {
  const PINNED = { salt: 's', hash: 'h' };

  /** The picker up on a household with a PIN: `stored` watched last (the profile read is its view). */
  async function guarded(stored: string, parental: unknown = PINNED, chosen?: boolean): Promise<Setup> {
    const kids = stored === 'kid' ? (true as const) : undefined;
    const s = setup(HOUSE, 'en', profileOf(HOUSE, 'en', 'stored', { parental, kids }), chosen);
    s.engine.viewerAsk!.resolve(stored);
    await flush();
    return s;
  }

  /** OK on an adult's tile asked the worker with no PIN, and it wants one: the pad. */
  async function wantsPin(s: Setup): Promise<void> {
    expect(s.engine.switches.map((x) => x.pin)).toEqual([undefined]);
    s.engine.switches.pop()!.settle.resolve({ result: 'pin', waitMs: 0 });
    await flush();
    expect(s.who.nav.top.id).toBe(PIN_SCREEN);
  }

  it('asks the worker on the adult stored, and on another one, and opens the pad when it wants the PIN', async () => {
    for (const [id, keys] of [
      ['main', ['OK']],
      ['grown', ['RIGHT', 'RIGHT', 'OK']],
    ] as [string, Intent[]][]) {
      const s = await guarded('main');
      press(s.who, ...keys);
      await flush();
      expect(s.engine.switches.map((x) => [x.id, x.pin, x.chosen])).toEqual([[id, undefined, false]]);
      expect(s.ended()).toBeUndefined();
      await wantsPin(s);
      expect(s.who.parental.pad.value).toMatchObject({ purpose: 'check', typed: 0 });
      expect(s.ended()).toBeUndefined();
    }
  });

  it('starts as the adult with no PIN when the worker asks none: nothing on the TV can play (step 96u3)', async () => {
    const s = await guarded('main');
    press(s.who, 'OK');
    s.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const read = profileOf(HOUSE, 'en', 'main view');
    s.engine.profileReads[0]!.resolve(read);
    await flush();
    expect(s.ended()).toBe(read);
  });

  it('stays on the tiles when the worker fails on an adult', async () => {
    const s = await guarded('main');
    press(s.who, 'OK');
    s.engine.switches[0]!.settle.reject(new Error('worker gone'));
    await flush();
    expect(s.ended()).toBeUndefined();
    expect(s.who.busy.value).toBe(false);
    expect(s.who.nav.top.id).toBe(WHO_SCREEN);
  });

  it('starts as the adult stored only after the right PIN', async () => {
    const s = await guarded('main');
    press(s.who, 'OK');
    await wantsPin(s);
    typePin(s.who, '0000');
    expect(s.engine.switches.map((x) => [x.id, x.pin, x.chosen])).toEqual([['main', '0000', false]]);
    s.engine.switches[0]!.settle.resolve({ result: 'wrong', waitMs: 0 });
    await flush();
    expect(s.who.parental.pad.value).toMatchObject({ problem: 'wrong', typed: 0 });
    expect(s.ended()).toBeUndefined();
    typePin(s.who, '4821');
    s.engine.switches[1]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const read = profileOf(HOUSE, 'en', 'main view');
    s.engine.profileReads[0]!.resolve(read);
    await flush();
    expect(s.ended()).toBe(read);
  });

  it('stays on the tiles on Back with an adult stored, from the pad and from the tiles', async () => {
    const s = await guarded('main');
    press(s.who, 'BACK');
    await flush();
    expect(s.ended()).toBeUndefined();
    press(s.who, 'OK');
    await wantsPin(s);
    press(s.who, 'BACK');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 0]);
    press(s.who, 'BACK');
    await flush();
    expect(s.ended()).toBeUndefined();
    expect(s.engine.switches).toEqual([]);
    // Another key still works: the tiles are not stuck.
    press(s.who, 'RIGHT');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 1]);
  });

  it('goes on as a kids viewer stored on Back, and at once on its own tile', async () => {
    const back = await guarded('kid');
    press(back.who, 'BACK');
    await flush();
    expect(back.ended()).toBe(back.profile);
    const own = await guarded('kid');
    press(own.who, 'OK');
    await flush();
    expect(own.ended()).toBe(own.profile);
    expect(own.engine.switches).toEqual([]);
  });

  it('keeps the kids tiles free from an adult', async () => {
    const s = await guarded('main');
    press(s.who, 'RIGHT', 'OK');
    expect(s.engine.switches.map((x) => [x.id, x.pin])).toEqual([['kid', undefined]]);
    s.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const read = profileOf(HOUSE, 'en', 'kid view', { parental: PINNED, kids: true });
    s.engine.profileReads[0]!.resolve(read);
    await flush();
    expect(s.ended()).toBe(read);
  });

  it('stays on the tiles when a kids pick fails, rather than start as the adult stored', async () => {
    const gone = await guarded('main');
    press(gone.who, 'RIGHT', 'OK');
    gone.engine.switches[0]!.settle.resolve({ result: 'no-viewer', waitMs: 0 });
    await flush();
    expect(gone.ended()).toBeUndefined();
    const failed = await guarded('main');
    press(failed.who, 'RIGHT', 'OK');
    failed.engine.switches[0]!.settle.reject(new Error('worker gone'));
    await flush();
    expect(failed.ended()).toBeUndefined();
    expect(failed.who.busy.value).toBe(false);
    // The switch went through, its view didn't: the profile in hand is the adult's.
    for (const settle of [(s: Setup) => s.engine.profileReads[0]!.reject(new Error('worker gone')), (s: Setup) => s.engine.profileReads[0]!.resolve(null)]) {
      const unread = await guarded('main');
      press(unread.who, 'RIGHT', 'OK');
      unread.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
      await flush();
      settle(unread);
      await flush();
      expect(unread.ended()).toBeUndefined();
      expect(unread.who.busy.value).toBe(false);
      // Picked again, it is asked for again.
      press(unread.who, 'OK');
      expect(unread.engine.switches).toHaveLength(2);
    }
  });

  it('never starts as the adult stored when the one asked for went while the pad was up: no PIN was checked', async () => {
    const s = await guarded('main');
    press(s.who, 'RIGHT', 'RIGHT', 'OK');
    await wantsPin(s);
    typePin(s.who, '0000');
    s.engine.switches[0]!.settle.resolve({ result: 'no-viewer', waitMs: 0 });
    await flush();
    s.engine.profileReads[0]!.resolve(s.profile);
    await flush();
    expect(s.ended()).toBeUndefined();
    expect(s.who.nav.top.id).toBe(WHO_SCREEN);
    // The next pick is judged by its own answer: one the worker lets in starts.
    press(s.who, 'LEFT', 'LEFT', 'OK');
    s.engine.switches[1]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const read = profileOf(HOUSE, 'en', 'main view');
    s.engine.profileReads[1]!.resolve(read);
    await flush();
    expect(s.ended()).toBe(read);
  });

  it('holds the adult tiles when the viewer stored cannot be read', async () => {
    const s = setup(HOUSE, 'en', profileOf(HOUSE, 'en', 'stored', { parental: PINNED }));
    s.engine.viewerAsk!.reject(new Error('worker gone'));
    await flush();
    press(s.who, 'OK');
    await wantsPin(s);
    expect(s.ended()).toBeUndefined();
    // A kids viewer's view in hand is no adult's start either: the main tile is asked for, not taken from it.
    const kid = setup(HOUSE, 'en', profileOf(HOUSE, 'en', 'stored', { parental: PINNED, kids: true }));
    kid.engine.viewerAsk!.reject(new Error('worker gone'));
    await flush();
    press(kid.who, 'OK');
    await flush();
    expect(kid.ended()).toBeUndefined();
    await wantsPin(kid);
  });

  it('asks nothing with the switch off, or no PIN: the stored adult starts on OK and on Back', async () => {
    for (const parental of [{ ...PINNED, adults: false }, null]) {
      for (const key of ['OK', 'BACK'] as Intent[]) {
        const s = await guarded('main', parental);
        press(s.who, key);
        await flush();
        expect(s.ended()).toBe(s.profile);
      }
    }
  });

  it("asks nothing at a start an adult's session made itself, and tells the worker so", async () => {
    const own = await guarded('main', PINNED, true);
    press(own.who, 'OK');
    await flush();
    expect(own.ended()).toBe(own.profile);
    const other = await guarded('main', PINNED, true);
    press(other.who, 'RIGHT', 'RIGHT', 'OK');
    expect(other.engine.switches.map((x) => [x.id, x.pin, x.chosen])).toEqual([['grown', undefined, true]]);
    // From a kids viewer the worker still asks, and the pad's check says the same.
    const kid = await guarded('kid', PINNED, true);
    press(kid.who, 'LEFT', 'OK');
    kid.engine.switches[0]!.settle.resolve({ result: 'pin', waitMs: 0 });
    await flush();
    typePin(kid.who, '4821');
    expect(kid.engine.switches.map((x) => [x.id, x.pin, x.chosen])).toEqual([
      ['main', undefined, true],
      ['main', '4821', true],
    ]);
  });
});

describe('createWho: "Forgot your PIN?" (RELAY step 96u3)', () => {
  const PINNED = { salt: 's', hash: 'h' };

  /** settings.js' login check, the test's to match. */
  class FakeCheck {
    runs: (() => void)[] = [];
    loads = 0;
    disposed = 0;
    readonly file = { check: { run: (matched: () => void) => void this.runs.push(matched) }, dispose: () => void (this.disposed += 1) } as unknown as StartPinCheck;
    readonly load = (): Promise<StartPinCheck> => {
      this.loads += 1;
      return Promise.resolve(this.file);
    };
  }

  async function forgetful(stored: string, more: { parental?: unknown; chosen?: boolean; load?: boolean } = {}): Promise<Setup & { check: FakeCheck; kept: [string, boolean | undefined][] }> {
    const { parental = PINNED, chosen, load = true } = more;
    const check = new FakeCheck();
    const engine = new FakeEngine();
    const kept: [string, boolean | undefined][] = [];
    engine.setPin = (pin?: string, proven?: boolean) => {
      kept.push([pin!, proven]);
      return Promise.resolve(true);
    };
    const profile = profileOf(HOUSE, 'en', 'stored', { parental, kids: stored === 'kid' ? true : undefined });
    const who = createWho({ ...KEYS, engine, profile, chosen, warn: () => undefined, loadCheck: load ? check.load : undefined });
    let ended: LoadedProfile | undefined;
    void who.done.then((value) => {
      ended = value;
    });
    engine.viewerAsk!.resolve(stored);
    await flush();
    return { engine, who, profile, warned: [], ended: () => ended, check, kept };
  }

  it('is under the tiles only where a tile can ask the PIN', async () => {
    const offered = async (stored: string, more?: Parameters<typeof forgetful>[1]): Promise<boolean> => {
      const s = await forgetful(stored, more);
      press(s.who, 'DOWN');
      const there = focusOf(s.who)[1] === WHO_FORGOT;
      expect(s.who.check !== null).toBe(there);
      if (there) {
        press(s.who, 'UP');
        expect(focusOf(s.who)[1]).toBe(WHO_ZONE);
      }
      return there;
    };
    expect(await offered('main')).toBe(true);
    expect(await offered('kid')).toBe(true);
    // The switch off: only leaving a kids viewer asks.
    expect(await offered('main', { parental: { ...PINNED, adults: false } })).toBe(false);
    expect(await offered('kid', { parental: { ...PINNED, adults: false } })).toBe(true);
    // No PIN, a start an adult's session made itself, no settings.js given.
    expect(await offered('kid', { parental: null })).toBe(false);
    expect(await offered('main', { chosen: true })).toBe(false);
    expect(await offered('main', { load: false })).toBe(false);
  });

  it("opens the pad for a new PIN only after the login check's match, and keeps it as proven", async () => {
    const s = await forgetful('grown');
    press(s.who, 'DOWN', 'OK');
    await flush();
    expect(s.check.loads).toBe(1);
    expect(s.check.runs).toHaveLength(1);
    // Asked, not matched: no pad, nothing kept, nothing started.
    expect(s.who.nav.top.id).toBe(WHO_SCREEN);
    expect(s.who.parental.pad.value).toBeNull();
    s.check.runs[0]!();
    expect(s.who.parental.pad.value).toMatchObject({ purpose: 'set' });
    typePin(s.who, '9753');
    typePin(s.who, '9750');
    await flush();
    expect(s.kept).toEqual([]);
    expect(s.who.changedPin.value).toBe(false);
    typePin(s.who, '9753');
    typePin(s.who, '9753');
    await flush();
    expect(s.kept).toEqual([['9753', true]]);
    // The tiles again, on the viewer stored, nothing started: the new PIN is asked there.
    expect(s.who.changedPin.value).toBe(true);
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 2]);
    expect(s.ended()).toBeUndefined();
    press(s.who, 'OK');
    expect(s.engine.switches.map((x) => [x.id, x.pin])).toEqual([['grown', undefined]]);
  });

  it('keeps nothing when the pad is closed, and waits for a pick on its way', async () => {
    const s = await forgetful('kid');
    press(s.who, 'DOWN', 'OK');
    await flush();
    s.check.runs[0]!();
    press(s.who, 'BACK');
    await flush();
    expect(s.kept).toEqual([]);
    expect(s.who.changedPin.value).toBe(false);
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_FORGOT, 0]);
    press(s.who, 'UP', 'LEFT', 'OK', 'DOWN', 'OK');
    await flush();
    expect(s.engine.switches.map((x) => x.id)).toEqual(['main']);
    expect(s.check.runs).toHaveLength(1);
  });

  it('opens nothing before the viewer stored is known', async () => {
    const check = new FakeCheck();
    const who = createWho({ ...KEYS, engine: new FakeEngine(), profile: profileOf(HOUSE, 'en', 'stored', { parental: PINNED }), warn: () => undefined, loadCheck: check.load });
    press(who, 'DOWN', 'OK');
    await flush();
    expect(check.loads).toBe(0);
    expect(who.nav.top.id).toBe(WHO_SCREEN);
  });

  it('ends the check with the picker', async () => {
    const s = await forgetful('main');
    press(s.who, 'DOWN', 'OK');
    await flush();
    s.who.dispose();
    expect(s.check.disposed).toBe(1);
  });
});

describe('createWho: "+ Add" (RELAY step 96v)', () => {
  const PINNED = { salt: 's', hash: 'h' };
  const ADULTS = HOUSE.filter((v) => v.kind === 'adult');
  const tiles = (who: Who): number => (who.home.zone(WHO_ZONE) as { count: number }).count;

  async function up(viewers: Viewer[], stored = 'main', parental: unknown = PINNED, chosen?: boolean): Promise<Setup & { checked: string[] }> {
    const s = setup(viewers, 'en', profileOf(viewers, 'en', 'stored', { parental, kids: stored === 'kid' ? true : undefined }), chosen);
    const checked: string[] = [];
    (s.engine as WhoEngine).checkPin = (pin: string) => {
      checked.push(pin);
      return Promise.resolve({ result: pin === '1234' ? 'ok' : 'wrong', waitMs: 0 });
    };
    s.engine.viewerAsk!.resolve(stored);
    await flush();
    return { ...s, checked };
  }

  /** OK on "+ Add". */
  const add = async (s: Setup): Promise<void> => {
    s.who.home.focus(WHO_ZONE, s.who.viewers.value.length);
    press(s.who, 'OK');
    await flush();
  };
  const save = async (s: Setup, name: string): Promise<void> => {
    s.who.form.setText(name);
    s.who.nav.top.focus('actions', VIEWER_OK);
    press(s.who, 'OK');
    await flush();
  };

  it('is the last tile while there is room', async () => {
    const at = (n: number): Viewer[] => [HOUSE[0]!, ...['a', 'b', 'c', 'd'].slice(0, n - 1).map((id) => ({ ...HOUSE[2]!, id }))];
    for (const [n, count] of [[2, 3], [4, 5], [5, 5]] as const) expect(tiles((await up(at(n))).who)).toBe(count);
  });

  it('opens the name form at once with no kids viewer, or no PIN; the new viewer is an adult whose tile takes the focus', async () => {
    const s = await up(ADULTS);
    await add(s);
    expect(s.who.nav.top.id).toBe(VIEWER_NAME);
    await save(s, 'Zed');
    expect(s.engine.adds.map((a) => [a.viewer, a.pin])).toEqual([[{ id: 'new', name: 'Zed', colour: 0 }, undefined]]);
    // On its way: the tiles again, and nothing else is taken (OK, Back).
    expect([s.who.nav.top.id, s.who.busy.value]).toEqual([WHO_SCREEN, true]);
    press(s.who, 'OK');
    expect(s.who.nav.top.id).toBe(WHO_SCREEN);
    press(s.who, 'BACK');
    await flush();
    expect([s.engine.switches.length, s.engine.adds.length, s.ended()]).toEqual([0, 1, undefined]);
    s.engine.adds[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const zed: Viewer = { id: 'new', name: 'Zed', colour: 0, kind: 'adult' };
    const after = profileOf([...ADULTS, zed], 'en', 'after');
    s.engine.profileReads[0]!.resolve(after);
    await flush();
    expect([s.who.viewers.value.map((v) => v.id), tiles(s.who), s.who.busy.value, s.who.failed.value]).toEqual([['main', 'grown', 'new'], 4, false, false]);
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 2]);
    // OK starts as the new one; the stored one's tile goes on with the profile read since.
    press(s.who, 'OK');
    expect(s.engine.switches.map((x) => x.id)).toEqual(['new']);
    s.engine.switches[0]!.settle.resolve({ result: 'pin', waitMs: 0 });
    await flush();
    press(s.who, 'BACK');
    s.who.home.focus(WHO_ZONE, 0);
    press(s.who, 'OK');
    await flush();
    expect(s.ended()).toBe(after);
    const free = await up(HOUSE, 'main', { adult: true });
    await add(free);
    expect(free.who.nav.top.id).toBe(VIEWER_NAME);
  });

  it.each([['main', undefined], ['main', true], ['kid', undefined]] as const)('asks the PIN first with one and a kids viewer, and gives it to the worker (stored: %s, chosen: %s)', async (stored, chosen) => {
    const s = await up(HOUSE, stored, PINNED, chosen);
    await add(s);
    expect(s.who.nav.top.id).toBe(PIN_SCREEN);
    typePin(s.who, '0000');
    await flush();
    expect([s.who.nav.top.id, s.checked]).toEqual([PIN_SCREEN, ['0000']]);
    typePin(s.who, '1234');
    await flush();
    expect(s.who.nav.top.id).toBe(VIEWER_NAME);
    await save(s, '  ');
    expect(s.engine.adds.map((a) => [a.viewer.name, a.pin])).toEqual([[null, '1234']]);
    expect(s.engine.switches).toEqual([]);
  });

  it('opens nothing before the viewer stored is known, and takes no answer once the picker is gone', async () => {
    const early = setup(ADULTS);
    await add(early);
    expect(early.who.nav.top.id).toBe(WHO_SCREEN);
    const s = await up(ADULTS);
    await add(s);
    await save(s, 'Zed');
    s.who.dispose();
    s.engine.adds[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    s.engine.profileReads[0]!.resolve(profileOf([...ADULTS, { id: 'new', name: 'Zed', colour: 0, kind: 'adult' }], 'en', 'after'));
    await flush();
    expect(s.who.viewers.value).toHaveLength(2);
  });

  it('adds nothing on Back from the pad or the form, or on Cancel', async () => {
    const s = await up(HOUSE);
    await add(s);
    press(s.who, 'BACK');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 3]);
    const t = await up(ADULTS);
    await add(t);
    press(t.who, 'BACK');
    expect(focusOf(t.who)).toEqual([WHO_SCREEN, WHO_ZONE, 2]);
    await add(t);
    t.who.nav.top.focus('actions', VIEWER_CANCEL);
    press(t.who, 'OK');
    await flush();
    expect([t.who.nav.top.id, t.engine.adds.length, t.ended()]).toEqual([WHO_SCREEN, 0, undefined]);
  });

  it('says a viewer not added, refused or failed, until the next try; a read that fails after it still shows its tile', async () => {
    const s = await up(ADULTS);
    await add(s);
    await save(s, 'Zed');
    s.engine.adds[0]!.settle.resolve({ result: 'no-viewer', waitMs: 0 });
    await flush();
    expect([s.who.failed.value, s.who.busy.value, tiles(s.who), s.engine.profileReads.length]).toEqual([true, false, 3, 0]);
    await add(s);
    expect(s.who.failed.value).toBe(false);
    await save(s, 'Zed');
    s.engine.adds[1]!.settle.reject(new Error('gone'));
    await flush();
    expect([s.who.failed.value, s.who.busy.value, s.warned]).toEqual([true, false, ['The viewer could not be added']]);
    await add(s);
    await save(s, 'Zed');
    s.engine.adds[2]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    s.engine.profileReads[0]!.reject(new Error('gone'));
    await flush();
    expect([s.who.viewers.value.slice(-1), s.who.failed.value, focusOf(s.who)[2]]).toEqual([[{ id: 'new', name: 'Zed', colour: 0, kind: 'adult' }], false, 2]);
  });
});

type Props = Record<string, unknown>;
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
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => (v.props as Props)['data-testid'] === id);
const byClass = (root: unknown, name: string): VNode[] => walk(root).filter((v) => String((v.props as Props).class ?? '').split(' ').indexOf(name) !== -1);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};
describe('createWho: the one viewer\'s intro as setup ends (RELAY step 96w)', () => {
  const ME: Viewer = { id: 'main', name: null, colour: 0, kind: 'adult' };
  const SHOWN = { kind: 'tip', id: WHO_INTRO };
  const down = (who: Who): unknown => who.home.zone(WHO_ZONE).neighbours?.down;

  function begin(viewers: Viewer[] | undefined, intro?: boolean): Setup {
    const engine = new FakeEngine();
    const warned: string[] = [];
    const profile = profileOf(viewers);
    const who = createWho({ ...KEYS, engine, profile, intro, newId: () => 'new', warn: (message) => warned.push(message) });
    let ended: LoadedProfile | undefined;
    void who.done.then((value) => {
      ended = value;
    });
    return { engine, who, profile, warned, ended: () => ended };
  }
  async function shown(viewers: Viewer[] | undefined = undefined): Promise<Setup> {
    const s = begin(viewers, true);
    s.engine.viewerAsk!.resolve('main');
    await flush();
    return s;
  }
  const save = async (s: Setup, name: string): Promise<void> => {
    s.who.form.setText(name);
    s.who.nav.top.focus('actions', VIEWER_OK);
    press(s.who, 'OK');
    await flush();
  };

  it('shows the one viewer and "+ Add" with the focus on "Start watching", and is marked as shown once it is', async () => {
    const s = begin(undefined, true);
    press(s.who, 'OK');
    await flush();
    expect([s.who.intro.value, s.who.ready.value, s.ended(), s.engine.edits]).toEqual([true, false, undefined, []]);
    s.engine.viewerAsk!.resolve('main');
    await flush();
    expect(s.who.viewers.value).toEqual([ME]);
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_START, 0]);
    expect(s.engine.edits.map((e) => e.edit)).toEqual([SHOWN]);
    expect(s.ended()).toBeUndefined();
    // The tile is above it, "+ Add" beside that.
    press(s.who, 'UP', 'RIGHT', 'RIGHT');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 1]);
    press(s.who, 'DOWN');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_START, 0]);
    // It goes on with the profile read: no switch.
    press(s.who, 'OK');
    await flush();
    expect([s.ended() === s.profile, s.engine.switches, s.engine.edits.length]).toEqual([true, [], 1]);
  });

  it('goes on with Back, and when the mark is not kept', async () => {
    const s = await shown();
    s.engine.edits[0]!.settle.reject(new Error('full'));
    await flush();
    expect(s.warned).toEqual(['The intro could not be marked as shown']);
    press(s.who, 'BACK');
    await flush();
    expect(s.ended()).toBe(s.profile);
  });

  it('is for one viewer, and only when asked: else the usual picker, or no question', async () => {
    const several = begin(HOUSE, true);
    several.engine.viewerAsk!.resolve('grown');
    await flush();
    expect([several.who.intro.value, focusOf(several.who), down(several.who), several.engine.edits]).toEqual([false, [WHO_SCREEN, WHO_ZONE, 2], undefined, []]);
    const one = begin([ME], undefined);
    await flush();
    expect([one.who.intro.value, one.ended() === one.profile, one.engine.viewerAsk, one.engine.edits]).toEqual([false, true, null, []]);
  });

  it('renames the one viewer on its tile: the name kept shows, and the start goes on with the profile read since', async () => {
    const s = await shown();
    press(s.who, 'UP', 'OK');
    expect([s.who.nav.top.id, s.who.form.text.value, s.who.renaming.value]).toEqual([VIEWER_NAME, '', true]);
    // No name still: nothing to keep.
    await save(s, ' ');
    expect([s.who.nav.top.id, s.engine.edits.length, s.who.busy.value]).toEqual([WHO_SCREEN, 1, false]);
    press(s.who, 'OK');
    await save(s, 'Quill');
    expect(s.engine.edits.slice(1).map((e) => e.edit)).toEqual([{ kind: 'viewer', change: { op: 'name', id: 'main', name: 'Quill' } }]);
    // On its way: nothing else is taken.
    press(s.who, 'OK');
    expect([s.who.nav.top.id, s.who.busy.value]).toEqual([WHO_SCREEN, true]);
    press(s.who, 'DOWN', 'OK', 'BACK');
    await flush();
    expect(s.ended()).toBeUndefined();
    s.engine.edits[1]!.settle.resolve(true);
    await flush();
    const after = profileOf([{ ...ME, name: 'Quill' }], 'en', 'after');
    s.engine.profileReads[0]!.resolve(after);
    await flush();
    expect([s.who.viewers.value, s.who.intro.value, s.who.failed.value, focusOf(s.who)]).toEqual([[{ ...ME, name: 'Quill' }], true, false, [WHO_SCREEN, WHO_ZONE, 0]]);
    // The form opens with it the next time.
    press(s.who, 'OK');
    expect(s.who.form.text.value).toBe('Quill');
    press(s.who, 'BACK', 'DOWN', 'OK');
    await flush();
    expect(s.ended()).toBe(after);
  });

  it('says a rename not kept, refused or failed, until the next try; a read that fails after it still shows the name', async () => {
    const s = await shown();
    const rename = async (name: string): Promise<void> => {
      s.who.home.focus(WHO_ZONE, 0);
      press(s.who, 'OK');
      await save(s, name);
    };
    await rename('A');
    s.engine.edits[1]!.settle.resolve(false);
    await flush();
    expect([s.who.failed.value, s.who.viewers.value[0]!.name, s.who.busy.value]).toEqual([true, null, false]);
    await rename('B');
    expect(s.who.failed.value).toBe(false);
    s.engine.edits[2]!.settle.reject(new Error('gone'));
    await flush();
    expect([s.who.failed.value, s.warned, s.who.busy.value]).toEqual([true, ['The viewer could not be renamed'], false]);
    await rename('C');
    s.engine.edits[3]!.settle.resolve(true);
    await flush();
    s.engine.profileReads[0]!.reject(new Error('gone'));
    await flush();
    expect([s.who.failed.value, s.who.viewers.value]).toEqual([false, [{ ...ME, name: 'C' }]]);
  });

  it('is the usual picker once a second viewer is added: no "Start watching", and a tile starts as its viewer', async () => {
    const s = await shown();
    expect(down(s.who)).toBe(WHO_START);
    press(s.who, 'UP', 'OK', 'BACK', 'RIGHT', 'OK');
    // (A rename left before: the form is a new viewer's now.)
    expect([s.who.nav.top.id, s.who.renaming.value]).toEqual([VIEWER_NAME, false]);
    await save(s, 'Zed');
    expect(s.engine.adds.map((a) => [a.viewer, a.pin])).toEqual([[{ id: 'new', name: 'Zed', colour: 1 }, undefined]]);
    s.engine.adds[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const zed: Viewer = { id: 'new', name: 'Zed', colour: 1, kind: 'adult' };
    const after = profileOf([ME, zed], 'en', 'after');
    s.engine.profileReads[0]!.resolve(after);
    await flush();
    expect([s.who.intro.value, focusOf(s.who)]).toEqual([false, [WHO_SCREEN, WHO_ZONE, 1]]);
    press(s.who, 'DOWN');
    expect(focusOf(s.who)).toEqual([WHO_SCREEN, WHO_ZONE, 1]);
    press(s.who, 'OK');
    expect(s.engine.switches.map((x) => x.id)).toEqual(['new']);
    s.engine.switches[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    const theirs = profileOf([ME, zed], 'en', 'theirs');
    s.engine.profileReads[1]!.resolve(theirs);
    await flush();
    expect(s.ended()).toBe(theirs);
  });

  it("starts as the one viewer on its tile once there are two: no rename", async () => {
    const s = await shown();
    press(s.who, 'UP', 'RIGHT', 'OK');
    await save(s, 'Zed');
    s.engine.adds[0]!.settle.resolve({ result: 'ok', waitMs: 0 });
    await flush();
    // (The read fails: the tiles as they were sent.)
    s.engine.profileReads[0]!.reject(new Error('gone'));
    await flush();
    expect(s.who.viewers.value.map((v) => v.name)).toEqual([null, 'Zed']);
    press(s.who, 'LEFT', 'OK');
    await flush();
    expect([s.who.nav.top.id, s.ended() === s.profile]).toEqual([WHO_SCREEN, true]);
  });
});

const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };

describe('WhoView (RELAY step 81c2)', () => {
  it('draws a tile per viewer: its colour, its mark, its name or "Viewer {n}" by its place, and "Kids"', async () => {
    const s = await ready('kid');
    const view = WhoView({ who: s.who, i18n: appI18n('en-US'), item: (i) => (i === 1 ? { ...ITEM, state: 'focused' } : ITEM), focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 1 } });
    const root = view as VNode;
    expect((root.props as Props)['data-testid']).toBe('who');
    expect((root.props as Props)['data-stored']).toBe('kid');
    expect((root.props as Props)['data-busy']).toBe('false');
    expect((root.props as Props)['data-index']).toBe(1);
    expect(textOf(byTestId(view, 'who-title')[0])).toBe("Who's watching?");
    const tiles = [0, 1, 2].map((i) => byTestId(view, `who-${i}`)[0]!);
    expect(tiles.map((t) => (t.props as Props).class)).toEqual(['who__tile who__tile--c3', 'who__tile who__tile--c1 is-focused', 'who__tile who__tile--c5']);
    expect(tiles.map((t) => [(t.props as Props)['data-viewer'], (t.props as Props)['data-kind']])).toEqual([
      ['main', 'adult'],
      ['kid', 'kids'],
      ['grown', 'adult'],
    ]);
    expect(tiles.map((t) => textOf(byClass(t, 'who__circle')))).toEqual(['Q', 'K', '3']);
    expect(tiles.map((t) => stripIsolates(textOf(byClass(t, 'who__name'))))).toEqual(['Quill', 'Kid', 'Profile 3']);
    expect(tiles.map((t) => textOf(byClass(t, 'who__kids')))).toEqual(['', 'Kids', '']);
    // A name of the user's own is never translated, and reads in its own direction.
    expect(byClass(tiles[0], 'who__name')[0]!.props).toMatchObject({ dir: 'auto', translate: false });
  });

  it("draws a viewer's picture in place of its mark (step 96w)", async () => {
    const s = await ready('main', [{ ...HOUSE[0]!, avatar: 0 }, { ...HOUSE[1]!, avatar: 3 }, HOUSE[2]!]);
    const view = WhoView({ who: s.who, i18n: appI18n('en-US'), item: () => ITEM, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 0 } });
    const circles = [0, 1, 2].map((i) => byClass(byTestId(view, `who-${i}`)[0]!, 'who__circle')[0]!);
    expect(circles.map((c) => [byClass(c, 'who__avatar').map((a) => (a.props as Props)['data-avatar']), textOf(c)])).toEqual([[[0], ''], [[3], ''], [[], '3']]);
    expect(walk(circles[1]).filter((v) => v.type === 'path').map((v) => (v.props as Props).d)).toEqual(AVATARS[3]!.map(([, d]) => d));
  });

  it('calls the main viewer with no name "Me", and draws the intro: its title, its line and "Start watching" (step 96w)', async () => {
    const s = await ready('main', [{ ...HOUSE[0]!, name: null }, HOUSE[2]!]);
    const draw = (start?: typeof ITEM): VNode => WhoView({ who: s.who, i18n: appI18n('en-US'), item: () => ITEM, start, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 0 } });
    const button = (root: VNode): unknown[] => walk(root).filter((v) => (v.props as Props).testId === 'who-start').map((v) => [(v.props as Props).label, (v.props as Props).variant]);
    expect([0, 1].map((i) => stripIsolates(textOf(byClass(byTestId(draw(), `who-${i}`)[0]!, 'who__name'))))).toEqual(['Me', 'Profile 2']);
    expect([textOf(byTestId(draw(), 'who-title')[0]), byTestId(draw(), 'who-line'), button(draw())]).toEqual(["Who's watching?", [], []]);
    expect([textOf(byTestId(draw(ITEM), 'who-title')[0]), textOf(byTestId(draw(ITEM), 'who-line')[0]), button(draw(ITEM))]).toEqual([
      'This is you. Add the people who watch?',
      'Each profile has its own favourites, lists and where they stopped. Press OK on one to change it.',
      [['Start watching', 'primary']],
    ]);
  });

  it('draws "+ Add" last while there is room, and a viewer not added (step 96v)', async () => {
    const draw = (s: Setup): VNode => WhoView({ who: s.who, i18n: appI18n('en-US'), item: (i) => (i === 3 ? { ...ITEM, state: 'focused' } : ITEM), focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 3 } });
    const s = await ready('main');
    const tile = byTestId(draw(s), 'who-add')[0]!;
    expect([textOf(tile), (tile.props as Props).class]).toEqual(['+Add', 'who__tile is-focused']);
    expect(byTestId(draw(s), 'who-failed')).toEqual([]);
    (s.who.failed as { value: boolean }).value = true;
    expect(textOf(byTestId(draw(s), 'who-failed'))).toBe("That change wasn't saved. Try again.");
    const full = await ready('main', [...HOUSE, { ...HOUSE[2]!, id: 'a' }, { ...HOUSE[2]!, id: 'b' }]);
    expect(byTestId(draw(full), 'who-add')).toEqual([]);
  });

  it('is in Arabic on an Arabic profile', async () => {
    const s = await ready('main');
    const view = WhoView({ who: s.who, i18n: appI18n('ar-SA'), item: () => ITEM, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 0 } });
    expect(textOf(byTestId(view, 'who-title')[0])).toBe('من يشاهد؟');
    const third = byTestId(view, 'who-2')[0]!;
    // Step 96d (question 5): "Profile", not "viewer".
    expect(stripIsolates(textOf(byClass(third, 'who__name')))).toBe(`الملف ${appI18n('ar-SA').number(3)}`);
    expect(textOf(byClass(byTestId(view, 'who-1')[0], 'who__kids'))).toBe('أطفال');
  });

  it('draws "Forgot your PIN?" under the tiles when given it, and that the PIN changed after one (step 96u3)', async () => {
    const s = await ready('main');
    const draw = (forgot?: typeof ITEM): VNode => WhoView({ who: s.who, i18n: appI18n('en-US'), item: () => ITEM, forgot, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 0 } });
    const button = (root: VNode): VNode[] => walk(root).filter((v) => (v.props as Props).testId === 'who-forgot');
    expect(button(draw())).toEqual([]);
    expect(button(draw(ITEM)).map((v) => (v.props as Props).label)).toEqual(['Forgot your PIN?']);
    expect(byTestId(draw(ITEM), 'who-pin-changed')).toEqual([]);
    (s.who.changedPin as { value: boolean }).value = true;
    expect(textOf(byTestId(draw(ITEM), 'who-pin-changed'))).toBe('PIN changed.');
  });

  it('marks a pick on its way', async () => {
    const s = await ready('main');
    press(s.who, 'RIGHT', 'OK');
    const view = WhoView({ who: s.who, i18n: appI18n('en-US'), item: () => ITEM, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 1 } });
    expect(((view as VNode).props as Props)['data-busy']).toBe('true');
  });
});
