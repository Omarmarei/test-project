import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { ProcessMemory, TvIo } from './android-tv';
import {
  DEVICE_KEYS,
  KEY_TRAP_OFF,
  KEY_TRAP_ON,
  KEY_TRAP_SEEN,
  LOW_RAM_LIMIT_MB,
  TV_CHECKS,
  WAKE_KEY,
  afterWake,
  globalKeys,
  graphicsKb,
  keepsScreenOn,
  keyMismatches,
  launcherLists,
  memoryReading,
  rendererPids,
  runTvChecks,
  statusKb,
} from './android-tv';
import { checkFailures } from './android-rest';
import type { PlayerSeen } from './android-walk';
import { PLAYER_PROBE } from './android-walk';
import type { CdpClient } from './cdp';

const APP = 'net.lablo.player.dev';

/** `dumpsys window windows` with the app's window under the launcher's, its flags as `fl`. */
const windowDump = (fl: string, appId = APP): string =>
  [
    'WINDOW MANAGER WINDOWS (dumpsys window windows)',
    '  Window #1 Window{9f1 u0 com.google.android.tvlauncher/com.google.android.tvlauncher.MainActivity}:',
    '    mAttrs={(0,0)(fillxfill) ty=BASE_APPLICATION wanim=0x1030466',
    '      fl=KEEP_SCREEN_ON LAYOUT_IN_SCREEN}',
    `  Window #0 Window{5d3e1c u0 ${appId}/net.lablo.player.MainActivity}:`,
    '    mDisplayId=0 stackId=3 mSession=Session{1 7:u0a10085} mClient=android.os.BinderProxy@1',
    `    mAttrs={(0,0)(fillxfill) sim={adjust=pan forwardNavigation} ty=BASE_APPLICATION wanim=0x10302f8 ${fl}`,
    '    Requested w=1920 h=1080 mLayoutSeq=58',
  ].join('\n');

describe("Google's TV checklist on the emulator (step 101i)", () => {
  it("finds the app among the TV launcher's activities", () => {
    const dump = `com.google.android.tvlauncher/.MainActivity\n${APP}/net.lablo.player.MainActivity\n`;
    expect(launcherLists(dump, APP)).toBe(true);
    expect(launcherLists(dump, 'net.lablo.player')).toBe(false);
    expect(launcherLists('No activities found\n', APP)).toBe(false);
    // A line that only names the app somewhere else.
    expect(launcherLists(`  priority=0 ${APP}/x`, 'priority=0')).toBe(false);
  });

  it("reads the app window's KEEP_SCREEN_ON from flag names (Android 10+) and from a hex number (before)", () => {
    expect(keepsScreenOn(windowDump('fl=KEEP_SCREEN_ON LAYOUT_IN_SCREEN FULLSCREEN HARDWARE_ACCELERATED'), APP)).toBe(true);
    expect(keepsScreenOn(windowDump('fl=LAYOUT_IN_SCREEN FULLSCREEN HARDWARE_ACCELERATED pfl=FORCE_DRAW_STATUS_BAR_BACKGROUND'), APP)).toBe(false);
    expect(keepsScreenOn(windowDump('fl=#81810580'), APP)).toBe(true);
    expect(keepsScreenOn(windowDump('fl=#81810500'), APP)).toBe(false);
    // The launcher's window above keeps its screen on: never the app's answer.
    expect(keepsScreenOn(windowDump('pfl=0x20000 fl=#1810500'), APP)).toBe(false);
    expect(keepsScreenOn(windowDump('fl=KEEP_SCREEN_ON', 'com.other.app'), APP)).toBeNull();
    // A window named after the activity is not its window.
    expect(keepsScreenOn(`  Window #2 Window{a u0 SurfaceView - ${APP}/net.lablo.player.MainActivity}:\n    fl=KEEP_SCREEN_ON`, APP)).toBeNull();
    // A window without flags read.
    expect(keepsScreenOn(`  Window #0 Window{5 u0 ${APP}/net.lablo.player.MainActivity}:\n    mDisplayId=0\n  Window #1 Window{6 u0 x/y}:\n    fl=KEEP_SCREEN_ON`, APP)).toBeNull();
  });

  it('catches keys in the page before the app, and lets them go again', () => {
    const listeners: { type: string; fn: (event: unknown) => void; capture: boolean }[] = [];
    const window: Record<string, unknown> = {
      addEventListener: (type: string, fn: (event: unknown) => void, capture: boolean) => listeners.push({ type, fn, capture }),
      removeEventListener: (type: string, fn: (event: unknown) => void, capture: boolean) => {
        const at = listeners.findIndex((listener) => listener.type === type && listener.fn === fn && listener.capture === capture);
        if (at !== -1) listeners.splice(at, 1);
      },
    };
    const run = (expression: string): unknown => JSON.parse(runInNewContext(expression, { window, JSON }) as string);
    const press = (type: string, key: string): string[] => {
      const did: string[] = [];
      const event = { key, preventDefault: () => did.push('default'), stopImmediatePropagation: () => did.push('stop') };
      for (const listener of listeners.filter((one) => one.type === type)) listener.fn(event);
      return did;
    };
    expect(run(KEY_TRAP_SEEN)).toBeNull();
    expect(run(KEY_TRAP_ON)).toBe(true);
    expect(listeners.map((listener) => `${listener.type} ${listener.capture}`)).toEqual(['keydown true', 'keyup true']);
    expect(press('keydown', 'ArrowUp')).toEqual(['default', 'stop']);
    expect(press('keyup', 'ArrowUp')).toEqual(['default', 'stop']);
    press('keydown', 'MediaPlayPause');
    expect(run(KEY_TRAP_SEEN)).toEqual(['ArrowUp', 'MediaPlayPause']);
    // A second trap replaces the first: never two.
    expect(run(KEY_TRAP_ON)).toBe(true);
    expect(listeners).toHaveLength(2);
    press('keydown', 'Enter');
    expect(run(KEY_TRAP_OFF)).toEqual(['Enter']);
    expect(listeners).toHaveLength(0);
    expect(run(KEY_TRAP_SEEN)).toBeNull();
    expect(run(KEY_TRAP_OFF)).toBeNull();
  });

  it("reads the system's global keys, as the API 28 TV image lists them", () => {
    const policy = [
      '    mGlobalKeyManager:',
      '    GlobalKeyManager',
      '      KEYCODE_TV=com.google.android.tv/com.google.android.tv.receiver.GlobalKeyReceiver',
      '      KEYCODE_GUIDE=com.google.android.tv/com.google.android.tv.receiver.GlobalKeyReceiver',
      '      KEYCODE_DVR=com.google.android.tv/com.google.android.tv.receiver.GlobalKeyReceiver',
      '    }',
      '    mLastSystemUiFlags=0x0 KEYCODE_X=1',
      '    mShortPressOnPowerBehavior=1',
    ].join('\n');
    expect(globalKeys(policy)).toEqual(['KEYCODE_TV', 'KEYCODE_GUIDE', 'KEYCODE_DVR']);
    expect(globalKeys(policy.replace(/\n/g, '\r\n'))).toEqual(['KEYCODE_TV', 'KEYCODE_GUIDE', 'KEYCODE_DVR']);
    expect(globalKeys('    mGlobalKeyManager:\n    }\n')).toEqual([]);
  });

  it("lists each key that arrived under another name, didn't arrive, or came extra", () => {
    const sent = [
      { code: 'KEYCODE_DPAD_UP', key: 'ArrowUp' },
      { code: 'KEYCODE_GUIDE', key: 'Guide' },
      { code: 'KEYCODE_0', key: '0' },
    ];
    expect(keyMismatches(sent, ['ArrowUp', 'Guide', '0'])).toEqual([]);
    expect(keyMismatches(sent, ['ArrowUp', 'Unidentified', '0'])).toEqual(['KEYCODE_GUIDE → "Unidentified" (not Guide)']);
    expect(keyMismatches(sent, ['ArrowUp'])).toEqual(['KEYCODE_GUIDE → nothing (not Guide)', 'KEYCODE_0 → nothing (not 0)']);
    expect(keyMismatches(sent, ['ArrowUp', 'Guide', '0', 'Enter'])).toEqual(['1 key(s) more than were sent: ["Enter"]']);
  });

  it("sends every key the Android adapter reads but Back, each under the adapter's name", () => {
    // The adapter's names (packages/platform-android, ANDROID_KEYS), written out: Back goes by the walk's own checks.
    const adapter = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'ChannelUp', 'ChannelDown', 'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'Info', 'Guide', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'MediaLast', 'MediaAudioTrack', 'ClosedCaptionToggle'];
    const sent = DEVICE_KEYS.map((key) => key.key);
    expect([...adapter].sort()).toEqual(sent.filter((key) => !/^\d$/.test(key)).sort());
    expect(sent.filter((key) => /^\d$/.test(key))).toEqual(['0', '9']);
    expect(new Set(DEVICE_KEYS.map((key) => key.code)).size).toBe(DEVICE_KEYS.length);
  });

  const STATUS_44 = 'Name:\tnet.lablo.player.dev\nVmPeak:\t 1800000 kB\nVmRSS:\t  204800 kB\nVmSwap:\t   10240 kB\nThreads:\t60\n';
  const STATUS_6 = 'Name:\tsandboxed_process0\nVmRSS:\t  153600 kB\nRssAnon:\t   81920 kB\nRssFile:\t   61440 kB\nRssShmem:\t   10240 kB\nVmSwap:\t    2048 kB\n';
  const STATUS_LIGHT = 'VmRSS:\t   71680 kB\nRssAnon:\t   40960 kB\nRssFile:\t   30720 kB\nVmSwap:\t       0 kB\n';
  const MEMINFO = ' App Summary\n                       Pss(KB)                        Rss(KB)\n                        ------                         ------\n           Java Heap:     6000                          20000\n            Graphics:    30720                          30720\n       Private Other:     2000\n';

  it("reads /proc status fields, the App Summary's Graphics and WebView's renderers", () => {
    expect(statusKb(STATUS_6, 'RssAnon')).toBe(81920);
    expect(statusKb(STATUS_6, 'VmSwap')).toBe(2048);
    expect(statusKb(STATUS_44, 'RssAnon')).toBeNull();
    expect(statusKb(STATUS_44, 'VmRSS')).toBe(204800);
    expect(graphicsKb(MEMINFO)).toBe(30720);
    expect(graphicsKb('No process found for: 99')).toBeNull();
    const ps = [
      '  PID NAME',
      '  812 com.google.android.tvlauncher',
      ` 2301 ${APP}`,
      ' 2340 com.google.android.webview:sandboxed_process0',
      ' 2398 com.google.android.webview:sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:1',
      ' 2400 webview_zygote',
    ].join('\n');
    expect(rendererPids(ps)).toEqual([
      { pid: 2340, name: 'com.google.android.webview:sandboxed_process0' },
      { pid: 2398, name: 'com.google.android.webview:sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:1' },
    ]);
  });

  it("counts memory as Google's guide does: Anon+Swap, File and Graphics over the app and its renderer", () => {
    const app: ProcessMemory = { pid: 2301, name: APP, status: STATUS_6, meminfo: MEMINFO };
    const renderer: ProcessMemory = { pid: 2340, name: 'renderer', status: STATUS_6, meminfo: '' };
    // (80 + 2) × 2 anon and swap, 60 × 2 file, 30 graphics.
    expect(memoryReading([app, renderer])).toEqual({ anonSwapMb: 164, fileMb: 120, graphicsMb: 30, totalMb: 314, split: true, processes: [`2301 ${APP}`, '2340 renderer'] });
    // Before Linux 4.5 RSS isn't split: VmRSS + VmSwap stands for Anon+Swap and File, an upper bound.
    expect(memoryReading([{ ...app, status: STATUS_44 }])).toEqual({ anonSwapMb: 210, fileMb: 0, graphicsMb: 30, totalMb: 240, split: false, processes: [`2301 ${APP}`] });
    expect(memoryReading([]).split).toBe(false);
  });

  /**
   * The app as `runTvChecks` sees it, from film 206 playing in full screen. `unlisted`: no
   * LEANBACK_LAUNCHER activity; `sleepy`: the window never keeps the screen on; `misnamed`: one key
   * arrives under another name; `lost`: one never arrives; `deaf`: play/pause changes nothing;
   * `awake`: the screen stays on when paused; `stuck`: play/pause pauses but never plays again;
   * `heavy`: memory over Google's limit; `tvGuide`: the system keeps the Guide key, as the TV image
   * does; `leaky`: the system lists Guide as its own, yet the page gets it; `stops`: play/pause stops
   * the film instead of pausing it (the screen may sleep, but nothing is paused); `reopens`: play/pause
   * again opens the film anew and never plays it (the screen stays on, but nothing plays).
   */
  function fakeApp(
    options: { unlisted?: boolean; sleepy?: boolean; misnamed?: boolean; lost?: boolean; deaf?: boolean; awake?: boolean; stuck?: boolean; heavy?: boolean; tvGuide?: boolean; leaky?: boolean; stops?: boolean; reopens?: boolean; touch?: boolean } = {},
  ) {
    let seen: PlayerSeen = { open: true, state: 'playing', failure: '', playing: '', plays: 12 };
    let trap: string[] | null = null;
    let actedOn = 0;
    // `touch`: a phone's window starts in touch mode, and its first navigation key only leaves it
    // (Android's ViewRootImpl: the D-pad, Tab, Enter, Space, page and home/end keys), reaching nothing.
    let inTouchMode = options.touch === true;
    const navigation = ['KEYCODE_DPAD_UP', 'KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_LEFT', 'KEYCODE_DPAD_RIGHT', 'KEYCODE_DPAD_CENTER', 'KEYCODE_TAB', 'KEYCODE_ENTER', 'KEYCODE_SPACE', 'KEYCODE_PAGE_UP', 'KEYCODE_PAGE_DOWN', 'KEYCODE_MOVE_HOME', 'KEYCODE_MOVE_END'];
    // The device's codes and the names WebView gives them, written out (not the walk's table).
    const names: Record<string, string> = {
      KEYCODE_DPAD_UP: 'ArrowUp', KEYCODE_DPAD_DOWN: 'ArrowDown', KEYCODE_DPAD_LEFT: 'ArrowLeft', KEYCODE_DPAD_RIGHT: 'ArrowRight', KEYCODE_DPAD_CENTER: 'Enter',
      KEYCODE_MEDIA_PLAY_PAUSE: 'MediaPlayPause', KEYCODE_MEDIA_PLAY: 'MediaPlay', KEYCODE_MEDIA_PAUSE: 'MediaPause', KEYCODE_MEDIA_STOP: 'MediaStop',
      KEYCODE_MEDIA_FAST_FORWARD: 'MediaFastForward', KEYCODE_MEDIA_REWIND: 'MediaRewind', KEYCODE_CHANNEL_UP: 'ChannelUp', KEYCODE_CHANNEL_DOWN: 'ChannelDown',
      KEYCODE_LAST_CHANNEL: 'MediaLast', KEYCODE_INFO: 'Info', KEYCODE_GUIDE: options.misnamed === true ? 'Unidentified' : 'Guide',
      KEYCODE_PROG_RED: 'ColorF0Red', KEYCODE_PROG_GREEN: 'ColorF1Green', KEYCODE_PROG_YELLOW: 'ColorF2Yellow', KEYCODE_PROG_BLUE: 'ColorF3Blue',
      KEYCODE_MEDIA_AUDIO_TRACK: 'MediaAudioTrack', KEYCODE_CAPTIONS: 'ClosedCaptionToggle', KEYCODE_0: '0', KEYCODE_9: '9', KEYCODE_TAB: 'Tab',
    };
    const answers: Record<string, () => unknown> = {
      [PLAYER_PROBE]: () => seen,
      [KEY_TRAP_ON]: () => {
        trap = [];
        return true;
      },
      [KEY_TRAP_SEEN]: () => trap,
      [KEY_TRAP_OFF]: () => {
        const caught = trap;
        trap = null;
        return caught;
      },
    };
    // Each DevTools client answers until it is closed; while one is attached, Chromium keeps the screen on itself.
    let attached = true;
    const connect = (): CdpClient => {
      let open = true;
      return {
        send: async (method: string, params: { expression?: string }) => {
          if (!open) throw new Error('the DevTools socket is closed');
          expect(method).toBe('Runtime.evaluate');
          const answer = answers[params.expression ?? ''];
          expect(answer, params.expression).toBeDefined();
          return { result: { value: JSON.stringify(answer!()) } };
        },
        close: () => {
          open = false;
        },
      } as unknown as CdpClient;
    };
    let client = connect();
    const io: TvIo = {
      launcher: () => (options.unlisted === true ? 'com.google.android.tvlauncher/.MainActivity\n' : `com.google.android.tvlauncher/.MainActivity\n${APP}/net.lablo.player.MainActivity\n`),
      windows: () => {
        const on = attached || (options.sleepy !== true && (seen.state === 'playing' || seen.state === 'opening' || options.awake === true));
        return windowDump(on ? 'fl=KEEP_SCREEN_ON LAYOUT_IN_SCREEN FULLSCREEN' : 'fl=LAYOUT_IN_SCREEN FULLSCREEN');
      },
      detach: () => {
        attached = false;
        client.close();
      },
      reattach: async () => {
        attached = true;
        client = connect();
        return client;
      },
      policy: () =>
        options.tvGuide === true || options.leaky === true
          ? '    GlobalKeyManager\n      KEYCODE_TV=com.google.android.tv/com.google.android.tv.receiver.GlobalKeyReceiver\n      KEYCODE_GUIDE=com.google.android.tv/com.google.android.tv.receiver.GlobalKeyReceiver\n    }\n'
          : '    mShortPressOnPowerBehavior=1\n',
      keys: (codes) => {
        for (const code of codes) {
          if (inTouchMode && navigation.indexOf(code) !== -1) {
            inTouchMode = false;
            continue;
          }
          if (trap !== null) {
            const kept = options.tvGuide === true && code === 'KEYCODE_GUIDE';
            if (!(options.lost === true && code === 'KEYCODE_9') && !kept) trap.push(names[code] ?? 'Unidentified');
            continue;
          }
          actedOn += 1;
          if (code !== 'KEYCODE_MEDIA_PLAY_PAUSE' || options.deaf === true) continue;
          if (seen.state === 'playing') seen = { ...seen, state: options.stops === true ? 'idle' : 'paused' };
          else if (options.reopens === true) seen = { ...seen, state: 'opening' };
          else if (options.stuck !== true) seen = { ...seen, state: 'playing' };
        }
      },
      // 40 MB anon and 30 file each, 30 graphics: 170 MB; heavy, the app alone takes 293 MB.
      memory: () => [
        { pid: 2301, name: APP, status: options.heavy === true ? 'VmRSS:\t  300000 kB\n' : STATUS_LIGHT, meminfo: MEMINFO },
        { pid: 2340, name: 'renderer', status: STATUS_LIGHT, meminfo: '' },
      ],
    };
    return { client, io, acted: () => actedOn, trapped: () => trap !== null, attached: () => attached, current: () => client };
  }

  const run = (app: ReturnType<typeof fakeApp>, lowRamTv = true) => runTvChecks(app.client, app.io, { appId: APP, timeoutMs: 300, lowRamTv });

  it('passes on an app that does all of it, and leaves the film playing with the keys let go and DevTools back', async () => {
    const app = fakeApp();
    const result = await run(app);
    expect(result.checks.map((check) => [check.label, check.met, check.detail])).toEqual(TV_CHECKS.map((label) => [label, true, '']));
    expect(checkFailures("Google's TV checklist", result)).toEqual([]);
    expect(result.memory?.totalMb).toBe(170);
    // The trapped keys never reached the app; the two play/pause presses did.
    expect(app.acted()).toBe(2);
    expect(app.trapped()).toBe(false);
    // It ends attached, on the client it hands back: the rebuild's walk goes on with it.
    expect(app.attached()).toBe(true);
    expect(result.client).toBe(app.current());
    expect(result.client).not.toBe(app.client);
  });

  it("passes on a touch screen, whose first navigation key only leaves touch mode (the API 36 phone, leg 687), and still finds a key lost after it", async () => {
    const phone = fakeApp({ touch: true });
    const result = await run(phone);
    expect(result.checks.map((check) => [check.label, check.met, check.detail])).toEqual(TV_CHECKS.map((label) => [label, true, '']));
    expect(phone.acted()).toBe(2);
    const lost = await run(fakeApp({ touch: true, lost: true }));
    expect(lost.checks.map((check) => check.met)).toEqual([true, true, false]);
    expect(lost.checks[2]?.detail).toBe('KEYCODE_9 → nothing (not 9)');
  });

  it("drops the wake key only at the head of what the page saw", () => {
    expect(WAKE_KEY).toEqual({ code: 'KEYCODE_TAB', key: 'Tab' });
    expect(afterWake(['Tab', 'ArrowUp', 'Tab'])).toEqual(['ArrowUp', 'Tab']);
    expect(afterWake(['ArrowUp', 'Tab'])).toEqual(['ArrowUp', 'Tab']);
    expect(afterWake([])).toEqual([]);
  });

  it('passes when the system keeps its own keys (Guide on the TV image), and names them; fails when one reaches the page anyway', async () => {
    const tv = await run(fakeApp({ tvGuide: true }));
    expect(tv.checks.every((check) => check.met)).toBe(true);
    expect(tv.systemKeys).toEqual(['KEYCODE_GUIDE']);
    const phone = await run(fakeApp());
    expect(phone.systemKeys).toEqual([]);
    const leaky = await run(fakeApp({ leaky: true }));
    expect(leaky.checks.map((check) => check.met)).toEqual([true, true, false]);
    expect(leaky.checks[2]?.detail).toContain('KEYCODE_PROG_RED → "Guide" (not ColorF0Red)');
  });

  it.each([
    ['unlisted', 0, 'the launcher'],
    ['sleepy', 1, "KEEP_SCREEN_ON is false"],
    ['misnamed', 2, 'KEYCODE_GUIDE → "Unidentified" (not Guide)'],
    ['lost', 2, 'KEYCODE_9 → nothing (not 9)'],
    ['deaf', 3, '"state":"playing"'],
    ['awake', 3, 'KEEP_SCREEN_ON is true'],
    ['stuck', 4, '"state":"paused"'],
    ['stops', 3, '"state":"idle"'],
    ['reopens', 4, '"state":"opening"'],
  ] as const)('fails when the app is %s, at that check, and stops there', async (fault, at, detail) => {
    const app = fakeApp({ [fault]: true });
    const result = await run(app);
    expect(result.checks.map((check) => check.met)).toEqual([...Array<boolean>(at).fill(true), false]);
    expect(result.checks[at]?.detail).toContain(detail);
    expect(checkFailures("Google's TV checklist", result)[0]).toContain(TV_CHECKS[at]);
    expect(app.trapped()).toBe(false);
  });

  it("holds a low-RAM TV to Google's memory limit, and only reports any other device's", async () => {
    const tv = await run(fakeApp({ heavy: true }));
    expect(tv.checks.map((check) => check.met)).toEqual([true, true, true, true, true, false]);
    expect(tv.checks[5]?.detail).toContain(`over 2301 ${APP}, 2340 renderer, Google's most ${LOW_RAM_LIMIT_MB} MB`);
    expect(tv.memory?.totalMb).toBeGreaterThan(LOW_RAM_LIMIT_MB);
    const other = await run(fakeApp({ heavy: true }), false);
    expect(other.checks.every((check) => check.met)).toBe(true);
    expect(other.memory?.totalMb).toBe(tv.memory?.totalMb);
  });

  it("reads the screen's flag only with DevTools away, since Chromium keeps the screen on while it is attached", async () => {
    // With DevTools attached the flag would read on throughout: the paused film must still read off.
    const awake = await run(fakeApp({ awake: true }));
    expect(awake.checks[3]?.met).toBe(false);
    const app = fakeApp();
    expect((await run(app)).checks[3]?.met).toBe(true);
  });
});
