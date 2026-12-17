import type { RelayAnswer, RelayRequest } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { RelayAckReason, RelayEdit } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { SourceDraft } from '../onboarding/form';
import type { LoadResult } from '../onboarding/loader';
import { LoadError } from '../onboarding/loader';
import type { HelperAddSettings } from './helper-add';
import type { HelperSettings } from './helper-prefs';
import { createHelperRequests } from './helper-requests';
import type { PhoneEdits, PhoneEditsOptions } from './phone-edits';
import type { LineupScope, PhoneLineup, PhoneLineupOptions } from './phone-lineup';

/**
 * A family helper's requests on the TV (RELAY step 79d1): the lineup and its edits, read as locked
 * whatever the TV's session is; nothing that drives what the TV shows. Over stand-in lineups and
 * edits that record what they were made with and asked.
 */

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface FakeLineup extends PhoneLineup {
  readonly options: PhoneLineupOptions;
  readonly asked: Array<[number, LineupScope, number]>;
  stopped: number;
  dropped: number;
}

/** `noSettings`: main passes no `settings` getter at all (remote.js's options leave it out). */
function setup(options: { readonly noSettings?: boolean } = {}) {
  /** The questions about a helper's source: each waits for its answer. */
  const questions: Array<{ id: string; answer: (id: string) => void }> = [];
  const state = { gated: false, failLineup: false, editWhy: null as RelayAckReason | null | 'throw', settings: 'in' as 'in' | 'none' | 'throw', large: false };
  const lineups: FakeLineup[] = [];
  const edits: { options: PhoneEditsOptions | null; asked: RelayEdit[] } = { options: null, asked: [] };
  let heard: ((event: LifecycleEvent) => void) | null = null;
  /** Settings' setters a helper's `prefs` called (step 79d2). */
  const told: string[] = [];
  /** The loads a helper's `add` started (step 79d3): each settles when told. */
  const loads: Array<{ draft: SourceDraft; ok: (result: LoadResult) => void; fail: (error: unknown) => void }> = [];
  const settings: HelperSettings & HelperAddSettings = {
    addSource: {
      loader: {
        start: (draft) => {
          const done = new Promise<LoadResult>((ok, fail) => loads.push({ draft, ok, fail }));
          return { done, cancel: () => undefined };
        },
      },
      busy: (on) => told.push(`busy ${String(on)}`),
    },
    sourceAdded: () => told.push('added'),
    language: { current: () => 'ar', set: (lang) => told.push(`lang ${lang}`) },
    player: {
      values: () => {
        if (state.settings === 'throw') throw new Error('no player yet');
        return {
          audio: null,
          subtitles: 'ar',
          size: 's',
          picture: 'fit',
          clock: false,
          still: null,
          infoBar: 5,
          buffer: 'fast',
          preview: false,
          captionBg: 'none',
          captionColor: 'cyan',
          largeText: state.large,
          theme: 'dark',
          density: 'normal',
          logos: 'off',
          view: 'list',
          guideDensity: 'normal',
        };
      },
      setLargeText: (on) => {
        told.push(`large ${String(on)}`);
        state.large = on;
      },
      setSubtitles: (lang) => told.push(`subs ${String(lang)}`),
      setSize: (size) => told.push(`size ${size}`),
      setCaptionBg: (bg) => told.push(`bg ${bg}`),
      setCaptionColor: (color) => told.push(`color ${color}`),
    },
  };
  const requests = createHelperRequests({
    lineup: {} as PhoneLineupOptions['sources'],
    edits: {} as PhoneEditsOptions['sources'],
    ...(options.noSettings === true ? {} : { settings: () => (state.settings === 'none' ? null : settings) }),
    alerts: {
      show: (spec) => ({ answer: new Promise<string>((done) => questions.push({ id: spec.id, answer: done })), close: () => undefined }),
    },
    gated: () => state.gated,
    lifecycle: (listener) => {
      heard = listener;
      return () => undefined;
    },
    makeLineup: (options) => {
      const fake: FakeLineup = {
        options,
        asked: [],
        stopped: 0,
        dropped: 0,
        page: (n, of, from) => {
          fake.asked.push([n, of, from]);
          if (state.failLineup) return Promise.reject(new Error('no worker'));
          return Promise.resolve({ k: 'lineup', re: n, total: lineups.indexOf(fake), from, rows: [] });
        },
        play: () => Promise.resolve(null),
        stop: () => {
          fake.stopped += 1;
        },
        drop: () => {
          fake.dropped += 1;
        },
      };
      lineups.push(fake);
      return fake;
    },
    makeEdits: (options): PhoneEdits => {
      edits.options = options;
      return {
        edit: (edit) => {
          edits.asked.push(edit);
          return state.editWhy === 'throw' ? Promise.reject(new Error('no worker')) : Promise.resolve(state.editWhy);
        },
      };
    },
  });
  const answers: Array<[number, RelayAnswer]> = [];
  const ask = (id: number, body: RelayRequest): void => requests.request(id, body, (answer) => answers.push([id, answer]));
  return { requests, ask, answers, lineups, edits, state, told, loads, questions, lifecycle: (event: LifecycleEvent) => heard?.(event) };
}

const SOURCES: LineupScope = { t: 'sources' };
const HIDE: RelayEdit = { kind: 'group', change: { op: 'hide', group: { src: 's1', name: 'News' } } };

describe("a helper's requests on the TV (step 79d1)", () => {
  it("pages each helper's lineup on a lineup of its own, read as locked", async () => {
    const t = setup();
    t.ask(1, { k: 'lineup', n: 4, of: SOURCES, from: 0 });
    t.ask(2, { k: 'lineup', n: 9, of: SOURCES, from: 0 });
    t.ask(1, { k: 'lineup', n: 5, of: SOURCES, from: 100 });
    await flush();
    expect(t.lineups).toHaveLength(2);
    expect(t.lineups.map((lineup) => lineup.options.asLocked)).toEqual([true, true]);
    expect(t.lineups[0]!.asked).toEqual([
      [4, SOURCES, 0],
      [5, SOURCES, 100],
    ]);
    expect(t.lineups[1]!.asked).toEqual([[9, SOURCES, 0]]);
    expect(t.answers).toEqual([
      [1, { k: 'lineup', re: 4, total: 0, from: 0, rows: [] }],
      [2, { k: 'lineup', re: 9, total: 1, from: 0, rows: [] }],
      [1, { k: 'lineup', re: 5, total: 0, from: 100, rows: [] }],
    ]);
  });

  it('writes an edit read as locked and acks it; one that went through drops every helper lineup\'s held rows', async () => {
    const t = setup();
    expect(t.edits.options?.asLocked).toBe(true);
    t.ask(1, { k: 'lineup', n: 1, of: SOURCES, from: 0 });
    t.ask(2, { k: 'lineup', n: 1, of: SOURCES, from: 0 });
    await flush();
    t.state.editWhy = 'missing';
    t.ask(2, { k: 'edit', n: 2, edit: HIDE });
    await flush();
    expect(t.lineups.map((lineup) => lineup.dropped)).toEqual([0, 0]);
    t.state.editWhy = null;
    t.ask(2, { k: 'edit', n: 3, edit: HIDE });
    await flush();
    expect(t.edits.asked).toEqual([HIDE, HIDE]);
    expect(t.lineups.map((lineup) => lineup.dropped)).toEqual([1, 1]);
    expect(t.answers.slice(2)).toEqual([
      [2, { k: 'ack', re: 2, why: 'missing' }],
      [2, { k: 'ack', re: 3 }],
    ]);
  });

  it('refuses what would drive what the TV shows (a key, a sound button, text, search, a play) and a trust, making nothing', async () => {
    const t = setup();
    const bodies = [
      { k: 'key', n: 1, key: 'OK' },
      { k: 'text', n: 2, f: 1, text: 'x', done: false },
      { k: 'search', n: 3, query: 'news', from: 0 },
      { k: 'play', n: 4, key: 'x:s1:live:1' },
      { k: 'trust', n: 5, key: 'k', name: 'Gran' },
      { k: 'sound', n: 6, op: 'mute' },
    ] as unknown as RelayRequest[];
    for (const body of bodies) t.ask(7, body);
    await flush();
    expect(t.answers).toEqual([1, 2, 3, 4, 5, 6].map((n) => [7, { k: 'ack', re: n, why: 'refused' }]));
    expect([t.lineups, t.edits.asked]).toEqual([[], []]);
  });

  it('is free only while the app shows and the gate is down (an alert on the TV stops no helper)', () => {
    const t = setup();
    const free = t.edits.options!.free;
    expect(free()).toBe(true);
    t.lifecycle('hidden');
    expect(free()).toBe(false);
    t.lifecycle('visible');
    expect(free()).toBe(true);
    t.state.gated = true;
    expect(free()).toBe(false);
    t.state.gated = false;
    t.ask(1, { k: 'lineup', n: 1, of: SOURCES, from: 0 });
    expect(t.lineups[0]!.options.free).toBe(free);
  });

  it("stops and forgets a helper's lineup when its session ends; the same number later gets a new one", async () => {
    const t = setup();
    t.ask(1, { k: 'lineup', n: 1, of: SOURCES, from: 0 });
    t.ask(2, { k: 'lineup', n: 1, of: SOURCES, from: 0 });
    t.requests.left(1);
    t.requests.left(3);
    expect(t.lineups.map((lineup) => lineup.stopped)).toEqual([1, 0]);
    t.ask(1, { k: 'lineup', n: 2, of: SOURCES, from: 0 });
    await flush();
    expect(t.lineups).toHaveLength(3);
    expect(t.lineups[2]!.asked).toEqual([[2, SOURCES, 0]]);
  });

  it("reads and changes the TV's settings for a helper (step 79d2): each answer carries the six after it", () => {
    const t = setup();
    t.ask(2, { k: 'prefs', n: 3 });
    t.ask(2, { k: 'prefs', n: 4, set: { large: true } });
    expect(t.answers).toEqual([
      [2, { k: 'prefs', re: 3, lang: 'ar', large: false, subs: 'ar', size: 's', bg: 'none', color: 'cyan' }],
      [2, { k: 'prefs', re: 4, lang: 'ar', large: true, subs: 'ar', size: 's', bg: 'none', color: 'cyan' }],
    ]);
    expect(t.told).toEqual(['large true']);
    expect([t.lineups, t.edits.asked]).toEqual([[], []]);
  });

  it("refuses a helper's settings while it isn't free, before main has them, and when reading them throws: nothing changes", () => {
    const t = setup();
    t.lifecycle('hidden');
    t.ask(1, { k: 'prefs', n: 1, set: { large: true } });
    t.lifecycle('visible');
    t.state.gated = true;
    t.ask(1, { k: 'prefs', n: 2, set: { large: true } });
    t.state.gated = false;
    t.state.settings = 'none';
    t.ask(1, { k: 'prefs', n: 3, set: { large: true } });
    t.state.settings = 'throw';
    t.ask(1, { k: 'prefs', n: 4, set: { large: true } });
    expect(t.answers).toEqual([1, 2, 3, 4].map((n) => [1, { k: 'ack', re: n, why: 'refused' }]));
    expect(t.told).toEqual([]);
  });

  it("refuses a helper's settings when main passes no settings getter at all", () => {
    const t = setup({ noSettings: true });
    t.ask(1, { k: 'prefs', n: 1 });
    t.ask(1, { k: 'prefs', n: 2, set: { large: true } });
    expect(t.answers).toEqual([1, 2].map((n) => [1, { k: 'ack', re: n, why: 'refused' }]));
    expect(t.told).toEqual([]);
  });

  it("asks about a helper's source, then adds it in the background (step 79d3): `added` with its status once the load ends", async () => {
    const t = setup();
    t.ask(2, { k: 'add', n: 5, payload: { v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' }, name: 'Home' } });
    // Another helper's meanwhile is `busy`; a payload the form refuses `bad`.
    t.ask(1, { k: 'add', n: 6, payload: { v: 1, source: { type: 'm3u', url: 'https://lists.example/b.m3u' } } });
    t.ask(1, { k: 'add', n: 7, payload: { v: 1, source: { type: 'm3u', url: 'https://lists.example/c.m3u' }, epg: ['http://'] } });
    await flush();
    // Nothing loads before the TV's yes.
    expect([t.loads, t.questions.map((q) => q.id)]).toEqual([[], ['helper-add']]);
    t.questions[0]!.answer('add');
    await flush();
    expect(t.loads.map((load) => load.draft)).toEqual([{ type: 'm3u', name: 'Home', named: true, url: 'https://lists.example/tv.m3u', epgUrls: [] }]);
    t.loads[0]!.ok({ live: 2, movies: 0, series: 0, askPin: true });
    await flush();
    t.ask(1, { k: 'add', n: 8, payload: { v: 1, source: { type: 'xtream', server: 'http://panel.example', username: 'ali', password: 'nope' } } });
    await flush();
    t.questions[1]!.answer('add');
    await flush();
    t.loads[1]!.fail(new LoadError('auth'));
    await flush();
    t.ask(2, { k: 'add', n: 9, payload: { v: 1, source: { type: 'm3u', url: 'https://lists.example/d.m3u' } } });
    await flush();
    // The helper gone, its question stays: the answer is the TV's.
    t.requests.left(2);
    t.questions[2]!.answer('cancel');
    await flush();
    expect(t.answers).toEqual([
      [1, { k: 'ack', re: 6, why: 'busy' }],
      [1, { k: 'ack', re: 7, why: 'bad' }],
      [2, { k: 'added', re: 5, status: 'ok', pin: true }],
      [1, { k: 'added', re: 8, status: 'auth_failed' }],
      [2, { k: 'added', re: 9, status: 'declined' }],
    ]);
    expect(t.told).toEqual(['busy true', 'busy false', 'added', 'busy true', 'busy false']);
  });

  it("refuses a helper's add while it isn't free, or before main has Settings: nothing loads", async () => {
    const payload = { v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' } } as const;
    const t = setup();
    t.lifecycle('hidden');
    t.ask(1, { k: 'add', n: 1, payload });
    t.lifecycle('visible');
    t.state.gated = true;
    t.ask(1, { k: 'add', n: 2, payload });
    t.state.gated = false;
    t.state.settings = 'none';
    t.ask(1, { k: 'add', n: 3, payload });
    const u = setup({ noSettings: true });
    u.ask(1, { k: 'add', n: 4, payload });
    await flush();
    expect([...t.answers, ...u.answers]).toEqual([1, 2, 3, 4].map((n) => [1, { k: 'ack', re: n, why: 'refused' }]));
    expect([t.loads, u.loads, t.questions, u.questions]).toEqual([[], [], [], []]);
  });

  it('refuses a lineup page or an edit that fails', async () => {
    const t = setup();
    t.state.failLineup = true;
    t.state.editWhy = 'throw';
    t.ask(1, { k: 'lineup', n: 6, of: SOURCES, from: 0 });
    t.ask(1, { k: 'edit', n: 7, edit: HIDE });
    await flush();
    expect(t.answers).toEqual([
      [1, { k: 'ack', re: 6, why: 'refused' }],
      [1, { k: 'ack', re: 7, why: 'refused' }],
    ]);
  });
});
