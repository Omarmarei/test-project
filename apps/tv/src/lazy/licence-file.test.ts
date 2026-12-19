// RELAY step 72b: main's host of licence.js (Settings › "Licence"; step 72c's lock card opens it too).
import { signal } from '@preact/signals';
import { createNavigator } from '@lablo/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicenceLockReason } from '@lablo/data/client';
import { LICENCE_LOCK_SCREEN } from '../licence/licence-lock';
import type { LicenceView } from '../licence/licence-schedule';
import { LICENCE_ADD_TV_SCREEN } from '../licence/screens/add-tv';
import { LICENCE_BUY_SCREEN } from '../licence/screens/buy';
import type { LicenceFile, LicenceFileOptions } from '../licence/screens/licence';
import { LICENCE_CODE_SCREEN } from '../licence/screens/household';
import { LICENCE_COPY_SCREEN, LICENCE_SCREEN } from '../licence/screens/licence-page';
import { LICENCE_LINK_SCREEN } from '../licence/screens/link';
import { LICENCE_EXIT_SCREEN } from '../licence/screens/lock-card';
import { LICENCE_JOIN_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_TVS_SCREEN } from '../licence/screens/seats';
import { LICENCE_VOUCHER_SCREEN } from '../licence/screens/voucher';
import { LICENCE_ALLOW_SCREEN } from '../licence/screens/allow';
import { LICENCE_SHARE_SCREEN } from '../licence/screens/share';
import { LICENCE_SURE_SCREEN } from '../licence/screens/sure';
import { LICENCE_PHONE_SCREEN } from '../licence/screens/phone';
import { EN } from '../i18n/en';
import { EN_LICENCE } from '../i18n/en-licence';
import type { ENGLISH } from '../i18n/english';
import { appI18n } from '../i18n/index';
import { LOADED } from '../i18n/loaded';
import { TV_VIEWS } from '../tv-views';
import { LICENCE_LOADING, createLicenceFileHost } from './licence-file';

function setup(load?: (options: LicenceFileOptions) => Promise<LicenceFile>) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const licence = { view: signal<LicenceView | null>(null), locked: signal<LicenceLockReason | null>('over'), checkNow: () => Promise.resolve(null) };
  const settings = (): void => undefined;
  const leave = (): void => undefined;
  // The typed Lablo code's keys and keyboard (step 73b1): handed to licence.js as they are.
  const platform = { textKey: () => null, onSoftKeyboard: () => () => undefined } as unknown as LicenceFileOptions['platform'];
  // The TV's licence.js (tv-views.tsx, step 102b) unless a test gives its own.
  const base = { nav, licence, settings, rootBack: 'exit-dialog' as const, leave, platform, load: TV_VIEWS.files.licence };
  return { nav, licence, base, host: createLicenceFileHost(load === undefined ? base : { ...base, load }) };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * The real licence.js import: the first one transforms its whole module graph, which took over
 * expect.poll's default second in a loaded full `pnpm test` (leg 275).
 */
const LOAD = { timeout: 15_000 };

describe('createLicenceFileHost', () => {
  const english = LOADED.en;
  // The build's constants licence.js reads (step 76a2's Samsung store): as a Tizen build without Samsung Checkout.
  beforeEach(() => {
    vi.stubGlobal('__PLATFORM__', 'tizen');
    vi.stubGlobal('__SAMSUNG_CHECKOUT__', false);
  });
  afterEach(() => {
    LOADED.en = english;
    vi.unstubAllGlobals();
  });

  it('keeps its loading screen’s id', () => {
    expect(LICENCE_LOADING).toBe('licence-loading');
  });

  it('loads licence.js the first time behind its own loading screen, then opens the page; later at once', async () => {
    const asked: LicenceFileOptions[] = [];
    let give: (file: LicenceFile) => void = () => undefined;
    const opened: number[] = [];
    const { nav, licence, base, host } = setup(
      (options) =>
        new Promise<LicenceFile>((resolve) => {
          asked.push(options);
          give = resolve;
        }),
    );
    expect(host.file.id).toBe(LICENCE_LOADING);
    host.open();
    expect(nav.top.id).toBe(LICENCE_LOADING);
    // The file gets the host's options but its loader.
    const { load: _tv, ...given } = base;
    expect(asked).toEqual([given]);
    const file = { page: { view: licence.view, check: signal('idle'), open: () => opened.push(1) }, lock: { open: () => opened.push(2) }, Screen: () => null, screens: [LICENCE_SCREEN] } as unknown as LicenceFile;
    give(file);
    await settle();
    // The loading screen gone, the page opened over Settings.
    expect(nav.top.id).toBe('settings');
    expect(opened).toEqual([1]);
    expect(host.file.loaded.value).toBe(file);
    host.open();
    expect(opened).toEqual([1, 1]);
    // The lock card (step 72c) from the same file.
    host.lock();
    expect(opened).toEqual([1, 1, 2]);
    expect(asked).toHaveLength(1);
  });

  it("opens the Buy screen for the trial's warning (step 96h2), behind the loading screen the first time; the page where there is none", async () => {
    const opened: string[] = [];
    let give: (file: LicenceFile) => void = () => undefined;
    const { nav, licence, host } = setup(
      () =>
        new Promise<LicenceFile>((resolve) => {
          give = resolve;
        }),
    );
    host.buy();
    expect(nav.top.id).toBe(LICENCE_LOADING);
    const page = { view: licence.view, check: signal('idle'), open: () => opened.push('page'), buy: { open: () => opened.push('buy') } };
    give({ page, lock: { open: () => opened.push('lock') }, Screen: () => null, screens: [LICENCE_SCREEN] } as unknown as LicenceFile);
    await settle();
    expect(opened).toEqual(['buy']);
    host.buy();
    expect(opened).toEqual(['buy', 'buy']);
    // A TV whose page has no Buy screen (no host that names the household): the page.
    (page as { buy: unknown }).buy = null;
    host.buy();
    expect(opened).toEqual(['buy', 'buy', 'page']);
  });

  it('hands licence.js a kids viewer’s "Who’s watching?" (step 81e2), and none for an adult', () => {
    const asked: LicenceFileOptions[] = [];
    const load = (options: LicenceFileOptions): Promise<LicenceFile> => {
      asked.push(options);
      return new Promise<LicenceFile>(() => undefined);
    };
    const who = (): void => undefined;
    const { base } = setup();
    createLicenceFileHost({ ...base, who, load }).open();
    createLicenceFileHost({ ...base, load }).open();
    expect(asked[0]!.who).toBe(who);
    expect('who' in asked[1]!).toBe(false);
  });

  it('hands licence.js the offline card’s "Check the connection" (step 96k3) when main gives one', () => {
    const asked: LicenceFileOptions[] = [];
    const load = (options: LicenceFileOptions): Promise<LicenceFile> => {
      asked.push(options);
      return new Promise<LicenceFile>(() => undefined);
    };
    const connection = (): void => undefined;
    const { base } = setup();
    createLicenceFileHost({ ...base, connection, load }).open();
    createLicenceFileHost({ ...base, load }).open();
    expect(asked[0]!.connection).toBe(connection);
    expect('connection' in asked[1]!).toBe(false);
  });

  it('shows the lock card the first time behind the same loading screen', async () => {
    const { nav, host } = setup();
    nav.pop();
    host.lock();
    expect(nav.top.id).toBe(LICENCE_LOADING);
    await expect.poll(() => nav.top.id, LOAD).toBe(LICENCE_LOCK_SCREEN);
    expect(nav.snapshot().depth).toBe(2);
    expect(host.file.loaded.value!.lock.who).toBe(false);
    expect(host.file.loaded.value!.lock.connection).toBe(false);
  });

  it('gives the card "Check the connection" through the real licence.js (step 96k3)', async () => {
    const { nav, base } = setup();
    nav.pop();
    const host = createLicenceFileHost({ ...base, connection: () => undefined });
    host.lock();
    await expect.poll(() => nav.top.id, LOAD).toBe(LICENCE_LOCK_SCREEN);
    expect(host.file.loaded.value!.lock.connection).toBe(true);
  });

  it('gives a kids viewer’s card "Who’s watching?" (step 81e2), through the real licence.js', async () => {
    const { nav, base } = setup();
    nav.pop();
    const host = createLicenceFileHost({ ...base, who: () => undefined });
    host.lock();
    await expect.poll(() => nav.top.id, LOAD).toBe(LICENCE_LOCK_SCREEN);
    expect(host.file.loaded.value!.lock.who).toBe(true);
  });

  it('loads the app’s licence.js by default: the page on the navigator', async () => {
    const { nav, host } = setup();
    host.open();
    await expect.poll(() => nav.top.id, LOAD).toBe(LICENCE_SCREEN);
    expect(host.file.loaded.value?.screens).toEqual([LICENCE_SCREEN, LICENCE_CODE_SCREEN, LICENCE_COPY_SCREEN, LICENCE_LINK_SCREEN, LICENCE_JOIN_SCREEN, LICENCE_TVS_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_ADD_TV_SCREEN, LICENCE_BUY_SCREEN, LICENCE_VOUCHER_SCREEN, LICENCE_PHONE_SCREEN, LICENCE_ALLOW_SCREEN, LICENCE_SHARE_SCREEN, LICENCE_SURE_SCREEN, LICENCE_LOCK_SCREEN, LICENCE_EXIT_SCREEN]);
  });

  it("brings licence.js's English words with it (step 74a1): in before its first screen paints", async () => {
    // Main's English only, as on a TV that hasn't opened licence.js yet.
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    const runtime = appI18n('en-US', { isolate: false });
    const { nav, host } = setup();
    host.open();
    expect(nav.top.id).toBe(LICENCE_LOADING);
    await expect.poll(() => nav.top.id, LOAD).toBe(LICENCE_SCREEN);
    expect(runtime.t('licence.make')).toBe('Make a Lablo code');
    // Main's and licence.js's parts (remote.js's comes with remote.js, step 78a1).
    expect(LOADED.en).toEqual({ ...EN, ...EN_LICENCE });
  });
});
