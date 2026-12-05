import type { SyncChanged, SyncRunResult } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SyncApplyHost } from './sync-apply';
import { applySync } from './sync-apply';

// RELAY step 80f2: main's half of a sync's apply (ADR-018 §G "Apply").

afterEach(() => {
  vi.restoreAllMocks();
});

const NONE: SyncChanged = { sections: [], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } };

function synced(changed: Partial<SyncChanged>, state: 'synced' | 'too-large' | 'failed' = 'synced'): SyncRunResult {
  return { state, failure: state === 'failed' ? 'network' : null, changed: { ...NONE, ...changed }, newer: [] };
}

interface HeldRemoval {
  readonly src: string;
  resolve(): void;
  reject(error: unknown): void;
}

/** A host that logs each call in order; removals answer at once, or are held (`hold`) until the test settles them. */
function fakeHost(options: { hold?: boolean } = {}) {
  const log: string[] = [];
  const held: HeldRemoval[] = [];
  const host: SyncApplyHost = {
    removeSource: (src) => {
      log.push(`remove ${src}`);
      if (options.hold !== true) return Promise.resolve(true);
      return new Promise<unknown>((resolve, reject) => held.push({ src, resolve: () => resolve(true), reject }));
    },
    quiet: (job) => {
      log.push('hold');
      return job().then((value) => {
        log.push('let go');
        return value;
      });
    },
    refresh: (catalogs) => log.push(catalogs ? 'refresh catalogs' : 'refresh guides'),
    told: (settings) => log.push(settings ? 'told settings' : 'told'),
  };
  return { host, log, held };
}

/** Lets the apply's awaits run. */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('applySync (step 80f2)', () => {
  it('does nothing before the first answer, for the answers that changed nothing, nor for an empty change', async () => {
    const { host, log } = fakeHost();
    const answers: (SyncRunResult | null)[] = [null, { state: 'off' }, { state: 'none' }, { state: 'gone' }, synced({}), synced({}, 'failed')];
    for (const answer of answers) await applySync(answer, host);
    expect(log).toEqual([]);
  });

  it('a section changed alone: the app reads the profile, with no refresh and no hold', async () => {
    const { host, log } = fakeHost();
    await applySync(synced({ sections: ['fav', 'lineup', 'watch', 'recent', 'parental'] }), host);
    expect(log).toEqual(['told']);
  });

  it('says when `settings` changed, alone or among others', async () => {
    const { host, log } = fakeHost();
    await applySync(synced({ sections: ['settings'] }), host);
    await applySync(synced({ sections: ['fav', 'settings'] }), host);
    expect(log).toEqual(['told settings', 'told settings']);
  });

  it('a source added: the refresh schedule checks the catalogs now, then the app is told', async () => {
    const { host, log } = fakeHost();
    await applySync(synced({ sections: ['sources'], sources: { added: ['s9'], removed: [] } }), host);
    expect(log).toEqual(['refresh catalogs', 'told']);
  });

  it('a guide added or removed (no source either way): only the guides now', async () => {
    const { host, log } = fakeHost();
    await applySync(synced({ sections: ['sources'], guides: { added: ['s1'], removed: [] } }), host);
    await applySync(synced({ sections: ['sources'], guides: { added: [], removed: ['s2'] } }), host);
    expect(log).toEqual(['refresh guides', 'told', 'refresh guides', 'told']);
  });

  it('a source added with a guide: the catalogs and the guides now', async () => {
    const { host, log } = fakeHost();
    await applySync(synced({ sections: ['sources', 'settings'], sources: { added: ['s9'], removed: [] }, guides: { added: ['s9'], removed: [] } }), host);
    expect(log).toEqual(['refresh catalogs', 'told settings']);
  });

  it('sources removed: their catalogs go one after another under one hold, and the app is told after it; no refresh now (the hold restarts the schedule)', async () => {
    const { host, log, held } = fakeHost({ hold: true });
    let done = false;
    const applying = applySync(synced({ sections: ['sources', 'fav'], sources: { added: ['s9'], removed: ['s1', 's2'] } }), host).then(() => {
      done = true;
    });
    await settle();
    // The second removal waits for the first.
    expect(log).toEqual(['hold', 'remove s1']);
    held[0]!.resolve();
    await settle();
    expect(log).toEqual(['hold', 'remove s1', 'remove s2']);
    expect(done).toBe(false);
    held[1]!.resolve();
    await applying;
    expect(log).toEqual(['hold', 'remove s1', 'remove s2', 'let go', 'told']);
  });

  it('a removal that fails is logged, and the others and the rest still happen', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { host, log, held } = fakeHost({ hold: true });
    const applying = applySync(synced({ sections: ['sources'], sources: { added: [], removed: ['s1', 's2'] } }), host);
    await settle();
    const failure = new Error('A refresh is already running');
    held[0]!.reject(failure);
    await settle();
    held[1]!.resolve();
    await applying;
    expect(log).toEqual(['hold', 'remove s1', 'remove s2', 'let go', 'told']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('A source the sync removed kept its catalog', failure);
  });

  it('applies the commits of a run that stopped later (`too-large`, `failed`)', async () => {
    const { host, log } = fakeHost();
    await applySync(synced({ sections: ['fav'] }, 'too-large'), host);
    await applySync(synced({ sections: ['sources'], sources: { added: [], removed: ['s1'] } }, 'failed'), host);
    expect(log).toEqual(['told', 'hold', 'remove s1', 'let go', 'told']);
  });
});
