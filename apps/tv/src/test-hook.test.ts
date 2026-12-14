import { signal } from '@preact/signals';
import type { BackupUploadResult, ConfigResult, LicenceResult } from '@lablo/data';
import { noPolicy } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AlertSpec } from './alerts/alert-host';
import { ALERT_PRIORITY } from './alerts/alert-host';
import { createFocusDemo } from './focus-demo';
import type { LicenceView } from './licence/licence-schedule';
import { appI18n, loadLanguage } from './i18n';
import type { ConfigHookSource, TestHookTarget } from './test-hook';
import { configView, focusPath, installTestHook, testAlert } from './test-hook';

function demo() {
  return createFocusDemo({ rootBackPolicy: () => 'exit-dialog', exitApp: () => undefined });
}


afterEach(() => {
  vi.restoreAllMocks();
});

describe('window.__LABLO_TEST__', () => {
  it('writes a focus as screen/zone/index', () => {
    expect(focusPath({ screen: 'live', zone: 'channels', index: 3 })).toBe('live/channels/3');
    expect(focusPath({ screen: 'exit', zone: 'buttons', index: 0 })).toBe('exit/buttons/0');
    // An empty zone has no item.
    expect(focusPath({ screen: 'live', zone: 'channels', index: -1 })).toBe('live/channels/-1');
  });

  it('reads the focus from the navigator of the screen on show, as it moves', () => {
    const target: TestHookTarget = {};
    const show = installTestHook(target);
    const hook = target.__LABLO_TEST__;
    expect(hook).toBeDefined();
    // Nothing on show yet (the start still reads the profile).
    expect(hook?.focusPath()).toBeNull();
    const first = demo();
    show(first.nav);
    expect(hook?.focusPath()).toBe('home/list/0');
    // The engine's focus, read when asked: no render in between.
    first.nav.handle('DOWN');
    first.nav.handle('DOWN');
    expect(hook?.focusPath()).toBe('home/list/2');
    first.nav.handle('OK');
    expect(hook?.focusPath()).toBe('details/buttons/0');
  });

  it('follows the screen that shows next, and nothing once none does', () => {
    const target: TestHookTarget = {};
    const show = installTestHook(target);
    const first = demo();
    const second = demo();
    show(first.nav);
    first.nav.handle('UP');
    expect(target.__LABLO_TEST__?.focusPath()).toBe('home/rail/0');
    show(second.nav);
    // The new screen's own focus, not the one left behind.
    expect(target.__LABLO_TEST__?.focusPath()).toBe('home/list/0');
    first.nav.handle('DOWN');
    expect(target.__LABLO_TEST__?.focusPath()).toBe('home/list/0');
    show(null);
    expect(target.__LABLO_TEST__?.focusPath()).toBeNull();
  });
});

const MESSAGE = { en: 'Read this', ar: 'Arabic text' };

function answer(fields: Partial<ConfigResult> = {}): ConfigResult {
  return {
    status: 'fresh',
    policy: {
      ...noPolicy(),
      kill: { id: 'stop-play', mode: 'disable-playback', message: MESSAGE },
      notices: [
        { id: 'n-one', mode: 'notice', message: MESSAGE },
        { id: 'n-two', mode: 'notice', message: null },
      ],
      updateRequired: true,
      minVersion: '9.0.0',
    },
    issuedAt: 1_000,
    expiresAt: 2_000,
    failure: null,
    stored: true,
    ...fields,
  };
}

describe('the config in the test hook (step 30c1)', () => {
  it('shows an answer as plain data: the rules by id, no texts', () => {
    expect(configView(null)).toBeNull();
    const view = configView(answer());
    expect(view).toEqual({
      status: 'fresh',
      failure: null,
      issuedAt: 1_000,
      kill: { id: 'stop-play', mode: 'disable-playback' },
      notices: ['n-one', 'n-two'],
      updateRequired: true,
    });
    // It survives the trip out of the page.
    expect(JSON.parse(JSON.stringify(view))).toEqual(view);
    expect(configView({ status: 'cached', policy: noPolicy(), issuedAt: 5, expiresAt: 6, failure: 'timeout', stored: true })).toEqual({
      status: 'cached',
      failure: 'timeout',
      issuedAt: 5,
      kill: null,
      notices: [],
      updateRequired: false,
    });
  });

  it("reads the schedule's last answer when asked, and refreshes through it", async () => {
    const last = signal<ConfigResult | null>(null);
    const asked: number[] = [];
    let idle = false;
    const source: ConfigHookSource = {
      last,
      idle: () => idle,
      refreshNow: () => {
        asked.push(1);
        last.value = answer({ issuedAt: 3_000 });
        return Promise.resolve(last.value);
      },
    };
    const target: TestHookTarget = {};
    installTestHook(target, source);
    const hook = target.__LABLO_TEST__!;
    expect(hook.config()).toBeNull();
    last.value = answer({ status: 'cached', failure: 'network' });
    expect(hook.config()?.status).toBe('cached');
    expect(hook.config()?.failure).toBe('network');
    await expect(hook.refreshConfig()).resolves.toMatchObject({ status: 'fresh', issuedAt: 3_000 });
    expect(asked).toEqual([1]);
    expect(hook.config()?.issuedAt).toBe(3_000);
    // The schedule's idle, read when asked.
    expect(hook.configIdle()).toBe(false);
    idle = true;
    expect(hook.configIdle()).toBe(true);
    // A run whose worker died answers null.
    installTestHook(target, { last, idle: () => true, refreshNow: () => Promise.resolve(null) });
    await expect(target.__LABLO_TEST__!.refreshConfig()).resolves.toBeNull();
  });

  it('has no config on the developer screens (no schedule)', async () => {
    const target: TestHookTarget = {};
    installTestHook(target);
    expect(target.__LABLO_TEST__?.config()).toBeNull();
    await expect(target.__LABLO_TEST__?.refreshConfig()).resolves.toBeNull();
    // Nothing to wait for.
    expect(target.__LABLO_TEST__?.configIdle()).toBe(true);
    // No backup either (step 32c2).
    expect(target.__LABLO_TEST__?.backupIdle()).toBe(true);
    await expect(target.__LABLO_TEST__?.uploadBackup()).resolves.toBeNull();
    // Nor telemetry (step 33b1).
    await expect(target.__LABLO_TEST__?.sendTelemetry()).resolves.toBeNull();
  });

  it('sends telemetry through it, giving the whole answer (step 33b1)', async () => {
    const answers = [{ state: 'sent' as const, sent: 2, queued: 0 }, null];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, { sendNow: () => Promise.resolve(answers.shift() ?? null) });
    await expect(target.__LABLO_TEST__!.sendTelemetry()).resolves.toEqual({ state: 'sent', sent: 2, queued: 0 });
    await expect(target.__LABLO_TEST__!.sendTelemetry()).resolves.toBeNull();
  });

  it("reads the licence's state, and runs a check through it, giving the state (step 72a)", async () => {
    const view = signal<LicenceView | null>(null);
    const status = { state: 'locked' as const, ends: null, reason: 'unchecked' as const, seats: 2, now: 5, changesAt: null };
    const answers: (LicenceResult | null)[] = [{ status, token: 'cached', failure: 'network', household: false }, null];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, null, null, null, { view, checkNow: () => Promise.resolve(answers.shift() ?? null) });
    const hook = target.__LABLO_TEST__!;
    expect(hook.licence()).toBeNull();
    view.value = { state: 'trial', ends: 9, reason: null, seats: 0, household: false, ahead: 4 };
    expect(hook.licence()).toEqual({ state: 'trial', ends: 9, reason: null, seats: 0, household: false, ahead: 4 });
    // The answer's view at the TV's clock now (step 72b: its trusted time 5, so `ahead` is 5 less the clock).
    vi.spyOn(Date, 'now').mockReturnValue(2);
    await expect(hook.checkLicence()).resolves.toEqual({ state: 'locked', ends: null, reason: 'unchecked', seats: 2, household: false, ahead: 3 });
    await expect(hook.checkLicence()).resolves.toBeNull();
    // Without a schedule (the developer screens): nothing.
    const bare: TestHookTarget = {};
    installTestHook(bare);
    expect(bare.__LABLO_TEST__!.licence()).toBeNull();
    await expect(bare.__LABLO_TEST__!.checkLicence()).resolves.toBeNull();
  });

  it("reads the backup's idle when asked, and uploads through it, giving the state (step 32c2)", async () => {
    let idle = false;
    const answers: (BackupUploadResult | null)[] = [{ state: 'sent' }, { state: 'failed', failure: 'network' }, null];
    const target: TestHookTarget = {};
    installTestHook(target, null, { idle: () => idle, uploadNow: () => Promise.resolve(answers.shift() ?? null) });
    const hook = target.__LABLO_TEST__!;
    expect(hook.backupIdle()).toBe(false);
    idle = true;
    expect(hook.backupIdle()).toBe(true);
    await expect(hook.uploadBackup()).resolves.toBe('sent');
    await expect(hook.uploadBackup()).resolves.toBe('failed');
    await expect(hook.uploadBackup()).resolves.toBeNull();
    // The config's part stays as without a schedule.
    expect(hook.configIdle()).toBe(true);
  });

  it('shows an alert from a test, in both languages, and resolves with its answer (step 62a)', async () => {
    const shown: AlertSpec[] = [];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, {
      show: (spec) => {
        shown.push(spec);
        return { answer: Promise.resolve('later'), close: () => undefined };
      },
    });
    const answer = target.__LABLO_TEST__!.alert({
      id: 'test',
      priority: 'high',
      title: { en: 'Soon', ar: 'قريبًا' },
      message: { en: 'A programme', ar: 'برنامج' },
      actions: [
        { id: 'watch', label: { en: 'Watch', ar: 'شاهد' } },
        { id: 'later', label: { en: 'Later', ar: 'لاحقًا' } },
      ],
      until: 123,
    });
    await expect(answer).resolves.toBe('later');
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ id: 'test', priority: ALERT_PRIORITY.high, actions: ['watch', 'later'], until: 123 });
    expect(shown[0]!.text(appI18n('en-US'))).toEqual({ title: 'Soon', message: 'A programme', labels: ['Watch', 'Later'] });
    expect(shown[0]!.text(appI18n('ar-SA'))).toEqual({ title: 'قريبًا', message: 'برنامج', labels: ['شاهد', 'لاحقًا'] });
    // The pseudo-locale reads English.
    expect(shown[0]!.text(appI18n('en-XA')).title).toBe('Soon');
  });

  it("reads a test alert's French and Spanish words in those languages (step 84f), each only its own", async () => {
    // Their catalogs loaded, as a French or Spanish TV's first screen has them.
    expect(await loadLanguage('fr')).toBe('fr');
    expect(await loadLanguage('es')).toBe('es');
    const plain = testAlert({ id: 'two', title: { en: 'Soon', ar: 'قريبًا' }, message: { en: 'A programme', ar: 'برنامج' }, actions: [{ id: 'watch', label: { en: 'Watch', ar: 'شاهد' } }] });
    expect(plain.text(appI18n('fr-CA'))).toEqual({ title: 'Soon', message: 'A programme', labels: ['Watch'] });
    expect(plain.text(appI18n('es-US'))).toEqual({ title: 'Soon', message: 'A programme', labels: ['Watch'] });
    const words = (en: string, ar: string, fr: string, es: string) => ({ en, ar, fr, es });
    const spec = testAlert({
      id: 'four',
      title: words('Soon', 'قريبًا', 'Bientôt', 'Pronto'),
      message: words('A programme', 'برنامج', 'Une émission', 'Un programa'),
      actions: [{ id: 'watch', label: words('Watch', 'شاهد', 'Regarder', 'Ver') }],
    });
    expect(spec.text(appI18n('fr-CA'))).toEqual({ title: 'Bientôt', message: 'Une émission', labels: ['Regarder'] });
    expect(spec.text(appI18n('es-US'))).toEqual({ title: 'Pronto', message: 'Un programa', labels: ['Ver'] });
    expect(spec.text(appI18n('en-US'))).toEqual({ title: 'Soon', message: 'A programme', labels: ['Watch'] });
    expect(spec.text(appI18n('ar-SA'))).toEqual({ title: 'قريبًا', message: 'برنامج', labels: ['شاهد'] });
    // Spanish alone given: a French UI still reads the English, never the Spanish.
    const spanishOnly = testAlert({ id: 'es', title: { en: 'Soon', ar: 'قريبًا', es: 'Pronto' }, message: { en: 'M', ar: 'م' }, actions: [] });
    expect(spanishOnly.text(appI18n('fr-CA')).title).toBe('Soon');
    expect(spanishOnly.text(appI18n('es-US')).title).toBe('Pronto');
  });

  it('gives a test alert the normal priority and no time unless it says, and refuses a bad one', async () => {
    const plain = testAlert({ id: 'a', title: { en: 'T', ar: 'ت' }, message: { en: 'M', ar: 'م' }, actions: [{ id: 'ok', label: { en: 'OK', ar: 'حسنًا' } }] });
    expect(plain.priority).toBe(ALERT_PRIORITY.normal);
    expect(plain.until).toBeUndefined();
    expect(testAlert({ ...{ id: 'b', title: { en: 'T', ar: 'ت' }, message: { en: 'M', ar: 'م' }, actions: [] }, priority: 'low' }).priority).toBe(ALERT_PRIORITY.low);
    // The host refuses it: the promise rejects instead of throwing in the page.
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, {
      show: () => {
        throw new Error('An alert needs one to 3 buttons');
      },
    });
    await expect(target.__LABLO_TEST__!.alert({ id: 'x', title: { en: 'T', ar: 'ت' }, message: { en: 'M', ar: 'م' }, actions: [] })).rejects.toThrow('buttons');
    // Without a host (the developer screens): nothing shows.
    const bare: TestHookTarget = {};
    installTestHook(bare);
    await expect(bare.__LABLO_TEST__!.alert({ id: 'x', title: { en: 'T', ar: 'ت' }, message: { en: 'M', ar: 'م' }, actions: [] })).resolves.toBeNull();
  });
});

describe('the guide scan in the test hook (steps 62b and 68c)', () => {
  const match = (channel: string, start: number) => ({ channel, start, end: start + 30, title: `News ${start}` });
  const live = { key: 'x:tv:live:1', start: 60, end: 90, title: 'News 60' };

  it("scans one text through the engine and gives the counts only, no guide's id", async () => {
    const asked: unknown[] = [];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, {
      scanGuides: (request) => {
        asked.push(request);
        return Promise.resolve({
          texts: [
            {
              text: 'news',
              guides: [
                { epgSrc: 'g', gen: 3, matches: [match('a', 0), match('b', 30)], capped: false },
                { epgSrc: 'h', gen: 1, matches: [match('c', 0)], capped: true },
              ],
            },
          ],
          programmes: 15,
          buckets: 4,
          restarts: 1,
          cached: 1,
        });
      },
      guideMatches: () => Promise.reject(new Error('not asked')),
      remindFollows: () => Promise.reject(new Error('not asked')),
    });
    await expect(target.__LABLO_TEST__!.scanGuides('news')).resolves.toEqual({ guides: 2, programmes: 15, matched: 3, buckets: 4, restarts: 1, cached: 1 });
    expect(asked).toEqual([{ texts: ['news'] }]);
  });

  it("gives one text's matches on live channels through the engine", async () => {
    const asked: unknown[] = [];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, {
      scanGuides: () => Promise.reject(new Error('not asked')),
      guideMatches: (request) => {
        asked.push(request);
        return Promise.resolve([{ matches: [live], capped: true }]);
      },
      remindFollows: () => Promise.reject(new Error('not asked')),
    });
    await expect(target.__LABLO_TEST__!.guideMatches('news')).resolves.toEqual({ matches: [live], capped: true });
    expect(asked).toEqual([{ texts: ['news'] }]);
  });

  it("passes a failed scan's error on, and has none without an engine (the developer screens)", async () => {
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, {
      scanGuides: () => Promise.reject(new Error('Extras worker failed: boom')),
      guideMatches: () => Promise.reject(new Error('Extras worker failed: bang')),
      remindFollows: () => Promise.reject(new Error('Query worker failed: bump')),
    });
    await expect(target.__LABLO_TEST__!.scanGuides('x')).rejects.toThrow('boom');
    await expect(target.__LABLO_TEST__!.guideMatches('x')).rejects.toThrow('bang');
    await expect(target.__LABLO_TEST__!.remindFollows()).rejects.toThrow('bump');
    const bare: TestHookTarget = {};
    installTestHook(bare);
    await expect(bare.__LABLO_TEST__!.scanGuides('x')).resolves.toBeNull();
    await expect(bare.__LABLO_TEST__!.guideMatches('x')).resolves.toBeNull();
    await expect(bare.__LABLO_TEST__!.remindFollows()).resolves.toBeNull();
  });

  it('runs "Remind me of all" now and says when it has ended (step 68e1)', async () => {
    const target: TestHookTarget = {};
    let end: () => void = () => undefined;
    let runs = 0;
    installTestHook(target, null, null, null, null, {
      scanGuides: () => Promise.reject(new Error('not asked')),
      guideMatches: () => Promise.reject(new Error('not asked')),
      remindFollows: () => {
        runs += 1;
        return new Promise<void>((resolve) => {
          end = resolve;
        });
      },
    });
    let answer: boolean | null | undefined;
    void target.__LABLO_TEST__!.remindFollows().then((a) => {
      answer = a;
    });
    await Promise.resolve();
    expect([runs, answer]).toEqual([1, undefined]);
    end();
    await Promise.resolve();
    await Promise.resolve();
    expect(answer).toBe(true);
  });

  it('finds cities through cities.js, as plain rows, and none without a source (step 69c1)', async () => {
    const asked: string[] = [];
    const makkah = { id: 104515, en: 'Makkah', ar: 'مكة المكرمة', also: 'Mecca', country: 'SA', region: null, latitude: 21.43, longitude: 39.83 };
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, null, {
      search: (text) => {
        asked.push(text);
        return text === 'boom' ? Promise.reject(new Error('cities.js did not load')) : Promise.resolve([makkah]);
      },
      pick: () => Promise.resolve(null),
    });
    await expect(target.__LABLO_TEST__!.findCities('mecca')).resolves.toEqual([
      { id: 104515, en: 'Makkah', ar: 'مكة المكرمة', country: 'SA', region: null, latitude: 21.43, longitude: 39.83 },
    ]);
    await expect(target.__LABLO_TEST__!.findCities('boom')).rejects.toThrow('cities.js did not load');
    expect(asked).toEqual(['mecca', 'boom']);
    const bare: TestHookTarget = {};
    installTestHook(bare);
    await expect(bare.__LABLO_TEST__!.findCities('mecca')).resolves.toBeNull();
  });

  it('opens the city picker, resolving with the picked city\'s id, null on Back, and null without a source (step 69c2)', async () => {
    const makkah = { id: 104515, en: 'Makkah', ar: 'مكة المكرمة', also: 'Mecca', country: 'SA', region: null, latitude: 21.43, longitude: 39.83 };
    const answers = [makkah, null];
    let picks = 0;
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, null, {
      search: () => Promise.resolve([]),
      pick: () => {
        picks += 1;
        const answer = answers.shift();
        return answer === undefined ? Promise.reject(new Error('no live screen')) : Promise.resolve(answer);
      },
    });
    await expect(target.__LABLO_TEST__!.openCityPicker()).resolves.toBe(104515);
    await expect(target.__LABLO_TEST__!.openCityPicker()).resolves.toBeNull();
    await expect(target.__LABLO_TEST__!.openCityPicker()).rejects.toThrow('no live screen');
    expect(picks).toBe(3);
    const bare: TestHookTarget = {};
    installTestHook(bare);
    await expect(bare.__LABLO_TEST__!.openCityPicker()).resolves.toBeNull();
  });

  it("sets the app player's mute and answers what it silences, null without a player (step 69d)", () => {
    const calls: boolean[] = [];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, null, null, {
      setMuted: (on) => {
        calls.push(on);
        return 'device';
      },
    });
    expect(target.__LABLO_TEST__!.mute(true)).toBe('device');
    expect(target.__LABLO_TEST__!.mute(false)).toBe('device');
    expect(calls).toEqual([true, false]);
    const bare: TestHookTarget = {};
    installTestHook(bare);
    expect(bare.__LABLO_TEST__!.mute(true)).toBeNull();
  });

  it("shows a key strip of the test's words in the UI's language, answering the host's word; null without a host (step 96i4)", async () => {
    const texts: Array<(i18n: ReturnType<typeof appI18n>) => string> = [];
    const answers = [true, false];
    const target: TestHookTarget = {};
    installTestHook(target, null, null, null, null, null, null, null, null, {
      show: (text) => {
        texts.push(text);
        return Promise.resolve(answers.shift()!);
      },
    });
    await expect(target.__LABLO_TEST__!.tipStrip({ en: 'Rewind', ar: 'ترجيع' })).resolves.toBe(true);
    await expect(target.__LABLO_TEST__!.tipStrip({ en: 'Pause', ar: 'إيقاف' })).resolves.toBe(false);
    expect(texts[0]!(appI18n('en-US'))).toBe('Rewind');
    expect(texts[0]!(appI18n('ar-SA'))).toBe('ترجيع');
    expect(texts[1]!(appI18n('en-US'))).toBe('Pause');
    const bare: TestHookTarget = {};
    installTestHook(bare);
    await expect(bare.__LABLO_TEST__!.tipStrip({ en: 'Rewind', ar: 'ترجيع' })).resolves.toBeNull();
  });
});
