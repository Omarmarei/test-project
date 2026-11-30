// RELAY step 72b: main's host of licence.js (Settings › "Licence"; 72c's lock card opens it too).
import { signal } from '@preact/signals';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { LicenceView } from '../licence/licence-schedule';
import type { LicenceFile } from '../licence/screens/licence';
import type { LicencePageOptions } from '../licence/screens/licence-page';
import { LICENCE_SCREEN } from '../licence/screens/licence-page';
import { LICENCE_LOADING, createLicenceFileHost } from './licence-file';

function setup(load?: (options: LicencePageOptions) => Promise<LicenceFile>) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const licence = { view: signal<LicenceView | null>(null), checkNow: () => Promise.resolve(null) };
  return { nav, licence, host: createLicenceFileHost(load === undefined ? { nav, licence } : { nav, licence, load }) };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('createLicenceFileHost', () => {
  it('keeps its loading screen’s id', () => {
    expect(LICENCE_LOADING).toBe('licence-loading');
  });

  it('loads licence.js the first time behind its own loading screen, then opens the page; later at once', async () => {
    const asked: LicencePageOptions[] = [];
    let give: (file: LicenceFile) => void = () => undefined;
    const opened: number[] = [];
    const { nav, licence, host } = setup(
      (options) =>
        new Promise<LicenceFile>((resolve) => {
          asked.push(options);
          give = resolve;
        }),
    );
    expect(host.file.id).toBe(LICENCE_LOADING);
    host.open();
    expect(nav.top.id).toBe(LICENCE_LOADING);
    expect(asked).toEqual([{ nav, licence }]);
    const file = { page: { view: licence.view, check: signal('idle'), open: () => opened.push(1) }, Screen: () => null, screens: [LICENCE_SCREEN] } as unknown as LicenceFile;
    give(file);
    await settle();
    // The loading screen gone, the page opened over Settings.
    expect(nav.top.id).toBe('settings');
    expect(opened).toEqual([1]);
    expect(host.file.loaded.value).toBe(file);
    host.open();
    expect(opened).toEqual([1, 1]);
    expect(asked).toHaveLength(1);
  });

  it('loads the app’s licence.js by default: the page on the navigator', async () => {
    const { nav, host } = setup();
    host.open();
    await expect.poll(() => nav.top.id).toBe(LICENCE_SCREEN);
    expect(host.file.loaded.value?.screens).toEqual([LICENCE_SCREEN]);
  });
});
