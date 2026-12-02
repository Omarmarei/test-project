import type { Intent, LifecycleEvent } from '@lablo/platform-api';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { PhoneKeysOptions } from './phone-keys';
import { createPhoneKeys } from './phone-keys';

/**
 * A phone's keys on the TV (RELAY step 78b1): they go where the remote's would. The gate and a
 * hidden app take none; an alert on show takes them on its own navigator; the TV's own keyboard or a
 * text field being edited takes none (step 78c types there); otherwise the live screen's navigator,
 * after the activity the remote's keys report.
 */

function setup(overrides: Partial<PhoneKeysOptions> = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 3 }] },
    rootBack: 'platform-back',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const handled: Intent[] = [];
  const alertKeys: Intent[] = [];
  const log: string[] = [];
  const alertNav = {
    handle: (intent: Intent) => {
      alertKeys.push(intent);
      log.push(`alert:${intent}`);
      return 'screen' as const;
    },
  };
  const live = {
    handle: (intent: Intent) => {
      handled.push(intent);
      log.push(`nav:${intent}`);
      return nav.handle(intent);
    },
  };
  let gated = false;
  let alert = false;
  let typing = false;
  let activity = 0;
  let lifecycle: ((event: LifecycleEvent) => void) | null = null;
  const keys = createPhoneKeys({
    nav: live,
    gated: () => gated,
    alert: () => (alert ? alertNav : null),
    typing: () => typing,
    activity: () => {
      activity += 1;
      log.push('activity');
    },
    lifecycle: (listener) => {
      lifecycle = listener;
      return () => undefined;
    },
    ...overrides,
  });
  return {
    keys,
    nav,
    handled,
    alertKeys,
    log,
    activity: () => activity,
    setGated: (on: boolean) => (gated = on),
    setAlert: (on: boolean) => (alert = on),
    setTyping: (on: boolean) => (typing = on),
    life: (event: LifecycleEvent) => lifecycle!(event),
  };
}

describe('createPhoneKeys', () => {
  it("gives a key to the live screen's navigator after the remote's activity, and takes it", () => {
    const t = setup();
    expect(t.keys.press('DOWN')).toBe(true);
    expect(t.log).toEqual(['activity', 'nav:DOWN']);
    expect(t.nav.snapshot()).toMatchObject({ zone: 'rows', index: 1 });
  });

  it('takes a key the navigator does nothing with (an edge, an ignored key): the screen saw it', () => {
    const t = setup();
    expect(t.keys.press('UP')).toBe(true);
    expect(t.keys.press('INFO')).toBe(true);
    expect(t.handled).toEqual(['UP', 'INFO']);
    expect(t.activity()).toBe(2);
  });

  it('gives a key to the alert on show, after the activity, and not to the screen under it', () => {
    const t = setup();
    t.setAlert(true);
    expect(t.keys.press('OK')).toBe(true);
    expect(t.log).toEqual(['activity', 'alert:OK']);
    expect(t.handled).toEqual([]);
    t.setAlert(false);
    expect(t.keys.press('OK')).toBe(true);
    expect(t.handled).toEqual(['OK']);
  });

  it('takes no key while the gate shows a view: nothing moves, no activity', () => {
    const t = setup();
    t.setGated(true);
    expect(t.keys.press('DOWN')).toBe(false);
    t.setAlert(true);
    expect(t.keys.press('OK')).toBe(false);
    expect(t.log).toEqual([]);
  });

  it("takes no key while the TV's keyboard is open or a text field is edited", () => {
    const t = setup();
    t.setTyping(true);
    expect(t.keys.press('DOWN')).toBe(false);
    expect(t.log).toEqual([]);
    t.setTyping(false);
    expect(t.keys.press('DOWN')).toBe(true);
  });

  it('gives a key to an alert even while a text field had the focus: the alert takes every key', () => {
    const t = setup();
    t.setTyping(true);
    t.setAlert(true);
    expect(t.keys.press('BACK')).toBe(true);
    expect(t.alertKeys).toEqual(['BACK']);
  });

  it('takes no key while the app is hidden, and takes them again once it shows (or is relaunched)', () => {
    const t = setup();
    t.life('hidden');
    expect(t.keys.press('DOWN')).toBe(false);
    t.setAlert(true);
    expect(t.keys.press('OK')).toBe(false);
    expect(t.log).toEqual([]);
    t.life('visible');
    expect(t.keys.press('OK')).toBe(true);
    t.life('hidden');
    t.life('relaunch');
    expect(t.keys.press('OK')).toBe(true);
    expect(t.alertKeys).toEqual(['OK', 'OK']);
  });

  it("is free for a phone's text (step 78c) unless hidden, gated or under an alert; the TV's typing doesn't matter", () => {
    const t = setup();
    expect(t.keys.free()).toBe(true);
    t.setTyping(true);
    expect(t.keys.free()).toBe(true);
    t.setAlert(true);
    expect(t.keys.free()).toBe(false);
    t.setAlert(false);
    t.setGated(true);
    expect(t.keys.free()).toBe(false);
    t.setGated(false);
    t.life('hidden');
    expect(t.keys.free()).toBe(false);
    t.life('visible');
    expect(t.keys.free()).toBe(true);
  });
});
