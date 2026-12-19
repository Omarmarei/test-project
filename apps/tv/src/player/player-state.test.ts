import type { Signal } from '@preact/signals';
import { computed, effect, signal } from '@preact/signals';
import type { CatalogItem, ContentKey } from '@lablo/core';
import type { EpgNowNext, ProfileEdit } from '@lablo/data';
import type { FavouriteList } from '@lablo/data/client';
import type { Intent, LifecycleEvent } from '@lablo/platform-api';
import type { PictureMode, PlaybackFailure, PlayerState, PlayerStatus, PlayerTracks, PlayOptions, PlayRequest, Rect, StreamStats, SubtitleView } from '@lablo/player';
import { NO_STATS, NO_TRACKS } from '@lablo/player';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { Refusal } from '../gate/gate-state';
import type { LiveRow, Timers } from '../live/live-state';
import { SAVE_EVERY_MS } from '../movies/movie-progress';
import type { ArchiveProgramme } from './catchup';
import { HELD_PRESSES, JUMP_STEP_MS, MOVIE_STEP_MS } from './catchup';
import type { EpisodeMark, MoviePlay, PlayerLike, PlayerOptions, ZapList } from './player-state';
import {
  ACTIONS,
  CHANNEL_ACTIONS,
  DIGITS_MS,
  EDIT_ACTION,
  FAVOURITE_ACTION,
  GO_LIVE_ACTION,
  HOLD_MS,
  INFO_MS,
  LIVE_EDGE_MS,
  MISSING_MS,
  MOVIE_ACTIONS,
  MOVIE_SLEEP_ACTION,
  MOVIE_STATS_ACTION,
  NEWEST_MS,
  NEXT_COUNTDOWN_S,
  NEXT_TICK_MS,
  PICTURE_ACTION,
  PLAY_ON_MS,
  POSITION_MS,
  SEEK_DELAY_MS,
  START_OVER_ACTION,
  TRACKS_ACTION,
  ZAP_DELAY_MS,
  BLOCKLIST_REFUSAL,
  createPlayer,
  liveRequest,
} from './player-state';
import { STATS_MS } from './stream-info';
import type { SubtitleSize } from './track-menu';
import { DEFAULT_SUBTITLE_SIZE, DELAY_STEP_MS, MAX_DELAY_MS, MENU_ROWS } from './track-menu';
import type { SleepControl } from './watch-guard';
import { PROMPT_SECONDS, PROMPT_TICK_MS } from './watch-guard';

const COUNT = 20;

function row(i: number): LiveRow {
  const item: CatalogItem = {
    key: `x:s1:live:${i}`,
    src: 's1',
    kind: 'live',
    name: `Channel ${i}`,
    normName: '',
    group: '',
    url: `http://panel.test/live/u/p/${100 + i}.ts`,
    logo: null,
    epgId: null,
    tvgName: null,
    matchName: null,
    chno: null,
    tvgShift: 0,
    catchup: null,
    radio: false,
    hints: null,
  };
  return { item, number: i + 1 };
}

/** The live screen's list: rows `0…COUNT-1`, those in `loaded` known at once; loads and searches held until the test answers. */
class FakeList implements ZapList {
  readonly loaded = new Set<number>([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  /** A row that is a radio channel (step 37b; `-1`: none). */
  radioAt = -1;
  /** Rows that show another row's channel (step 67c: a refresh moved it there). */
  readonly shows = new Map<number, number>();
  readonly loads: { index: number; resolve: () => void }[] = [];
  /** One read per row while it is on its way (the live screen joins reads of a chunk). */
  private readonly reading = new Map<number, Promise<LiveRow | null>>();
  readonly finds: { n: number; answer: (found: number | LiveRow) => void; fail: () => void }[] = [];
  readonly locates: { key: ContentKey; guess: number; answer: (index: number) => void; fail: () => void }[] = [];
  readonly guides = new Map<ContentKey, EpgNowNext>();
  readonly asked: ContentKey[] = [];
  /** The live screen's list is in (else it has no rows to zap through). */
  ready = true;

  count(): number {
    return this.ready ? COUNT : 0;
  }

  row(index: number): LiveRow | null {
    if (!this.loaded.has(index)) return null;
    const shown = row(this.shows.get(index) ?? index);
    return index === this.radioAt ? { item: { ...shown.item, radio: true }, number: shown.number } : shown;
  }

  load(index: number): Promise<LiveRow | null> {
    if (this.loaded.has(index)) return Promise.resolve(row(index));
    const running = this.reading.get(index);
    if (running !== undefined) return running;
    const read = new Promise<LiveRow | null>((resolve) => {
      this.loads.push({
        index,
        resolve: () => {
          this.reading.delete(index);
          if (index >= 0 && index < COUNT) this.loaded.add(index);
          resolve(index >= 0 && index < COUNT ? row(index) : null);
        },
      });
    });
    this.reading.set(index, read);
    return read;
  }

  find(n: number): Promise<number | LiveRow> {
    return new Promise((resolve, reject) => {
      this.finds.push({ n, answer: resolve, fail: () => reject(new Error('read failed')) });
    });
  }

  locate(key: ContentKey, guess: number): Promise<number> {
    return new Promise((resolve, reject) => {
      this.locates.push({ key, guess, answer: resolve, fail: () => reject(new Error('read failed')) });
    });
  }

  guide(key: ContentKey): EpgNowNext | undefined {
    return this.guides.get(key);
  }

  askGuide(key: ContentKey): void {
    this.asked.push(key);
  }
}

const IDLE: PlayerStatus = { state: 'idle', session: 0, key: null, container: null, attempt: 0, failure: null, tracks: NO_TRACKS };
const NOT_FOUND: PlaybackFailure = { category: 'provider', code: 'PRV-HTTP-404', detail: 'MEDIA_ERR_SRC_NOT_SUPPORTED', account: null };

/** The controller, as the player sees it: it records plays and stops, and the test sets its state. */
class FakeController implements PlayerLike {
  status: PlayerStatus = IDLE;
  readonly plays: PlayRequest[] = [];
  stops = 0;
  /** The stream's tracks, in every status from `set` on. */
  tracks: PlayerTracks = NO_TRACKS;
  /** Track switches the menu asked for, answered by the test. */
  readonly switches: { readonly call: string; readonly answer: (ok: boolean) => void }[] = [];
  private listeners: ((status: PlayerStatus) => void)[] = [];
  subtitles: SubtitleView = { feed: null, cues: [] };
  /** The timings the menu set. */
  readonly delays: number[] = [];
  /** The content playing's timing; a play sets the one in `delayFor` (else 0), like the controller. */
  subtitleDelay = 0;
  readonly delayFor: Record<string, number> = {};
  private subtitleListeners: ((view: SubtitleView) => void)[] = [];
  /** What `stats()` answers, and how often it was asked. */
  statsValue: StreamStats | null = null;
  statsReads = 0;
  /** The modes the engine can show, and each mode the player asked for. */
  pictureModes: PictureMode[] = ['fit', 'zoom', 'stretch', '4:3'];
  readonly pictures: PictureMode[] = [];
  /** The stream's container in every status from `set` on (`hls`: a catch-up seeks inside it). */
  container: PlayerStatus['container'] = 'ts';
  /** The media time a picture shows at; each seek asked for, answered by `seekOk`; pauses and resumes. */
  media = 0;
  readonly seeks: number[] = [];
  seekOk = true;
  readonly pauses: string[] = [];
  /** The length a VOD shows (step 26c), and each play's options. */
  duration = 0;
  readonly options: PlayOptions[] = [];
  /** Each preview box the player set (step 67b), and its calls in order with the plays, the stops and the page's changes. */
  readonly boxes: (Rect | null)[] = [];
  readonly order: string[] = [];

  setPreview(box: Rect | null): void {
    this.boxes.push(box);
    this.order.push(box === null ? 'box none' : `box ${box.x},${box.y},${box.width},${box.height}`);
  }

  durationMs(): number {
    const state = this.status.state;
    return state === 'playing' || state === 'paused' || state === 'buffering' ? this.duration : 0;
  }

  pause(): void {
    this.pauses.push('pause');
    if (this.status.state === 'playing' || this.status.state === 'buffering') this.set('paused');
  }

  resume(): void {
    this.pauses.push('resume');
    if (this.status.state === 'paused') this.set('playing');
  }

  positionMs(): number {
    const state = this.status.state;
    return state === 'playing' || state === 'paused' || state === 'buffering' ? this.media : 0;
  }

  seek(ms: number): Promise<boolean> {
    this.seeks.push(ms);
    if (this.seekOk) this.media = ms;
    return Promise.resolve(this.seekOk);
  }

  setPicture(mode: PictureMode): PictureMode {
    this.pictures.push(mode);
    return this.pictureModes.indexOf(mode) === -1 ? 'fit' : mode;
  }

  stats(): StreamStats | null {
    this.statsReads += 1;
    return this.statsValue;
  }

  subscribeSubtitles(listener: (view: SubtitleView) => void): () => void {
    this.subtitleListeners.push(listener);
    return () => {
      this.subtitleListeners = this.subtitleListeners.filter((l) => l !== listener);
    };
  }

  /** What to draw, published like the controller does. */
  setSubtitles(view: SubtitleView): void {
    this.subtitles = view;
    for (const listener of this.subtitleListeners.slice()) listener(view);
  }

  get subtitleListening(): number {
    return this.subtitleListeners.length;
  }

  setSubtitleDelay(ms: number): void {
    this.delays.push(ms);
  }

  subscribe(listener: (status: PlayerStatus) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  get listening(): number {
    return this.listeners.length;
  }

  play(req: PlayRequest, opts: PlayOptions = {}): Promise<void> {
    this.plays.push(req);
    this.order.push(`play ${req.key}`);
    this.options.push(opts);
    this.subtitleDelay = this.delayFor[req.key] ?? 0;
    this.set('opening', null, req.key);
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.stops += 1;
    this.order.push('stop');
    this.set('idle', null, null);
    return Promise.resolve();
  }

  /** The blocklist asked again (step 30c3b): how often. */
  checks = 0;

  checkBlocklist(): void {
    this.checks += 1;
  }

  set(state: PlayerState, failure: PlaybackFailure | null = null, key: ContentKey | null = this.status.key): void {
    this.status = { state, session: this.status.session + (state === 'opening' && failure === null ? 1 : 0), key, container: this.container, attempt: 0, failure, tracks: this.tracks };
    for (const listener of this.listeners.slice()) listener(this.status);
  }

  /** New track lists, published like the controller does (the state stays). */
  setTracks(tracks: PlayerTracks): void {
    this.tracks = tracks;
    this.set(this.status.state, this.status.failure);
  }

  selectAudio(id: string): Promise<boolean> {
    return new Promise((resolve) => this.switches.push({ call: `audio ${id}`, answer: resolve }));
  }

  selectText(id: string | null): Promise<boolean> {
    return new Promise((resolve) => this.switches.push({ call: `text ${String(id)}`, answer: resolve }));
  }

  calls(): string[] {
    return this.switches.map((s) => s.call);
  }

  /** The rows played, by their stream URL's id. */
  played(): number[] {
    return this.plays.map((p) => Number(/(\d+)\.ts$/.exec(p.candidates[0]!.url)![1]) - 100);
  }
}

function manualTimers() {
  let now = 0;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: Timers = {
    set: (run, ms) => {
      seq += 1;
      queue.push({ id: seq, at: now + ms, run });
      return seq;
    },
    clear: (handle) => {
      const i = queue.findIndex((t) => t.id === handle);
      if (i !== -1) queue.splice(i, 1);
    },
  };
  return {
    timers,
    now: () => now,
    pending: () => queue.length,
    advance(ms: number): void {
      const end = now + ms;
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = next.at;
        next.run();
      }
      now = end;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function setup(
  dir: 'ltr' | 'rtl' = 'ltr',
  kept: {
    subtitleSize?: SubtitleSize;
    outputFormats?: (src: string) => readonly string[] | null;
    picture?: PictureMode;
    catchupRequest?: PlayerOptions['catchupRequest'];
    programmeAt?: PlayerOptions['programmeAt'];
    startOver?: PlayerOptions['startOver'];
    listed?: PlayerOptions['listed'];
    heldProgramme?: PlayerOptions['heldProgramme'];
    liveProgramme?: PlayerOptions['liveProgramme'];
    liveSeekOpened?: PlayerOptions['liveSeekOpened'];
    colourKeyFocused?: PlayerOptions['colourKeyFocused'];
    /** The wall clock's time when the test starts (it moves with the test's clock). */
    wallAt?: number;
    refusal?: PlayerOptions['refusal'];
    blocklist?: PlayerOptions['blocklist'];
    favourites?: PlayerOptions['favourites'];
    editChannel?: PlayerOptions['editChannel'];
    help?: PlayerOptions['help'];
    kids?: boolean;
    watchClock?: boolean;
    toGuide?: PlayerOptions['toGuide'];
    /** "Still watching?"'s hours as the app kept them (step 39c; `null`: never; left out: the default). */
    stillHours?: number | null;
    infoBar?: number;
    /** The box Back keeps a live channel's stream in (step 67c). */
    keep?: PlayerOptions['keep'];
    /** A prayer alert's end gives the preview back (step 69e2b). */
    previewAgain?: PlayerOptions['previewAgain'];
  } = {},
) {
  const list = new FakeList();
  /** Each `tuned` call: the channel's key and its row. */
  const tuned: string[] = [];
  const sized: SubtitleSize[] = [];
  const pictured: PictureMode[] = [];
  const watchClocked: boolean[] = [];
  /** Each "Still watching?" setting the player told the app (step 39c). */
  const stillSet: (number | null)[] = [];
  const infoBarSet: number[] = [];
  const controller = new FakeController();
  const clock = manualTimers();
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: COUNT }] },
    dir,
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const chrome: boolean[] = [];
  const closed: number[] = [];
  /** Whether each close kept its stream in the live list's box (step 67c). */
  const backKept: boolean[] = [];
  /** Each preview the player ended by itself, and why (step 67d2: no key for the hours, or the sleep timer). */
  const rested: string[] = [];
  /** Each movie position the player gave the app (step 26d): `key @position /length` and `ended`. */
  const saved: string[] = [];
  /** Each movie or episode the player said started (step 92c, "Watched"): `key`, ` of <show>` for an episode. */
  const started: string[] = [];
  /** The app's visibility (step 26d): the listeners the player added, and `emit` to send an event. */
  let lifecycleListeners: ((event: LifecycleEvent) => void)[] = [];
  const emit = (event: LifecycleEvent): void => {
    for (const listener of lifecycleListeners.slice()) listener(event);
  };
  /** The network's returns (step 42a): the listeners the player added, and `online` to send a return. */
  let networkListeners: (() => void)[] = [];
  const online = (): void => {
    for (const listener of networkListeners.slice()) listener();
  };
  let made = 0;
  const player = createPlayer({
    nav,
    list,
    player: () => {
      made += 1;
      return controller;
    },
    // The page's changes go in the controller's log too (step 67b: the hole, the box and the stream in order).
    chrome: (on) => {
      chrome.push(on);
      controller.order.push(`player ${on ? 'on' : 'off'}`);
    },
    previewChrome: (on) => controller.order.push(`preview ${on ? 'on' : 'off'}`),
    previewRested: (reason) => rested.push(reason),
    closed: (index, kept) => {
      closed.push(index);
      backKept.push(kept);
    },
    tuned: (r, index) => tuned.push(`${r.item.key} @${index}`),
    sized: (size) => sized.push(size),
    pictured: (mode) => pictured.push(mode),
    watchClocked: (on) => watchClocked.push(on),
    ...(kept.watchClock === undefined ? {} : { watchClock: kept.watchClock }),
    ...(kept.toGuide === undefined ? {} : { toGuide: kept.toGuide }),
    stillSet: (hours) => stillSet.push(hours),
    ...(kept.stillHours === undefined ? {} : { stillHours: kept.stillHours }),
    infoBarSet: (seconds) => infoBarSet.push(seconds),
    ...(kept.infoBar === undefined ? {} : { infoBar: kept.infoBar }),
    ...(kept.subtitleSize === undefined ? {} : { subtitleSize: kept.subtitleSize }),
    ...(kept.outputFormats === undefined ? {} : { outputFormats: kept.outputFormats }),
    ...(kept.picture === undefined ? {} : { picture: kept.picture }),
    ...(kept.catchupRequest === undefined ? {} : { catchupRequest: kept.catchupRequest }),
    ...(kept.programmeAt === undefined ? {} : { programmeAt: kept.programmeAt }),
    ...(kept.startOver === undefined ? {} : { startOver: kept.startOver }),
    ...(kept.listed === undefined ? {} : { listed: kept.listed }),
    ...(kept.heldProgramme === undefined ? {} : { heldProgramme: kept.heldProgramme }),
    ...(kept.liveProgramme === undefined ? {} : { liveProgramme: kept.liveProgramme }),
    ...(kept.liveSeekOpened === undefined ? {} : { liveSeekOpened: kept.liveSeekOpened }),
    ...(kept.colourKeyFocused === undefined ? {} : { colourKeyFocused: kept.colourKeyFocused }),
    ...(kept.wallAt === undefined ? {} : { clock: () => kept.wallAt! + clock.now() }),
    ...(kept.refusal === undefined ? {} : { refusal: kept.refusal }),
    ...(kept.blocklist === undefined ? {} : { blocklist: kept.blocklist }),
    ...(kept.favourites === undefined ? {} : { favourites: kept.favourites }),
    ...(kept.editChannel === undefined ? {} : { editChannel: kept.editChannel }),
    ...(kept.help === undefined ? {} : { help: kept.help }),
    ...(kept.kids === undefined ? {} : { kids: kept.kids }),
    ...(kept.keep === undefined ? {} : { keep: kept.keep }),
    ...(kept.previewAgain === undefined ? {} : { previewAgain: kept.previewAgain }),
    timers: clock.timers,
    now: clock.now,
    progressed: (item, positionMs, lengthMs, ended, show, more) =>
      saved.push(`${item.key} @${positionMs} /${String(lengthMs)}${ended ? ' ended' : ''}${show === undefined ? '' : ` of ${show}`}${more === undefined ? '' : more ? ' +next' : ' last'}`),
    started: (item, show) => started.push(`${item.key}${show === undefined ? '' : ` of ${show}`}`),
    lifecycle: (listener) => {
      lifecycleListeners.push(listener);
      return () => {
        lifecycleListeners = lifecycleListeners.filter((l) => l !== listener);
      };
    },
    networkBack: (listener) => {
      networkListeners.push(listener);
      return () => {
        networkListeners = networkListeners.filter((l) => l !== listener);
      };
    },
  });
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await flush();
  };
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  /** Keys as the remote sends them (step 39c): told to the player as activity first, then handled. */
  const key = async (...keys: Intent[]): Promise<void> => {
    for (const k of keys) {
      player.activity();
      nav.handle(k);
    }
    await flush();
  };
  return { list, controller, clock, nav, player, chrome, closed, backKept, rested, tuned, sized, pictured, watchClocked, stillSet, infoBarSet, saved, started, emit, listening: () => lifecycleListeners.length, online, networks: () => networkListeners.length, press, key, at, made: () => made };
}

describe('the player: opening and closing (RELAY step 20a)', () => {
  it('opens on a row: its screen on the navigator, the page transparent, the stream at once, the info bar', () => {
    const t = setup();
    t.player.show(2);
    expect(t.at()).toBe('player · actions 1');
    expect(t.nav.snapshot().depth).toBe(2);
    expect(t.chrome).toEqual([true]);
    expect(t.player.open.value).toBe(true);
    expect(t.controller.plays).toEqual([liveRequest(row(2))]);
    expect(t.controller.plays[0]!.candidates.map((c) => c.url)).toEqual(['http://panel.test/live/u/p/102.ts', 'http://panel.test/live/u/p/102.m3u8']);
    expect(t.player).toMatchObject({ target: { value: 2 }, playing: { value: 2 }, previous: { value: -1 }, plays: { value: 1 }, info: { value: true } });
    expect(t.player.status.value.state).toBe('opening');
    expect(t.list.asked).toEqual(['x:s1:live:2']);
  });

  it("asks only for the formats the source's account allows, read again on every play (step 20c2a)", async () => {
    const asked: string[] = [];
    let formats: readonly string[] | null = ['m3u8'];
    const t = setup('ltr', {
      outputFormats: (src) => {
        asked.push(src);
        return formats;
      },
    });
    t.player.show(2);
    expect(t.controller.plays[0]!.candidates).toEqual([{ url: 'http://panel.test/live/u/p/102.m3u8', container: 'hls' }]);
    expect(t.controller.plays[0]).toEqual(liveRequest(row(2), ['m3u8']));
    expect(asked).toEqual(['s1']);
    // The account's formats came in late (or changed): the next play takes them.
    formats = null;
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays[1]!.candidates.map((c) => c.container)).toEqual(['ts', 'hls']);
    expect(asked).toEqual(['s1', 's1']);
  });

  it('makes the controller once, on the first play', async () => {
    const t = setup();
    expect(t.made()).toBe(0);
    t.player.show(1);
    await t.press('BACK');
    t.player.show(3);
    expect(t.made()).toBe(1);
    expect(t.controller.played()).toEqual([1, 3]);
    expect(t.controller.listening).toBe(1);
  });

  it('with no previous channel the bar opens on Audio and subtitles, never on the dim "Previous channel"; with one, on it (step 96b, V1)', async () => {
    const t = setup();
    t.player.show(2);
    expect(t.player.previous.value).toBe(-1);
    expect(t.at()).toBe(`player · actions ${TRACKS_ACTION}`);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    await t.press('BACK');
    expect(t.player.open.value).toBe(false);
    t.player.show(1);
    expect(t.player.previous.value).not.toBe(-1);
    expect(t.at()).toBe('player · actions 0');
  });

  it('opens on "Previous channel" for the second channel of a session: its play makes the first one PRE-CH\'s (step 96b, V1)', async () => {
    const t = setup();
    t.player.show(2);
    await t.press('BACK');
    expect(t.player.previous.value).toBe(-1);
    t.player.show(3);
    expect(t.player.previous.value).toBe(2);
    expect(t.at()).toBe('player · actions 0');
    // The same channel again: nothing to go back to yet.
    const u = setup();
    u.player.show(2);
    await u.press('BACK');
    u.player.show(2);
    expect(u.player.previous.value).toBe(-1);
    expect(u.at()).toBe(`player · actions ${TRACKS_ACTION}`);
  });

  it('closes on Back: the screen goes, the stream stops, the page shows again, the list focuses the row that played', async () => {
    const t = setup();
    t.player.show(4);
    await t.press('CH_UP');
    // The zap still waits: the row that played is 4.
    await t.press('BACK');
    expect(t.at()).toBe('live · channels 0');
    expect(t.controller.stops).toBe(1);
    expect(t.chrome).toEqual([true, false]);
    expect(t.closed).toEqual([4]);
    expect(t.player).toMatchObject({ open: { value: false }, screen: { value: null }, info: { value: false } });
    // The zap that waited never plays, and every timer is gone.
    t.clock.advance(10_000);
    expect(t.controller.played()).toEqual([4]);
    expect(t.clock.pending()).toBe(0);
    // A second close changes nothing.
    t.player.close();
    expect(t.closed).toEqual([4]);
  });

  it('hides the bar on the first Back while a channel plays with it up, and closes on the second (step 96n1, W4)', async () => {
    const t = setup();
    t.player.show(4);
    t.controller.set('playing');
    expect(t.player.info.value).toBe(true);
    await t.press('BACK');
    expect(t.player.open.value).toBe(true);
    expect(t.player.info.value).toBe(false);
    expect(t.closed).toEqual([]);
    expect(t.controller.stops).toBe(0);
    await t.press('BACK');
    expect(t.closed).toEqual([4]);
    // The bar gone by itself: one Back leaves.
    const u = setup();
    u.player.show(4);
    u.controller.set('playing');
    u.clock.advance(INFO_MS);
    expect(u.player.info.value).toBe(false);
    await u.press('BACK');
    expect(u.closed).toEqual([4]);
  });

  it('closes at once on Back while Connecting…, on the error card or on a hold: the bar stays up there by itself (step 96n1)', async () => {
    const opening = setup();
    opening.player.show(1);
    expect(opening.player.info.value).toBe(true);
    await opening.press('BACK');
    expect(opening.closed).toEqual([1]);
    const failed = setup();
    failed.player.show(1);
    failed.controller.set('failed', NOT_FOUND);
    await failed.press('BACK');
    expect(failed.closed).toEqual([1]);
    const held = setup();
    held.player.show(1);
    held.controller.set('playing');
    await held.press('PLAY_PAUSE');
    expect(held.player.status.value.state).toBe('paused');
    expect(held.player.info.value).toBe(true);
    await held.press('BACK');
    expect(held.closed).toEqual([1]);
  });

  it("hides the bar after the profile's seconds; Settings' new seconds count from its next showing, kept (step 96n1)", async () => {
    const t = setup('ltr', { infoBar: 30 });
    expect(t.player.infoBar.value).toBe(30);
    t.player.show(1);
    t.controller.set('playing');
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(true);
    t.clock.advance(30_000 - INFO_MS);
    expect(t.player.info.value).toBe(false);
    // 10 s from now on, kept once; a value the row doesn't offer changes nothing.
    t.player.setInfoBar(10);
    t.player.setInfoBar(7);
    t.player.setInfoBar(10);
    expect(t.infoBarSet).toEqual([10]);
    expect(t.player.infoBar.value).toBe(10);
    await t.press('INFO');
    t.clock.advance(9_999);
    expect(t.player.info.value).toBe(true);
    t.clock.advance(1);
    expect(t.player.info.value).toBe(false);
    // Nothing kept, or a value the row doesn't offer: 5 s.
    expect(setup().player.infoBar.value).toBe(5);
    expect(setup('ltr', { infoBar: 7 }).player.infoBar.value).toBe(5);
  });

  it('closes on STOP too, and dispose lets go of the controller', async () => {
    const t = setup();
    t.player.show(1);
    await t.press('STOP');
    expect(t.closed).toEqual([1]);
    t.player.show(2);
    t.player.dispose();
    expect(t.closed).toEqual([1, 2]);
    expect(t.controller.listening).toBe(0);
  });

  it("closes before a row's chunk arrives without playing it", async () => {
    const t = setup();
    t.player.show(15);
    expect(t.controller.plays).toEqual([]);
    await t.press('BACK');
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.plays).toEqual([]);
    expect(t.closed).toEqual([15]);
  });

  it('ignores a second show while it is open', () => {
    const t = setup();
    t.player.show(1);
    t.player.show(2);
    expect(t.controller.played()).toEqual([1]);
    expect(t.nav.snapshot().depth).toBe(2);
  });
});

describe('the player: zapping', () => {
  it('moves the info bar at once and opens the stream 350 ms after the last key', async () => {
    const t = setup();
    t.player.show(2);
    await t.press('CH_UP');
    t.clock.advance(200);
    await t.press('CH_UP');
    t.clock.advance(200);
    await t.press('UP');
    expect(t.player.target.value).toBe(5);
    expect(t.player.playing.value).toBe(2);
    t.clock.advance(ZAP_DELAY_MS - 1);
    await flush();
    expect(t.controller.played()).toEqual([2]);
    t.clock.advance(1);
    await flush();
    expect(t.controller.played()).toEqual([2, 5]);
    expect(t.player).toMatchObject({ playing: { value: 5 }, previous: { value: 2 }, plays: { value: 2 } });
    await t.press('CH_DOWN', 'DOWN');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.played()).toEqual([2, 5, 3]);
    expect(t.player.previous.value).toBe(5);
  });

  it('wraps at both ends of the list', async () => {
    const t = setup();
    t.player.show(0);
    await t.press('CH_DOWN');
    expect(t.player.target.value).toBe(COUNT - 1);
    await t.press('CH_UP', 'CH_UP');
    expect(t.player.target.value).toBe(1);
  });

  it("reads the chunk of a row it zaps to, and opens it once it arrives (a newer zap wins)", async () => {
    const t = setup();
    t.player.show(9);
    await t.press('CH_UP');
    expect(t.player.target.value).toBe(10);
    expect(t.list.loads.map((l) => l.index)).toEqual([10]);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.played()).toEqual([9]);
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.played()).toEqual([9, 10]);
    expect(t.list.asked).toEqual(['x:s1:live:9', 'x:s1:live:10']);
    // A row still loading when a newer zap opens: the older one never plays.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    await t.press('CH_DOWN', 'CH_DOWN');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    for (const load of t.list.loads.splice(0)) load.resolve();
    await flush();
    expect(t.controller.played()).toEqual([9, 10, 9]);
  });

  it('hides the card of the channel it zaps away from, and brings the focus back to the bar when the new stream opens', async () => {
    const t = setup();
    t.player.show(1);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    expect(t.nav.top.zone('card')).toMatchObject({ count: 2 });
    await t.press('CH_UP');
    // The target moved on: the view hides the old card (target !== playing).
    expect(t.player.target.value).not.toBe(t.player.playing.value);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.at()).toBe('player · actions 0');
    expect(t.nav.top.zone('card')).toMatchObject({ count: 0 });
  });
});

describe('the player: number entry', () => {
  it('collects digits for 1.5 s after the last one, then opens the channel with that number', async () => {
    const t = setup();
    t.player.show(0);
    await t.press('DIGIT_1');
    t.clock.advance(1000);
    await t.press('DIGIT_2');
    expect(t.player.entry.value).toEqual({ digits: '12', phase: 'typing' });
    t.clock.advance(DIGITS_MS - 1);
    expect(t.list.finds).toEqual([]);
    t.clock.advance(1);
    expect(t.list.finds.map((f) => f.n)).toEqual([12]);
    expect(t.player.entry.value).toEqual({ digits: '12', phase: 'finding' });
    t.list.finds[0]!.answer(7);
    await flush();
    expect(t.player.entry.value).toBeNull();
    // Straight there, no zap delay.
    expect(t.controller.played()).toEqual([0, 7]);
    expect(t.player).toMatchObject({ target: { value: 7 }, previous: { value: 0 }, info: { value: true } });
  });

  it('ends early on OK, keeps at most five digits, and Back cancels it without closing', async () => {
    // Five: a big panel numbers its channels past 9,999 (10214 on the Samsung TV, RELAY step 39s7).
    const t = setup();
    t.player.show(0);
    await t.press('DIGIT_1', 'DIGIT_0', 'DIGIT_2', 'DIGIT_1', 'DIGIT_4', 'DIGIT_5');
    expect(t.player.entry.value?.digits).toBe('10214');
    await t.press('OK');
    expect(t.list.finds.map((f) => f.n)).toEqual([10214]);
    // OK again while it looks: nothing more.
    await t.press('OK');
    expect(t.list.finds).toHaveLength(1);
    await t.press('BACK');
    expect(t.player.entry.value).toBeNull();
    expect(t.player.open.value).toBe(true);
    t.list.finds[0]!.answer(3);
    await flush();
    expect(t.controller.played()).toEqual([0]);
    await t.press('DIGIT_4', 'BACK');
    t.clock.advance(DIGITS_MS);
    expect(t.list.finds).toHaveLength(1);
    expect(t.player.open.value).toBe(true);
  });

  it('says no channel has the number for 2 s', async () => {
    const t = setup();
    t.player.show(0);
    await t.press('DIGIT_5', 'DIGIT_7', 'OK');
    t.list.finds[0]!.answer(-1);
    await flush();
    expect(t.player.entry.value).toEqual({ digits: '57', phase: 'missing' });
    t.clock.advance(MISSING_MS - 1);
    expect(t.player.entry.value?.phase).toBe('missing');
    t.clock.advance(1);
    expect(t.player.entry.value).toBeNull();
    expect(t.controller.played()).toEqual([0]);
  });

  it('starts over on a digit while it looks or after "none", dropping the old answer', async () => {
    const t = setup();
    t.player.show(0);
    await t.press('DIGIT_3', 'OK', 'DIGIT_4');
    expect(t.player.entry.value).toEqual({ digits: '4', phase: 'typing' });
    t.list.finds[0]!.answer(2);
    await flush();
    expect(t.controller.played()).toEqual([0]);
    expect(t.player.entry.value).toEqual({ digits: '4', phase: 'typing' });
    await t.press('OK');
    t.list.finds[1]!.answer(-1);
    await flush();
    await t.press('DIGIT_6');
    expect(t.player.entry.value).toEqual({ digits: '6', phase: 'typing' });
    // The "none" timer of the old entry doesn't end the new one.
    t.clock.advance(MISSING_MS);
    expect(t.list.finds.map((f) => f.n)).toEqual([3, 4, 6]);
  });

  it('gives up quietly when the search fails, and a zap or PRE-CH cancels the entry', async () => {
    const t = setup();
    t.player.show(0);
    await t.press('DIGIT_1', 'OK');
    t.list.finds[0]!.fail();
    await flush();
    expect(t.player.entry.value).toBeNull();
    await t.press('DIGIT_2', 'CH_UP');
    expect(t.player.entry.value).toBeNull();
    await t.press('DIGIT_3', 'PREV_CH');
    expect(t.player.entry.value).toBeNull();
    t.clock.advance(DIGITS_MS);
    expect(t.list.finds).toHaveLength(1);
  });

  it('plays a channel no row holds (one the user hid, RELAY step 36b) over the list at the bar’s row, as the last channel', async () => {
    const hidden: LiveRow = { item: { ...row(4).item, key: 'x:s1:live:hidden', name: 'Hidden 60', url: 'http://panel.test/live/u/p/600.ts' }, number: 60 };
    const t = setup();
    t.player.show(3);
    await t.press('DIGIT_6', 'DIGIT_0', 'OK');
    expect(t.list.finds.map((f) => f.n)).toEqual([60]);
    t.list.finds[0]!.answer(hidden);
    await flush();
    expect(t.player.entry.value).toBeNull();
    expect(t.controller.plays).toEqual([liveRequest(row(3)), liveRequest(hidden)]);
    expect([t.player.target.value, t.player.playing.value]).toEqual([3, 3]);
    expect(t.player.row(3)).toBe(hidden);
    expect(t.player.info.value).toBe(true);
    expect(t.tuned).toEqual(['x:s1:live:3 @3', 'x:s1:live:hidden @3']);
    // CH+ zaps on through the list from there.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.player.playing.value).toBe(4);
    expect(t.player.row(3)).toEqual(row(3));
  });
});

describe('the player: previous channel, the info bar and the card', () => {
  it('goes back to the channel watched before with PRE-CH or the bar button, and back again', async () => {
    const t = setup();
    t.player.show(1);
    // Nothing before the first channel.
    await t.press('PREV_CH');
    expect(t.controller.played()).toEqual([1]);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    await t.press('PREV_CH');
    expect(t.controller.played()).toEqual([1, 2, 1]);
    expect(t.player).toMatchObject({ target: { value: 1 }, previous: { value: 2 } });
    // The bar is up, still on "Audio and subtitles", where it opened with no channel before (step 96b): LEFT, and OK presses "Previous channel".
    await t.press('LEFT');
    expect(t.at()).toBe('player · actions 0');
    await t.press('OK');
    expect(t.controller.played()).toEqual([1, 2, 1, 2]);
  });

  it('shows a hidden bar on the first OK or arrow, and only then presses its button', async () => {
    const t = setup();
    t.player.show(1);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    t.controller.set('playing');
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    await t.press('OK');
    expect(t.player.info.value).toBe(true);
    expect(t.controller.played()).toEqual([1, 2]);
    t.clock.advance(INFO_MS);
    await t.press('RIGHT');
    expect(t.player.info.value).toBe(true);
    await t.press('LEFT', 'OK');
    expect(t.controller.played()).toEqual([1, 2, 1]);
  });

  it('hides the bar 5 s after the last key once a picture shows, keeps it while opening or failed, and INFO toggles it', async () => {
    const t = setup();
    t.player.show(1);
    t.clock.advance(INFO_MS * 3);
    expect(t.player.info.value).toBe(true);
    t.controller.set('playing');
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    await t.press('INFO');
    expect(t.player.info.value).toBe(true);
    t.clock.advance(INFO_MS - 1);
    // A key keeps it up for another 5 s.
    await t.press('RIGHT');
    t.clock.advance(INFO_MS - 1);
    expect(t.player.info.value).toBe(true);
    t.clock.advance(1);
    expect(t.player.info.value).toBe(false);
    await t.press('INFO', 'INFO');
    expect(t.player.info.value).toBe(false);
    // (Only "Still watching?"'s count is left: step 39c.)
    expect(t.clock.pending()).toBe(1);
    t.controller.set('failed', NOT_FOUND);
    t.clock.advance(INFO_MS * 3);
    expect(t.player.info.value).toBe(true);
  });

  it("puts the focus on the card's buttons when the player gives up: Try again plays the channel again, Channels closes", async () => {
    const t = setup();
    t.player.show(3);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.controller.played()).toEqual([3, 4, 4]);
    // Trying again isn't a new channel: the previous one stays.
    expect(t.player.previous.value).toBe(3);
    expect(t.at()).toBe('player · actions 0');
    t.controller.set('failed', NOT_FOUND);
    await t.press('RIGHT');
    expect(t.at()).toBe('player · card 1');
    await t.press('OK');
    expect(t.closed).toEqual([4]);
    expect(t.at()).toBe('live · channels 0');
  });

  it('keeps the card while digits are typed, and ignores keys it has no use for', async () => {
    const t = setup();
    t.player.show(3);
    t.controller.set('failed', NOT_FOUND);
    await t.press('GUIDE', 'RED', 'FF');
    expect(t.at()).toBe('player · card 0');
    expect(t.controller.played()).toEqual([3]);
  });
});

describe("the player: the network's return under the internet's card (RELAY step 42a)", () => {
  const OFFLINE: PlaybackFailure = { category: 'internet', code: 'NET-OFFLINE', detail: 'MEDIA_ERR_NETWORK', account: null };
  const HOUR = 3_600_000;

  it('plays the channel again with no key, as "Try again" does, and again after a retry that failed', async () => {
    const t = setup();
    t.player.show(3);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    t.controller.set('failed', OFFLINE);
    expect(t.at()).toBe('player · card 0');
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 4, 4]);
    // Not a new channel: the previous one stays; the card goes, the focus on the buttons.
    expect(t.player.previous.value).toBe(3);
    expect(t.at()).toBe('player · actions 0');
    // The retry fails too: the card again, and the next return tries again.
    t.controller.set('failed', OFFLINE);
    expect(t.at()).toBe('player · card 0');
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 4, 4, 4]);
    // Once per return: playing, a return plays nothing.
    t.controller.set('playing');
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 4, 4, 4]);
  });

  it('leaves every other card, a stream still opening, a hidden app and a closed player alone', async () => {
    const t = setup();
    t.player.show(3);
    // The provider's card: only its "Try again" plays again.
    t.controller.set('failed', NOT_FOUND);
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3]);
    await t.press('OK');
    expect(t.controller.played()).toEqual([3, 3]);
    // Opening, no card: nothing.
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 3]);
    // The app hidden under the internet's card: nothing until it is back.
    t.controller.set('failed', OFFLINE);
    t.emit('hidden');
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 3]);
    t.emit('visible');
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 3, 3]);
    // Closed from the internet's card ("Channels"): nothing, and it lets go on dispose.
    t.controller.set('failed', OFFLINE);
    await t.press('RIGHT', 'OK');
    expect(t.closed).toEqual([3]);
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([3, 3, 3]);
    expect(t.networks()).toBe(1);
    t.player.dispose();
    expect(t.networks()).toBe(0);
  });

  it("never opens the player from the live list's box: a preview that failed offline stays as it was", async () => {
    const t = setup();
    t.player.preview(2, { x: 1184, y: 134, width: 640, height: 360 });
    t.controller.set('failed', OFFLINE);
    // The box's failure is the player's status too: only the player being closed keeps the return away.
    expect(t.player.status.value.state).toBe('failed');
    const plays = t.controller.plays.length;
    const aimed = t.player.target.value;
    t.online();
    await flush();
    expect(t.controller.plays).toHaveLength(plays);
    expect(t.player.open.value).toBe(false);
    expect(t.player.info.value).toBe(false);
    expect(t.player.target.value).toBe(aimed);
    expect(t.chrome).toEqual([]);
  });

  it('is no key: after hours under the card, "Still watching?" asks once the card goes', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('failed', OFFLINE);
    t.clock.advance(4 * HOUR);
    expect(t.player.still.value).toBeNull();
    t.online();
    await flush();
    expect(t.controller.played()).toEqual([2, 2]);
    expect(t.player.still.value).not.toBeNull();
  });
});

/** A stream with Arabic (playing) and English sound, and English and Arabic subtitles (off). */
const TRACKS: PlayerTracks = {
  audio: [
    { id: '0', lang: 'ar', streamLang: 'ara', label: '', selected: true },
    { id: '1', lang: 'en', streamLang: 'eng', label: '', selected: false },
  ],
  text: [
    { id: '2', lang: 'en', streamLang: 'eng', label: '', selected: false },
    { id: '3', lang: 'ar', streamLang: 'ara', label: '', selected: false },
  ],
  switching: 'reliable',
};

/** TRACKS with the audio track `audio` and the subtitle `text` (`null`: none) selected. */
function choose(audio: number, text: number | null): PlayerTracks {
  return {
    audio: TRACKS.audio.map((t, i) => ({ ...t, selected: i === audio })),
    text: TRACKS.text.map((t, i) => ({ ...t, selected: i === text })),
    switching: 'reliable',
  };
}

/** The player on row 1, playing, with `tracks`. */
async function playing(tracks: PlayerTracks = TRACKS, dir: 'ltr' | 'rtl' = 'ltr') {
  const t = setup(dir);
  t.player.show(1);
  t.controller.set('playing');
  t.controller.setTracks(tracks);
  await flush();
  return t;
}

describe('the track menu (RELAY step 20b)', () => {
  it("opens from the info bar's button on the playing audio track; the bar makes room, and Back brings it back", async () => {
    const t = await playing();
    // With no channel before, the bar opens on it (step 96b).
    expect(t.at()).toBe(`player · actions ${TRACKS_ACTION}`);
    await t.press('OK');
    expect(t.at()).toBe('tracks · audio 0');
    expect(t.nav.snapshot().depth).toBe(3);
    expect(t.player.info.value).toBe(false);
    expect(t.player.menu.screen.value).not.toBeNull();
    await t.press('BACK');
    expect(t.at()).toBe(`player · actions ${TRACKS_ACTION}`);
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.player.info.value).toBe(true);
    // Still playing: Back closed only the menu.
    expect(t.controller.stops).toBe(0);
  });

  it('opens on the audio list with the audio key and on the subtitles with the subtitle key; the same key closes, the other moves', async () => {
    const t = await playing(choose(1, null));
    await t.press('AUDIO');
    expect(t.at()).toBe('tracks · audio 1');
    await t.press('SUBTITLES');
    // No subtitles show: "Off".
    expect(t.at()).toBe('tracks · text 0');
    await t.press('AUDIO');
    expect(t.at()).toBe('tracks · audio 1');
    await t.press('AUDIO');
    expect(t.at()).toBe('player · actions 1');
    await t.press('SUBTITLES');
    expect(t.at()).toBe('tracks · text 0');
    await t.press('SUBTITLES');
    expect(t.player.menu.screen.value).toBeNull();
    // A subtitle that shows is where the subtitle key lands.
    t.controller.setTracks(choose(1, 1));
    await t.press('SUBTITLES');
    expect(t.at()).toBe('tracks · text 2');
  });

  it('switches to the track OK is pressed on and stays open; the selected track and an "Off" with nothing showing do nothing', async () => {
    const t = await playing();
    await t.press('AUDIO', 'OK');
    expect(t.controller.calls()).toEqual([]);
    await t.press('DOWN', 'OK');
    expect(t.controller.calls()).toEqual(['audio 1']);
    expect(t.player.menu.pending.value).toBe(1);
    t.controller.switches[0]!.answer(true);
    await flush();
    expect(t.player.menu.pending.value).toBe(0);
    expect(t.player.menu.refused.value).toBeNull();
    expect(t.at()).toBe('tracks · audio 1');
    // Down from the audio list to the subtitles: "Off" with none showing, then Arabic.
    await t.press('DOWN', 'OK');
    expect(t.at()).toBe('tracks · text 0');
    expect(t.controller.calls()).toEqual(['audio 1']);
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.controller.calls()).toEqual(['audio 1', 'text 3']);
    // With a subtitle showing, "Off" turns it off.
    t.controller.setTracks(choose(0, 1));
    await t.press('UP', 'UP', 'OK');
    expect(t.controller.calls()).toEqual(['audio 1', 'text 3', 'text null']);
  });

  it('says when the TV refused a switch, until the next one', async () => {
    const t = await playing();
    await t.press('AUDIO', 'DOWN', 'OK');
    t.controller.switches[0]!.answer(false);
    await flush();
    expect(t.player.menu.refused.value).toBe('audio');
    await t.press('OK');
    expect(t.player.menu.refused.value).toBeNull();
    t.controller.switches[1]!.answer(true);
    await flush();
    expect(t.player.menu.refused.value).toBeNull();
    // On its own list.
    await t.press('DOWN', 'DOWN', 'OK');
    t.controller.switches[2]!.answer(false);
    await flush();
    expect(t.player.menu.refused.value).toBe('text');
  });

  it('drops the answer of a switch from a menu that closed', async () => {
    const t = await playing();
    await t.press('AUDIO', 'DOWN', 'OK', 'BACK');
    await t.press('AUDIO');
    t.controller.switches[0]!.answer(false);
    await flush();
    expect(t.player.menu.refused.value).toBeNull();
    expect(t.player.menu.pending.value).toBe(0);
  });

  it("has no audio list where the TV can't switch: it opens on the subtitles, and the audio key closes it", async () => {
    const t = await playing({ ...TRACKS, switching: 'none' });
    await t.press('AUDIO');
    expect(t.at()).toBe('tracks · text 0');
    await t.press('UP');
    expect(t.at()).toBe('tracks · text 0');
    await t.press('AUDIO');
    expect(t.player.menu.screen.value).toBeNull();
    // With no tracks at all: the subtitles' "Off".
    const none = await playing({ audio: [], text: [], switching: 'reliable' });
    await none.press('AUDIO');
    expect(none.at()).toBe('tracks · text 0');
  });

  it('follows the tracks while it shows: a longer list scrolls by the visible rows', async () => {
    const t = await playing({ audio: [], text: [], switching: 'reliable' });
    await t.press('SUBTITLES');
    const many = Array.from({ length: 8 }, (_, i) => ({ id: String(i), lang: 'en', streamLang: 'eng', label: `Sub ${i}`, selected: false }));
    t.controller.setTracks({ audio: TRACKS.audio, text: many, switching: 'reliable' });
    const menu = t.player.menu.screen.value!;
    expect(menu.zone('text')).toMatchObject({ count: 9, visible: MENU_ROWS });
    expect(menu.zone('audio')).toMatchObject({ count: 2 });
    for (let i = 0; i < 8; i += 1) await t.press('DOWN');
    expect(t.at()).toBe('tracks · text 8');
    expect(menu.position('text').top).toBe(9 - MENU_ROWS);
    for (let i = 0; i < 9; i += 1) await t.press('UP');
    // Into the audio list at its remembered row.
    expect(t.at()).toBe('tracks · audio 0');
  });

  it("closes when the player gives up (the card takes the focus), and doesn't open over the card", async () => {
    const t = await playing();
    await t.press('AUDIO');
    t.controller.set('failed', NOT_FOUND);
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    expect(t.nav.snapshot().depth).toBe(2);
    await t.press('AUDIO', 'SUBTITLES');
    expect(t.at()).toBe('player · card 0');
  });

  it('closes the player on STOP, and with the player', async () => {
    const t = await playing();
    await t.press('AUDIO', 'STOP');
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.closed).toEqual([1]);
    expect(t.at()).toBe('live · channels 0');
    expect(t.controller.stops).toBe(1);
    const u = await playing();
    await u.press('SUBTITLES');
    u.player.close();
    expect(u.at()).toBe('live · channels 0');
    expect(u.nav.snapshot().depth).toBe(1);
    expect(u.player.info.value).toBe(false);
    expect(u.clock.pending()).toBe(0);
  });

  it('ignores the keys it has no use for, and number entry ends when it opens', async () => {
    const t = await playing();
    await t.press('DIGIT_4', 'AUDIO');
    expect(t.player.entry.value).toBeNull();
    await t.press('DIGIT_7', 'PREV_CH', 'INFO', 'RED');
    expect(t.at()).toBe('tracks · audio 0');
    t.clock.advance(DIGITS_MS * 2);
    await flush();
    expect(t.list.finds).toEqual([]);
    expect(t.controller.played()).toEqual([1]);
  });
});

/** TRACKS with an English and an Arabic subtitle file after the stream's own subtitles (file `on` showing). */
function withFiles(on: number | null): PlayerTracks {
  const files = [
    { id: 'ext:0', lang: 'en', streamLang: 'eng', label: '', selected: on === 0 },
    { id: 'ext:1', lang: 'ar', streamLang: 'ara', label: '', selected: on === 1 },
  ];
  return { ...TRACKS, text: TRACKS.text.concat(files) };
}

describe('subtitle files and the subtitle style in the track menu (RELAY step 20b2b)', () => {
  it("lists the files after the stream's own subtitles and switches to one like a track", async () => {
    const t = await playing(withFiles(null));
    await t.press('SUBTITLES');
    expect(t.player.menu.screen.value!.zone('text')).toMatchObject({ count: 5 });
    await t.press('DOWN', 'DOWN', 'DOWN', 'OK');
    expect(t.controller.calls()).toEqual(['text ext:0']);
    t.controller.switches[0]!.answer(true);
    await flush();
    expect(t.player.menu.refused.value).toBeNull();
  });

  it("says when a file couldn't be loaded, apart from the TV's refusals, and only for the newest switch", async () => {
    const t = await playing(withFiles(null));
    await t.press('SUBTITLES', 'DOWN', 'DOWN', 'DOWN', 'OK');
    t.controller.switches[0]!.answer(false);
    await flush();
    expect(t.player.menu.refused.value).toBe('file');
    // Two switches at once: the older one's refusal arrives last and isn't shown.
    await t.press('DOWN', 'OK', 'UP', 'UP', 'OK');
    expect(t.controller.calls()).toEqual(['text ext:0', 'text ext:1', 'text 3']);
    t.controller.switches[2]!.answer(true);
    t.controller.switches[1]!.answer(false);
    await flush();
    expect(t.player.menu.refused.value).toBeNull();
    expect(t.player.menu.pending.value).toBe(0);
  });

  it('shows no style rows while the app draws no subtitles; "Size" for an engine\'s, "Size" and "Timing" for a file', async () => {
    const t = await playing(withFiles(null));
    await t.press('SUBTITLES');
    const menu = t.player.menu.screen.value!;
    expect(menu.zone('style')).toMatchObject({ count: 0 });
    // Down past the last subtitle: nowhere to go.
    for (let i = 0; i < 6; i += 1) await t.press('DOWN');
    expect(t.at()).toBe('tracks · text 4');
    t.controller.setSubtitles({ feed: 'engine', cues: [] });
    expect(menu.zone('style')).toMatchObject({ count: 1 });
    t.controller.setSubtitles({ feed: 'file', cues: ['Hello'] });
    expect(menu.zone('style')).toMatchObject({ count: 2 });
    await t.press('DOWN');
    expect(t.at()).toBe('tracks · style 0');
    await t.press('DOWN');
    expect(t.at()).toBe('tracks · style 1');
    await t.press('UP', 'UP');
    expect(t.at()).toBe('tracks · text 4');
    t.controller.setSubtitles({ feed: null, cues: [] });
    expect(menu.zone('style')).toMatchObject({ count: 0 });
  });

  it('changes the size with LEFT and RIGHT, stopping at the ends, and goes round them with OK', async () => {
    const t = await playing(withFiles(0));
    t.controller.setSubtitles({ feed: 'file', cues: [] });
    expect(t.player.menu.size.value).toBe(DEFAULT_SUBTITLE_SIZE);
    await t.press('SUBTITLES', 'DOWN', 'DOWN');
    expect(t.at()).toBe('tracks · style 0');
    await t.press('RIGHT');
    expect(t.player.menu.size.value).toBe('l');
    await t.press('RIGHT');
    expect(t.player.menu.size.value).toBe('l');
    await t.press('LEFT', 'LEFT', 'LEFT');
    expect(t.player.menu.size.value).toBe('s');
    await t.press('OK');
    expect(t.player.menu.size.value).toBe('m');
    await t.press('OK', 'OK');
    expect(t.player.menu.size.value).toBe('s');
    // The focus stayed on the row.
    expect(t.at()).toBe('tracks · style 0');
    expect(t.controller.delays).toEqual([]);
    expect(t.controller.calls()).toEqual([]);
  });

  it("moves a file's timing by steps with LEFT and RIGHT up to the limit, tells the controller, and OK puts it back", async () => {
    const t = await playing(withFiles(1));
    t.controller.setSubtitles({ feed: 'file', cues: [] });
    await t.press('SUBTITLES', 'DOWN', 'DOWN');
    expect(t.at()).toBe('tracks · style 1');
    await t.press('RIGHT', 'RIGHT');
    expect(t.player.menu.delay.value).toBe(2 * DELAY_STEP_MS);
    await t.press('LEFT', 'LEFT', 'LEFT');
    expect(t.player.menu.delay.value).toBe(-DELAY_STEP_MS);
    expect(t.controller.delays).toEqual([DELAY_STEP_MS, 2 * DELAY_STEP_MS, DELAY_STEP_MS, 0, -DELAY_STEP_MS]);
    await t.press('OK');
    expect(t.player.menu.delay.value).toBe(0);
    // Already on time: nothing to tell.
    await t.press('OK');
    expect(t.controller.delays).toEqual([DELAY_STEP_MS, 2 * DELAY_STEP_MS, DELAY_STEP_MS, 0, -DELAY_STEP_MS, 0]);
    for (let i = 0; i < MAX_DELAY_MS / DELAY_STEP_MS + 3; i += 1) await t.press('LEFT');
    expect(t.player.menu.delay.value).toBe(-MAX_DELAY_MS);
    for (let i = 0; i < (2 * MAX_DELAY_MS) / DELAY_STEP_MS + 3; i += 1) await t.press('RIGHT');
    expect(t.player.menu.delay.value).toBe(MAX_DELAY_MS);
    expect(t.controller.delays[t.controller.delays.length - 1]).toBe(MAX_DELAY_MS);
    expect(t.controller.delays.filter((d) => d === MAX_DELAY_MS)).toHaveLength(1);
  });

  it('goes the other way in Arabic: LEFT is larger and later', async () => {
    const t = await playing(withFiles(0), 'rtl');
    t.controller.setSubtitles({ feed: 'file', cues: [] });
    await t.press('SUBTITLES', 'DOWN', 'DOWN');
    await t.press('LEFT');
    expect(t.player.menu.size.value).toBe('l');
    await t.press('DOWN', 'LEFT');
    expect(t.player.menu.delay.value).toBe(DELAY_STEP_MS);
    await t.press('RIGHT', 'RIGHT');
    expect(t.player.menu.delay.value).toBe(-DELAY_STEP_MS);
  });

  it("leaves LEFT and RIGHT to the navigator outside the style rows, and keeps the size and timing for the player's run", async () => {
    const t = await playing(withFiles(0));
    t.controller.setSubtitles({ feed: 'file', cues: [] });
    await t.press('AUDIO', 'RIGHT');
    expect(t.at()).toBe('tracks · audio 0');
    await t.press('SUBTITLES', 'RIGHT');
    expect(t.at()).toBe('tracks · text 3');
    expect(t.player.menu.size.value).toBe(DEFAULT_SUBTITLE_SIZE);
    expect(t.player.menu.delay.value).toBe(0);
    expect(t.controller.delays).toEqual([]);
    await t.press('DOWN', 'DOWN', 'RIGHT', 'DOWN', 'RIGHT', 'BACK');
    expect(t.player.menu.screen.value).toBeNull();
    await t.press('SUBTITLES');
    expect(t.player.menu).toMatchObject({ size: { value: 'l' }, delay: { value: DELAY_STEP_MS } });
  });

  it("follows the controller's subtitles from the first play, and stops listening when disposed", async () => {
    const t = setup();
    expect(t.player.subtitles.value).toEqual({ feed: null, cues: [] });
    t.controller.subtitles = { feed: 'engine', cues: ['Before'] };
    t.player.show(1);
    expect(t.player.subtitles.value).toEqual({ feed: 'engine', cues: ['Before'] });
    t.controller.setSubtitles({ feed: 'engine', cues: ['Hello'] });
    expect(t.player.subtitles.value.cues).toEqual(['Hello']);
    expect(t.controller.subtitleListening).toBe(1);
    t.player.dispose();
    expect(t.controller.subtitleListening).toBe(0);
  });
});

describe('the player: the stream info (RELAY step 20c2a)', () => {
  it("turns on and off from the Edit panel's first row (step 96n2), stays through a zap, and goes with the player", async () => {
    // settings.js's "Edit channel" as main gives it: the row closes the menu, then calls `streamInfo`.
    const menus: { closed: () => void; streamInfo: () => void }[] = [];
    const t = setup('ltr', { editChannel: { open: (_item, closed, _stop, streamInfo) => menus.push({ closed, streamInfo }), close: () => undefined } });
    const fromEdit = async (): Promise<void> => {
      t.player.screen.value!.focus('actions', EDIT_ACTION);
      await t.press('OK');
      const menu = menus.pop()!;
      menu.closed();
      menu.streamInfo();
    };
    t.player.show(2);
    t.controller.statsValue = { ...NO_STATS, width: 960, height: 540, decodedFrames: 0, container: 'ts', engine: 'html5', load: 1 };
    // No "Stream info" on a channel's bar any more: the Edit panel has it.
    expect(t.player.actions.value).not.toContain('stats');
    expect(t.controller.statsReads).toBe(0);
    await fromEdit();
    expect(t.player.streamInfo.shown.value).toBe(true);
    expect(t.player.streamInfo.info.value).toMatchObject({ width: 960, fps: null });
    // The bar is back, and the focus on "Edit".
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe(`player · actions ${EDIT_ACTION}`);
    // Measured by the player's clock.
    t.controller.statsValue = { ...t.controller.statsValue, decodedFrames: 25 };
    t.clock.advance(STATS_MS);
    expect(t.player.streamInfo.info.value).toMatchObject({ fps: 25 });
    // A zap: still on.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.played()).toEqual([2, 3]);
    expect(t.player.streamInfo.shown.value).toBe(true);
    // The row again: off, and nothing is read any more.
    await fromEdit();
    expect(t.player.streamInfo.shown.value).toBe(false);
    const reads = t.controller.statsReads;
    t.clock.advance(5 * STATS_MS);
    expect(t.controller.statsReads).toBe(reads);
    // On again, then Back: the player closes and the panel with it.
    await fromEdit();
    expect(t.player.streamInfo.shown.value).toBe(true);
    await t.press('BACK');
    expect(t.player.open.value).toBe(false);
    expect(t.player.streamInfo.shown.value).toBe(false);
    expect(t.clock.pending()).toBe(0);
  });

  it('reads nothing before the first play made the controller', () => {
    const t = setup();
    t.player.streamInfo.toggle();
    expect(t.made()).toBe(0);
    expect(t.player.streamInfo.info.value).toBeNull();
    t.player.streamInfo.hide();
  });
});

describe('the player: the picture (RELAY step 20c2b)', () => {
  it("goes round the modes from the info bar's third button, for every channel, and tells the app each one", async () => {
    const t = setup();
    expect(t.player.picture.value).toBe('fit');
    t.player.show(2);
    // The controller gets the mode when it is made, before the first play.
    expect(t.controller.pictures).toEqual(['fit']);
    expect(t.controller.plays).toHaveLength(1);
    await t.press('RIGHT');
    expect(t.at()).toBe(`player · actions ${PICTURE_ACTION}`);
    await t.press('OK');
    expect([t.player.picture.value, t.controller.pictures.slice(1), t.pictured]).toEqual(['zoom', ['zoom'], ['zoom']]);
    // The bar stays, with the focus on the button; the stream isn't touched.
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe(`player · actions ${PICTURE_ACTION}`);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.controller.stops).toBe(0);
    await t.press('OK', 'OK', 'OK');
    expect(t.pictured).toEqual(['zoom', 'stretch', '4:3', 'fit']);
    // A zap keeps the mode (the engine does), and nothing is asked again.
    await t.press('OK', 'CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.played()).toEqual([2, 3]);
    expect(t.player.picture.value).toBe('zoom');
    expect(t.controller.pictures).toEqual(['fit', 'zoom', 'stretch', '4:3', 'fit', 'zoom']);
    // Closed and opened again: the same mode, still not asked again.
    await t.press('BACK');
    t.player.show(1);
    expect(t.player.picture.value).toBe('zoom');
    expect(t.controller.pictures).toHaveLength(6);
  });

  it("starts with the kept mode, or shows fit where the engine can't show it (keeping the kept one)", async () => {
    const kept = setup('ltr', { picture: '4:3' });
    expect(kept.player.picture.value).toBe('4:3');
    kept.player.show(1);
    expect(kept.controller.pictures).toEqual(['4:3']);
    expect(kept.player.picture.value).toBe('4:3');
    const t = setup('ltr', { picture: 'zoom' });
    t.controller.pictureModes = ['fit', 'stretch', '4:3'];
    t.player.show(1);
    expect(t.player.picture.value).toBe('fit');
    expect(t.pictured).toEqual([]);
    // AVPlay's round: fit, stretch, 4:3.
    await t.press('RIGHT', 'OK', 'OK', 'OK');
    expect(t.pictured).toEqual(['stretch', '4:3', 'fit']);
  });
});

describe('the player: Settings › "Player" (RELAY step 38d3)', () => {
  it("lists the engine's modes, making the controller once, with the kept mode it shows", () => {
    const t = setup('ltr', { picture: 'zoom' });
    t.controller.pictureModes = ['fit', 'stretch', '4:3'];
    expect(t.made()).toBe(0);
    expect(t.player.pictureModes()).toEqual(['fit', 'stretch', '4:3']);
    expect(t.made()).toBe(1);
    // Made, the controller shows `fit` for the kept zoom it lacks.
    expect(t.player.picture.value).toBe('fit');
    expect(t.controller.pictures).toEqual(['zoom']);
    expect(t.player.pictureModes()).toEqual(['fit', 'stretch', '4:3']);
    expect(t.made()).toBe(1);
    expect(t.pictured).toEqual([]);
  });

  it('sets the picture for every channel from then on, as the info bar does, and tells the app', () => {
    const t = setup();
    t.player.setPicture('stretch');
    expect(t.made()).toBe(1);
    expect([t.player.picture.value, t.controller.pictures, t.pictured]).toEqual(['stretch', ['fit', 'stretch'], ['stretch']]);
    t.player.show(1);
    // The next play shows it: nothing asked again.
    expect(t.player.picture.value).toBe('stretch');
    expect(t.controller.pictures).toEqual(['fit', 'stretch']);
    // A mode the engine lacks shows as fit.
    t.controller.pictureModes = ['fit', 'stretch'];
    t.player.setPicture('4:3');
    expect([t.player.picture.value, t.pictured]).toEqual(['fit', ['stretch', 'fit']]);
  });

  it("sets the subtitles' size as the track menu does, telling the app once, without making the controller", () => {
    const t = setup('ltr', { subtitleSize: 'm' });
    t.player.setSubtitleSize('m');
    expect(t.sized).toEqual([]);
    t.player.setSubtitleSize('l');
    t.player.setSubtitleSize('l');
    expect([t.player.menu.size.value, t.sized]).toEqual(['l', ['l']]);
    expect(t.made()).toBe(0);
    // The menu's own steps go on from there.
    t.player.show(1);
    t.controller.setTracks(withFiles(0));
    t.controller.set('playing');
    t.controller.setSubtitles({ feed: 'file', cues: [] });
    t.player.menu.show('text');
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    expect(t.at()).toBe('tracks · style 0');
    t.nav.handle('LEFT');
    expect(t.sized).toEqual(['l', 'm']);
  });
});

describe('the player: what the app keeps (RELAY step 20c1)', () => {
  it('tells the app each channel whose stream opens, with its row, and shows its timing', async () => {
    const t = setup();
    t.controller.delayFor['x:s1:live:3'] = 750;
    t.player.show(2);
    expect(t.tuned).toEqual(['x:s1:live:2 @2']);
    expect(t.player.menu.delay.value).toBe(0);
    await t.press('CH_UP');
    // Not before the debounce: the bar moved, the stream not yet.
    expect(t.tuned).toEqual(['x:s1:live:2 @2']);
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.tuned).toEqual(['x:s1:live:2 @2', 'x:s1:live:3 @3']);
    expect(t.player.menu.delay.value).toBe(750);
    // Shown, not sent back.
    expect(t.controller.delays).toEqual([]);
    await t.press('PREV_CH');
    expect(t.tuned).toEqual(['x:s1:live:2 @2', 'x:s1:live:3 @3', 'x:s1:live:2 @2']);
    expect(t.player.menu.delay.value).toBe(0);
  });

  it("starts with the kept subtitle size and tells the app each change", async () => {
    const t = setup('ltr', { subtitleSize: 'l' });
    expect(t.player.menu.size.value).toBe('l');
    t.player.show(1);
    t.controller.setTracks(withFiles(0));
    t.controller.set('playing');
    t.controller.setSubtitles({ feed: 'file', cues: [] });
    await t.press('SUBTITLES', 'DOWN', 'DOWN');
    expect(t.at()).toBe('tracks · style 0');
    await t.press('RIGHT');
    expect(t.sized).toEqual([]);
    await t.press('LEFT', 'OK', 'OK');
    expect(t.player.menu.size.value).toBe('s');
    expect(t.sized).toEqual(['m', 'l', 's']);
  });
});

describe('the player: the start on the last channel (RELAY step 20c1)', () => {
  /** The profile's channel: row 12's, with the name and URL it had when it last played. */
  const KEPT: LiveRow = { item: { ...row(12).item, name: 'Kept 12', url: 'http://panel.test/live/u/p/912.ts' }, number: 13 };

  function resumed() {
    const t = setup();
    t.list.ready = false;
    t.player.resume(KEPT, 12);
    return t;
  }

  /** Answers every row read on its way (rows 10 and up aren't loaded). */
  async function answerReads(t: ReturnType<typeof setup>): Promise<void> {
    for (const read of t.list.loads.splice(0)) read.resolve();
    await flush();
  }

  it('plays the kept channel at once, before the list has it, and shows it at its row', async () => {
    performance.clearMarks('lablo:resume');
    const t = resumed();
    expect(t.at()).toBe('player · actions 1');
    expect(t.chrome).toEqual([true]);
    expect(t.player.info.value).toBe(true);
    expect(t.controller.plays).toEqual([liveRequest(KEPT)]);
    expect([t.player.target.value, t.player.playing.value, t.player.previous.value]).toEqual([12, 12, -1]);
    expect(t.player.row(12)).toBe(KEPT);
    expect(t.player.row(11)).toBeNull();
    // It was the last channel already.
    expect(t.tuned).toEqual([]);
    expect(t.list.locates.map((l) => [l.key, l.guess])).toEqual([['x:s1:live:12', 12]]);
    expect(performance.getEntriesByName('lablo:resume')).toHaveLength(1);
    // No rows to zap through yet.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.player.target.value).toBe(12);
    // A second resume or a show changes nothing while it shows.
    t.player.resume(row(3), 3);
    t.player.show(3);
    expect(t.controller.plays).toHaveLength(1);
  });

  it("moves to the row the list found it at, showing it until that row's chunk is in, then zaps from there", async () => {
    const t = resumed();
    t.list.ready = true;
    t.list.locates[0]!.answer(15);
    await flush();
    expect([t.player.target.value, t.player.playing.value]).toEqual([15, 15]);
    // Row 15's chunk is on its way: still the kept row, never an empty bar.
    expect(t.player.row(15)).toBe(KEPT);
    expect(t.player.row(12)).toBeNull();
    expect(t.tuned).toEqual([]);
    await answerReads(t);
    // (The fake list's row 15 stands for the channel it found there.)
    expect(t.player.row(15)).toEqual(row(15));
    expect(t.tuned).toEqual(['x:s1:live:15 @15']);
    expect(t.controller.plays).toHaveLength(1);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await answerReads(t);
    expect(t.controller.played()).toEqual([812, 16]);
    expect(t.player.previous.value).toBe(15);
    expect(t.tuned).toEqual(['x:s1:live:15 @15', 'x:s1:live:16 @16']);
    await t.press('PREV_CH');
    expect(t.controller.plays[2]).toEqual(liveRequest(row(15)));
  });

  it('found at its own row, a loaded one: the list takes over at once', async () => {
    const t = resumed();
    t.list.ready = true;
    t.list.loaded.add(12);
    t.list.locates[0]!.answer(12);
    await flush();
    expect(t.player.row(12)).toEqual(row(12));
    expect(t.tuned).toEqual(['x:s1:live:12 @12']);
  });

  it("not in the list: keeps showing it, zaps from its row, and Try again plays it again", async () => {
    const t = resumed();
    t.list.ready = true;
    t.list.locates[0]!.answer(-1);
    await flush();
    expect(t.player.row(12)).toBe(KEPT);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.controller.plays).toEqual([liveRequest(KEPT), liveRequest(KEPT)]);
    expect(t.tuned).toEqual([]);
    await t.press('CH_DOWN');
    t.clock.advance(ZAP_DELAY_MS);
    await answerReads(t);
    expect(t.controller.played()).toEqual([812, 812, 11]);
    // Back on row 12 now: the list's own channel.
    t.list.loaded.add(12);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays[3]).toEqual(liveRequest(row(12)));
  });

  it('a zap before the list found it wins; so does a close', async () => {
    const t = resumed();
    t.list.ready = true;
    await t.press('CH_UP');
    // The bar moved on: a late answer moves nothing.
    t.list.locates[0]!.answer(15);
    await flush();
    expect(t.player.target.value).toBe(13);
    t.clock.advance(ZAP_DELAY_MS);
    await answerReads(t);
    expect(t.controller.played()).toEqual([812, 13]);
    expect(t.player.previous.value).toBe(12);
    expect(t.tuned).toEqual(['x:s1:live:13 @13']);
    // Row 12 is the list's own now.
    expect(t.player.row(12)).toBeNull();

    const c = resumed();
    await c.press('BACK');
    expect(c.closed).toEqual([12]);
    c.list.ready = true;
    c.list.locates[0]!.answer(15);
    await flush();
    expect([c.player.target.value, c.player.playing.value]).toEqual([12, 12]);
    expect(c.tuned).toEqual([]);
  });

  it("says nothing of a row found after another play or a close, and nothing when the search fails", async () => {
    const t = resumed();
    t.list.ready = true;
    t.list.locates[0]!.answer(15);
    await flush();
    // The chunk is still on its way when the user zaps.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    // Row 15's read answers first, then row 16's.
    await answerReads(t);
    expect(t.list.loads).toEqual([]);
    expect(t.tuned).toEqual(['x:s1:live:16 @16']);
    const f = resumed();
    f.list.locates[0]!.fail();
    await flush();
    expect([f.player.target.value, f.player.row(12)]).toEqual([12, KEPT]);
  });

  it('marks the kept channel\'s first frame once, and no other', async () => {
    performance.clearMarks('lablo:resume-frame');
    const t = resumed();
    t.controller.set('opening');
    expect(performance.getEntriesByName('lablo:resume-frame')).toHaveLength(0);
    t.controller.set('playing');
    t.controller.set('buffering');
    t.controller.set('playing');
    expect(performance.getEntriesByName('lablo:resume-frame')).toHaveLength(1);
    const s = setup();
    s.player.show(2);
    s.controller.set('playing');
    // A zap or a close before its frame: no mark.
    const z = resumed();
    z.list.ready = true;
    z.list.loaded.add(13);
    await z.press('CH_UP');
    z.clock.advance(ZAP_DELAY_MS);
    expect(z.controller.played()).toEqual([812, 13]);
    z.controller.set('playing');
    const c = resumed();
    c.player.close();
    c.controller.set('playing');
    expect(performance.getEntriesByName('lablo:resume-frame')).toHaveLength(1);
  });

  it('moves nothing when the channel played again is the list\'s own row', async () => {
    const t = resumed();
    t.list.ready = true;
    t.list.loaded.add(12);
    t.list.loaded.add(13);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await t.press('CH_DOWN');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays.slice(1)).toEqual([liveRequest(row(13)), liveRequest(row(12))]);
    t.list.locates[0]!.answer(15);
    await flush();
    expect([t.player.target.value, t.player.playing.value]).toEqual([12, 12]);
    expect(t.player.row(12)).toEqual(row(12));
  });

  it("keeps showing the kept channel when its found row can't be read, and says nothing", async () => {
    const t = resumed();
    t.list.ready = true;
    // (The fake's reads of rows past its end answer nothing, as a failed chunk read does.)
    t.list.locates[0]!.answer(25);
    await flush();
    await answerReads(t);
    expect([t.player.target.value, t.player.row(25)]).toEqual([25, KEPT]);
    expect(t.tuned).toEqual([]);
  });
});

describe('the player: a catalog refresh while it plays (RELAY step 22a)', () => {
  /** Row 1 played, then row 2 (row 1 is PRE-CH's). */
  async function zapped() {
    const t = setup();
    t.player.show(1);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.played()).toEqual([1, 2]);
    expect([t.player.playing.value, t.player.previous.value]).toEqual([2, 1]);
    t.tuned.length = 0;
    return t;
  }

  /** The list is replaced: no row is known until it is read again. */
  function replaced(t: ReturnType<typeof setup>): void {
    t.list.loaded.clear();
  }

  it("keeps the stream and its row on show, then moves it and PRE-CH's channel to their rows in the new list", async () => {
    const t = await zapped();
    t.player.listChanging();
    replaced(t);
    expect(t.list.locates.map((l) => [l.key, l.guess])).toEqual([
      ['x:s1:live:2', 2],
      ['x:s1:live:1', 1],
    ]);
    // Until the new list answers, the bar keeps the channel playing.
    expect(t.player.row(2)).toEqual(row(2));
    t.list.locates[0]!.answer(7);
    t.list.locates[1]!.answer(5);
    await flush();
    expect([t.player.target.value, t.player.playing.value, t.player.previous.value]).toEqual([7, 7, 5]);
    expect(t.player.row(7)).toEqual(row(2));
    for (const read of t.list.loads.splice(0)) read.resolve();
    await flush();
    // (The fake list's row 7 stands for the channel it found there.)
    expect(t.player.row(7)).toEqual(row(7));
    expect(t.tuned).toEqual(['x:s1:live:7 @7']);
    // Never played again, never stopped.
    expect(t.controller.played()).toEqual([1, 2]);
    expect(t.controller.stops).toBe(0);
    await t.press('PREV_CH');
    for (const read of t.list.loads.splice(0)) read.resolve();
    await flush();
    expect(t.controller.played()).toEqual([1, 2, 5]);
  });

  it("keeps a channel gone from the new list on show at its row; PRE-CH's goes", async () => {
    const t = await zapped();
    t.player.listChanging();
    replaced(t);
    t.list.locates[0]!.answer(-1);
    t.list.locates[1]!.answer(-1);
    await flush();
    expect([t.player.target.value, t.player.playing.value, t.player.previous.value]).toEqual([2, 2, -1]);
    expect(t.player.row(2)).toEqual(row(2));
    await t.press('PREV_CH');
    expect(t.controller.played()).toEqual([1, 2]);
  });

  it('moves the focus off "Previous channel" when its channel leaves the list under it, to "Audio and subtitles" (step 96b, V1)', async () => {
    const t = await zapped();
    expect(t.player.info.value).toBe(true);
    await t.press('LEFT');
    expect(t.at()).toBe('player · actions 0');
    t.player.listChanging();
    replaced(t);
    t.list.locates[0]!.answer(-1);
    t.list.locates[1]!.answer(-1);
    await flush();
    expect(t.player.previous.value).toBe(-1);
    expect(t.at()).toBe(`player · actions ${TRACKS_ACTION}`);
  });

  it('leaves the focus on "Previous channel" while its channel is still in the list, and on another button when it goes (step 96b, V1)', async () => {
    const t = await zapped();
    await t.press('LEFT');
    t.player.listChanging();
    replaced(t);
    t.list.locates[0]!.answer(7);
    t.list.locates[1]!.answer(5);
    await flush();
    expect(t.player.previous.value).toBe(5);
    expect(t.at()).toBe('player · actions 0');
    // On "Picture", the channel before going moves nothing.
    const u = await zapped();
    await u.press('RIGHT');
    expect(u.at()).toBe(`player · actions ${PICTURE_ACTION}`);
    u.player.listChanging();
    replaced(u);
    u.list.locates[0]!.answer(-1);
    u.list.locates[1]!.answer(-1);
    await flush();
    expect(u.player.previous.value).toBe(-1);
    expect(u.at()).toBe(`player · actions ${PICTURE_ACTION}`);
  });

  it('a zap or PRE-CH before the new list answers wins', async () => {
    const t = await zapped();
    t.player.listChanging();
    await t.press('PREV_CH');
    expect(t.controller.played()).toEqual([1, 2, 1]);
    expect(t.player.previous.value).toBe(2);
    t.list.locates[0]!.answer(9);
    t.list.locates[1]!.answer(8);
    await flush();
    expect([t.player.target.value, t.player.playing.value, t.player.previous.value]).toEqual([1, 1, 2]);
    expect(t.tuned).toEqual(['x:s1:live:1 @1']);
  });

  it("leaves PRE-CH's channel as it is when its row isn't known", async () => {
    const t = await zapped();
    t.list.loaded.delete(1);
    t.player.listChanging();
    expect(t.list.locates.map((l) => l.key)).toEqual(['x:s1:live:2']);
    expect(t.player.previous.value).toBe(1);
  });

  it('a search that fails changes nothing', async () => {
    const t = await zapped();
    t.player.listChanging();
    t.list.locates[0]!.fail();
    t.list.locates[1]!.fail();
    await flush();
    expect([t.player.target.value, t.player.playing.value, t.player.previous.value]).toEqual([2, 2, 1]);
  });

  it('asks nothing while closed, and nothing for PRE-CH before a second channel', async () => {
    const t = setup();
    t.player.listChanging();
    expect(t.list.locates).toEqual([]);
    t.player.show(3);
    t.player.listChanging();
    expect(t.list.locates.map((l) => [l.key, l.guess])).toEqual([['x:s1:live:3', 3]]);
    t.player.close();
    t.player.listChanging();
    expect(t.list.locates).toHaveLength(1);
  });

  it("pins nothing before a stream opened: a waiting zap plays the new list's row, and the app hears of it", async () => {
    const t = setup();
    t.list.loaded.delete(4);
    t.player.show(4);
    // Row 4's chunk is on its way: nothing plays yet.
    expect(t.controller.plays).toEqual([]);
    await t.press('CH_UP');
    t.player.listChanging();
    expect(t.list.locates).toEqual([]);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.played()).toEqual([5]);
    expect(t.tuned).toEqual(['x:s1:live:5 @5']);
  });
});

describe('the player: catch-up (RELAY step 25a)', () => {
  const EVENING: ArchiveProgramme = { start: 29_000_000, end: 29_000_060, title: 'Evening News' };
  /** The app's request: a timeshift URL named by the row and the programme's start (`null` for row 9). */
  const archiveOf = (r: LiveRow, p: ArchiveProgramme): PlayRequest | null =>
    r.number === 10 ? null : { key: r.item.key, src: r.item.src, mode: 'catchup', candidates: [{ url: `http://panel.test/timeshift/u/p/60/${p.start}/${r.number + 99}.ts`, container: 'ts' }] };
  const asked: string[] = [];
  const catchupRequest = (r: LiveRow, p: ArchiveProgramme): PlayRequest | null => {
    asked.push(`${r.item.key} ${p.start}`);
    return archiveOf(r, p);
  };

  it("opens on a row and plays the programme from its archive: the info bar shows it, the last channel isn't changed", () => {
    asked.length = 0;
    const t = setup('ltr', { catchupRequest });
    t.player.catchup(4, EVENING);
    // Step 25d: on the seek bar.
    expect(t.at()).toBe('player · seek 0');
    expect(t.chrome).toEqual([true]);
    expect(asked).toEqual([`x:s1:live:4 ${EVENING.start}`]);
    expect(t.controller.plays).toEqual([archiveOf(row(4), EVENING)]);
    expect(t.player.archive.value).toEqual(EVENING);
    expect(t.player).toMatchObject({ target: { value: 4 }, playing: { value: 4 }, plays: { value: 1 }, info: { value: true } });
    expect(t.tuned).toEqual([]);
    // A second open while it shows does nothing.
    t.player.catchup(5, EVENING);
    t.player.show(5);
    expect(t.controller.plays).toHaveLength(1);
  });

  it('plays the channel live when its URL carries no catch-up, or the app has no catch-up', () => {
    const t = setup('ltr', { catchupRequest });
    t.player.catchup(9, EVENING);
    expect(t.controller.plays).toEqual([liveRequest(row(9))]);
    expect(t.player.archive.value).toBeNull();
    expect(t.tuned).toEqual(['x:s1:live:9 @9']);
    const bare = setup();
    bare.player.catchup(2, EVENING);
    expect(bare.controller.plays).toEqual([liveRequest(row(2))]);
    expect(bare.player.archive.value).toBeNull();
  });

  it("reads the row's chunk first when the list hasn't it yet", async () => {
    const t = setup('ltr', { catchupRequest });
    t.player.catchup(12, EVENING);
    expect(t.controller.plays).toEqual([]);
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.plays).toEqual([archiveOf(row(12), EVENING)]);
    expect(t.player.archive.value).toEqual(EVENING);
  });

  it('leaves the archive for the live channels on a zap, a number or the previous channel', async () => {
    const t = setup('ltr', { catchupRequest });
    t.player.show(2);
    t.player.close();
    t.player.catchup(4, EVENING);
    // The channel watched before (it stays across a close).
    expect(t.player.previous.value).toBe(2);
    // A zap: the archive's programme stays until the new channel's stream opens.
    await t.press('CH_UP');
    expect(t.player.archive.value).toEqual(EVENING);
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays[2]).toEqual(liveRequest(row(5)));
    expect(t.player.archive.value).toBeNull();
    expect(t.player.previous.value).toBe(4);
    // The previous channel is row 4, live.
    await t.press('PREV_CH');
    expect(t.controller.plays[3]).toEqual(liveRequest(row(4)));
    expect(t.player.archive.value).toBeNull();
    t.player.close();
    // A number.
    t.player.catchup(4, EVENING);
    await t.press('DIGIT_7');
    t.clock.advance(DIGITS_MS);
    await flush();
    t.list.finds[0]!.answer(6);
    await flush();
    expect(t.controller.plays[5]).toEqual(liveRequest(row(6)));
    expect(t.player.archive.value).toBeNull();
  });

  it('plays the programme again from "Try again", and closes on Back without it', async () => {
    asked.length = 0;
    const t = setup('ltr', { catchupRequest });
    t.player.catchup(4, EVENING);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.controller.plays).toEqual([archiveOf(row(4), EVENING), archiveOf(row(4), EVENING)]);
    expect(asked).toHaveLength(2);
    expect(t.player.archive.value).toEqual(EVENING);
    expect(t.player.previous.value).toBe(-1);
    await t.press('BACK');
    expect(t.closed).toEqual([4]);
    expect(t.controller.stops).toBe(1);
    expect(t.player.archive.value).toBeNull();
    // Opened live afterwards, nothing of the archive is left.
    t.player.show(4);
    expect(t.controller.plays[2]).toEqual(liveRequest(row(4)));
    expect(t.player.archive.value).toBeNull();
  });
});

describe("the player: catch-up's position, pause, seeking and end (RELAY step 25d)", () => {
  const MIN = 60_000;
  const EVENING: ArchiveProgramme = { start: 29_000_000, end: 29_000_060, title: 'Evening News' };
  const START = EVENING.start * MIN;
  /** Two days after the evening: every seek stays in the archive. */
  const LATER = (EVENING.end + 2 * 1440) * MIN;
  /** The app's request: a timeshift URL naming its start (epoch ms) and the row. */
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  /** Each play's start: a catch-up's (epoch ms), or `live`. */
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** Opens row 4's evening and shows its picture at `media` ms. */
  const opened = (options: Parameters<typeof setup>[1] = {}, programme = EVENING, media = 90_000, dir: 'ltr' | 'rtl' = 'ltr') => {
    const t = setup(dir, { catchupRequest: archiveOf, wallAt: LATER, ...options });
    t.player.catchup(4, programme);
    t.controller.media = media;
    t.controller.set('playing');
    return t;
  };

  it('opens on the seek bar, reads the position every second, and moves between the bar and the buttons with UP and DOWN', async () => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: LATER });
    t.player.catchup(4, EVENING);
    expect(t.at()).toBe('player · seek 0');
    // Until the picture shows, the position is the stream's start.
    expect(t.player.position.value).toEqual({ time: START, seeking: false, live: false });
    t.controller.media = 90_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: START + 90_000, seeking: false, live: false });
    // UP and DOWN: the bar and its buttons, no zap; CH+ still zaps.
    await t.press('DOWN');
    expect(t.at()).toBe('player · actions 1');
    await t.press('DOWN');
    expect(t.at()).toBe('player · actions 1');
    await t.press('UP');
    expect(t.at()).toBe('player · seek 0');
    await t.press('UP');
    expect(t.at()).toBe('player · seek 0');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays).toHaveLength(1);
    // LEFT and RIGHT on the buttons move between them.
    await t.press('DOWN', 'RIGHT');
    expect(t.at()).toBe('player · actions 2');
    // The bar hides: the keys are the seek bar's again.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    expect(t.at()).toBe('player · seek 0');
    // Hidden, UP or DOWN only shows the bar.
    await t.press('DOWN');
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(starts(t)).toEqual([START, 'live']);
    expect(t.player.position.value).toBeNull();
    expect(t.at()).toBe('player · actions 0');
    expect(t.player.screen.value!.zone('seek')).toMatchObject({ count: 0 });
    // Live, the bar hides with the focus on its buttons, and no position is read.
    t.controller.set('playing');
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    expect(t.at()).toBe('player · actions 0');
    // (Only "Still watching?"'s count is left: step 39c.)
    expect(t.clock.pending()).toBe(1);
  });

  it('takes the focus to the seek bar on FF from the buttons, and pauses on a pointer click on the bar', async () => {
    const t = opened();
    await t.press('DOWN', 'FF');
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.position.value).toEqual({ time: START + 90_000 + 5 * MIN, seeking: true, live: false });
    t.player.screen.value!.click('seek', 0);
    expect(t.controller.pauses).toEqual(['pause']);
  });

  it('pauses and plays on: OK on the seek bar or with the bar hidden, and PLAY/PAUSE; the bar stays while paused', async () => {
    const t = opened();
    await t.press('OK');
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.controller.status.state).toBe('paused');
    // Paused, the bar stays up.
    t.clock.advance(3 * INFO_MS);
    expect(t.player.info.value).toBe(true);
    await t.press('PLAY_PAUSE');
    expect(t.controller.pauses).toEqual(['pause', 'resume']);
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    // Hidden: OK pauses and shows the bar.
    await t.press('OK');
    expect(t.controller.pauses).toEqual(['pause', 'resume', 'pause']);
    expect(t.player.info.value).toBe(true);
    // On a button, OK presses it ("Picture").
    await t.press('PLAY_PAUSE', 'DOWN', 'RIGHT', 'OK');
    expect(t.controller.pauses).toHaveLength(4);
    expect(t.player.picture.value).toBe('zoom');
    // Buffering pauses too.
    t.controller.set('buffering');
    await t.press('PLAY_PAUSE');
    expect(t.controller.status.state).toBe('paused');
    // Before the picture, nothing to pause.
    const early = setup('ltr', { catchupRequest: archiveOf, wallAt: LATER });
    early.player.catchup(4, EVENING);
    await early.press('OK');
    expect(early.controller.pauses).toEqual([]);
  });

  it('seeks a stream that cannot seek inside by a new URL from the target cut to the minute, once the keys rest', async () => {
    const t = opened();
    await t.press('RIGHT', 'RIGHT', 'RIGHT');
    // The bar shows the target while it waits; the stream is untouched.
    expect(t.player.position.value).toEqual({ time: START + 90_000 + 3 * MIN, seeking: true, live: false });
    expect(t.player.info.value).toBe(true);
    t.clock.advance(SEEK_DELAY_MS - 1);
    expect(t.controller.plays).toHaveLength(1);
    t.clock.advance(1);
    // 4:30 in: the new URL starts at 5:00, and the position is there until the picture shows.
    expect(starts(t)).toEqual([START, START + 5 * MIN]);
    expect(t.controller.seeks).toEqual([]);
    expect(t.player.position.value).toEqual({ time: START + 5 * MIN, seeking: false, live: false });
    expect(t.player.archive.value).toEqual(EVENING);
    expect(t.at()).toBe('player · seek 0');
    // The new stream's media time counts from its own start.
    t.controller.media = 30_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(START + 5 * MIN + 30_000);
    // Back past the programme's start stops there.
    for (let i = 0; i < 7; i += 1) await t.press('LEFT');
    expect(t.player.position.value!.time).toBe(START);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, START + 5 * MIN, START]);
  });

  it('moves further while a key is held, FF and RW further still, and stops at the last minute', async () => {
    const t = opened();
    // Ten RIGHTs 100 ms apart: eight minutes, then five minutes each.
    for (let i = 0; i < 10; i += 1) {
      await t.press('RIGHT');
      t.clock.advance(100);
    }
    expect(t.player.position.value!.time).toBe(START + 90_000 + 8 * MIN + 2 * 5 * MIN);
    // A pause longer than a held key's starts a new run: one minute again.
    t.clock.advance(250);
    await t.press('RIGHT');
    expect(t.player.position.value!.time).toBe(START + 90_000 + 19 * MIN);
    // A turn back starts a new run: one minute, even straight after a held RIGHT (eight minutes, then five).
    t.clock.advance(400);
    for (let i = 0; i < 9; i += 1) await t.press('RIGHT');
    await t.press('LEFT');
    expect(t.player.position.value!.time).toBe(START + 90_000 + 31 * MIN);
    // So does another key: RW straight after a held LEFT moves five minutes, not ten.
    for (let i = 0; i < 8; i += 1) await t.press('LEFT');
    expect(t.player.position.value!.time).toBe(START + 90_000 + 19 * MIN);
    await t.press('RW');
    expect(t.player.position.value!.time).toBe(START + 90_000 + 14 * MIN);
    // FF held: five minutes, then ten, to the programme's last minute at most.
    for (let i = 0; i < 12; i += 1) await t.press('FF');
    expect(t.player.position.value!.time).toBe(START + 59 * MIN);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, START + 59 * MIN]);
  });

  it('seeks inside an HLS archive on show, playing or paused, and by URL where the engine refuses or the target is before its start', async () => {
    const t = opened();
    t.controller.container = 'hls';
    t.controller.set('playing');
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([90_000 + MIN]);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.player.position.value).toEqual({ time: START + 90_000 + MIN, seeking: false, live: false });
    // Paused: the seek keeps it paused.
    await t.press('OK', 'LEFT', 'LEFT');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([150_000, 30_000]);
    expect(t.controller.status.state).toBe('paused');
    // The engine refuses: the URL from the target, to the minute.
    t.controller.seekOk = false;
    await t.press('FF');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([150_000, 30_000, 330_000]);
    expect(starts(t)).toEqual([START, START + 6 * MIN]);
    // An HLS stream from 6:00: back to 1:00 is before its start, so a URL.
    t.controller.seekOk = true;
    t.controller.media = 0;
    t.controller.set('playing');
    await t.press('RW');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toHaveLength(3);
    expect(starts(t)).toEqual([START, START + 6 * MIN, START + MIN]);
    // Before the picture, a URL too.
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, START + 6 * MIN, START + MIN, START + 2 * MIN]);
  });

  it('goes live when a seek passes now, and comes back from "Live" with a step back', async () => {
    // A programme on air, reached from 25 minutes in: now is 5 minutes ahead.
    const wallMin = 29_500_000;
    const onAir: ArchiveProgramme = { start: wallMin - 30, end: wallMin + 30, title: 'On Air' };
    const t = opened({ wallAt: wallMin * MIN }, onAir, 25 * MIN);
    await t.press('FF');
    expect(t.player.position.value).toEqual({ time: wallMin * MIN, seeking: true, live: true });
    // A close drops it: opened again, the position is the stream's start, not "Live".
    t.player.close();
    t.player.catchup(4, onAir);
    t.controller.set('playing');
    expect(t.player.position.value).toEqual({ time: onAir.start * MIN, seeking: false, live: false });
    await t.press('FF');
    // A step back leaves "Live": a minute before now.
    await t.press('LEFT');
    expect(t.player.position.value).toEqual({ time: (wallMin - 1) * MIN, seeking: true, live: false });
    await t.press('RIGHT', 'RIGHT');
    expect(t.player.position.value!.live).toBe(true);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([onAir.start * MIN, onAir.start * MIN, 'live']);
    expect(t.controller.plays[2]).toEqual(liveRequest(row(4)));
    expect(t.player.archive.value).toBeNull();
    expect(t.player.position.value).toBeNull();
    expect(t.tuned).toEqual(['x:s1:live:4 @4']);
    expect(t.at()).toBe('player · actions 1');
    // Live, the catch-up's seek keys do nothing: PLAY_PAUSE holds the channel since step 66d, and RW rewinds only with the app's programme on air (step 66e).
    t.controller.set('playing');
    await t.press('FF', 'RW');
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.plays).toHaveLength(3);
    expect(t.controller.pauses).toEqual([]);
  });

  it('runs the timeline left to right in Arabic too: RIGHT goes forward', async () => {
    const t = opened({}, EVENING, 90_000, 'rtl');
    await t.press('RIGHT');
    expect(t.player.position.value!.time).toBe(START + 90_000 + MIN);
  });

  it('plays on past the programme: the info bar moves on to the programme aired then, asked once per end', async () => {
    const asked: number[] = [];
    const answers: ((p: ArchiveProgramme | null) => void)[] = [];
    const programmeAt = (r: LiveRow, at: number): Promise<ArchiveProgramme | null> => {
      asked.push(at);
      expect(r.item.key).toBe('x:s1:live:4');
      return new Promise((resolve) => answers.push(resolve));
    };
    const t = opened({ programmeAt }, EVENING, 59 * MIN);
    t.clock.advance(POSITION_MS);
    expect(asked).toEqual([]);
    // At the end and just past it, a stream that ends may still send `ended`.
    t.controller.media = 60 * MIN + PLAY_ON_MS - 1000;
    t.clock.advance(POSITION_MS);
    expect(asked).toEqual([]);
    t.controller.media = 60 * MIN + PLAY_ON_MS;
    t.clock.advance(POSITION_MS);
    t.clock.advance(POSITION_MS);
    expect(asked).toEqual([START + 60 * MIN + PLAY_ON_MS]);
    const next: ArchiveProgramme = { start: EVENING.end, end: EVENING.end + 30, title: 'Late Show' };
    answers[0]!(next);
    await flush();
    expect(t.player.archive.value).toEqual(next);
    // Its own end later asks again; an answer that isn't later keeps the programme, and isn't asked again.
    t.controller.media = 90 * MIN + PLAY_ON_MS;
    t.clock.advance(POSITION_MS);
    answers[1]!(EVENING);
    await flush();
    t.clock.advance(3 * POSITION_MS);
    expect(asked).toHaveLength(2);
    expect(t.player.archive.value).toEqual(next);
    // Seeks within the new programme stop at its start.
    for (let i = 0; i < 40; i += 1) await t.press('LEFT');
    expect(t.player.position.value!.time).toBe(next.start * MIN);
  });

  it("doesn't move on past the programme while a seek waits", async () => {
    const asked: number[] = [];
    const programmeAt = (_r: LiveRow, at: number): Promise<ArchiveProgramme | null> => {
      asked.push(at);
      return Promise.resolve(null);
    };
    // Past the end; the first reading comes at 1 s, while a LEFT pressed at 0.5 s waits.
    const t = opened({ programmeAt }, EVENING, 60 * MIN + PLAY_ON_MS);
    t.clock.advance(500);
    await t.press('LEFT');
    t.clock.advance(500);
    expect(asked).toEqual([]);
    t.clock.advance(100);
    expect(starts(t)).toEqual([START, START + 59 * MIN]);
    expect(asked).toEqual([]);
  });

  it('shows the end card when the stream ends: "Watch live" plays the channel live, "Back to the guide" closes', async () => {
    const t = opened();
    await t.press('RIGHT');
    t.controller.set('ended');
    // The card takes over: no seek waits.
    expect(t.at()).toBe('player · card 0');
    expect(t.player.info.value).toBe(true);
    t.clock.advance(SEEK_DELAY_MS + INFO_MS);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.player.info.value).toBe(true);
    // The catch-up's keys are the card's: FF seeks nothing.
    await t.press('FF');
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.plays).toHaveLength(1);
    await t.press('OK');
    expect(starts(t)).toEqual([START, 'live']);
    expect(t.player.archive.value).toBeNull();
    t.player.close();
    t.player.catchup(4, EVENING);
    t.controller.set('ended');
    await t.press('RIGHT');
    expect(t.at()).toBe('player · card 1');
    await t.press('OK');
    expect(t.closed).toEqual([4, 4]);
    expect(t.player.open.value).toBe(false);
    // Live, an end shows no card (the controller calls a live end a failure).
    t.player.show(2);
    t.controller.set('ended');
    expect(t.at()).toBe('player · actions 0');
  });

  it('drops a waiting seek on a zap, a number, the previous channel or a close', async () => {
    const t = opened();
    // Zapping for longer than the seek's delay: the zap plays, the seek never does.
    await t.press('RIGHT', 'CH_DOWN');
    t.clock.advance(300);
    await t.press('CH_DOWN');
    t.clock.advance(300);
    await t.press('CH_DOWN');
    t.clock.advance(ZAP_DELAY_MS + SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, 'live']);
    expect(t.player.playing.value).toBe(1);
    t.player.close();
    t.player.catchup(4, EVENING);
    await t.press('RIGHT', 'DIGIT_3');
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.plays).toHaveLength(3);
    await t.press('BACK', 'RIGHT', 'PREV_CH');
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, 'live', START, 'live']);
    t.player.close();
    t.player.catchup(4, EVENING);
    await t.press('RIGHT');
    t.player.close();
    expect(t.clock.pending()).toBe(0);
    expect(t.controller.plays).toHaveLength(5);
    expect(t.player.position.value).toBeNull();
    // A zap to a row still being read: the seek doesn't come first and drop it.
    t.player.catchup(9, EVENING);
    t.controller.set('playing');
    await t.press('RIGHT', 'CH_UP');
    t.clock.advance(ZAP_DELAY_MS + SEEK_DELAY_MS);
    expect(t.controller.plays).toHaveLength(6);
    t.list.loads[0]!.resolve();
    await flush();
    expect(starts(t)).toEqual([START, 'live', START, 'live', START, START, 'live']);
  });
});

describe('the player: start over, a programme on air from its archive (RELAY step 66b)', () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const START = ON_AIR.start * MIN;
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** Starts row 4's programme over now, shows its picture, and reads the position at `media` ms of it. */
  const startedOver = (media: number, programme = ON_AIR) => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: NOW_MIN * MIN });
    t.player.catchup(4, programme);
    t.controller.set('playing');
    t.controller.media = media;
    t.clock.advance(POSITION_MS);
    return t;
  };

  it('plays it from its start on the seek bar, as a programme gone by', () => {
    const t = startedOver(0);
    expect(starts(t)).toEqual([START]);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.position.value).toEqual({ time: START, seeking: false, live: false });
  });

  it('goes live, with no end card, when the archive ends near the live edge', async () => {
    // A minute behind now (and the second the position was read). The ended state said twice (new tracks) goes live once.
    const t = startedOver(39 * MIN);
    t.controller.set('ended');
    t.controller.set('ended');
    t.clock.advance(0);
    expect(starts(t)).toEqual([START, 'live']);
    expect(t.controller.plays[1]).toEqual(liveRequest(row(4)));
    expect(t.player.archive.value).toBeNull();
    expect(t.player.position.value).toBeNull();
    expect(t.tuned).toEqual(['x:s1:live:4 @4']);
    expect(t.at()).toBe('player · actions 1');
    // Exactly at the edge: live too.
    const u = startedOver(40 * MIN - LIVE_EDGE_MS + POSITION_MS);
    u.controller.set('ended');
    u.clock.advance(0);
    expect(starts(u)).toEqual([START, 'live']);
  });

  it('plays on from the minute it stopped when it ends further behind, and goes live once a play gives under a minute', async () => {
    // Ten minutes in: the archive was cut 30 minutes behind now. Just past the edge counts as behind.
    const t = startedOver(10 * MIN + 30_000);
    t.controller.set('ended');
    t.clock.advance(0);
    const onward = START + 10 * MIN;
    expect(starts(t)).toEqual([START, onward]);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.at()).toBe('player · seek 0');
    expect(t.tuned).toEqual([]);
    // No card came between.
    expect(t.player.screen.value!.zone('card')).toMatchObject({ count: 0 });
    // It plays from there: the position follows the new start.
    t.controller.set('playing');
    t.controller.media = 5 * MIN;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: onward + 5 * MIN, seeking: false, live: false });
    // Exactly a minute played on: on again.
    t.controller.media = MIN;
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    t.clock.advance(0);
    expect(starts(t)).toEqual([START, onward, onward + MIN]);
    // Under a minute: the archive has nothing newer, so live.
    t.controller.set('playing');
    t.controller.media = MIN - 1000;
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    t.clock.advance(0);
    expect(starts(t)).toEqual([START, onward, onward + MIN, 'live']);
    // And just behind the edge plays on (a second past it).
    const u = startedOver(40 * MIN - LIVE_EDGE_MS);
    u.controller.set('ended');
    u.clock.advance(0);
    expect(starts(u)).toEqual([START, START + 38 * MIN]);
  });

  it("shows the end card as before at the programme's end, and when a programme gone by stops short", async () => {
    // Asked on air, it ended an hour later in its last minute: that is its end.
    const t = startedOver(0);
    t.clock.advance(60 * MIN);
    t.controller.media = 59 * MIN;
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    t.clock.advance(0);
    expect(t.at()).toBe('player · card 0');
    expect(starts(t)).toEqual([START]);
    // A second short of its last minute: it plays on from there.
    const v = startedOver(0);
    v.clock.advance(60 * MIN);
    v.controller.media = 59 * MIN - 1000;
    v.clock.advance(POSITION_MS);
    v.controller.set('ended');
    v.clock.advance(0);
    expect(starts(v)).toEqual([START, START + 58 * MIN]);
    // A programme that had ended when it was asked for, cut short by the archive: the card.
    const gone: ArchiveProgramme = { start: NOW_MIN - 180, end: NOW_MIN - 120, title: 'Gone By' };
    const u = startedOver(10 * MIN, gone);
    u.controller.set('ended');
    u.clock.advance(0);
    expect(u.at()).toBe('player · card 0');
    expect(starts(u)).toEqual([gone.start * MIN]);
  });

  it("drops a waiting play-on when a zap, a close or another play comes first", async () => {
    const t = startedOver(10 * MIN);
    t.controller.set('ended');
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(starts(t)).toEqual([START, 'live']);
    expect(t.controller.plays[1]).toEqual(liveRequest(row(5)));
    // The ended state said twice leaves one step waiting, and the close drops it.
    const u = startedOver(39 * MIN);
    u.controller.set('ended');
    u.controller.set('ended');
    u.player.close();
    expect(u.clock.pending()).toBe(0);
    u.clock.advance(0);
    expect(starts(u)).toEqual([START]);
  });
});

describe('the info bar\'s "Start over" (RELAY step 66c)', () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const START = ON_AIR.start * MIN;
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  const WITH = [...CHANNEL_ACTIONS, 'startOver'];
  /** The player with "Start over" on the rows in `can` (each row asked is counted in `asked`); `listed` stands for the list's version and minute. */
  const open = (can: Set<number> = new Set([4]), listed = signal(0)) => {
    const asked: number[] = [];
    const t = setup('ltr', {
      catchupRequest: archiveOf,
      wallAt: NOW_MIN * MIN,
      startOver: (r) => {
        asked.push(r.number - 1);
        return can.has(r.number - 1) ? ON_AIR : null;
      },
      listed,
    });
    return { ...t, can, listed, asked };
  };
  const zone = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('actions') as { count: number }).count;

  it('comes right after the star on a kids viewer’s bar (RELAY step 81e2: no pencil)', () => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: NOW_MIN * MIN, startOver: () => ON_AIR, kids: true });
    t.player.show(4);
    expect(t.player.actions.value).toEqual(['previous', 'tracks', 'picture', 'favourite', 'startOver']);
    expect(zone(t)).toBe(ACTIONS);
  });

  it("is one more button, last, while the programme on air on the bar's channel can start over", async () => {
    expect(START_OVER_ACTION).toBe(ACTIONS);
    const t = open();
    t.player.show(4);
    expect(t.player.actions.value).toEqual(WITH);
    expect(t.player.actions.value[START_OVER_ACTION]).toBe('startOver');
    expect(zone(t)).toBe(ACTIONS + 1);
    // The others keep their places.
    expect(t.player.actions.value.slice(0, ACTIONS)).toEqual(CHANNEL_ACTIONS);
    // RIGHT past the pencil reaches it, and no further.
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('player · actions 5');
    await t.press('RIGHT');
    expect(t.at()).toBe('player · actions 5');
    // A zap to a channel whose programme can't start over: five buttons at once, the focus on the pencil.
    await t.press('CH_UP');
    expect(t.player.target.value).toBe(5);
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    expect(zone(t)).toBe(ACTIONS);
    expect(t.at()).toBe(`player · actions ${EDIT_ACTION}`);
    // And back.
    await t.press('CH_DOWN');
    expect(t.player.actions.value).toEqual(WITH);
    expect(zone(t)).toBe(ACTIONS + 1);
  });

  it('is never there when the app gives no start over', () => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: NOW_MIN * MIN });
    t.player.show(4);
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    expect(zone(t)).toBe(ACTIONS);
  });

  it("plays the programme on air from the archive on OK, on the bar's channel; then it goes, and comes back live", async () => {
    const t = open();
    t.player.show(4);
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(starts(t)).toEqual(['live', START]);
    expect(t.controller.plays[1]).toEqual(archiveOf(row(4), ON_AIR));
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.playing.value).toBe(4);
    expect(t.at()).toBe('player · seek 0');
    // The catch-up's bar: no "Start over"; "Go live" in its place (step 66e).
    expect(t.player.actions.value).toEqual([...CHANNEL_ACTIONS, 'goLive']);
    expect(zone(t)).toBe(ACTIONS + 1);
    // A start over (66b): its archive ending at the live edge goes live, and the button is back.
    t.controller.set('playing');
    t.controller.media = 39 * MIN;
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    t.clock.advance(0);
    expect(starts(t)).toEqual(['live', START, 'live']);
    expect(t.player.actions.value).toEqual(WITH);
    expect(zone(t)).toBe(ACTIONS + 1);
  });

  it("starts over the bar's channel while a zap waits, not the one playing", async () => {
    const t = open(new Set([4, 5]));
    t.player.show(4);
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'CH_UP');
    expect(t.player.target.value).toBe(5);
    expect(t.at()).toBe('player · actions 5');
    await t.press('OK');
    expect(starts(t)).toEqual(['live', START]);
    expect(t.controller.plays[1]).toEqual(archiveOf(row(5), ON_AIR));
    expect(t.player.playing.value).toBe(5);
    // The zap's own play never comes.
    t.clock.advance(ZAP_DELAY_MS);
    expect(starts(t)).toEqual(['live', START]);
  });

  it('comes when the now/next arrives late, and goes when the programme can no longer start over', async () => {
    const t = open(new Set());
    t.player.show(4);
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    // The row's now/next came in (the list's version moved).
    t.can.add(4);
    t.listed.value += 1;
    expect(t.player.actions.value).toEqual(WITH);
    expect(zone(t)).toBe(ACTIONS + 1);
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('player · actions 5');
    // The minute moved past the programme's end, and the next one isn't known yet: the focus falls back to the pencil.
    t.can.delete(4);
    t.listed.value += 1;
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    expect(zone(t)).toBe(ACTIONS);
    expect(t.at()).toBe(`player · actions ${EDIT_ACTION}`);
    expect(t.player.actions.value[EDIT_ACTION]).toBe('edit');
  });

  it('is never in a movie, and nothing is asked once the player is closed or disposed', () => {
    const MOVIE: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    const t = open();
    t.player.playMovie({ item: MOVIE, request: { key: MOVIE.key, src: 's1', mode: 'vod', candidates: [{ url: MOVIE.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    expect(t.player.actions.value).toBe(MOVIE_ACTIONS);
    t.listed.value += 1;
    expect(t.player.actions.value).toBe(MOVIE_ACTIONS);
    expect(zone(t)).toBe(MOVIE_ACTIONS.length);
    t.player.close();
    // A channel after the movie: its own buttons.
    t.player.show(4);
    expect(t.player.actions.value).toEqual(WITH);
    expect(zone(t)).toBe(ACTIONS + 1);
    t.player.close();
    const before = t.asked.length;
    t.listed.value += 1;
    expect(t.asked.length).toBe(before);
    t.player.show(5);
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    t.player.dispose();
    const after = t.asked.length;
    t.listed.value += 1;
    expect(t.asked.length).toBe(after);
  });

  it('lets go of the list once disposed', () => {
    // The app's `listed` is a computed over the list's signals: read only while the player listens.
    const source = signal(0);
    let read = 0;
    const listed = computed(() => {
      read += 1;
      return source.value;
    });
    const t = open(new Set([4]), listed as unknown as Signal<number>);
    t.player.show(4);
    const before = read;
    source.value += 1;
    expect(read).toBe(before + 1);
    t.player.dispose();
    source.value += 1;
    expect(read).toBe(before + 1);
  });
});

describe('the player: pause on live (RELAY step 66d)', () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const START = ON_AIR.start * MIN;
  /** The test's wall clock starts 40 s into the minute `NOW_MIN`. */
  const WALL = NOW_MIN * MIN + 40_000;
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** The player with catch-up on the rows in `can`: the programme on air holds any pause time (each one asked is in `asked`). */
  const open = (can: Set<number> = new Set([4])) => {
    const asked: string[] = [];
    const t = setup('ltr', {
      catchupRequest: archiveOf,
      wallAt: WALL,
      heldProgramme: (r, at) => {
        asked.push(`${r.number - 1} @${at}`);
        return can.has(r.number - 1) ? ON_AIR : null;
      },
    });
    return { ...t, asked };
  };
  /** Row 4 playing live with a picture, then PLAY_PAUSE (`after`: ms of the test's clock first). */
  const held = async (can?: Set<number>, after = 0) => {
    const t = open(can);
    t.player.show(4);
    t.controller.set('playing');
    // The live stream's own clock: never the archive's.
    t.controller.media = 3_600_000;
    t.clock.advance(after);
    await t.press('PLAY_PAUSE');
    return t;
  };
  const seekCount = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('seek') as { count: number }).count;

  it('holds a channel with catch-up on its picture: a paused catch-up of the programme on air at the pause time, with no new stream', async () => {
    const t = await held();
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.status.value.state).toBe('paused');
    expect(t.asked).toEqual([`4 @${WALL}`]);
    expect(starts(t)).toEqual(['live']);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.at()).toBe('player · seek 0');
    expect(seekCount(t)).toBe(1);
    expect(t.player.position.value).toEqual({ time: WALL, seeking: false, live: false });
    expect(t.player.behind.value).toBe(1);
    // It stays where it was paused as the minutes pass, the bar up, the time behind live growing.
    t.clock.advance(5 * MIN + 30_000);
    expect(t.player.position.value).toEqual({ time: WALL, seeking: false, live: false });
    expect(t.player.behind.value).toBe(5);
    expect(t.player.info.value).toBe(true);
    expect(starts(t)).toEqual(['live']);
  });

  it('plays on from the archive at the pause minute after any time, on PLAY_PAUSE or OK on the seek bar, behind live', async () => {
    const t = await held();
    t.clock.advance(7 * MIN);
    await t.press('PLAY_PAUSE');
    // Cut to the minute it was paused in.
    const MINUTE = NOW_MIN * MIN;
    expect(starts(t)).toEqual(['live', MINUTE]);
    expect(t.controller.plays[1]).toEqual(archiveOf(row(4), ON_AIR, MINUTE));
    // A new stream, not the held one played on.
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.playing.value).toBe(4);
    expect(t.at()).toBe('player · seek 0');
    // The catch-up isn't the last channel: only the first live play was.
    expect(t.tuned).toEqual(['x:s1:live:4 @4']);
    // Its picture, 90 s in: 6 min 11 s behind now.
    t.controller.set('playing');
    t.controller.media = 90_000;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: MINUTE + 90_000, seeking: false, live: false });
    expect(t.player.behind.value).toBe(6);
    // 66b's live edge: the archive ends six minutes behind now, so it plays on from that minute.
    t.controller.set('ended');
    t.clock.advance(0);
    expect(starts(t)).toEqual(['live', MINUTE, MINUTE + MIN]);
    // OK on the seek bar resumes a hold too.
    const u = await held();
    await u.press('OK');
    expect(starts(u)).toEqual(['live', NOW_MIN * MIN]);
    expect(u.controller.pauses).toEqual(['pause']);
  });

  it('pauses plainly without catch-up: the bar stays up, and PLAY_PAUSE plays the channel live again with a hint', async () => {
    const t = await held(new Set());
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.status.value.state).toBe('paused');
    expect(t.asked).toEqual([`4 @${WALL}`]);
    expect(t.player.archive.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    expect(t.player.position.value).toBeNull();
    expect(t.player.behind.value).toBeNull();
    expect(t.at()).toBe('player · actions 1');
    t.clock.advance(3 * INFO_MS);
    expect(t.player.info.value).toBe(true);
    expect(t.player.liveAgain.value).toBe(false);
    await t.press('PLAY_PAUSE');
    expect(starts(t)).toEqual(['live', 'live']);
    expect(t.controller.plays[1]).toEqual(liveRequest(row(4)));
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.liveAgain.value).toBe(true);
    expect(t.player.info.value).toBe(true);
    // The hint goes with the bar's time.
    t.clock.advance(INFO_MS - 1);
    expect(t.player.liveAgain.value).toBe(true);
    t.clock.advance(1);
    expect(t.player.liveAgain.value).toBe(false);
    // Paused again, the same; a play takes the hint away at once.
    t.controller.set('playing');
    await t.press('PLAY_PAUSE', 'PLAY_PAUSE');
    expect(t.player.liveAgain.value).toBe(true);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(starts(t)).toEqual(['live', 'live', 'live', 'live']);
    expect(t.player.liveAgain.value).toBe(false);
    // A close takes it away, and leaves nothing waiting.
    t.controller.set('playing');
    await t.press('PLAY_PAUSE', 'PLAY_PAUSE');
    expect(t.player.liveAgain.value).toBe(true);
    t.player.close();
    expect(t.player.liveAgain.value).toBe(false);
    expect(t.clock.pending()).toBe(0);
    // An app that gives no programme pauses plainly.
    const u = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL });
    u.player.show(4);
    u.controller.set('playing');
    await u.press('PLAY_PAUSE');
    expect(u.controller.pauses).toEqual(['pause']);
    expect(u.player.archive.value).toBeNull();
  });

  it('shows the time behind live in a start over and its play-ons, not in a programme gone by, nor for a seek past now', async () => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL });
    t.player.catchup(4, ON_AIR);
    t.controller.set('playing');
    t.controller.media = 10 * MIN;
    t.clock.advance(POSITION_MS);
    // 30 min 41 s behind now.
    expect(t.player.behind.value).toBe(30);
    // A waiting seek: its target's. Ten minutes back: 40 min 41 s.
    await t.press('RW', 'RW');
    expect(t.player.behind.value).toBe(40);
    t.clock.advance(SEEK_DELAY_MS);
    // FF past now: "Live", no time behind.
    await t.press('FF', 'FF', 'FF', 'FF', 'FF', 'FF', 'FF', 'FF', 'FF');
    expect(t.player.position.value).toMatchObject({ live: true });
    expect(t.player.behind.value).toBeNull();
    // A movie after it (the start over was the last channel play): its own time, none behind live.
    const MOVIE: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    t.player.close();
    t.player.playMovie({ item: MOVIE, request: { key: MOVIE.key, src: 's1', mode: 'vod', candidates: [{ url: MOVIE.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    t.controller.set('playing');
    t.controller.media = 60_000;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toMatchObject({ time: 60_000 });
    expect(t.player.behind.value).toBeNull();
    // A programme gone by: the time it aired, not behind live.
    const gone: ArchiveProgramme = { start: NOW_MIN - 180, end: NOW_MIN - 120, title: 'Gone By' };
    const u = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL });
    u.player.catchup(4, gone);
    u.controller.set('playing');
    u.clock.advance(POSITION_MS);
    expect(u.player.position.value).not.toBeNull();
    expect(u.player.behind.value).toBeNull();
    // Live: none.
    const v = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL });
    v.player.show(4);
    expect(v.player.behind.value).toBeNull();
    expect(START).toBeLessThan(WALL);
  });

  it("takes the seek keys as a catch-up's: a URL from the pause time (the held stream is live), and FF past now goes live", async () => {
    // Paused 10 s into a minute: a minute back rounds to the minute before.
    const t = await held(undefined, 30_000);
    t.controller.container = 'hls';
    t.controller.set('paused');
    await t.press('LEFT');
    expect(t.player.position.value).toEqual({ time: WALL + 30_000 - MIN, seeking: true, live: false });
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.seeks).toEqual([]);
    expect(starts(t)).toEqual(['live', NOW_MIN * MIN]);
    expect(t.player.archive.value).toEqual(ON_AIR);
    const u = await held();
    await u.press('FF');
    expect(u.player.behind.value).toBeNull();
    u.clock.advance(SEEK_DELAY_MS);
    expect(starts(u)).toEqual(['live', 'live']);
    expect(u.player.archive.value).toBeNull();
  });

  it('ends the hold with a zap; a plain hold when the controller leaves the pause by itself (step 66f keeps one with catch-up)', async () => {
    const t = await held(new Set([4, 5]));
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(starts(t)).toEqual(['live', 'live']);
    expect(t.player.archive.value).toBeNull();
    t.controller.set('playing');
    await t.press('PLAY_PAUSE');
    expect(t.controller.pauses).toEqual(['pause', 'pause']);
    expect(t.asked).toEqual([`4 @${WALL}`, `5 @${WALL + ZAP_DELAY_MS}`]);
    // A plain hold, the app hidden and shown again: the controller reopens the stream live.
    const u = await held(new Set());
    u.controller.set('reconnecting');
    expect(u.player.archive.value).toBeNull();
    expect(seekCount(u)).toBe(0);
    expect(u.player.position.value).toBeNull();
    expect(u.player.behind.value).toBeNull();
    expect(u.controller.stops).toBe(0);
    u.controller.set('playing');
    await u.press('PLAY_PAUSE');
    expect(u.controller.pauses).toEqual(['pause', 'pause']);
    expect(starts(u)).toEqual(['live']);
    // A plain hold's connection failed: the error card, whose "Try again" plays the channel live.
    const v = await held(new Set());
    v.controller.set('failed', NOT_FOUND);
    expect(v.player.archive.value).toBeNull();
    expect(v.at()).toBe('player · card 0');
    await v.press('OK');
    expect(starts(v)).toEqual(['live', 'live']);
  });

  it('does nothing with no picture, or while a zap waits; buffering counts as a picture', async () => {
    const t = open();
    t.player.show(4);
    await t.press('PLAY_PAUSE');
    expect(t.controller.pauses).toEqual([]);
    expect(t.asked).toEqual([]);
    t.controller.set('playing');
    await t.press('CH_UP', 'PLAY_PAUSE');
    expect(t.controller.pauses).toEqual([]);
    expect(t.player.archive.value).toBeNull();
    t.clock.advance(ZAP_DELAY_MS);
    t.controller.set('playing');
    t.controller.set('buffering');
    await t.press('PLAY_PAUSE');
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.status.value.state).toBe('paused');
  });
});

describe('the player: rewind on live, and "Go live" (RELAY step 66e)', () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  /** The test's wall clock starts 40 s into the minute `NOW_MIN`: a target cut to the nearest minute would be a minute later than one cut down. */
  const WALL = NOW_MIN * MIN + 40_000;
  const WITH_LIVE = [...CHANNEL_ACTIONS, 'goLive'];
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** The player with catch-up on the rows in `can`, whose programme on air is `programme` (each one asked is in `asked`). */
  const open = (can: Set<number> = new Set([4]), programme: ArchiveProgramme = ON_AIR, dir: 'ltr' | 'rtl' = 'ltr', startOver?: PlayerOptions['startOver']) => {
    const asked: string[] = [];
    const t = setup(dir, {
      catchupRequest: archiveOf,
      wallAt: WALL,
      heldProgramme: (r, at) => {
        asked.push(`${r.number - 1} @${at}`);
        return can.has(r.number - 1) ? programme : null;
      },
      ...(startOver === undefined ? {} : { startOver }),
    });
    return { ...t, can, asked };
  };
  /** Row 4 playing live with a picture (the live stream's own clock: never the archive's). */
  const playing = (t: ReturnType<typeof open>) => {
    t.player.show(4);
    t.controller.set('playing');
    t.controller.media = 3_600_000;
    return t;
  };
  const seekCount = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('seek') as { count: number }).count;
  const zone = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('actions') as { count: number }).count;

  it('comes right after the star on a kids viewer’s bar (RELAY step 81e2: no pencil)', async () => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL, heldProgramme: () => ON_AIR, kids: true });
    t.player.show(4);
    t.controller.set('playing');
    t.controller.media = 3_600_000;
    await t.press('RW');
    expect(t.player.actions.value).toEqual(['previous', 'tracks', 'picture', 'favourite', 'goLive']);
    expect(zone(t)).toBe(ACTIONS);
  });

  it('rewinds on RW: the programme on air as a catch-up over the live stream, then one play from the minute five minutes back, behind live', async () => {
    const t = playing(open());
    await t.press('RW');
    // The live stream plays on under the bar: no new stream, no pause.
    expect(starts(t)).toEqual(['live']);
    expect(t.controller.pauses).toEqual([]);
    expect(t.asked).toEqual([`4 @${WALL}`]);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.at()).toBe('player · seek 0');
    expect(seekCount(t)).toBe(1);
    expect(t.player.position.value).toEqual({ time: WALL - JUMP_STEP_MS, seeking: true, live: false });
    expect(t.player.behind.value).toBe(5);
    expect(t.player.info.value).toBe(true);
    // The position stays the target's while it waits: the live stream's clock isn't the archive's.
    t.clock.advance(SEEK_DELAY_MS - 1);
    expect(starts(t)).toEqual(['live']);
    expect(t.player.position.value).toEqual({ time: WALL - JUMP_STEP_MS, seeking: true, live: false });
    // Once the keys rest: the archive from the minute the target is in (5 min 40 s back: cut down, not to the nearest).
    t.clock.advance(1);
    const FROM = (NOW_MIN - 5) * MIN;
    expect(starts(t)).toEqual(['live', FROM]);
    expect(t.controller.plays[1]).toEqual(archiveOf(row(4), ON_AIR, FROM));
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.playing.value).toBe(4);
    expect(t.at()).toBe('player · seek 0');
    // The catch-up isn't the last channel.
    expect(t.tuned).toEqual(['x:s1:live:4 @4']);
    // Its picture, 30 s in: 5 min 11.6 s behind now.
    t.controller.set('playing');
    t.controller.media = 30_000;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: FROM + 30_000, seeking: false, live: false });
    expect(t.player.behind.value).toBe(5);
  });

  it('makes one play of a run of RW, further back, and stops at the start of the programme on air', async () => {
    const t = playing(open());
    await t.press('RW', 'RW');
    expect(t.player.position.value).toEqual({ time: WALL - 2 * JUMP_STEP_MS, seeking: true, live: false });
    expect(t.player.behind.value).toBe(10);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live', (NOW_MIN - 10) * MIN]);
    expect(t.asked).toHaveLength(1);
    // A programme that began 2 min 40 s ago: from its start, however far the keys go.
    const JUST: ArchiveProgramme = { start: NOW_MIN - 2, end: NOW_MIN + 58, title: 'Just Started' };
    const u = playing(open(new Set([4]), JUST));
    await u.press('RW');
    expect(u.player.position.value).toEqual({ time: JUST.start * MIN, seeking: true, live: false });
    expect(u.player.behind.value).toBe(2);
    await u.press('RW');
    expect(u.player.position.value).toEqual({ time: JUST.start * MIN, seeking: true, live: false });
    u.clock.advance(SEEK_DELAY_MS);
    expect(starts(u)).toEqual(['live', JUST.start * MIN]);
    expect(u.player.archive.value).toEqual(JUST);
  });

  it('rewinds a minute on LEFT with the bar hidden; with the bar up LEFT moves the focus, and RIGHT and FF stay as they were', async () => {
    const t = playing(open());
    // The bar up: LEFT moves the focus.
    await t.press('RIGHT');
    expect(t.at()).toBe('player · actions 2');
    await t.press('LEFT');
    expect(t.at()).toBe('player · actions 1');
    expect(t.player.archive.value).toBeNull();
    // FF on live: nothing ahead.
    await t.press('FF');
    expect(t.player.archive.value).toBeNull();
    expect(t.asked).toEqual([]);
    // The bar hidden: RIGHT shows it, and rewinds nothing.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    await t.press('RIGHT');
    expect(t.player.info.value).toBe(true);
    expect(t.player.archive.value).toBeNull();
    expect(t.asked).toEqual([]);
    // Hidden again: LEFT rewinds a minute (1 min 50 s back once cut down).
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    await t.press('LEFT');
    const NOW = WALL + 2 * INFO_MS;
    expect(t.asked).toEqual([`4 @${NOW}`]);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.position.value).toEqual({ time: NOW - MIN, seeking: true, live: false });
    expect(t.player.behind.value).toBe(1);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live', (NOW_MIN - 1) * MIN]);
    // In Arabic too: the timeline runs left to right.
    const u = playing(open(new Set([4]), ON_AIR, 'rtl'));
    u.clock.advance(INFO_MS);
    await u.press('LEFT');
    expect(u.player.position.value).toEqual({ time: WALL + INFO_MS - MIN, seeking: true, live: false });
  });

  it('stays live with no new play when FF comes back to now before the keys rest; "Go live" then does the same', async () => {
    const t = playing(open());
    await t.press('RW');
    // The keys take time: FF lands a moment before now, inside the live edge.
    t.clock.advance(200);
    await t.press('FF');
    expect(t.player.position.value).toEqual({ time: WALL + 200, seeking: true, live: true });
    expect(t.player.behind.value).toBeNull();
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live']);
    expect(t.player.archive.value).toBeNull();
    expect(t.player.position.value).toBeNull();
    expect(t.player.behind.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    expect(t.at()).toBe('player · actions 1');
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    // "Go live" while the rewind waits: the bar is live again, and the rewind never plays.
    await t.press('RW');
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    await t.press('DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('player · actions 5');
    await t.press('OK');
    expect(t.player.archive.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live']);
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    expect(zone(t)).toBe(ACTIONS);
  });

  it('drops the rewind with a zap, and when the live stream fails while it waits ("Try again" plays live)', async () => {
    const t = playing(open());
    await t.press('RW', 'CH_UP');
    expect(t.player.archive.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    expect(t.player.target.value).toBe(5);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live', 'live']);
    expect(t.player.playing.value).toBe(5);
    const u = playing(open());
    await u.press('RW');
    u.controller.set('failed', NOT_FOUND);
    expect(u.player.archive.value).toBeNull();
    expect(u.at()).toBe('player · card 0');
    u.clock.advance(SEEK_DELAY_MS);
    expect(starts(u)).toEqual(['live']);
    await u.press('OK');
    expect(starts(u)).toEqual(['live', 'live']);
    // A digit drops the wait too; a hold's catch-up stays through one (only a waiting seek of its own would go).
    const v = playing(open());
    await v.press('RW', 'DIGIT_7');
    expect(v.player.archive.value).toBeNull();
    expect(v.player.entry.value).not.toBeNull();
    const w = playing(open());
    await w.press('PLAY_PAUSE', 'DIGIT_7');
    expect(w.player.archive.value).toEqual(ON_AIR);
    expect(w.player.entry.value).not.toBeNull();
  });

  it('rewinds nothing without catch-up, without the app\'s programme, while a zap waits, under a card, or in a plain hold', async () => {
    // No catch-up (no programme on air from the app): RW does nothing, LEFT with the bar hidden shows it.
    const t = playing(open(new Set()));
    await t.press('RW');
    expect(t.asked).toEqual([`4 @${WALL}`]);
    expect(t.player.archive.value).toBeNull();
    t.clock.advance(INFO_MS);
    await t.press('LEFT');
    expect(t.player.info.value).toBe(true);
    expect(t.player.archive.value).toBeNull();
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live']);
    // An app that gives no programme.
    const u = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL });
    u.player.show(4);
    u.controller.set('playing');
    await u.press('RW');
    expect(u.player.archive.value).toBeNull();
    // A zap waits: the bar's channel isn't the one playing.
    const v = playing(open(new Set([4, 5])));
    await v.press('CH_UP', 'RW');
    expect(v.asked).toEqual([]);
    expect(v.player.archive.value).toBeNull();
    // Under the error card, the bar hidden by INFO.
    const w = playing(open());
    w.controller.set('failed', NOT_FOUND);
    await w.press('INFO', 'LEFT', 'RW');
    expect(w.asked).toEqual([]);
    expect(w.player.archive.value).toBeNull();
    // A plain hold (no programme at the pause), even once the programme is known.
    const x = playing(open(new Set()));
    await x.press('PLAY_PAUSE');
    expect(x.controller.pauses).toEqual(['pause']);
    x.can.add(4);
    await x.press('RW');
    expect(x.player.archive.value).toBeNull();
    x.clock.advance(SEEK_DELAY_MS);
    expect(starts(x)).toEqual(['live']);
  });

  it('has "Go live", one more button, last, while the catch-up came from live: OK plays the channel live', async () => {
    expect(GO_LIVE_ACTION).toBe(ACTIONS);
    // A rewind's play.
    const t = playing(open());
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    await t.press('RW');
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    expect(t.player.actions.value[GO_LIVE_ACTION]).toBe('goLive');
    expect(zone(t)).toBe(ACTIONS + 1);
    // One FF reaches the live edge (now − 40.6 s): it goes live, and "Go live" stays while the seek waits.
    await t.press('FF');
    expect(t.player.position.value!.live).toBe(true);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live', (NOW_MIN - 5) * MIN, 'live']);
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    // Again, and "Go live": the channel live, the last channel again.
    t.controller.set('playing');
    await t.press('RW');
    t.clock.advance(SEEK_DELAY_MS);
    await t.press('DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('player · actions 5');
    await t.press('OK');
    expect(starts(t)).toEqual(['live', (NOW_MIN - 5) * MIN, 'live', expect.any(Number), 'live']);
    expect(t.controller.plays[4]).toEqual(liveRequest(row(4)));
    expect(t.player.archive.value).toBeNull();
    expect(t.player.actions.value).toBe(CHANNEL_ACTIONS);
    expect(t.at()).toBe(`player · actions ${EDIT_ACTION}`);
    expect(t.tuned).toEqual(['x:s1:live:4 @4', 'x:s1:live:4 @4', 'x:s1:live:4 @4']);
    // A hold (66d): a new live play.
    const u = playing(open());
    await u.press('PLAY_PAUSE');
    expect(u.player.actions.value).toEqual(WITH_LIVE);
    await u.press('DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(starts(u)).toEqual(['live', 'live']);
    expect(u.controller.pauses).toEqual(['pause']);
    expect(u.player.archive.value).toBeNull();
    // While a zap waits: the bar's channel live.
    const v = playing(open(new Set([4, 5])));
    await v.press('RW');
    v.clock.advance(SEEK_DELAY_MS);
    await v.press('DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'CH_UP');
    expect(v.at()).toBe('player · actions 5');
    await v.press('OK');
    expect(starts(v)).toEqual(['live', (NOW_MIN - 5) * MIN, 'live']);
    expect(v.player.playing.value).toBe(5);
  });

  it('has "Go live" after a start over, never in a programme gone by, live or in a movie, nor left over from a closed player', async () => {
    // A start over (66c): the catch-up's bar has "Go live" in place of "Start over".
    const t = playing(open(new Set([4]), ON_AIR, 'ltr', () => ON_AIR));
    expect(t.player.actions.value).toEqual([...CHANNEL_ACTIONS, 'startOver']);
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(starts(t)).toEqual(['live', ON_AIR.start * MIN]);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    // A programme gone by: its end card has "Watch live".
    const gone: ArchiveProgramme = { start: NOW_MIN - 180, end: NOW_MIN - 120, title: 'Gone By' };
    const u = open();
    u.player.catchup(4, gone);
    u.controller.set('playing');
    u.clock.advance(POSITION_MS);
    expect(u.player.archive.value).toEqual(gone);
    expect(u.player.actions.value).toBe(CHANNEL_ACTIONS);
    // One that ended a minute ago: FF stops at its last minute (25d), though that is inside the live edge.
    const ended: ArchiveProgramme = { start: NOW_MIN - 31, end: NOW_MIN - 1, title: 'Just Ended' };
    u.player.close();
    u.player.catchup(4, ended);
    await u.press('FF', 'FF', 'FF', 'FF', 'FF', 'FF');
    expect(u.player.position.value).toEqual({ time: (ended.end - 1) * MIN, seeking: true, live: false });
    // A movie.
    const MOVIE: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    u.player.close();
    u.player.playMovie({ item: MOVIE, request: { key: MOVIE.key, src: 's1', mode: 'vod', candidates: [{ url: MOVIE.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    expect(u.player.actions.value).toBe(MOVIE_ACTIONS);
    // Closed in a rewind's catch-up, then opened on a row still being read: the six buttons, live.
    const v = playing(open());
    await v.press('RW');
    v.clock.advance(SEEK_DELAY_MS);
    expect(v.player.actions.value).toEqual(WITH_LIVE);
    v.player.close();
    expect(v.player.behind.value).toBeNull();
    v.player.show(12);
    expect(v.player.archive.value).toBeNull();
    expect(v.player.actions.value).toBe(CHANNEL_ACTIONS);
    expect(zone(v)).toBe(ACTIONS);
  });
});

describe('the player: live pause and rewind shown (RELAY step 96o2, W1)', () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go; the wall clock starts 40 s into that minute. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const WALL = NOW_MIN * MIN + 40_000;
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** The player with catch-up on the rows in `can` (a fresh copy of the programme on air at each question, as the app's). */
  const open = (can: Set<number> = new Set([4]), liveSeekOpened?: () => void) => {
    const onAir = (r: LiveRow): ArchiveProgramme | null => (can.has(r.number - 1) ? { ...ON_AIR } : null);
    return setup('ltr', { catchupRequest: archiveOf, wallAt: WALL, heldProgramme: onAir, liveProgramme: onAir, ...(liveSeekOpened === undefined ? {} : { liveSeekOpened }) });
  };
  /** Row 4 playing live with a picture, the play's bar hidden. */
  const playing = (t: ReturnType<typeof open>) => {
    t.player.show(4);
    t.controller.set('playing');
    t.controller.media = 3_600_000;
    t.clock.advance(INFO_MS);
    return t;
  };
  const seekCount = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('seek') as { count: number }).count;

  it("shows a catch-up channel's timeline at the live edge; OK, INFO and RIGHT open the bar onto it, a play's bar keeps the buttons", async () => {
    const t = open();
    t.player.show(4);
    t.controller.set('playing');
    // The play's bar: the timeline shows, the focus stays on the buttons (open question 4 (a)).
    expect(t.player.liveSeek.value).toEqual(ON_AIR);
    expect(seekCount(t)).toBe(1);
    expect(t.at()).toBe('player · actions 1');
    expect(t.player.position.value).toEqual({ time: WALL, seeking: false, live: true });
    // Hidden: OK opens the bar onto the timeline, and holds nothing yet.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    expect(t.at()).toBe('player · actions 1');
    await t.press('OK');
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.archive.value).toBeNull();
    expect(t.controller.pauses).toEqual([]);
    // Its time moves on while the bar shows; the same programme keeps its object (the bar draws again only for the seek bar).
    const shown = t.player.liveSeek.value;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: WALL + INFO_MS + POSITION_MS, seeking: false, live: true });
    expect(t.player.liveSeek.value).toBe(shown);
    // The bar hides by itself: the focus goes back to the buttons; INFO opens it onto the timeline again.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    expect(t.at()).toBe('player · actions 1');
    await t.press('INFO');
    expect(t.at()).toBe('player · seek 0');
    // And RIGHT, with no rewind.
    t.clock.advance(INFO_MS);
    await t.press('RIGHT');
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.archive.value).toBeNull();
    expect(starts(t)).toEqual(['live']);
  });

  it("tells the app each time the bar opens onto the timeline (step 96o2b: the key strip's tip), never for a play's or a zap's bar", async () => {
    const opened = vi.fn();
    const t = open(new Set([4, 6]), opened);
    t.player.show(4);
    t.controller.set('playing');
    // The play's bar shows the timeline with the focus on the buttons: OK there is no pause.
    expect(seekCount(t)).toBe(1);
    expect(opened).not.toHaveBeenCalled();
    t.clock.advance(INFO_MS);
    await t.press('OK');
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.info.value).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
    // OK and LEFT on it, DOWN and UP: the bar was open already.
    await t.press('DOWN', 'UP');
    expect(opened).toHaveBeenCalledTimes(1);
    // INFO and RIGHT with the bar hidden: again each time.
    t.clock.advance(INFO_MS);
    await t.press('INFO');
    t.clock.advance(INFO_MS);
    await t.press('RIGHT');
    expect(opened).toHaveBeenCalledTimes(3);
    // A zap's bar keeps the buttons; neither the zap nor the next channel's picture tells.
    await t.press('CH_UP', 'UP');
    t.clock.advance(ZAP_DELAY_MS);
    t.controller.set('playing');
    expect(t.player.playing.value).toBe(6);
    expect(seekCount(t)).toBe(1);
    expect(opened).toHaveBeenCalledTimes(3);
    // A channel without catch-up: OK opens the bar on its buttons, untold.
    const u = playing(open(new Set(), opened));
    await u.press('OK');
    expect(u.at()).toBe('player · actions 1');
    expect(opened).toHaveBeenCalledTimes(3);
  });

  it('holds the channel on OK on the timeline, as PLAY_PAUSE does', async () => {
    const t = playing(open());
    await t.press('OK', 'OK');
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.holding.value).toBe(true);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(starts(t)).toEqual(['live']);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.liveSeek.value).toBeNull();
  });

  it('rewinds a minute on LEFT on the timeline with the bar up; RIGHT has nothing ahead; DOWN and UP move between it and the buttons', async () => {
    const t = playing(open());
    await t.press('OK');
    expect(t.at()).toBe('player · seek 0');
    await t.press('RIGHT');
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.archive.value).toBeNull();
    // DOWN to the buttons and UP back: no zap. UP on the timeline does nothing.
    await t.press('DOWN');
    expect(t.at()).toBe('player · actions 1');
    await t.press('UP');
    expect(t.at()).toBe('player · seek 0');
    await t.press('UP');
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.target.value).toBe(4);
    // LEFT: a minute back (1 min 45 s once cut down), the bar up.
    await t.press('LEFT');
    const NOW = WALL + INFO_MS;
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.position.value).toEqual({ time: NOW - MIN, seeking: true, live: false });
    expect(t.player.behind.value).toBe(1);
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    // The catch-up's own timeline takes the live one's place.
    expect(t.player.liveSeek.value).toBeNull();
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live', (NOW_MIN - 1) * MIN]);
    t.controller.set('playing');
    expect(t.player.liveSeek.value).toBeNull();
  });

  it('keeps the timeline and its keys when a rewind from the hidden bar comes back to now before it played', async () => {
    const t = playing(open());
    // LEFT with the bar hidden (step 66e): a minute back, the bar up on the catch-up's seek bar.
    await t.press('LEFT');
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    // RIGHT back to now before it played (the keys take time: it lands inside the live edge): plainly
    // live again once the keys rest, the focus still on the live timeline.
    t.clock.advance(200);
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live']);
    expect(t.player.archive.value).toBeNull();
    expect(t.player.liveSeek.value).toEqual(ON_AIR);
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    // With the timeline's keys: UP zaps nothing, DOWN goes to the buttons.
    await t.press('UP');
    expect(t.player.target.value).toBe(4);
    expect(t.at()).toBe('player · seek 0');
    await t.press('DOWN');
    expect(t.at()).toBe('player · actions 1');
  });

  it("keeps today's bar on a channel without catch-up, with no picture yet, or without the app's answer", async () => {
    const t = playing(open(new Set()));
    expect(t.player.liveSeek.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    expect(t.player.position.value).toBeNull();
    await t.press('OK');
    expect(t.at()).toBe('player · actions 1');
    t.clock.advance(INFO_MS);
    await t.press('RIGHT');
    expect(t.at()).toBe('player · actions 1');
    // UP zaps.
    await t.press('UP');
    expect(t.player.target.value).toBe(5);
    // Still opening: no timeline until the picture shows.
    const u = open();
    u.player.show(4);
    expect(u.player.liveSeek.value).toBeNull();
    expect(seekCount(u)).toBe(0);
    u.controller.set('buffering');
    expect(u.player.liveSeek.value).toEqual(ON_AIR);
    // No `liveProgramme`: none.
    const v = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL, heldProgramme: () => ({ ...ON_AIR }) });
    v.player.show(4);
    v.controller.set('playing');
    expect(v.player.liveSeek.value).toBeNull();
    expect(seekCount(v)).toBe(0);
  });

  it("zaps on UP and DOWN in a zap's bar; a zap takes the timeline away until the next channel plays, and a channel without catch-up has none", async () => {
    const t = playing(open(new Set([4, 6])));
    await t.press('OK');
    expect(t.at()).toBe('player · seek 0');
    // CH+ from the timeline: a zap's bar, its focus on the buttons.
    await t.press('CH_UP');
    expect(t.player.target.value).toBe(5);
    expect(t.player.liveSeek.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    expect(t.at()).toBe('player · actions 1');
    await t.press('UP');
    expect(t.player.target.value).toBe(6);
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.player.playing.value).toBe(6);
    t.controller.set('playing');
    // Row 6 has catch-up: its timeline shows, the focus stays on the buttons, and UP zaps on.
    expect(t.player.liveSeek.value).toEqual(ON_AIR);
    expect(seekCount(t)).toBe(1);
    expect(t.at()).toBe('player · actions 1');
    await t.press('UP');
    expect(t.player.target.value).toBe(7);
    t.clock.advance(ZAP_DELAY_MS);
    t.controller.set('playing');
    // Row 7 has none.
    expect(t.player.liveSeek.value).toBeNull();
    expect(seekCount(t)).toBe(0);
    expect(t.player.position.value).toBeNull();
  });
});

describe('the player: catch-up from live, its edge cases (RELAY step 66f)', () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const START = ON_AIR.start * MIN;
  const NEXT: ArchiveProgramme = { start: ON_AIR.end, end: ON_AIR.end + 30, title: 'Next Up' };
  /** The test's wall clock starts 40 s into the minute `NOW_MIN`. */
  const WALL = NOW_MIN * MIN + 40_000;
  /** LEFT's rewind from the wall clock's start, once the keys rest: the minute a minute back is in. */
  const FIRST = (NOW_MIN - 1) * MIN;
  const WITH_LIVE = [...CHANNEL_ACTIONS, 'goLive'];
  const OFFLINE: PlaybackFailure = { category: 'internet', code: 'NET-OFFLINE', detail: 'MEDIA_ERR_NETWORK', account: null };
  const UNSUPPORTED: PlaybackFailure = { category: 'device', code: 'TV-UNSUPPORTED', detail: 'MEDIA_ERR_SRC_NOT_SUPPORTED', account: null };
  const EXPIRED: PlaybackFailure = { category: 'provider', code: 'PRV-EXPIRED', detail: 'MEDIA_ERR_NETWORK', account: null };
  /** How the `<video>` reports a 404 (webOS, the desktop): `network`, after the controller's ladder. */
  const UNREACHABLE: PlaybackFailure = { category: 'provider', code: 'PRV-UNREACHABLE', detail: 'MEDIA_ERR_SRC_NOT_SUPPORTED', account: null };
  const BLOCKED: PlaybackFailure = { category: 'blocked', code: 'CFG-BLOCKLIST', detail: 'BLOCKLIST', account: null };
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** The player with catch-up on the rows in `can` (4 and 7), whose programme on air is `programme`. */
  const open = (
    opts: { programme?: ArchiveProgramme; can?: Set<number>; startOver?: PlayerOptions['startOver']; programmeAt?: PlayerOptions['programmeAt']; refusal?: PlayerOptions['refusal'] } = {},
  ) => {
    const can = opts.can ?? new Set([4, 7]);
    const programme = opts.programme ?? ON_AIR;
    return setup('ltr', {
      catchupRequest: archiveOf,
      wallAt: WALL,
      heldProgramme: (r) => (can.has(r.number - 1) ? programme : null),
      ...(opts.startOver === undefined ? {} : { startOver: opts.startOver }),
      ...(opts.programmeAt === undefined ? {} : { programmeAt: opts.programmeAt }),
      ...(opts.refusal === undefined ? {} : { refusal: opts.refusal }),
    });
  };
  /** Row `index` playing live with a picture (the live stream's own clock: never the archive's). */
  const playing = (t: ReturnType<typeof open>, index = 4) => {
    t.player.show(index);
    t.controller.set('playing');
    t.controller.media = 3_600_000;
    return t;
  };
  /** LEFT with the bar hidden: a minute back, played once the keys rest. */
  const minuteBack = async (t: ReturnType<typeof open>): Promise<void> => {
    if (t.player.info.value) await t.press('INFO');
    await t.press('LEFT');
    t.clock.advance(SEEK_DELAY_MS);
  };
  const wall = (t: ReturnType<typeof open>): number => WALL + t.clock.now();
  const cards = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('card') as { count: number }).count;
  /** Row 4 after a minute back was refused 100.6 s behind now and the step back played: the source's lag is at least 160.6 s. Then live again, with a picture. */
  const learned = async () => {
    const t = playing(open());
    await minuteBack(t);
    t.controller.set('failed', NOT_FOUND);
    t.clock.advance(0);
    t.controller.set('playing');
    expect(starts(t)).toEqual(['live', FIRST, FIRST - MIN]);
    t.player.close();
    playing(t);
    return t;
  };

  it('steps a refused rewind one minute further back, once, and plays it behind live; refused again, the channel live with a hint', async () => {
    const t = playing(open());
    await minuteBack(t);
    expect(starts(t)).toEqual(['live', FIRST]);
    // Refused before its first frame (the failure said twice: one step): no card, the same programme a minute further back.
    t.controller.set('failed', NOT_FOUND);
    t.controller.set('failed', NOT_FOUND);
    t.clock.advance(0);
    expect(starts(t)).toEqual(['live', FIRST, FIRST - MIN]);
    expect(t.controller.plays[2]).toEqual(archiveOf(row(4), ON_AIR, FIRST - MIN));
    expect(cards(t)).toBe(0);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.notYet.value).toBe(false);
    // Its picture: behind live, with "Go live".
    t.controller.set('playing');
    t.controller.media = 10_000;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: FIRST - MIN + 10_000, seeking: false, live: false });
    expect(t.player.behind.value).toBe(2);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    expect(t.tuned).toEqual(['x:s1:live:4 @4']);
    // The step back refused too (as the <video> says it): the channel live, the hint for INFO_MS.
    const u = playing(open());
    await minuteBack(u);
    u.controller.set('failed', NOT_FOUND);
    u.clock.advance(0);
    u.controller.set('failed', UNREACHABLE);
    u.clock.advance(0);
    expect(starts(u)).toEqual(['live', FIRST, FIRST - MIN, 'live']);
    expect(u.controller.plays[3]).toEqual(liveRequest(row(4)));
    expect(u.player.archive.value).toBeNull();
    expect(u.player.position.value).toBeNull();
    expect(u.player.behind.value).toBeNull();
    expect(u.player.notYet.value).toBe(true);
    expect(cards(u)).toBe(0);
    expect(u.at()).toBe('player · actions 1');
    u.clock.advance(INFO_MS - 1);
    expect(u.player.notYet.value).toBe(true);
    u.clock.advance(1);
    expect(u.player.notYet.value).toBe(false);
    // Live's own failure is the card's, as ever.
    u.controller.set('failed', NOT_FOUND);
    u.clock.advance(0);
    expect(starts(u)).toHaveLength(4);
    expect(u.at()).toBe('player · card 0');
  });

  it("goes live with the hint at once when a refused start is its programme's start, or further back than the newest minutes", async () => {
    // A start over (66c), refused at its programme's start: nothing earlier is the programme's.
    const t = playing(open({ startOver: () => ON_AIR }));
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(starts(t)).toEqual(['live', START]);
    t.controller.set('failed', NOT_FOUND);
    t.clock.advance(0);
    expect(starts(t)).toEqual(['live', START, 'live']);
    expect(t.player.notYet.value).toBe(true);
    // A rewind into a programme that began two minutes ago lands on its start: the same.
    const JUST: ArchiveProgramme = { start: NOW_MIN - 2, end: NOW_MIN + 58, title: 'Just Started' };
    const u = playing(open({ programme: JUST }));
    await u.press('RW');
    u.clock.advance(SEEK_DELAY_MS);
    expect(starts(u)).toEqual(['live', JUST.start * MIN]);
    u.controller.set('failed', NOT_FOUND);
    u.clock.advance(0);
    expect(starts(u)).toEqual(['live', JUST.start * MIN, 'live']);
    expect(u.player.notYet.value).toBe(true);
    // Three RW: 15 min 40 s back, past NEWEST_MS: not a lag, so no step back.
    expect(NEWEST_MS).toBe(10 * MIN);
    const v = playing(open());
    await v.press('RW', 'RW', 'RW');
    v.clock.advance(SEEK_DELAY_MS);
    expect(starts(v)).toEqual(['live', (NOW_MIN - 15) * MIN]);
    v.controller.set('failed', NOT_FOUND);
    v.clock.advance(0);
    expect(starts(v)).toEqual(['live', (NOW_MIN - 15) * MIN, 'live']);
    expect(v.player.notYet.value).toBe(true);
    // Any play takes the hint away: a zap.
    await v.press('CH_UP');
    v.clock.advance(ZAP_DELAY_MS);
    expect(v.player.notYet.value).toBe(false);
    // Nor does that refusal teach a lag: a minute back on that source then asks the minute it is in.
    v.player.close();
    playing(v);
    await minuteBack(v);
    expect(starts(v).slice(-1)).toEqual([Math.floor((wall(v) - SEEK_DELAY_MS - MIN) / MIN) * MIN]);
  });

  it('keeps the card for a failure that is no refusal: offline, unsupported, an account problem, after a picture, or a programme gone by', async () => {
    for (const failure of [OFFLINE, UNSUPPORTED, EXPIRED]) {
      const t = playing(open());
      await minuteBack(t);
      t.controller.set('failed', failure);
      t.clock.advance(0);
      expect(starts(t)).toEqual(['live', FIRST]);
      expect(t.at()).toBe('player · card 0');
      expect(t.player.notYet.value).toBe(false);
    }
    // It had shown a picture: the stream failed, not the archive's answer.
    const u = playing(open());
    await minuteBack(u);
    u.controller.set('playing');
    u.controller.set('failed', NOT_FOUND);
    u.clock.advance(0);
    expect(starts(u)).toEqual(['live', FIRST]);
    expect(u.at()).toBe('player · card 0');
    // A programme gone by, from the guide: 25a's card ("Try again").
    const gone: ArchiveProgramme = { start: NOW_MIN - 180, end: NOW_MIN - 120, title: 'Gone By' };
    const v = open();
    v.player.catchup(4, gone);
    v.controller.set('failed', NOT_FOUND);
    v.clock.advance(0);
    expect(starts(v)).toEqual([gone.start * MIN]);
    expect(v.at()).toBe('player · card 0');
  });

  it("learns how far behind the source's archive runs: later plays from live start that much further back, never before their programme", async () => {
    // Live again at 5 min 50 s past NOW_MIN; LEFT's minute (4 min 50 s past) would be minute 4: the lag makes it minute 3.
    const t = await learned();
    t.clock.advance(5 * MIN + 10_000 - t.clock.now());
    await minuteBack(t);
    expect(starts(t).slice(-1)).toEqual([(NOW_MIN + 3) * MIN]);
    // A resume ten seconds after a pause at 8 min 20 s past: minute 5, not the pause minute 8.
    t.player.close();
    playing(t);
    t.clock.advance(8 * MIN + 20_000 - (wall(t) - NOW_MIN * MIN));
    await t.press('PLAY_PAUSE');
    t.clock.advance(10_000);
    await t.press('PLAY_PAUSE');
    expect(starts(t).slice(-1)).toEqual([(NOW_MIN + 5) * MIN]);
    // A programme that began 1 min 30 s ago, from the guide: from its start, never before it.
    const JUST: ArchiveProgramme = { start: NOW_MIN + 7, end: NOW_MIN + 67, title: 'Just Started' };
    t.player.close();
    t.player.catchup(4, JUST);
    expect(starts(t).slice(-1)).toEqual([JUST.start * MIN]);
    // Another source has learned nothing.
    t.player.close();
    const other: LiveRow = { ...row(7), item: { ...row(7).item, src: 's2' } };
    t.player.over(other, 7);
    t.controller.set('playing');
    await minuteBack(t);
    expect(starts(t).slice(-1)).toEqual([Math.floor((wall(t) - SEEK_DELAY_MS - MIN) / MIN) * MIN]);
  });

  it("moves that source's live edge to its lag: a forward seek and 66b's play-on go live inside it", async () => {
    // A rewind five minutes back on the source with the lag, its picture 4 min 30 s behind now: RIGHT twice is 2 min 30 s behind, inside 160.6 s.
    const t = await learned();
    await t.press('RW');
    t.clock.advance(SEEK_DELAY_MS);
    const from = Number(starts(t).slice(-1)[0]);
    t.controller.set('playing');
    t.controller.media = wall(t) + POSITION_MS - 270_000 - from;
    t.clock.advance(POSITION_MS);
    await t.press('RIGHT', 'RIGHT');
    expect(t.player.position.value).toMatchObject({ live: true, seeking: true });
    // Without the lag, the same is a seek 2 min 30 s back.
    const u = playing(open());
    await u.press('RW');
    u.clock.advance(SEEK_DELAY_MS);
    const was = Number(starts(u).slice(-1)[0]);
    u.controller.set('playing');
    u.controller.media = wall(u) + POSITION_MS - 270_000 - was;
    u.clock.advance(POSITION_MS);
    await u.press('RIGHT', 'RIGHT');
    expect(u.player.position.value).toMatchObject({ live: false, seeking: true });
    // The archive cut at the ask, ended 150 s behind now: live with the lag, on from there without it.
    const v = await learned();
    await v.press('RW');
    v.clock.advance(SEEK_DELAY_MS);
    const cut = Number(starts(v).slice(-1)[0]);
    v.controller.set('playing');
    v.controller.media = wall(v) + POSITION_MS - 150_000 - cut;
    v.clock.advance(POSITION_MS);
    v.controller.set('ended');
    v.clock.advance(0);
    expect(starts(v).slice(-1)).toEqual(['live']);
    const w = playing(open());
    await w.press('RW');
    w.clock.advance(SEEK_DELAY_MS);
    const plain = Number(starts(w).slice(-1)[0]);
    w.controller.set('playing');
    w.controller.media = wall(w) + POSITION_MS - 150_000 - plain;
    w.clock.advance(POSITION_MS);
    w.controller.set('ended');
    w.clock.advance(0);
    expect(starts(w).slice(-1)[0]).not.toBe('live');
  });

  it('keeps a hold with catch-up when its stream goes: the stream stops, "Paused" stays, resume plays from the pause minute', async () => {
    const t = playing(open());
    await t.press('PLAY_PAUSE');
    expect(t.player.holding.value).toBe(true);
    t.clock.advance(20 * MIN);
    // The provider dropped the paused connection: the controller reconnects (live) by itself.
    t.controller.set('reconnecting');
    expect(t.controller.stops).toBe(1);
    expect(t.player.status.value.state).toBe('idle');
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.holding.value).toBe(true);
    expect(t.player.position.value).toEqual({ time: WALL, seeking: false, live: false });
    expect(t.at()).toBe('player · seek 0');
    expect(starts(t)).toEqual(['live']);
    // The bar stays up while held, whatever the state, the time behind live growing.
    t.clock.advance(3 * INFO_MS);
    expect(t.player.info.value).toBe(true);
    expect(t.player.behind.value).toBe(20);
    await t.press('PLAY_PAUSE');
    expect(starts(t)).toEqual(['live', NOW_MIN * MIN]);
    expect(t.player.holding.value).toBe(false);
    // A failure of the held stream: kept the same way, with no card; OK on the seek bar resumes.
    const u = playing(open());
    await u.press('PLAY_PAUSE');
    u.controller.set('failed', NOT_FOUND);
    expect(u.controller.stops).toBe(1);
    expect(cards(u)).toBe(0);
    expect(u.player.archive.value).toEqual(ON_AIR);
    await u.press('OK');
    expect(starts(u)).toEqual(['live', NOW_MIN * MIN]);
    // The app's return (the controller reconnects), then a close: the hold goes with the player.
    const v = playing(open());
    await v.press('PLAY_PAUSE');
    v.emit('hidden');
    v.emit('visible');
    v.controller.set('reconnecting');
    expect(v.player.holding.value).toBe(true);
    v.player.close();
    expect(v.player.holding.value).toBe(false);
    playing(v);
    expect(v.player.archive.value).toBeNull();
    // The blocklist's refusal ends a hold with catch-up and shows its card.
    const w = playing(open());
    await w.press('PLAY_PAUSE');
    w.controller.set('failed', BLOCKED);
    expect(w.player.refused.value).toBe(BLOCKLIST_REFUSAL);
    expect(w.player.holding.value).toBe(false);
    expect(w.player.archive.value).toBeNull();
    // The config's disable-playback arriving while held ends the hold too: its card, the stream stopped.
    const rule = signal<Refusal | null>(null);
    const y = playing(open({ refusal: rule }));
    await y.press('PLAY_PAUSE');
    rule.value = { id: 'r1', message: null };
    expect(y.player.refused.value).toEqual({ id: 'r1', message: null });
    expect(y.player.holding.value).toBe(false);
    expect(y.player.archive.value).toBeNull();
    expect(y.at()).toBe('player · card 0');
    // A plain hold is "holding" too, and ends as 66d's did.
    const x = playing(open({ can: new Set() }));
    await x.press('PLAY_PAUSE');
    expect(x.player.holding.value).toBe(true);
    x.controller.set('reconnecting');
    expect(x.controller.stops).toBe(0);
    expect(x.player.holding.value).toBe(false);
  });

  it('runs on into the next programme at its end, behind live with "Go live"; live when that end is near now; the end card without a next programme', async () => {
    const asked: string[] = [];
    let next: ArchiveProgramme | null = NEXT;
    const programmeAt: PlayerOptions['programmeAt'] = (r, at) => {
      asked.push(`${r.number - 1} @${at}`);
      return Promise.resolve(next);
    };
    // Started over from the guide, it reaches the programme's last minute an hour later and ends.
    const t = open({ programmeAt });
    t.player.catchup(4, ON_AIR);
    t.controller.set('playing');
    t.clock.advance(60 * MIN);
    t.controller.media = 59 * MIN;
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    t.clock.advance(0);
    await flush();
    expect(asked).toEqual([`4 @${ON_AIR.end * MIN}`]);
    expect(starts(t)).toEqual([START, NEXT.start * MIN]);
    expect(t.controller.plays[1]).toEqual(archiveOf(row(4), NEXT));
    expect(t.player.archive.value).toEqual(NEXT);
    expect(cards(t)).toBe(0);
    expect(t.at()).toBe('player · seek 0');
    // The next programme has gone off air too, but the chain came from live: behind live, "Go live".
    t.controller.set('playing');
    t.controller.media = 0;
    t.clock.advance(POSITION_MS);
    expect(t.player.behind.value).toBe(40);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    // Its end inside the live edge of now: live.
    const u = open({ programmeAt });
    u.player.catchup(4, ON_AIR);
    u.controller.set('playing');
    u.clock.advance(20 * MIN + 20_000);
    u.controller.media = 59 * MIN;
    u.clock.advance(POSITION_MS);
    u.controller.set('ended');
    u.clock.advance(0);
    await flush();
    expect(starts(u)).toEqual([START, 'live']);
    // No next programme (no guide there): 25d's end card.
    next = null;
    const v = open({ programmeAt });
    v.player.catchup(4, ON_AIR);
    v.controller.set('playing');
    v.clock.advance(60 * MIN);
    v.controller.media = 59 * MIN;
    v.clock.advance(POSITION_MS);
    v.controller.set('ended');
    v.clock.advance(0);
    await flush();
    expect(starts(v)).toEqual([START]);
    expect(v.at()).toBe('player · card 0');
  });

  it('goes live when a catch-up from live goes to reconnect near now; further back the controller plays on', async () => {
    const t = playing(open());
    await minuteBack(t);
    t.controller.set('playing');
    t.controller.media = 30_000;
    t.clock.advance(POSITION_MS);
    // 71.6 s behind now: the archive has nothing newer.
    t.controller.set('reconnecting');
    t.clock.advance(0);
    expect(starts(t)).toEqual(['live', FIRST, 'live']);
    expect(t.player.archive.value).toBeNull();
    // Ten minutes into a start over 40 minutes back: the controller's reconnect goes on.
    const u = open();
    u.player.catchup(4, ON_AIR);
    u.controller.set('playing');
    u.controller.media = 10 * MIN;
    u.clock.advance(POSITION_MS);
    u.controller.set('reconnecting');
    u.clock.advance(0);
    expect(starts(u)).toEqual([START]);
    expect(u.player.archive.value).toEqual(ON_AIR);
    // A programme gone by from the guide is never "near now".
    const gone: ArchiveProgramme = { start: NOW_MIN - 31, end: NOW_MIN - 1, title: 'Just Ended' };
    const v = open();
    v.player.catchup(4, gone);
    v.controller.set('playing');
    v.controller.media = 30 * MIN;
    v.clock.advance(POSITION_MS);
    v.controller.set('reconnecting');
    v.clock.advance(0);
    expect(starts(v)).toEqual([gone.start * MIN]);
  });

  it('keeps "behind live" and "Go live" through a seek made after its programme went off air', async () => {
    const t = open();
    t.player.catchup(4, ON_AIR);
    t.controller.set('playing');
    t.clock.advance(30 * MIN);
    t.controller.media = 20 * MIN;
    t.clock.advance(POSITION_MS);
    expect(t.player.behind.value).toBe(50);
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    // A seek by URL (a .ts archive): a new play, asked after the programme ended.
    expect(starts(t)).toEqual([START, (NOW_MIN - 19) * MIN]);
    t.controller.set('playing');
    t.controller.media = 0;
    t.clock.advance(POSITION_MS);
    expect(t.player.behind.value).toBe(49);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    // FF from 49 min behind is a seek, not live.
    await t.press('FF');
    expect(t.player.position.value).toMatchObject({ live: false });
  });

  it('goes live by a forward seek near now from a play of the chain asked after its programme ended; such a play stopping short shows the card', async () => {
    const t = open({ programmeAt: () => Promise.resolve(NEXT) });
    t.player.catchup(4, ON_AIR);
    t.controller.set('playing');
    // A minute and 20 s after the programme's end, two minutes before it: LEFT plays a new URL, asked off air.
    t.clock.advance(20 * MIN + 40_000);
    t.controller.media = 58 * MIN;
    t.clock.advance(POSITION_MS);
    await t.press('LEFT');
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, (NOW_MIN + 17) * MIN]);
    t.controller.set('playing');
    t.controller.media = MIN;
    t.clock.advance(POSITION_MS);
    // RIGHT twice: the programme's end, within the live edge of now.
    await t.press('RIGHT', 'RIGHT');
    expect(t.player.position.value).toMatchObject({ live: true, seeking: true });
    // The same play stopping short of its programme's last minute: a short archive, 25d's card.
    const u = open({ programmeAt: () => Promise.resolve(NEXT) });
    u.player.catchup(4, ON_AIR);
    u.controller.set('playing');
    u.clock.advance(20 * MIN + 40_000);
    u.controller.media = 58 * MIN;
    u.clock.advance(POSITION_MS);
    await u.press('LEFT');
    u.clock.advance(SEEK_DELAY_MS);
    u.controller.set('playing');
    u.controller.media = 30_000;
    u.clock.advance(POSITION_MS);
    u.controller.set('ended');
    u.clock.advance(0);
    await flush();
    expect(starts(u)).toEqual([START, (NOW_MIN + 17) * MIN]);
    expect(u.at()).toBe('player · card 0');
  });

  it('carries the chain through its own plays only: a hold resumed and a play-on after the programme ended, never a programme gone by after a close', async () => {
    // Held during the programme, resumed after it ended: the archive from the pause minute, behind live, "Go live".
    const t = playing(open());
    await t.press('PLAY_PAUSE');
    t.clock.advance(25 * MIN);
    await t.press('PLAY_PAUSE');
    expect(starts(t)).toEqual(['live', NOW_MIN * MIN]);
    t.controller.set('playing');
    t.controller.media = 0;
    t.clock.advance(POSITION_MS);
    expect(t.player.behind.value).toBe(25);
    expect(t.player.actions.value).toEqual(WITH_LIVE);
    // A start over cut at its ask, ending short after the programme ended: on from there, still behind live.
    const u = open();
    u.player.catchup(4, ON_AIR);
    u.controller.set('playing');
    u.clock.advance(25 * MIN);
    u.controller.media = 10 * MIN;
    u.clock.advance(POSITION_MS);
    u.controller.set('ended');
    u.clock.advance(0);
    expect(starts(u)).toEqual([START, START + 10 * MIN]);
    u.controller.set('playing');
    u.controller.media = 0;
    u.clock.advance(POSITION_MS);
    expect(u.player.behind.value).toBe(55);
    expect(u.player.actions.value).toEqual(WITH_LIVE);
    // After a chain, the player closed and a programme gone by opened from the guide: no chain.
    const gone: ArchiveProgramme = { start: NOW_MIN - 180, end: NOW_MIN - 120, title: 'Gone By' };
    u.player.close();
    u.player.catchup(4, gone);
    u.controller.set('playing');
    u.clock.advance(POSITION_MS);
    expect(u.player.behind.value).toBeNull();
    expect(u.player.actions.value).toBe(CHANNEL_ACTIONS);
  });
});

describe('the player: a movie (RELAY step 26c)', () => {
  const MIN = 60_000;
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
  const request: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };
  /** Opens the movie from its details (`closed` counts the returns to them). */
  const watch = (lengthMs: number | null = 90 * MIN, dir: 'ltr' | 'rtl' = 'ltr') => {
    const t = setup(dir);
    const back: string[] = [];
    const play: MoviePlay = { item: film, request, lengthMs, closed: () => back.push('details') };
    t.player.playMovie(play);
    return { ...t, back, play };
  };
  /** Its picture at `media` ms. */
  const showing = (t: ReturnType<typeof watch>, media = 600_000): void => {
    t.controller.media = media;
    t.controller.set('playing');
  };

  it('opens on the seek bar and plays the request from the start; its buttons have no "Previous channel"', () => {
    const t = watch();
    expect(t.at()).toBe('player · seek 0');
    expect(t.nav.snapshot().depth).toBe(2);
    expect(t.chrome).toEqual([true]);
    expect(t.controller.plays).toEqual([request]);
    expect(t.controller.options).toEqual([{}]);
    expect(t.player.movie.value).toEqual({ item: film, lengthMs: 90 * MIN, fromMs: 0, episode: null });
    expect(t.player.actions.value).toEqual(MOVIE_ACTIONS);
    expect(t.player.screen.value!.zone('actions')).toMatchObject({ count: 4 });
    expect(t.player).toMatchObject({ plays: { value: 1 }, info: { value: true }, archive: { value: null } });
    expect(t.player.position.value).toEqual({ time: 0, seeking: false, live: false });
    // No channel: the live list isn't read, and the last channel isn't changed.
    expect(t.list.asked).toEqual([]);
    expect(t.tuned).toEqual([]);
    // Open, a second movie or a channel opens nothing.
    t.player.playMovie({ item: film, request, lengthMs: null, closed: () => undefined });
    t.player.show(2);
    expect(t.controller.plays).toHaveLength(1);
  });

  it('its last button, "Sleep timer" (step 96n3, W5): OK steps the timer Off, 30 … 120, Off, and the bar stays on it', async () => {
    const t = watch();
    showing(t);
    t.player.screen.value!.focus('actions', MOVIE_SLEEP_ACTION);
    expect(t.player.sleep.value).toBeNull();
    await t.press('OK');
    expect(t.player.sleep.value).toMatchObject({ minutes: 30 });
    // The bar is still up, on the same button: OK again goes on stepping.
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe(`player · actions ${MOVIE_SLEEP_ACTION}`);
    await t.press('OK');
    expect(t.player.sleep.value).toMatchObject({ minutes: 60 });
    await t.press('OK');
    expect(t.player.sleep.value).toMatchObject({ minutes: 90 });
    await t.press('OK');
    expect(t.player.sleep.value).toMatchObject({ minutes: 120 });
    await t.press('OK');
    expect(t.player.sleep.value).toBeNull();
    // Nothing else moved: the movie plays on, no menu, no pause.
    expect(t.controller.plays).toHaveLength(1);
    expect(t.controller.pauses).toEqual([]);
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe(`player · actions ${MOVIE_SLEEP_ACTION}`);
  });

  it("reads the position every second, and takes the engine's length once it knows one", () => {
    const t = watch(null);
    expect(t.player.movie.value!.lengthMs).toBeNull();
    showing(t, 5000);
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: 5000, seeking: false, live: false });
    expect(t.player.movie.value!.lengthMs).toBeNull();
    t.controller.duration = 52 * MIN;
    t.controller.media = 6000;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(6000);
    expect(t.player.movie.value).toEqual({ item: film, lengthMs: 52 * MIN, fromMs: 0, episode: null });
    // The engine's length wins over the panel's.
    const u = watch(90 * MIN);
    u.controller.duration = 89 * MIN;
    showing(u);
    u.clock.advance(POSITION_MS);
    expect(u.player.movie.value!.lengthMs).toBe(89 * MIN);
  });

  it('does nothing on CH±, the digits and PRE-CH; UP and DOWN move between the bar and the buttons', async () => {
    const t = watch();
    showing(t);
    await t.press('CH_UP', 'CH_DOWN', 'PREV_CH', 'DIGIT_5', 'DIGIT_7');
    t.clock.advance(DIGITS_MS + ZAP_DELAY_MS);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.player.entry.value).toBeNull();
    expect(t.player.target.value).toBe(0);
    expect(t.list.finds).toEqual([]);
    expect(t.at()).toBe('player · seek 0');
    await t.press('DOWN');
    expect(t.at()).toBe('player · actions 0');
    await t.press('UP');
    expect(t.at()).toBe('player · seek 0');
    // With a card up the zapping keys still zap nothing.
    t.controller.set('failed', NOT_FOUND);
    await t.press('UP', 'DOWN', 'CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays).toHaveLength(1);

    // A channel watched before the movie: PRE-CH still doesn't leave the movie for it.
    const u = setup();
    u.player.show(2);
    await u.press('CH_UP');
    u.clock.advance(ZAP_DELAY_MS);
    await u.press('BACK');
    expect(u.player.previous.value).toBe(2);
    u.player.playMovie({ item: film, request, lengthMs: null, closed: () => undefined });
    await u.press('PREV_CH');
    expect(u.controller.plays.map((p) => p.mode)).toEqual(['live', 'live', 'vod']);
  });

  it("starts at its own start after a catch-up, and keeps the movie's subtitle timing", () => {
    const t = setup('ltr', {
      catchupRequest: (r, p) => ({ key: r.item.key, src: r.item.src, mode: 'catchup', candidates: [{ url: `http://panel.test/timeshift/${p.start}/${r.number}.ts`, container: 'ts' }] }),
      wallAt: 30_000_000 * MIN,
    });
    t.player.catchup(4, { start: 29_000_000, end: 29_000_060, title: 'Evening News' });
    t.player.close();
    t.controller.delayFor[film.key] = 500;
    t.player.playMovie({ item: film, request, lengthMs: null, closed: () => undefined });
    expect(t.player.position.value).toEqual({ time: 0, seeking: false, live: false });
    expect(t.player.menu.delay.value).toBe(500);
    // Its picture: the media time, not the programme's.
    t.controller.media = 5000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value).toEqual({ time: 5000, seeking: false, live: false });
  });

  it("plays from the newest seek's target when the engine refuses: an older refusal, or one after a new play, is dropped", async () => {
    const t = watch();
    showing(t, 600_000);
    const answers: ((ok: boolean) => void)[] = [];
    t.controller.seek = (ms) => {
      t.controller.seeks.push(ms);
      return new Promise((resolve) => answers.push(resolve));
    };
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    await t.press('RIGHT', 'RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    // (The engine is still at 10:00 while the first seek is out.)
    expect(t.controller.seeks).toEqual([610_000, 620_000]);
    answers[0]!(false);
    await flush();
    expect(t.controller.plays).toHaveLength(1);
    answers[1]!(false);
    await flush();
    expect(t.controller.options).toEqual([{}, { startMs: 620_000 }]);
    // A refusal that comes after "Try again" played again: dropped.
    showing(t, 630_000);
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    t.controller.set('failed', NOT_FOUND);
    await t.press('OK');
    expect(t.controller.options).toEqual([{}, { startMs: 620_000 }, { startMs: 630_000 }]);
    answers[2]!(false);
    await flush();
    expect(t.controller.plays).toHaveLength(3);
  });

  it('presses its buttons: "Audio and subtitles", "Stream info" and "Picture"', async () => {
    const t = watch();
    showing(t);
    await t.press('DOWN', 'OK');
    expect(t.player.menu.screen.value).not.toBeNull();
    await t.press('BACK');
    expect(t.player.menu.screen.value).toBeNull();
    t.player.screen.value!.focus('actions', 1);
    await t.press('OK');
    expect(t.player.streamInfo.shown.value).toBe(true);
    await t.press('RIGHT', 'OK');
    expect(t.pictured).toEqual(['zoom']);
    // A channel's buttons again after it: "Previous channel" first. The first Back hides the bar over the picture (step 96n1).
    await t.press('BACK', 'BACK');
    t.player.show(2);
    expect(t.player.actions.value).toEqual(CHANNEL_ACTIONS);
    expect(t.player.screen.value!.zone('actions')).toMatchObject({ count: ACTIONS });
    expect(t.player.movie.value).toBeNull();
  });

  it('pauses and plays on: OK on the seek bar or with the bar hidden, and PLAY/PAUSE', async () => {
    const t = watch();
    showing(t);
    // Hidden, the keys are the seek bar's again.
    await t.press('DOWN');
    expect(t.at()).toBe('player · actions 0');
    t.clock.advance(INFO_MS);
    expect(t.at()).toBe('player · seek 0');
    await t.press('OK');
    expect(t.controller.status.state).toBe('paused');
    await t.press('PLAY_PAUSE');
    expect(t.controller.pauses).toEqual(['pause', 'resume']);
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    await t.press('OK');
    expect(t.controller.pauses).toEqual(['pause', 'resume', 'pause']);
    expect(t.player.info.value).toBe(true);
  });

  it('seeks inside the stream once the keys rest: LEFT/RIGHT ten seconds (a minute once held), FF/RW five minutes, in every language', async () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      const t = watch(90 * MIN, dir);
      showing(t, 600_000);
      await t.press('RIGHT', 'RIGHT', 'RIGHT');
      expect(t.player.position.value).toEqual({ time: 630_000, seeking: true, live: false });
      t.clock.advance(SEEK_DELAY_MS - 1);
      expect(t.controller.seeks).toEqual([]);
      t.clock.advance(1);
      await flush();
      expect(t.controller.seeks).toEqual([630_000]);
      expect(t.player.position.value).toEqual({ time: 630_000, seeking: false, live: false });
      expect(t.controller.plays).toHaveLength(1);
      // FF and RW: five minutes; LEFT back.
      await t.press('FF', 'LEFT');
      expect(t.player.position.value!.time).toBe(630_000 + JUMP_STEP_MS - MOVIE_STEP_MS);
      t.clock.advance(SEEK_DELAY_MS);
      await flush();
      expect(t.controller.seeks).toEqual([630_000, 920_000]);
      // A held RIGHT: after `HELD_PRESSES` presses, a minute each.
      for (let i = 0; i < HELD_PRESSES + 2; i += 1) {
        await t.press('RIGHT');
        t.clock.advance(HOLD_MS);
      }
      expect(t.player.position.value!.time).toBe(920_000 + HELD_PRESSES * MOVIE_STEP_MS + 2 * MIN);
    }
  });

  it("stops at the start, and forward at the last step before the end (anywhere while the length isn't known)", async () => {
    const t = watch(20 * MIN);
    showing(t, 5000);
    await t.press('LEFT');
    expect(t.player.position.value!.time).toBe(0);
    await t.press('FF', 'FF', 'FF', 'FF', 'FF');
    expect(t.player.position.value!.time).toBe(20 * MIN - MOVIE_STEP_MS);
    // A film shorter than a step: its start.
    const short = watch(5000);
    showing(short, 1000);
    await short.press('RIGHT');
    expect(short.player.position.value!.time).toBe(0);
    const unknown = watch(null);
    showing(unknown, 5000);
    await unknown.press('FF', 'FF');
    expect(unknown.player.position.value!.time).toBe(5000 + 2 * JUMP_STEP_MS);
  });

  it('plays again from the target where the engine refuses the seek, and before the picture shows', async () => {
    const t = watch();
    showing(t, 600_000);
    t.controller.seekOk = false;
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([610_000]);
    expect(t.controller.plays).toEqual([request, request]);
    expect(t.controller.options).toEqual([{}, { startMs: 610_000 }]);
    expect(t.player.position.value).toEqual({ time: 610_000, seeking: false, live: false });
    // Opening: no seek inside, a new play from the target.
    await t.press('RW');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([610_000]);
    expect(t.controller.options[2]).toEqual({ startMs: 310_000 });
    expect(t.player.plays.value).toBe(3);
    // A refusal that answers after Back plays nothing, even with another movie on by then.
    showing(t, 310_000);
    let answer: (ok: boolean) => void = () => undefined;
    t.controller.seek = (ms) => {
      t.controller.seeks.push(ms);
      return new Promise((resolve) => (answer = resolve));
    };
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    // The first Back hides the bar over the picture (step 96n1).
    await t.press('BACK', 'BACK');
    t.player.playMovie({ item: film, request, lengthMs: null, closed: () => undefined });
    answer(false);
    await flush();
    expect(t.controller.options).toEqual([{}, { startMs: 610_000 }, { startMs: 310_000 }, {}]);
  });

  it('closes onto the details on Back, never onto the live list', async () => {
    const t = watch();
    showing(t);
    // Step 96n1 (W4): with the bar up over the picture, the first Back only hides it, on a movie too.
    await t.press('BACK');
    expect(t.player.open.value).toBe(true);
    expect(t.player.info.value).toBe(false);
    expect(t.back).toEqual([]);
    await t.press('BACK');
    expect(t.back).toEqual(['details']);
    expect(t.closed).toEqual([]);
    expect(t.chrome).toEqual([true, false]);
    expect(t.controller.stops).toBe(1);
    expect(t.player.open.value).toBe(false);
    expect(t.player.movie.value).toBeNull();
    expect(t.player.position.value).toBeNull();
    expect(t.nav.snapshot().depth).toBe(1);
    expect(t.clock.pending()).toBe(0);
    // A channel after it closes onto the list again.
    t.player.show(3);
    await t.press('BACK');
    expect(t.closed).toEqual([3]);
    expect(t.back).toEqual(['details']);
  });

  it('shows "The movie has ended" with "Back" at its end, and the error card plays on from where it was', async () => {
    const t = watch();
    showing(t, 600_000);
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    expect(t.at()).toBe('player · card 0');
    expect(t.player.screen.value!.zone('card')).toMatchObject({ count: 1 });
    expect(t.player.info.value).toBe(true);
    await t.press('OK');
    expect(t.back).toEqual(['details']);

    const u = watch();
    showing(u, 600_000);
    u.clock.advance(POSITION_MS);
    u.controller.set('failed', NOT_FOUND);
    expect(u.at()).toBe('player · card 0');
    expect(u.player.screen.value!.zone('card')).toMatchObject({ count: 2 });
    await u.press('OK');
    expect(u.controller.options).toEqual([{}, { startMs: 600_000 }]);
    expect(u.at()).toBe('player · seek 0');
    u.controller.set('failed', NOT_FOUND);
    await u.press('RIGHT', 'OK');
    expect(u.back).toEqual(['details']);
    expect(u.controller.plays).toHaveLength(2);
  });

  it("ignores a catalog refresh: a movie isn't in the list", async () => {
    const t = setup();
    t.player.show(2);
    await t.press('BACK');
    t.player.playMovie({ item: film, request, lengthMs: null, closed: () => undefined });
    t.player.listChanging();
    expect(t.list.locates).toEqual([]);
    // (A channel's player looks for its row.)
    await t.press('BACK');
    t.player.show(2);
    t.player.listChanging();
    expect(t.list.locates.map((l) => l.guess)).toEqual([2]);
  });
});

describe("the player: a movie's position (RELAY step 26d)", () => {
  const MIN = 60_000;
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:202', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/202.mkv' };
  const request: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };
  /** Opens the movie from its details, from `fromMs` when given. */
  const watch = (fromMs?: number, lengthMs: number | null = 15 * MIN) => {
    const t = setup();
    const back: string[] = [];
    t.player.playMovie({ item: film, request, lengthMs, ...(fromMs === undefined ? {} : { fromMs }), closed: () => back.push('details') });
    return { ...t, back };
  };
  const showing = (t: ReturnType<typeof watch>, media: number): void => {
    t.controller.media = media;
    t.controller.set('playing');
  };
  const at = (ms: number, length: number | null = 15 * MIN, ended = false): string => `${film.key} @${ms} /${String(length)}${ended ? ' ended' : ''}`;

  it('plays from where it was left ("Resume"), the seek bar there before the picture shows', () => {
    const t = watch(754_000);
    expect(t.controller.plays).toEqual([request]);
    expect(t.controller.options).toEqual([{ startMs: 754_000 }]);
    expect(t.player.movie.value).toEqual({ item: film, lengthMs: 15 * MIN, fromMs: 754_000, episode: null });
    expect(t.player.position.value).toEqual({ time: 754_000, seeking: false, live: false });
    // A later play from a seek says where it started; the length learnt keeps it.
    t.controller.duration = 14 * MIN;
    showing(t, 760_000);
    t.clock.advance(POSITION_MS);
    expect(t.player.movie.value).toEqual({ item: film, lengthMs: 14 * MIN, fromMs: 754_000, episode: null });
    // From the start: no start position, and 0.
    const u = watch();
    expect(u.controller.options).toEqual([{}]);
    expect(u.player.movie.value!.fromMs).toBe(0);
    expect(u.player.position.value!.time).toBe(0);
  });

  it('says it started at its first picture, once (step 92c, "Watched"); a failure before it and "Try again" count once it plays; never a channel', async () => {
    const t = watch();
    expect(t.started).toEqual([]);
    t.controller.set('buffering');
    t.controller.set('failed', NOT_FOUND);
    expect(t.started).toEqual([]);
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.controller.plays).toEqual([request, request]);
    expect(t.started).toEqual([]);
    showing(t, 1_000);
    expect(t.started).toEqual([film.key]);
    // Paused, buffering, playing again, a seek the stream couldn't make (it plays again from there): still once.
    t.controller.set('paused');
    t.controller.set('playing');
    t.controller.set('buffering');
    t.controller.set('playing');
    t.controller.seekOk = false;
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.plays).toHaveLength(3);
    t.controller.set('playing');
    expect(t.started).toEqual([film.key]);
    // Played again from its details: a new play, said again. The first Back hides the bar (step 96n1).
    await t.press('BACK', 'BACK');
    t.player.playMovie({ item: film, request, lengthMs: 15 * MIN, closed: () => undefined });
    expect(t.started).toEqual([film.key]);
    t.controller.set('playing');
    expect(t.started).toEqual([film.key, film.key]);
    // A channel: never.
    const u = setup();
    u.player.show(2);
    u.controller.set('playing');
    expect(u.started).toEqual([]);
  });

  it(`gives the app its position every ${SAVE_EVERY_MS / 1000} s while it plays, never while it opens, buffers or is paused`, async () => {
    const t = watch(300_000);
    // Opening for longer than that: nothing.
    t.clock.advance(SAVE_EVERY_MS * 2);
    expect(t.saved).toEqual([]);
    showing(t, 310_000);
    t.clock.advance(POSITION_MS);
    expect(t.saved).toEqual([at(310_000)]);
    // The next one 10 s later, with the position then.
    t.controller.media = 315_000;
    t.clock.advance(SAVE_EVERY_MS - POSITION_MS);
    expect(t.saved).toEqual([at(310_000)]);
    t.controller.media = 320_000;
    t.clock.advance(POSITION_MS);
    expect(t.saved).toEqual([at(310_000), at(320_000)]);
    // Buffering, then paused: nothing however long.
    t.controller.set('buffering');
    t.clock.advance(SAVE_EVERY_MS);
    await t.press('PLAY_PAUSE');
    expect(t.controller.status.state).toBe('paused');
    t.clock.advance(SAVE_EVERY_MS * 3);
    expect(t.saved).toHaveLength(2);
    // Playing on: saved at the next read (more than 10 s since the last).
    await t.press('PLAY_PAUSE');
    t.clock.advance(POSITION_MS);
    expect(t.saved).toEqual([at(310_000), at(320_000), at(320_000)]);
    // A seek's new play, 5 s on, starts the count again.
    t.clock.advance(5 * POSITION_MS);
    expect(t.saved).toHaveLength(3);
    t.controller.seekOk = false;
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.options[1]).toEqual({ startMs: 330_000 });
    showing(t, 330_000);
    t.clock.advance(SAVE_EVERY_MS - POSITION_MS);
    expect(t.saved).toHaveLength(3);
    t.clock.advance(POSITION_MS);
    expect(t.saved[3]).toBe(at(330_000));
  });

  it('gives it where the movie was left on Back, and where it stopped when it fails', async () => {
    const t = watch();
    showing(t, 600_000);
    t.clock.advance(POSITION_MS);
    t.controller.media = 603_000;
    // The first Back hides the bar over the picture (step 96n1); nothing is saved by it.
    await t.press('BACK');
    expect(t.saved).toEqual([]);
    await t.press('BACK');
    expect(t.saved).toEqual([at(603_000)]);
    expect(t.back).toEqual(['details']);
    // Left before the picture: where it was asked to start (a resume never shown keeps its place).
    const u = watch(754_000);
    await u.press('BACK');
    expect(u.saved).toEqual([at(754_000)]);
    // A waiting seek doesn't count: the movie never got there.
    const w = watch();
    showing(w, 600_000);
    await w.press('FF');
    // The seek showed the bar: the first Back hides it (step 96n1).
    await w.press('BACK', 'BACK');
    expect(w.saved).toEqual([at(600_000)]);
    // A failure: where it was last seen, and again on Back from the card (the app keeps it once).
    const f = watch();
    showing(f, 600_000);
    f.clock.advance(POSITION_MS);
    f.controller.media = 0;
    f.controller.set('failed', NOT_FOUND);
    expect(f.saved).toEqual([at(600_000)]);
    await f.press('RIGHT', 'OK');
    expect(f.saved).toEqual([at(600_000), at(600_000)]);
    // STOP leaves too.
    const s = watch();
    showing(s, 42_000);
    await s.press('STOP');
    expect(s.saved).toEqual([at(42_000)]);
  });

  it('says it ended at its end, and on Back from the end card', async () => {
    const t = watch();
    showing(t, 899_000);
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    expect(t.saved).toEqual([at(899_000, 15 * MIN, true)]);
    await t.press('OK');
    expect(t.back).toEqual(['details']);
    expect(t.saved).toEqual([at(899_000, 15 * MIN, true), at(899_000, 15 * MIN, true)]);
    // A length the player never knew: still ended.
    const u = watch(undefined, null);
    showing(u, 5000);
    u.clock.advance(POSITION_MS);
    u.controller.set('ended');
    expect(u.saved).toEqual([at(5000, null, true)]);
  });

  it('gives it the position as the app hides, and reads none until it shows again', () => {
    const t = watch();
    showing(t, 600_000);
    t.clock.advance(POSITION_MS);
    t.controller.media = 604_000;
    t.emit('hidden');
    expect(t.saved).toEqual([at(604_000)]);
    // The engine let the stream go (its clock says 0) and the state still says playing: no reads, no saves.
    t.controller.media = 0;
    t.clock.advance(SAVE_EVERY_MS * 3);
    expect(t.saved).toEqual([at(604_000)]);
    expect(t.player.position.value!.time).toBe(604_000);
    // A second hide while hidden gives the same place.
    t.emit('hidden');
    expect(t.saved).toEqual([at(604_000), at(604_000)]);
    // A relaunch while hidden doesn't show it.
    t.emit('relaunch');
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(604_000);
    // Back from it: the picture again, read and saved again.
    t.emit('visible');
    t.controller.set('reconnecting');
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(604_000);
    showing(t, 605_000);
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(605_000);
    expect(t.saved).toHaveLength(2);
    t.clock.advance(SAVE_EVERY_MS);
    expect(t.saved).toEqual([at(604_000), at(604_000), at(605_000)]);
  });

  it("never gives a channel's or a catch-up's position, and lets go of the lifecycle on dispose", async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(SAVE_EVERY_MS * 2);
    t.emit('hidden');
    t.controller.set('failed', NOT_FOUND);
    await t.press('BACK');
    expect(t.saved).toEqual([]);
    expect(t.listening()).toBe(1);
    t.player.dispose();
    expect(t.listening()).toBe(0);
    // Disposed while a movie plays: where it was.
    const u = watch();
    showing(u, 90_000);
    u.player.dispose();
    expect(u.saved).toEqual([at(90_000)]);
    expect(u.listening()).toBe(0);
  });

  it("a channel's position isn't read while the app is hidden either (catch-up)", () => {
    const programme: ArchiveProgramme = { start: 1000, end: 1060, title: 'News' };
    const t = setup('ltr', {
      catchupRequest: (r) => ({ key: r.item.key, src: 's1', mode: 'catchup', candidates: [{ url: `http://panel.test/timeshift/${r.item.key}.ts`, container: 'ts' }] }),
      wallAt: 1100 * MIN,
    });
    t.player.catchup(2, programme);
    t.controller.media = 120_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(1000 * MIN + 120_000);
    t.emit('hidden');
    t.controller.media = 0;
    t.clock.advance(POSITION_MS);
    expect(t.player.position.value!.time).toBe(1000 * MIN + 120_000);
    expect(t.saved).toEqual([]);
  });
});

describe("the player: a show's episode (RELAY step 27c1)", () => {
  const MIN = 60_000;
  const show: CatalogItem = { ...row(0).item, key: 'x:s1:series:301', kind: 'series', name: 'Lablo Test Series', url: '' };
  const item: CatalogItem = { ...show, key: 'x:s1:episode:3002', name: 'Tone and Clock', url: 'http://panel.test/series/u/p/3002.mkv' };
  const request: PlayRequest = { key: item.key, src: 's1', mode: 'vod', candidates: [{ url: item.url, container: 'mkv' }] };
  const mark: EpisodeMark = { show, season: 1, number: 2, title: 'Tone and Clock', more: true };
  const watch = (fromMs?: number) => {
    const t = setup();
    const back: string[] = [];
    t.player.playMovie({ item, request, lengthMs: 5 * MIN, ...(fromMs === undefined ? {} : { fromMs }), episode: mark, closed: () => back.push('details') });
    return { ...t, back };
  };
  const at = (ms: number, ended = false): string => `${item.key} @${ms} /${5 * MIN}${ended ? ' ended' : ''} of ${show.key} +next`;

  it('plays as a movie, the episode on show through its seeks and the length learnt', async () => {
    const t = watch(40_000);
    expect(t.controller.plays).toEqual([request]);
    expect(t.controller.options).toEqual([{ startMs: 40_000 }]);
    expect(t.player.movie.value).toEqual({ item, lengthMs: 5 * MIN, fromMs: 40_000, episode: mark });
    expect(t.player.actions.value).toEqual(MOVIE_ACTIONS);
    // A seek that plays again from there, and the engine's length: still the episode.
    t.controller.seekOk = false;
    t.controller.media = 41_000;
    t.controller.set('playing');
    await t.press('RIGHT');
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.player.movie.value).toEqual({ item, lengthMs: 5 * MIN, fromMs: 51_000, episode: mark });
    t.controller.duration = 4 * MIN;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.player.movie.value).toEqual({ item, lengthMs: 4 * MIN, fromMs: 51_000, episode: mark });
  });

  it("gives the app its position with the show's key: every 10 s, on Back, at its end", async () => {
    const t = watch();
    t.clock.advance(SAVE_EVERY_MS);
    t.controller.media = 30_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.saved).toEqual([at(30_000)]);
    // The first Back hides the bar over the picture (step 96n1).
    await t.press('BACK', 'BACK');
    expect(t.saved).toEqual([at(30_000), at(30_000)]);
    expect(t.back).toEqual(['details']);
    const u = watch();
    u.controller.media = 299_000;
    u.controller.set('playing');
    u.clock.advance(POSITION_MS);
    u.controller.set('ended');
    expect(u.saved).toEqual([at(299_000, true)]);
  });

  it("saves the episode's position with the show's key as the app hides (step 40h: the TV may end a hidden app)", () => {
    const t = watch();
    t.controller.media = 77_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    expect(t.saved).toEqual([]);
    t.emit('hidden');
    expect(t.saved).toEqual([at(77_000)]);
  });
});

describe('the player: the next episode (RELAY step 27c2)', () => {
  const MIN = 60_000;
  const show: CatalogItem = { ...row(0).item, key: 'x:s1:series:301', kind: 'series', name: 'Lablo Test Series', url: '' };
  const episodeAt = (id: number, number: number, title: string) => {
    const item: CatalogItem = { ...show, key: `x:s1:episode:${id}`, name: title, url: `http://panel.test/series/u/p/${id}.mkv` };
    const request: PlayRequest = { key: item.key, src: 's1', mode: 'vod', candidates: [{ url: item.url, container: 'mkv' }] };
    const mark: EpisodeMark = { show, season: 1, number, title, more: number < 3 };
    return { item, request, mark };
  };
  const e2 = episodeAt(3002, 2, 'Tone and Clock');
  const e3 = episodeAt(3003, 3, 'Lip Sync');
  /**
   * S1 E2 playing, its next S1 E3 (left at 1:00), the show's last. `asked` logs each `next` call
   * with the saves made by then; `back` each close onto the details, by the play that closed.
   */
  const watch = (options: { hiddenAtEnd?: boolean } = {}) => {
    const t = setup();
    const back: string[] = [];
    const asked: string[] = [];
    const last: MoviePlay = {
      item: e3.item,
      request: e3.request,
      lengthMs: 5 * MIN,
      fromMs: 60_000,
      episode: e3.mark,
      closed: () => back.push('details after E3'),
      next: () => {
        asked.push(`after E3, ${t.saved.length} saved`);
        return null;
      },
    };
    const first: MoviePlay = {
      item: e2.item,
      request: e2.request,
      lengthMs: 5 * MIN,
      episode: e2.mark,
      closed: () => back.push('details after E2'),
      next: () => {
        asked.push(`after E2, ${t.saved.length} saved`);
        return last;
      },
    };
    t.player.playMovie(first);
    /** S1 E2 plays to its end. */
    const end = (): void => {
      t.controller.media = 299_000;
      t.controller.set('playing');
      t.clock.advance(POSITION_MS);
      if (options.hiddenAtEnd === true) t.emit('hidden');
      t.controller.set('ended');
    };
    return { ...t, back, asked, first, last, end };
  };
  const cardCount = (t: ReturnType<typeof watch>): number => {
    const zone = t.player.screen.value!.zone('card');
    return zone.kind === 'list' ? zone.count : -1;
  };

  it('counts 10 s down from the end in 1 s steps', () => {
    expect(NEXT_COUNTDOWN_S).toBe(10);
    expect(NEXT_TICK_MS).toBe(1000);
  });

  it('offers the next one at the end, once the ended one is saved: "Play now" focused, then it plays from its place after 10 s', () => {
    const t = watch();
    expect(t.player.upNext.value).toBeNull();
    t.end();
    expect(t.saved).toEqual([`${e2.item.key} @299000 /${5 * MIN} ended of ${show.key} +next`]);
    expect(t.asked).toEqual(['after E2, 1 saved']);
    expect(t.player.upNext.value).toEqual({ play: t.last, seconds: NEXT_COUNTDOWN_S });
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(2);
    expect(t.player.info.value).toBe(true);
    // A second each step; nothing plays before the end of the countdown.
    t.clock.advance(NEXT_TICK_MS - 1);
    expect(t.player.upNext.value!.seconds).toBe(10);
    t.clock.advance(1);
    expect(t.player.upNext.value!.seconds).toBe(9);
    t.clock.advance(8 * NEXT_TICK_MS);
    expect(t.player.upNext.value).toEqual({ play: t.last, seconds: 1 });
    expect(t.controller.plays).toEqual([e2.request]);
    // Its end: the next one in the same player, from where it was left; the card goes, the seek bar has the keys.
    t.clock.advance(NEXT_TICK_MS);
    expect(t.controller.plays).toEqual([e2.request, e3.request]);
    expect(t.controller.options).toEqual([{}, { startMs: 60_000 }]);
    expect(t.player.movie.value).toEqual({ item: e3.item, lengthMs: 5 * MIN, fromMs: 60_000, episode: e3.mark });
    expect(t.player.position.value!.time).toBe(60_000);
    expect(t.player.upNext.value).toBeNull();
    expect(cardCount(t)).toBe(0);
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.open.value).toBe(true);
    expect(t.player.info.value).toBe(true);
    expect(t.player.plays.value).toBe(2);
    expect(t.back).toEqual([]);
    expect(t.controller.stops).toBe(0);
    // No countdown left behind: only the info bar's and the position's timers.
    t.clock.advance(NEXT_TICK_MS * NEXT_COUNTDOWN_S * 2);
    expect(t.controller.plays).toHaveLength(2);
  });

  it('after the show\'s last episode, "The episode has ended" with "Back" alone', async () => {
    const t = watch();
    t.end();
    await t.press('OK');
    expect(t.controller.plays).toEqual([e2.request, e3.request]);
    t.controller.media = 299_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    t.controller.set('ended');
    expect(t.asked).toEqual(['after E2, 1 saved', 'after E3, 2 saved']);
    // (Step 27d) saved as the show's last: no episode after it.
    expect(t.saved[1]).toBe(`${e3.item.key} @299000 /${5 * MIN} ended of ${show.key} last`);
    expect(t.player.upNext.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(1);
    t.clock.advance(NEXT_TICK_MS * NEXT_COUNTDOWN_S * 2);
    expect(t.controller.plays).toHaveLength(2);
    // Its "Back": onto the details, by the play on show now.
    await t.press('OK');
    expect(t.back).toEqual(['details after E3']);
    expect(t.player.open.value).toBe(false);
    // A play with no `next` (a movie, or an episode without one): "Back" alone, nothing asked.
    const u = setup();
    u.player.playMovie({ item: e2.item, request: e2.request, lengthMs: 5 * MIN, episode: e2.mark, closed: () => undefined });
    u.controller.set('playing');
    u.controller.set('ended');
    expect(u.player.upNext.value).toBeNull();
    const zone = u.player.screen.value!.zone('card');
    expect(zone.kind === 'list' ? zone.count : -1).toBe(1);
  });

  it('says each episode started, with its show, at its first picture (step 92c): the next one too, not its "Try again"', async () => {
    const t = watch();
    expect(t.started).toEqual([]);
    t.end();
    expect(t.started).toEqual([`${e2.item.key} of ${show.key}`]);
    await t.press('OK');
    expect(t.controller.plays).toEqual([e2.request, e3.request]);
    expect(t.started).toHaveLength(1);
    t.controller.set('playing');
    expect(t.started).toEqual([`${e2.item.key} of ${show.key}`, `${e3.item.key} of ${show.key}`]);
    t.controller.set('failed', NOT_FOUND);
    await t.press('OK');
    expect(t.controller.plays).toEqual([e2.request, e3.request, e3.request]);
    t.controller.set('playing');
    expect(t.started).toHaveLength(2);
  });

  it('plays it at once on "Play now", and a failure there plays that episode on ("Try again") or closes from it', async () => {
    const t = watch();
    t.end();
    t.clock.advance(3 * NEXT_TICK_MS);
    await t.press('OK');
    expect(t.controller.plays).toEqual([e2.request, e3.request]);
    expect(t.controller.options[1]).toEqual({ startMs: 60_000 });
    expect(t.player.upNext.value).toBeNull();
    expect(t.at()).toBe('player · seek 0');
    // The countdown went with the card.
    t.clock.advance(NEXT_TICK_MS * NEXT_COUNTDOWN_S * 2);
    expect(t.controller.plays).toHaveLength(2);
    // The next episode fails a minute and a half in: its card, its "Try again", its Back.
    t.controller.media = 90_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(2);
    expect(t.player.upNext.value).toBeNull();
    await t.press('OK');
    expect(t.controller.plays).toEqual([e2.request, e3.request, e3.request]);
    expect(t.controller.options[2]).toEqual({ startMs: 90_000 });
    t.controller.set('failed', NOT_FOUND);
    await t.press('RIGHT', 'OK');
    expect(t.back).toEqual(['details after E3']);
  });

  it('closes onto the details on "Back" or the Back key, with no countdown left', async () => {
    const t = watch();
    t.end();
    await t.press('RIGHT');
    expect(t.at()).toBe('player · card 1');
    expect(t.player.upNext.value!.seconds).toBe(10);
    await t.press('OK');
    expect(t.back).toEqual(['details after E2']);
    expect(t.player.open.value).toBe(false);
    expect(t.player.upNext.value).toBeNull();
    expect(t.controller.stops).toBe(1);
    expect(t.clock.pending()).toBe(0);
    expect(t.controller.plays).toEqual([e2.request]);
    // The Back key, with the countdown under way.
    const u = watch();
    u.end();
    u.clock.advance(4 * NEXT_TICK_MS);
    await u.press('BACK');
    expect(u.back).toEqual(['details after E2']);
    expect(u.player.upNext.value).toBeNull();
    expect(u.clock.pending()).toBe(0);
    expect(u.controller.plays).toEqual([e2.request]);
    // Watched, saved again as it closes (the same: the app writes nothing).
    expect(u.saved).toEqual([`${e2.item.key} @299000 /${5 * MIN} ended of ${show.key} +next`, `${e2.item.key} @299000 /${5 * MIN} ended of ${show.key} +next`]);
    // Disposed during the countdown: nothing plays.
    const v = watch();
    v.end();
    v.player.dispose();
    expect(v.player.upNext.value).toBeNull();
    expect(v.clock.pending()).toBe(0);
  });

  it('stops the countdown as the app hides: the card stays without it, and "Play now" still plays', async () => {
    const t = watch();
    t.end();
    t.clock.advance(3 * NEXT_TICK_MS);
    expect(t.player.upNext.value!.seconds).toBe(7);
    t.emit('hidden');
    expect(t.player.upNext.value).toEqual({ play: t.last, seconds: null });
    t.clock.advance(NEXT_TICK_MS * NEXT_COUNTDOWN_S * 2);
    expect(t.controller.plays).toEqual([e2.request]);
    // Back: the card, still without a countdown.
    t.emit('visible');
    t.clock.advance(NEXT_TICK_MS * NEXT_COUNTDOWN_S * 2);
    expect(t.player.upNext.value).toEqual({ play: t.last, seconds: null });
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.controller.plays).toEqual([e2.request, e3.request]);
    // Hidden as it ends: offered without a countdown.
    const u = watch({ hiddenAtEnd: true });
    u.end();
    expect(u.player.upNext.value).toEqual({ play: u.last, seconds: null });
    u.clock.advance(NEXT_TICK_MS * NEXT_COUNTDOWN_S * 2);
    expect(u.controller.plays).toEqual([e2.request]);
    // A hide with no card changes nothing.
    const v = watch();
    v.emit('hidden');
    expect(v.player.upNext.value).toBeNull();
  });
});

describe("the player: the config's disable-playback (RELAY step 30c2b)", () => {
  const MIN = 60_000;
  const RULE: Refusal = { id: 'no-play', message: { en: 'Playback is paused.', ar: 'التشغيل متوقف.' } };
  const EVENING: ArchiveProgramme = { start: 29_000_000, end: 29_000_060, title: 'Evening News' };
  const catchupRequest = (r: LiveRow, p: ArchiveProgramme): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/u/p/60/${p.start}/${r.number + 99}.ts`, container: 'ts' }],
  });
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
  const request: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };

  /** The player with the rule in `initial` (`null`: none yet). */
  const ruled = (initial: Refusal | null = RULE) => {
    const rule = signal<Refusal | null>(initial);
    const t = setup('ltr', { refusal: rule, catchupRequest });
    const cards = (): number => {
      const zone = t.player.screen.value!.zone('card');
      return zone.kind === 'list' ? zone.count : -1;
    };
    return { ...t, rule, cards };
  };
  /** The card shows the rule, alone: one button, focused, nothing played. */
  const refusedAt = (t: ReturnType<typeof ruled>, index: number, plays = 0): void => {
    expect(t.player.refused.value).toEqual(RULE);
    expect(t.at()).toBe('player · card 0');
    expect(t.cards()).toBe(1);
    expect(t.player.playing.value).toBe(index);
    expect(t.controller.plays).toHaveLength(plays);
    expect(t.player.plays.value).toBe(plays);
  };

  it('refuses a channel before it plays: the card with one button, the info bar up, the last channel unchanged', () => {
    const t = ruled();
    t.player.show(2);
    refusedAt(t, 2);
    // Nothing played: the controller isn't even made.
    expect(t.made()).toBe(0);
    expect(t.player).toMatchObject({ open: { value: true }, target: { value: 2 }, info: { value: true } });
    expect(t.tuned).toEqual([]);
    // The bar stays up with the card.
    t.clock.advance(INFO_MS * 3);
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · card 0');
  });

  it("refuses every other way a channel opens: a zap, a number, the previous channel, catch-up, the start's last channel", async () => {
    const t = ruled();
    t.player.show(2);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    refusedAt(t, 3);
    expect(t.player.previous.value).toBe(2);
    await t.press('DIGIT_5');
    t.clock.advance(DIGITS_MS);
    t.list.finds[0]!.answer(4);
    await flush();
    refusedAt(t, 4);
    await t.press('PREV_CH');
    refusedAt(t, 3);
    t.player.close();
    // Catch-up: the bar shows the channel live, no programme.
    t.player.catchup(5, EVENING);
    refusedAt(t, 5);
    expect(t.player.archive.value).toBeNull();
    t.player.close();
    t.player.resume(row(6), 6);
    refusedAt(t, 6);
    expect(t.made()).toBe(0);
    expect(t.tuned).toEqual([]);
  });

  it("closes on its button or Back, onto the row; the track menu doesn't open over it", async () => {
    const t = ruled();
    t.player.show(2);
    // Each key on its own (with no tracks, the second key would close a menu the first had opened).
    await t.press('AUDIO');
    expect(t.player.menu.screen.value).toBeNull();
    await t.press('SUBTITLES');
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.closed).toEqual([2]);
    expect(t.player).toMatchObject({ open: { value: false }, refused: { value: null } });
    expect(t.at()).toBe('live · channels 0');
    t.player.show(3);
    await t.press('BACK');
    expect(t.closed).toEqual([2, 3]);
    expect(t.player.refused.value).toBeNull();
  });

  it('arriving while a channel plays: a waiting zap goes, the stream stops, the card shows', async () => {
    const t = ruled(null);
    t.player.show(2);
    t.controller.set('playing');
    await t.press('CH_UP');
    t.rule.value = RULE;
    expect(t.controller.stops).toBe(1);
    expect(t.player.status.value.state).toBe('idle');
    expect(t.player.refused.value).toEqual(RULE);
    expect(t.at()).toBe('player · card 0');
    expect(t.cards()).toBe(1);
    // The zap that waited goes: no play, not even a refused one (the card stays on the channel that played).
    t.clock.advance(ZAP_DELAY_MS + INFO_MS);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.player.playing.value).toBe(2);
    expect(t.player.info.value).toBe(true);
    // A newer copy of the rule shows on the card, without a second stop.
    const plain: Refusal = { id: 'no-play', message: null };
    t.rule.value = plain;
    expect(t.player.refused.value).toEqual(plain);
    expect(t.controller.stops).toBe(1);
  });

  it("arriving over a track menu opened before any stream (a row's chunk still on its way): the menu goes", async () => {
    const t = ruled(null);
    t.player.show(15);
    await t.press('AUDIO');
    expect(t.player.menu.screen.value).not.toBeNull();
    expect(t.made()).toBe(0);
    t.rule.value = RULE;
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
  });

  it('arriving over the track menu or the error card: the menu goes, the card has one button', async () => {
    const t = ruled(null);
    t.player.show(2);
    t.controller.set('playing');
    await t.press('AUDIO');
    expect(t.player.menu.screen.value).not.toBeNull();
    t.rule.value = RULE;
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    const u = ruled(null);
    u.player.show(2);
    u.controller.set('failed', NOT_FOUND);
    expect(u.cards()).toBe(2);
    await u.press('RIGHT');
    u.rule.value = RULE;
    expect(u.cards()).toBe(1);
    expect(u.at()).toBe('player · card 0');
    // OK on it closes: no "Try again".
    await u.press('OK');
    expect(u.closed).toEqual([2]);
    expect(u.controller.plays).toHaveLength(1);
  });

  it('a lift changes nothing by itself; the next play that goes through takes the card away', async () => {
    const t = ruled(null);
    t.player.show(2);
    t.controller.set('playing');
    t.rule.value = RULE;
    t.rule.value = null;
    expect(t.player.refused.value).toEqual(RULE);
    expect(t.at()).toBe('player · card 0');
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.player.refused.value).toBeNull();
    expect(t.cards()).toBe(0);
    expect(t.at()).toBe('player · actions 0');
    expect(t.controller.played()).toEqual([2, 3]);
    expect(t.player.plays.value).toBe(2);
    expect(t.tuned).toEqual(['x:s1:live:2 @2', 'x:s1:live:3 @3']);
    // The stream's own card works as before.
    t.controller.set('failed', NOT_FOUND);
    expect(t.cards()).toBe(2);
  });

  it('refuses a movie and "Resume from" before they play; its keys do nothing, Back returns to the details', async () => {
    const t = ruled();
    const back: string[] = [];
    t.player.playMovie({ item: film, request, lengthMs: 90 * MIN, fromMs: 12 * MIN, closed: () => back.push('details') });
    expect(t.player.refused.value).toEqual(RULE);
    expect(t.at()).toBe('player · card 0');
    expect(t.cards()).toBe(1);
    expect(t.controller.plays).toEqual([]);
    // Nothing played: no place is kept for it (Back keeps the one it came with, as a close before a picture does).
    expect(t.saved).toEqual([]);
    expect(t.player.movie.value).toMatchObject({ item: film });
    // The bar stays up, the focus on the card (not on the seek bar).
    t.clock.advance(INFO_MS * 2);
    expect(t.at()).toBe('player · card 0');
    await t.press('LEFT', 'PLAY_PAUSE', 'FF');
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.seeks).toEqual([]);
    expect(t.controller.plays).toEqual([]);
    await t.press('OK');
    expect(back).toEqual(['details']);
    expect(t.player.refused.value).toBeNull();
  });

  it('arriving while a movie plays: its place is kept, then the stream stops', async () => {
    const t = ruled(null);
    const back: string[] = [];
    t.player.playMovie({ item: film, request, lengthMs: 90 * MIN, closed: () => back.push('details') });
    t.controller.media = 600_000;
    t.controller.set('playing');
    t.rule.value = RULE;
    expect(t.saved).toEqual([`${film.key} @600000 /${90 * MIN}`]);
    expect(t.controller.stops).toBe(1);
    expect(t.at()).toBe('player · card 0');
    // No more saves while the card shows, and only the info bar's timer and "Still watching?"'s count (step 39c) are left (the position isn't read any more).
    expect(t.clock.pending()).toBe(2);
    t.clock.advance(60_000);
    expect(t.saved).toHaveLength(1);
    expect(t.clock.pending()).toBe(2);
    await t.press('BACK');
    expect(back).toEqual(['details']);
  });

  it("arriving at an episode's end: the next one's countdown stops, and it never plays", () => {
    const t = ruled(null);
    const show: CatalogItem = { ...row(0).item, key: 'x:s1:series:301', kind: 'series', name: 'Show', url: '' };
    const episode = (id: number, number: number): MoviePlay => {
      const item: CatalogItem = { ...show, key: `x:s1:episode:${id}`, name: `E${number}`, url: `http://panel.test/series/u/p/${id}.mkv` };
      return {
        item,
        request: { key: item.key, src: 's1', mode: 'vod', candidates: [{ url: item.url, container: 'mkv' }] },
        lengthMs: 5 * MIN,
        episode: { show, season: 1, number, title: `E${number}`, more: true },
        closed: () => undefined,
      };
    };
    const next = episode(3003, 3);
    t.player.playMovie({ ...episode(3002, 2), next: () => next });
    t.controller.set('playing');
    t.controller.set('ended');
    expect(t.player.upNext.value).toMatchObject({ seconds: NEXT_COUNTDOWN_S });
    t.rule.value = RULE;
    expect(t.player.upNext.value).toBeNull();
    expect(t.cards()).toBe(1);
    expect(t.at()).toBe('player · card 0');
    t.clock.advance(NEXT_TICK_MS * (NEXT_COUNTDOWN_S + 1));
    expect(t.controller.plays).toHaveLength(1);
  });

  it("drops what was on its way: a row's chunk read before it arrived, the resumed channel's first frame", async () => {
    const t = ruled(null);
    // Row 15's chunk isn't read yet: the rule comes (and goes) meanwhile.
    t.player.show(15);
    t.rule.value = RULE;
    t.rule.value = null;
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.plays).toEqual([]);
    expect(t.player.refused.value).toEqual(RULE);
    expect(t.player.playing.value).toBe(-1);
    // The start's last channel: the rule arrives before its first frame, and a late "playing" marks nothing.
    performance.clearMarks('lablo:resume-frame');
    const u = ruled(null);
    u.player.resume(row(6), 6);
    u.rule.value = RULE;
    u.controller.set('playing');
    expect(performance.getEntriesByName('lablo:resume-frame')).toHaveLength(0);
  });

  it('brings the info bar back with the card when it had hidden', () => {
    const t = ruled(null);
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    t.rule.value = RULE;
    expect(t.player.info.value).toBe(true);
  });

  it('follows the rule only while open, and no more once disposed', () => {
    const t = ruled(null);
    t.rule.value = RULE;
    t.rule.value = null;
    expect(t.player.refused.value).toBeNull();
    t.player.dispose();
    t.player.show(2);
    t.rule.value = RULE;
    expect(t.controller.played()).toEqual([2]);
    expect(t.controller.stops).toBe(0);
    expect(t.player.refused.value).toBeNull();
  });
});

describe("the player: the config's blocklist (RELAY step 30c3b)", () => {
  const MIN = 60_000;
  const BLOCKED: PlaybackFailure = { category: 'blocked', code: 'CFG-BLOCKLIST', detail: 'BLOCKLIST', account: null };
  const RULE: Refusal = { id: 'no-play', message: null };
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
  const request: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };

  const listed = () => {
    const answers = signal(0);
    const rule = signal<Refusal | null>(null);
    const t = setup('ltr', { blocklist: answers, refusal: rule });
    const cards = (): number => {
      const zone = t.player.screen.value!.zone('card');
      return zone.kind === 'list' ? zone.count : -1;
    };
    return { ...t, answers, rule, cards };
  };

  it('has an id no rule can have', () => {
    expect(BLOCKLIST_REFUSAL).toEqual({ id: 'BLOCKLIST', message: null });
    expect(/^[a-z0-9-]+$/.test(BLOCKLIST_REFUSAL.id)).toBe(false);
  });

  it("turns the controller's blocked failure into the refusal card: one button, the stream stopped, the info bar up", async () => {
    const t = listed();
    t.player.show(2);
    t.controller.set('failed', BLOCKED);
    expect(t.player.refused.value).toBe(BLOCKLIST_REFUSAL);
    expect(t.at()).toBe('player · card 0');
    expect(t.cards()).toBe(1);
    expect(t.controller.stops).toBe(1);
    expect(t.player.status.value.state).toBe('idle');
    // Unlike disable-playback, the play was asked: it counts, and it is the last channel.
    expect(t.player.plays.value).toBe(1);
    expect(t.tuned).toEqual(['x:s1:live:2 @2']);
    t.clock.advance(INFO_MS * 3);
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · card 0');
    // Its button closes onto the row.
    await t.press('OK');
    expect(t.closed).toEqual([2]);
    expect(t.player).toMatchObject({ open: { value: false }, refused: { value: null } });
  });

  it('a zap after the card: a channel that plays takes the card away; a blocked one brings it back', async () => {
    const t = listed();
    t.player.show(2);
    t.controller.set('failed', BLOCKED);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.player.refused.value).toBeNull();
    expect(t.cards()).toBe(0);
    expect(t.at()).toBe('player · actions 0');
    expect(t.controller.played()).toEqual([2, 3]);
    t.controller.set('playing');
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    t.controller.set('failed', BLOCKED);
    expect(t.player.refused.value).toBe(BLOCKLIST_REFUSAL);
    expect(t.at()).toBe('player · card 0');
    expect(t.controller.stops).toBe(2);
  });

  it('takes the track menu away, and keeps the error card for any other failure', async () => {
    const t = listed();
    t.player.show(2);
    t.controller.set('playing');
    await t.press('AUDIO');
    expect(t.player.menu.screen.value).not.toBeNull();
    t.controller.set('failed', BLOCKED);
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    const u = listed();
    u.player.show(2);
    u.controller.set('failed', NOT_FOUND);
    expect(u.player.refused.value).toBeNull();
    expect(u.cards()).toBe(2);
    expect(u.controller.stops).toBe(0);
  });

  it("a movie: its place is kept once, the card's Back returns to the details", async () => {
    const t = listed();
    const back: string[] = [];
    t.player.playMovie({ item: film, request, lengthMs: 90 * MIN, closed: () => back.push('details') });
    t.controller.media = 600_000;
    t.controller.set('playing');
    t.clock.advance(POSITION_MS);
    t.controller.set('failed', BLOCKED);
    expect(t.saved).toEqual([`${film.key} @600000 /${90 * MIN}`]);
    expect(t.player.refused.value).toBe(BLOCKLIST_REFUSAL);
    expect(t.cards()).toBe(1);
    expect(t.at()).toBe('player · card 0');
    // Its seek keys do nothing under the card.
    await t.press('LEFT', 'PLAY_PAUSE');
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.seeks).toEqual([]);
    expect(t.controller.plays).toHaveLength(1);
    await t.press('OK');
    expect(back).toEqual(['details']);
  });

  it("a disable-playback rule arriving over the blocklist's card takes its place, with no second stop", () => {
    const t = listed();
    t.player.show(2);
    t.controller.set('failed', BLOCKED);
    t.rule.value = RULE;
    expect(t.player.refused.value).toEqual(RULE);
    expect(t.controller.stops).toBe(1);
    expect(t.cards()).toBe(1);
  });

  it('a blocked failure after the player closed changes nothing', () => {
    const t = listed();
    t.player.show(2);
    t.player.close();
    t.controller.set('failed', BLOCKED);
    expect(t.player).toMatchObject({ open: { value: false }, refused: { value: null } });
    expect(t.controller.stops).toBe(1);
    expect(t.closed).toEqual([2]);
  });

  it('asks the controller again at each config answer while open with a controller, not once closed, and no more once disposed', () => {
    const t = listed();
    t.answers.value = 1;
    expect(t.controller.checks).toBe(0);
    t.player.show(2);
    t.answers.value = 2;
    expect(t.controller.checks).toBe(1);
    t.player.close();
    t.answers.value = 3;
    expect(t.controller.checks).toBe(1);
    // Open on a row whose chunk is still on its way: no controller yet, nothing to ask.
    const u = listed();
    u.player.show(15);
    u.answers.value = 1;
    expect(u.made()).toBe(0);
    expect(u.controller.checks).toBe(0);
    // Disposed: no more, even open again.
    t.player.dispose();
    t.player.show(2);
    t.answers.value = 4;
    expect(t.controller.checks).toBe(1);
  });

  it("asks again about the live list's box's stream too, its preview or one Back kept (RELAY step 91: OK took a blocked preview over)", async () => {
    const box: Rect = { x: 1184, y: 134, width: 640, height: 360 };
    const answers = signal(0);
    const t = setup('ltr', { blocklist: answers, keep: () => box });
    // A preview, opening then playing: asked at each answer.
    t.player.preview(2, box);
    answers.value = 1;
    expect(t.controller.checks).toBe(1);
    t.controller.set('playing');
    answers.value = 2;
    expect(t.controller.checks).toBe(2);
    // Ended: nothing in the box, nothing asked.
    t.player.endPreview();
    answers.value = 3;
    expect(t.controller.checks).toBe(2);
    // Back from a channel keeps its stream in the box: asked about too.
    t.player.show(3);
    t.controller.set('playing');
    // The first Back hides the bar over the picture (step 96n1).
    await t.key('BACK');
    await t.key('BACK');
    expect(t.player).toMatchObject({ open: { value: false }, previewing: { value: 3 } });
    answers.value = 4;
    expect(t.controller.checks).toBe(3);
    // A preview whose row's chunk is still on its way: no stream yet, nothing asked.
    t.player.endPreview();
    t.player.preview(15, box);
    answers.value = 5;
    expect(t.controller.checks).toBe(3);
  });
});

describe("the info bar's favourites (RELAY step 35c)", () => {
  const host = () => {
    const edits: ProfileEdit[] = [];
    const favourites: NonNullable<PlayerOptions['favourites']> = {
      edit: (edit) => {
        edits.push(edit);
        return Promise.resolve(true);
      },
      lists: signal<readonly FavouriteList[]>([]),
      changed: () => Promise.resolve(),
      platform: { textKey: () => null, onSoftKeyboard: () => () => undefined },
      now: () => 5,
    };
    return { edits, favourites };
  };

  it("is a channel's last button: OK opens the panel for the bar's channel, the bar hides, and comes back when it closes", async () => {
    const { favourites } = host();
    const t = setup('ltr', { favourites });
    expect(CHANNEL_ACTIONS[FAVOURITE_ACTION]).toBe('favourite');
    expect(CHANNEL_ACTIONS.length).toBe(ACTIONS);
    expect(MOVIE_ACTIONS).not.toContain('favourite');
    t.player.show(2);
    t.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await t.press('OK');
    expect(t.at()).toBe('favourites · lists 0');
    expect(t.player.favourites!.item.value?.key).toBe('x:s1:live:2');
    expect(t.player.info.value).toBe(false);
    await t.press('BACK');
    expect(t.at()).toBe(`player · actions ${FAVOURITE_ACTION}`);
    expect(t.player.info.value).toBe(true);
    expect(t.player.open.value).toBe(true);
  });

  it('opens over no card, and closes with the player, on STOP, and when a card shows', async () => {
    const { favourites } = host();
    const t = setup('ltr', { favourites });
    t.player.show(2);
    t.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await t.press('OK');
    t.player.close();
    expect(t.player.favourites!.screen.value).toBeNull();
    expect(t.nav.snapshot().depth).toBe(1);
    t.player.show(3);
    t.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await t.press('OK');
    t.controller.set('failed', NOT_FOUND);
    await flush();
    expect(t.player.favourites!.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    // Over the card: nothing opens.
    t.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await t.press('OK');
    expect(t.player.favourites!.screen.value).toBeNull();
    t.player.close();
    t.player.show(4);
    t.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await t.press('OK');
    await t.press('STOP');
    expect(t.player.open.value).toBe(false);
    expect(t.player.favourites!.screen.value).toBeNull();
    expect(t.nav.snapshot().depth).toBe(1);
    t.player.dispose();
  });

  it("does nothing without the app's side, or before the bar's row is in", async () => {
    const t = setup();
    expect(t.player.favourites).toBeNull();
    t.player.show(2);
    t.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await t.press('OK');
    expect(t.at()).toBe(`player · actions ${FAVOURITE_ACTION}`);
    const { favourites } = host();
    const u = setup('ltr', { favourites });
    u.list.loaded.delete(7);
    u.player.show(7);
    u.player.screen.value!.focus('actions', FAVOURITE_ACTION);
    await u.press('OK');
    expect(u.player.favourites!.screen.value).toBeNull();
  });
});

describe('the player: a channel of a hidden group (RELAY step 35d)', () => {
  /** A channel the list on show doesn't hold: the search found it in a group the user hid. */
  const HIDDEN: LiveRow = { item: { ...row(4).item, key: 'x:s1:live:hidden', name: 'Hidden 1', url: 'http://panel.test/live/u/p/700.ts' }, number: 704 };

  it('plays it pinned at the row given, as the last channel, and zaps on through the list from there', async () => {
    const t = setup();
    t.player.over(HIDDEN, 4);
    expect(t.at()).toBe('player · actions 1');
    expect(t.controller.plays).toEqual([liveRequest(HIDDEN)]);
    expect([t.player.target.value, t.player.playing.value]).toEqual([4, 4]);
    expect(t.player.row(4)).toBe(HIDDEN);
    // Unlike the start's: it is the last channel now, and the list isn't asked where it is.
    expect(t.tuned).toEqual(['x:s1:live:hidden @4']);
    expect(t.list.locates).toEqual([]);
    // Another call while it shows changes nothing.
    t.player.over(row(2), 2);
    t.player.resume(row(2), 2);
    expect(t.controller.plays).toHaveLength(1);
    // CH+ zaps to the list's next row; the list's own row 4 shows from then on.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.player.playing.value).toBe(5);
    expect(t.player.row(4)).toEqual(row(4));
    expect(t.tuned).toEqual(['x:s1:live:hidden @4', 'x:s1:live:5 @5']);
    // Back: the list's focus on the row the channel played at last.
    await t.press('BACK');
    expect(t.closed).toEqual([5]);
  });
});

describe("the info bar's pencil (RELAY step 36c)", () => {
  /** settings.js's "Edit channel" as main gives it: what it was opened for, and how often it was closed. */
  const host = () => {
    const opened: { key: ContentKey; closed: () => void; stop: () => void; streamInfo: () => void; sleep: SleepControl }[] = [];
    let closes = 0;
    const editChannel: NonNullable<PlayerOptions['editChannel']> = {
      open: (item, closed, stop, streamInfo, sleep) => opened.push({ key: item.key, closed, stop, streamInfo, sleep }),
      close: () => {
        closes += 1;
      },
    };
    return { opened, editChannel, closes: () => closes };
  };

  it("is a channel's last button, after the star: OK opens the menu for the bar's channel, the bar hides, and comes back when it closes", async () => {
    const h = host();
    const t = setup('ltr', { editChannel: h.editChannel });
    expect(CHANNEL_ACTIONS[EDIT_ACTION]).toBe('edit');
    expect(EDIT_ACTION).toBe(FAVOURITE_ACTION + 1);
    expect(CHANNEL_ACTIONS.length).toBe(ACTIONS);
    // Five since step 96n2 (W3): "Stream info" is the Edit panel's; a movie keeps it on its bar.
    expect(CHANNEL_ACTIONS).toEqual(['previous', 'tracks', 'picture', 'favourite', 'edit']);
    // A movie's "Sleep timer" last since step 96n3 (W5).
    expect(MOVIE_ACTIONS).toEqual(['tracks', 'stats', 'picture', 'sleep']);
    expect(MOVIE_ACTIONS[MOVIE_STATS_ACTION]).toBe('stats');
    expect(MOVIE_ACTIONS[MOVIE_SLEEP_ACTION]).toBe('sleep');
    expect(MOVIE_ACTIONS).not.toContain('edit');
    t.player.show(2);
    t.player.screen.value!.focus('actions', EDIT_ACTION);
    await t.press('OK');
    expect(h.opened.map((o) => o.key)).toEqual(['x:s1:live:2']);
    expect(t.player.info.value).toBe(false);
    h.opened[0]!.closed();
    expect(t.player.info.value).toBe(true);
    expect(t.player.open.value).toBe(true);
    // Its "Stream info" row turns the player's panel on and off (step 96n2).
    h.opened[0]!.streamInfo();
    expect(t.player.streamInfo.shown.value).toBe(true);
    h.opened[0]!.streamInfo();
    expect(t.player.streamInfo.shown.value).toBe(false);
    // Its "Sleep timer" row reads the player's timer and steps it (step 96n3): Off, 30, 60 … 120, Off.
    expect(h.opened[0]!.sleep.timer).toBe(t.player.sleep);
    expect(t.player.sleep.value).toBeNull();
    h.opened[0]!.sleep.step();
    expect(t.player.sleep.value).toMatchObject({ minutes: 30 });
    for (let i = 0; i < 3; i += 1) h.opened[0]!.sleep.step();
    expect(t.player.sleep.value).toMatchObject({ minutes: 120 });
    h.opened[0]!.sleep.step();
    expect(t.player.sleep.value).toBeNull();
    // STOP in it: the player closes.
    h.opened[0]!.stop();
    expect(t.player.open.value).toBe(false);
    // Closed, the menu's `closed` shows no bar.
    h.opened[0]!.closed();
    expect(t.player.info.value).toBe(false);
  });

  it('is not on a kids viewer’s bar (RELAY step 81e2): the star is the last of four', async () => {
    const h = host();
    const t = setup('ltr', { editChannel: h.editChannel, kids: true });
    t.player.show(2);
    expect(t.player.actions.value).toEqual(['previous', 'tracks', 'picture', 'favourite']);
    expect((t.player.screen.value!.zone('actions') as { count: number }).count).toBe(ACTIONS - 1);
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe('player · actions 3');
    expect(h.opened).toEqual([]);
    // An adult's bar (`kids` false) keeps the pencil.
    t.player.close();
    const adult = setup('ltr', { editChannel: h.editChannel, kids: false });
    adult.player.show(2);
    expect(adult.player.actions.value).toBe(CHANNEL_ACTIONS);
  });

  it('closes the menu with the player, and when a card or the config’s refusal shows; opens over no card', async () => {
    const h = host();
    const refusal = signal<Refusal | null>(null);
    const t = setup('ltr', { editChannel: h.editChannel, refusal });
    t.player.show(2);
    t.player.close();
    expect(h.closes()).toBe(1);
    t.player.show(3);
    t.controller.set('failed', NOT_FOUND);
    await flush();
    expect(h.closes()).toBe(2);
    t.player.screen.value!.focus('actions', EDIT_ACTION);
    await t.press('OK');
    expect(h.opened).toEqual([]);
    t.player.close();
    t.player.show(4);
    const before = h.closes();
    refusal.value = { id: 'r1', message: null };
    await flush();
    // (The refusal and the stopped stream's state each close the menus.)
    expect(h.closes()).toBeGreaterThan(before);
    t.player.dispose();
  });

  it("does nothing without the app's side, or before the bar's row is in", async () => {
    const t = setup();
    t.player.show(2);
    t.player.screen.value!.focus('actions', EDIT_ACTION);
    await t.press('OK');
    expect(t.at()).toBe(`player · actions ${EDIT_ACTION}`);
    expect(t.player.info.value).toBe(true);
    const h = host();
    const u = setup('ltr', { editChannel: h.editChannel });
    u.list.loaded.delete(7);
    u.player.show(7);
    u.player.screen.value!.focus('actions', EDIT_ACTION);
    await u.press('OK');
    expect(h.opened).toEqual([]);
  });
});

describe('"Help" on the error card (RELAY step 96r2, L4)', () => {
  const OFFLINE: PlaybackFailure = { category: 'internet', code: 'NET-OFFLINE', detail: 'X', account: null };
  /** settings.js's Help as main gives it: the topics opened, their STOP, and how often it was closed. */
  const host = () => {
    const opened: { topic: string; stop: () => void }[] = [];
    let closes = 0;
    const help: NonNullable<PlayerOptions['help']> = {
      open: (topic, stop) => opened.push({ topic, stop }),
      close: () => {
        closes += 1;
      },
    };
    return { opened, help, closes: () => closes };
  };
  const cards = (t: ReturnType<typeof setup>): number => (t.player.screen.value!.zone('card') as { count: number }).count;

  it('is its third button, the focus on "Try again": OK opens the codes, or "A channel doesn\'t play" with no internet; STOP there closes the player', async () => {
    const h = host();
    const t = setup('ltr', { help: h.help });
    expect(t.player.helps).toBe(true);
    t.player.show(2);
    expect(cards(t)).toBe(0);
    t.controller.set('failed', NOT_FOUND);
    expect([cards(t), t.at()]).toEqual([3, 'player · card 0']);
    const before = t.controller.played().length;
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect(h.opened.map((o) => o.topic)).toEqual(['codes']);
    expect([t.at(), t.player.open.value, t.controller.played().length]).toEqual(['player · card 2', true, before]);
    // The failure told again (its account read) leaves the page open.
    const closes = h.closes();
    t.controller.set('failed', { ...NOT_FOUND, detail: 'again' });
    expect(h.closes()).toBe(closes);
    // "Try again" goes on as before, and the card going closes the page.
    t.player.screen.value!.focus('card', 0);
    await t.press('OK');
    expect(t.controller.played()).toHaveLength(before + 1);
    t.controller.set('playing');
    expect([cards(t), h.closes() > closes]).toEqual([0, true]);
    t.controller.set('failed', OFFLINE);
    t.player.screen.value!.focus('card', 2);
    await t.press('OK');
    expect(h.opened.map((o) => o.topic)).toEqual(['codes', 'play']);
    h.opened[1]!.stop();
    expect(t.player.open.value).toBe(false);
  });

  it("is on a movie's error card, not on its end's, and not where playback is turned off, which closes the page", async () => {
    const h = host();
    const refusal = signal<Refusal | null>(null);
    const t = setup('ltr', { help: h.help, refusal });
    t.player.show(2);
    t.controller.set('failed', NOT_FOUND);
    expect(cards(t)).toBe(3);
    const closes = h.closes();
    refusal.value = { id: 'r1', message: null };
    expect([cards(t), h.closes() > closes]).toEqual([1, true]);
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect([h.opened.length, t.player.open.value]).toEqual([0, false]);
    refusal.value = null;
    const MOVIE: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    t.player.playMovie({ item: MOVIE, request: { key: MOVIE.key, src: 's1', mode: 'vod', candidates: [{ url: MOVIE.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    t.controller.set('failed', NOT_FOUND);
    expect(cards(t)).toBe(3);
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect([h.opened.map((o) => o.topic), t.player.open.value]).toEqual([['codes'], true]);
    t.controller.set('playing');
    t.controller.set('ended');
    expect(cards(t)).toBe(1);
  });

  it('closes with the player, before its screen goes (the page is on top of it)', () => {
    const open: boolean[] = [];
    const t = setup('ltr', { help: { open: () => undefined, close: () => open.push(t.player.open.value) } });
    t.player.show(2);
    t.controller.set('failed', NOT_FOUND);
    open.length = 0;
    t.player.close();
    expect(open[0]).toBe(true);
  });

  it("is not on a kids viewer's card, nor without the app's side", async () => {
    const h = host();
    const kids = setup('ltr', { help: h.help, kids: true });
    const none = setup();
    for (const t of [kids, none]) {
      expect(t.player.helps).toBe(false);
      t.player.show(2);
      t.controller.set('failed', NOT_FOUND);
      expect(cards(t)).toBe(2);
      await t.press('RIGHT', 'RIGHT');
      expect(t.at()).toBe('player · card 1');
    }
    expect(h.opened).toEqual([]);
  });
});

describe('the pinned channel (RELAY step 36c)', () => {
  it('goes with the player: the row it was pinned at plays its own channel next time', async () => {
    const t = setup();
    const hidden: LiveRow = { item: { ...row(9).item, key: 'x:s1:live:hidden', name: 'Hidden' }, number: 90 };
    t.player.over(hidden, 3);
    expect(t.player.row(3)).toBe(hidden);
    t.player.close();
    expect(t.player.row(3)).toEqual(row(3));
    t.player.show(3);
    await flush();
    expect(t.controller.plays[t.controller.plays.length - 1]).toEqual(liveRequest(row(3)));
    expect(t.player.row(3)).toEqual(row(3));
  });

  it("draws again when the list's row takes over from the pinned one (an edit's re-read: the new name at once)", async () => {
    const t = setup();
    t.player.show(2);
    await flush();
    let draws = 0;
    let shown: LiveRow | null = null;
    const stop = effect(() => {
      shown = t.player.row(t.player.target.value);
      draws += 1;
    });
    t.player.listChanging();
    t.list.loaded.clear();
    // Found at the same row: the target doesn't change, only the row's source.
    t.list.locates[0]!.answer(2);
    await flush();
    const before = draws;
    for (const read of t.list.loads.splice(0)) read.resolve();
    await flush();
    expect(draws).toBeGreaterThan(before);
    expect(shown).toEqual(row(2));
    expect(t.player.row(2)).not.toBe(null);
    stop();
  });
});

describe('the player: a radio channel (RELAY step 37b)', () => {
  const LOGO = 'http://panel.test/logos/radio-1.png';
  /** Row 3 as a radio channel. */
  const RADIO: LiveRow = { item: { ...row(3).item, key: 'x:s1:live:radio', name: 'Radio 1', url: 'http://panel.test/live/u/p/800.ts', radio: true, logo: LOGO }, number: 4 };

  it('plays it saying its stream has no picture; the next channel, not radio, says nothing', async () => {
    const t = setup();
    t.player.over(RADIO, 3);
    expect(t.controller.plays).toEqual([liveRequest(RADIO)]);
    expect(t.controller.plays[0]!.hints).toEqual({ audioOnly: true });
    expect(t.controller.plays[0]!.candidates.map((c) => c.url)).toEqual(['http://panel.test/live/u/p/800.ts', 'http://panel.test/live/u/p/800.m3u8']);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.plays[1]).toEqual(liveRequest(row(4)));
    expect(Object.keys(t.controller.plays[1]!)).not.toContain('hints');
  });

  it("keeps the radio card's logo that failed to load, the last one", () => {
    const t = setup();
    expect(t.player.failedLogo.value).toBeNull();
    t.player.logoFailed(LOGO);
    expect(t.player.failedLogo.value).toBe(LOGO);
    t.player.logoFailed('http://panel.test/logos/radio-2.png');
    expect(t.player.failedLogo.value).toBe('http://panel.test/logos/radio-2.png');
  });

  it('shows the radio card while the radio plays, its logo until it fails, and through a zap that waits', async () => {
    const t = setup();
    t.player.over(RADIO, 3);
    // "Connecting" has the middle.
    expect(t.player.radio()).toBeNull();
    t.controller.set('playing');
    expect(t.player.radio()).toEqual({ name: 'Radio 1', logo: LOGO });
    t.controller.set('paused');
    expect(t.player.radio()).toEqual({ name: 'Radio 1', logo: LOGO });
    t.controller.set('playing');
    t.player.logoFailed(LOGO);
    expect(t.player.radio()).toEqual({ name: 'Radio 1', logo: null });
    // CH+: the zap waits, the radio still plays, and its card stays (the bar shows the next channel).
    await t.press('CH_UP');
    expect([t.player.target.value, t.player.playing.value]).toEqual([4, 3]);
    expect(t.player.radio()).toEqual({ name: 'Radio 1', logo: null });
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    // Row 4 opens, then plays: it has a picture.
    expect(t.player.playing.value).toBe(4);
    expect(t.player.radio()).toBeNull();
    t.controller.set('playing');
    expect(t.player.radio()).toBeNull();
  });

  it("shows none over a movie, though the last channel's row is still the one that played", () => {
    const t = setup();
    t.list.radioAt = 3;
    t.player.show(3);
    t.controller.set('playing');
    expect(t.player.radio()).toEqual({ name: 'Channel 3', logo: null });
    t.player.close();
    expect(t.player.radio()).toBeNull();
    const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    t.player.playMovie({ item: film, request: { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    t.controller.set('playing');
    expect(t.player.playing.value).toBe(3);
    expect(t.player.radio()).toBeNull();
  });
});

describe('the player: the clock over the video and the Guide key (RELAY step 39a)', () => {
  it('starts with the clock off, or as the app kept it, and tells the app each change once', () => {
    const t = setup();
    expect(t.player.watchClock.value).toBe(false);
    t.player.setWatchClock(false);
    t.player.setWatchClock(true);
    t.player.setWatchClock(true);
    expect(t.player.watchClock.value).toBe(true);
    t.player.setWatchClock(false);
    expect(t.watchClocked).toEqual([true, false]);
    const kept = setup('ltr', { watchClock: true });
    expect(kept.player.watchClock.value).toBe(true);
    expect(kept.watchClocked).toEqual([]);
  });

  it('closes on a channel as Back does, then hands the row to what the app gave for the screen under it', async () => {
    const asked: string[] = [];
    /** Each row the app was handed, with the rows Back's `closed` had been told by then. */
    const opened: string[] = [];
    const t = setup('ltr', {
      toGuide: (under) => {
        asked.push(under);
        return under === 'live' ? (index) => opened.push(`${index} after ${t.closed.join(',')}`) : null;
      },
    });
    t.player.show(2);
    t.controller.set('playing');
    // The bar's focus and a number being typed change nothing.
    await t.press('RIGHT', 'DIGIT_1');
    await t.press('GUIDE');
    expect(asked).toEqual(['live']);
    // Closed first (the list on the row), then the app's: the guide opens over the list's row.
    expect(t.closed).toEqual([2]);
    expect(opened).toEqual(['2 after 2']);
    expect(t.player.open.value).toBe(false);
    expect(t.player.entry.value).toBeNull();
    expect(t.nav.snapshot().depth).toBe(1);
    expect(t.chrome).toEqual([true, false]);
    // The number typed is dropped with the player: nothing opens later.
    t.clock.advance(5000);
    await flush();
    expect(t.controller.plays).toHaveLength(1);
    // A zap that waits: the channel that plays is the one the list and the guide go to, as Back.
    t.player.show(4);
    t.controller.set('playing');
    await t.press('CH_UP');
    expect([t.player.target.value, t.player.playing.value]).toEqual([5, 4]);
    await t.press('GUIDE');
    expect(t.closed).toEqual([2, 4]);
    expect(opened).toEqual(['2 after 2', '4 after 2,4']);
  });

  it('does nothing where the app says the key has no use, in a movie, or without the app', async () => {
    const asked: string[] = [];
    const t = setup('ltr', {
      toGuide: (under) => {
        asked.push(under);
        return null;
      },
    });
    t.nav.push({ id: 'home', zones: [{ kind: 'list', id: 'shelf', axis: 'vertical', count: 1 }] });
    t.player.show(1);
    // The player takes the key, so no screen under it sees it.
    expect(t.nav.handle('GUIDE')).toBe('screen');
    await flush();
    expect(asked).toEqual(['home']);
    expect(t.player.open.value).toBe(true);
    expect(t.closed).toEqual([]);
    t.player.close();
    // A movie: the app isn't asked.
    const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    t.player.playMovie({ item: film, request: { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    expect(t.nav.handle('GUIDE')).toBe('screen');
    await flush();
    expect(asked).toEqual(['home']);
    expect(t.player.movie.value).not.toBeNull();
    // No `toGuide`: the key is taken and nothing happens.
    const bare = setup();
    bare.player.show(0);
    expect(bare.nav.handle('GUIDE')).toBe('screen');
    await flush();
    expect(bare.player.open.value).toBe(true);
    expect(bare.closed).toEqual([]);
  });

  it('takes the colour keys on a channel (RELAY step 39b): red the star, green the Guide key, yellow the previous channel', async () => {
    const opened: number[] = [];
    const favourites: NonNullable<PlayerOptions['favourites']> = {
      edit: () => Promise.resolve(true),
      lists: signal<readonly FavouriteList[]>([]),
      changed: () => Promise.resolve(),
      platform: { textKey: () => null, onSoftKeyboard: () => () => undefined },
      now: () => 5,
    };
    const t = setup('ltr', { favourites, toGuide: () => (index) => opened.push(index) });
    t.player.show(1);
    // Yellow: as PRE-CH, nothing before the first channel; then back and forth.
    await t.press('YELLOW');
    expect(t.controller.played()).toEqual([1]);
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    await t.press('YELLOW');
    expect(t.controller.played()).toEqual([1, 2, 1]);
    // Red: the favourites panel for the channel on the bar, with the bar hidden.
    t.controller.set('playing');
    await t.press('RED');
    expect(t.at()).toBe('favourites · lists 0');
    expect(t.player.favourites!.item.value?.key).toBe('x:s1:live:1');
    expect(t.player.info.value).toBe(false);
    await t.press('BACK');
    expect(t.at()).toBe('player · actions 1');
    // Red with the error card up: nothing (as the star, which the card hides).
    t.controller.set('failed', NOT_FOUND);
    await flush();
    expect(t.nav.handle('RED')).toBe('screen');
    expect(t.player.favourites!.screen.value).toBeNull();
    // Green: the Guide key, the player closed onto the row first.
    await t.press('GREEN');
    expect(t.closed).toEqual([1]);
    expect(opened).toEqual([1]);
    // Blue: nothing in the player.
    t.player.show(3);
    expect(t.nav.handle('BLUE')).toBe('ignored');
    expect(t.player.open.value).toBe(true);
  });

  it('takes the colour keys in a movie and does nothing with them (RELAY step 39b)', async () => {
    const asked: string[] = [];
    const favourites: NonNullable<PlayerOptions['favourites']> = {
      edit: () => Promise.resolve(true),
      lists: signal<readonly FavouriteList[]>([]),
      changed: () => Promise.resolve(),
      platform: { textKey: () => null, onSoftKeyboard: () => () => undefined },
      now: () => 5,
    };
    const t = setup('ltr', {
      favourites,
      toGuide: (under) => {
        asked.push(under);
        return () => undefined;
      },
    });
    t.player.show(1);
    t.player.close();
    const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    t.player.playMovie({ item: film, request: { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    t.controller.set('playing');
    for (const key of ['RED', 'GREEN', 'YELLOW'] as const) expect(t.nav.handle(key)).toBe('screen');
    await flush();
    expect(asked).toEqual([]);
    expect(t.player.favourites!.screen.value).toBeNull();
    expect(t.player.movie.value).not.toBeNull();
    // The channel, then the movie: yellow played no previous channel.
    expect(t.controller.plays.map((p) => p.key)).toEqual(['x:s1:live:1', film.key]);
  });

  it('reads the screen under the player at each opening', async () => {
    const asked: string[] = [];
    const t = setup('ltr', {
      toGuide: (under) => {
        asked.push(under);
        return () => undefined;
      },
    });
    t.player.show(0);
    await t.press('GUIDE');
    t.nav.push({ id: 'guide', zones: [{ kind: 'list', id: 'grid', axis: 'vertical', count: 1 }] });
    t.player.show(1);
    await t.press('GUIDE');
    expect(asked).toEqual(['live', 'guide']);
    expect(t.nav.top.id).toBe('guide');
  });

  it("tells the app when the focus rests on a bar button with a colour key's mark (step 96o3, W2: the key strip's tip)", async () => {
    const marked = vi.fn();
    const t = setup('ltr', { colourKeyFocused: marked });
    t.player.show(1);
    t.controller.set('playing');
    // The play's bar on its second button: "Previous channel" is dim with no channel before.
    expect(t.at()).toBe('player · actions 1');
    expect(t.player.info.value).toBe(true);
    expect(marked).not.toHaveBeenCalled();
    // The dim "Previous channel" (yellow) tells nothing; "Picture" neither; "Favourites" (red) does.
    await t.press('LEFT');
    expect(t.at()).toBe('player · actions 0');
    await t.press('RIGHT', 'RIGHT');
    expect(t.at()).toBe('player · actions 2');
    expect(marked).not.toHaveBeenCalled();
    await t.press('RIGHT');
    expect(t.at()).toBe('player · actions 3');
    expect(marked).toHaveBeenCalledTimes(1);
    // Onto "Edit" and back: each landing tells (main's tip shows once).
    await t.press('RIGHT', 'LEFT');
    expect(marked).toHaveBeenCalledTimes(2);
    // The bar hidden: nothing, whatever the focus.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    expect(marked).toHaveBeenCalledTimes(2);
    // A channel before: "Previous channel" works, and the focus on it tells.
    await t.press('CH_UP');
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    t.controller.set('playing');
    const before = marked.mock.calls.length;
    await t.press('LEFT', 'LEFT', 'LEFT');
    expect(t.at()).toBe('player · actions 0');
    expect(t.player.previous.value).toBe(1);
    expect(marked.mock.calls.length).toBeGreaterThan(before);
    // The bar showing again over a focus on it tells too (OK with the bar hidden).
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    const hidden = marked.mock.calls.length;
    await t.press('OK');
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · actions 0');
    expect(marked).toHaveBeenCalledTimes(hidden + 1);
  });
});

describe('the player: "Still watching?" and the sleep timer (RELAY step 39c)', () => {
  const HOUR = 3_600_000;
  const MINUTE = 60_000;
  /** The wall clock at the test's start: the sleep timer is kept on it. */
  const WALL = Date.UTC(2026, 10, 24, 18, 0, 0);
  const cardCount = (t: ReturnType<typeof setup>): number => {
    const zone = t.player.screen.value!.zone('card');
    return zone.kind === 'list' ? zone.count : -1;
  };
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
  const filmRequest: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };

  it('asks after four hours with no key: its two buttons take the card\'s zone, "Keep watching" focused, the info bar gone', () => {
    const t = setup();
    expect(t.player.stillHours.value).toBe(4);
    expect(t.player.still.value).toBeNull();
    t.player.show(2);
    t.controller.set('playing');
    expect(t.player.info.value).toBe(true);
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    expect(cardCount(t)).toBe(0);
    t.clock.advance(1);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: PROMPT_SECONDS });
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(2);
    expect(t.player.info.value).toBe(false);
    // The stream plays on under it.
    expect(t.controller.stops).toBe(0);
    expect(t.player.open.value).toBe(true);
  });

  it('counts from the last key the remote sent, whatever screen took it', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR - 1);
    await t.key('INFO');
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    // A key in the menu over the player counts too.
    await t.key('AUDIO');
    expect(t.nav.top.id).not.toBe('player');
    t.clock.advance(HOUR);
    await t.key('DOWN');
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).not.toBeNull();
    // A key with the player closed starts nothing.
    const closed = setup();
    closed.player.activity();
    expect(closed.clock.pending()).toBe(0);
  });

  it('makes room as a card does: the menu over the player, a number being typed and a seek that waits go', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    await t.key('AUDIO');
    expect(t.player.menu.screen.value).not.toBeNull();
    t.clock.advance(4 * HOUR);
    expect(t.player.menu.screen.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    // The closing menu asked for the bar: it stays hidden under the prompt.
    expect(t.player.info.value).toBe(false);
    t.clock.advance(INFO_MS);
    expect(t.at()).toBe('player · card 0');
    // A number whose channel is being looked for: dropped, and its late answer plays nothing.
    const typed = setup();
    typed.player.show(2);
    typed.controller.set('playing');
    await typed.key('DIGIT_7');
    typed.clock.advance(DIGITS_MS);
    expect(typed.player.entry.value).toEqual({ digits: '7', phase: 'finding' });
    typed.clock.advance(4 * HOUR);
    expect(typed.player.still.value).not.toBeNull();
    expect(typed.player.entry.value).toBeNull();
    typed.list.finds[0]!.answer(6);
    await flush();
    expect(typed.controller.played()).toEqual([2]);
    expect(typed.player.info.value).toBe(false);
  });

  it('a seek that waits is dropped, and the bar\'s own timer no longer takes the focus to the seek bar', async () => {
    const EVENING: ArchiveProgramme = { start: 29_000_000, end: 29_000_060, title: 'Evening News' };
    const catchupRequest = (r: LiveRow, p: ArchiveProgramme): PlayRequest => ({ key: r.item.key, src: r.item.src, mode: 'catchup', candidates: [{ url: `http://panel.test/timeshift/u/p/60/${p.start}/${r.number + 99}.ts`, container: 'ts' }] });
    const t = setup('ltr', { catchupRequest, wallAt: EVENING.end * MINUTE + HOUR, stillHours: null });
    t.player.catchup(4, EVENING);
    t.controller.set('playing');
    t.player.setSleep(30);
    t.clock.advance(30 * MINUTE - 100);
    // A seek key: the bar shows, and the seek waits for the keys to rest.
    await t.key('RIGHT');
    expect(t.player.position.value!.seeking).toBe(true);
    expect(t.player.info.value).toBe(true);
    t.clock.advance(100);
    expect(t.player.still.value).toEqual({ reason: 'sleep', seconds: PROMPT_SECONDS });
    expect(t.at()).toBe('player · card 0');
    expect(t.player.info.value).toBe(false);
    // Neither the seek nor the bar's timer does anything under the prompt.
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.plays).toHaveLength(1);
    expect(t.controller.seeks).toEqual([]);
    t.clock.advance(INFO_MS);
    expect(t.at()).toBe('player · card 0');
    await t.key('OK');
    expect(t.at()).toBe('player · seek 0');
  });

  it('a menu of settings.js that says it closed while the prompt shows doesn\'t bring the bar up under it', async () => {
    let late: (() => void) | null = null;
    const t = setup('ltr', {
      editChannel: {
        open: (_item, closed) => {
          late = closed;
        },
        close: () => undefined,
      },
    });
    t.player.show(2);
    t.controller.set('playing');
    t.player.screen.value!.focus('actions', EDIT_ACTION);
    await t.key('OK');
    expect(late).not.toBeNull();
    expect(t.player.info.value).toBe(false);
    t.clock.advance(4 * HOUR);
    expect(t.player.still.value).not.toBeNull();
    late!();
    expect(t.player.info.value).toBe(false);
    t.clock.advance(INFO_MS);
    expect(t.at()).toBe('player · card 0');
    // Once the prompt has gone, a closing menu shows the bar as before.
    await t.key('OK');
    late!();
    expect(t.player.info.value).toBe(true);
  });

  it('"Keep watching": the prompt goes, the keys are the bar\'s again and the count starts over', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR + 10 * PROMPT_TICK_MS);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: 50 });
    await t.key('OK');
    expect(t.player.still.value).toBeNull();
    expect(t.at()).toBe('player · actions 1');
    expect(cardCount(t)).toBe(0);
    expect(t.player.info.value).toBe(false);
    expect(t.player.open.value).toBe(true);
    expect(t.controller.stops).toBe(0);
    expect(t.controller.plays).toHaveLength(1);
    // Nothing closes the player a minute later; it asks again after four more hours.
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.open.value).toBe(true);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: PROMPT_SECONDS });
  });

  it('LEFT and RIGHT move between its two buttons; the second closes the player onto the channel\'s row', async () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      const t = setup(dir);
      const next: Intent = dir === 'ltr' ? 'RIGHT' : 'LEFT';
      const back: Intent = dir === 'ltr' ? 'LEFT' : 'RIGHT';
      t.player.show(3);
      t.controller.set('playing');
      t.clock.advance(4 * HOUR);
      await t.key(back);
      expect(t.at()).toBe('player · card 0');
      await t.key(next);
      expect(t.at()).toBe('player · card 1');
      // The arrows only move: the prompt stays, counting.
      expect(t.player.still.value).not.toBeNull();
      await t.key(back, next, 'OK');
      expect(t.player.open.value).toBe(false);
      expect(t.closed).toEqual([3]);
      expect(t.controller.stops).toBe(1);
      expect(t.player.still.value).toBeNull();
      // Its countdown went with it.
      t.clock.advance(2 * PROMPT_SECONDS * PROMPT_TICK_MS);
      expect(t.closed).toEqual([3]);
    }
  });

  it('any other key, Back included, is "Keep watching" and does nothing else', async () => {
    const opened: number[] = [];
    const t = setup('ltr', { toGuide: () => (index) => opened.push(index) });
    t.player.show(2);
    t.controller.set('playing');
    for (const pressed of ['BACK', 'UP', 'DOWN', 'CH_UP', 'CH_DOWN', 'DIGIT_5', 'INFO', 'GUIDE', 'GREEN', 'RED', 'YELLOW', 'PREV_CH', 'AUDIO', 'SUBTITLES', 'PLAY_PAUSE', 'FF', 'BLUE'] as const) {
      t.clock.advance(4 * HOUR);
      expect(t.player.still.value).not.toBeNull();
      t.player.activity();
      // The player's screen takes it: no screen under it sees the key.
      expect(t.nav.handle(pressed)).toBe('screen');
      await flush();
      expect(t.player.still.value).toBeNull();
      expect(t.at()).toBe('player · actions 1');
    }
    // Nothing else happened: no zap, no number, no bar, no menu, no guide, and the player is open.
    t.clock.advance(ZAP_DELAY_MS + DIGITS_MS);
    await flush();
    expect(t.controller.played()).toEqual([2]);
    expect([t.player.target.value, t.player.entry.value, t.player.info.value, t.player.menu.screen.value]).toEqual([2, null, false, null]);
    expect(opened).toEqual([]);
    expect(t.closed).toEqual([]);
    expect(t.player.open.value).toBe(true);
  });

  it('STOP closes the player from the prompt, as it does without it', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR);
    await t.key('STOP');
    expect(t.player.open.value).toBe(false);
    expect(t.closed).toEqual([2]);
    expect(t.player.still.value).toBeNull();
  });

  it('closes the player as Back does when nobody answers for 60 seconds', () => {
    const t = setup();
    t.player.show(5);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR + (PROMPT_SECONDS - 1) * PROMPT_TICK_MS);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: 1 });
    expect(t.player.open.value).toBe(true);
    t.clock.advance(PROMPT_TICK_MS);
    expect(t.player.still.value).toBeNull();
    expect(t.player.open.value).toBe(false);
    expect(t.closed).toEqual([5]);
    expect(t.chrome).toEqual([true, false]);
    expect(t.controller.stops).toBe(1);
    expect(t.nav.snapshot().depth).toBe(1);
    // Opened again: the count starts from zero.
    t.player.show(5);
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).not.toBeNull();
  });

  it('asks over a paused movie too, hands the keys back to its seek bar, and closes onto the details with its place kept', async () => {
    const back: string[] = [];
    const t = setup();
    t.player.playMovie({ item: film, request: filmRequest, lengthMs: 90 * MINUTE, closed: () => back.push('details') });
    t.controller.media = 600_000;
    t.controller.set('playing');
    await t.key('PLAY_PAUSE');
    expect(t.player.status.value.state).toBe('paused');
    // The pause was a key: four hours from it, paused or not.
    t.clock.advance(4 * HOUR);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: PROMPT_SECONDS });
    expect(t.at()).toBe('player · card 0');
    await t.key('BACK');
    expect(t.player.still.value).toBeNull();
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.movie.value).not.toBeNull();
    expect(back).toEqual([]);
    // Unanswered the next time: closed onto the details, the position saved first.
    const saves = t.saved.length;
    t.clock.advance(4 * HOUR + PROMPT_SECONDS * PROMPT_TICK_MS);
    expect(back).toEqual(['details']);
    expect(t.saved.slice(saves)).toEqual([`${film.key} @600000 /${90 * MINUTE}`]);
    expect(t.closed).toEqual([]);
  });

  it('gives way to a card: under the error card it waits, and a key there drops it', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    t.clock.advance(4 * HOUR);
    // The card keeps its buttons and the bar; no prompt.
    expect(t.player.still.value).toBeNull();
    expect(cardCount(t)).toBe(2);
    expect(t.player.info.value).toBe(true);
    // "Try again": a key, so nobody is asked when the stream opens.
    await t.key('OK');
    expect(t.controller.plays).toHaveLength(2);
    expect(t.player.still.value).toBeNull();
    expect(t.at()).toBe('player · actions 1');
    // Four hours from that key.
    t.controller.set('playing');
    t.clock.advance(4 * HOUR);
    expect(t.player.still.value).not.toBeNull();
  });

  it('a stream that fails under the prompt shows its card instead; the countdown closes nothing', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR + 30 * PROMPT_TICK_MS);
    t.controller.set('failed', NOT_FOUND);
    expect(t.player.still.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(2);
    expect(t.player.info.value).toBe(true);
    t.clock.advance(HOUR);
    expect(t.player.open.value).toBe(true);
    // The card's "Channels" is the card's own.
    await t.key('RIGHT', 'OK');
    expect(t.closed).toEqual([2]);
  });

  it("the config's refusal takes the prompt's place", () => {
    const refusal = signal<Refusal | null>(null);
    const t = setup('ltr', { refusal });
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR);
    expect(t.player.still.value).not.toBeNull();
    refusal.value = { id: 'r1', message: null };
    expect(t.player.still.value).toBeNull();
    expect(t.player.refused.value).toEqual({ id: 'r1', message: null });
    expect(cardCount(t)).toBe(1);
    expect(t.at()).toBe('player · card 0');
    // The refusal's card has the info bar with it, as without the prompt.
    expect(t.player.info.value).toBe(true);
    t.clock.advance(HOUR);
    expect(t.player.open.value).toBe(true);
  });

  it('asks over the next episode when the count ended under the end card: the prompt keeps the focus, then the seek bar has it', async () => {
    const show: CatalogItem = { ...row(0).item, key: 'x:s1:series:301', kind: 'series', name: 'Lablo Test Series', url: '' };
    const episode = (id: number, number: number): MoviePlay => {
      const item: CatalogItem = { ...show, key: `x:s1:episode:${id}`, name: `Episode ${number}`, url: `http://panel.test/series/u/p/${id}.mkv` };
      return {
        item,
        request: { key: item.key, src: 's1', mode: 'vod', candidates: [{ url: item.url, container: 'mkv' }] },
        lengthMs: 40 * MINUTE,
        episode: { show, season: 1, number, title: `Episode ${number}`, more: number < 3 },
        closed: () => undefined,
        next: () => (number === 2 ? episode(3003, 3) : null),
      };
    };
    const t = setup('ltr', { stillHours: 2 });
    t.player.playMovie(episode(3002, 2));
    t.controller.set('playing');
    // The episode ends five seconds before the two hours are up: its card counts ten down.
    t.clock.advance(2 * HOUR - 5000);
    t.controller.set('ended');
    expect(t.player.upNext.value!.seconds).toBe(NEXT_COUNTDOWN_S);
    expect(cardCount(t)).toBe(2);
    t.clock.advance(5000);
    // The two hours ended under the card: nothing shows over it.
    expect(t.player.still.value).toBeNull();
    expect(t.player.upNext.value!.seconds).toBe(5);
    // The next episode starts by itself, and the prompt asks over it.
    t.clock.advance(5000);
    expect(t.controller.plays).toHaveLength(2);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: PROMPT_SECONDS });
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(2);
    expect(t.player.info.value).toBe(false);
    await t.key('OK');
    expect(t.player.still.value).toBeNull();
    expect(t.at()).toBe('player · seek 0');
    expect(t.player.movie.value!.item.key).toBe('x:s1:episode:3003');
    expect(t.controller.stops).toBe(0);
  });

  it('comes back after the end card when an episode ended under the prompt', () => {
    const show: CatalogItem = { ...row(0).item, key: 'x:s1:series:301', kind: 'series', name: 'Lablo Test Series', url: '' };
    const last: CatalogItem = { ...show, key: 'x:s1:episode:3003', name: 'Episode 3', url: 'http://panel.test/series/u/p/3003.mkv' };
    const first: CatalogItem = { ...show, key: 'x:s1:episode:3002', name: 'Episode 2', url: 'http://panel.test/series/u/p/3002.mkv' };
    const t = setup('ltr', { stillHours: 2 });
    t.player.playMovie({
      item: first,
      request: { key: first.key, src: 's1', mode: 'vod', candidates: [{ url: first.url, container: 'mkv' }] },
      lengthMs: 40 * MINUTE,
      episode: { show, season: 1, number: 2, title: '', more: true },
      closed: () => undefined,
      next: () => ({ item: last, request: { key: last.key, src: 's1', mode: 'vod', candidates: [{ url: last.url, container: 'mkv' }] }, lengthMs: 40 * MINUTE, episode: { show, season: 1, number: 3, title: '', more: false }, closed: () => undefined, next: () => null }),
    });
    t.controller.set('playing');
    t.clock.advance(2 * HOUR + 20 * PROMPT_TICK_MS);
    expect(t.player.still.value!.seconds).toBe(40);
    // The episode ends under the prompt: its card, with the next one counting down.
    t.controller.set('ended');
    expect(t.player.still.value).toBeNull();
    expect(t.player.upNext.value!.seconds).toBe(NEXT_COUNTDOWN_S);
    t.clock.advance(NEXT_COUNTDOWN_S * NEXT_TICK_MS);
    // The next one started by itself: asked again, from 60, and unanswered it closes.
    expect(t.controller.plays).toHaveLength(2);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: PROMPT_SECONDS });
    t.clock.advance(PROMPT_SECONDS * PROMPT_TICK_MS);
    expect(t.player.open.value).toBe(false);
  });

  it('the app hiding takes the prompt away and stops the count; back, it counts from zero', () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR + 30 * PROMPT_TICK_MS);
    t.emit('hidden');
    expect(t.player.still.value).toBeNull();
    expect(t.at()).toBe('player · actions 1');
    expect(cardCount(t)).toBe(0);
    // Hidden for a day: nothing asks, nothing closes.
    t.clock.advance(24 * HOUR);
    expect(t.player.still.value).toBeNull();
    expect(t.player.open.value).toBe(true);
    t.emit('visible');
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).not.toBeNull();
    // A relaunch is neither.
    t.emit('relaunch');
    expect(t.player.still.value).not.toBeNull();
  });

  it('the sleep timer: set in minutes on the wall clock, it asks over what plays and is off from then', async () => {
    const t = setup('ltr', { wallAt: WALL, stillHours: null });
    expect(t.player.sleep.value).toBeNull();
    t.player.setSleep(30);
    expect(t.player.sleep.value).toEqual({ minutes: 30, until: WALL + 30 * MINUTE });
    t.player.show(2);
    t.controller.set('playing');
    // Keys don't move it.
    t.clock.advance(29 * MINUTE);
    await t.key('INFO');
    t.clock.advance(MINUTE - 1);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).toEqual({ reason: 'sleep', seconds: PROMPT_SECONDS });
    expect(t.player.sleep.value).toBeNull();
    expect(t.at()).toBe('player · card 0');
    await t.key('OK');
    expect(t.player.open.value).toBe(true);
    // Set again and left unanswered: the player closes; the timer is off.
    t.player.setSleep(60);
    t.clock.advance(60 * MINUTE + PROMPT_SECONDS * PROMPT_TICK_MS);
    expect(t.closed).toEqual([2]);
    expect(t.player.sleep.value).toBeNull();
    // Off before its time: nothing asks.
    t.player.show(2);
    t.player.setSleep(30);
    t.player.setSleep(null);
    t.clock.advance(HOUR);
    expect(t.player.still.value).toBeNull();
  });

  it('the sleep timer runs on with the player closed, and ends silently when nothing plays', () => {
    const t = setup('ltr', { wallAt: WALL });
    t.player.show(2);
    t.player.setSleep(30);
    t.player.close();
    expect(t.player.sleep.value).not.toBeNull();
    t.clock.advance(30 * MINUTE);
    expect(t.player.sleep.value).toBeNull();
    t.player.show(3);
    expect(t.player.still.value).toBeNull();
    // Through a hide: back before its time it still ends on it; back after, it is off.
    t.player.setSleep(60);
    t.emit('hidden');
    t.clock.advance(20 * MINUTE);
    t.emit('visible');
    t.clock.advance(40 * MINUTE);
    expect(t.player.still.value).toEqual({ reason: 'sleep', seconds: PROMPT_SECONDS });
    t.emit('hidden');
    t.player.setSleep(30);
    t.clock.advance(31 * MINUTE);
    t.emit('visible');
    expect(t.player.sleep.value).toBeNull();
    expect(t.player.still.value).toBeNull();
  });

  it('the sleep timer that ended under the error card asks once the stream opens again', async () => {
    const t = setup('ltr', { wallAt: WALL, stillHours: null });
    t.player.show(2);
    t.player.setSleep(30);
    t.controller.set('failed', NOT_FOUND);
    t.clock.advance(30 * MINUTE);
    expect(t.player.still.value).toBeNull();
    expect(t.player.sleep.value).toBeNull();
    await t.key('OK');
    expect(t.controller.plays).toHaveLength(2);
    expect(t.player.still.value).toEqual({ reason: 'sleep', seconds: PROMPT_SECONDS });
    expect(t.at()).toBe('player · card 0');
    expect(cardCount(t)).toBe(2);
    // The play's own bar stays hidden under it.
    expect(t.player.info.value).toBe(false);
  });

  it('a zap that waits plays under the prompt; the prompt keeps the focus', async () => {
    const t = setup('ltr', { wallAt: WALL, stillHours: null });
    t.player.show(2);
    t.controller.set('playing');
    t.player.setSleep(30);
    t.clock.advance(30 * MINUTE - 100);
    await t.key('CH_UP');
    t.clock.advance(100);
    expect(t.player.still.value).not.toBeNull();
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.played()).toEqual([2, 3]);
    expect(t.at()).toBe('player · card 0');
    expect(t.player.still.value).not.toBeNull();
    expect(t.player.info.value).toBe(false);
  });

  it("keeps the app's hours, never asks when they are none, and tells the app each new setting once", () => {
    const never = setup('ltr', { stillHours: null });
    expect(never.player.stillHours.value).toBeNull();
    never.player.show(1);
    never.clock.advance(24 * HOUR);
    expect(never.player.still.value).toBeNull();
    const t = setup('ltr', { stillHours: 2 });
    expect(t.player.stillHours.value).toBe(2);
    t.player.show(1);
    t.clock.advance(2 * HOUR);
    expect(t.player.still.value).not.toBeNull();
    t.player.close();
    t.player.setStillHours(2);
    expect(t.stillSet).toEqual([]);
    t.player.setStillHours(6);
    t.player.setStillHours(6);
    t.player.setStillHours(null);
    expect(t.stillSet).toEqual([6, null]);
    expect(t.player.stillHours.value).toBeNull();
    t.player.setStillHours(6);
    t.player.show(1);
    t.clock.advance(6 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).not.toBeNull();
  });

  it('a key for a screen that came over the prompt is "Keep watching"; the prompt\'s own screen answers its keys itself', async () => {
    const t = setup();
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR);
    // On the player's own screen, activity alone changes nothing: the key that follows answers.
    t.player.activity();
    expect(t.player.still.value).not.toBeNull();
    // settings.js arrives late and puts "Edit channel" over the prompt.
    t.nav.push({ id: 'channel-edit', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 3 }] });
    await t.key('DOWN');
    expect(t.player.still.value).toBeNull();
    expect(t.nav.top.id).toBe('channel-edit');
    expect(t.at()).toBe('channel-edit · rows 1');
    expect(t.player.screen.value!.active).toBe('actions');
    expect(cardCount(t)).toBe(0);
    expect(t.player.open.value).toBe(true);
  });

  it('stops its timers when the player is disposed', () => {
    const t = setup('ltr', { wallAt: WALL });
    t.player.setSleep(30);
    expect(t.clock.pending()).toBe(1);
    t.player.dispose();
    expect(t.clock.pending()).toBe(0);
  });
});

describe("the player: the live list's preview (RELAY step 67b)", () => {
  /** The live screen's box (live-state's `previewBox`), and the same box under the storage line. */
  const BOX: Rect = { x: 1184, y: 134, width: 640, height: 360 };
  const LOWER: Rect = { x: 1184, y: 170, width: 640, height: 360 };
  const RULE: Refusal = { id: 'no-play', message: null };
  /** A preview opening on row `n` in `BOX`, and ending, as the controller's log has them. */
  const opens = (n: number): string[] => ['box 1184,134,640,360', 'preview on', `play x:s1:live:${n}`];
  const ENDS = ['preview off', 'box none', 'stop'];

  it("plays a row in the box with the player's screen closed: no screen, no info bar, not the last channel, not a play", () => {
    const t = setup();
    t.player.preview(2, BOX);
    // The box first, then the hole, then the stream: the picture never shows on the whole screen.
    expect(t.controller.order).toEqual(opens(2));
    expect(t.controller.plays).toEqual([liveRequest(row(2))]);
    expect(t.at()).toBe('live · channels 0');
    expect(t.nav.snapshot().depth).toBe(1);
    expect(t.chrome).toEqual([]);
    expect(t.player).toMatchObject({ open: { value: false }, info: { value: false }, previewing: { value: 2 }, previews: { value: 1 }, plays: { value: 0 }, playing: { value: -1 }, target: { value: 0 } });
    expect(t.player.screen.value).toBeNull();
    expect(t.tuned).toEqual([]);
    // Its status is the controller's, as for any stream.
    expect(t.player.status.value.state).toBe('opening');
  });

  it("asks only for the formats the source's account allows, as the player does", () => {
    const t = setup('ltr', { outputFormats: () => ['m3u8'] });
    t.player.preview(2, BOX);
    expect(t.controller.plays).toEqual([liveRequest(row(2), ['m3u8'])]);
  });

  it('moves only its box for the same row again (the storage line came or went): the stream plays on', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.player.preview(2, LOWER);
    expect(t.controller.order).toEqual([...opens(2), 'box 1184,170,640,360']);
    expect(t.player.previews.value).toBe(1);
  });

  it('ends one row before it plays another', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.player.preview(3, BOX);
    expect(t.controller.order).toEqual([...opens(2), ...ENDS, ...opens(3)]);
    expect(t.player.previewing.value).toBe(3);
    expect(t.player.previews.value).toBe(2);
  });

  it('ends: the hole closes, then the box goes, then the stream stops; nothing when none plays', () => {
    const t = setup();
    t.player.endPreview();
    expect(t.made()).toBe(0);
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.player.endPreview();
    // The page is opaque again before the picture leaves the box.
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
    expect(t.player.previewing.value).toBe(-1);
    expect(t.player.status.value.state).toBe('idle');
    t.player.endPreview();
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
  });

  it("plays a row the list hasn't read once it is in; an end or another row first drops the late answer", async () => {
    const t = setup();
    t.player.preview(15, BOX);
    expect(t.player.previewing.value).toBe(15);
    expect(t.controller.order).toEqual([]);
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.order).toEqual(opens(15));

    // Ended while its row is read: nothing plays, nothing stops, the hole never opened.
    const u = setup();
    u.player.preview(16, BOX);
    u.player.endPreview();
    expect(u.player.previewing.value).toBe(-1);
    u.list.loads[0]!.resolve();
    await flush();
    expect(u.controller.order).toEqual([]);

    // Another row first: only that one plays.
    const v = setup();
    v.player.preview(17, BOX);
    v.player.preview(3, LOWER);
    v.list.loads[0]!.resolve();
    await flush();
    expect(v.controller.order).toEqual(['box 1184,170,640,360', 'preview on', 'play x:s1:live:3']);
    expect(v.player.previewing.value).toBe(3);

    // The same row again while it is read: it plays once, in the newer box.
    const w = setup();
    w.player.preview(18, BOX);
    w.player.preview(18, LOWER);
    expect(w.list.loads).toHaveLength(1);
    w.list.loads[0]!.resolve();
    await flush();
    expect(w.controller.order).toEqual(['box 1184,170,640,360', 'preview on', 'play x:s1:live:18']);
  });

  it("leaves the player's own play alone: an end asked while the player opens a row still being read", async () => {
    const t = setup();
    t.player.show(15);
    // The live list ends its preview as the player's screen comes over it.
    t.player.endPreview();
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:15']);
    expect(t.player.playing.value).toBe(15);
  });

  it('gives way to the player opening on another row: the hole closes and the box goes first, and the player plays its channel', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.player.show(3);
    // No stop of its own: the player's play replaces the stream (step 67c takes over the same channel's).
    expect(t.controller.order).toEqual([...opens(2), 'preview off', 'box none', 'player on', 'play x:s1:live:3']);
    expect(t.player).toMatchObject({ previewing: { value: -1 }, previews: { value: 1 }, plays: { value: 1 }, playing: { value: 3 } });
    expect(t.tuned).toEqual(['x:s1:live:3 @3']);
    expect(t.at()).toBe('player · actions 1');
  });

  it('drops a row still being read when the player opens over it', async () => {
    const t = setup();
    t.player.preview(15, BOX);
    t.player.show(3);
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:3']);
    expect(t.player.previewing.value).toBe(-1);
  });

  it('does nothing while the player shows; after it closes, a row previews again', () => {
    const t = setup();
    t.player.show(2);
    t.player.preview(5, BOX);
    expect(t.player.previewing.value).toBe(-1);
    t.player.endPreview();
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2']);
    expect(t.player.previewing.value).toBe(-1);
    t.player.close();
    t.player.preview(5, BOX);
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', 'player off', 'stop', ...opens(5)]);
  });

  it('shows no card and pushes nothing when its stream fails; its failure is the status', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('live · channels 0');
    expect(t.player.status.value.state).toBe('failed');
    expect(t.player.previewing.value).toBe(2);
    expect(t.player.refused.value).toBeNull();
    // The blocklist's refusal too: no card while the player is closed.
    t.controller.set('failed', { category: 'blocked', code: 'BLOCKLIST', detail: '', account: null });
    expect(t.player.refused.value).toBeNull();
    expect(t.nav.snapshot().depth).toBe(1);
  });

  it("follows the config's disable-playback: nothing previews while it holds, and a rule that arrives ends a preview", () => {
    const rule = signal<Refusal | null>(RULE);
    const t = setup('ltr', { refusal: rule });
    t.player.preview(2, BOX);
    expect(t.controller.order).toEqual([]);
    expect(t.player.previewing.value).toBe(-1);
    rule.value = null;
    t.player.preview(2, BOX);
    expect(t.player.previewing.value).toBe(2);
    rule.value = RULE;
    expect(t.player.previewing.value).toBe(-1);
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
    // No card: the player isn't open.
    expect(t.at()).toBe('live · channels 0');
    expect(t.player.refused.value).toBeNull();
  });

  it("refuses a row read late when the config's rule came meanwhile", async () => {
    const rule = signal<Refusal | null>(null);
    const t = setup('ltr', { refusal: rule });
    t.player.preview(15, BOX);
    rule.value = RULE;
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.order).toEqual([]);
    expect(t.player.previewing.value).toBe(-1);
  });

  it('ends a preview when the player is disposed', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.player.dispose();
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
  });
});

describe('the player: to full screen and back (RELAY step 67c)', () => {
  const BOX: Rect = { x: 1184, y: 134, width: 640, height: 360 };
  const LOWER: Rect = { x: 1184, y: 170, width: 640, height: 360 };
  const RULE: Refusal = { id: 'no-play', message: null };
  /** A preview opening on row `n` in `BOX`, and ending, as the controller's log has them. */
  const opens = (n: number): string[] => ['box 1184,134,640,360', 'preview on', `play x:s1:live:${n}`];
  const ENDS = ['preview off', 'box none', 'stop'];
  /** The preview giving way to the player's screen with its stream playing on: no stop, no play. */
  const TAKEN = ['preview off', 'box none', 'player on'];
  /** Back drawing the player's stream into `BOX`: the page opaque, the box, the hole; no stop. */
  const KEPT = ['player off', 'box 1184,134,640,360', 'preview on'];
  /** The player on row `n` playing live with a picture, its stream kept in `BOX` on Back (each ask in `asked`). Its bar is up: the first Back hides it (step 96n1), the second leaves. */
  const watching = (n: number, box: Rect | null = BOX, kept: Parameters<typeof setup>[1] = {}) => {
    const asked: string[] = [];
    /** The screen on top when the app was asked (the player's is gone by then). */
    const tops: string[] = [];
    const t = setup('ltr', {
      ...kept,
      keep: (index, r) => {
        asked.push(`${r.item.key} @${index}`);
        tops.push(t.nav.top.id);
        return box;
      },
    });
    t.player.show(n);
    t.controller.set('playing');
    return { ...t, asked, tops };
  };

  it("OK on the channel previewing takes its stream over: the player's screen on the whole screen, no new play", () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.controller.set('playing');
    const session = t.controller.status.session;
    t.player.show(2);
    // The box goes and the hole closes before the player's page; nothing stops, nothing plays.
    expect(t.controller.order).toEqual([...opens(2), ...TAKEN]);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.controller.stops).toBe(0);
    expect(t.controller.status.session).toBe(session);
    // As a fresh play: the screen and its info bar, the last channel, a play.
    expect(t.at()).toBe('player · actions 1');
    expect(t.player).toMatchObject({ open: { value: true }, info: { value: true }, playing: { value: 2 }, target: { value: 2 }, previewing: { value: -1 }, previews: { value: 1 }, plays: { value: 1 } });
    expect(t.player.status.value.state).toBe('playing');
    expect(t.player.archive.value).toBeNull();
    expect(t.tuned).toEqual(['x:s1:live:2 @2']);
    expect(t.chrome).toEqual([true]);
    // The bar hides after its time, as for any play with a picture.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
  });

  it('takes over a stream still opening: it keeps opening, and a failure then shows the card, whose first button plays it afresh', async () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.player.show(2);
    expect(t.controller.order).toEqual([...opens(2), ...TAKEN]);
    expect(t.player.status.value.state).toBe('opening');
    // Opening keeps the bar up.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(true);
    t.controller.set('failed', NOT_FOUND);
    expect(t.at()).toBe('player · card 0');
    await t.press('OK');
    expect(t.controller.played()).toEqual([2, 2]);
  });

  it('plays afresh when the preview failed or ended, for another row, or when OK came within the wait', () => {
    for (const state of ['failed', 'ended'] as const) {
      const t = setup();
      t.player.preview(2, BOX);
      t.controller.set(state, state === 'failed' ? NOT_FOUND : null);
      t.player.show(2);
      expect(t.controller.order).toEqual([...opens(2), 'preview off', 'box none', 'player on', 'play x:s1:live:2']);
      expect(t.player.plays.value).toBe(1);
    }
    // Nothing previews (the list's wait hadn't ended): the player's own play.
    const u = setup();
    u.player.show(2);
    expect(u.controller.order).toEqual(['player on', 'play x:s1:live:2']);
  });

  it("plays afresh when the row's request changed since the preview opened (the account's formats, a renumbered stream)", () => {
    let formats: readonly string[] | null = null;
    const t = setup('ltr', { outputFormats: () => formats });
    t.player.preview(2, BOX);
    t.controller.set('playing');
    formats = ['m3u8'];
    t.player.show(2);
    expect(t.controller.order).toEqual([...opens(2), 'preview off', 'box none', 'player on', 'play x:s1:live:2']);
    expect(t.controller.plays[1]).toEqual(liveRequest(row(2), ['m3u8']));
  });

  it('takes over the same channel at another row, by its key (a refresh moved it), and not another channel at its row', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.list.shows.set(5, 2);
    t.player.show(5);
    expect(t.controller.order).toEqual([...opens(2), ...TAKEN]);
    expect(t.player.playing.value).toBe(5);
    expect(t.tuned).toEqual(['x:s1:live:2 @5']);

    // Row 2 shows another channel now: a fresh play of that one.
    const u = setup();
    u.player.preview(2, BOX);
    u.controller.set('playing');
    u.list.shows.set(2, 6);
    u.player.show(2);
    expect(u.controller.order).toEqual([...opens(2), 'preview off', 'box none', 'player on', 'play x:s1:live:6']);
  });

  it("opens the same row again when its request changed (a refresh renumbered it, the account's formats); follows its channel to another row", () => {
    let formats: readonly string[] | null = null;
    const t = setup('ltr', { outputFormats: () => formats });
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.player.preview(2, BOX);
    expect(t.controller.order).toEqual([...opens(2), 'box 1184,134,640,360']);
    formats = ['m3u8'];
    t.player.preview(2, BOX);
    expect(t.controller.order).toEqual([...opens(2), 'box 1184,134,640,360', ...ENDS, ...opens(2)]);
    expect(t.controller.plays[1]).toEqual(liveRequest(row(2), ['m3u8']));
    expect(t.player.previews.value).toBe(2);

    // The channel at another row now: only its row and its box follow.
    const u = setup();
    u.player.preview(2, BOX);
    u.list.shows.set(5, 2);
    u.player.preview(5, LOWER);
    expect(u.controller.order).toEqual([...opens(2), 'box 1184,170,640,360']);
    expect(u.player.previewing.value).toBe(5);
    expect(u.player.previews.value).toBe(1);
    // Another channel at another row: it opens.
    u.player.preview(6, BOX);
    expect(u.controller.order).toEqual([...opens(2), 'box 1184,170,640,360', ...ENDS, ...opens(6)]);
  });

  it("keeps PRE-CH's channel through a take-over", async () => {
    const t = setup();
    t.player.show(1);
    t.player.close();
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.player.show(2);
    expect(t.player.previous.value).toBe(1);
    await t.press('PREV_CH');
    expect(t.controller.played()).toEqual([1, 2, 1]);
  });

  it("BACK draws a live channel's stream into the box the app gives: the page opaque, then the box, then the hole; no stop", async () => {
    const t = watching(2);
    await t.press('BACK');
    // The bar went first (step 96n1): nothing kept or asked yet.
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2']);
    expect(t.asked).toEqual([]);
    await t.press('BACK');
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT]);
    expect(t.controller.stops).toBe(0);
    expect(t.asked).toEqual(['x:s1:live:2 @2']);
    // Asked once the player's screen is gone: the app sees the screen it closes onto.
    expect(t.tops).toEqual(['live']);
    expect(t.closed).toEqual([2]);
    expect(t.backKept).toEqual([true]);
    expect(t.player).toMatchObject({ open: { value: false }, info: { value: false }, previewing: { value: 2 }, previews: { value: 0 }, plays: { value: 1 } });
    expect(t.player.screen.value).toBeNull();
    expect(t.nav.snapshot().depth).toBe(1);
    expect(t.player.status.value.state).toBe('playing');
    // The list's own end, as for any preview: the hole closes, the box goes, the stream stops.
    t.player.endPreview();
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT, ...ENDS]);
  });

  it('keeps a stream still opening or reconnecting; the list asking for the same row then moves only its box', async () => {
    for (const state of ['opening', 'reconnecting', 'buffering'] as const) {
      const t = watching(2);
      t.controller.set(state);
      // Opening or reconnecting, Back leaves at once; buffering, a picture shows, so the bar goes first (step 96n1).
      if (state === 'buffering') {
        await t.press('BACK');
        expect(t.player.open.value).toBe(true);
        expect(t.player.info.value).toBe(false);
        expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2']);
      }
      await t.press('BACK');
      expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT]);
      t.player.preview(2, LOWER);
      expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT, 'box 1184,170,640,360']);
      expect(t.player.previews.value).toBe(0);
    }
  });

  it('takes the kept stream over again on OK; another row asked ends it first', async () => {
    const t = watching(2);
    await t.press('BACK', 'BACK');
    t.player.show(2);
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT, ...TAKEN]);
    expect(t.controller.plays).toHaveLength(1);
    expect(t.player.plays.value).toBe(2);
    await t.press('BACK', 'BACK');
    t.player.preview(4, BOX);
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT, ...TAKEN, ...KEPT, ...ENDS, ...opens(4)]);
  });

  it('keeps the stream playing, not the channel a waiting zap shows on the bar', async () => {
    const t = watching(2);
    await t.press('UP');
    expect(t.player.target.value).toBe(3);
    await t.press('BACK', 'BACK');
    expect(t.asked).toEqual(['x:s1:live:2 @2']);
    expect(t.closed).toEqual([2]);
    expect(t.player.previewing.value).toBe(2);
    t.clock.advance(ZAP_DELAY_MS);
    expect(t.controller.plays).toHaveLength(1);
  });

  it('stops as before when the app gives no box', async () => {
    const t = watching(2, null);
    await t.press('BACK', 'BACK');
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', 'player off', 'stop']);
    expect(t.asked).toEqual(['x:s1:live:2 @2']);
    expect(t.backKept).toEqual([false]);
    expect(t.player.previewing.value).toBe(-1);
  });

  it('stops for STOP, the Guide key, the card\'s Back and the app\'s own close, without asking', async () => {
    const t = watching(2, BOX, { toGuide: () => () => undefined });
    await t.press('STOP');
    t.player.show(3);
    t.controller.set('playing');
    await t.press('GUIDE');
    t.player.show(4);
    t.controller.set('playing');
    t.player.close();
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', 'player off', 'stop', 'player on', 'play x:s1:live:3', 'player off', 'stop', 'player on', 'play x:s1:live:4', 'player off', 'stop']);
    expect(t.asked).toEqual([]);
    expect(t.backKept).toEqual([false, false, false]);

    // The config's refusal: its card's button closes the player, nothing to keep.
    const rule = signal<Refusal | null>(null);
    const u = watching(2, BOX, { refusal: rule });
    rule.value = RULE;
    await u.press('BACK');
    expect(u.asked).toEqual([]);
    expect(u.player.previewing.value).toBe(-1);
  });

  it('stops on BACK after a failure, a hold, a catch-up, a movie or a channel pinned over the list', async () => {
    const failed = watching(2);
    failed.controller.set('failed', NOT_FOUND);
    await failed.press('BACK');
    expect(failed.controller.order.slice(-2)).toEqual(['player off', 'stop']);

    // A plain hold (step 66d): the stream paused on its picture.
    const held = watching(2);
    await held.press('PLAY_PAUSE');
    expect(held.player.status.value.state).toBe('paused');
    await held.press('BACK');
    expect(held.controller.order.slice(-2)).toEqual(['player off', 'stop']);

    // A programme from the archive.
    const evening: ArchiveProgramme = { start: 29_000_000, end: 29_000_060, title: 'Evening News' };
    const archived = watching(2, BOX, {
      catchupRequest: (r) => ({ key: r.item.key, src: r.item.src, mode: 'catchup', candidates: [{ url: `http://panel.test/timeshift/u/p/60/1/${r.number + 99}.ts`, container: 'ts' }] }),
    });
    await archived.press('BACK', 'BACK');
    archived.player.catchup(2, evening);
    archived.controller.set('playing');
    await archived.press('BACK', 'BACK');
    expect(archived.controller.order.slice(-2)).toEqual(['player off', 'stop']);
    expect(archived.asked).toEqual(['x:s1:live:2 @2']);

    // A movie: Back goes to its details.
    const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
    const movie = setup('ltr', { keep: () => BOX });
    // A channel played first: the movie leaves it as `playing`.
    movie.player.show(2);
    movie.player.close();
    movie.player.playMovie({ item: film, request: { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] }, lengthMs: null, closed: () => undefined });
    movie.controller.set('playing');
    await movie.press('BACK', 'BACK');
    expect(movie.controller.order.slice(-2)).toEqual(['player off', 'stop']);
    expect(movie.player.previewing.value).toBe(-1);

    // A channel the list doesn't hold at that row (step 35d).
    const over = watching(2);
    await over.press('BACK', 'BACK');
    over.player.over(row(17), 3);
    over.controller.set('playing');
    await over.press('BACK', 'BACK');
    expect(over.controller.order.slice(-2)).toEqual(['player off', 'stop']);
    expect(over.asked).toEqual(['x:s1:live:2 @2']);
  });
});

describe('the player: a preview left resting (RELAY step 67d2)', () => {
  const HOUR = 3_600_000;
  const MINUTE = 60_000;
  const WALL = Date.UTC(2026, 10, 24, 18, 0, 0);
  const BOX: Rect = { x: 1184, y: 134, width: 640, height: 360 };
  const LOWER: Rect = { x: 1184, y: 170, width: 640, height: 360 };
  const opens = (n: number): string[] => ['box 1184,134,640,360', 'preview on', `play x:s1:live:${n}`];
  const ENDS = ['preview off', 'box none', 'stop'];
  const KEPT = ['player off', 'box 1184,134,640,360', 'preview on'];

  it('ends a preview after four hours with no key: the hole closes, the box goes, the stream stops, the app hears why; no prompt', () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.clock.advance(4 * HOUR - 1);
    expect(t.rested).toEqual([]);
    expect(t.player.previewing.value).toBe(2);
    t.clock.advance(1);
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
    expect(t.rested).toEqual(['idle']);
    expect(t.player.previewing.value).toBe(-1);
    // Idle: the controller lets the TV's screensaver back.
    expect(t.player.status.value.state).toBe('idle');
    expect(t.player.still.value).toBeNull();
    expect(t.player.open.value).toBe(false);
    expect(t.at()).toBe('live · channels 0');
    // Once: nothing more ends or plays later.
    t.clock.advance(10 * HOUR);
    expect(t.rested).toEqual(['idle']);
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
  });

  it('starts the count again at each key, whatever screen took it', async () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.clock.advance(4 * HOUR - 1);
    await t.key('INFO');
    t.clock.advance(4 * HOUR - 1);
    expect(t.rested).toEqual([]);
    t.clock.advance(1);
    expect(t.rested).toEqual(['idle']);
  });

  it("counts from the preview's start: a box that only moves restarts nothing, another row starts from zero", () => {
    const t = setup('ltr', { stillHours: 2 });
    t.player.preview(2, BOX);
    t.clock.advance(HOUR);
    t.player.preview(2, LOWER);
    t.clock.advance(HOUR);
    expect(t.rested).toEqual(['idle']);

    const u = setup('ltr', { stillHours: 2 });
    u.player.preview(2, BOX);
    u.clock.advance(HOUR);
    u.player.preview(3, BOX);
    u.clock.advance(2 * HOUR - 1);
    expect(u.rested).toEqual([]);
    u.clock.advance(1);
    expect(u.rested).toEqual(['idle']);
    expect(u.controller.order).toEqual([...opens(2), ...ENDS, ...opens(3), ...ENDS]);
  });

  it('never ends one set to "Never"; hours set later count from then', () => {
    const t = setup('ltr', { stillHours: null });
    t.player.preview(2, BOX);
    t.clock.advance(100 * HOUR);
    expect(t.rested).toEqual([]);
    expect(t.player.previewing.value).toBe(2);
    t.player.setStillHours(2);
    t.clock.advance(2 * HOUR - 1);
    expect(t.rested).toEqual([]);
    t.clock.advance(1);
    expect(t.rested).toEqual(['idle']);
  });

  it('drops a row still being read: nothing plays when it comes in', async () => {
    const t = setup('ltr', { stillHours: 2 });
    t.player.preview(15, BOX);
    t.clock.advance(2 * HOUR);
    expect(t.rested).toEqual(['idle']);
    expect(t.player.previewing.value).toBe(-1);
    t.list.loads[0]!.resolve();
    await flush();
    expect(t.controller.order).toEqual([]);
  });

  it('counts nothing once the list ended it, and nothing with no preview', () => {
    const t = setup('ltr', { stillHours: 2 });
    t.player.preview(2, BOX);
    t.player.endPreview();
    t.clock.advance(10 * HOUR);
    expect(t.rested).toEqual([]);
    t.player.activity();
    t.clock.advance(10 * HOUR);
    expect(t.rested).toEqual([]);
  });

  it("OK on the row takes the stream over: the player's prompt counts instead, and nothing ends by itself", () => {
    const t = setup();
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.clock.advance(HOUR);
    t.player.show(2);
    t.clock.advance(4 * HOUR - 1);
    expect(t.player.still.value).toBeNull();
    t.clock.advance(1);
    expect(t.player.still.value).toEqual({ reason: 'idle', seconds: PROMPT_SECONDS });
    expect(t.rested).toEqual([]);
    expect(t.player.open.value).toBe(true);
  });

  it("ends a stream Back kept in the box after the hours, counted from the Back", async () => {
    const t = setup('ltr', { stillHours: 2, keep: () => BOX });
    t.player.show(2);
    t.controller.set('playing');
    t.clock.advance(HOUR);
    await t.key('BACK');
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT]);
    t.clock.advance(2 * HOUR - 1);
    expect(t.rested).toEqual([]);
    t.clock.advance(1);
    expect(t.rested).toEqual(['idle']);
    expect(t.controller.order).toEqual(['player on', 'play x:s1:live:2', ...KEPT, ...ENDS]);
  });

  it('the sleep timer ends a preview too, with its reason, and is off from then', () => {
    const t = setup('ltr', { wallAt: WALL });
    t.player.setSleep(30);
    t.player.preview(2, BOX);
    t.controller.set('playing');
    t.clock.advance(30 * MINUTE - 1);
    expect(t.rested).toEqual([]);
    t.clock.advance(1);
    expect(t.rested).toEqual(['sleep']);
    expect(t.controller.order).toEqual([...opens(2), ...ENDS]);
    expect(t.player.sleep.value).toBeNull();
    expect(t.player.still.value).toBeNull();
    // The no-key count ended with it.
    t.clock.advance(10 * HOUR);
    expect(t.rested).toEqual(['sleep']);
  });

  it('stops the count while the app is hidden, and counts from zero when it is back', () => {
    const t = setup('ltr', { stillHours: 2 });
    t.player.preview(2, BOX);
    t.clock.advance(HOUR);
    t.emit('hidden');
    t.clock.advance(10 * HOUR);
    expect(t.rested).toEqual([]);
    t.emit('visible');
    t.clock.advance(2 * HOUR - 1);
    expect(t.rested).toEqual([]);
    t.clock.advance(1);
    expect(t.rested).toEqual(['idle']);
  });
});

describe("the player: a prayer alert's pause (RELAY step 69e2b)", () => {
  const MIN = 60_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go (as in step 66d's tests). */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const GONE: ArchiveProgramme = { start: NOW_MIN - 200, end: NOW_MIN - 140, title: 'Gone By' };
  /** The test's wall clock starts 40 s into the minute `NOW_MIN`. */
  const WALL = NOW_MIN * MIN + 40_000;
  const BOX: Rect = { x: 1184, y: 134, width: 640, height: 360 };
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
  const request: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };
  /** The player with catch-up on the rows in `can` (the programme on air holds any pause), and each `previewAgain` call. */
  const open = (can: Set<number> = new Set([4])) => {
    const again: string[] = [];
    const t = setup('ltr', {
      catchupRequest: archiveOf,
      wallAt: WALL,
      heldProgramme: (r) => (can.has(r.number - 1) ? ON_AIR : null),
      previewAgain: () => again.push('again'),
    });
    return { ...t, again };
  };
  /** Row 4 playing live with a picture. */
  const live = (can?: Set<number>) => {
    const t = open(can);
    t.player.show(4);
    t.controller.set('playing');
    t.controller.media = 3_600_000;
    return t;
  };
  /** A movie playing 10 minutes in, its bar hidden. */
  const movie = () => {
    const t = open();
    t.player.playMovie({ item: film, request, lengthMs: 90 * MIN, closed: () => undefined });
    t.controller.media = 10 * MIN;
    t.controller.set('playing');
    t.clock.advance(INFO_MS);
    return t;
  };

  it('pauses a movie where it is, the bar up on its seek bar, and plays it on at the end', async () => {
    const t = movie();
    expect(t.player.info.value).toBe(false);
    expect(t.player.pauseForAlert()).toBe(true);
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.status.value.state).toBe('paused');
    expect(t.player.info.value).toBe(true);
    expect(t.at()).toBe('player · seek 0');
    // The bar stays up while it is paused.
    t.clock.advance(10 * MIN);
    expect(t.player.info.value).toBe(true);
    t.player.resumeAfterAlert();
    expect(t.controller.pauses).toEqual(['pause', 'resume']);
    expect(t.player.status.value.state).toBe('playing');
    expect(t.controller.plays).toEqual([request]);
    // The bar goes with its time; a second end does nothing.
    t.clock.advance(INFO_MS);
    expect(t.player.info.value).toBe(false);
    t.player.resumeAfterAlert();
    expect(t.controller.pauses).toEqual(['pause', 'resume']);
    await flush();
  });

  it('pauses a catch-up, buffering counts as playing, and plays it on at the end', () => {
    const t = open();
    t.player.catchup(4, GONE);
    t.controller.set('playing');
    t.controller.set('buffering');
    expect(t.player.pauseForAlert()).toBe(true);
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.holding.value).toBe(false);
    t.player.resumeAfterAlert();
    expect(t.controller.pauses).toEqual(['pause', 'resume']);
    expect(starts(t)).toEqual([GONE.start * MIN]);
  });

  it('leaves a movie the viewer paused: not the alert’s pause, so its end plays nothing on', async () => {
    const t = movie();
    await t.press('PLAY_PAUSE');
    expect(t.player.pauseForAlert()).toBe(false);
    t.player.resumeAfterAlert();
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.status.value.state).toBe('paused');
  });

  it('plays nothing on after the pause stopped being the alert’s: a failure, a close, another play', () => {
    const failed = movie();
    expect(failed.player.pauseForAlert()).toBe(true);
    failed.controller.set('failed', NOT_FOUND);
    failed.player.resumeAfterAlert();
    expect(failed.controller.pauses).toEqual(['pause']);
    expect(failed.at()).toBe('player · card 0');
    const closed = movie();
    expect(closed.player.pauseForAlert()).toBe(true);
    closed.player.close();
    closed.player.resumeAfterAlert();
    expect(closed.controller.pauses).toEqual(['pause']);
    // Another play, paused again by the viewer: a new session, never the alert's.
    const again = movie();
    expect(again.player.pauseForAlert()).toBe(true);
    again.player.close();
    again.player.playMovie({ item: film, request, lengthMs: 90 * MIN, closed: () => undefined });
    again.controller.set('playing');
    again.controller.set('paused');
    again.player.resumeAfterAlert();
    expect(again.controller.pauses).toEqual(['pause']);
    expect(again.player.status.value.state).toBe('paused');
  });

  it('holds a live channel with catch-up (66d), and plays it on from the archive at the pause minute', () => {
    const t = live();
    expect(t.player.pauseForAlert()).toBe(true);
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.holding.value).toBe(true);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(starts(t)).toEqual(['live']);
    t.clock.advance(10 * MIN);
    t.player.resumeAfterAlert();
    expect(starts(t)).toEqual(['live', NOW_MIN * MIN]);
    expect(t.controller.plays[1]).toEqual(archiveOf(row(4), ON_AIR, NOW_MIN * MIN));
    expect(t.player.holding.value).toBe(false);
    t.controller.set('playing');
    t.controller.media = 0;
    t.clock.advance(POSITION_MS);
    expect(t.player.behind.value).toBe(10);
    t.player.resumeAfterAlert();
    expect(t.controller.plays).toHaveLength(2);
  });

  it('holds a live channel without catch-up, and plays it live again at the end, with the hint', () => {
    const t = live(new Set());
    expect(t.player.pauseForAlert()).toBe(true);
    expect(t.player.holding.value).toBe(true);
    expect(t.player.archive.value).toBeNull();
    t.player.resumeAfterAlert();
    expect(starts(t)).toEqual(['live', 'live']);
    expect(t.controller.plays[1]).toEqual(liveRequest(row(4)));
    expect(t.player.liveAgain.value).toBe(true);
  });

  it('keeps a hold with catch-up whose stream the controller let go, and plays the archive at the end', () => {
    const t = live();
    expect(t.player.pauseForAlert()).toBe(true);
    t.controller.set('reconnecting');
    expect(t.controller.stops).toBe(1);
    expect(t.player.holding.value).toBe(true);
    t.player.resumeAfterAlert();
    expect(starts(t)).toEqual(['live', NOW_MIN * MIN]);
  });

  it('plays nothing on after a plain hold ended by itself, a zap or a close', async () => {
    const t = live(new Set());
    expect(t.player.pauseForAlert()).toBe(true);
    // The app's return: the controller reopened the stream live.
    t.controller.set('reconnecting');
    t.controller.set('playing');
    expect(t.player.holding.value).toBe(false);
    t.player.resumeAfterAlert();
    expect(starts(t)).toEqual(['live']);
    const u = live();
    expect(u.player.pauseForAlert()).toBe(true);
    await u.press('CH_UP');
    u.clock.advance(ZAP_DELAY_MS);
    u.controller.set('playing');
    u.player.resumeAfterAlert();
    expect(starts(u)).toEqual(['live', 'live']);
    expect(u.controller.pauses).toEqual(['pause']);
    const v = live();
    expect(v.player.pauseForAlert()).toBe(true);
    v.player.close();
    v.player.resumeAfterAlert();
    expect(starts(v)).toEqual(['live']);
  });

  it('plays nothing on for a later hold of the viewer’s own', async () => {
    const t = live(new Set());
    expect(t.player.pauseForAlert()).toBe(true);
    // The plain hold ended by itself (the app's return); the viewer holds the channel again a minute later.
    t.controller.set('reconnecting');
    t.controller.set('playing');
    t.clock.advance(MIN);
    await t.press('PLAY_PAUSE');
    expect(t.player.holding.value).toBe(true);
    t.player.resumeAfterAlert();
    expect(starts(t)).toEqual(['live']);
    expect(t.player.holding.value).toBe(true);
  });

  it('leaves a hold the viewer made: not the alert’s, so its end plays nothing', async () => {
    const t = live();
    await t.press('PLAY_PAUSE');
    expect(t.player.holding.value).toBe(true);
    expect(t.player.pauseForAlert()).toBe(false);
    expect(t.player.holding.value).toBe(true);
    t.player.resumeAfterAlert();
    expect(starts(t)).toEqual(['live']);
    expect(t.controller.pauses).toEqual(['pause']);
  });

  it('pauses nothing with no picture, a zap waiting, a card, or nothing open', async () => {
    const opening = open();
    opening.player.show(4);
    expect(opening.player.pauseForAlert()).toBe(false);
    const zapping = live();
    await zapping.press('CH_UP');
    expect(zapping.player.pauseForAlert()).toBe(false);
    const carded = live();
    carded.controller.set('failed', NOT_FOUND);
    expect(carded.at()).toBe('player · card 0');
    expect(carded.player.pauseForAlert()).toBe(false);
    for (const t of [opening, zapping, carded]) expect(t.controller.pauses).toEqual([]);
    // Nothing open and no preview: the controller isn't even made.
    const none = open();
    expect(none.player.pauseForAlert()).toBe(false);
    none.player.resumeAfterAlert();
    expect(none.made()).toBe(0);
    expect(none.again).toEqual([]);
  });

  it('ends the live list’s preview, and gives it back at the end while nothing else plays', () => {
    const t = open();
    t.player.preview(2, BOX);
    expect(t.player.pauseForAlert()).toBe(true);
    expect(t.player.previewing.value).toBe(-1);
    expect(t.controller.order.slice(-3)).toEqual(['preview off', 'box none', 'stop']);
    expect(t.again).toEqual([]);
    t.player.resumeAfterAlert();
    expect(t.again).toEqual(['again']);
    t.player.resumeAfterAlert();
    expect(t.again).toEqual(['again']);
    // The player opened, or another preview played, meanwhile: nothing to give back.
    const u = open();
    u.player.preview(2, BOX);
    expect(u.player.pauseForAlert()).toBe(true);
    u.player.show(3);
    u.player.resumeAfterAlert();
    const v = open();
    v.player.preview(2, BOX);
    expect(v.player.pauseForAlert()).toBe(true);
    v.player.preview(3, BOX);
    v.player.resumeAfterAlert();
    expect([u.again, v.again]).toEqual([[], []]);
    // A failed preview isn't playing: it stays, and its end gives nothing back.
    const w = open();
    w.player.preview(2, BOX);
    w.controller.set('failed', NOT_FOUND);
    expect(w.player.pauseForAlert()).toBe(false);
    expect(w.player.previewing.value).toBe(2);
    w.player.resumeAfterAlert();
    expect(w.again).toEqual([]);
  });

  it('keeps the alert’s pause through an ask that finds nothing to pause', () => {
    const t = movie();
    expect(t.player.pauseForAlert()).toBe(true);
    expect(t.player.pauseForAlert()).toBe(false);
    t.player.resumeAfterAlert();
    expect(t.controller.pauses).toEqual(['pause', 'resume']);
  });
});

describe("the player's commands for a touch screen (RELAY step 102c)", () => {
  const MIN = 60_000;
  const HOUR = 3_600_000;
  /** Now, in minutes: 40 minutes into a programme with 20 to go; the wall clock starts 40 s into that minute. */
  const NOW_MIN = 29_500_000;
  const ON_AIR: ArchiveProgramme = { start: NOW_MIN - 40, end: NOW_MIN + 20, title: 'On Air' };
  const WALL = NOW_MIN * MIN + 40_000;
  /** A programme two days back: every seek in it stays in the archive. */
  const EVENING: ArchiveProgramme = { start: NOW_MIN - 3000, end: NOW_MIN - 2940, title: 'Evening News' };
  const START = EVENING.start * MIN;
  const archiveOf = (r: LiveRow, p: ArchiveProgramme, from?: number): PlayRequest => ({
    key: r.item.key,
    src: r.item.src,
    mode: 'catchup',
    candidates: [{ url: `http://panel.test/timeshift/${from ?? p.start * MIN}/${r.number}.ts`, container: 'ts' }],
  });
  /** Each play's start: a catch-up's (epoch ms), or `live`. */
  const starts = (t: ReturnType<typeof setup>): (number | string)[] => t.controller.plays.map((p) => (p.mode === 'catchup' ? Number(p.candidates[0]!.url.split('/')[4]) : 'live'));
  /** The player with catch-up on row 4 (its programme on air: `ON_AIR`, a fresh copy at each question). */
  const open = () => {
    const onAir = (r: LiveRow): ArchiveProgramme | null => (r.number - 1 === 4 ? { ...ON_AIR } : null);
    return setup('ltr', { catchupRequest: archiveOf, wallAt: WALL, heldProgramme: onAir, liveProgramme: onAir });
  };
  /** Row `index` playing live with a picture. */
  const live = (t: ReturnType<typeof open>, index = 4) => {
    t.player.show(index);
    t.controller.set('playing');
    t.controller.media = 3_600_000;
    return t;
  };
  const film: CatalogItem = { ...row(0).item, key: 'x:s1:movie:201', kind: 'movie', name: 'Sintel', url: 'http://panel.test/movie/u/p/201.mkv' };
  const filmRequest: PlayRequest = { key: film.key, src: 's1', mode: 'vod', candidates: [{ url: film.url, container: 'mkv' }] };
  /** A 90-minute movie showing its picture at 10:00. */
  const watching = () => {
    const t = setup();
    t.player.playMovie({ item: film, request: filmRequest, lengthMs: 90 * MIN, closed: () => undefined });
    t.controller.media = 10 * MIN;
    t.controller.set('playing');
    return t;
  };

  it('zaps as CH+ and CH− do: the bar at once, the stream once the zaps rest; nothing while closed', async () => {
    const t = setup();
    const before = t.player.target.value;
    t.player.zap(1);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.plays).toEqual([]);
    expect(t.player.target.value).toBe(before);
    t.player.show(2);
    t.player.zap(1);
    t.clock.advance(200);
    t.player.zap(1);
    expect(t.player.target.value).toBe(4);
    expect(t.player.playing.value).toBe(2);
    expect(t.player.info.value).toBe(true);
    t.clock.advance(ZAP_DELAY_MS - 1);
    await flush();
    expect(t.controller.played()).toEqual([2]);
    t.clock.advance(1);
    await flush();
    expect(t.controller.played()).toEqual([2, 4]);
    t.player.zap(-3);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.played()).toEqual([2, 4, 1]);
    expect(t.player.previous.value).toBe(4);
    // Closed, a zap moves nothing and plays nothing.
    t.player.close();
    t.player.zap(1);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.player.target.value).toBe(1);
    expect(t.controller.played()).toEqual([2, 4, 1]);
  });

  it('zaps never in a movie, as its keys do not', async () => {
    const t = watching();
    t.player.zap(1);
    t.clock.advance(ZAP_DELAY_MS);
    await flush();
    expect(t.controller.plays).toEqual([filmRequest]);
    expect(t.list.asked).toEqual([]);
    expect(t.player.movie.value).not.toBeNull();
  });

  it('pauses and plays on as PLAY/PAUSE does: a channel live is held and played on from the archive; a catch-up and a movie pause', async () => {
    const t = live(open());
    expect(t.player.playPause()).toBe(true);
    expect(t.player.holding.value).toBe(true);
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.archive.value).toEqual(ON_AIR);
    // Played on: the programme from the archive, from the pause minute.
    expect(t.player.playPause()).toBe(true);
    expect(starts(t)).toEqual(['live', NOW_MIN * MIN]);
    expect(t.player.holding.value).toBe(false);
    // A catch-up pauses and plays on.
    t.controller.set('playing');
    expect(t.player.playPause()).toBe(true);
    expect(t.controller.pauses).toEqual(['pause', 'pause']);
    expect(t.player.playPause()).toBe(true);
    expect(t.controller.pauses).toEqual(['pause', 'pause', 'resume']);
    // A movie too.
    const m = watching();
    expect(m.player.playPause()).toBe(true);
    expect(m.controller.pauses).toEqual(['pause']);
    // Nothing to pause before the picture, nor with the player closed.
    const early = open();
    early.player.show(4);
    expect(early.player.playPause()).toBe(false);
    expect(early.controller.pauses).toEqual([]);
    early.player.close();
    expect(early.player.playPause()).toBe(false);
  });

  it("seeks a movie to a point: the target shows at once, the engine seeks once the seeks rest, within the movie's length", async () => {
    const t = watching();
    expect(t.player.seek(30 * MIN)).toBe(true);
    expect(t.player.position.value).toEqual({ time: 30 * MIN, seeking: true, live: false });
    expect(t.player.info.value).toBe(true);
    t.clock.advance(SEEK_DELAY_MS - 1);
    expect(t.controller.seeks).toEqual([]);
    // A later point wins.
    expect(t.player.seek(40 * MIN)).toBe(true);
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([40 * MIN]);
    // Past the end: the last step before it; before the start: the start.
    t.player.seek(200 * MIN);
    expect(t.player.position.value!.time).toBe(90 * MIN - MOVIE_STEP_MS);
    t.player.seek(-MIN);
    t.clock.advance(SEEK_DELAY_MS);
    await flush();
    expect(t.controller.seeks).toEqual([40 * MIN, 0]);
  });

  it("seeks a catch-up to a point within its programme, by a new URL from that minute", async () => {
    const t = setup('ltr', { catchupRequest: archiveOf, wallAt: WALL });
    t.player.catchup(4, EVENING);
    t.controller.media = 90_000;
    t.controller.set('playing');
    expect(t.player.seek(START + 30 * MIN + 20_000)).toBe(true);
    expect(t.player.position.value).toEqual({ time: START + 30 * MIN + 20_000, seeking: true, live: false });
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, START + 30 * MIN]);
    // Before the programme's start: its start.
    t.player.seek(START - 10 * MIN);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual([START, START + 30 * MIN, START]);
    // A card shows: nothing to seek.
    t.controller.set('failed', NOT_FOUND);
    expect(t.player.seek(START + 5 * MIN)).toBe(false);
    t.clock.advance(SEEK_DELAY_MS);
    expect(t.controller.plays).toHaveLength(3);
  });

  it('seeks a channel live back to a point in its programme on air (a rewind), and nothing at the live edge or without catch-up', async () => {
    const t = live(open());
    // Within the live edge: it is live already.
    expect(t.player.seek(WALL - LIVE_EDGE_MS + 1000)).toBe(false);
    expect(t.player.archive.value).toBeNull();
    // Ten minutes back: the programme shows as a catch-up over the live stream, which plays on until the seek rests.
    expect(t.player.seek(WALL - 10 * MIN)).toBe(true);
    expect(t.player.archive.value).toEqual(ON_AIR);
    expect(t.player.position.value).toEqual({ time: WALL - 10 * MIN, seeking: true, live: false });
    expect(starts(t)).toEqual(['live']);
    t.clock.advance(SEEK_DELAY_MS);
    // From the target's minute, cut down (the newest minutes may not be in the archive yet).
    expect(starts(t)).toEqual(['live', (NOW_MIN - 10) * MIN]);
    // A channel without catch-up has nothing to rewind.
    const plain = live(open(), 2);
    expect(plain.player.seek(WALL - 10 * MIN)).toBe(false);
    expect(plain.player.archive.value).toBeNull();
    plain.clock.advance(SEEK_DELAY_MS);
    expect(starts(plain)).toEqual(['live']);
  });

  it('goes back to live when a rewind that waits is moved forward to within the live edge', () => {
    const t = live(open());
    t.player.seek(WALL - 10 * MIN);
    // Forward, within the edge: live again, and the live stream never stopped.
    expect(t.player.seek(WALL - 30_000)).toBe(true);
    t.clock.advance(SEEK_DELAY_MS);
    expect(starts(t)).toEqual(['live']);
    expect(t.player.archive.value).toBeNull();
    expect(t.controller.stops).toBe(0);
  });

  it('opens the track menu as AUDIO and SUBTITLES do, never over a card or with the player closed', async () => {
    const t = await playing(choose(1, null));
    t.player.openMenu('audio');
    expect(t.at()).toBe('tracks · audio 1');
    await t.press('BACK');
    expect(t.at()).toBe('player · actions 1');
    t.player.openMenu('text');
    expect(t.at()).toBe('tracks · text 0');
    await t.press('BACK');
    t.controller.set('failed', NOT_FOUND);
    t.player.openMenu('audio');
    expect(t.at()).toBe('player · card 0');
    t.player.close();
    t.player.openMenu('audio');
    expect(t.nav.top.id).toBe('live');
  });

  it('does nothing while "Still watching?" asks: its own buttons answer it', async () => {
    const t = live(open());
    t.clock.advance(4 * HOUR);
    expect(t.player.still.value).not.toBeNull();
    const plays = t.controller.plays.length;
    t.player.zap(1);
    expect(t.player.playPause()).toBe(false);
    expect(t.player.seek(WALL + 4 * HOUR - 10 * MIN)).toBe(false);
    t.player.openMenu('audio');
    t.clock.advance(ZAP_DELAY_MS + SEEK_DELAY_MS);
    await flush();
    expect(t.player.target.value).toBe(4);
    expect(t.controller.pauses).toEqual([]);
    expect(t.player.archive.value).toBeNull();
    expect(t.controller.plays).toHaveLength(plays);
    expect(t.at()).toBe('player · card 0');
  });

  it('holds a channel live on a click on its live seek bar, as OK on it does (W1)', () => {
    const t = live(open());
    expect(t.player.liveSeek.value).toEqual(ON_AIR);
    expect(t.player.screen.value!.click('seek', 0)).toBe(true);
    expect(t.player.holding.value).toBe(true);
    expect(t.controller.pauses).toEqual(['pause']);
    expect(t.player.archive.value).toEqual(ON_AIR);
  });
});

describe("the portrait player's box (RELAY step 103c1)", () => {
  const top: Rect = { x: 0, y: 24, width: 360, height: 202.5 };
  const listBox: Rect = { x: 1184, y: 134, width: 640, height: 360 };

  it('draws the open player\'s stream in the box, the whole screen again on null; nothing while closed', () => {
    const t = setup();
    t.player.frame(top);
    expect(t.controller.boxes).toEqual([]);
    t.player.show(2);
    t.player.frame(top);
    t.player.frame(null);
    t.player.frame(top);
    expect(t.controller.boxes).toEqual([top, null, top]);
  });

  it('clears the box on close: a stop, or Back into the list\'s box after it', async () => {
    const stopped = setup();
    stopped.player.show(2);
    stopped.player.frame(top);
    stopped.player.close();
    expect(stopped.controller.boxes).toEqual([top, null]);
    // Closed with no box: nothing more to clear.
    stopped.player.show(3);
    stopped.player.close();
    expect(stopped.controller.boxes).toEqual([top, null]);

    const kept = setup('ltr', { keep: () => listBox });
    kept.player.show(3);
    kept.controller.set('playing');
    kept.player.frame(top);
    await kept.key('BACK');
    await kept.key('BACK');
    expect(kept.player).toMatchObject({ open: { value: false }, previewing: { value: 3 } });
    expect(kept.controller.boxes).toEqual([top, null, listBox]);
  });
});
