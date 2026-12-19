import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { PageBox, PhoneDevice, TouchIo } from './android-touch';
import { FILE_NAME, NAMED_PROBE, fileSteps, phoneSteps, phoneTouch, pickerTap, screenPoint, tapProbe, uiNodes, webViewBounds } from './android-touch';
import type { AndroidWalkOptions } from './android-walk';
import { LAST_STEP, androidWalkSteps, appUrl, evaluateAndroidRun, runAndroidSteps, WALK_PAGE } from './android-walk';
import type { CdpClient } from './cdp';
import type { WalkStep } from './onboarding';
import { KEY } from './onboarding';

const LINK = '127.0.0.1:8080/get.php?username=u&password=p&type=m3u_plus';
const tvSteps = (): WalkStep[] => androidWalkSteps(LINK, true);

/** A dump as DocumentsUI and the app's activity write it (`uiautomator dump`), cut to the nodes that matter. */
const dump = (...nodes: string[]): string => `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="1">${nodes.join('')}</hierarchy>`;
const node = (attrs: { text?: string; desc?: string; cls?: string; bounds: string }): string =>
  `<node index="0" text="${attrs.text ?? ''}" resource-id="" class="${attrs.cls ?? 'android.widget.TextView'}" package="p" content-desc="${attrs.desc ?? ''}" checkable="false" bounds="${attrs.bounds}" />`;

describe("the phone's walk by taps (step 103a3c)", () => {
  it("taps each of setup's boxes where a TV presses a key, and leaves out the steps that only move a remote's focus", () => {
    const steps = phoneSteps(tvSteps());
    expect(steps.map((step) => [step.id, step.tap ?? step.type ?? (step.keys ?? []).map((key) => key.key).join(' ')])).toEqual([
      ['start', ''],
      ['language', 'language-en'],
      ['agree', 'agree-agree'],
      ['new-here', 'used-new'],
      ['trial', 'action-0'],
      ['backup-on', 'choice-backup'],
      ['choices', 'action-0'],
      ['source', 'type-m3u'],
      ['open-field', 'field-playlist'],
      ['type', `${LINK}x`],
      ['backspace', 'Backspace'],
      ['end-edit', 'onboarding-title'],
      ['add', 'action-0'],
      ['who-intro', 'action-0'],
      ['start-watching', 'Enter'],
    ]);
    // A tap is a tap, not a key as well; the screens each step lands on are the TV's.
    for (const step of steps.filter((each) => each.tap !== undefined)) expect(step.keys).toBeUndefined();
    const onTv = new Map(tvSteps().map((step) => [step.id, step]));
    for (const step of steps.filter((each) => each.id !== 'end-edit')) expect(step.expect).toEqual(onTv.get(step.id)?.expect);
    // Off the field by a tap, the focus on no row: the edit over, the link kept.
    const offField = steps.find((step) => step.id === 'end-edit');
    expect(offField).toMatchObject({ shot: 'form', layout: 'form' });
    expect(offField?.expect).toEqual({ screen: 'form', editing: '', active: 'BODY', value: LINK });
    expect(steps.find((step) => step.id === 'add')).toMatchObject({ label: 'a tap on "Add source"', shot: 'done', wait: 'load' });
    expect(steps[steps.length - 1]?.id).toBe(LAST_STEP);
  });

  it('refuses a TV step it has no tap for, so a step added to the TV walk is given one', () => {
    const odd: WalkStep = { id: 'relaunch', label: 'the relaunch', keys: [KEY.enter], expect: {}, wait: 'boot' };
    expect(() => phoneSteps([...tvSteps(), odd])).toThrow('the phone\'s walk has no tap for the TV\'s step "relaunch"');
  });

  it('walks a second setup to the source list, then picks the file in the system picker, to the done screen', () => {
    const steps = fileSteps(tvSteps());
    expect(steps.map((step) => step.id)).toEqual(['start', 'language', 'agree', 'new-here', 'trial', 'backup-on', 'choices', 'pick-file']);
    expect(steps[steps.length - 1]).toMatchObject({ tap: 'type-file', pick: true, expect: { screen: 'done', zone: 'actions', index: 0 }, shot: 'file-done', wait: 'load' });
  });

  it("holds the file walk's done screen to the mock's counts", () => {
    const steps = fileSteps(tvSteps()).map((step) => ({ id: step.id, label: step.label, expect: step.expect, layout: null, met: true, state: null, ms: 1 }));
    const done = (live: number) => ({ ...steps[steps.length - 1]!, state: { counts: [live, 100, 6], userAgent: 'Mozilla/5.0 (Linux; Android 16; wv) Chrome/138.0.0.0 Mobile Safari/537.36' } as never });
    const run = (live: number) => ({ url: 'u', steps: [...steps.slice(0, -1), done(live)], planned: steps.length, exceptions: [], screenshots: [], screenshotError: null, touchError: null, durationMs: 1 });
    expect(evaluateAndroidRun(run(40), { live: 40, items: 160 }, 36, false)).toEqual([]);
    expect(evaluateAndroidRun(run(39), { live: 40, items: 160 }, 36, false)).toEqual(['the done screen counts 39 live channels, the mock lists 40']);
  });
});

describe("the device's screen (uiautomator) and the page's boxes", () => {
  it("reads a dump's nodes, their words unescaped, and finds the app's WebView", () => {
    const xml = dump(
      node({ cls: 'android.widget.FrameLayout', bounds: '[0,0][2400,1080]' }),
      node({ cls: 'android.webkit.WebView', bounds: '[0,0][10,10]' }),
      node({ cls: 'android.webkit.WebView', bounds: '[132,0][2268,1080]' }),
      node({ text: 'Tom &amp; Jerry &quot;1&quot;', bounds: '[1,2][3,4]' }),
      '<node text="no bounds" class="x" />',
    );
    expect(uiNodes(xml).map((each) => each.text)).toEqual(['', '', '', 'Tom & Jerry "1"']);
    expect(webViewBounds(xml)).toEqual({ left: 132, top: 0, right: 2268, bottom: 1080 });
    expect(webViewBounds(dump(node({ bounds: '[0,0][9,9]' })))).toBeNull();
    expect(webViewBounds('')).toBeNull();
  });

  it("puts a page's box on the device's screen: scaled to the WebView's width, from its corner", () => {
    const box: PageBox = { x: 100, y: 50, width: 800, height: 400, dpr: 2.625 };
    expect(screenPoint(box, { left: 132, top: 0, right: 2268, bottom: 1080 })).toEqual([132 + 267, 134]);
    // No WebView in the dump: the page from the screen's corner at its pixel ratio.
    expect(screenPoint(box, null)).toEqual([263, 131]);
  });

  it('reads a box by its test id, scrolled into the page first', () => {
    const scrolled: unknown[] = [];
    const el = {
      scrollIntoView: (options: unknown) => scrolled.push(options),
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 48 }),
    };
    const seen: string[] = [];
    const document = { querySelector: (selector: string) => (seen.push(selector), selector === '[data-testid="action-0"]' ? el : null) };
    const window = { innerWidth: 915, innerHeight: 412, devicePixelRatio: 2.625 };
    const read = (id: string) => JSON.parse(runInNewContext(tapProbe(id), { document, window }) as string) as unknown;
    expect(read('action-0')).toEqual({ x: 60, y: 44, width: 915, height: 412, dpr: 2.625 });
    expect(scrolled).toEqual([{ block: 'nearest', inline: 'nearest' }]);
    expect(read('type-file')).toBeNull();
    expect(seen).toEqual(['[data-testid="action-0"]', '[data-testid="type-file"]']);
    // A box with no size (not drawn) is no box to tap.
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
    expect(read('action-0')).toBeNull();
  });

  it("knows the file's name on the done screen", () => {
    const named = (text: string) => JSON.parse(runInNewContext(NAMED_PROBE, { document: { body: { textContent: text } } }) as string) as unknown;
    expect(named('Added lablo-walk 40 channels')).toBe(true);
    expect(named('Added Home list')).toBe(false);
  });

  it("picks the file in the system's picker: the file when listed, else Downloads, else the menu of roots", () => {
    const roots = node({ desc: 'Show roots', cls: 'android.widget.ImageButton', bounds: '[0,60][120,180]' });
    const downloads = node({ text: 'Downloads', bounds: '[40,400][440,460]' });
    const file = node({ text: FILE_NAME, bounds: '[600,300][1000,340]' });
    expect(pickerTap(dump(roots), FILE_NAME)).toEqual({ what: 'roots', at: [60, 120] });
    expect(pickerTap(dump(roots, downloads), FILE_NAME)).toEqual({ what: 'downloads', at: [240, 430] });
    expect(pickerTap(dump(roots, downloads, file), FILE_NAME)).toEqual({ what: 'file', at: [800, 320] });
    // Another file, or one with no size, is not it.
    expect(pickerTap(dump(node({ text: `${FILE_NAME}.bak`, bounds: '[0,0][9,9]' }), node({ text: FILE_NAME, bounds: '[5,5][5,9]' })), FILE_NAME)).toBeNull();
  });
});

/** A device that records its taps, showing `screens` one after another at each dump. */
function fakeDevice(screens: string[]): PhoneDevice & { taps: Array<[number, number]> } {
  const taps: Array<[number, number]> = [];
  let at = 0;
  return {
    taps,
    dump: () => screens[Math.min(at++, screens.length - 1)] ?? '',
    tapAt: (x, y) => void taps.push([x, y]),
  };
}

/** A page whose every probe answers `value` (as JSON), listening to nothing. */
const pageAnswering = (value: unknown): CdpClient =>
  ({ send: () => Promise.resolve({ result: { value: JSON.stringify(value) } }), on: () => undefined, off: () => undefined }) as unknown as CdpClient;

const QUICK = { settleMs: 0, roundMs: 0, rounds: 4 };

describe("the phone's touch on the device", () => {
  it("taps a box at its place on the device's screen", async () => {
    const view = node({ cls: 'android.webkit.WebView', bounds: '[0,0][1830,824]' });
    const device = fakeDevice([dump(view)]);
    const touch = phoneTouch(pageAnswering({ x: 100, y: 200, width: 915, height: 412, dpr: 2 }), device, QUICK);
    await touch.tap('action-0');
    expect(device.taps).toEqual([[200, 400]]);
    expect(touch.log).toEqual(['action-0: (100, 200) of 915x412 CSS px at (200, 400) on the screen']);
    await expect(phoneTouch(pageAnswering(null), device, QUICK).tap('type-file')).rejects.toThrow('no box [data-testid=type-file] to tap on the page');
  });

  it('opens the roots, then Downloads, then taps the file', async () => {
    const roots = node({ desc: 'Show roots', bounds: '[0,0][100,100]' });
    const downloads = node({ text: 'Downloads', bounds: '[0,200][100,300]' });
    const file = node({ text: FILE_NAME, bounds: '[400,400][600,500]' });
    const device = fakeDevice(['', dump(roots), dump(roots, downloads), dump(downloads, file), dump(file)]);
    const touch = phoneTouch(pageAnswering(null), device, { ...QUICK, rounds: 8 });
    await touch.pick();
    expect(device.taps).toEqual([[50, 50], [50, 250], [500, 450]]);
    expect(touch.log).toEqual(['picker: roots at (50, 50)', 'picker: downloads at (50, 250)', 'picker: file at (500, 450)']);
  });

  it('gives up on a picker that never lists the file, naming what it showed', async () => {
    const device = fakeDevice([dump(node({ text: 'Recent', bounds: '[0,0][9,9]' }), node({ text: 'No items', bounds: '[0,9][9,19]' }))]);
    await expect(phoneTouch(pageAnswering(null), device, QUICK).pick()).rejects.toThrow(`the file picker never listed ${FILE_NAME} (last seen: Recent | No items)`);
    expect(device.taps).toEqual([]);
  });
});

describe("the walk's taps", () => {
  const options = (touch: TouchIo | null): AndroidWalkOptions => ({
    bootTimeoutMs: 50,
    keyTimeoutMs: 50,
    loadTimeoutMs: 50,
    liveTimeoutMs: 50,
    tv: false,
    touch,
    screenshot: null,
    capture: () => Buffer.alloc(0),
    save: () => undefined,
  });
  const step = phoneSteps(tvSteps()).find((each) => each.id === 'language')!;

  it('taps before it waits for the step to land', async () => {
    const tapped: string[] = [];
    const touch: TouchIo = { log: [], tap: (id) => (tapped.push(id), Promise.resolve()), pick: () => Promise.resolve() };
    const run = await runAndroidSteps(pageAnswering(null), appUrl(WALK_PAGE), [step], options(touch));
    expect(tapped).toEqual(['language-en']);
    expect(run.touchError).toBeNull();
    expect(run.steps.map((each) => each.met)).toEqual([false]);
  });

  it('stops at a tap that could not be made, and says why', async () => {
    const touch: TouchIo = { log: [], tap: () => Promise.reject(new Error('no box [data-testid=language-en] to tap on the page')), pick: () => Promise.resolve() };
    const run = await runAndroidSteps(pageAnswering(null), appUrl(WALK_PAGE), [step, step], options(touch));
    expect(run.touchError).toBe('a tap on English: no box [data-testid=language-en] to tap on the page');
    expect(run.steps).toHaveLength(1);
    const none = await runAndroidSteps(pageAnswering(null), appUrl(WALK_PAGE), [step], options(null));
    expect(none.touchError).toBe("a tap on English: the walk has no phone's touch");
  });
});
