import { signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';
import type { BackupCallRequest, BackupRestoreResult, CancelToken } from '@lablo/data/client';
import { CancelError } from '@lablo/data/client';
import type { Intent } from '@lablo/platform-api';
import { describe, expect, it, vi } from 'vitest';
import type { LookBackHost } from './look-back';
import { createOnboarding } from './onboarding-state';
import { RESTORE_LIMIT_MS } from './restore-run';

// Setup's "I used Lablo on this TV before": the one look-up it is pressed for, and the only read of the TV's ID before a yes.

const REQUEST: BackupCallRequest = { platform: 'webos', appId: 'com.lablo.iptv', secret: 'LGUDID-1', base: 'http://127.0.0.1:3100' };
const WITH_SOURCE = { doc: { v: 8, sources: [{ id: 's1', type: 'm3u' }] } } as unknown as LoadedProfile;
const SOURCELESS = { doc: { v: 8, sources: [] } } as unknown as LoadedProfile;

interface Call {
  readonly request: BackupCallRequest;
  readonly onProgress?: (fraction: number) => void;
  readonly cancel?: CancelToken;
  resolve(result: BackupRestoreResult): void;
  reject(error: unknown): void;
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function setup(id: BackupCallRequest | null | Error = REQUEST) {
  const calls: Call[] = [];
  const restart = vi.fn();
  const warn = vi.fn();
  const timers: { run: () => void; ms: number; cleared: boolean }[] = [];
  const state = { profile: SOURCELESS as LoadedProfile | null, reads: 0 };
  const host: LookBackHost = {
    engine: {
      restoreBackup: (request, options) =>
        new Promise<BackupRestoreResult>((resolve, reject) => {
          calls.push({ request, onProgress: options.onProgress, cancel: options.cancel, resolve, reject });
          options.cancel?.onCancel(() => reject(new CancelError()));
        }),
      profile: () => Promise.resolve(state.profile),
    },
    request: () => {
      state.reads += 1;
      return id instanceof Error ? Promise.reject(id) : Promise.resolve(id);
    },
    slotFree: () => Promise.resolve(),
    restart,
    warn,
    timers: {
      set: (run, ms) => timers.push({ run, ms, cleared: false }) - 1,
      clear: (handle) => {
        timers[handle as number]!.cleared = true;
      },
    },
  };
  const answer = vi.fn();
  const ob = createOnboarding({
    platform: { rootBackPolicy: () => 'exit-dialog', exitApp: vi.fn(), textKey: () => null, onSoftKeyboard: () => () => undefined },
    loader: {
      start: () => {
        throw new Error('no source loads in these tests');
      },
    },
    now: () => 0,
    answer,
    trial: { weeks: signal<number | null | undefined>(6), unknown: null },
    lookBack: host,
  });
  const press = (...keys: Intent[]) => keys.map((k) => ob.nav.handle(k));
  const at = (): string => {
    const f = ob.nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  return { ob, look: ob.lookBack!, press, at, calls, restart, warn, timers, state, answer };
}

/** "I agree", from the first key point. */
const AGREE: readonly Intent[] = ['RIGHT', 'OK'];

/** The language, the terms, then "I used Lablo on this TV before". */
async function looking(s: ReturnType<typeof setup>): Promise<void> {
  s.press('OK', ...AGREE, 'DOWN', 'OK');
  await flush();
}

describe('"New here"', () => {
  it('reads no ID on the way to the source: "New here", "Not now", "Continue"', async () => {
    const s = setup();
    s.press('OK');
    expect(s.at()).toBe('agree · points 0');
    s.press(...AGREE);
    expect(s.at()).toBe('used · rows 0');
    s.press('OK');
    expect(s.at()).toBe('trial · actions 0');
    s.press('RIGHT', 'OK');
    expect(s.at()).toBe('choices · actions 0');
    s.press('OK');
    expect(s.at()).toBe('source · types 0');
    await flush();
    expect(s.state.reads).toBe(0);
    expect(s.calls).toEqual([]);
  });
});

describe('"I used Lablo on this TV before"', () => {
  it('reads the ID at its press, once, and looks with it, showing the progress', async () => {
    const s = setup();
    s.press('OK', ...AGREE, 'DOWN');
    expect(s.at()).toBe('used · rows 1');
    expect(s.state.reads).toBe(0);
    s.press('OK');
    expect(s.at()).toBe('looking · actions 0');
    await flush();
    expect(s.state.reads).toBe(1);
    expect(s.calls.map((c) => c.request)).toEqual([REQUEST]);
    expect(s.timers.map((t) => t.ms)).toEqual([RESTORE_LIMIT_MS]);
    expect(s.look.progress.value).toBeNull();
    s.calls[0]!.onProgress!(0.25);
    expect(s.look.progress.value).toBe(0.25);
    // It answers none of setup's questions.
    expect(s.answer.mock.calls.map(([said]) => Object.keys(said as object).join())).toEqual(['language', 'texts']);
  });

  it('starts the app again on the profile that came back, and takes no key meanwhile', async () => {
    const s = setup();
    await looking(s);
    s.calls[0]!.resolve({ state: 'restored', language: 'ar', sources: 1 });
    await flush();
    expect(s.restart.mock.calls).toEqual([[true]]);
    expect(s.look.phase.value).toBe('restarting');
    expect(s.timers[0]!.cleared).toBe(true);
    s.press('OK', 'BACK');
    expect(s.at()).toBe('looking · actions 0');
  });

  it('goes back to the rows with why when nothing came back, "New here" focused', async () => {
    const ends: [BackupRestoreResult, string][] = [
      [{ state: 'none' }, 'none'],
      [{ state: 'newer' }, 'newer'],
      [{ state: 'unreadable' }, 'unreadable'],
      [{ state: 'failed', failure: 'timeout' }, 'network'],
      [{ state: 'failed', failure: 'rate' }, 'rate'],
    ];
    for (const [result, notice] of ends) {
      const s = setup();
      await looking(s);
      s.calls[0]!.resolve(result);
      await flush();
      expect(s.at()).toBe('used · rows 0');
      expect(s.look.notice.value).toBe(notice);
      expect(s.look.phase.value).toBe('idle');
      expect(s.restart).not.toHaveBeenCalled();
      // Again: the line goes while it looks, and the ID is read again.
      s.press('DOWN', 'OK');
      expect(s.look.notice.value).toBeNull();
      await flush();
      expect([s.calls.length, s.state.reads]).toEqual([2, 2]);
    }
  });

  it('asks nothing of the server when the TV gives no ID', async () => {
    const s = setup(null);
    await looking(s);
    expect(s.calls).toEqual([]);
    expect(s.timers).toEqual([]);
    expect(s.look.notice.value).toBe('no-id');
    expect(s.at()).toBe('used · rows 0');
  });

  it('"Skip" and Back end it: the rows as they were, the worker cancelled, its answer dropped', async () => {
    for (const key of ['OK', 'BACK'] as const) {
      const s = setup();
      await looking(s);
      s.press(key);
      expect(s.at()).toBe('used · rows 1');
      expect(s.calls[0]!.cancel!.cancelled).toBe(true);
      await flush();
      expect(s.look.notice.value).toBeNull();
      expect(s.look.phase.value).toBe('idle');
      expect(s.restart).not.toHaveBeenCalled();
      expect(s.warn).not.toHaveBeenCalled();
    }
  });

  it('skipped before the ID was read: no worker starts', async () => {
    const s = setup();
    s.press('OK', ...AGREE, 'DOWN', 'OK', 'OK');
    await flush();
    expect(s.calls).toEqual([]);
    expect(s.at()).toBe('used · rows 1');
  });

  it('a restore that had committed when "Skip" or the time limit came still counts', async () => {
    const skipped = setup();
    await looking(skipped);
    skipped.state.profile = WITH_SOURCE;
    skipped.press('OK');
    await flush();
    expect(skipped.restart.mock.calls).toEqual([[true]]);
    const late = setup();
    await looking(late);
    late.state.profile = WITH_SOURCE;
    late.timers[0]!.run();
    await flush();
    expect(late.restart.mock.calls).toEqual([[true]]);
  });

  it('gives up at the time limit, and tells a worker that died or an ID that could not be asked for', async () => {
    const late = setup();
    await looking(late);
    late.timers[0]!.run();
    await flush();
    expect([late.at(), late.look.notice.value]).toEqual(['used · rows 0', 'network']);
    const died = setup();
    await looking(died);
    const error = new Error('boom');
    died.calls[0]!.reject(error);
    await flush();
    expect(died.warn.mock.calls).toEqual([['The backup look-up failed', error]]);
    expect(died.look.notice.value).toBe('other');
    const broken = setup(error);
    await looking(broken);
    expect(broken.warn.mock.calls).toEqual([['The backup look-up failed', error]]);
    expect([broken.at(), broken.look.notice.value]).toEqual(['used · rows 0', 'other']);
  });

  it('once disposed, cancels the worker and settles nothing', async () => {
    const s = setup();
    await looking(s);
    s.ob.dispose();
    expect(s.calls[0]!.cancel!.cancelled).toBe(true);
    s.state.profile = WITH_SOURCE;
    await flush();
    expect(s.restart).not.toHaveBeenCalled();
  });
});
