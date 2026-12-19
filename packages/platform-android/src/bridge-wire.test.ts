import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ExoEventName, ShellBridge, ShellEventName } from './index';
import { BACK_KEY, SHELL_EVENT_HANDLER, exoError, parseExoEvent, parseExoStats, parseExoTracks, parsePickedFile } from './index';

/**
 * The wire between this adapter and the shell (step 101c): the adapter's side and the Kotlin's are
 * each tested alone, so this reads the Kotlin and fails when a name one side uses is missing on the
 * other (a renamed bridge method would leave the feature silently "unsupported" on the device).
 */
const kotlin = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../platforms/android/app/src/main/kotlin/net/lablo/player/${file}`, import.meta.url)), 'utf8');
const activity = kotlin('MainActivity.kt');
const rules = kotlin('ShellRules.kt');
const playerRules = kotlin('PlayerRules.kt');
const playerRulesTest = readFileSync(fileURLToPath(new URL('../../../platforms/android/app/src/test/kotlin/net/lablo/player/PlayerRulesTest.kt', import.meta.url)), 'utf8');

/**
 * Every method of `ShellBridge`, with its parameters in the order the adapter passes them (`ExoEngine`
 * calls `playerLoad` positionally): the type fails to compile when the interface gains one not listed.
 */
const METHODS: Record<keyof Required<ShellBridge>, readonly string[]> = {
  deviceInfo: [],
  television: [],
  metrics: [],
  deviceId: [],
  keepScreenOn: ['on'],
  screenReader: [],
  speak: ['text'],
  volume: ['change'],
  muted: [],
  exit: [],
  pickFile: [],
  playerLoad: ['token', 'url', 'container', 'live', 'startMs', 'audioOnly', 'playMs', 'resumeMs'],
  playerStop: ['seq'],
  playerPlay: [],
  playerPause: [],
  playerSeek: ['ms'],
  playerRect: ['x', 'y', 'width', 'height'],
  playerFit: ['fit'],
  playerMute: ['muted'],
  playerPosition: [],
  playerDuration: [],
  playerTracks: [],
  playerStats: [],
  playerSelectAudio: ['id'],
  playerSelectText: ['id'],
};

/** Every event the adapter handles. */
const EVENTS: Record<ShellEventName, true> = { keydown: true, keyup: true, relaunch: true, keyboard: true, player: true, metrics: true, file: true };

/** The player's event names, by their Kotlin constant (`PlayerRules.kt`), as `ExoEngine` reads them. */
const PLAYER_EVENTS: Record<string, ExoEventName> = {
  READY: 'ready',
  FIRST_FRAME: 'firstFrame',
  BUFFERING: 'buffering',
  PLAYING: 'playing',
  ENDED: 'ended',
  ERROR: 'error',
  STOPPED: 'stopped',
};

const constant = (name: string): string | undefined => new RegExp(`const val ${name} = "([^"]*)"`).exec(rules)?.[1];

describe("the shell's bridge, as the Kotlin has it", () => {
  it('is added as LabloShell', () => {
    expect(activity).toContain('addJavascriptInterface(Bridge(), "LabloShell")');
  });

  it("has a @JavascriptInterface method for each one the adapter calls, its parameters in the adapter's order", () => {
    const exposed = new Map([...activity.matchAll(/@JavascriptInterface\s+fun\s+(\w+)\(([^)]*)\)/g)].map((match) => [match[1], match[2]!]));
    for (const [method, params] of Object.entries(METHODS)) {
      expect(exposed.has(method), method).toBe(true);
      const names = exposed
        .get(method)!
        .split(',')
        .map((param) => param.trim().split(':')[0]!.trim())
        .filter((name) => name !== '');
      expect(names, method).toEqual(params);
    }
  });

  it("names the player's events and error codes as ExoEngine reads them", () => {
    const constant = (name: string): string | undefined => new RegExp(`const val ${name} = "([^"]*)"`).exec(playerRules)?.[1];
    for (const [name, event] of Object.entries(PLAYER_EVENTS)) expect(constant(name), name).toBe(event);
    expect(exoError(constant('VIDEO_UNSUPPORTED')!).kind).toBe('unsupported');
    expect(exoError(constant('SHELL_ERROR')!).kind).toBe('app');
  });

  it('reads every player event and track list the Kotlin tests pin, with its fields', () => {
    // Each JSON string literal of PlayerRulesTest.kt: Kotlin's escapes are JSON's.
    const pinned = [...playerRulesTest.matchAll(/"(\{\\"(?:[^"\\]|\\.)*)"/g)].map((match) => JSON.parse(`"${match[1]!}"`) as string);
    // The track lists and the stats (`playerTracks`, `playerStats`, step 101f) are read by their own
    // parsers; the rest are events.
    const lists = pinned.filter((value) => value.startsWith('{"audio":'));
    const stats = pinned.filter((value) => value.startsWith('{"width":'));
    const events = pinned.filter((value) => !value.startsWith('{"audio":') && !value.startsWith('{"width":'));
    expect(events.length).toBeGreaterThanOrEqual(10);
    expect(lists.length).toBeGreaterThanOrEqual(2);
    expect(stats.length).toBeGreaterThanOrEqual(2);
    // Every field of the stats, each as the engine reads it.
    for (const value of stats) expect(parseExoStats(value), value).toEqual(JSON.parse(value));
    for (const value of events) {
      const event = parseExoEvent(value);
      expect(event, value).not.toBeNull();
      const raw = JSON.parse(value) as Record<string, unknown>;
      expect(event!.t ?? event!.s, value).toBe(raw.t ?? raw.s);
      if (raw.status !== undefined) expect(event!.status, value).toBe(raw.status);
      if (raw.texts !== undefined) expect(event!.texts, value).toEqual(raw.texts);
    }
    for (const value of lists) expect(parseExoTracks(value), value).toEqual(JSON.parse(value));
  });

  it("writes a picked file as the adapter reads it, and a back-out as none (step 103a2b)", () => {
    const shellTest = readFileSync(fileURLToPath(new URL('../../../platforms/android/app/src/test/kotlin/net/lablo/player/ShellRulesTest.kt', import.meta.url)), 'utf8');
    const pinned = [...shellTest.matchAll(/"(\{\\"name(?:[^"\\]|\\.)*)"/g)].map((match) => JSON.parse(`"${match[1]!}"`) as string);
    expect(pinned.length).toBe(2);
    expect(parsePickedFile(pinned[0])).toEqual({ name: 'My "list".m3u', size: 2048, url: 'https://appassets.androidplatform.net/file/?id=a1b2' });
    expect(parsePickedFile(pinned[1])).toEqual({ name: 'playlist.m3u', size: 0, url: 'https://appassets.androidplatform.net/file/?id=c3' });
    expect(shellTest).toContain('assertEquals("{}", ShellRules.pickedJson(null');
    expect(parsePickedFile('{}')).toBeNull();
    // The address is served on the page's own host, where the page's fetch reaches it.
    expect(constant('FILE_PATH')).toBe('/file/');
    expect(constant('HOST')).toBe('appassets.androidplatform.net');
  });

  it("sends its events to the adapter's handler, with the adapter's name for Back", () => {
    expect(constant('HANDLER')).toBe(SHELL_EVENT_HANDLER);
    expect(constant('BACK_KEY')).toBe(BACK_KEY);
  });

  it('sends only events the adapter handles, and each of them', () => {
    const sent = new Set([...activity.matchAll(/sendEvent\("(\w+)"/g)].map((match) => match[1]));
    expect([...sent].sort()).toEqual(Object.keys(EVENTS).sort());
    // The system keyboard's two values, as the adapter reads them.
    expect(activity).toContain('if (now) "shown" else "hidden"');
  });
});
