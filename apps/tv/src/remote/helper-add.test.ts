import { signal } from '@preact/signals';
import type { RelayAddPayload } from '@lablo/protocol/relay-frames';
import { RELAY_ADD_STATUSES } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { Refusal } from '../gate/gate-state';
import type { SourceDraft } from '../onboarding/form';
import type { LoadErrorCode, LoadResult } from '../onboarding/loader';
import { LoadError } from '../onboarding/loader';
import { statusFor } from '../pairing/pair-draft';
import type { HelperAddSettings } from './helper-add';
import { createHelperAdd } from './helper-add';

/**
 * A family helper's source on the TV (RELAY step 79d3): the pairing's checks, the config's refusal,
 * one add at a time, loaded as Sources › Add loads one (the refreshes held), and the status at the
 * end. Over a loader that records its drafts and settles when told.
 */

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const M3U: RelayAddPayload = { v: 1, source: { type: 'm3u', url: 'HTTPS://Lists.example/tv.m3u' }, name: ' Home ', epg: ['http://guide.example/a.xml', 'http://guide.example/a.xml'] };
const XTREAM: RelayAddPayload = { v: 1, source: { type: 'xtream', server: 'http://Panel.example:8080', username: ' ali ', password: 'secret' } };

function setup(options: { readonly refused?: boolean; readonly noRefusal?: boolean } = {}) {
  const drafts: SourceDraft[] = [];
  const settles: Array<{ ok: (result: LoadResult) => void; fail: (error: unknown) => void }> = [];
  const told: string[] = [];
  const refusal = signal<Refusal | null>(options.refused === true ? { id: 'no-new-sources', message: null } : null);
  const settings: HelperAddSettings = {
    addSource: {
      loader: {
        start: (draft) => {
          drafts.push(draft);
          const done = new Promise<LoadResult>((ok, fail) => settles.push({ ok, fail }));
          return { done, cancel: () => told.push('cancel') };
        },
      },
      ...(options.noRefusal === true ? {} : { refusal }),
      busy: (on) => told.push(`busy ${String(on)}`),
    },
    sourceAdded: () => told.push('added'),
  };
  const adds = createHelperAdd();
  const outcomes: unknown[] = [];
  const add = (payload: RelayAddPayload, given: HelperAddSettings | null = settings): void => void adds.add(given, payload).then((outcome) => outcomes.push(outcome));
  return { add, drafts, settles, told, outcomes, refusal, settings };
}

describe("a helper's source on the TV (step 79d3)", () => {
  it('loads the payload through the pairing\'s checks, the refreshes held; `ok` once it is in, then the screens read it', async () => {
    const t = setup();
    t.add(M3U);
    await flush();
    // The form's own checks: the link normalized, the name trimmed, a guide given twice kept once.
    expect(t.drafts).toEqual([{ type: 'm3u', name: 'Home', named: true, url: 'https://lists.example/tv.m3u', epgUrls: ['http://guide.example/a.xml'] }]);
    expect([t.told, t.outcomes]).toEqual([['busy true'], []]);
    t.settles[0]!.ok({ live: 3, movies: 0, series: 0 });
    await flush();
    expect(t.told).toEqual(['busy true', 'busy false', 'added']);
    expect(t.outcomes).toEqual([{ status: 'ok' }]);
  });

  it('says `pin` when locked groups came in and no PIN is set (the result\'s `askPin`)', async () => {
    const t = setup();
    t.add(XTREAM);
    await flush();
    expect(t.drafts).toEqual([{ type: 'xtream', name: 'panel.example', named: false, account: { base: 'http://panel.example:8080', username: 'ali', password: 'secret' }, epgUrls: [] }]);
    t.settles[0]!.ok({ live: 3, movies: 0, series: 0, askPin: true });
    await flush();
    expect(t.outcomes).toEqual([{ status: 'ok', pin: true }]);
    const u = setup();
    u.add(XTREAM);
    await flush();
    u.settles[0]!.ok({ live: 3, movies: 0, series: 0, askPin: false });
    await flush();
    expect(u.outcomes).toEqual([{ status: 'ok' }]);
  });

  it("answers a failed load with the pairing's status for it; the hold let go, the screens told nothing", async () => {
    for (const code of ['auth', 'expired', 'blocked', 'blocklisted', 'network', 'http', 'format', 'empty', 'storage', 'other'] as LoadErrorCode[]) {
      const t = setup();
      t.add(M3U);
      await flush();
      t.settles[0]!.fail(new LoadError(code));
      await flush();
      expect([code, t.outcomes, t.told]).toEqual([code, [{ status: statusFor(code) }], ['busy true', 'busy false']]);
    }
    // Something that isn't a LoadError is "couldn't reach".
    const t = setup();
    t.add(M3U);
    await flush();
    t.settles[0]!.fail(new Error('worker gone'));
    await flush();
    expect(t.outcomes).toEqual([{ status: 'unreachable' }]);
  });

  it("every status a load can end in is an add's", () => {
    for (const code of ['auth', 'expired', 'blocked', 'blocklisted', 'network', 'http', 'format', 'empty', 'file', 'storage', 'other', 'refused'] as const) {
      expect([code, (RELAY_ADD_STATUSES as readonly string[]).indexOf(statusFor(code)) >= 0]).toEqual([code, true]);
    }
  });

  it('answers `blocked` when the config refuses new sources, loading nothing', async () => {
    const t = setup({ refused: true });
    t.add(M3U);
    await flush();
    expect([t.drafts, t.told, t.outcomes]).toEqual([[], [], [{ status: 'blocked' }]]);
    // The refusal read at each add: lifted, the next one loads.
    t.refusal.value = null;
    t.add(M3U);
    await flush();
    expect(t.drafts).toHaveLength(1);
    // No refusal signal at all: nothing is refused.
    const u = setup({ noRefusal: true });
    u.add(M3U);
    await flush();
    expect(u.drafts).toHaveLength(1);
  });

  it('acks `bad` a payload the form would refuse, before anything else', async () => {
    const t = setup({ refused: true });
    t.add({ v: 1, source: { type: 'xtream', server: 'http://panel.example', username: 'ali', password: ' ' } });
    t.add({ v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' }, epg: ['http://'] });
    await flush();
    expect([t.drafts, t.outcomes]).toEqual([[], ['bad', 'bad']]);
    // Before `busy` too: while one loads, a bad payload is still `bad`.
    const u = setup();
    u.add(M3U);
    u.add({ v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' }, epg: ['http://'] });
    await flush();
    expect([u.drafts.length, u.outcomes]).toEqual([1, ['bad']]);
  });

  it('takes one add at a time, whoever asks: another meanwhile is `busy`; after the first ends, the next loads', async () => {
    const t = setup();
    t.add(M3U);
    t.add(XTREAM);
    await flush();
    expect([t.drafts.length, t.outcomes]).toEqual([1, ['busy']]);
    t.settles[0]!.fail(new LoadError('network'));
    await flush();
    t.add(XTREAM);
    await flush();
    expect(t.drafts.map((draft) => draft.type)).toEqual(['m3u', 'xtream']);
    t.settles[1]!.ok({ live: 1, movies: 0, series: 0 });
    await flush();
    t.add(M3U);
    await flush();
    expect(t.drafts).toHaveLength(3);
    expect(t.outcomes).toEqual(['busy', { status: 'unreachable' }, { status: 'ok' }]);
  });

  it("refuses an add before main has Settings' add (no settings, or none of its add)", async () => {
    const t = setup();
    t.add(M3U, null);
    t.add(M3U, { sourceAdded: () => undefined });
    await flush();
    expect([t.drafts, t.outcomes]).toEqual([[], ['refused', 'refused']]);
  });

  it('loads with no `busy` or `sourceAdded` given', async () => {
    const t = setup();
    t.add(M3U, { addSource: { loader: t.settings.addSource!.loader } });
    await flush();
    t.settles[0]!.ok({ live: 1, movies: 0, series: 0 });
    await flush();
    expect(t.outcomes).toEqual([{ status: 'ok' }]);
  });
});
