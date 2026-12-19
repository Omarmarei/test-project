import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { GuideSeen, RebuildIo, ScreenIo } from './android-rest';
import {
  GUIDE_PROBE,
  REBUILD_CHECKS,
  SCREEN_CHECKS,
  SETTINGS_PROBE,
  appOnTop,
  checkFailures,
  goneLine,
  guideShows,
  rebuildFailures,
  runRebuildChecks,
  runScreenChecks,
} from './android-rest';
import type { PlayerSeen } from './android-walk';
import { FOCUS_PROBE, PLAYER_PROBE } from './android-walk';
import type { CdpClient } from './cdp';

/** A DOM element as the probes read it: attributes, text and children found by selector. */
interface FakeElement {
  readonly attrs?: Record<string, string>;
  readonly text?: string;
  readonly find?: Record<string, FakeElement | null>;
}
const element = (fake: FakeElement) => ({
  getAttribute: (name: string) => fake.attrs?.[name] ?? null,
  textContent: fake.text ?? '',
  querySelector: (selector: string) => {
    const found = fake.find?.[selector];
    return found === undefined || found === null ? null : element(found);
  },
});
/** Runs a probe in a page whose `querySelector` and `querySelectorAll` answer from `one` and `all`. */
const probe = (expression: string, one: Record<string, FakeElement>, all: Record<string, FakeElement[]> = {}): unknown =>
  JSON.parse(
    runInNewContext(expression, {
      document: {
        querySelector: (selector: string) => (one[selector] === undefined ? null : element(one[selector])),
        querySelectorAll: (selector: string) => (all[selector] ?? []).map(element),
      },
      JSON,
      Number,
    }) as string,
  );

const cell = (programme: number, title: string): FakeElement => ({ attrs: { 'data-programme': String(programme) }, find: { '.z-guide__title': { text: title } } });

describe("the walk's screens (step 101h)", () => {
  it('reads the guide: pending, its rows, and only the cells holding a titled programme', () => {
    const screen = { '[data-testid=guide-screen]': { attrs: { 'data-pending': '0' } }, '[data-testid=guide]': { attrs: { 'data-count': '12' } } };
    const cells = { '[data-testid=guide] .z-guide__cell': [cell(4, 'Clock and Tone 850'), cell(-1, 'No information'), cell(7, '  '), cell(0, 'News')] };
    expect(probe(GUIDE_PROBE, screen, cells)).toEqual({ pending: 0, rows: 12, programmes: 2 });
    expect(probe(GUIDE_PROBE, { ...screen, '[data-testid=guide-screen]': { attrs: { 'data-pending': '3' } } }, cells)).toEqual({ pending: 3, rows: 12, programmes: 2 });
    expect(probe(GUIDE_PROBE, {})).toBeNull();
    expect(probe(GUIDE_PROBE, { '[data-testid=guide-screen]': { attrs: { 'data-pending': '0' } } })).toEqual({ pending: 0, rows: 0, programmes: 0 });
  });

  it('counts the guide as showing programmes only once they are in, on some row', () => {
    const shown: GuideSeen = { pending: 0, rows: 12, programmes: 30 };
    expect(guideShows(shown)).toBe(true);
    expect(guideShows(null)).toBe(false);
    expect(guideShows({ ...shown, pending: 1 })).toBe(false);
    expect(guideShows({ ...shown, rows: 0 })).toBe(false);
    expect(guideShows({ ...shown, programmes: 0 })).toBe(false);
  });

  it("reads Settings' rows, null while it isn't open", () => {
    const list = { '[data-testid=settings] .settings__items': { attrs: { 'data-items': 'licence,sources,epg' } } };
    expect(probe(SETTINGS_PROBE, list)).toBe('licence,sources,epg');
    expect(probe(SETTINGS_PROBE, { '[data-testid=settings] .settings__items': {} })).toBe('');
    expect(probe(SETTINGS_PROBE, {})).toBeNull();
  });

  /**
   * The live screen as the walk drives it: the Guide key, the header (UP, RIGHT to Settings, OK) and
   * the device's Back. `noProgrammes`: the guide stays empty; `deafBack`: the device's Back never
   * reaches the page; `fewButtons`: the header stops short of Settings.
   */
  function fakeLive(options: { noProgrammes?: boolean; deafBack?: boolean; fewButtons?: boolean } = {}) {
    let focus = 'live/channels/0';
    const saved: string[] = [];
    const answers: Record<string, () => unknown> = {
      [FOCUS_PROBE]: () => focus,
      [GUIDE_PROBE]: () => (focus.startsWith('guide/') ? { pending: 0, rows: 12, programmes: options.noProgrammes === true ? 0 : 30 } : null),
      [SETTINGS_PROBE]: () => (focus.startsWith('settings/') ? 'licence,sources,epg' : null),
    };
    const client = {
      send: async (method: string, params: { type?: string; key?: string; expression?: string }) => {
        if (method === 'Input.dispatchKeyEvent') {
          if (params.type !== 'rawKeyDown') return {};
          const key = params.key ?? '';
          if (key === 'Guide' && focus.startsWith('live/')) focus = 'guide/grid/0';
          if (key === 'ArrowUp' && focus.startsWith('live/channels/')) focus = 'live/header/0';
          const button = /^live\/header\/(\d+)$/.exec(focus);
          if (key === 'ArrowRight' && button !== null && Number(button[1]) < (options.fewButtons === true ? 4 : 6)) focus = `live/header/${Number(button[1]) + 1}`;
          // The app's own Settings button (HEADER_SETTINGS), written out: the walk's constant must match it.
          if (key === 'Enter' && focus === 'live/header/5') focus = 'settings/items/0';
          return {};
        }
        const answer = answers[params.expression ?? ''];
        expect(answer, params.expression).toBeDefined();
        return { result: { value: JSON.stringify(answer!()) } };
      },
    } as unknown as CdpClient;
    const io: ScreenIo = {
      back: () => {
        if (options.deafBack === true) return;
        if (focus.startsWith('guide/')) focus = 'live/channels/0';
        else if (focus.startsWith('settings/')) focus = 'live/header/5';
        else if (focus.startsWith('live/header/')) focus = 'live/channels/0';
      },
      capture: () => Buffer.from(focus),
      save: (name) => void saved.push(name),
    };
    return { client, io, saved, focus: () => focus };
  }

  it('opens the guide and Settings, closes each by the device, and ends on the list', async () => {
    const app = fakeLive();
    const run = await runScreenChecks(app.client, app.io, { timeoutMs: 300 });
    expect(run.checks.map((check) => [check.label, check.met])).toEqual(SCREEN_CHECKS.map((label) => [label, true]));
    expect(checkFailures("the app's screens", run)).toEqual([]);
    expect(app.saved).toEqual(['guide', 'settings']);
    expect(app.focus()).toBe('live/channels/0');
  });

  it("fails at the guide that shows no programmes, with what it showed, and goes no further", async () => {
    const app = fakeLive({ noProgrammes: true });
    const run = await runScreenChecks(app.client, app.io, { timeoutMs: 200 });
    expect(run.checks).toHaveLength(1);
    expect(checkFailures("the app's screens", run)).toEqual([`the app's screens, "${SCREEN_CHECKS[0]}": the guide shows {"pending":0,"rows":12,"programmes":0}`]);
    expect(app.saved).toEqual([]);
  });

  it("fails when the device's Back never reaches the page", async () => {
    const app = fakeLive({ deafBack: true });
    const run = await runScreenChecks(app.client, app.io, { timeoutMs: 200 });
    expect(checkFailures("the app's screens", run)).toEqual([`the app's screens, "${SCREEN_CHECKS[1]}": the focus is guide/grid/0`]);
  });

  it("names where the focus stopped when the header has no Settings button", async () => {
    const app = fakeLive({ fewButtons: true });
    const run = await runScreenChecks(app.client, app.io, { timeoutMs: 200 });
    expect(checkFailures("the app's screens", run)).toEqual([`the app's screens, "${SCREEN_CHECKS[2]}": the header's Settings button never had the focus (focus live/header/4)`]);
  });
});

describe("the rebuild after the renderer (step 101h)", () => {
  it("finds the app's window on top by its package, on API 28's and 36's dumps", () => {
    const ours = '  mCurrentFocus=Window{5d3e1c u0 net.lablo.player.dev/net.lablo.player.MainActivity}';
    expect(appOnTop(`x\n${ours}\ny`, 'net.lablo.player.dev')).toBe(true);
    expect(appOnTop(ours, 'net.lablo.player')).toBe(false);
    expect(appOnTop('  mCurrentFocus=Window{2a u0 com.google.android.tvlauncher/com.google.android.tvlauncher.MainActivity}', 'net.lablo.player.dev')).toBe(false);
    // The app still focused but no longer the window with the focus (it is leaving).
    expect(appOnTop('  mFocusedApp=ActivityRecord{1 u0 net.lablo.player.dev/net.lablo.player.MainActivity t9}\n  mCurrentFocus=null', 'net.lablo.player.dev')).toBe(false);
  });

  /** Small waits: the fake page never answers its last command, and Back that changes nothing waits a step each time. */
  const FAST = { sampleMs: 5, lastCommandMs: 20, backStepMs: 50 } as const;

  it("names the shell's line for each end", () => {
    expect(goneLine(false)).toBe('renderer gone crashed=false rebuild=true');
    expect(goneLine(true)).toBe('renderer gone crashed=true rebuild=true');
  });

  /**
   * The app as `runRebuildChecks` sees it, from film 206 in full screen: `chrome://kill` and
   * `chrome://crash` end the renderer, the shell logs it and resets its player, and the new page plays
   * channel 2 again. `dies`: the app's process ends with its renderer (no rebuild); `restarts`: the
   * line is logged, but by a new process; `holds`: the shell keeps the old stream (two open at once);
   * `silentReset`: the stream closes but the shell logs no reset; `idle`: the new page plays nothing;
   * `stalled`: it opens the stream but never plays; `stays`: Back on the first screen doesn't leave;
   * `leavesStream`: it leaves with the stream open; `crashOnly`: only a crash is handled.
   */
  function fakeApp(
    options: { dies?: boolean; restarts?: boolean; holds?: boolean; silentReset?: boolean; idle?: boolean; stalled?: boolean; stays?: boolean; leavesStream?: boolean; crashOnly?: boolean } = {},
  ) {
    let pid: number | null = 7;
    let focus = 'player/actions/2';
    let seen: PlayerSeen = { open: true, state: 'playing', failure: '', playing: '', plays: 9 };
    let open = 1;
    let top = true;
    let token = 20;
    const shell: string[] = [];
    const player: string[] = ['I/LabloPlayer( 7): first frame token=19'];
    const navigated: string[] = [];
    let reconnects = 0;
    const answers: Record<string, () => unknown> = {
      [FOCUS_PROBE]: () => focus,
      [PLAYER_PROBE]: () => seen,
    };
    const end = (crashed: boolean): void => {
      if (options.dies === true || (options.crashOnly === true && !crashed)) {
        pid = options.dies === true ? 8 : null;
        return;
      }
      shell.push(`W/LabloShell( 7): ${goneLine(crashed)}`);
      if (options.restarts === true) pid = 9;
      seen = { open: false, state: '', failure: '', playing: '', plays: 0 };
      if (options.silentReset !== true) player.push('I/LabloPlayer( 7): reset');
      if (options.holds !== true) open = 0;
      setTimeout(() => {
        if (options.idle === true) return;
        open += 1;
        if (options.stalled === true) {
          seen = { open: true, state: 'loading', failure: '', playing: '2', plays: 1 };
          return;
        }
        player.push(`I/LabloPlayer( 7): first frame token=${token++}`);
        seen = { open: true, state: 'playing', failure: '', playing: '2', plays: 1 };
        focus = 'player/actions/1';
      }, 30);
    };
    const client = {
      send: async (method: string, params: { url?: string; expression?: string }) => {
        if (method === 'Page.navigate') {
          navigated.push(params.url ?? '');
          end(params.url === 'chrome://crash/');
          // The page's socket goes with its renderer: no answer comes.
          return new Promise(() => undefined);
        }
        const answer = answers[params.expression ?? ''];
        expect(answer, params.expression).toBeDefined();
        return { result: { value: JSON.stringify(answer!()) } };
      },
      close: () => undefined,
    } as unknown as CdpClient;
    const io: RebuildIo = {
      connections: async () => open,
      shellLog: () => [...shell],
      playerLog: () => [...player],
      pid: () => pid,
      reconnect: async () => {
        reconnects += 1;
        return client;
      },
      back: () => {
        if (focus.startsWith('player/')) {
          focus = 'live/channels/1';
          seen = { open: false, state: '', failure: '', playing: '', plays: 0 };
        } else if (focus.startsWith('live/channels/')) focus = 'live/rail/0';
        else if (focus === 'live/rail/0' && options.stays !== true) {
          top = false;
          if (options.leavesStream !== true) open = 0;
        }
      },
      onTop: () => top,
      capture: () => Buffer.from(focus),
      save: () => undefined,
    };
    return { client, io, navigated, reconnects: () => reconnects };
  }

  it('kills, then crashes the renderer; the page comes back playing each time; Back leaves the app', async () => {
    const app = fakeApp();
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 300, ...FAST });
    expect(run.checks.map((check) => [check.label, check.met])).toEqual(REBUILD_CHECKS.map((label) => [label, true]));
    expect(app.navigated).toEqual(['chrome://kill/', 'chrome://crash/']);
    expect(app.reconnects()).toBe(2);
    expect(run.mostOpen).toBe(1);
    expect(rebuildFailures(run)).toEqual([]);
  });

  it("fails when the app's process goes with its renderer, naming both processes", async () => {
    const app = fakeApp({ dies: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(rebuildFailures(run)).toEqual([`the rebuild after the renderer, "${REBUILD_CHECKS[0]}": the shell logged no "${goneLine(false)}", the app's process 7 → 8`]);
    expect(app.reconnects()).toBe(0);
  });

  it('fails at the crash when only a kill is handled', async () => {
    const app = fakeApp({ crashOnly: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(rebuildFailures(run)).toEqual([`the rebuild after the renderer, "${REBUILD_CHECKS[0]}": the shell logged no "${goneLine(false)}", the app's process 7 → none`]);
  });

  it('fails when the line comes from a new process: the app ended and started again', async () => {
    const app = fakeApp({ restarts: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(rebuildFailures(run)).toEqual([`the rebuild after the renderer, "${REBUILD_CHECKS[0]}": the shell rebuilt the page, the app's process 7 → 9`]);
  });

  const playingAgain = '{"open":true,"state":"playing","failure":"","playing":"2","plays":1}';

  it("fails when the shell keeps the old page's stream: two open at once", async () => {
    const app = fakeApp({ holds: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(rebuildFailures(run)).toEqual([
      `the rebuild after the renderer, "${REBUILD_CHECKS[0]}": 1 player reset(s) logged, the page shows ${playingAgain}, 1 new first frame(s), 2 stream(s) open`,
      'the rebuild after the renderer: the provider saw 2 streams open at once',
    ]);
  });

  it('fails when the shell logs no reset of its player', async () => {
    const app = fakeApp({ silentReset: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(rebuildFailures(run)).toEqual([`the rebuild after the renderer, "${REBUILD_CHECKS[0]}": 0 player reset(s) logged, the page shows ${playingAgain}, 1 new first frame(s), 1 stream(s) open`]);
  });

  it('fails when the new page plays nothing, or opens its stream and never plays', async () => {
    const idle = fakeApp({ idle: true });
    expect(rebuildFailures(await runRebuildChecks(idle.client, idle.io, { timeoutMs: 200, ...FAST }))).toEqual([
      `the rebuild after the renderer, "${REBUILD_CHECKS[0]}": 1 player reset(s) logged, the page shows {"open":false,"state":"","failure":"","playing":"","plays":0}, 0 new first frame(s), 0 stream(s) open`,
    ]);
    const stalled = fakeApp({ stalled: true });
    expect(rebuildFailures(await runRebuildChecks(stalled.client, stalled.io, { timeoutMs: 200, ...FAST }))).toEqual([
      `the rebuild after the renderer, "${REBUILD_CHECKS[0]}": 1 player reset(s) logged, the page shows {"open":true,"state":"loading","failure":"","playing":"2","plays":1}, 0 new first frame(s), 1 stream(s) open`,
    ]);
  });

  it('fails when the app leaves with its stream still open', async () => {
    const app = fakeApp({ leavesStream: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(rebuildFailures(run)).toEqual([`the rebuild after the renderer, "${REBUILD_CHECKS[2]}": the app left (focus player/actions/1 → live/channels/1 → live/rail/0), 1 stream(s) open`]);
  });

  it('fails when Back on the first screen keeps the app, with the focus trail', async () => {
    const app = fakeApp({ stays: true });
    const run = await runRebuildChecks(app.client, app.io, { timeoutMs: 200, ...FAST });
    expect(run.checks.slice(0, 2).every((check) => check.met)).toBe(true);
    expect(rebuildFailures(run)).toEqual([
      `the rebuild after the renderer, "${REBUILD_CHECKS[2]}": the app is still on top (focus player/actions/1 → live/channels/1 → live/rail/0 → live/rail/0 → live/rail/0 → live/rail/0), 1 stream(s) open`,
    ]);
  });

  it('says when the walk stopped short or threw', () => {
    expect(checkFailures('w', { checks: [], planned: 3, error: null })).toEqual(['w: stopped after 0 of 3 checks']);
    expect(checkFailures('w', { checks: [], planned: 3, error: 'boom' })).toEqual(['w: stopped after 0 of 3 checks', 'w: boom']);
  });
});
