import { describe, expect, it } from 'vitest';
import type { Clock, EngineEvent, EngineSource, PictureFit } from '@lablo/player';
import { NO_STATS, isDefinitive } from '@lablo/player';
import type { ShellBridge } from './shell';
import { ExoEngine, STOP_GUARD_MS, exoError, parseExoEvent, parseExoStats, parseExoTracks, shellRect } from './exo-engine';

/** A clock whose timers run when the test says. */
class TestClock implements Clock {
  private t = 0;
  private timers = new Map<number, { at: number; fn: () => void }>();
  private seq = 0;
  now(): number {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    this.timers.set(++this.seq, { at: this.t + ms, fn });
    return this.seq;
  }
  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }
  advance(ms: number): void {
    this.t += ms;
    for (const [id, timer] of [...this.timers]) {
      if (timer.at <= this.t) {
        this.timers.delete(id);
        timer.fn();
      }
    }
  }
}

/** The shell's player as the bridge gives it: every call noted; `answer` sends a `player` event up. */
function fakeShell(overrides: Partial<ShellBridge> = {}) {
  const calls: [string, ...unknown[]][] = [];
  let listener: ((value: string) => void) | null = null;
  let unsubscribed = 0;
  const shell: ShellBridge = {
    playerLoad: (...args) => void calls.push(['load', ...args]),
    playerStop: (seq) => void calls.push(['stop', seq]),
    playerPlay: () => void calls.push(['play']),
    playerPause: () => void calls.push(['pause']),
    playerSeek: (ms) => void calls.push(['seek', ms]),
    playerRect: (...args) => void calls.push(['rect', ...args]),
    playerFit: (fit) => void calls.push(['fit', fit]),
    playerMute: (muted) => void calls.push(['mute', muted]),
    playerPosition: () => 12_345,
    playerDuration: () => 600_000,
    ...overrides,
  };
  const events = (l: (value: string) => void): (() => void) => {
    listener = l;
    return () => {
      unsubscribed++;
      listener = null;
    };
  };
  const answer = (value: object | string): void => listener?.(typeof value === 'string' ? value : JSON.stringify(value));
  return { shell, events, calls, answer, unsubscribed: () => unsubscribed };
}

const LIVE: EngineSource = { url: 'http://provider.example/live/u/p/1.ts', container: 'ts', live: true };
const VOD: EngineSource = { url: 'http://provider.example/movie/u/p/9.mkv', container: 'mkv', live: false };

function setup(overrides: Partial<ShellBridge> = {}) {
  const fake = fakeShell(overrides);
  const clock = new TestClock();
  const engine = new ExoEngine(fake.shell, fake.events, { clock });
  const seen: (EngineEvent & { token: number })[] = [];
  engine.on((e) => void seen.push(e));
  return { ...fake, clock, engine, seen };
}

/** Whether a promise has settled yet, and how. */
async function state(promise: Promise<unknown>): Promise<'pending' | 'resolved' | 'rejected'> {
  let result: 'pending' | 'resolved' | 'rejected' = 'pending';
  promise.then(
    () => (result = 'resolved'),
    () => (result = 'rejected'),
  );
  await Promise.resolve();
  await Promise.resolve();
  return result;
}

describe('exoError: Media3 error codes as playback errors', () => {
  it.each([
    ['ERROR_CODE_IO_NETWORK_CONNECTION_FAILED', 'network'],
    ['ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT', 'network'],
    ['ERROR_CODE_IO_UNSPECIFIED', 'network'],
    ['ERROR_CODE_IO_FILE_NOT_FOUND', 'network'],
    ['ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE', 'network'],
    ['ERROR_CODE_IO_BAD_HTTP_STATUS', 'http'],
    ['ERROR_CODE_IO_CLEARTEXT_NOT_PERMITTED', 'app'],
    ['ERROR_CODE_IO_NO_PERMISSION', 'app'],
    ['ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED', 'unsupported'],
    ['ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED', 'unsupported'],
    ['ERROR_CODE_PARSING_CONTAINER_MALFORMED', 'decode'],
    ['ERROR_CODE_PARSING_MANIFEST_MALFORMED', 'decode'],
    ['ERROR_CODE_DECODER_INIT_FAILED', 'decode'],
    ['ERROR_CODE_DECODER_QUERY_FAILED', 'decode'],
    ['ERROR_CODE_DECODING_FAILED', 'decode'],
    ['ERROR_CODE_DECODING_RESOURCES_RECLAIMED', 'decode'],
    ['ERROR_CODE_DECODING_FORMAT_UNSUPPORTED', 'unsupported'],
    ['ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES', 'unsupported'],
    ['ERROR_CODE_AUDIO_TRACK_INIT_FAILED', 'decode'],
    ['ERROR_CODE_AUDIO_TRACK_WRITE_FAILED', 'decode'],
    ['ERROR_CODE_DRM_UNSPECIFIED', 'unsupported'],
    ['ERROR_CODE_DRM_SCHEME_UNSUPPORTED', 'unsupported'],
    ['ERROR_CODE_BEHIND_LIVE_WINDOW', 'stall'],
    ['ERROR_CODE_TIMEOUT', 'app'],
    ['ERROR_CODE_UNSPECIFIED', 'app'],
    ['ERROR_CODE_FAILED_RUNTIME_CHECK', 'app'],
    ['VIDEO_UNSUPPORTED', 'unsupported'],
    ['SHELL_ERROR', 'app'],
  ])('%s is %s, its name the code', (code, kind) => {
    expect(exoError(code)).toEqual({ kind, code });
  });

  it("is http with the server's status, which makes a 404 definitive and a 503 retried", () => {
    const notFound = exoError('ERROR_CODE_IO_BAD_HTTP_STATUS', 404);
    expect(notFound).toEqual({ kind: 'http', code: 'ERROR_CODE_IO_BAD_HTTP_STATUS', status: 404 });
    expect(isDefinitive(notFound)).toBe(true);
    expect(isDefinitive(exoError('ERROR_CODE_IO_BAD_HTTP_STATUS', 503))).toBe(false);
  });

  it('names an error with no code', () => {
    expect(exoError('')).toEqual({ kind: 'app', code: 'NO_DETAILS' });
  });
});

describe('parseExoEvent', () => {
  it('reads a load event, an error and a stop', () => {
    expect(parseExoEvent('{"t":7,"e":"ready"}')).toEqual({ t: 7, e: 'ready' });
    expect(parseExoEvent('{"t":3,"e":"error","code":"ERROR_CODE_IO_BAD_HTTP_STATUS","status":404}')).toEqual({ t: 3, e: 'error', code: 'ERROR_CODE_IO_BAD_HTTP_STATUS', status: 404 });
    expect(parseExoEvent('{"s":4,"e":"stopped","open":0}')).toEqual({ s: 4, e: 'stopped' });
  });

  it.each(['', 'nope', 'null', '[]', '7', '{"t":1}', '{"t":1,"e":"exploded"}'])('refuses %j', (value) => {
    expect(parseExoEvent(value)).toBeNull();
  });

  it('keeps only well-typed fields', () => {
    expect(parseExoEvent('{"t":"7","e":"ready","code":5,"status":"404","s":1.5}')).toEqual({ e: 'ready' });
  });

  it("reads the tracks' change and the cues on screen, each cue's text kept as it is (step 101f)", () => {
    expect(parseExoEvent('{"t":2,"e":"tracks"}')).toEqual({ t: 2, e: 'tracks' });
    expect(parseExoEvent('{"t":2,"e":"cues","texts":["Hello\\nthere",5,"\u2028"]}')).toEqual({ t: 2, e: 'cues', texts: ['Hello\nthere', '\u2028'] });
    expect(parseExoEvent('{"t":2,"e":"cues","texts":[]}')).toEqual({ t: 2, e: 'cues', texts: [] });
    expect(parseExoEvent('{"t":2,"e":"cues","texts":"Hello"}')).toEqual({ t: 2, e: 'cues' });
  });
});

describe("parseExoStats: the shell's stats (step 101f)", () => {
  it('reads each figure, a missing or broken one as nothing to say', () => {
    expect(parseExoStats('{"width":1280,"height":720,"videoCodec":"HEVC","audioChannels":6}')).toEqual({
      ...NO_STATS,
      width: 1280,
      height: 720,
      videoCodec: 'HEVC',
      audioChannels: 6,
    });
    expect(parseExoStats('{"width":-1,"height":"720","bitrate":-5,"droppedFrames":-3,"decodedFrames":"9","videoCodec":7,"audioCodec":null}')).toEqual(NO_STATS);
    expect(parseExoStats('{"width":1e999,"bitrate":0,"decodedBytes":12}')).toEqual({ ...NO_STATS, bitrate: 0, decodedBytes: 12 });
  });

  it('reads anything that is not an object as no stats', () => {
    for (const value of ['', 'null', '[1,2]', '"x"', '{', 42, null, undefined]) expect(parseExoStats(value), String(value)).toEqual(NO_STATS);
  });
});

describe("parseExoTracks: the shell's track lists (step 101f)", () => {
  it('reads each audio and text track, its language and label, and which one plays', () => {
    const value = JSON.stringify({
      audio: [
        { id: '1:0', lang: 'ara', label: 'عربي', selected: true },
        { id: '1:1', lang: 'eng', label: '', selected: false },
      ],
      text: [{ id: '3:0', lang: 'fr', label: 'Français', selected: false }],
    });
    expect(parseExoTracks(value)).toEqual({
      audio: [
        { id: '1:0', lang: 'ara', label: 'عربي', selected: true },
        { id: '1:1', lang: 'eng', label: '', selected: false },
      ],
      text: [{ id: '3:0', lang: 'fr', label: 'Français', selected: false }],
    });
  });

  it('marks a text track of pictures only when the shell says it is one (step 101f2)', () => {
    const value = JSON.stringify({
      audio: [],
      text: [
        { id: '2:0', lang: 'eng', label: 'PGS', selected: true, picture: true },
        { id: '3:0', lang: 'eng', label: '', selected: false, picture: 'true' },
        { id: '4:0', lang: 'eng', label: '', selected: false, picture: false },
      ],
    });
    const { text } = parseExoTracks(value);
    expect(text).toEqual([
      { id: '2:0', lang: 'eng', label: 'PGS', selected: true, picture: true },
      { id: '3:0', lang: 'eng', label: '', selected: false },
      { id: '4:0', lang: 'eng', label: '', selected: false },
    ]);
    expect(text.map((t) => 'picture' in t)).toEqual([true, false, false]);
  });

  it('leaves out a track with no id, and reads a missing language, label or choice as none', () => {
    const value = JSON.stringify({ audio: [{ id: '', lang: 'x' }, { lang: 'x' }, null, 'track', { id: '0:1', lang: 5, selected: 'yes' }], text: {} });
    expect(parseExoTracks(value)).toEqual({ audio: [{ id: '0:1', lang: '', label: '', selected: false }], text: [] });
  });

  it.each([undefined, null, 5, '', 'nope', 'null', '[]'])('is no tracks for %j', (value) => {
    expect(parseExoTracks(value)).toEqual({ audio: [], text: [] });
  });
});

describe('ExoEngine', () => {
  it("opens through the shell: the token, the address, the container, live, the start and radio's sound alone", () => {
    const { engine, calls } = setup();
    // Each load replaces the one before (which rejects as aborted).
    const aborted = (): undefined => undefined;
    void engine.load(LIVE, 1, { startMs: 5000 }).catch(aborted);
    void engine.load(VOD, 2, { startMs: 61_234.6 }).catch(aborted);
    void engine.load(VOD, 3, { audioOnly: true }).catch(aborted);
    void engine.load(VOD, 4, { startMs: -5 });
    expect(calls.filter((c) => c[0] === 'load')).toEqual([
      // A live stream opens at its live edge, whatever the start.
      ['load', 1, LIVE.url, 'ts', true, 0, false, -1, -1],
      ['load', 2, VOD.url, 'mkv', false, 61_235, false, -1, -1],
      ['load', 3, VOD.url, 'mkv', false, 0, true, -1, -1],
      ['load', 4, VOD.url, 'mkv', false, 0, false, -1, -1],
    ]);
    expect(engine.kind).toBe('exo');
  });

  it("hands the shell the load's buffer in ms, -1 for what it leaves to Media3", () => {
    const { engine, calls } = setup();
    const aborted = (): undefined => undefined;
    // Fast start, Stable, a fraction, and a config's nonsense.
    void engine.load(LIVE, 1, { buffer: { playSeconds: 5, resumeSeconds: null } }).catch(aborted);
    void engine.load(LIVE, 2, { buffer: { playSeconds: 10, resumeSeconds: 15 } }).catch(aborted);
    void engine.load(VOD, 3, { buffer: { playSeconds: 2.5004, resumeSeconds: 0 } }).catch(aborted);
    void engine.load(VOD, 4, { buffer: { playSeconds: -3, resumeSeconds: NaN } });
    expect(calls.filter((c) => c[0] === 'load').map((c) => c.slice(7))).toEqual([
      [5000, -1],
      [10_000, 15_000],
      [2500, 0],
      [-1, -1],
    ]);
  });

  it("resolves the load when its source is ready, and not on another load's answer", async () => {
    const { engine, answer } = setup();
    const load = engine.load(LIVE, 5);
    answer({ t: 4, e: 'ready' });
    expect(await state(load)).toBe('pending');
    answer({ t: 5, e: 'ready' });
    expect(await state(load)).toBe('resolved');
  });

  it('sends the first frame once, and it resolves a load that heard no ready', async () => {
    const { engine, answer, seen } = setup();
    const load = engine.load(LIVE, 1);
    answer({ t: 1, e: 'firstFrame' });
    answer({ t: 1, e: 'firstFrame' });
    expect(await state(load)).toBe('resolved');
    expect(seen).toEqual([{ type: 'firstFrame', token: 1 }]);
  });

  it('sends buffering, playing and the end with their token', () => {
    const { engine, answer, seen } = setup();
    void engine.load(VOD, 9);
    answer({ t: 9, e: 'ready' });
    answer({ t: 9, e: 'buffering' });
    answer({ t: 9, e: 'playing' });
    answer({ t: 9, e: 'ended' });
    expect(seen).toEqual([
      { type: 'buffering', token: 9 },
      { type: 'playing', token: 9 },
      { type: 'ended', token: 9 },
    ]);
  });

  it('rejects the load with an error before it was ready, HTTP status included, and sends no event', async () => {
    const { engine, answer, seen } = setup();
    const load = engine.load(LIVE, 2);
    answer({ t: 2, e: 'error', code: 'ERROR_CODE_IO_BAD_HTTP_STATUS', status: 404 });
    await expect(load).rejects.toEqual({ kind: 'http', code: 'ERROR_CODE_IO_BAD_HTTP_STATUS', status: 404 });
    expect(seen).toEqual([]);
  });

  it('sends a later error as an event, once', () => {
    const { engine, answer, seen } = setup();
    void engine.load(LIVE, 3);
    answer({ t: 3, e: 'ready' });
    answer({ t: 3, e: 'error', code: 'ERROR_CODE_IO_NETWORK_CONNECTION_FAILED' });
    answer({ t: 3, e: 'error', code: 'ERROR_CODE_DECODING_FAILED' });
    expect(seen).toEqual([{ type: 'error', error: { kind: 'network', code: 'ERROR_CODE_IO_NETWORK_CONNECTION_FAILED' }, token: 3 }]);
  });

  it('drops the events of a load it has left, and of none at all', () => {
    const { engine, answer, seen } = setup();
    answer({ t: 1, e: 'firstFrame' });
    void engine.load(LIVE, 1).catch(() => undefined);
    void engine.stop();
    answer({ t: 1, e: 'firstFrame' });
    void engine.load(LIVE, 2).catch(() => undefined);
    answer({ t: 1, e: 'playing' });
    answer({ t: 1, e: 'error', code: 'ERROR_CODE_UNSPECIFIED' });
    answer('not json');
    expect(seen).toEqual([]);
  });

  it("resolves a stop only once the shell answers it: the player released, its connections closed", async () => {
    const { engine, answer, calls } = setup();
    void engine.load(LIVE, 1).catch(() => undefined);
    const stop = engine.stop();
    expect(calls[calls.length - 1]).toEqual(['stop', 1]);
    expect(await state(stop)).toBe('pending');
    answer({ s: 1, e: 'stopped', open: 0 });
    expect(await state(stop)).toBe('resolved');
  });

  it("settles every earlier stop with a later stop's answer, and none after it", async () => {
    const { engine, answer } = setup();
    const first = engine.stop();
    const second = engine.stop();
    const third = engine.stop();
    answer({ s: 2, e: 'stopped', open: 0 });
    expect([await state(first), await state(second), await state(third)]).toEqual(['resolved', 'resolved', 'pending']);
  });

  it('resolves a stop the shell never answers after the guard, and not before', async () => {
    const { engine, clock } = setup();
    const stop = engine.stop();
    clock.advance(STOP_GUARD_MS - 1);
    expect(await state(stop)).toBe('pending');
    clock.advance(1);
    expect(await state(stop)).toBe('resolved');
  });

  it('rejects a pending load as aborted when it stops', async () => {
    const { engine } = setup();
    const load = engine.load(LIVE, 1);
    void engine.stop();
    await expect(load).rejects.toEqual({ kind: 'app', code: 'ABORTED' });
  });

  it('stops at once without a shell player, or when the call throws', async () => {
    expect(await state(setup({ playerStop: undefined }).engine.stop())).toBe('resolved');
    const throwing = setup({
      playerStop: () => {
        throw new Error('Java exception was raised during method invocation');
      },
    });
    expect(await state(throwing.engine.stop())).toBe('resolved');
  });

  it('fails a load without a shell player, or when the call throws', async () => {
    await expect(setup({ playerLoad: undefined }).engine.load(LIVE, 1)).rejects.toEqual({ kind: 'app', code: 'NO_SHELL' });
    const throwing = setup({
      playerLoad: () => {
        throw new Error('gone');
      },
    });
    await expect(throwing.engine.load(LIVE, 1)).rejects.toEqual({ kind: 'app', code: 'NO_SHELL' });
  });

  it('places the picture: the whole page, or a rect, in its CSS pixels', () => {
    const { engine, calls } = setup();
    engine.setRect('full');
    engine.setRect({ x: 100, y: 200, width: 640, height: 360 });
    expect(calls).toEqual([
      ['rect', 0, 0, 1920, 1080],
      ['rect', 100, 200, 640, 360],
    ]);
  });

  it("scales a phone's page into the shell's 1920-wide space: a rect by 1920 over its width, the whole page at its own size", () => {
    const fake = fakeShell();
    const page = { width: 360, height: 720 };
    const engine = new ExoEngine(fake.shell, fake.events, { clock: new TestClock(), page: () => page });
    engine.setRect('full');
    engine.setRect({ x: 0, y: 0, width: 360, height: 202.5 });
    page.width = 1920;
    page.height = 1080;
    engine.setRect('full');
    engine.setRect({ x: 10, y: 20, width: 30, height: 40 });
    expect(fake.calls).toEqual([
      ['rect', 0, 0, 1920, 3840],
      ['rect', 0, 0, 1920, 1080],
      ['rect', 0, 0, 1920, 1080],
      ['rect', 10, 20, 30, 40],
    ]);
  });

  it('keeps a TV page, and a page with no width yet, in the 1920 × 1080 space', () => {
    expect(shellRect('full', { width: 0, height: 0 })).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(shellRect({ x: 5, y: 6, width: 7, height: 8 }, { width: 1920, height: 1200 })).toEqual({ x: 5, y: 6, width: 7, height: 8 });
    expect(shellRect('full', { width: 1920, height: 1200 })).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(shellRect({ x: 40, y: 80, width: 400, height: 225 }, { width: 800, height: 1280 })).toEqual({ x: 96, y: 192, width: 960, height: 540 });
  });

  it('hands the shell the fit and the mute with nothing loaded, an unknown fit as contain, and survives a throwing shell', () => {
    const { engine, calls } = setup();
    engine.setFit('cover');
    engine.setFit('fill');
    engine.setFit('contain');
    engine.setFit('zoom' as PictureFit);
    engine.setMuted(true);
    engine.setMuted(false);
    expect(calls).toEqual([['fit', 'cover'], ['fit', 'fill'], ['fit', 'contain'], ['fit', 'contain'], ['mute', true], ['mute', false]]);
    const throwing = setup({
      playerFit: () => {
        throw new Error('bridge gone');
      },
      playerMute: () => {
        throw new Error('bridge gone');
      },
    });
    expect(() => throwing.engine.setFit('cover')).not.toThrow();
    expect(() => throwing.engine.setMuted(true)).not.toThrow();
    // An older shell without them: nothing to call.
    const old = setup({ playerFit: undefined, playerMute: undefined });
    expect(() => old.engine.setFit('cover')).not.toThrow();
    expect(() => old.engine.setMuted(true)).not.toThrow();
  });

  it("reads the shell's clock while a load is under way: 0 before, and for an answer that isn't a time", () => {
    expect(setup().engine.positionMs()).toBe(0);
    const { engine } = setup();
    void engine.load(VOD, 1);
    expect(engine.positionMs()).toBe(12_345);
    expect(engine.durationMs()).toBe(600_000);
    const odd = setup({ playerPosition: () => Number.NaN, playerDuration: () => -1 });
    void odd.engine.load(VOD, 1);
    expect(odd.engine.positionMs()).toBe(0);
    expect(odd.engine.durationMs()).toBe(0);
    const throwing = setup({
      playerPosition: () => {
        throw new Error('gone');
      },
    });
    void throwing.engine.load(VOD, 1);
    expect(throwing.engine.positionMs()).toBe(0);
  });

  it('seeks a load under way to a whole ms, and refuses with none', async () => {
    const { engine, calls } = setup();
    await expect(engine.seek(1000)).rejects.toEqual({ kind: 'app', code: 'NO_SEEK' });
    void engine.load(VOD, 1);
    await engine.seek(90_000.4);
    expect(calls[calls.length - 1]).toEqual(['seek', 90_000]);
  });

  it('pauses and plays a load under way', () => {
    const { engine, calls } = setup();
    engine.pause();
    void engine.load(VOD, 1);
    engine.pause();
    engine.play();
    expect(calls.slice(1)).toEqual([['pause'], ['play']]);
  });

  it('closes a live stream when the app hides and opens it again at its live edge, with a new first frame', async () => {
    const { engine, calls, answer, seen } = setup();
    // Nothing loaded: nothing to close or open.
    engine.suspend();
    engine.resume();
    expect(calls).toEqual([]);
    const load = engine.load(LIVE, 1, { buffer: { playSeconds: 5, resumeSeconds: null } });
    answer({ t: 1, e: 'ready' });
    answer({ t: 1, e: 'firstFrame' });
    await load;
    engine.suspend();
    // Twice is once; the shell answers the stop, with no one waiting for it.
    engine.suspend();
    answer({ s: 1, e: 'stopped', open: 0 });
    // The released player's late events reach no one, nor do the stats.
    answer({ t: 1, e: 'buffering' });
    expect(engine.stats()).toBe(NO_STATS);
    engine.resume();
    engine.resume();
    expect(calls.slice(1)).toEqual([
      ['stop', 1],
      ['load', 1, LIVE.url, 'ts', true, 0, false, 5000, -1],
    ]);
    answer({ t: 1, e: 'ready' });
    answer({ t: 1, e: 'firstFrame' });
    expect(seen.map((e) => e.type)).toEqual(['firstFrame', 'firstFrame']);
    expect(seen[1]!.token).toBe(1);
    // A later stop is its own, answered by its own number.
    const stop = engine.stop();
    expect(calls[calls.length - 1]).toEqual(['stop', 2]);
    answer({ s: 2, e: 'stopped', open: 0 });
    expect(await state(stop)).toBe('resolved');
  });

  it('opens a VOD again where the app hid it, or at its start before it moved', async () => {
    let position = 0;
    const { engine, calls, answer } = setup({ playerPosition: () => position });
    const load = engine.load(VOD, 4, { startMs: 30_000 });
    answer({ t: 4, e: 'firstFrame' });
    await load;
    // The shell hasn't read its clock yet: the request's start.
    engine.suspend();
    engine.resume();
    position = 95_432.4;
    engine.suspend();
    engine.resume();
    expect(calls.filter((c) => c[0] === 'load').map((c) => c[5])).toEqual([30_000, 30_000, 95_432]);
  });

  it('leaves a failed load closed when the app hides, and fails one the shell cannot open again', async () => {
    const failed = setup();
    const lost = failed.engine.load(LIVE, 1);
    failed.answer({ t: 1, e: 'error', code: 'ERROR_CODE_IO_NETWORK_CONNECTION_FAILED' });
    await expect(lost).rejects.toMatchObject({ kind: 'network' });
    failed.engine.suspend();
    failed.engine.resume();
    expect(failed.calls.map((c) => c[0])).toEqual(['load']);

    let opens = 0;
    const gone = setup({
      playerLoad: () => {
        if (++opens > 1) throw new Error('shell gone');
      },
    });
    const load = gone.engine.load(LIVE, 2);
    gone.answer({ t: 2, e: 'firstFrame' });
    await load;
    gone.engine.suspend();
    gone.engine.resume();
    expect(gone.seen.map((e) => (e.type === 'error' ? e.error : e.type))).toEqual(['firstFrame', { kind: 'app', code: 'NO_SHELL' }]);
    // Once: its later events change nothing.
    gone.answer({ t: 2, e: 'error', code: 'ERROR_CODE_IO_UNSPECIFIED' });
    expect(gone.seen).toHaveLength(2);
  });

  it("lists the shell's tracks while a load is under way, and none before or after (step 101f)", () => {
    const lists = { audio: [{ id: '1:0', lang: 'ara', label: '', selected: true }], text: [{ id: '2:0', lang: 'eng', label: '', selected: false }] };
    const { engine } = setup({ playerTracks: () => JSON.stringify(lists) });
    expect(engine.getTracks()).toEqual({ audio: [], text: [] });
    void engine.load(LIVE, 1).catch(() => undefined);
    expect(engine.getTracks()).toEqual(lists);
    // At the stop, before the shell's answer.
    void engine.stop();
    expect(engine.getTracks()).toEqual({ audio: [], text: [] });
    const broken = setup({
      playerTracks: () => {
        throw new Error('bridge gone');
      },
    });
    void broken.engine.load(LIVE, 1);
    expect(broken.engine.getTracks()).toEqual({ audio: [], text: [] });
  });

  it("switches the audio and text tracks through the shell, the stream's subtitles off as '', and answers what the shell answered", async () => {
    const asked: [string, string][] = [];
    const known = new Set(['1:1', '2:0', '']);
    const { engine } = setup({
      playerSelectAudio: (id) => (asked.push(['audio', id]), known.has(id)),
      playerSelectText: (id) => (asked.push(['text', id]), known.has(id)),
    });
    // Nothing to switch before a load.
    await expect(engine.selectAudio('1:1')).resolves.toBe(false);
    expect(asked).toEqual([]);
    void engine.load(LIVE, 1);
    await expect(engine.selectAudio('1:1')).resolves.toBe(true);
    await expect(engine.selectAudio('9:9')).resolves.toBe(false);
    await expect(engine.selectText('2:0')).resolves.toBe(true);
    await expect(engine.selectText(null)).resolves.toBe(true);
    expect(asked).toEqual([
      ['audio', '1:1'],
      ['audio', '9:9'],
      ['text', '2:0'],
      ['text', ''],
    ]);
    const odd = setup({ playerSelectAudio: () => 'true' as unknown as boolean, playerSelectText: () => { throw new Error('gone'); } });
    void odd.engine.load(LIVE, 1);
    await expect(odd.engine.selectAudio('1:1')).resolves.toBe(false);
    await expect(odd.engine.selectText('2:0')).resolves.toBe(false);
  });

  it("sends the tracks' change and the cues on screen with their token, and drops a left load's", () => {
    const { engine, answer, seen } = setup();
    void engine.load(LIVE, 1).catch(() => undefined);
    answer({ t: 1, e: 'tracks' });
    answer({ t: 1, e: 'cues', texts: ['Hello', 'there'] });
    answer({ t: 1, e: 'cues', texts: [] });
    answer({ t: 1, e: 'cues' });
    void engine.load(LIVE, 2);
    answer({ t: 1, e: 'cues', texts: ['Stale'] });
    answer({ t: 1, e: 'tracks' });
    expect(seen).toEqual([
      { type: 'tracks', token: 1 },
      { type: 'cues', texts: ['Hello', 'there'], token: 1 },
      { type: 'cues', texts: [], token: 1 },
      { type: 'cues', texts: [], token: 1 },
    ]);
  });

  it('switches tracks reliably and hands the text to the app, fits all three ways and mutes its own sound', () => {
    const { engine } = setup();
    expect(engine.caps).toMatchObject({ fits: ['contain', 'fill', 'cover'], mute: 'stream', trackSwitch: 'reliable', deliversSubtitleText: true });
  });

  it("reads the shell's stats from the first frame on, and none before, after a stop, or from a broken shell (step 101f)", async () => {
    const said = { width: 1920, height: 1080, bitrate: 4_500_000, droppedFrames: 3, decodedFrames: 250, decodedBytes: null, videoCodec: 'H264', audioCodec: 'AAC', audioChannels: 2 };
    let answerStats: () => unknown = () => JSON.stringify(said);
    const { engine, answer } = setup({ playerStats: () => answerStats() as string });
    expect(engine.stats()).toBe(NO_STATS);
    const load = engine.load(LIVE, 1);
    answer({ t: 1, e: 'ready' });
    await load;
    expect(engine.stats()).toBe(NO_STATS);
    answer({ t: 1, e: 'firstFrame' });
    expect(engine.stats()).toEqual(said);
    answerStats = () => {
      throw new Error('bridge gone');
    };
    expect(engine.stats()).toEqual(NO_STATS);
    answerStats = () => 'not json';
    expect(engine.stats()).toEqual(NO_STATS);
    void engine.stop();
    answerStats = () => JSON.stringify(said);
    expect(engine.stats()).toBe(NO_STATS);
  });

  it('stops listening when destroyed, and loads nothing more', async () => {
    const { engine, answer, seen, unsubscribed, calls } = setup();
    void engine.load(LIVE, 1).catch(() => undefined);
    engine.destroy();
    expect(unsubscribed()).toBe(1);
    expect(calls[calls.length - 1]).toEqual(['stop', 1]);
    answer({ t: 1, e: 'firstFrame' });
    expect(seen).toEqual([]);
    await expect(engine.load(LIVE, 2)).rejects.toEqual({ kind: 'app', code: 'DESTROYED' });
  });
});
