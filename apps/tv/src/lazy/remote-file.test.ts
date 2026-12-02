// RELAY step 78a1: main's host of remote.js (Settings › "Phone remote" and the live list's yellow key).
import { signal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { Navigator } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import type { RelaySession } from '../data/engine';
import { EN } from '../i18n/en';
import { EN_LICENCE } from '../i18n/en-licence';
import { ENGLISH } from '../i18n/english';
import { appI18n } from '../i18n/index';
import { LOADED } from '../i18n/loaded';
import { REMOTE_SCREEN } from '../remote/companion';
import type { RemoteFile, RemoteFileOptions } from '../remote/remote';
import type { RemoteKeySources } from './remote-file';
import { REMOTE_LOADING, createRemoteFileHost, remoteKeys } from './remote-file';

/** A relay session whose room never comes: the screen stays on "opening". */
const quiet = (): RelaySession =>
  ({
    open: () => new Promise(() => undefined),
    on: () => () => undefined,
    close: () => undefined,
  }) as unknown as RelaySession;

function setup(load?: (options: RemoteFileOptions) => Promise<RemoteFile>) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const keys = { gated: () => false, alert: () => null, typing: () => false, keyboard: () => ({ isOpen: false, dismiss: () => undefined }), activity: () => undefined, lifecycle: () => () => undefined };
  const base = { nav, session: quiet, relay: 'http://relay.test', api: 'http://api.test', lang: () => 'en', keys };
  return { nav, base, host: createRemoteFileHost(load === undefined ? base : { ...base, load }) };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('remoteKeys (step 78b1)', () => {
  function sources() {
    const gate = signal<unknown>(null);
    const shown = signal<unknown>(null);
    const alertNav = { handle: () => 'screen' } as unknown as Navigator;
    const keyboard = { isOpen: false, dismissed: 0, dismiss: () => undefined as void };
    keyboard.dismiss = () => {
      keyboard.dismissed += 1;
    };
    let focused: EventTarget | null = null;
    let activity = 0;
    const heard: Array<(event: LifecycleEvent) => void> = [];
    const given: RemoteKeySources = {
      gate,
      alerts: { shown, binding: { nav: alertNav } } as unknown as RemoteKeySources['alerts'],
      keyboard: () => keyboard,
      focused: () => focused,
      activity: () => {
        activity += 1;
      },
      lifecycle: (listener) => {
        heard.push(listener);
        return () => undefined;
      },
    };
    return { keys: remoteKeys(given), gate, shown, alertNav, keyboard, focus: (to: EventTarget | null) => (focused = to), activity: () => activity, heard };
  }

  it('is gated while the gate shows a view', () => {
    const t = sources();
    expect(t.keys.gated()).toBe(false);
    t.gate.value = { kind: 'update' };
    expect(t.keys.gated()).toBe(true);
  });

  it("gives the alert host's navigator while an alert shows, else none", () => {
    const t = sources();
    expect(t.keys.alert()).toBeNull();
    t.shown.value = { id: 'a' };
    expect(t.keys.alert()).toBe(t.alertNav);
  });

  it("types while the TV's keyboard is open or a text field has the focus", () => {
    const t = sources();
    expect(t.keys.typing()).toBe(false);
    t.keyboard.isOpen = true;
    expect(t.keys.typing()).toBe(true);
    t.keyboard.isOpen = false;
    t.focus({ tagName: 'input' } as unknown as EventTarget);
    expect(t.keys.typing()).toBe(true);
    t.focus({ tagName: 'BUTTON' } as unknown as EventTarget);
    expect(t.keys.typing()).toBe(false);
  });

  it("gives the TV's keyboard for a phone's text to close (step 78c)", () => {
    const t = sources();
    t.keys.keyboard().dismiss();
    expect(t.keys.keyboard()).toBe(t.keyboard);
    expect(t.keyboard.dismissed).toBe(1);
  });

  it("passes the remote's activity and the lifecycle on", () => {
    const t = sources();
    t.keys.activity();
    expect(t.activity()).toBe(1);
    const listener = (): void => undefined;
    t.keys.lifecycle(listener);
    expect(t.heard).toEqual([listener]);
  });
});

describe('createRemoteFileHost', () => {
  const english = LOADED.en;
  afterEach(() => {
    LOADED.en = english;
  });

  it('keeps its loading screen’s id', () => {
    expect(REMOTE_LOADING).toBe('remote-loading');
  });

  it('loads remote.js the first time behind its own loading screen, then opens the screen; later at once, on the same companion', async () => {
    const asked: RemoteFileOptions[] = [];
    let give: (file: RemoteFile) => void = () => undefined;
    const opened: number[] = [];
    const { nav, base, host } = setup(
      (options) =>
        new Promise<RemoteFile>((resolve) => {
          asked.push(options);
          give = resolve;
        }),
    );
    expect(host.file.id).toBe(REMOTE_LOADING);
    host.open();
    expect(nav.top.id).toBe(REMOTE_LOADING);
    expect(asked).toEqual([base]);
    const file = { companion: { open: () => opened.push(1) }, Screen: () => null, screens: [REMOTE_SCREEN] } as unknown as RemoteFile;
    give(file);
    await settle();
    expect(nav.top.id).toBe('live');
    expect(opened).toEqual([1]);
    expect(host.file.loaded.value).toBe(file);
    host.open();
    expect(opened).toEqual([1, 1]);
    expect(asked).toHaveLength(1);
  });

  it("loads the app's remote.js by default: the screen on the navigator, its English words in first", async () => {
    // Main's English and licence.js's, as on a TV that hasn't opened remote.js yet.
    LOADED.en = { ...EN, ...EN_LICENCE } as Partial<typeof ENGLISH> as typeof ENGLISH;
    const runtime = appI18n('en-US', { isolate: false });
    const { nav, host } = setup();
    host.open();
    expect(nav.top.id).toBe(REMOTE_LOADING);
    await expect.poll(() => nav.top.id).toBe(REMOTE_SCREEN);
    expect(host.file.loaded.value?.screens).toEqual([REMOTE_SCREEN]);
    expect(host.file.loaded.value?.companion.view.value).toEqual({ kind: 'opening' });
    expect(runtime.t('remote.disconnect')).toBe('Disconnect the phone');
    expect(LOADED.en).toEqual(ENGLISH);
  });
});
