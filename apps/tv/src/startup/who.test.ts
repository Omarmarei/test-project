import type { VNode } from 'preact';
import type { LoadedProfile, Viewer } from '@lablo/data';
import type { LockState, UnlockAnswer, ViewerAnswer } from '@lablo/data/client';
import { stripIsolates } from '@lablo/core';
import type { Intent } from '@lablo/platform-api';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { PIN_SCREEN } from '../parental/parental';
import type { Who, WhoEngine } from './who';
import { WHO_SCREEN, WHO_ZONE, createWho } from './who';
import { WhoView, viewerMark } from './WhoApp';

// RELAY step 81c2: "Who's watching?" at the start, when the profile has more than one viewer.

const KIDS = { lists: [], groups: [] };
const HOUSE: Viewer[] = [
  { id: 'main', name: 'Quill', colour: 3, kind: 'adult' },
  { id: 'kid', name: 'Kid', colour: 1, kind: 'kids', kids: KIDS },
  { id: 'grown', name: null, colour: 5, kind: 'adult' },
];

function profileOf(viewers: unknown[] | undefined, language: string | null = 'en', mark = 'stored'): LoadedProfile {
  return { doc: { v: 10, mark, onboarding: { language, disclaimerAt: 1, consent: true }, sources: [{ id: 's1', type: 'm3u' }], viewers } as never, newer: false, migratedFrom: null };
}

type Settle<T> = { resolve(value: T): void; reject(error: unknown): void };

/** A data engine whose answers the test settles. */
class FakeEngine implements WhoEngine {
  viewerAsk: Settle<string> | null = null;
  switches: { id: string; pin: string | undefined; settle: Settle<ViewerAnswer> }[] = [];
  profileReads: Settle<LoadedProfile | null>[] = [];
  viewer(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.viewerAsk = { resolve, reject };
    });
  }
  setViewer(id: string, pin?: string): Promise<ViewerAnswer> {
    return new Promise((resolve, reject) => {
      this.switches.push({ id, pin, settle: { resolve, reject } });
    });
  }
  profile(): Promise<LoadedProfile | null> {
    return new Promise((resolve, reject) => {
      this.profileReads.push({ resolve, reject });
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

function setup(viewers: unknown[] | undefined = HOUSE, language: string | null = 'en'): Setup {
  const engine = new FakeEngine();
  const profile = profileOf(viewers, language);
  const warned: string[] = [];
  const who = createWho({ engine, profile, warn: (message) => warned.push(message) });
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
    expect(s.who.viewers.map((v) => v.id)).toEqual(['main', 'kid', 'grown']);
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
    expect(s.who.viewers).toHaveLength(1);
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

  it('is in Arabic on an Arabic profile', async () => {
    const s = await ready('main');
    const view = WhoView({ who: s.who, i18n: appI18n('ar-SA'), item: () => ITEM, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 0 } });
    expect(textOf(byTestId(view, 'who-title')[0])).toBe('من يشاهد؟');
    const third = byTestId(view, 'who-2')[0]!;
    // Step 96d (question 5): "Profile", not "viewer".
    expect(stripIsolates(textOf(byClass(third, 'who__name')))).toBe(`الملف ${appI18n('ar-SA').number(3)}`);
    expect(textOf(byClass(byTestId(view, 'who-1')[0], 'who__kids'))).toBe('أطفال');
  });

  it('marks a pick on its way', async () => {
    const s = await ready('main');
    press(s.who, 'RIGHT', 'OK');
    const view = WhoView({ who: s.who, i18n: appI18n('en-US'), item: () => ITEM, focus: { screen: WHO_SCREEN, zone: WHO_ZONE, index: 1 } });
    expect(((view as VNode).props as Props)['data-busy']).toBe('true');
  });
});

describe('viewerMark', () => {
  it("is a name's first letter in capitals (a surrogate pair kept whole), else the place's number", () => {
    expect(viewerMark('quill', '1')).toBe('Q');
    expect(viewerMark('نجم', '1')).toBe('ن');
    const smile = String.fromCodePoint(0x1f600);
    expect(viewerMark(smile + 'x', '1')).toBe(smile);
    expect(viewerMark(null, '٣')).toBe('٣');
  });
});
