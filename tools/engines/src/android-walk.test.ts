import { describe, expect, it } from 'vitest';
import type { AndroidRun } from './android-walk';
import { ANDROID_ENGINE_MAJOR, FIRST_CHAR_TRIES, LAST_STEP, androidWalkSteps, appUrl, devtoolsRefused, devtoolsSocket, evaluateAndroidRun, forwardedPort, isPng, pidOf, typeWhenReady, typedLink, walkErrors, WALK_PAGE } from './android-walk';
import type { CdpClient } from './cdp';
import type { StepRecord, WalkState } from './onboarding';

const URL = appUrl(WALK_PAGE);
const LINK = '127.0.0.1:8080/get.php?username=u&password=p&type=m3u_plus';
const SOURCE = { live: 40, items: 160 };
const UA66 = 'Mozilla/5.0 (Linux; Android 9; Android SDK built for x86 Build/PSR1.180720.093; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.158 Mobile Safari/537.36';

const BASE: WalkState = {
  href: URL,
  stale: false,
  userAgent: UA66,
  bootError: '',
  onboarding: true,
  live: false,
  liveIdle: false,
  settings: false,
  liveCount: null,
  screen: 'language',
  zone: 'languages',
  index: 0,
  editing: '',
  language: 'en',
  hook: 'language/languages/0',
  dir: 'ltr',
  active: 'BODY',
  value: null,
  phase: null,
  error: null,
  counts: null,
  viewport: [1920, 1080],
  scroll: [1920, 1080],
  outside: [],
  cut: [],
  fontsStatus: 'loaded',
  fonts: 'la400:loaded la700:loaded ar400:loaded ar700:loaded',
  category: null,
  top: null,
  heading: null,
  chips: [],
  rows: [],
  railSide: null,
  dialog: false,
  platformBack: 0,
  clock: 0,
  guide: false,
  guideIdle: false,
  time: null,
  gridTop: null,
  grid: null,
  movies: false,
  moviesIdle: false,
  moviesCategory: null,
  moviesTop: null,
  films: null,
  intro: false,
  picker: false,
  query: null,
  found: null,
  firstCity: null,
  prayerRows: null,
  city: null,
  look: null,
};

/** A run where every planned step landed, the done screen counting `counts`. */
function passingRun(counts: readonly [number, number, number] = [40, 100, 6]): AndroidRun {
  const steps: StepRecord[] = androidWalkSteps(LINK).map((step) => ({
    id: step.id,
    label: step.label,
    expect: step.expect,
    layout: step.layout ?? null,
    met: true,
    state: step.id === 'add' ? { ...BASE, screen: 'done', zone: 'actions', counts } : BASE,
    ms: 10,
  }));
  return { url: URL, steps, planned: steps.length, exceptions: [], screenshots: [], screenshotError: null, durationMs: 100 };
}

describe('the Android walk', () => {
  it("opens the app from the assets host with the intro on and the system's keyboard (step 101c)", () => {
    expect(URL).toBe('https://appassets.androidplatform.net/assets/web/index.html?intro=on&keyboard=native');
  });

  it("finds the WebView's DevTools socket of the app's own process", () => {
    const unix = [
      'Num       RefCount Protocol Flags    Type St Inode Path',
      '00000000: 00000002 00000000 00010000 0001 01 20411 @webview_devtools_remote_12345',
      '00000000: 00000002 00000000 00010000 0001 01 20412 @chrome_devtools_remote',
      '00000000: 00000002 00000000 00010000 0001 01 20413 @webview_devtools_remote_1234',
      '00000000: 00000003 00000000 00000000 0001 03 20414',
    ].join('\n');
    expect(devtoolsSocket(unix, 1234)).toBe('webview_devtools_remote_1234');
    expect(devtoolsSocket(unix, 12345)).toBe('webview_devtools_remote_12345');
    expect(devtoolsSocket(unix, 123)).toBeNull();
    expect(devtoolsSocket('', 1234)).toBeNull();
  });

  it("reads pidof's and adb forward's answers", () => {
    expect(pidOf('4321\n')).toBe(4321);
    expect(pidOf('4321 4400\r\n')).toBe(4321);
    expect(pidOf('')).toBeNull();
    expect(pidOf('pidof: not found')).toBeNull();
    expect(forwardedPort('38517\n')).toBe(38517);
    expect(forwardedPort('error: device offline')).toBeNull();
    expect(forwardedPort('0')).toBeNull();
    expect(forwardedPort('70000')).toBeNull();
  });

  it('types the link without http://, as a user does', () => {
    expect(typedLink(`http://${LINK}`)).toBe(LINK);
    expect(typedLink('https://provider.example/list.m3u')).toBe('https://provider.example/list.m3u');
  });

  it("walks onboarding's English steps from the first start to the live screen", () => {
    const steps = androidWalkSteps(LINK);
    expect(steps[0]).toMatchObject({ id: 'start', navigate: true });
    expect(steps[steps.length - 1]?.id).toBe(LAST_STEP);
    expect(steps[steps.length - 1]?.expect).toMatchObject({ screen: 'live', live: true, liveIdle: true, language: 'en' });
    expect(steps.map((step) => step.id)).toEqual(expect.arrayContaining(['language', 'agree', 'new-here', 'trial', 'choices', 'source', 'type', 'add', 'who-intro']));
    expect(steps.find((step) => step.id === 'type')?.type).toBe(`${LINK}x`);
    expect(steps.some((step) => step.id === 'pick-arabic' || step.id === 'relaunch')).toBe(false);
  });

  it('passes a run where every step landed on WebView 66 with the mock\'s live channels', () => {
    expect(evaluateAndroidRun(passingRun(), SOURCE)).toEqual([]);
  });

  it('names the step that did not land, and a walk cut short', () => {
    const run = passingRun();
    const steps = run.steps.map((step) => (step.id === 'add' ? { ...step, met: false, state: { ...BASE, screen: 'form', zone: 'actions', error: 'network' } } : step));
    const failures = evaluateAndroidRun({ ...run, steps: steps.slice(0, steps.findIndex((step) => step.id === 'add') + 1) }, SOURCE);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/^"OK on "Add source"" did not land: expected done · actions 0; saw .*the load failed: network/);
    expect(evaluateAndroidRun({ ...run, steps: run.steps.slice(0, 3) }, SOURCE)).toEqual([`the walk stopped after 3 of ${run.planned} steps`]);
  });

  it('fails on another engine than WebView 66', () => {
    const run = passingRun();
    const on68 = run.steps.map((step) => ({ ...step, state: step.state === null ? null : { ...step.state, userAgent: UA66.replace('Chrome/66', 'Chrome/68') } }));
    expect(evaluateAndroidRun({ ...run, steps: on68 }, SOURCE)).toEqual([`the page ran on Chromium 68, not WebView ${ANDROID_ENGINE_MAJOR}`]);
  });

  it("checks the done screen's counts against the mock's playlist", () => {
    expect(evaluateAndroidRun(passingRun([39, 100, 6]), SOURCE)).toEqual(['the done screen counts 39 live channels, the mock lists 40']);
    expect(evaluateAndroidRun(passingRun([40, 200, 6]), SOURCE)).toEqual(['the done screen counts 246 entries, the mock lists 160']);
    const run = passingRun();
    const noCounts = run.steps.map((step) => (step.id === 'add' && step.state !== null ? { ...step, state: { ...step.state, counts: null } } : step));
    expect(evaluateAndroidRun({ ...run, steps: noCounts }, SOURCE)).toEqual(['the done screen shows no counts']);
  });

  it("passes WebView's own poster refused by the content policy, and no other refusal", () => {
    const poster = "content policy: Refused to load the image 'android-webview-video-poster:default_video_poster/-6037489262063962734' because it violates the following Content Security Policy directive: \"img-src http: https: data:\".";
    const other = "content policy: Refused to load the image 'blob:https://appassets.androidplatform.net/x' because it violates the following Content Security Policy directive: \"img-src http: https: data:\".";
    expect(walkErrors([poster, other, 'TypeError: x'])).toEqual([other, 'TypeError: x']);
    expect(evaluateAndroidRun({ ...passingRun(), exceptions: [poster] }, SOURCE)).toEqual([]);
    expect(evaluateAndroidRun({ ...passingRun(), exceptions: [other] }, SOURCE)).toEqual([`page error: ${other}`]);
  });

  it("knows a PNG by its signature", () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    expect(isPng(png)).toBe(true);
    // A text conversion on the way (\n to \r\n) breaks it.
    expect(isPng(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(false);
    expect(isPng(png.slice(0, 8))).toBe(false);
    expect(isPng(new Uint8Array(0))).toBe(false);
  });

  it('fails on a measured screen that is cut or scrolls, a page error and a lost screenshot', () => {
    const run = passingRun();
    const cut = run.steps.map((step) => (step.id === 'start' && step.state !== null ? { ...step, state: { ...step.state, cut: ['English'] } } : step));
    expect(evaluateAndroidRun({ ...run, steps: cut }, SOURCE)).toEqual(['language: labels cut: English']);
    expect(evaluateAndroidRun({ ...run, exceptions: ['TypeError: x is undefined'], screenshotError: 'no image' }, SOURCE)).toEqual([
      'page error: TypeError: x is undefined',
      'a screenshot failed: no image',
    ]);
  });
});

/** A field behind DevTools that loses the first `drop` characters typed while it is empty. */
function fieldDropping(drop: number): { client: CdpClient; typed: string[]; value: () => string } {
  let value = '';
  let dropped = 0;
  const typed: string[] = [];
  const send = (method: string, params?: { text?: string }): Promise<unknown> => {
    if (method === 'Input.dispatchKeyEvent') {
      const char = params?.text ?? '';
      typed.push(char);
      if (value === '' && dropped < drop) dropped += 1;
      else value += char;
      return Promise.resolve({});
    }
    if (method === 'Runtime.evaluate') return Promise.resolve({ result: { value: JSON.stringify(value) } });
    return Promise.resolve({});
  };
  return { client: { send } as unknown as CdpClient, typed, value: () => value };
}

describe('typing in the walk (PR #100: the first character lost on CI)', () => {
  it('types the first character again when the field never showed it, then the rest', async () => {
    const field = fieldDropping(1);
    await typeWhenReady(field.client, '127.0.0.1', 50);
    expect(field.value()).toBe('127.0.0.1');
    expect(field.typed.join('')).toBe('1127.0.0.1');
  });

  it('types each character once when the field takes the first', async () => {
    const field = fieldDropping(0);
    await typeWhenReady(field.client, 'abc', 50);
    expect(field.typed).toEqual(['a', 'b', 'c']);
    expect(field.value()).toBe('abc');
  });

  it(`gives up on the first character after ${FIRST_CHAR_TRIES} tries and leaves the field for the step's check`, async () => {
    const field = fieldDropping(99);
    await typeWhenReady(field.client, 'xyz', 20);
    expect(field.typed).toEqual([...Array<string>(FIRST_CHAR_TRIES).fill('x'), 'y', 'z']);
    expect(field.value()).toBe('');
  });

  it("knows WebView gave up its DevTools server in the app's process, and only there (PR #100's CI)", () => {
    const logcat = [
      '12-18 21:30:14.350 E/chromium( 3410): [ERROR:devtools_http_handler.cc(292)] Cannot start http server for devtools. Stop devtools.',
      '12-18 21:30:14.585 E/chromium( 2508): [ERROR:devtools_http_handler.cc(292)] Cannot start http server for devtools. Stop devtools.',
    ].join('\n');
    expect(devtoolsRefused(logcat, 3410)).toBe(true);
    expect(devtoolsRefused(logcat, 2508)).toBe(true);
    // Another process's failure, a pid that only ends like ours, or no failure at all: the walk fails as before.
    expect(devtoolsRefused(logcat, 999)).toBe(false);
    expect(devtoolsRefused(logcat, 410)).toBe(false);
    expect(devtoolsRefused('12-18 21:30:14.239 I/chromium( 3410): [INFO:library_loader_hooks.cc(36)] Chromium logging enabled', 3410)).toBe(false);
    expect(devtoolsRefused('', 3410)).toBe(false);
  });

  it('types nothing for an empty text', async () => {
    const field = fieldDropping(0);
    await typeWhenReady(field.client, '', 20);
    expect(field.typed).toEqual([]);
  });
});
