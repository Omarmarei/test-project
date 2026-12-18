import { DB_NAME } from '@lablo/data';
import type { BackupSwitchRequest, LoadedProfile } from '@lablo/data';
import type { LicenceDataResult, LicenceEraseResult, LicenceHeldCount, TelemetryEraseResult } from '@lablo/data/client';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { TV_DATA_PAGE_MS } from '@lablo/protocol/tv-data';
import { YOUR_DATA_CANCEL, YOUR_DATA_CONFIRM, YOUR_DATA_DONE, YOUR_DATA_LINK_MINUTES, YOUR_DATA_PHONE, YOUR_DATA_SCREEN, YOUR_DATA_YES, createYourDataPage, yourDataLink } from './your-data';
import type { YourDataHost } from './your-data';
import { YOUR_DATA_SCREENS } from '../settings/your-data-screens';
import { CLEAR_WAIT_MS, YOUR_DATA_DB, yourDataHost, yourDataLang } from './your-data-host';
import type { YourDataEngine } from './your-data-host';

/** "Your data" (legal run, Task 11): the page's state and main's host for it. */

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

const BASE = 'https://lablo.example';
const EMAIL = 'help@lablo.example';
const PAGE = '/data/dkz3x1~' + 'A'.repeat(43) + '.' + 'C'.repeat(43);
const HELD: LicenceHeldCount = { tv: true, countries: 2, seat: true, licences: 1, agreements: 1, household: { tvs: 2, syncCopies: 3, mails: 1 } };

interface Answers {
  data: LicenceDataResult[];
  erase: LicenceEraseResult[];
  reports: TelemetryEraseResult[];
  backup: boolean[];
  clear: Array<'ok' | 'fail'>;
}

function setup(answers: Partial<Answers> = {}) {
  const nav = createNavigator({ root: { id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 5 }] }, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  const calls: string[] = [];
  const all: Answers = { data: [], erase: [], reports: [], backup: [], clear: [], ...answers };
  const host: YourDataHost = {
    base: BASE,
    email: EMAIL,
    lang: () => 'fr',
    data: () => {
      calls.push('data');
      return Promise.resolve(all.data.shift() ?? { ok: true, held: HELD, page: PAGE });
    },
    erase: () => {
      calls.push('erase');
      return Promise.resolve(all.erase.shift() ?? { ok: true, kept: ['trial-used', 'agreement'] });
    },
    eraseReports: () => {
      calls.push('reports');
      return Promise.resolve(all.reports.shift() ?? { state: 'erased' });
    },
    eraseBackup: () => {
      calls.push('backup');
      return Promise.resolve(all.backup.shift() ?? true);
    },
    clear: () => {
      calls.push('clear');
      return all.clear.shift() === 'fail' ? Promise.reject(new Error('held')) : Promise.resolve();
    },
  };
  const page = createYourDataPage(nav, host);
  const press = async (index: number): Promise<void> => {
    nav.top.focus('actions', index);
    nav.handle('OK');
    await flush();
  };
  return { nav, page, calls, press };
}

describe('"Your data": the page', () => {
  it('reads the server’s part at each opening: the counts, the link with the language, and "Show it on my phone" first', async () => {
    const t = setup();
    t.page.open();
    expect(t.page.status.value).toBe('loading');
    expect(t.nav.top.id).toBe(YOUR_DATA_SCREEN);
    await flush();
    expect(t.page.status.value).toBe('ready');
    expect(t.page.held.value).toEqual(HELD);
    expect(t.page.link.value?.url).toBe(BASE + PAGE + '?lang=fr');
    expect(t.page.link.value?.qr).not.toBeNull();
    expect(t.page.actions.value).toEqual(['phone', 'erase', 'clear']);
    expect((t.nav.top.zone('actions') as { count: number }).count).toBe(3);
    expect(t.page.pending.value).toBe(0);
    // "Show it on my phone": its screen, "Close" back to the page.
    await t.press(0);
    expect(t.nav.top.id).toBe(YOUR_DATA_PHONE);
    await t.press(0);
    expect(t.nav.top.id).toBe(YOUR_DATA_SCREEN);
    // BACK closes the page; a second opening reads again.
    t.nav.handle('BACK');
    expect(t.page.screen.value).toBeNull();
    t.page.open();
    await flush();
    expect(t.calls).toEqual(['data', 'data']);
  });

  it('no page to show (the server can’t sign one, or a TV that never checked): no "Show it on my phone"; a failed read says so; a blocked TV says to write', async () => {
    const t = setup({ data: [{ ok: true, held: null, page: null }, { ok: false, failure: 'network' }, { ok: false, failure: 'blocked' }] });
    t.page.open();
    await flush();
    expect(t.page.held.value).toBeNull();
    expect(t.page.actions.value).toEqual(['erase', 'clear']);
    expect(t.page.link.value).toBeNull();
    t.nav.handle('BACK');
    t.page.open();
    await flush();
    expect(t.page.status.value).toBe('failed');
    t.nav.handle('BACK');
    t.page.open();
    await flush();
    expect(t.page.status.value).toBe('blocked');
  });

  it('erase asks first ("Cancel" focused, BACK and "Cancel" erase nothing); yes erases the server’s part, then the reports and the backup, then reads again', async () => {
    const t = setup();
    t.page.open();
    await flush();
    await t.press(1);
    expect(t.nav.top.id).toBe(YOUR_DATA_CONFIRM);
    expect(t.page.asking.value).toBe('erase');
    expect(t.nav.top.position('actions').index).toBe(YOUR_DATA_CANCEL);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(YOUR_DATA_SCREEN);
    await t.press(1);
    await t.press(YOUR_DATA_CANCEL);
    expect(t.calls).toEqual(['data']);
    await t.press(1);
    await t.press(YOUR_DATA_YES);
    // What it did, in its dialog over the page; "Close" returns to the page and forgets it.
    expect(t.nav.top.id).toBe(YOUR_DATA_DONE);
    expect(t.calls).toEqual(['data', 'erase', 'reports', 'backup', 'data']);
    expect(t.page.done.value).toEqual({ erased: ['trial-used', 'agreement'] });
    expect(t.page.pending.value).toBe(0);
    await t.press(0);
    expect(t.nav.top.id).toBe(YOUR_DATA_SCREEN);
    expect(t.page.done.value).toBeNull();
    // BACK closes it too.
    await t.press(1);
    await t.press(YOUR_DATA_YES);
    expect(t.nav.top.id).toBe(YOUR_DATA_DONE);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(YOUR_DATA_SCREEN);
    expect(t.page.done.value).toBeNull();
  });

  it('an erase answered after the page closed opens no dialog', async () => {
    let answer: (value: LicenceEraseResult) => void = () => undefined;
    const hanging = new Promise<LicenceEraseResult>((resolve) => {
      answer = resolve;
    });
    // (`Promise.resolve` of a promise waits for it.)
    const t = setup({ erase: [hanging as unknown as LicenceEraseResult] });
    t.page.open();
    await flush();
    await t.press(1);
    await t.press(YOUR_DATA_YES);
    expect(t.nav.top.id).toBe(YOUR_DATA_SCREEN);
    t.nav.handle('BACK');
    expect(t.page.screen.value).toBeNull();
    answer({ ok: true, kept: ['trial-used'] });
    await flush();
    expect(t.nav.top.id).toBe('settings');
    expect(t.page.done.value).toBeNull();
  });

  it('a blocked TV erases nothing more and says to write; a failed server erase says so; the reports’ or the backup’s failure is `partial`', async () => {
    const blocked = setup({ erase: [{ ok: false, failure: 'blocked' }] });
    blocked.page.open();
    await flush();
    await blocked.press(1);
    await blocked.press(YOUR_DATA_YES);
    expect(blocked.calls).toEqual(['data', 'erase']);
    expect(blocked.page.done.value).toBe('blocked');
    const failed = setup({ erase: [{ ok: false, failure: 'network' }] });
    failed.page.open();
    await flush();
    await failed.press(1);
    await failed.press(YOUR_DATA_YES);
    expect(failed.page.done.value).toBe('failed');
    for (const answers of [{ reports: [{ state: 'failed', failure: 'network', status: null } as const] }, { backup: [false] }]) {
      const t = setup(answers);
      t.page.open();
      await flush();
      await t.press(1);
      await t.press(YOUR_DATA_YES);
      expect(t.calls, JSON.stringify(answers)).toEqual(['data', 'erase', 'reports', 'backup', 'data']);
      expect(t.page.done.value, JSON.stringify(answers)).toBe('partial');
    }
  });

  it('"Clear this TV" asks, then clears; one that fails says so', async () => {
    const t = setup({ clear: ['fail', 'ok'] });
    t.page.open();
    await flush();
    await t.press(2);
    expect(t.page.asking.value).toBe('clear');
    await t.press(YOUR_DATA_YES);
    expect(t.calls).toEqual(['data', 'clear']);
    expect(t.page.done.value).toBe('clear-failed');
    expect(t.nav.top.id).toBe(YOUR_DATA_DONE);
    await t.press(0);
    await t.press(2);
    await t.press(YOUR_DATA_YES);
    expect(t.calls).toEqual(['data', 'clear', 'clear']);
    expect(t.page.done.value).toBeNull();
  });

  it('builds the link from the website, the path and the language; says how long it works as the server signs it', () => {
    expect(yourDataLink(BASE, PAGE, 'ar')).toBe(BASE + PAGE + '?lang=ar');
    expect(YOUR_DATA_LINK_MINUTES * 60_000).toBe(TV_DATA_PAGE_MS);
    // Settings' own list of the page's screens (settings.js holds nothing of yourdata.js).
    expect(YOUR_DATA_SCREENS).toEqual([YOUR_DATA_SCREEN, YOUR_DATA_PHONE, YOUR_DATA_CONFIRM, YOUR_DATA_DONE]);
    expect(setup().page.email).toBe(EMAIL);
  });
});

describe('"Your data": main’s host', () => {
  /** A profile whose TV said `yes` to the backup (or nothing, with `null`). */
  const said = (yes: boolean | null): LoadedProfile | null => (yes === null ? null : ({ tv: { v: 1, backup: { yes, at: 1, lang: 'en' } } } as unknown as LoadedProfile));

  function engine(backupOff: { state: 'off'; deleted: boolean } | { state: 'on' } = { state: 'off', deleted: true }, backup: boolean | null = null) {
    const calls: unknown[] = [];
    const answers = { data: { ok: true, held: null, page: null }, erase: { ok: true, kept: [] }, reports: { state: 'erased' } };
    const fake = {
      yourData: (what: 'data' | 'erase' | 'reports', request: unknown) => (calls.push([what, request]), Promise.resolve(answers[what])),
      profile: () => Promise.resolve(said(backup)),
      setBackup: (request: BackupSwitchRequest) => (calls.push(['backup', request]), Promise.resolve(backupOff)),
      dispose: () => calls.push('dispose'),
    } as unknown as YourDataEngine;
    return { fake, calls };
  }
  const call = { platform: 'webos', appId: 'app', secret: 's', base: BASE } as unknown as Awaited<ReturnType<Parameters<typeof yourDataHost>[0]['backup']>>;

  it('sends each call with the API’s base; the backup goes off only on a TV that said yes to it, and counts only when every copy went', async () => {
    const e = engine();
    const host = yourDataHost({ engine: e.fake, base: BASE, lang: () => 'ar-SA', backup: () => Promise.resolve(call), email: EMAIL });
    expect(host.lang()).toBe('ar');
    await host.data();
    await host.erase();
    await host.eraseReports();
    // No answer to the backup: nothing on the server, and no answer written.
    expect(await host.eraseBackup()).toBe(true);
    expect(e.calls).toEqual([
      ['data', { base: BASE }],
      ['erase', { base: BASE }],
      ['reports', { base: BASE }],
    ]);
    const no = engine(undefined, false);
    expect(await yourDataHost({ engine: no.fake, base: BASE, lang: () => 'en', backup: () => Promise.resolve(call), email: EMAIL }).eraseBackup()).toBe(true);
    expect(no.calls).toEqual([]);
    const on = engine({ state: 'off', deleted: false }, true);
    const backed = yourDataHost({ engine: on.fake, base: BASE, lang: () => 'fr-CA', backup: () => Promise.resolve(call), email: EMAIL });
    expect(await backed.eraseBackup()).toBe(false);
    expect(on.calls).toEqual([['backup', { ...call, on: false, lang: 'fr-CA' }]]);
    const done = engine(undefined, true);
    expect(await yourDataHost({ engine: done.fake, base: BASE, lang: () => 'en', backup: () => Promise.resolve(call), email: EMAIL }).eraseBackup()).toBe(true);
    expect(done.calls).toHaveLength(1);
  });

  it('a page language the website hasn’t is English', () => {
    expect(['en-US', 'ar', 'fr-CA', 'es-US', 'de-DE', ''].map(yourDataLang)).toEqual(['en', 'ar', 'fr', 'es', 'en', 'en']);
  });

  it('clears: the engine stops, the database `DB_NAME` and localStorage go, then the app starts again; a delete held by another connection fails after its wait', async () => {
    expect(YOUR_DATA_DB).toBe(DB_NAME);
    type Request = { onsuccess: (() => void) | null; onerror: (() => void) | null; onblocked: (() => void) | null; error: unknown };
    const requests: Request[] = [];
    const deleted: string[] = [];
    const factory = {
      deleteDatabase: (name: string) => {
        deleted.push(name);
        const request: Request = { onsuccess: null, onerror: null, onblocked: null, error: null };
        requests.push(request);
        return request;
      },
    } as unknown as IDBFactory;
    let cleared = 0;
    let restarted = 0;
    const waits: number[] = [];
    let release: () => void = () => undefined;
    const e = engine();
    const host = yourDataHost({
      engine: e.fake,
      base: BASE,
      lang: () => 'en',
      backup: () => Promise.resolve(call),
      email: EMAIL,
      indexedDB: factory,
      storage: () => ({ clear: () => (cleared += 1) }) as unknown as Storage,
      restart: () => (restarted += 1),
      wait: (ms) => (waits.push(ms), new Promise<void>((resolve) => (release = resolve))),
    });
    const first = host.clear();
    expect(e.calls).toEqual(['dispose']);
    expect(deleted).toEqual([DB_NAME]);
    requests[0]!.onsuccess!();
    await first;
    expect([cleared, restarted]).toEqual([1, 1]);
    const held = host.clear();
    requests[1]!.onblocked!();
    expect(waits).toEqual([CLEAR_WAIT_MS]);
    release();
    await expect(held).rejects.toThrow('Another connection holds the database');
    expect([cleared, restarted]).toEqual([1, 1]);
    const broken = host.clear();
    requests[2]!.onerror!();
    await expect(broken).rejects.toThrow();
    expect(restarted).toBe(1);
  });
});
