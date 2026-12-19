/**
 * ExoEngine (RELAY step 101e, PLAN-3 §101e, ADR-020 decisions 1 and 4): a `PlayerEngine` over the
 * shell's Media3 player (`ShellPlayer.kt`), which plays into a SurfaceView under the page. The page
 * keeps its player screen clear where the picture shows (`html[data-player='on']`, as for AVPlay).
 * One engine for the live list's preview and the full screen: `setRect` moves the picture. The
 * shell's rects are in a 1920-wide page's CSS pixels; a phone's page is as wide as the phone (step
 * 103b0), so its rects are scaled into that space and `'full'` is the page's own size (step 103c1).
 *
 * - **Commands** go down as the bridge's `player*` methods; each returns at once (the shell runs it on
 *   its main thread). **Events** come up as the shell's `player` event, a JSON object: `t` the load's
 *   token, `e` the event (`ExoEventName`), and for an error `code` and `status`.
 * - **`load()`** resolves when the source is first ready to play (or shows its first frame) and
 *   rejects with an error that comes before; later errors arrive as `error` events.
 * - **`stop()`** resolves only once the shell answers `stopped` for it: the player is released and its
 *   connections are closed (providers often allow one). A shell that never answers can't hold the app:
 *   after `STOP_GUARD_MS` it resolves all the same.
 * - **Retries** belong to the controller: the shell turns Media3's own off for live streams.
 * - **Errors:** Media3's error code names sorted into `PlaybackErrorKind`s (`exoError`), the HTTP
 *   status included.
 * - **Tracks** (step 101f): the shell lists Media3's audio and text tracks (`playerTracks`, JSON) and
 *   says `tracks` when they change; a selection is an override on the shell's side. Text subtitles come
 *   up as `cues` events, the cues on screen at each change, which the app's overlay draws
 *   (`deliversSubtitleText`); text is off at each load until the page picks a track.
 * - Picture subtitles (DVB, PGS) never reach the page: the shell draws them over the picture, and a
 *   picture track's `cues` events carry no text (step 101f part 2).
 * - Fits (`contain`, `fill`, `cover`) and mute (the player's own volume) are the shell's, kept for
 *   every later load (step 101f part 3).
 * - **Stats** (step 101f part 3): Media3's formats and decoder counters, as the shell read them at
 *   its last tick (`playerStats`, JSON): the size, the declared bitrate, the codecs, the channels, the
 *   frames shown and dropped. No byte count.
 * - **Buffers:** the load's `EngineBuffer` goes down with it, in ms (-1: Media3's own); the shell
 *   also caps the bytes held by the device's memory class.
 * - **Leaving the app** (`suspend`/`resume`) closes the stream and opens it again, as the `<video>`
 *   does on webOS: a live stream at its live edge, a VOD or catch-up where it was. A paused player
 *   would hold the provider's one connection while the app is away, a TS stream has no live edge
 *   to seek back to, and the controller waits for a new first frame after `resume()`.
 */
import type { Clock, EngineCaps, EngineEvent, EngineSource, EngineStats, LoadOptions, PictureFit, PlaybackError, PlayerEngine, Rect, Track } from '@lablo/player';
import { NO_STATS, SYSTEM_CLOCK } from '@lablo/player';
import type { ShellBridge } from './shell';

/** How long `stop()` waits for the shell's answer (its own wait for the connections is 2 s). */
export const STOP_GUARD_MS = 5000;

/** The player's events, as the shell names them (`PlayerRules.kt`). */
export type ExoEventName = 'ready' | 'firstFrame' | 'buffering' | 'playing' | 'ended' | 'error' | 'stopped' | 'tracks' | 'cues';

const EVENT_NAMES: readonly ExoEventName[] = ['ready', 'firstFrame', 'buffering', 'playing', 'ended', 'error', 'stopped', 'tracks', 'cues'];

/** One `player` event, read. */
export interface ExoEvent {
  readonly e: ExoEventName;
  /** The load's token (every event but `stopped`). */
  readonly t?: number;
  /** A stop's own number (`stopped`). */
  readonly s?: number;
  /** An error's code: Media3's error code name, or the shell's own. */
  readonly code?: string;
  /** An error's HTTP status, when the server answered one. */
  readonly status?: number;
  /** The text cues on screen now (`cues`). */
  readonly texts?: readonly string[];
}

const isInteger = (value: unknown): value is number => typeof value === 'number' && Math.floor(value) === value;

/** A `player` event's value, or null when it isn't one (a broken or unknown answer). */
export function parseExoEvent(value: string): ExoEvent | null {
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const name = r.e as ExoEventName;
  if (EVENT_NAMES.indexOf(name) === -1) return null;
  const event: { -readonly [K in keyof ExoEvent]: ExoEvent[K] } = { e: name };
  if (isInteger(r.t)) event.t = r.t;
  if (isInteger(r.s)) event.s = r.s;
  if (typeof r.code === 'string') event.code = r.code;
  if (isInteger(r.status)) event.status = r.status;
  if (Array.isArray(r.texts)) event.texts = r.texts.filter((text): text is string => typeof text === 'string');
  return event;
}

/** Errors in families that sort elsewhere: the format can't be played here (never retried on the URL). */
const UNSUPPORTED = [
  'ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED',
  'ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED',
  'ERROR_CODE_DECODING_FORMAT_UNSUPPORTED',
  'ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES',
  // The shell's own: a stream whose pictures no decoder of the device can show.
  'VIDEO_UNSUPPORTED',
];
/** The app's own fault: a setting of ours, not the stream's. */
const APP = ['ERROR_CODE_IO_CLEARTEXT_NOT_PERMITTED', 'ERROR_CODE_IO_NO_PERMISSION'];

/**
 * A Media3 error (`PlaybackException.getErrorCodeName()`) as a `PlaybackError`; the name stays the code.
 * An HTTP status makes it `http`. The "unsupported" names (and DRM: Lablo plays none) are `unsupported`;
 * falling behind a live window is a `stall` (the controller reopens at the live edge); the rest of
 * the IO family is `network`, parsing, decoding and the audio output are `decode`, and anything else
 * (the shell's own errors among them) is `app`.
 */
export function exoError(code: string, status?: number): PlaybackError {
  const name = code === '' ? 'NO_DETAILS' : code;
  if (status !== undefined) return { kind: 'http', code: name, status };
  if (name === 'ERROR_CODE_IO_BAD_HTTP_STATUS') return { kind: 'http', code: name };
  if (UNSUPPORTED.indexOf(name) !== -1 || name.indexOf('ERROR_CODE_DRM_') === 0) return { kind: 'unsupported', code: name };
  if (name === 'ERROR_CODE_BEHIND_LIVE_WINDOW') return { kind: 'stall', code: name };
  if (APP.indexOf(name) !== -1) return { kind: 'app', code: name };
  if (name.indexOf('ERROR_CODE_IO_') === 0) return { kind: 'network', code: name };
  if (name.indexOf('ERROR_CODE_PARSING_') === 0 || name.indexOf('ERROR_CODE_DECOD') === 0 || name.indexOf('ERROR_CODE_AUDIO_TRACK_') === 0) return { kind: 'decode', code: name };
  return { kind: 'app', code: name };
}

/** Where the shell's `player` events go: the adapter hands each value to the listener; returns its removal. */
export type ExoEvents = (listener: (value: string) => void) => () => void;

export interface ExoEngineOptions {
  readonly clock?: Clock;
  readonly stopGuardMs?: number;
  /** The page's size in its CSS pixels, read at each `setRect` (default: the document's, else 1920 × 1080). */
  readonly page?: () => PageSize;
}

export interface PageSize {
  readonly width: number;
  readonly height: number;
}

/** The width of the page the shell's rects are in (`PlayerRules.PAGE_WIDTH`): a TV's. */
export const SHELL_PAGE_WIDTH = 1920;

/** The document's size, or a TV's without one. */
function documentPage(): PageSize {
  if (typeof document === 'undefined') return { width: FULL.width, height: FULL.height };
  const root = document.documentElement;
  return { width: root.clientWidth, height: root.clientHeight };
}

/**
 * `r` in the shell's space: a TV's page (1920 wide) as it is, `'full'` its 1920 × 1080; another
 * page's rect scaled by 1920 over its width, `'full'` the page's own size scaled so.
 */
export function shellRect(r: Rect | 'full', page: PageSize): Rect {
  if (page.width === SHELL_PAGE_WIDTH || page.width <= 0) return r === 'full' ? FULL : r;
  const box = r === 'full' ? { x: 0, y: 0, width: page.width, height: page.height } : r;
  const scale = SHELL_PAGE_WIDTH / page.width;
  return { x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale };
}

/** One `load()`: its token, what it opened (to open it again after the app hid) and how far it got. */
interface Load {
  readonly token: number;
  readonly source: EngineSource;
  readonly opts: LoadOptions;
  /** Where a VOD or catch-up opens: the request's start, then where the app hid it. */
  startMs: number;
  settle: { readonly resolve: () => void; readonly reject: (error: PlaybackError) => void } | null;
  framed: boolean;
  failed: boolean;
  /** The app hid it: the shell's player is released until `resume()` opens it again. */
  suspended: boolean;
}

/** A buffer's seconds in the shell's ms: -1 for none given (Media3's own). */
function bufferMs(seconds: number | null | undefined): number {
  return typeof seconds === 'number' && isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : -1;
}

/** A count or size the shell reads back, or `null` when it said none. */
function count(value: unknown): number | null {
  return typeof value === 'number' && isFinite(value) && value >= 0 ? value : null;
}

/** The shell's stats (`playerStats`, step 101f), read: a field it didn't say is the engine's "nothing to say". */
export function parseExoStats(value: unknown): EngineStats {
  let raw: unknown = null;
  try {
    if (typeof value === 'string') raw = JSON.parse(value);
  } catch {
    raw = null;
  }
  if (typeof raw !== 'object' || raw === null) return NO_STATS;
  const r = raw as Record<string, unknown>;
  return {
    width: count(r.width) ?? 0,
    height: count(r.height) ?? 0,
    bitrate: count(r.bitrate),
    droppedFrames: count(r.droppedFrames),
    decodedFrames: count(r.decodedFrames),
    decodedBytes: count(r.decodedBytes),
    videoCodec: typeof r.videoCodec === 'string' ? r.videoCodec : '',
    audioCodec: typeof r.audioCodec === 'string' ? r.audioCodec : '',
    audioChannels: count(r.audioChannels),
  };
}

const ABORTED: PlaybackError = { kind: 'app', code: 'ABORTED' };
const DESTROYED: PlaybackError = { kind: 'app', code: 'DESTROYED' };
const NO_SHELL: PlaybackError = { kind: 'app', code: 'NO_SHELL' };
const NO_SEEK: PlaybackError = { kind: 'app', code: 'NO_SEEK' };
const FULL: Rect = { x: 0, y: 0, width: 1920, height: 1080 };

/** Calls the shell; whether the call went through. A thrown error is the shell's (it holds no address). */
function attempt(call: () => void): boolean {
  try {
    call();
    return true;
  } catch {
    return false;
  }
}

/** A number the shell reads back, or `fallback` when the call fails or answers something else. */
function readNumber(call: () => unknown, fallback: number): number {
  try {
    const value = call();
    return typeof value === 'number' && isFinite(value) && value >= 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

/** A shell answer that must be `true`: anything else, or a throw, is no. */
function said(call: () => unknown): boolean {
  try {
    return call() === true;
  } catch {
    return false;
  }
}

function tracksOf(list: unknown): Track[] {
  const out: Track[] = [];
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue;
    const t = item as Record<string, unknown>;
    if (typeof t.id !== 'string' || t.id === '') continue;
    const track: Track = { id: t.id, lang: typeof t.lang === 'string' ? t.lang : '', label: typeof t.label === 'string' ? t.label : '', selected: t.selected === true };
    // Pictures the shell draws (step 101f2): said only when so.
    out.push(t.picture === true ? { ...track, picture: true } : track);
  }
  return out;
}

/** The shell's track lists (`playerTracks`), read: a track with no id, or anything that isn't a list, is left out. */
export function parseExoTracks(value: unknown): { audio: Track[]; text: Track[] } {
  let raw: unknown = null;
  try {
    if (typeof value === 'string') raw = JSON.parse(value);
  } catch {
    raw = null;
  }
  if (typeof raw !== 'object' || raw === null) return { audio: [], text: [] };
  const r = raw as Record<string, unknown>;
  return { audio: tracksOf(r.audio), text: tracksOf(r.text) };
}

export class ExoEngine implements PlayerEngine {
  readonly kind = 'exo' as const;
  readonly caps: EngineCaps = { maxHeight: 2160, trackSwitch: 'reliable', deliversSubtitleText: true, preloadSlots: 0, rates: [1], fits: ['contain', 'fill', 'cover'], mute: 'stream' };
  private readonly clock: Clock;
  private readonly stopGuardMs: number;
  private readonly page: () => PageSize;
  private listeners: ((e: EngineEvent & { readonly token: number }) => void)[] = [];
  private cur: Load | null = null;
  private stopSeq = 0;
  /** Stops waiting for the shell's answer. */
  private stops: { readonly seq: number; readonly done: () => void }[] = [];
  private destroyed = false;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly shell: ShellBridge,
    events: ExoEvents,
    options: ExoEngineOptions = {},
  ) {
    this.clock = options.clock ?? SYSTEM_CLOCK;
    this.stopGuardMs = options.stopGuardMs ?? STOP_GUARD_MS;
    this.page = options.page ?? documentPage;
    this.unsubscribe = events((value) => this.onEvent(value));
  }

  load(source: EngineSource, token: number, opts: LoadOptions = {}): Promise<void> {
    if (this.destroyed) return Promise.reject(DESTROYED);
    if (this.shell.playerLoad === undefined) return Promise.reject(NO_SHELL);
    // The controller always stops first; a load without one replaces the old source.
    this.drop();
    return new Promise<void>((resolve, reject) => {
      const start = opts.startMs;
      const startMs = !source.live && start !== undefined && start > 0 ? Math.round(start) : 0;
      const load: Load = { token, source, opts, startMs, settle: { resolve, reject }, framed: false, failed: false, suspended: false };
      this.cur = load;
      if (!this.open(load)) {
        this.cur = null;
        reject(NO_SHELL);
      }
    });
  }

  /** Has the shell open `load` (again after the app hid it); whether the call went through. */
  private open(load: Load): boolean {
    const shell = this.shell;
    const open = shell.playerLoad;
    const { source, opts } = load;
    const buffer = opts.buffer;
    return (
      open !== undefined &&
      attempt(() => open.call(shell, load.token, source.url, source.container, source.live, load.startMs, opts.audioOnly === true, bufferMs(buffer?.playSeconds), bufferMs(buffer?.resumeSeconds)))
    );
  }

  /** Has the shell release its player, with no one waiting for the answer. */
  private close(): void {
    const shell = this.shell;
    const seq = ++this.stopSeq;
    attempt(() => shell.playerStop?.(seq));
  }

  stop(): Promise<void> {
    this.drop();
    const shell = this.shell;
    const close = shell.playerStop;
    if (close === undefined) return Promise.resolve();
    const seq = ++this.stopSeq;
    return new Promise<void>((resolve) => {
      let timer: unknown = null;
      const done = (): void => {
        this.clock.clearTimeout(timer);
        this.stops = this.stops.filter((stop) => stop.seq !== seq);
        resolve();
      };
      this.stops.push({ seq, done });
      timer = this.clock.setTimeout(done, this.stopGuardMs);
      if (!attempt(() => close.call(shell, seq))) done();
    });
  }

  play(): void {
    if (this.cur !== null) attempt(() => this.shell.playerPlay?.());
  }

  pause(): void {
    if (this.cur !== null) attempt(() => this.shell.playerPause?.());
  }

  seek(ms: number): Promise<void> {
    const shell = this.shell;
    const seekTo = shell.playerSeek;
    if (this.cur === null || seekTo === undefined) return Promise.reject(NO_SEEK);
    return attempt(() => seekTo.call(shell, Math.max(0, Math.round(ms)))) ? Promise.resolve() : Promise.reject(NO_SEEK);
  }

  /** The shell keeps the rect for every later load: in its 1920-wide space (`shellRect`). */
  setRect(r: Rect | 'full'): void {
    const box = shellRect(r, this.page());
    attempt(() => this.shell.playerRect?.(box.x, box.y, box.width, box.height));
  }

  /** The shell keeps it for every later load: `cover`'s decoder crops the picture to the rect. */
  setFit(fit: PictureFit): void {
    const kept = this.caps.fits.indexOf(fit) === -1 ? 'contain' : fit;
    attempt(() => this.shell.playerFit?.(kept));
  }

  /** The player's own volume (`stream`); the shell keeps it for every later load. */
  setMuted(muted: boolean): void {
    attempt(() => this.shell.playerMute?.(muted));
  }

  getTracks(): { audio: Track[]; text: Track[] } {
    if (this.cur === null) return { audio: [], text: [] };
    const shell = this.shell;
    let value: unknown = null;
    attempt(() => {
      value = shell.playerTracks?.();
    });
    return parseExoTracks(value);
  }

  selectAudio(id: string): Promise<boolean> {
    const shell = this.shell;
    return Promise.resolve(this.cur !== null && said(() => shell.playerSelectAudio?.(id)));
  }

  /** `null` turns the stream's subtitles off (the shell's '' ). */
  selectText(id: string | null): Promise<boolean> {
    const shell = this.shell;
    return Promise.resolve(this.cur !== null && said(() => shell.playerSelectText?.(id ?? '')));
  }

  positionMs(): number {
    return this.cur === null ? 0 : readNumber(() => this.shell.playerPosition?.(), 0);
  }

  durationMs(): number {
    return this.cur === null ? 0 : readNumber(() => this.shell.playerDuration?.(), 0);
  }

  /** From the first frame on, what the shell read at its last tick; nothing before. */
  stats(): EngineStats {
    const load = this.cur;
    if (load === null || !load.framed) return NO_STATS;
    const shell = this.shell;
    let value: unknown = null;
    attempt(() => {
      value = shell.playerStats?.();
    });
    return parseExoStats(value);
  }

  /**
   * The app hides: the shell releases the player and its connection. A VOD or catch-up keeps where
   * it was, to open there again.
   */
  suspend(): void {
    const load = this.cur;
    if (load === null || load.failed || load.suspended) return;
    if (!load.source.live) {
      const at = this.positionMs();
      if (at > 0) load.startMs = Math.round(at);
    }
    load.suspended = true;
    load.framed = false;
    this.close();
  }

  /** The app is back: the stream opens again, with a new first frame (a live one at its live edge). */
  resume(): void {
    const load = this.cur;
    if (load === null || !load.suspended) return;
    load.suspended = false;
    if (!this.open(load)) {
      load.failed = true;
      this.emit(load.token, { type: 'error', error: NO_SHELL });
    }
  }

  on(cb: (e: EngineEvent & { readonly token: number }) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((listener) => listener !== cb);
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    void this.stop();
    this.destroyed = true;
    this.listeners = [];
    this.unsubscribe();
  }

  /** Ends the load under way: a pending `load()` rejects. */
  private drop(): void {
    const load = this.cur;
    this.cur = null;
    if (load?.settle) {
      const { reject } = load.settle;
      load.settle = null;
      reject(ABORTED);
    }
  }

  private emit(token: number, event: EngineEvent): void {
    for (const listener of [...this.listeners]) listener({ ...event, token });
  }

  private onEvent(value: string): void {
    const event = parseExoEvent(value);
    if (event === null) return;
    if (event.e === 'stopped') {
      // A stop's answer settles it and every earlier stop.
      const answered = event.s ?? 0;
      for (const stop of this.stops.filter((s) => s.seq <= answered)) stop.done();
      return;
    }
    const load = this.cur;
    // An event of a load the controller has left (fast zapping), or of the player released when the
    // app hid, changes nothing.
    if (load === null || event.t !== load.token || load.suspended) return;
    switch (event.e) {
      case 'ready':
        this.settle(load);
        break;
      case 'firstFrame':
        this.settle(load);
        if (!load.framed) {
          load.framed = true;
          this.emit(load.token, { type: 'firstFrame' });
        }
        break;
      case 'buffering':
      case 'playing':
      case 'ended':
      case 'tracks':
        this.emit(load.token, { type: event.e });
        break;
      case 'cues':
        this.emit(load.token, { type: 'cues', texts: event.texts ?? [] });
        break;
      case 'error': {
        if (load.failed) return;
        load.failed = true;
        const error = exoError(event.code ?? '', event.status);
        const settle = load.settle;
        load.settle = null;
        if (settle !== null) settle.reject(error);
        else this.emit(load.token, { type: 'error', error });
        break;
      }
    }
  }

  private settle(load: Load): void {
    const settle = load.settle;
    load.settle = null;
    settle?.resolve();
  }
}
