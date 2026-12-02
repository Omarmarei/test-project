// RELAY step 78a1: main's host of remote.js (Settings › "Phone remote" and the live list's yellow key).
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
import { REMOTE_LOADING, createRemoteFileHost } from './remote-file';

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
  const keys = { gated: () => false, alert: () => null, typing: () => false, activity: () => undefined, lifecycle: () => () => undefined };
  const base = { nav, session: quiet, relay: 'http://relay.test', api: 'http://api.test', lang: () => 'en', keys };
  return { nav, base, host: createRemoteFileHost(load === undefined ? base : { ...base, load }) };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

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
