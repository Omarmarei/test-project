import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANDROID_NET_ROUTE } from '../../../tv-defines.config';
import type { AndroidRun, RouteCase, RouteSeen } from './android-walk';
import {
  ANDROID_ENGINE_MAJOR,
  FIRST_CHAR_TRIES,
  LAST_STEP,
  NO_ANSWER,
  androidWalkSteps,
  appUrl,
  devtoolsRefused,
  devtoolsSocket,
  directSeen,
  evaluateAndroidRun,
  fnvHex,
  forwardedPort,
  isPng,
  pidOf,
  routeCases,
  routeFailures,
  routeProbe,
  runRouteChecks,
  setupRouteFailures,
  typeWhenReady,
  typedLink,
  walkErrors,
  withFault,
  WALK_PAGE,
} from './android-walk';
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
