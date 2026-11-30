import { signal } from '@preact/signals';
import type { LicenceLockReason } from '@lablo/data/client';
import type { ScreenSpec, ZoneSpec } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { LICENCE_LOCK_SCREEN, createLicenceLock } from './licence-lock';

// RELAY step 72c: main's trigger for the lock card. Whenever the licence is locked and the live
// navigator's top is the live list or a screen the lock covers, the screens close down to the
// live list and the card shows; Settings and the rest stay open. The card itself is licence.js's
// (here a plain screen with its id).

const ZONES: readonly ZoneSpec[] = [{ kind: 'list', id: 'items', axis: 'vertical', count: 3 }];
const screen = (id: string): ScreenSpec => ({ id, zones: ZONES });
const COVERED = ['guide', 'movies', 'player', 'tracks'];

const locks: { dispose(): void }[] = [];
afterEach(() => {
  for (const lock of locks.splice(0)) lock.dispose();
});

function setup(initial: LicenceLockReason | null = null) {
  const nav = createNavigator({ root: screen('live'), rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => nav.push(screen('exit')) });
  const home = nav.top;
  const locked = signal<LicenceLockReason | null>(initial);
  const calls: string[] = [];
  /** The deferred runs, flushed by the test (the app's are a microtask later). */
  let queued: (() => void)[] = [];
  const lock = createLicenceLock({
    nav,
    home,
    locked,
    covers: (id) => COVERED.indexOf(id) !== -1,
    stop: () => calls.push('stop'),
    // licence.js's card, pushed at once (the file in).
    show: () => {
      calls.push('show');
      nav.push(screen(LICENCE_LOCK_SCREEN));
    },
    lifted: () => calls.push('lifted'),
    defer: (run) => queued.push(run),
  });
  locks.push(lock);
  const flush = (): void => {
    while (queued.length > 0) {
      const runs = queued;
      queued = [];
      for (const run of runs) run();
    }
  };
  return { nav, home, locked, calls, lock, flush, pending: () => queued.length };
}

describe('createLicenceLock', () => {
  it('keeps its screen id', () => {
    expect(LICENCE_LOCK_SCREEN).toBe('licence-lock');
  });

  it('does nothing while the licence isn’t locked', () => {
    const t = setup();
    t.lock.start();
    t.nav.push(screen('guide'));
    t.flush();
    expect(t.nav.top.id).toBe('guide');
    expect(t.calls).toEqual([]);
    expect(t.lock.holds()).toBe(false);
  });

  it('locked at start (the hint): the card at once over the live list, and nothing may play', () => {
    const t = setup('over');
    t.lock.start();
    expect(t.calls).toEqual(['stop', 'show']);
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    expect(t.nav.snapshot().depth).toBe(2);
    expect(t.lock.holds()).toBe(true);
  });

  it('turning locked on a covered screen: stops what plays, closes the screens down to the live list, shows the card', () => {
    const t = setup();
    t.lock.start();
    t.nav.push(screen('guide'));
    t.nav.push(screen('player'));
    t.nav.push(screen('tracks'));
    t.locked.value = 'over';
    expect(t.calls).toEqual(['stop', 'show']);
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    expect(t.nav.snapshot().depth).toBe(2);
    t.flush();
    expect(t.calls).toEqual(['stop', 'show']);
  });

  it('turning locked on the live list covers it too', () => {
    const t = setup();
    t.lock.start();
    t.locked.value = 'unchecked';
    expect(t.calls).toEqual(['stop', 'show']);
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
  });

  it('turning locked in Settings: stops what plays and leaves Settings open; Back out of it meets the card', () => {
    const t = setup();
    t.lock.start();
    t.nav.push(screen('settings'));
    t.nav.push(screen('sources'));
    t.locked.value = 'over';
    expect(t.calls).toEqual(['stop']);
    expect(t.nav.top.id).toBe('sources');
    t.nav.back();
    t.flush();
    expect(t.nav.top.id).toBe('settings');
    expect(t.calls).toEqual(['stop']);
    // Back onto the live list: the card, one change later.
    t.nav.back();
    expect(t.nav.top.id).toBe('live');
    expect(t.pending()).toBe(1);
    t.flush();
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    expect(t.calls).toEqual(['stop', 'stop', 'show']);
  });

  it('Settings opens over the card and Back returns to it; a covered screen pushed meanwhile closes down to the card again', () => {
    const t = setup('over');
    t.lock.start();
    t.nav.push(screen('settings'));
    t.nav.push(screen('follows'));
    t.flush();
    expect(t.nav.top.id).toBe('follows');
    // "Watch" on a match: the player over Settings.
    t.nav.push(screen('player'));
    t.flush();
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    expect(t.nav.snapshot().depth).toBe(2);
    expect(t.calls).toEqual(['stop', 'show', 'stop', 'show']);
    t.nav.push(screen('settings'));
    t.nav.back();
    t.flush();
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    expect(t.calls).toHaveLength(4);
  });

  it('looks once per batch of changes, and again at the time it runs', () => {
    const t = setup('over');
    t.lock.start();
    t.nav.pop();
    t.nav.push(screen('guide'));
    expect(t.pending()).toBe(1);
    // Settings came on top before the deferred look ran: nothing to cover then.
    t.nav.push(screen('settings'));
    t.flush();
    expect(t.nav.top.id).toBe('settings');
    expect(t.calls).toEqual(['stop', 'show']);
  });

  it('covers on asking ("Watch" from Settings under the lock), and only while locked', () => {
    const t = setup();
    t.lock.start();
    t.nav.push(screen('settings'));
    t.lock.cover();
    expect(t.nav.top.id).toBe('settings');
    expect(t.calls).toEqual([]);
    t.locked.value = 'over';
    t.lock.cover();
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    expect(t.nav.snapshot().depth).toBe(2);
    expect(t.calls).toEqual(['stop', 'stop', 'show']);
  });

  it('a lock reason that changes while the card shows does nothing more', () => {
    const t = setup('unchecked');
    t.lock.start();
    t.locked.value = 'over';
    t.flush();
    expect(t.calls).toEqual(['stop', 'show']);
    expect(t.nav.snapshot().depth).toBe(2);
  });

  it('unlocked with the card on top: the card closes and the preview may come back', () => {
    const t = setup('over');
    t.lock.start();
    t.locked.value = null;
    expect(t.nav.top.id).toBe('live');
    expect(t.calls).toEqual(['stop', 'show', 'lifted']);
    expect(t.lock.holds()).toBe(false);
    t.flush();
    expect(t.nav.top.id).toBe('live');
  });

  it('unlocked under Settings: the card closes when Back reaches it', () => {
    const t = setup('over');
    t.lock.start();
    t.nav.push(screen('settings'));
    t.locked.value = null;
    expect(t.nav.top.id).toBe('settings');
    expect(t.calls).toEqual(['stop', 'show', 'lifted']);
    t.nav.back();
    expect(t.nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    t.flush();
    expect(t.nav.top.id).toBe('live');
    // Covered screens open again.
    t.nav.push(screen('guide'));
    t.flush();
    expect(t.nav.top.id).toBe('guide');
  });

  it('unlocked in Settings before the card ever showed: Settings stays, the preview may come back', () => {
    const t = setup();
    t.lock.start();
    t.nav.push(screen('settings'));
    t.locked.value = 'over';
    t.locked.value = null;
    expect(t.calls).toEqual(['stop', 'lifted']);
    expect(t.nav.top.id).toBe('settings');
  });

  it('the loading screen of licence.js isn’t covered: Back on it meets the card again', () => {
    const t = setup();
    let file = false;
    const nav = t.nav;
    const lock = createLicenceLock({
      nav,
      home: t.home,
      locked: t.locked,
      covers: () => false,
      stop: () => undefined,
      show: () => nav.push(screen(file ? LICENCE_LOCK_SCREEN : 'licence-loading')),
      defer: (run) => run(),
    });
    locks.push(lock);
    lock.start();
    t.locked.value = 'over';
    expect(nav.top.id).toBe('licence-loading');
    nav.back();
    expect(nav.top.id).toBe('licence-loading');
    expect(nav.snapshot().depth).toBe(2);
    file = true;
    nav.back();
    expect(nav.top.id).toBe(LICENCE_LOCK_SCREEN);
  });

  it('stops following on dispose', () => {
    const t = setup();
    t.lock.start();
    t.lock.dispose();
    t.locked.value = 'over';
    t.nav.push(screen('guide'));
    t.flush();
    expect(t.calls).toEqual([]);
    expect(t.nav.top.id).toBe('guide');
  });

  it('defers by default to a microtask', async () => {
    const nav = createNavigator({ root: screen('live'), rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const shown: string[] = [];
    const lock = createLicenceLock({ nav, home: nav.top, locked: signal<LicenceLockReason | null>('over'), covers: (id) => id === 'guide', stop: () => undefined, show: () => shown.push(nav.top.id) });
    locks.push(lock);
    lock.start();
    expect(shown).toEqual(['live']);
    nav.push(screen('guide'));
    expect(shown).toHaveLength(1);
    await Promise.resolve();
    expect(shown).toEqual(['live', 'live']);
  });
});
