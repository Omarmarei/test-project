import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANDROID_NET_ROUTE } from '../../../tv-defines.config';
import type { AndroidRun, PlayerIo, PlayerOptions, PlayerRun, PlayerSeen, PlayerStep, RouteCase, RouteSeen } from './android-walk';
import {
  ANDROID_ENGINE_MAJOR,
  TOUCH_PAGE_MAX,
  FIRST_CHAR_TRIES,
  PACED_CHAR_MS,
  TYPE_TRIES,
  LAST_STEP,
  NO_ANSWER,
  OLDEST_SDK,
  PLAYER_PROBE,
  androidWalkSteps,
  appUrl,
  devtoolsRefused,
  devtoolsSocket,
  directSeen,
  evaluateAndroidRun,
  firstFrames,
  fnvHex,
  forwardedPort,
  isPng,
  isTv,
  openStreams,
  pidOf,
  playerFailures,
  routeCases,
  routeFailures,
  routeProbe,
  runPlayerChecks,
  runRouteChecks,
  sampleConnections,
  setupRouteFailures,
  setFieldValue,
  typeWhenReady,
  typedLink,
  valueDiff,
  withFault,
  WALK_PAGE,
  AUDIO_MENU_PROBE,
  CUES_PROBE,
  FFMPEG_SOUNDS,
  FILM_WORD,
  FIT_CYCLE,
  FOCUS_PROBE,
  PICTURE_BUTTON_PROBE,
  POSITION_PROBE,
  SHELL_PLAYER_CHECKS,
  decodersLogged,
  ffmpegFor,
  soundWrong,
  statsAudio,
  STATS_PROBE,
  STYLE_PROBE,
  TEXT_MENU_PROBE,
  TILES_PROBE,
  fitsLogged,
  linesWith,
  pgsRow,
  runShellPlayerChecks,
  shellPlayerFailures,
  srtRow,
  statsWrong,
} from './android-walk';
import type { ShellPlayerIo } from './android-walk';
import type { CdpClient } from './cdp';
import type { StepRecord, WalkState } from './onboarding';
import { KEY } from './onboarding';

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
  return { url: URL, steps, planned: steps.length, exceptions: [], screenshots: [], screenshotError: null, touchError: null, durationMs: 100 };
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

  it('sets a TV up by its keys and a phone by taps (step 103a3c)', () => {
    const tv = androidWalkSteps(LINK);
    expect(androidWalkSteps(LINK, true)).toEqual(tv);
    expect(tv.find((step) => step.id === 'source-m3u')).toMatchObject({ keys: [KEY.down, KEY.down], expect: { screen: 'source', index: 2 } });
    expect(tv.some((step) => step.tap !== undefined || step.pick !== undefined)).toBe(false);
    const phone = androidWalkSteps(LINK, false);
    expect(phone.find((step) => step.id === 'source')).toMatchObject({ tap: 'type-m3u', expect: { screen: 'form' } });
    expect(phone.some((step) => step.id === 'source-m3u')).toBe(false);
    expect(phone[phone.length - 1]?.id).toBe(LAST_STEP);
  });

  it('fails on a tap that could not be made', () => {
    expect(evaluateAndroidRun({ ...passingRun(), touchError: 'a tap on English: no box [data-testid=language-en] to tap on the page' }, SOURCE)).toEqual([
      'a tap failed: a tap on English: no box [data-testid=language-en] to tap on the page',
    ]);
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

  it("takes a newer WebView on a newer image (CI's API 36 phone), never an older one (step 101h)", () => {
    const run = passingRun();
    const on = (major: number) => run.steps.map((step) => ({ ...step, state: step.state === null ? null : { ...step.state, userAgent: UA66.replace('Chrome/66', `Chrome/${major}`) } }));
    expect(evaluateAndroidRun({ ...run, steps: on(138) }, SOURCE, 36)).toEqual([]);
    expect(evaluateAndroidRun({ ...run, steps: on(ANDROID_ENGINE_MAJOR) }, SOURCE, 36)).toEqual([]);
    expect(evaluateAndroidRun({ ...run, steps: on(65) }, SOURCE, 36)).toEqual([`the page ran on Chromium 65, older than WebView ${ANDROID_ENGINE_MAJOR}`]);
    // The oldest image must run exactly the oldest engine: a newer one would hide what WebView 66 lacks.
    expect(evaluateAndroidRun({ ...run, steps: on(138) }, SOURCE, OLDEST_SDK)).toEqual([`the page ran on Chromium 138, not WebView ${ANDROID_ENGINE_MAJOR}`]);
  });

  it("knows a TV by the TV launcher's feature, as the API 28 TV image and the API 36 phone list theirs", () => {
    const tv = 'feature:android.hardware.touchscreen\nfeature:android.hardware.type.television\nfeature:android.software.leanback\nfeature:android.software.leanback_only\n';
    expect(isTv(tv)).toBe(true);
    expect(isTv(tv.replace(/\r?\n/g, '\r\n'))).toBe(true);
    expect(isTv('feature:android.hardware.touchscreen\nfeature:android.software.webview\nfeature:android.hardware.telephony\n')).toBe(false);
    // Only the leanback feature counts, not a longer name that starts with it.
    expect(isTv('feature:android.software.leanback_only\n')).toBe(false);
    expect(isTv('')).toBe(false);
  });

  it("holds a TV to the TV's canvas, and not a phone, whose screens come in step 103 (PR #107's API 36 phone ran portrait)", () => {
    const sized = (width: number, height: number) => (run: AndroidRun): AndroidRun => ({ ...run, steps: run.steps.map((step) => ({ ...step, state: step.state === null ? null : { ...step.state, viewport: [width, height] } })) });
    // A Pixel 6 in portrait: 1080x2400 px at 2.625 px a CSS px.
    const portrait = sized(411, 914);
    const onTv = evaluateAndroidRun(portrait(passingRun()), SOURCE, 36);
    expect(onTv.length).toBeGreaterThan(0);
    expect(onTv.every((failure) => failure.endsWith(': the viewport is 411x914, expected 1920x1080'))).toBe(true);
    expect(evaluateAndroidRun(portrait(passingRun()), SOURCE, 36, true)).toEqual(onTv);
    expect(evaluateAndroidRun(portrait(passingRun()), SOURCE, 36, false)).toEqual([]);
    // A phone is still held to the counts.
    expect(evaluateAndroidRun(portrait(passingRun([39, 100, 6])), SOURCE, 36, false)).toEqual(['the done screen counts 39 live channels, the mock lists 40']);
  });

  it("holds a phone or tablet to a page as wide as its screen, not Android's TV page (step 103b0, PR #125's phone ran 1648 px wide)", () => {
    const wide = (width: number): AndroidRun => ({ ...passingRun(), steps: passingRun().steps.map((step) => ({ ...step, state: step.state === null ? null : { ...step.state, viewport: [width, 3660] } })) });
    expect(evaluateAndroidRun(wide(1648), SOURCE, 36, false)).toEqual(["the touch app's page is 1648 CSS px wide, a TV's layout: its viewport was not made the screen's (step 103b0)"]);
    expect(evaluateAndroidRun(wide(TOUCH_PAGE_MAX + 1), SOURCE, 36, false)).toHaveLength(1);
    // A large tablet's width passes; a TV is held to 1920 by its canvas checks instead.
    expect(evaluateAndroidRun(wide(TOUCH_PAGE_MAX), SOURCE, 36, false)).toEqual([]);
    expect(evaluateAndroidRun(wide(1648), SOURCE, 36, true).some((failure) => failure.includes('touch app'))).toBe(false);
  });

  it("checks the done screen's counts against the mock's playlist", () => {
    expect(evaluateAndroidRun(passingRun([39, 100, 6]), SOURCE)).toEqual(['the done screen counts 39 live channels, the mock lists 40']);
    expect(evaluateAndroidRun(passingRun([40, 200, 6]), SOURCE)).toEqual(['the done screen counts 246 entries, the mock lists 160']);
    const run = passingRun();
    const noCounts = run.steps.map((step) => (step.id === 'add' && step.state !== null ? { ...step, state: { ...step.state, counts: null } } : step));
    expect(evaluateAndroidRun({ ...run, steps: noCounts }, SOURCE)).toEqual(['the done screen shows no counts']);
  });

  it("fails on WebView's own poster refused by the content policy: Android has no <video> since step 101e", () => {
    const poster = "content policy: Refused to load the image 'android-webview-video-poster:default_video_poster/-6037489262063962734' because it violates the following Content Security Policy directive: \"img-src http: https: data:\".";
    expect(evaluateAndroidRun({ ...passingRun(), exceptions: [poster] }, SOURCE)).toEqual([`page error: ${poster}`]);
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
/**
 * A field that drops the first `drop` characters typed into it while empty, and loses its first
 * character `lose` times as the next one comes (PR #103's CI). Backspace deletes the last. A text
 * set by script (`setFieldValue`) goes in unless `script` is 'ignored'.
 */
function fieldDropping(drop: number, lose = 0, script: 'works' | 'ignored' = 'works'): { client: CdpClient; typed: string[]; value: () => string } {
  let value = '';
  let dropped = 0;
  let lost = 0;
  const typed: string[] = [];
  const send = (method: string, params?: { text?: string; key?: string; type?: string; expression?: string }): Promise<unknown> => {
    const set = /e\.value=("(?:[^"\\]|\\.)*");/.exec(params?.expression ?? '');
    if (method === 'Runtime.evaluate' && set?.[1] !== undefined && script === 'works') value = JSON.parse(set[1]) as string;
    if (method === 'Input.dispatchKeyEvent') {
      if (params?.key === 'Backspace') {
        if (params.type === 'rawKeyDown') {
          typed.push('⌫');
          value = value.slice(0, -1);
        }
        return Promise.resolve({});
      }
      const char = params?.text ?? '';
      typed.push(char);
      if (value === '' && dropped < drop) dropped += 1;
      else if (value.length === 1 && lost < lose) {
        lost += 1;
        value = char;
      } else value += char;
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
    expect(await typeWhenReady(field.client, '127.0.0.1', 50)).toBe('');
    expect(field.value()).toBe('127.0.0.1');
    expect(field.typed.join('')).toBe('1127.0.0.1');
  });

  it('types each character once when the field takes the first', async () => {
    const field = fieldDropping(0);
    expect(await typeWhenReady(field.client, 'abc', 50)).toBe('');
    expect(field.typed).toEqual(['a', 'b', 'c']);
    expect(field.value()).toBe('abc');
  });

  it(`gives up after ${TYPE_TRIES} tries (the first with ${FIRST_CHAR_TRIES} first characters, the last by script), and leaves the field for the step's check`, async () => {
    const field = fieldDropping(99, 0, 'ignored');
    const said = await typeWhenReady(field.client, 'xyz', 20);
    const first = [...Array<string>(FIRST_CHAR_TRIES).fill('x'), 'y', 'z'];
    // The second goes one character at a time (nothing to type first and wait for); the last types nothing.
    expect(field.typed).toEqual([...first, 'x', 'y', 'z']);
    expect(field.value()).toBe('');
    const empty = 'the field differs from character 1: 0 characters for 3';
    expect(said).toBe(`not in after ${TYPE_TRIES} tries (try 1: ${empty}; try 2: ${empty}; try 3: ${empty})`);
  });

  it('sets the text by script on the last try when the keys came out one character too long twice (PR #104’s second run)', async () => {
    let value = '';
    const typed: string[] = [];
    const send = (method: string, params?: { text?: string; key?: string; type?: string; expression?: string }): Promise<unknown> => {
      if (method === 'Input.dispatchKeyEvent') {
        if (params?.key === 'Backspace') {
          if (params.type === 'rawKeyDown') value = value.slice(0, -1);
          return Promise.resolve({});
        }
        typed.push(params?.text ?? '');
        value += params?.text ?? '';
        // The whole text typed: the field takes its last character once more.
        if (value === 'abc') value += 'c';
        return Promise.resolve({});
      }
      const set = /e\.value=("(?:[^"\\]|\\.)*");/.exec(params?.expression ?? '');
      if (set?.[1] !== undefined) value = JSON.parse(set[1]) as string;
      return Promise.resolve({ result: { value: JSON.stringify(value) } });
    };
    const said = await typeWhenReady({ send } as unknown as CdpClient, 'abc', 30);
    expect(value).toBe('abc');
    expect(typed.join('')).toBe('abcabc');
    const long = 'the field differs from character 4: 4 characters for 3';
    expect(said).toBe(`set by script on try 3 (try 1: ${long}; try 2: ${long})`);
  });

  it('setFieldValue sets the focused field’s text, quotes and all, and sends the input event the app reads', () => {
    const events: string[] = [];
    const field = {
      value: 'old',
      dispatchEvent(event: { type: string; bubbles: boolean }): boolean {
        events.push(`${event.type} ${String(event.bubbles)} ${this.value}`);
        return true;
      },
    };
    class FakeEvent {
      readonly bubbles: boolean;
      constructor(
        readonly type: string,
        init: { bubbles: boolean },
      ) {
        this.bubbles = init.bubbles;
      }
    }
    const text = 'http://x/get.php?u="a"&p=\\b\'';
    const run = (active: unknown): unknown => runInNewContext(setFieldValue(text), { document: { activeElement: active }, Event: FakeEvent, JSON });
    expect(JSON.parse(run(field) as string)).toBe(text);
    expect(field.value).toBe(text);
    expect(events).toEqual([`input true ${text}`]);
    expect(JSON.parse(run(null) as string)).toBeNull();
    expect(JSON.parse(run({ checked: true }) as string)).toBeNull();
  });

  it('types a retry one character at a time once the field is empty, when fast typing lost one and a Backspace was lost too (PR #104)', async () => {
    let value = '';
    let last = 0;
    let backspacesLost = 0;
    /** Each time from empty, the field loses the character that comes fast after its fifth (it is still drawing). */
    let armed = true;
    const gaps: number[] = [];
    const typed: string[] = [];
    const send = (method: string, params?: { text?: string; key?: string; type?: string }): Promise<unknown> => {
      if (method === 'Input.dispatchKeyEvent') {
        if (params?.key === 'Backspace') {
          if (params.type !== 'rawKeyDown') return Promise.resolve({});
          typed.push('⌫');
          if (backspacesLost++ > 0) value = value.slice(0, -1);
          if (value === '') armed = true;
          return Promise.resolve({});
        }
        const now = Date.now();
        gaps.push(now - last);
        last = now;
        typed.push(params?.text ?? '');
        if (armed && value.length === 5 && gaps[gaps.length - 1]! < PACED_CHAR_MS / 2) armed = false;
        else value += params?.text ?? '';
        return Promise.resolve({});
      }
      if (method === 'Runtime.evaluate') return Promise.resolve({ result: { value: JSON.stringify(value) } });
      return Promise.resolve({});
    };
    expect(await typeWhenReady({ send } as unknown as CdpClient, '127.0.0.1', 50)).toBe(
      'typed one character at a time on try 2 (try 1: the field differs from character 6: 8 characters for 9)',
    );
    expect(value).toBe('127.0.0.1');
    // Fast: `127.0.0.1` lost its sixth; eight Backspaces, one lost; one more; then typed again, slowly.
    expect(typed.join('')).toBe(`127.0.0.1${'⌫'.repeat(8)}⌫127.0.0.1`);
    expect(Math.min(...gaps.slice(-8))).toBeGreaterThanOrEqual(PACED_CHAR_MS - 5);
  });

  it("names where the field's text first differs, by place and length only", () => {
    expect(valueDiff('abcdef', 'abcxef')).toBe(' (the field differs from character 4: 6 characters for 6)');
    expect(valueDiff('abcdef', 'abc')).toBe(' (the field differs from character 4: 3 characters for 6)');
    expect(valueDiff('abc', 'abcd')).toBe(' (the field differs from character 4: 4 characters for 3)');
    expect(valueDiff('abc', 'abc')).toBe('');
    expect(valueDiff(undefined, 'abc')).toBe('');
    expect(valueDiff('abc', null)).toBe('');
  });

  it('empties the field and types it all again when it lost a character it had shown (PR #103)', async () => {
    const field = fieldDropping(0, 1);
    await typeWhenReady(field.client, '127.0.0.1', 50);
    expect(field.value()).toBe('127.0.0.1');
    // `1` shown, lost as `2` came: `27.0.0.1`, emptied by eight Backspaces, then typed whole.
    expect(field.typed.join('')).toBe(`127.0.0.1${'⌫'.repeat(8)}127.0.0.1`);
  });

  it(`types ${TYPE_TRIES - 1} times when the field keeps losing a character, then sets the text by script`, async () => {
    const field = fieldDropping(0, 99);
    const said = await typeWhenReady(field.client, 'abc', 20);
    expect(field.typed.filter((char) => char === 'a')).toHaveLength(TYPE_TRIES - 1);
    expect(field.value()).toBe('abc');
    // This field keeps one character of each try by keys.
    const one = 'the field differs from character 1: 1 characters for 3';
    expect(said).toBe(`set by script on try ${TYPE_TRIES} (try 1: ${one}; try 2: ${one})`);
  });

  it("types nothing again when the focus isn't on a field", async () => {
    const typed: string[] = [];
    const client = {
      send: async (method: string, params?: { text?: string }) => {
        if (method === 'Input.dispatchKeyEvent') typed.push(params?.text ?? '');
        return method === 'Runtime.evaluate' ? { result: { value: 'null' } } : {};
      },
    } as unknown as CdpClient;
    await typeWhenReady(client, 'ab', 10);
    expect(typed.join('')).toBe('a'.repeat(FIRST_CHAR_TRIES) + 'b');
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

describe("the network route's walk (step 101d)", () => {
  const M3U = 'http://127.0.0.1:8080/get.php?username=lablo&password=lablo-test&type=m3u_plus&output=ts';
  const ROUTE = ANDROID_NET_ROUTE;
  // (This file's `URL` is the walk's page.)
  const WebUrl = globalThis.URL;
  const body = new TextEncoder().encode('#EXTM3U\n#EXTINF:-1,قناة\nhttp://p.test/1.ts\n');
  const ok: RouteSeen = { error: false, status: 200, finalUrl: M3U, bytes: body.length, hash: fnvHex(body) };

  /** Runs the page's expression as WebView would, with `fetch` given. */
  const inPage = async (request: RouteCase, fetchFn: (url: string, init: RequestInit) => Promise<Response>): Promise<RouteSeen> =>
    JSON.parse(await (runInNewContext(routeProbe(ROUTE, request), { fetch: fetchFn, JSON, Number, Math, Uint8Array, encodeURIComponent }) as Promise<string>)) as RouteSeen;

  it('hashes bytes as FNV-1a', () => {
    expect(fnvHex(new Uint8Array(0))).toBe('811c9dc5');
    expect(fnvHex(new TextEncoder().encode('a'))).toBe('e40c292c');
  });

  it('asks the list, the panel and the guide, a 304 refresh, and each fault an answer can meet, each once', () => {
    const cases = routeCases(M3U, '"abc"');
    expect(cases.slice(0, 4).map((c) => c.name)).toEqual(['the M3U list', 'the panel', 'the guide', 'a refresh of an unchanged list (304)']);
    expect(cases[3]).toEqual({ name: 'a refresh of an unchanged list (304)', url: M3U, headers: { 'If-None-Match': '"abc"' } });
    const panel = new WebUrl(cases[1]!.url);
    expect([panel.pathname, panel.searchParams.get('username'), panel.searchParams.get('password'), panel.searchParams.get('action')]).toEqual(['/player_api.php', 'lablo', 'lablo-test', 'get_live_categories']);
    expect(new WebUrl(cases[2]!.url).pathname).toBe('/xmltv.php');
    const faults = cases.map((c) => new WebUrl(c.url).searchParams.get('mock_fault')).filter((f) => f !== null);
    for (const fault of ['status:401', 'status:509', 'redirect:hops=3', 'redirect:status=301:relative=true', 'gzip', 'gzip:mode=raw', 'truncate:fraction=0.6', 'reset', 'slow-headers:delay_ms=1500']) expect(faults).toContain(fault);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    expect(routeCases(M3U, null).some((c) => c.headers !== undefined)).toBe(false);
  });

  it("reads an answer in the page as the data engine does: the provider's status from the route's header, the bytes whole", async () => {
    const asked: Array<[string, RequestInit]> = [];
    const seen = await inPage({ name: 'x', url: M3U, headers: { 'If-None-Match': '"abc"' } }, async (url, init) => {
      asked.push([url, init]);
      return new Response(body, { status: 200, headers: { 'X-Lablo-Status': '304', 'X-Lablo-Final-Url': 'http://cdn.test/list' } });
    });
    expect(seen).toEqual({ error: false, status: 304, finalUrl: 'http://cdn.test/list', bytes: body.length, hash: fnvHex(body) });
    expect(asked).toEqual([[ROUTE + encodeURIComponent(M3U), { headers: { 'If-None-Match': '"abc"' }, credentials: 'omit' }]]);
  });

  it("is no answer in the page when the route failed, the fetch failed or the body broke", async () => {
    const request: RouteCase = { name: 'x', url: M3U };
    expect(await inPage(request, async () => new Response('net-error: ConnectException', { status: 502, headers: { 'X-Lablo-Error': 'net' } }))).toEqual(NO_ANSWER);
    expect(await inPage(request, () => Promise.reject(new TypeError('Failed to fetch')))).toEqual(NO_ANSWER);
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(body);
        controller.error(new Error('ERR_CONTENT_LENGTH_MISMATCH'));
      },
    });
    expect(await inPage(request, async () => new Response(broken, { status: 200, headers: { 'X-Lablo-Status': '200' } }))).toEqual(NO_ANSWER);
  });

  it("reads the direct answer as a TV's fetch gets it", async () => {
    const answer = { status: 404, url: `${M3U}&mock_hop=done`, arrayBuffer: async () => body.buffer } as unknown as Response;
    expect(await directSeen({ name: 'x', url: M3U }, async () => answer)).toEqual({ error: false, status: 404, finalUrl: `${M3U}&mock_hop=done`, bytes: body.length, hash: fnvHex(body) });
    expect(await directSeen({ name: 'x', url: M3U }, () => Promise.reject(new TypeError('fetch failed')))).toEqual(NO_ANSWER);
    const cut = { status: 200, url: M3U, arrayBuffer: () => Promise.reject(new TypeError('terminated')) } as unknown as Response;
    expect(await directSeen({ name: 'x', url: M3U }, async () => cut)).toEqual(NO_ANSWER);
  });

  it('passes when both sides agree, and names the case and both answers when they differ', () => {
    expect(routeFailures([{ name: 'the list', direct: ok, routed: ok }, { name: 'reset', direct: NO_ANSWER, routed: NO_ANSWER }])).toEqual([]);
    // The same address, spelled apart.
    expect(routeFailures([{ name: 'the list', direct: ok, routed: { ...ok, finalUrl: M3U.replace('http:', 'HTTP:') } }])).toEqual([]);
    expect(routeFailures([{ name: 'a 304', direct: { ...ok, status: 304, bytes: 0, hash: '811c9dc5' }, routed: ok }])).toEqual([`the route, a 304: 200, ${body.length} bytes; a TV's fetch: 304, 0 bytes`]);
    expect(routeFailures([{ name: 'cut', direct: NO_ANSWER, routed: ok }])).toEqual([`the route, cut: 200, ${body.length} bytes; a TV's fetch: no answer`]);
    expect(routeFailures([{ name: 'bytes', direct: ok, routed: { ...ok, hash: '1' } }])).toHaveLength(1);
    expect(routeFailures([{ name: 'hops', direct: ok, routed: { ...ok, finalUrl: 'http://127.0.0.1:8080/other' } }])).toEqual([`the route, hops: ended at http://127.0.0.1:8080/other; a TV's fetch at ${M3U}`]);
  });

  it("knows setup's lists and guide came through the route, from the app's own process only", () => {
    const origin = 'http://127.0.0.1:8080';
    const line = (pid: number, path: string): string => `12-18 22:27:50.100 I/LabloNet( ${pid}): net GET ${origin}${path}?username=lablo&password=x`;
    const routed = [line(3665, '/player_api.php'), line(3665, '/xmltv.php')].join('\n');
    expect(setupRouteFailures(routed, 3665, origin)).toEqual([]);
    expect(setupRouteFailures(line(3665, '/get.php') + '\n' + line(3665, '/xmltv.php'), 3665, origin)).toEqual([]);
    // Fetched by the page itself: no line; or by an earlier run's process; or only the list.
    expect(setupRouteFailures('', 3665, origin)).toEqual(["setup's lists did not come through the network route", "setup's guide did not come through the network route"]);
    expect(setupRouteFailures(routed, 3501, origin)).toHaveLength(2);
    expect(setupRouteFailures(routed, 366, origin)).toHaveLength(2);
    expect(setupRouteFailures(line(3665, '/player_api.php'), 3665, origin)).toEqual(["setup's guide did not come through the network route"]);
    // Another host's requests don't count.
    expect(setupRouteFailures(routed.replace(/127\.0\.0\.1/g, '10.0.2.2'), 3665, origin)).toHaveLength(2);
  });

  it("asks each case directly and through the page's route, and counts a page that never answered as no answer", async () => {
    const expressions: string[] = [];
    const client = {
      send: async (method: string, params: { expression: string; awaitPromise: boolean; returnByValue: boolean }) => {
        expect([method, params.awaitPromise, params.returnByValue]).toEqual(['Runtime.evaluate', true, true]);
        expressions.push(params.expression);
        if (expressions.length === 2) throw new Error('Execution context was destroyed');
        return { result: { value: JSON.stringify(ok) } };
      },
    } as unknown as CdpClient;
    const cases = [
      { name: 'one', url: M3U },
      { name: 'two', url: withFault(M3U, 'reset') },
    ];
    const direct: string[] = [];
    const checks = await runRouteChecks(client, ROUTE, cases, async (request) => {
      direct.push(request.url);
      return ok;
    });
    expect(checks).toEqual([
      { name: 'one', direct: ok, routed: ok },
      { name: 'two', direct: ok, routed: NO_ANSWER },
    ]);
    expect(direct).toEqual([M3U, `${M3U}&mock_fault=reset`]);
    expect(expressions[1]).toContain(JSON.stringify(ROUTE));
  });
});

describe("the player's walk (step 101e)", () => {
  const PID = 4242;
  const OFF = { open: false, state: '', failure: '', playing: '', plays: 0 };

  /** Runs the page's probe against a document holding `player` (null: none), as WebView would. */
  const probe = (player: Record<string, string> | null): PlayerSeen =>
    JSON.parse(
      runInNewContext(PLAYER_PROBE, {
        JSON,
        Number,
        document: { querySelector: (selector: string) => (selector === '[data-testid=player]' && player !== null ? { getAttribute: (name: string) => player[name] ?? null } : null) },
      }) as string,
    ) as PlayerSeen;

  it("reads the full-screen player's state, failure, channel and plays from the page", () => {
    expect(probe(null)).toEqual(OFF);
    expect(probe({ 'data-state': 'failed', 'data-failure': 'PRV-HTTP-404', 'data-playing': '3', 'data-plays': '5' })).toEqual({ open: true, state: 'failed', failure: 'PRV-HTTP-404', playing: '3', plays: 5 });
    expect(probe({ 'data-state': 'playing' })).toEqual({ open: true, state: 'playing', failure: '', playing: '', plays: 0 });
  });

  it("sums the provider's open streams over its accounts, and refuses an answer that is no snapshot", () => {
    expect(openStreams({})).toBe(0);
    expect(openStreams({ lablo: 1, other: 2 })).toBe(3);
    expect(() => openStreams(null)).toThrow(/not an object/);
    expect(() => openStreams('1')).toThrow(/not an object/);
  });

  it("counts the shell's first frames in the app's own process only", () => {
    const log = [
      `12-19 01:02:03.456 I/LabloPlayer( ${PID}): load token=7 container=ts live=true`,
      `12-19 01:02:03.656 I/LabloPlayer( ${PID}): first frame token=7`,
      `12-19 01:02:04.000 I/LabloPlayer(  ${PID + 1}): first frame token=1`,
      `12-19 01:02:05.000 I/LabloPlayer(${PID}): first frame token=8`,
      `12-19 01:02:06.000 I/LabloNet( ${PID}): first frame token=9`,
    ].join('\n');
    expect(firstFrames(log, PID)).toBe(2);
    expect(firstFrames(log, PID + 1)).toBe(1);
    expect(firstFrames('', PID)).toBe(0);
  });

  /**
   * A page and a provider that behave as the app should: OK opens channel 1 full screen, DOWN zaps to
   * the next number, a digit tunes that channel; each load holds one stream at the provider and logs a
   * first frame, unless the scenario makes channel 3 answer 404. The page's `data-playing` is the
   * channel's place in the list, not its number (here number + 1, as on the emulator: the digit 3 played
   * place 4). The 404's stop closes the last stream a moment after the card shows, as on the device.
   * A digit for the channel already on tunes nothing. `leak` keeps the last stream open at a zap;
   * `framelessFrom` logs no first frame from that load on (1: none at all); `failOnSwitch` fails channel 3 at the scenario's switch
   * when it is the one on (its next request answers 404), with no new play.
   */
  function fakeApp(options: { leak?: boolean; framelessFrom?: number; keyError?: string; failOnSwitch?: boolean } = {}) {
    let loads = 0;
    let seen: PlayerSeen = OFF;
    let channel = 0;
    let frames = 0;
    let open = 0;
    let scenario: string | null = null;
    const keys: string[] = [];
    const scenarios: Array<string | null> = [];
    const shots: string[] = [];
    const fail = (plays: number): void => {
      seen = { open: true, state: 'failed', failure: 'PRV-HTTP-404', playing: '4', plays };
      setTimeout(() => {
        open = 0;
      }, 60);
    };
    const tune = (number: number): void => {
      if (number === channel && seen.open) return;
      channel = number;
      if (scenario === 'provider-errors' && number === 3) {
        fail(seen.plays + 1);
        return;
      }
      if (!options.leak) open = 0;
      open += 1;
      loads += 1;
      if (loads < (options.framelessFrom ?? Number.POSITIVE_INFINITY)) frames += 1;
      seen = { open: true, state: 'playing', failure: '', playing: String(number + 1), plays: seen.plays + 1 };
    };
    const client = {
      send: async (method: string, params: { type?: string; key?: string; expression?: string }) => {
        if (method === 'Input.dispatchKeyEvent') {
          if (params.type !== 'rawKeyDown') return {};
          const key = params.key ?? '';
          keys.push(key);
          if (options.keyError === key) throw new Error('the page went away');
          // A load takes a while, as on the device, so the sampler sees it.
          const next = key === 'Enter' ? 1 : key === 'ArrowDown' ? channel + 1 : /^\d$/.test(key) ? Number(key) : null;
          if (next !== null) setTimeout(() => tune(next), 30);
          return {};
        }
        expect(method).toBe('Runtime.evaluate');
        expect(params.expression).toBe(PLAYER_PROBE);
        return { result: { value: JSON.stringify(seen) } };
      },
    } as unknown as CdpClient;
    const io: PlayerIo = {
      connections: async () => open,
      firstFrames: () => frames,
      scenario: async (name) => {
        scenarios.push(name);
        scenario = name;
        if (options.failOnSwitch === true && name === 'provider-errors' && channel === 3) fail(seen.plays);
      },
      capture: () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
      save: (name) => shots.push(name),
    };
    return { client, io, keys, scenarios, shots };
  }

  const OPTIONS: PlayerOptions = { playTimeoutMs: 400, closeTimeoutMs: 200, sampleMs: 5, zaps: 3 };

  it('opens full screen, zaps three times, tunes the 404 channel, and switches the scenario off again', async () => {
    const app = fakeApp();
    const run = await runPlayerChecks(app.client, app.io, OPTIONS);
    expect(app.keys).toEqual(['Enter', 'ArrowDown', 'ArrowDown', 'ArrowDown', '3']);
    expect(app.scenarios).toEqual(['provider-errors', null]);
    expect(run.steps.map((step) => [step.met, step.seen?.playing, step.frames])).toEqual([
      [true, '2', 1],
      [true, '3', 2],
      [true, '4', 3],
      [true, '5', 4],
      [true, '4', 4],
    ]);
    expect(run.steps[4]?.seen?.failure).toBe('PRV-HTTP-404');
    expect([run.planned, run.mostOpen, run.openAfterFailure, run.error, run.screenshotError]).toEqual([5, 1, 0, null, null]);
    expect(run.samples).toBeGreaterThan(0);
    expect(app.shots).toEqual(['player', 'player-failed']);
    expect(playerFailures(run)).toEqual([]);
  });

  it('names a zap that left the last stream open at the provider', async () => {
    const app = fakeApp({ leak: true });
    const run = await runPlayerChecks(app.client, app.io, OPTIONS);
    expect(run.mostOpen).toBeGreaterThan(1);
    expect(playerFailures(run)).toContain(`the provider had ${run.mostOpen} of the app's streams open at once while the player zapped; a zap closes the last first`);
  });

  it('fails a load whose pictures never showed, though the page says it plays', async () => {
    const app = fakeApp({ framelessFrom: 1 });
    const run = await runPlayerChecks(app.client, app.io, OPTIONS);
    expect(app.keys).toEqual(['Enter']);
    expect(app.scenarios).toEqual([]);
    expect(playerFailures(run)).toEqual(['the player, "OK opens the channel in full screen" did not land: saw play 1 (list place 2) playing, 0 first frame(s) logged']);
  });

  it("fails a zap whose pictures never showed: each load needs a first frame of its own", async () => {
    const app = fakeApp({ framelessFrom: 2 });
    const run = await runPlayerChecks(app.client, app.io, OPTIONS);
    expect(app.keys).toEqual(['Enter', 'ArrowDown']);
    expect(playerFailures(run)).toEqual(['the player, "DOWN zaps (1 of 3)" did not land: saw play 2 (list place 3) playing, 1 first frame(s) logged']);
  });

  it("waits for the digit's own play: the card of the channel already on, failed at the switch, is not it", async () => {
    const app = fakeApp({ failOnSwitch: true });
    const run = await runPlayerChecks(app.client, app.io, { ...OPTIONS, zaps: 2 });
    expect(run.steps.map((step) => step.met)).toEqual([true, true, true, false]);
    expect(run.steps[3]?.seen).toEqual({ open: true, state: 'failed', failure: 'PRV-HTTP-404', playing: '4', plays: 3 });
    expect(app.scenarios).toEqual(['provider-errors', null]);
    expect(playerFailures(run)).toEqual(['the player, "the digit 3 tunes a channel that answers 404" did not land: saw play 3 (list place 4) failed (PRV-HTTP-404), 0 first frame(s) logged']);
  });

  it('switches the scenario off when the page went away at the digit, and reports why', async () => {
    const app = fakeApp({ keyError: '3' });
    const run = await runPlayerChecks(app.client, app.io, OPTIONS);
    expect(app.scenarios).toEqual(['provider-errors', null]);
    expect(run.error).toBe('the page went away');
    expect(playerFailures(run)).toEqual(["the player's walk stopped after 4 of 5 steps", "the player's walk: the page went away"]);
  });

  it('names an open stream after the error card, a count that saw nothing, an unread count and a lost screenshot', () => {
    const met = (label: string): PlayerStep => ({ label, met: true, seen: { open: true, state: 'playing', failure: '', playing: '1', plays: 1 }, frames: 1, ms: 1 });
    const base: PlayerRun = { steps: [met('a'), met('b')], planned: 2, mostOpen: 1, samples: 9, openAfterFailure: 0, screenshotError: null, error: null };
    expect(playerFailures(base)).toEqual([]);
    expect(playerFailures({ ...base, openAfterFailure: 1 })).toEqual(['the provider still had 1 stream(s) open after the error card']);
    expect(playerFailures({ ...base, mostOpen: 0 })).toEqual(['the provider never had a stream open while the player played: the count proves nothing']);
    expect(playerFailures({ ...base, samples: 0, mostOpen: 0 })).toEqual(["the mock's open streams were never read"]);
    expect(playerFailures({ ...base, screenshotError: 'screencap failed' })).toEqual(['a player screenshot failed: screencap failed']);
    expect(playerFailures({ ...base, steps: [{ ...met('a'), met: false, seen: null }] })).toEqual(['the player, "a" did not land: saw no page']);
    expect(playerFailures({ ...base, steps: [{ ...met('a'), met: false, seen: { ...OFF } }] })).toEqual(['the player, "a" did not land: saw no full-screen player']);
  });

  it("reads the provider's streams until stopped, keeping the most at once and skipping a sample the mock didn't answer", async () => {
    const answers = [1, 2, Number.NaN, 0];
    let at = 0;
    const sampler = sampleConnections(async () => {
      const next = answers[Math.min(at, answers.length - 1)]!;
      at += 1;
      if (Number.isNaN(next)) throw new Error('fetch failed');
      return next;
    }, 1);
    while (at < answers.length + 2) await new Promise((resolve) => setTimeout(resolve, 2));
    const sampled = await sampler.stop();
    expect(sampled.most).toBe(2);
    expect(sampled.samples).toBe(at - 1);
  });
});

describe("the shell player's walk (step 101f)", () => {
  const stats = (frames: number | null, over: Record<string, unknown> = {}): string =>
    JSON.stringify({ width: 960, height: 540, bitrate: null, droppedFrames: 0, decodedFrames: frames, decodedBytes: null, videoCodec: 'H264', audioCodec: 'AAC', audioChannels: 2, ...over });

  it('takes two readings of a playing channel as right only with a size, both codecs and frames that grew', () => {
    expect(statsWrong(stats(24), stats(75))).toBeNull();
    expect(statsWrong(null, stats(75))).toMatch(/no stats/);
    expect(statsWrong(stats(24), 'not json')).toMatch(/no stats/);
    expect(statsWrong(stats(24), stats(75, { width: 0 }))).toMatch(/no picture size/);
    expect(statsWrong(stats(24), stats(75, { height: 0 }))).toMatch(/no picture size/);
    expect(statsWrong(stats(24), stats(75, { videoCodec: '' }))).toMatch(/codec unnamed/);
    expect(statsWrong(stats(24), stats(75, { audioCodec: '' }))).toMatch(/codec unnamed/);
    expect(statsWrong(stats(75), stats(75))).toMatch(/did not grow \(75 → 75\)/);
    expect(statsWrong(stats(null), stats(75))).toMatch(/did not grow/);
    expect(statsWrong(stats(24), stats(null))).toMatch(/did not grow/);
  });

  it("reads the fits and counts the lines the shell logged, Windows' line ends and all", () => {
    const lines = ['12-19 01:02:03.456 I/LabloPlayer( 4224): fit cover\r', 'I/LabloPlayer( 4224): fit fill', 'I/LabloPlayer( 4224): mute true', 'I/LabloPlayer( 4224): fitted nothing', 'I/LabloPlayer( 4224): picture cues n=1\r', 'I/LabloPlayer( 4224): picture cues n=0'];
    expect(fitsLogged(lines)).toEqual(['cover', 'fill']);
    expect(linesWith(lines, 'picture cues n=1')).toBe(1);
    expect(linesWith(lines, 'stopped seq=')).toBe(0);
    expect(FIT_CYCLE).toEqual(['cover', 'fill', 'fill', 'contain']);
  });

  it("knows film 206's English SRT row from its picture rows", () => {
    expect(['Off', 'Arabic', 'English', 'English (PGS)', 'English (DVB)'].map((text) => [srtRow(text), pgsRow(text)])).toEqual([
      [false, false],
      [false, false],
      [true, false],
      [false, true],
      [false, false],
    ]);
  });

  it('fails on the first check missed, on a walk stopped short, and on an error', () => {
    const met = SHELL_PLAYER_CHECKS.map((label) => ({ label, met: true, detail: '', ms: 1 }));
    expect(shellPlayerFailures({ checks: met, planned: 6, error: null })).toEqual([]);
    expect(shellPlayerFailures({ checks: [met[0]!, { label: SHELL_PLAYER_CHECKS[1], met: false, detail: '1 stream(s) open', ms: 9 }], planned: 6, error: null })).toEqual([
      `the shell's player, "${SHELL_PLAYER_CHECKS[1]}": 1 stream(s) open`,
    ]);
    expect(shellPlayerFailures({ checks: met.slice(0, 2), planned: 6, error: null })).toEqual(["the shell player's walk stopped after 2 of 6 checks"]);
    expect(shellPlayerFailures({ checks: met.slice(0, 2), planned: 6, error: 'the page went away' })).toEqual([
      "the shell player's walk stopped after 2 of 6 checks",
      "the shell player's walk: the page went away",
    ]);
  });

  /**
   * An app that plays channel 2 on its digit (a first frame logged, one stream at the provider),
   * counts frames at each stats reading, closes its stream at HOME and opens it again at the launch;
   * Movies shows no film 206 (`tiles`). `frozen` stats never grow; `holds` keeps the stream at HOME.
   * With `film`, the third tile is film 206: it plays, its subtitle menu (Off, English, PGS) picks a
   * row on OK and shows its style rows under the English one only (`style`: under every row, or
   * none), the PGS row's pictures are logged, and the Picture button logs each fit.
   */
  /**
   * `stuck`: the subtitle key no longer closes the menu once "Off" is picked; `wall`: Right never moves past the subtitles button.
   * The audio menu (step 101g) shows five of its six rows from its top and logs FFmpeg's decoder for the last three;
   * `device`: the device's own decoder instead; `still`: the clock stands; `noMp2`: no MP2 row.
   */
  function fakeShellApp(
    options: { frozen?: boolean; holds?: boolean; tiles?: string[]; film?: boolean; style?: 'always' | 'never'; stuck?: boolean; wall?: boolean; device?: boolean; still?: boolean; noMp2?: boolean } = {},
  ) {
    let seen: PlayerSeen = { open: true, state: 'failed', failure: 'PRV-HTTP-404', playing: '4', plays: 5 };
    let focus = 'player/actions/1';
    let escapes = 0;
    let frames = 0;
    let open = 0;
    let menu = false;
    let picked = 0;
    let fits = 0;
    let audioMenu = false;
    let sound = 0;
    let top = 0;
    const started = Date.now();
    const rows = ['Off', 'English', 'English (PGS)'];
    const sounds = ['Arabic', 'English', 'Spanish', 'EnglishEnglish 5.1 (AC3)', 'EnglishEnglish 5.1 (E-AC3)', 'FrenchFrançais (MP2)'].slice(0, options.noMp2 === true ? 5 : 6);
    const codecs = ['AAC', 'AAC', 'AAC', 'AC3', 'EAC3', 'MP2'];
    const decoders = ['c2.android.aac.decoder', 'c2.android.aac.decoder', 'c2.android.aac.decoder', 'ffmpegLavc61.19.101-ac3', 'ffmpegLavc61.19.101-eac3', 'ffmpegLavc61.19.101-mp3'];
    const tiles = options.film === true ? ['Film A', 'Film B', `Film ${FILM_WORD}`] : (options.tiles ?? ['Film A', 'Film B', 'Film C']);
    const log: string[] = [];
    const keys: string[] = [];
    const at = (): number => Number(focus.split('/')[2]);
    const answers: Record<string, () => unknown> = {
      [PLAYER_PROBE]: () => seen,
      [FOCUS_PROBE]: () => focus,
      [STATS_PROBE]: () => stats((frames += options.frozen === true ? 0 : 25), { audioCodec: codecs[sound] }),
      [AUDIO_MENU_PROBE]: () => (audioMenu ? sounds.slice(top, top + 5).map((text, i) => ({ index: top + i, text, selected: top + i === sound })) : null),
      [POSITION_PROBE]: () => (options.still === true ? 4_000 : Date.now() - started),
      [TILES_PROBE]: () => tiles,
      [TEXT_MENU_PROBE]: () => (menu ? rows.map((text, i) => ({ text, selected: i === picked })) : null),
      [STYLE_PROBE]: () => menu && (options.style === 'always' || (options.style !== 'never' && srtRow(rows[picked]!))),
      [CUES_PROBE]: () => (srtRow(rows[picked]!) ? ['English, line one'] : []),
      [PICTURE_BUTTON_PROBE]: () => focus === 'player/actions/2',
    };
    /** OK: a menu row is picked, the Picture button gives a fit, the film plays, or the focus moves on. */
    const ok = (): void => {
      if (menu) {
        picked = at();
        if (pgsRow(rows[picked]!)) log.push('I/LabloPlayer( 7): picture cues n=1');
      } else if (audioMenu) {
        sound = at();
        log.push(`I/LabloPlayer( 7): audio decoder ${options.device === true && sound > 2 ? 'c2.android.ac3.decoder' : decoders[sound]!}`);
      } else if (focus === 'player/actions/2') log.push(`I/LabloPlayer( 7): fit ${FIT_CYCLE[fits++ % FIT_CYCLE.length]!}`);
      else if (focus === 'movie/actions/0') {
        seen = { open: true, state: 'playing', failure: '', playing: '', plays: seen.plays + 1 };
        focus = 'player/actions/1';
      } else if (focus === 'live/header/1') focus = 'movies/grid/0';
      else if (focus.startsWith('movies/grid/')) focus = 'movie/actions/0';
    };
    const client = {
      send: async (method: string, params: { type?: string; key?: string; expression?: string }) => {
        if (method === 'Input.dispatchKeyEvent') {
          if (params.type !== 'rawKeyDown') return {};
          const key = params.key ?? '';
          keys.push(key);
          if (key === '2')
            setTimeout(() => {
              seen = { open: true, state: 'playing', failure: '', playing: '2', plays: seen.plays + 1 };
              log.push('I/LabloPlayer( 7): first frame token=6');
              open = 1;
            }, 30);
          if (key === 'Escape' && ++escapes >= 2) focus = 'live/list/0';
          if (key === 'ArrowUp' && focus.startsWith('live/')) focus = 'live/header/1';
          if (key === 'ArrowRight' && (focus.startsWith('movies/grid/') || (focus === 'player/actions/1' && options.wall !== true))) focus = focus.replace(/\d+$/, String(at() + 1));
          if (menu && (key === 'ArrowDown' || key === 'ArrowUp')) focus = `tracks/text/${at() + (key === 'ArrowDown' ? 1 : -1)}`;
          if (audioMenu && (key === 'ArrowDown' || key === 'ArrowUp')) {
            const to = Math.max(0, Math.min(sounds.length - 1, at() + (key === 'ArrowDown' ? 1 : -1)));
            top = Math.max(0, Math.min(top, to), to - 4);
            focus = `tracks/audio/${to}`;
          }
          if (key === 'MediaAudioTrack') {
            audioMenu = !audioMenu;
            top = Math.max(0, sound - 4);
            focus = audioMenu ? `tracks/audio/${sound}` : 'player/actions/1';
          }
          if (key === 'ClosedCaptionToggle' && !(menu && options.stuck === true && picked === 0)) {
            menu = !menu;
            focus = menu ? `tracks/text/${picked}` : 'player/actions/1';
          }
          // Movies opens on OK, and a tile's page on OK, whatever the tile.
          if (key === 'Enter') ok();
          return {};
        }
        const answer = answers[params.expression ?? ''];
        expect(answer, params.expression).toBeDefined();
        return { result: { value: JSON.stringify(answer!()) } };
      },
    } as unknown as CdpClient;
    const io: ShellPlayerIo = {
      connections: async () => open,
      playerLog: () => [...log],
      home: () => {
        log.push('I/LabloPlayer( 7): stopped seq=9 open=0');
        if (options.holds !== true) open = 0;
      },
      launch: () => {
        setTimeout(() => {
          log.push('I/LabloPlayer( 7): first frame token=6');
          open = 1;
        }, 30);
      },
      capture: () => Buffer.alloc(0),
      save: () => undefined,
    };
    return { client, io, keys };
  }

  it("plays channel 2 with moving stats, closes it at HOME and opens it again, and says so when film 206 isn't in Movies", async () => {
    const app = fakeShellApp();
    const run = await runShellPlayerChecks(app.client, app.io, { timeoutMs: 300 });
    expect(run.checks.map((check) => [check.label, check.met])).toEqual([
      [SHELL_PLAYER_CHECKS[0], true],
      [SHELL_PLAYER_CHECKS[1], true],
      [SHELL_PLAYER_CHECKS[2], true],
      [SHELL_PLAYER_CHECKS[3], false],
    ]);
    expect(run.checks[3]!.detail).toMatch(/^film 206 did not play: the header live\/header\/1, the tiles \["Film A","Film B","Film C"\], on movies\/grid\/2, then movie\/actions\/0/);
    expect(run.error).toBeNull();
    expect(app.keys.slice(0, 4)).toEqual(['2', 'Escape', 'Escape', 'ArrowUp']);
    expect(shellPlayerFailures(run)).toHaveLength(1);
  });

  it('stops at stats that never move, and at a stream the provider still holds after HOME', async () => {
    const still = fakeShellApp({ frozen: true });
    const frozen = await runShellPlayerChecks(still.client, still.io, { timeoutMs: 300 });
    expect(frozen.checks.map((check) => [check.met, check.detail])).toEqual([[false, 'the frames shown did not grow (0 → 0)']]);
    const holding = fakeShellApp({ holds: true });
    const held = await runShellPlayerChecks(holding.client, holding.io, { timeoutMs: 300 });
    expect(held.checks.map((check) => [check.met, check.detail])).toEqual([
      [true, ''],
      [false, '1 stop(s) logged, 1 stream(s) open at the provider'],
    ]);
  });

  it("plays film 206: its SRT's cues with the menu's style rows, its PGS drawn by the shell with none, its AC3, E-AC3 and MP2 through FFmpeg, then each fit (steps 101f2, 101g)", async () => {
    const app = fakeShellApp({ film: true });
    const run = await runShellPlayerChecks(app.client, app.io, { timeoutMs: 300, soundMs: 200 });
    expect(run.error).toBeNull();
    expect(run.checks.map((check) => [check.label, check.met, check.detail])).toEqual(SHELL_PLAYER_CHECKS.map((label) => [label, true, '']));
    expect(shellPlayerFailures(run)).toEqual([]);
    // Subtitles off again at the end (the menu's first row), and Fit again after the four presses.
    expect(app.keys.filter((key) => key === 'ClosedCaptionToggle')).toHaveLength(6);
    // The audio menu opened and closed for each sound; MP2, below the five rows shown, by Down.
    expect(app.keys.filter((key) => key === 'MediaAudioTrack')).toHaveLength(6);
    expect(app.keys.slice(-4)).toEqual(['Enter', 'Enter', 'Enter', 'Enter']);
  }, 20_000);

  it("fails the sound check on the device's own decoder, a clock that stands, and a film with no MP2 row (step 101g)", async () => {
    const device = fakeShellApp({ film: true, device: true });
    const own = await runShellPlayerChecks(device.client, device.io, { timeoutMs: 300, soundMs: 200 });
    expect(own.checks.slice(5).map((check) => [check.met, check.detail])).toEqual([[false, 'AC3: no FFmpeg decoder logged (c2.android.ac3.decoder)']]);
    const standing = fakeShellApp({ film: true, still: true });
    const still = await runShellPlayerChecks(standing.client, standing.io, { timeoutMs: 300, soundMs: 200 });
    expect(still.checks.slice(5).map((check) => [check.met, check.detail])).toEqual([[false, 'AC3: the clock went from 4000 to 4000 ms in 200 ms']]);
    const short = fakeShellApp({ film: true, noMp2: true });
    const noMp2 = await runShellPlayerChecks(short.client, short.io, { timeoutMs: 300, soundMs: 200 });
    expect(noMp2.checks.slice(5).map((check) => [check.met, check.detail])).toEqual([
      [false, 'MP2: no such row in the audio menu (Arabic, English, Spanish, EnglishEnglish 5.1 (AC3), EnglishEnglish 5.1 (E-AC3))'],
    ]);
  }, 40_000);

  it('reads the decoders logged, names FFmpeg by its codec, and says why a sound did not play', () => {
    const [ac3, eac3, mp2] = FFMPEG_SOUNDS;
    expect(decodersLogged(['I/LabloPlayer( 7): audio decoder ffmpegLavc61.19.101-eac3', 'I/LabloPlayer( 7): fit cover', ' I/LabloPlayer( 7): audio decoder c2.android.aac.decoder '])).toEqual(['ffmpegLavc61.19.101-eac3', 'c2.android.aac.decoder']);
    expect(ffmpegFor('ffmpegLavc61.19.101-ac3', ac3)).toBe(true);
    expect(ffmpegFor('ffmpegLavc61.19.101-eac3', ac3)).toBe(false);
    expect(ffmpegFor('ffmpegLavc61.19.101-eac3', eac3)).toBe(true);
    expect(ffmpegFor('ffmpegLavc61.19.101-mp3', mp2)).toBe(true);
    expect(ffmpegFor('c2.android.mp3.decoder', mp2)).toBe(false);
    expect(ffmpegFor('OMX.vendor.audio-ac3', ac3)).toBe(false);
    expect(statsAudio(stats(1, { audioCodec: 'EAC3' }))).toBe('EAC3');
    expect(statsAudio('not json')).toBe('');
    expect(statsAudio(null)).toBe('');
    const playing: PlayerSeen = { open: true, state: 'playing', failure: '', playing: '', plays: 1 };
    const heard = { decoders: ['c2.android.aac.decoder', 'ffmpegLavc61.19.101-ac3'], audioCodec: 'AC3', fromMs: 1_000, toMs: 2_001, player: playing };
    expect(soundWrong(ac3, heard)).toBeNull();
    expect(soundWrong(ac3, { ...heard, toMs: 1_999 })).toBe('AC3: the clock went from 1000 to 1999 ms in 2000 ms');
    expect(soundWrong(ac3, { ...heard, fromMs: null })).toBe('AC3: the clock went from null to 2001 ms in 2000 ms');
    expect(soundWrong(ac3, { ...heard, audioCodec: 'AAC' })).toBe('AC3: the stats name the sound "AAC"');
    expect(soundWrong(ac3, { ...heard, decoders: [] })).toBe('AC3: no FFmpeg decoder logged (none)');
    expect(soundWrong(ac3, { ...heard, player: { ...playing, state: 'failed', failure: 'PLY-DECODE' } })).toBe(
      'AC3: the page shows {"open":true,"state":"failed","failure":"PLY-DECODE","playing":"","plays":1}',
    );
    expect(soundWrong(eac3, heard, 400)).toBe('EAC3: no FFmpeg decoder logged (c2.android.aac.decoder, ffmpegLavc61.19.101-ac3)');
  });

  it('fails the SRT check when the menu shows no style rows for it, and the PGS check when it keeps them', async () => {
    const plain = fakeShellApp({ film: true, style: 'never' });
    const never = await runShellPlayerChecks(plain.client, plain.io, { timeoutMs: 300 });
    expect(never.checks.slice(3).map((check) => [check.met, check.detail])).toEqual([[false, 'the menu showed no style rows under row 1']]);
    const styled = fakeShellApp({ film: true, style: 'always' });
    const always = await runShellPlayerChecks(styled.client, styled.io, { timeoutMs: 300 });
    expect(always.checks.slice(3).map((check) => [check.met, check.detail])).toEqual([
      [true, ''],
      [false, 'the menu still showed its style rows under row 2'],
    ]);
  }, 20_000);

  it('fails the PGS check when the subtitle key leaves the menu open, and the fit check, with no OK pressed, when the Picture button never has the focus (PR #105)', async () => {
    const open = fakeShellApp({ film: true, stuck: true });
    const stuck = await runShellPlayerChecks(open.client, open.io, { timeoutMs: 300 });
    expect(stuck.checks.slice(3).map((check) => [check.met, check.detail])).toEqual([
      [true, ''],
      [false, 'the subtitle key did not close the menu after row 0 (focus tracks/text/0)'],
    ]);
    const walled = fakeShellApp({ film: true, wall: true });
    const wall = await runShellPlayerChecks(walled.client, walled.io, { timeoutMs: 300, soundMs: 200 });
    const trail = Array<string>(10).fill('player/actions/1').join(' → ');
    expect(wall.checks.slice(4).map((check) => [check.met, check.detail])).toEqual([
      [true, ''],
      [true, ''],
      [false, `the Picture button never had the focus (focus ${trail} → player/actions/1)`],
    ]);
    // Ten presses toward the button, then none of the four OKs.
    expect(walled.keys.slice(-10)).toEqual(Array<string>(10).fill('ArrowRight'));
  }, 20_000);
});
