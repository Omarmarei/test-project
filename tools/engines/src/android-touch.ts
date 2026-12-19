/**
 * The phone's walk of setup by taps (RELAY step 103a3c): on CI's API 36 phone the emulator walk
 * taps the page's boxes as a person does (`adb shell input tap` at a box's middle, on the device's
 * own screen), where a TV's walk presses the remote's keys. The steps are the TV's, each key step
 * that has a box swapped for a tap on it and the steps that only move a remote's focus left out
 * (`phoneSteps`). The link is still typed into the field over DevTools (android-walk.ts,
 * `typeWhenReady`), and the field's edit ends with a tap off it, on the screen's title. (Not with
 * the device's Enter: a touch screen spends its first key on leaving touch mode, leg 687.)
 *
 * Then a second setup from a cleared app (`fileSteps`): to the source list by taps, a tap on "M3U
 * file on this device", and in the system's file picker (DocumentsUI, driven by `uiautomator dump`
 * and taps: `pickerTap`) the playlist the walk pushed to the phone's Downloads, to the done screen
 * with the mock's channels (103a2b's emulator check).
 *
 * The pure parts are unit-tested (android-touch.test.ts); `tools/engines/android-walk.ts` runs it.
 */
import type { CdpClient } from './cdp';
import type { StepId, WalkStep } from './onboarding';
import { delay, readProbe } from './scenario';

/** A step of the phone's walk: a TV's step, with a tap or the file picker. */
export interface TouchStep extends WalkStep {
  /** A tap on the page's box with this `data-testid`, at its middle on the device's screen. */
  readonly tap?: string;
  /** The tap opens the system's file picker: the walk picks `FILE_NAME` in it. */
  readonly pick?: boolean;
}

/** The playlist file the walk pushes to the phone's Downloads, and the name the done screen shows for it. */
export const FILE_NAME = 'lablo-walk.m3u';
export const FILE_SOURCE_NAME = 'lablo-walk';
export const DOWNLOADS = '/sdcard/Download';

/** The TV's steps that only move a remote's focus: a tap goes straight to the box. */
const FOCUS_ONLY: ReadonlySet<StepId> = new Set<StepId>(['to-agree', 'trial-other', 'trial-back', 'source-m3u', 'to-add']);

/** The box each of setup's key steps presses, and what the step says it does. */
const TAPS: Partial<Record<StepId, { readonly tap: string; readonly label: string }>> = {
  language: { tap: 'language-en', label: 'a tap on English' },
  agree: { tap: 'agree-agree', label: 'a tap on "I agree"' },
  'new-here': { tap: 'used-new', label: 'a tap on "New here"' },
  trial: { tap: 'action-0', label: 'a tap on "Start the trial"' },
  'backup-on': { tap: 'choice-backup', label: 'a tap on the backup' },
  choices: { tap: 'action-0', label: 'a tap on "Continue"' },
  source: { tap: 'type-m3u', label: 'a tap on the M3U link' },
  'open-field': { tap: 'field-playlist', label: 'a tap on the playlist field' },
  add: { tap: 'action-0', label: 'a tap on "Add source"' },
  'who-intro': { tap: 'action-0', label: 'a tap on "Start watching"' },
};

/** The steps that stay as they are: the start, the typing and the key the field's text is edited with. */
const KEPT: ReadonlySet<StepId> = new Set<StepId>(['start', 'type', 'backspace', 'start-watching']);

/**
 * The TV's walk (`androidWalkSteps`) by taps: every step with a box becomes a tap on it, the
 * focus-only steps go, and the field's edit ends with a tap on the title, which leaves the focus
 * on no row (a TV's OK moves it to the next field). The intro's "Start
 * watching" stays a key (the walk taps to the done screen and its "Start watching"; the intro, a
 * TV's screen, comes in a later step). A TV step this does not know is an error, so a step added to
 * the TV's walk is given its tap here.
 */
export function phoneSteps(tvSteps: readonly WalkStep[]): TouchStep[] {
  const steps: TouchStep[] = [];
  for (const step of tvSteps) {
    if (FOCUS_ONLY.has(step.id)) continue;
    const { keys: _keys, ...rest } = step;
    const tap = TAPS[step.id];
    if (tap !== undefined) steps.push({ ...rest, label: tap.label, tap: tap.tap });
    else if (step.id === 'end-edit') {
      const { zone: _zone, index: _index, ...off } = step.expect;
      steps.push({ ...rest, label: 'a tap on the title, off the field', tap: 'onboarding-title', expect: off });
    }
    else if (KEPT.has(step.id)) steps.push(step);
    else throw new Error(`the phone's walk has no tap for the TV's step "${step.id}"`);
  }
  return steps;
}

/**
 * The file walk (103a2b's check): the phone's steps to the source list, then a tap on the file row
 * and the file picked in the system's picker, to the done screen.
 */
export function fileSteps(tvSteps: readonly WalkStep[]): TouchStep[] {
  const phone = phoneSteps(tvSteps);
  const toSources = phone.findIndex((step) => step.id === 'choices');
  if (toSources === -1) throw new Error('the phone\'s walk has no "choices" step any more');
  return [
    ...phone.slice(0, toSources + 1),
    {
      id: 'pick-file',
      label: `a tap on "M3U file on this device", then ${FILE_NAME} in the system's file picker`,
      tap: 'type-file',
      pick: true,
      expect: { screen: 'done', zone: 'actions', index: 0 },
      layout: 'done',
      shot: 'file-done',
      wait: 'load',
    },
  ];
}

/**
 * A box of the page as `tapProbe` reads it, in CSS px: its middle in the part of the page the
 * screen shows (the visual viewport), that part's size, and its zoom.
 */
export interface PageBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  /** The page's zoom (`visualViewport.scale`; 1 where the engine has no `visualViewport`). */
  readonly scale: number;
}

/**
 * The box with `data-testid` `testId`, scrolled into the page first where it is out of it (a long
 * screen scrolls on a phone; never further, where the system keyboard may cover the page): its
 * middle and the page's size, as JSON (null: no such box, or it has no size).
 *
 * Measured in the part of the page the screen shows (`window.visualViewport`), not the page's
 * layout: a phone's browser zooms in on a field while it is edited (Android's page is 1920 px wide,
 * shown at a quarter), and the zoom stays after the edit. The box's place in the layout
 * (`getBoundingClientRect`) is then not where the screen shows it (PR #125's first CI run: the
 * "Add source" tap after the field's edit hit the field's label).
 */
export function tapProbe(testId: string): string {
  const selector = JSON.stringify(`[data-testid="${testId}"]`);
  return `JSON.stringify((function(){var e=document.querySelector(${selector});if(e===null)return null;if(e.scrollIntoView)e.scrollIntoView({block:'nearest',inline:'nearest'});var r=e.getBoundingClientRect();if(r.width===0||r.height===0)return null;var v=window.visualViewport;var s=v?{l:v.offsetLeft,t:v.offsetTop,w:v.width,h:v.height,z:v.scale}:{l:0,t:0,w:window.innerWidth,h:window.innerHeight,z:1};return{x:r.left+r.width/2-s.l,y:r.top+r.height/2-s.t,width:s.w,height:s.h,dpr:window.devicePixelRatio||1,scale:s.z}})())`;
}

/** Whether two reads of a box agree to the pixel (the page has stopped moving under it). */
export function sameBox(a: PageBox, b: PageBox): boolean {
  const near = (p: number, q: number): boolean => Math.abs(p - q) < 1;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height) && a.scale === b.scale;
}

/** Whether the box's middle is in the part of the page the screen shows. */
export const onScreen = (box: PageBox): boolean => box.x >= 0 && box.y >= 0 && box.x <= box.width && box.y <= box.height;

/** Whether the page shows the file's name (the done screen names the source by it). */
export const NAMED_PROBE = `JSON.stringify((document.body.textContent||'').indexOf(${JSON.stringify(FILE_SOURCE_NAME)})!==-1)`;

/** A rectangle on the device's screen, in its pixels. */
export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One node of a `uiautomator dump`. */
export interface UiNode {
  readonly text: string;
  readonly desc: string;
  readonly className: string;
  readonly bounds: Bounds;
}

const unescapeXml = (text: string): string =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code))).replace(/&amp;/g, '&');

/** The nodes of a `uiautomator dump` that have bounds, in the dump's order. */
export function uiNodes(xml: string): UiNode[] {
  const nodes: UiNode[] = [];
  for (const match of xml.matchAll(/<node\b([^>]*?)\/?>/g)) {
    const attrs = match[1] ?? '';
    const read = (name: string): string => unescapeXml(new RegExp(`\\s${name}="([^"]*)"`).exec(attrs)?.[1] ?? '');
    const box = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(read('bounds'));
    if (box === null) continue;
    const [left, top, right, bottom] = box.slice(1).map(Number) as [number, number, number, number];
    nodes.push({ text: read('text'), desc: read('content-desc'), className: read('class'), bounds: { left, top, right, bottom } });
  }
  return nodes;
}

const area = (b: Bounds): number => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

/** The app's WebView on the device's screen (the largest one the dump shows; null: none). */
export function webViewBounds(xml: string): Bounds | null {
  let best: Bounds | null = null;
  for (const node of uiNodes(xml)) {
    if (node.className !== 'android.webkit.WebView' || area(node.bounds) === 0) continue;
    if (best === null || area(node.bounds) > area(best)) best = node.bounds;
  }
  return best;
}

/**
 * Where a page's box is on the device's screen: the shown part's CSS px scaled to the WebView's
 * width on the screen. Without a WebView in the dump (a dump can fail while the page animates), the
 * page fills the screen from its top left (the shell draws it edge to edge) at the page's pixel
 * ratio times its zoom.
 */
export function screenPoint(box: PageBox, view: Bounds | null): [number, number] {
  if (view === null) return [Math.round(box.x * box.dpr * box.scale), Math.round(box.y * box.dpr * box.scale)];
  const scale = (view.right - view.left) / box.width;
  return [Math.round(view.left + box.x * scale), Math.round(view.top + box.y * scale)];
}

/** What the picker walk taps next: the file, else the Downloads root, else the menu of roots. */
export interface PickerTap {
  readonly what: 'file' | 'downloads' | 'roots';
  readonly at: [number, number];
}

const middle = (b: Bounds): [number, number] => [Math.round((b.left + b.right) / 2), Math.round((b.top + b.bottom) / 2)];

/**
 * The system file picker's next tap toward `name` (DocumentsUI): the file when it is listed (a
 * freshly scanned file shows in Recent), else the Downloads root in the list of roots, else the
 * button that shows that list ("Show roots", a phone's menu). Null: none of them on the screen yet.
 */
export function pickerTap(xml: string, name: string): PickerTap | null {
  const nodes = uiNodes(xml).filter((node) => area(node.bounds) > 0);
  const file = nodes.find((node) => node.text === name);
  if (file !== undefined) return { what: 'file', at: middle(file.bounds) };
  const downloads = nodes.find((node) => node.text === 'Downloads');
  if (downloads !== undefined) return { what: 'downloads', at: middle(downloads.bounds) };
  const roots = nodes.find((node) => node.desc === 'Show roots');
  if (roots !== undefined) return { what: 'roots', at: middle(roots.bounds) };
  return null;
}

/** The device under the phone's walk (adb in `tools/engines/android-walk.ts`). */
export interface PhoneDevice {
  /** A `uiautomator dump` of the screen ('' when it failed). */
  dump(): string;
  /** `adb shell input tap x y`. */
  tapAt(x: number, y: number): void;
}

/** What the walk does on a phone (android-walk.ts, `runAndroidWalk`), and what it tapped, for the log. */
export interface TouchIo {
  tap(testId: string): Promise<void>;
  pick(): Promise<void>;
  readonly log: string[];
}

/** Before a tap, the last screen's change and the keyboard's coming or going end; then between two reads of the box. */
export const TAP_SETTLE_MS = 400;
/** The most reads of a box before the walk taps it, waiting for two that agree (a zoom or the keyboard moving the page). */
export const TAP_READS = 8;
/** How often the picker walk looks at the screen, and how many times before it gives up. */
export const PICKER_ROUND_MS = 1_500;
export const PICKER_ROUNDS = 16;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** The phone's taps and file pick on `device`, the page's boxes read through `client`. */
export function phoneTouch(client: CdpClient, device: PhoneDevice, timing = { settleMs: TAP_SETTLE_MS, reads: TAP_READS, roundMs: PICKER_ROUND_MS, rounds: PICKER_ROUNDS }): TouchIo {
  const log: string[] = [];
  const read = async (testId: string): Promise<PageBox> => {
    await delay(timing.settleMs);
    const box = await readProbe<PageBox | null>(client, tapProbe(testId));
    if (box === null) throw new Error(`no box [data-testid=${testId}] to tap on the page`);
    return box;
  };
  return {
    log,
    async tap(testId) {
      // The page may still be moving (the browser's zoom on a field, the keyboard going): read the
      // box until two reads agree.
      let box = await read(testId);
      let steady = false;
      for (let reads = 1; reads < timing.reads && !steady; reads += 1) {
        const again = await read(testId);
        steady = sameBox(box, again);
        box = again;
      }
      const at = `(${Math.round(box.x)}, ${Math.round(box.y)}) of ${Math.round(box.width)}x${Math.round(box.height)} CSS px shown at x${round2(box.scale)}${steady ? '' : ', still moving'}`;
      if (!onScreen(box)) throw new Error(`the box [data-testid=${testId}] is off the screen: ${at}`);
      const view = webViewBounds(device.dump());
      const [x, y] = screenPoint(box, view);
      log.push(`${testId}: ${at}, at (${x}, ${y}) on the screen${view === null ? ', no WebView in the dump' : ''}`);
      device.tapAt(x, y);
    },
    async pick() {
      let seen: string[] = [];
      for (let round = 0; round < timing.rounds; round += 1) {
        await delay(timing.roundMs);
        const xml = device.dump();
        const next = pickerTap(xml, FILE_NAME);
        seen = uiNodes(xml)
          .map((node) => node.text || node.desc)
          .filter((text) => text !== '')
          .slice(0, 12);
        if (next === null) continue;
        log.push(`picker: ${next.what} at (${next.at[0]}, ${next.at[1]})`);
        device.tapAt(next.at[0], next.at[1]);
        if (next.what === 'file') return;
      }
      throw new Error(`the file picker never listed ${FILE_NAME} (last seen: ${seen.length === 0 ? 'nothing' : seen.join(' | ')})`);
    },
  };
}
