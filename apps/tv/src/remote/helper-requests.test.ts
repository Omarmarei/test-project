import type { RelayAnswer, RelayRequest } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { RelayAckReason, RelayEdit } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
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

function setup() {
  const state = { gated: false, failLineup: false, editWhy: null as RelayAckReason | null | 'throw' };
  const lineups: FakeLineup[] = [];
  const edits: { options: PhoneEditsOptions | null; asked: RelayEdit[] } = { options: null, asked: [] };
  let heard: ((event: LifecycleEvent) => void) | null = null;
  const requests = createHelperRequests({
    lineup: {} as PhoneLineupOptions['sources'],
    edits: {} as PhoneEditsOptions['sources'],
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
  return { requests, ask, answers, lineups, edits, state, lifecycle: (event: LifecycleEvent) => heard?.(event) };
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

  it('refuses what would drive what the TV shows (a key, text, search, a play) and a trust, making nothing', async () => {
    const t = setup();
    const bodies = [
      { k: 'key', n: 1, key: 'OK' },
      { k: 'text', n: 2, f: 1, text: 'x', done: false },
      { k: 'search', n: 3, query: 'news', from: 0 },
      { k: 'play', n: 4, key: 'x:s1:live:1' },
      { k: 'trust', n: 5, key: 'k', name: 'Gran' },
    ] as unknown as RelayRequest[];
    for (const body of bodies) t.ask(7, body);
    await flush();
    expect(t.answers).toEqual([1, 2, 3, 4, 5].map((n) => [7, { k: 'ack', re: n, why: 'refused' }]));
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
