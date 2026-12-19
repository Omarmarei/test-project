import type { ReadonlySignal, Signal } from '@preact/signals';
import { effect, signal, untracked } from '@preact/signals';
import type { CatalogItem, ContentKey } from '@lablo/core';
import type { EpgNowNext } from '@lablo/data';
import type { Intent, LifecycleEvent } from '@lablo/platform-api';
import { DIGIT_INTENTS } from '@lablo/platform-api';
import type { PictureMode, PlayerStatus, PlayOptions, PlayRequest, Rect, StreamStats, SubtitleView } from '@lablo/player';
import { NO_TRACKS, nextPicture, streamCandidates } from '@lablo/player';
import type { ColourKey, Focus, Navigator, Screen, ZoneSpec } from '@lablo/ui';
import type { Refusal } from '../gate/gate-state';
import type { LiveRow, Timers } from '../live/live-state';
import { mark } from '../marks';
import { SAVE_EVERY_MS } from '../movies/movie-progress';
import type { ArchiveProgramme } from './catchup';
import { MOVIE_STEP_MS, SEEK_STEP_MS, seekStep } from './catchup';
import type { FavouriteHost, FavouriteMenu } from './favourite-menu';
import { createFavouriteMenu } from './favourite-menu';
import type { RadioCard } from './radio';
import { channelRequest, radioCard } from './radio';
import type { StreamInfoPanel } from './stream-info';
import { createStreamInfo } from './stream-info';
import type { SubtitleSize, TrackMenu, TrackSection } from './track-menu';
import { createTrackMenu } from './track-menu';
import type { SleepControl, SleepTimer, StillPrompt, StillReason } from './watch-guard';
import { DEFAULT_STILL_HOURS, createWatchGuard, nextSleep } from './watch-guard';
import { asInfoBar } from './info-bar';

/**
 * The player (RELAY step 20a, architecture.md §2 "Zapping"): the full-screen route that OK on a
 * channel of the live screen opens. It is a screen on the live screen's navigator:
 *
 *   actions  (the info bar's buttons: "Previous channel", "Audio and subtitles", "Picture",
 *            "Favourites", "Edit"; a movie's: "Audio and subtitles", "Stream info", "Picture")
 *   card     (the error card's "Try again", "Channels" and "Help", only once the player gave up)
 *
 * - **Zapping:** CH+/CH− and UP/DOWN move through the list the live screen showed, wrapping at
 *   its ends. The info bar shows the new channel at once; its stream opens `ZAP_DELAY_MS` after
 *   the last key, so a run of presses opens only the channel it ends on.
 * - **Number entry:** digits collect for `DIGITS_MS` (OK ends it early, Back cancels it), then the
 *   channel with that number opens, or a note says no channel has it.
 * - **Previous channel:** PRE-CH, or the info bar's button: the channel watched before this one.
 * - **The info bar** shows on open, on a zap and on INFO, and hides "Info bar stays"'s seconds
 *   (step 96n1; 5 until set) after the last key once the stream has a picture. The error
 *   card keeps it up.
 * - **Back** (or STOP) closes the player: playback stops, and the live list's focus goes to the
 *   channel that played. Back during number entry only cancels the entry; Back while the bar is up
 *   and would hide by itself (a picture playing, step 96n1) only hides it, on a movie too.
 * - **The Guide key** (step 39a): on a channel, the player closes as Back does when the app says
 *   the key acts over the screen it opened on (`toGuide`), and the app then shows the guide on
 *   the channel's row. A movie takes it and does nothing.
 * - **The colour keys** (step 39b), on a channel: red is the star (the favourites panel), green
 *   the Guide key, yellow the previous channel (as PRE-CH). A movie takes them and does nothing.
 * - The controller comes from `player()`, made on the first play (the stage and the engines with
 *   it). Its states give "Connecting…", the "Reconnecting…" badge and the error card.
 * - **The track menu** (step 20b, `track-menu.ts`): the info bar's "Audio and subtitles", or the
 *   remote's audio (MTS) and subtitle (Caption) keys. The info bar hides while it shows; the menu
 *   closes when the player gives up (the card shows) or closes.
 * - **The subtitles** (step 20b2b): what the controller says to draw (`subtitles`), in the size
 *   the menu sets; the menu's timing goes to the controller, which keeps it per content (20c1).
 * - **The start on the last channel** (step 20c1): `resume` opens the player on a channel the
 *   list doesn't have yet (the profile's), plays it at once, and moves to its row once the list
 *   finds it (`locate`). Until then the info bar shows the profile's row, and zapping starts once
 *   the list is in. `tuned` tells the app each channel whose stream opens, with its row.
 * - **The stream info** (step 20c2a, `stream-info.ts`): "Stream info" turns the panel on and off
 *   (a channel's is the first row of its "Edit" panel since step 96n2, W3; a movie's is on its
 *   bar); it stays through zaps and goes when the player closes. Each play asks only
 *   for the formats the source's account allows (`outputFormats`).
 * - **The picture** (step 20c2b): the info bar's "Picture" goes round the modes the engine can
 *   show (fit, zoom, stretch, 4:3; no zoom on AVPlay), for every channel from then on. The
 *   controller gets the kept mode when it is made (`picture`), and each change is kept (`pictured`).
 *   Settings › "Player" (step 38d3) sets it and the subtitles' size here too (`setPicture`,
 *   `setSubtitleSize`), and lists the engine's modes (`pictureModes`, which makes the controller).
 * - **The clock over the video** (step 39a): Settings › "Player"'s "Clock while watching" turns
 *   it on (`setWatchClock`, kept by `watchClocked`); the screen shows the time while the info bar
 *   is hidden.
 * - **A catalog refresh while it plays** (step 22a): `listChanging` comes before the live screen's
 *   list is replaced. The channel playing stays pinned at its row and the stream isn't touched;
 *   `locate` then moves it (and the previous channel) to their rows in the new list.
 * - **Catch-up** (step 25a): `catchup` opens the player on a channel and plays a programme gone by
 *   from its archive (`catchupRequest`, the app's). The info bar shows that programme (`archive`)
 *   instead of the live now/next. A zap, a number, the previous channel or the card's "Channels"
 *   leave it; the card's "Try again" plays the programme again. A catch-up play doesn't change
 *   the profile's last channel (`tuned`): the start always plays live.
 * - **Catch-up's controls** (step 25d): the info bar gains a seek bar (zone `seek`, above the
 *   buttons; UP and DOWN move between them, CH+/CH− still zap). It shows the position: the time
 *   from the programme's start, its length, and the time it aired there (`position`).
 *   - **Pause:** OK on the seek bar or with the bar hidden, and PLAY/PAUSE.
 *   - **Seeking:** LEFT/RIGHT (on the seek bar or with the bar hidden) and FF/RW, in steps that
 *     grow while a key is held (`seekStep`); a run of presses makes one seek `SEEK_DELAY_MS` after
 *     the last. An HLS archive seeks inside the stream; any other stream plays again from the new
 *     start, cut to the minute. Back stops at the programme's start, forward at its last minute;
 *     forward past now goes live. The media timeline runs left to right in every language.
 *   - **The programme's end:** a stream that plays on (`shift`, Flussonic's `timeshift_abs`)
 *     moves the info bar on to the programme aired then (`programmeAt`); a stream that ends shows
 *     a card, "The programme has ended", with "Watch live" and "Back to the guide".
 * - **A movie** (step 26c): `movie` opens the player on a movie from its details and plays its
 *   request (`mode: 'vod'`). The info bar shows the movie and the seek bar over its media time and
 *   length (the engine's once it knows it, else the panel's), and its buttons lose "Previous
 *   channel". Pause and seeking are catch-up's, inside the stream (`controller.seek`; a stream
 *   that can't plays again from there), with LEFT/RIGHT in `MOVIE_STEP_MS` steps; forward stops
 *   at the last step before the end. CH±, the digits and PRE-CH do nothing (decided in step 26c:
 *   a key that would end the film by mistake is worse than one that does nothing; Back leaves).
 *   Back closes the player onto the details (`MoviePlay.closed`), and so does the end's card,
 *   "The movie has ended", with "Back". The error card's "Try again" plays on from where it was.
 *   A movie never changes the live list, its focus or the last channel.
 * - **A movie's position** (step 26d): it plays from `MoviePlay.fromMs` ("Resume from 12:34"),
 *   and `progressed` hears where it is every `SAVE_EVERY_MS` while it plays, and when it fails,
 *   ends, is left or the app hides. While the app is hidden no position is read: the engine has
 *   let the stream go, and its clock says 0.
 * - **A show's episode** (step 27c1) plays as a movie does (`MoviePlay.episode`): the info bar
 *   names the show and the episode ("S1 E2 · title"), `progressed` hears the show's key too, and
 *   its end's card says the episode ended.
 * - **Auto-next** (step 27c2): at an episode's end the card offers the next one when its show has
 *   one (`MoviePlay.next`, asked once there: `upNext`), with "Play now" (focused) and "Back". It
 *   plays after `NEXT_COUNTDOWN_S` seconds, or at once on "Play now": the card goes and the next
 *   episode plays in the same player, from where it was left. "Back" (the button or the key)
 *   closes the player onto the details. The app hiding stops the countdown; the card stays.
 *   After the show's last episode the card has "Back" alone.
 * - **The config's `disable-playback`** (step 30c2b, `refusal`): every play reads it before the
 *   controller is asked (a channel, a zap, a number, the previous channel, catch-up, the start's
 *   last channel, a movie, an episode, auto-next). Refused, nothing plays (`plays` and the last
 *   channel stay) and the card "Playback is turned off" shows the rule's message with one button,
 *   "Channels" or "Back", which closes the player; the info bar stays up with it. When the rule
 *   arrives while the player is open, a movie's place is kept, the stream stops, the menu, a
 *   waiting zap or seek and the next episode's countdown go, and the card shows. A lift changes
 *   nothing by itself: the next play that goes through takes the card away.
 * - **The config's blocklist** (step 30c3b): the controller asks it before each stream opens (and
 *   on Tizen about the redirect probe's answer), and gives up on a blocked server with a `blocked`
 *   failure, which turns into the same refusal card with its own text (`BLOCKLIST_REFUSAL`). Each
 *   config answer (`blocklist`) has the controller ask again about the stream on show, in the
 *   player or in the live list's box (a blocked preview fails there, and OK plays afresh). The check
 *   is asynchronous: a blocked play has already counted in `plays` and become the last channel.
 * - **Favourites** (step 35c, `favourite-menu.ts`): the info bar's last button, a star, opens the
 *   favourites panel for the channel on the bar (the bar hides while it shows, as for the track
 *   menu). A movie has no star. The panel closes with the player, and when a card shows.
 * - **Edit channel** (step 36c): the info bar's last button, a pencil, opens settings.js's "Edit
 *   channel" menu over the player for the channel on the bar (`editChannel`), as the star opens
 *   the favourites. A movie has no pencil, nor a kids viewer's player (step 81e2, `kids`: Settings
 *   are an adult's). The menu closes with the player, and when a card shows.
 * - **"Help" on the error card** (step 96r2, L4; `options.help`): settings.js's page about the
 *   failure over the player: the error codes, or "A channel doesn't play" with no internet. Back
 *   returns to the card; the page closes when the card goes (the network came back), when the
 *   config refuses playback, and with the player. A kids viewer's card has no "Help".
 * - **"Start over"** (step 66c): while a channel plays live and its programme on air can be watched
 *   from its start (`startOver`), the info bar has one more button, last (`START_OVER_ACTION`),
 *   drawn at the end of the programme's line: the row of buttons has no room for it. It follows the
 *   bar's channel (a waiting zap's too), the list's now/next and its minute (`listed`), and goes
 *   while a catch-up plays; the focus on it falls back to the pencil. OK plays the programme from
 *   the archive (`catchup`'s path, so 66b's live edge takes over at the archive's end).
 * - **Pause on live** (step 66d): PLAY_PAUSE on a channel playing live with a picture holds it: the
 *   engine pauses on its picture (the controller lets the screensaver come, as Samsung's
 *   certification wants on a pause). With catch-up (`heldProgramme`: the programme on air then)
 *   the info bar shows that programme as a paused catch-up at the pause time, with no new stream;
 *   PLAY_PAUSE or OK on the seek bar plays it from the archive from the pause minute, and the seek
 *   keys are the catch-up's. Without, PLAY_PAUSE plays the channel live again with a hint
 *   (`liveAgain`). Any play ends the hold, and so does the controller leaving the pause by itself
 *   (the app's return reopens the stream live; a failure). While a catch-up is a hold or was asked
 *   for on air (a start over, a resume), `behind` says how many minutes behind live it is.
 * - **Rewind on live** (step 66e): RW, or LEFT while the bar is hidden, on a channel playing live
 *   with catch-up shows the programme on air (`heldProgramme` at now) as a catch-up over the live
 *   stream, with a seek waiting a step back (to the programme's start at most); the archive plays
 *   from the target's minute once the keys rest. FF or RIGHT back to now before then leaves it
 *   live with no new play, and so does anything else that drops the waiting seek. While a
 *   catch-up came from live (a hold, a rewind, a play asked for on air), the info bar has "Go
 *   live", one more button, last (`GO_LIVE_ACTION`), drawn at the end of the seek bar's row: it
 *   plays the bar's channel live.
 * - **Catch-up from live, its edge cases** (step 66f): a catch-up that came from live (asked while
 *   its programme was on air, and every play that carries it on: a seek, a play-on, the run-on, a
 *   step back) is a chain (`liveChain`), which "behind live", "Go live" and the live edge read.
 *   - **Refused** (it failed before its first frame with a provider failure that isn't the
 *     account's: a provider rarely says 404 through a `<video>`): within `NEWEST_MS` of now it
 *     plays one minute further back, once per ask, while that stays in the programme; else, or
 *     refused again, the channel plays live with a hint (`notYet`). Each refusal within
 *     `NEWEST_MS` teaches the source its lag (for the app's run): later catch-ups start at least
 *     that far behind now (never before their programme), and the source's live edge grows to it.
 *   - **A hold with catch-up outlives its stream:** when the controller leaves the pause by itself
 *     (a provider that dropped the paused connection, the app's return, a failure), the stream
 *     stops and the hold stays (`holding`); resume plays the archive from the pause minute.
 *   - **The run-on:** at its programme's end it plays on into the next programme (`programmeAt`),
 *     or live when that end is within the live edge; without a next programme, the end card.
 *   - **A reconnect near now** (a player that sends no `ended` at an archive's end stalls there)
 *     goes live: the archive has nothing newer.
 * - **"Still watching?" and the sleep timer** (step 39c, `watch-guard.ts`): after the set hours
 *   with no key (`activity`: every key the remote sends, on any screen), or when the sleep timer
 *   ends, a prompt takes the card's zone with "Keep watching" (focused) and the cards' way out.
 *   The menus over the player, a number being typed, a seek that waits and the info bar make room
 *   for it, and the bar stays hidden under it. OK presses its focused button, LEFT and RIGHT move
 *   between the two, STOP closes the player; any other key, Back included, is "Keep watching" and
 *   does nothing else. After `PROMPT_SECONDS` the player closes as Back does. A card wins: the
 *   prompt waits under the error, end or refusal card and shows once it goes. The app hiding
 *   takes the prompt away and stops the counts.
 * - **A preview left resting** (step 67d2): the live list's preview, or a stream Back kept in the
 *   box, counts as the player does, from its start. After the hours with no key, or at the sleep
 *   timer's end, it ends with no prompt (the provider's connection is free and the screensaver may
 *   come), and the app hears why (`previewRested`).
 */

/** The info bar's stream opens this long after the last zap key. */
export const ZAP_DELAY_MS = 350;
/** Digits collect for this long after the last one. */
export const DIGITS_MS = 1500;
/** The most digits number entry takes: big panels number channels past 9,999 (10214 on the Samsung TV, RELAY step 39s7). */
export const MAX_DIGITS = 5;
/** "No channel 57" stays this long. */
export const MISSING_MS = 2000;
/** A hint over the bar stays this long (step 66d); the bar's own time is "Info bar stays" (`DEFAULT_INFO_BAR` until set). */
export const INFO_MS = 5000;
/** A catch-up seek happens this long after the last seek key (step 25d): a run of presses makes one. */
export const SEEK_DELAY_MS = 600;
/** Seek keys closer than this make one held key's run. */
export const HOLD_MS = 300;
/** The catch-up's position is read this often. */
export const POSITION_MS = 1000;
/**
 * A catch-up this far past its programme's end plays on (a stream that ends stops at the end:
 * its `ended` comes before the position gets this far).
 */
export const PLAY_ON_MS = 5000;
/**
 * Start over (step 66b): an archive asked for while its programme was on air holds what had aired
 * then. When it ends this close to now (or more), it goes live; further behind, it plays on.
 */
export const LIVE_EDGE_MS = 120_000;
/**
 * Step 66f: a catch-up from live refused this close to now (or closer) is the provider's lag: it
 * steps a minute further back, and the source learns the lag. Further back, a refusal is the
 * archive's own gap: live, with the hint.
 */
export const NEWEST_MS = 600_000;
/** The failure codes of the account's own problems (`accountProblemCode`): never a refused archive (step 66f). */
const ACCOUNT_CODES: readonly string[] = ['PRV-AUTH', 'PRV-EXPIRED', 'PRV-BLOCKED', 'PRV-MAX-CONNECTIONS'];

/** The next episode plays this many seconds after an episode's end (step 27c2). */
export const NEXT_COUNTDOWN_S = 10;
/** The countdown's step. */
export const NEXT_TICK_MS = 1000;

const MINUTE_MS = 60_000;

/** Where a catch-up is (step 25d). */
export interface ArchivePosition {
  /** The time it aired at the position, or where a waiting seek goes (epoch ms). */
  readonly time: number;
  /** A seek waits for the keys to rest. */
  readonly seeking: boolean;
  /** The waiting seek goes past now: the live channel. */
  readonly live: boolean;
}

/** The channel list the player zaps through: the live screen's category on show. */
export interface ZapList {
  /** Channels in the list. */
  count(): number;
  /** Row `index` when its chunk is loaded, else `null`. */
  row(index: number): LiveRow | null;
  /** Row `index`, reading its chunk when needed (`null`: not in the list). */
  load(index: number): Promise<LiveRow | null>;
  /**
   * The row of the channel numbered `n` (`-1`: no channel has it), or the channel itself when no
   * row holds it (step 36b: one the user hid): it plays over the list.
   */
  find(n: number): Promise<number | LiveRow>;
  /** The row of channel `key` once the list is in, looked for from row `guess` (`-1`: not in it). */
  locate(key: ContentKey, guess: number): Promise<number>;
  /** A channel's now/next, once asked. */
  guide(key: ContentKey): EpgNowNext | undefined;
  /** Asks a channel's now/next (the info bar of a channel the list never showed). */
  askGuide(key: ContentKey): void;
}

/** What the player needs of `PlayerController`. */
export interface PlayerLike {
  readonly status: PlayerStatus;
  subscribe(listener: (status: PlayerStatus) => void): () => void;
  /** Plays `req` (a movie from `startMs`: step 26c). */
  play(req: PlayRequest, opts?: PlayOptions): Promise<void>;
  stop(): Promise<void>;
  selectAudio(id: string): Promise<boolean>;
  selectText(id: string | null): Promise<boolean>;
  readonly subtitles: SubtitleView;
  subscribeSubtitles(listener: (view: SubtitleView) => void): () => void;
  /** The content playing's subtitle timing (a play sets the content's). */
  readonly subtitleDelay: number;
  setSubtitleDelay(ms: number): void;
  /** The stream on show's figures (`null`: no picture), for the stream info. */
  stats(): StreamStats | null;
  /** The picture modes the engine can show. */
  readonly pictureModes: readonly PictureMode[];
  /** Shows every stream in `mode` from now on; returns the mode shown (`fit` for one the engine lacks). */
  setPicture(mode: PictureMode): PictureMode;
  /** Pauses a playing stream, and plays a paused one on (step 25d). */
  pause(): void;
  resume(): void;
  /** The stream on show's media time (ms; 0 without a picture). */
  positionMs(): number;
  /** Seeks inside the VOD or catch-up stream on show (`false`: it can't, or the engine refused). */
  seek(ms: number): Promise<boolean>;
  /** The VOD stream on show's length (ms; 0: not known, or no picture). */
  durationMs(): number;
  /** Asks the config's blocklist again about the stream on show (step 30c3b: a config refresh). */
  checkBlocklist(): void;
  /** Draws every stream inside `box` from now on (step 67a; `null`: the whole screen), the stream playing on. */
  setPreview(box: Rect | null): void;
}

/** A show's episode (step 27c1): the show, and the episode's season, number and title, for the info bar. */
export interface EpisodeMark {
  readonly show: CatalogItem;
  readonly season: number;
  readonly number: number;
  /** The panel's title (`''`: none). */
  readonly title: string;
  /** Whether the panel lists an episode after it (step 27d): a watched show stays in "Continue watching" only then. */
  readonly more: boolean;
}

/** A movie to play (step 26c), from its details. */
export interface MoviePlay {
  readonly item: CatalogItem;
  /** Its request (`mode: 'vod'`, the movie's URL). */
  readonly request: PlayRequest;
  /** Where it starts (ms of its media time, step 26d: "Resume from"; absent: its start). */
  readonly fromMs?: number;
  /** Its length from the panel's details (ms; `null`: not known). */
  readonly lengthMs: number | null;
  /** The player closed (Back, or the end's "Back"): the details show again. */
  readonly closed: () => void;
  /** A show's episode (step 27c1; absent: a movie). */
  readonly episode?: EpisodeMark;
  /** The episode after this one (step 27c2), asked at its end (`null`: the show's last; absent: a movie). */
  readonly next?: () => MoviePlay | null;
}

/** The next episode, offered at an episode's end (step 27c2). */
export interface UpNext {
  readonly play: MoviePlay;
  /** Seconds before it plays (`null`: the countdown stopped, as the app hid). */
  readonly seconds: number | null;
}

/** The movie playing (step 26c). */
export interface PlayingMovie {
  readonly item: CatalogItem;
  /** Its length: the engine's once it knows it, else the panel's (ms; `null`: neither knows). */
  readonly lengthMs: number | null;
  /** Where its last play started (ms of its media time, step 26d; 0: its start). */
  readonly fromMs: number;
  /** A show's episode (step 27c1; `null`: a movie). */
  readonly episode: EpisodeMark | null;
}

/** Number entry: the digits typed, then the search, then (maybe) "no channel has it". */
export interface NumberEntry {
  readonly digits: string;
  readonly phase: 'typing' | 'finding' | 'missing';
}

export interface PlayerOptions {
  /** The live screen's navigator: the player is a screen on it. */
  readonly nav: Navigator;
  readonly list: ZapList;
  /** The app's controller (made on the first call). */
  readonly player: () => PlayerLike;
  /** The player route is on or off: the app makes the page transparent over the stage. */
  readonly chrome: (on: boolean) => void;
  /**
   * The live list's preview (step 67b) opens or closes its hole: the app makes the page
   * transparent over the stage around the live screen's box.
   */
  readonly previewChrome?: (on: boolean) => void;
  /**
   * The live list's preview ended by itself (step 67d2): no key for "Still watching?"'s hours
   * (`idle`), or the sleep timer ended (`sleep`). The list waits for a key before it previews again.
   */
  readonly previewRested?: (reason: StillReason) => void;
  /**
   * A prayer alert's pause ended the live list's preview, and its end gives it back (step 69e2b):
   * the list previews its focused channel again after its rest.
   */
  readonly previewAgain?: () => void;
  /**
   * The player closed; `index` is the row that played last (the live list focuses it). `kept`:
   * BACK kept its stream on in the live list's box (step 67c, `keep`).
   */
  readonly closed: (index: number, kept: boolean) => void;
  /**
   * BACK from a live channel (step 67c): the box its stream goes on in (the live list's preview, a
   * place on the 1920x1080 screen), or `null`: it stops, as ever. Asked only for a live stream
   * that is still on (not failed, ended or paused) of a row of the list.
   */
  readonly keep?: (index: number, row: LiveRow) => Rect | null;
  /** A channel's stream opened: row `index` of the list (step 20c1: the app keeps the last channel). */
  readonly tuned?: (row: LiveRow, index: number) => void;
  /** A source's `allowed_output_formats` (step 20c2a; `null`: not known, every format is tried). */
  readonly outputFormats?: (src: string) => readonly string[] | null;
  /** The subtitles' size to start with (the profile's). */
  readonly subtitleSize?: SubtitleSize;
  /** The subtitles' size changed (the app keeps it). */
  readonly sized?: (size: SubtitleSize) => void;
  /** The picture's mode to start with (the profile's; default `fit`). */
  readonly picture?: PictureMode;
  /** The user chose another picture mode (the app keeps it). */
  readonly pictured?: (mode: PictureMode) => void;
  /** "Clock while watching" to start with (step 39a: the profile's; default off). */
  readonly watchClock?: boolean;
  /** Settings › "Player" turned the clock on or off (the app keeps it). */
  readonly watchClocked?: (on: boolean) => void;
  /** "Still watching?" (step 39c): the hours without a key before it asks (the profile's; `null`: never; default `DEFAULT_STILL_HOURS`). */
  readonly stillHours?: number | null;
  /** Settings › "Player" chose other hours (the app keeps them). */
  readonly stillSet?: (hours: number | null) => void;
  /** "Info bar stays" (step 96n1, W4): the seconds the bar stays after the last key (the profile's; one of `info-bar.ts`'s `INFO_BAR_SECONDS`, else its default). */
  readonly infoBar?: number;
  /** Settings › "Player" chose other seconds (the app keeps them). */
  readonly infoBarSet?: (seconds: number) => void;
  /**
   * The Guide key on a channel (step 39a), given the id of the screen the player opened over:
   * `null` when the key does nothing there; else what follows once the player has closed onto
   * row `index` (as Back closes it).
   */
  readonly toGuide?: (under: string) => ((index: number) => void) | null;
  /**
   * A programme's request from a channel's archive (step 25a; `null`: its URL can't carry one),
   * from its start, or from `from` (epoch ms, a whole minute: step 25d's seek by URL).
   */
  readonly catchupRequest?: (row: LiveRow, programme: ArchiveProgramme, from?: number) => PlayRequest | null;
  /** The programme `row`'s channel aired at `at` (epoch ms; step 25d: a catch-up playing on past its programme). */
  readonly programmeAt?: (row: LiveRow, at: number) => Promise<ArchiveProgramme | null>;
  /**
   * "Start over" (step 66c): the programme on air on `row`'s channel when it can be watched from
   * its start out of the channel's archive (`null`: no now/next, no catch-up, or none on air).
   * Asked again whenever `listed` changes.
   */
  readonly startOver?: (row: LiveRow) => ArchiveProgramme | null;
  /** Changes when the list's rows or now/next arrive, and on its minute tick (step 66c: the info bar's "Start over" follows it). */
  readonly listed?: ReadonlySignal<unknown>;
  /**
   * Pause on live (step 66d): the programme on air on `row`'s channel at `at` (epoch ms, the pause)
   * when its archive can play it from there (`null`, or absent: a plain pause). Rewind on live
   * (step 66e) asks it for now: `null`, or absent, and RW and LEFT do what they did.
   */
  readonly heldProgramme?: (row: LiveRow, at: number) => ArchiveProgramme | null;
  /**
   * The live seek bar (step 96o2, W1): the programme on air on `row`'s channel at `at` (epoch ms,
   * now) when its archive can play it back, as `heldProgramme` answers (`null`, or absent: no live
   * seek bar). Asked on every change of the channel, its state and `listed`, and every second while
   * the bar shows it, so apart from `heldProgramme`, which a pause and a rewind ask.
   */
  readonly liveProgramme?: (row: LiveRow, at: number) => ArchiveProgramme | null;
  /**
   * The bar opened onto the live seek bar (step 96o2b): OK, INFO or RIGHT with the bar hidden, focus
   * on its timeline, where Left rewinds and OK pauses. Main offers the key strip's tip (`catchup-keys`).
   */
  readonly liveSeekOpened?: () => void;
  /**
   * The focus rests on a bar's button with a colour key's mark (step 96o3, W2: `ACTION_KEYS`, a
   * "Previous channel" that does something), the bar up. Told at each landing; main offers the key
   * strip's tip (`colour-keys`), which shows once.
   */
  readonly colourKeyFocused?: () => void;
  readonly timers?: Timers;
  /** The clock the stream info measures its rates by, and held keys are timed by (ms; default `Date.now`). */
  readonly now?: () => number;
  /** The wall clock (epoch ms; default `Date.now`): a catch-up seek past it goes live. */
  readonly clock?: () => number;
  /**
   * A movie's position (step 26d): every `SAVE_EVERY_MS` while it plays, and when it fails, ends
   * (`ended`), is left or the app hides. The app keeps it (`movie-progress.ts`). A show's episode
   * (step 27c1) comes with its show's key, and whether an episode comes after it (step 27d).
   */
  readonly progressed?: (item: CatalogItem, positionMs: number, lengthMs: number | null, ended: boolean, show?: ContentKey, more?: boolean) => void;
  /**
   * A movie or an episode started playing (step 92c, "Watched"): once per play from its details or
   * the next episode, at its first `playing`; a retry of the same one ("Try again", a seek the
   * stream couldn't make, the app's return) says nothing again. An episode comes with its show's key.
   */
  readonly started?: (item: CatalogItem, show?: ContentKey) => void;
  /** The app's visibility (`Platform.onLifecycle`): a movie's position is saved as the app hides. */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  /**
   * The TV's network came back (step 42a: the app's `networkReturns`, an `online` that held): while
   * the internet's error card (`NET-OFFLINE`) shows in the open player, and the app is not hidden,
   * it plays again as the card's "Try again" does. Not a key, so "Still watching?" counts on.
   */
  readonly networkBack?: (listener: () => void) => () => void;
  /** The config's rule refusing playback (step 30c2b): read before every play, and followed while the player is open. */
  readonly refusal?: ReadonlySignal<Refusal | null>;
  /**
   * Changes with each config answer (step 30c3b: the blocklist may have changed): while the
   * player is open, or the live list's box plays a stream (its preview, or one Back kept), the
   * controller asks about the stream on show again.
   */
  readonly blocklist?: ReadonlySignal<unknown>;
  /** The favourites panel's app side (step 35c; absent: the star does nothing). */
  readonly favourites?: FavouriteHost;
  /** "Edit channel" (step 36c, settings.js's; absent: the pencil does nothing). */
  readonly editChannel?: ChannelEditHost;
  /** Help over the player (step 96r2, settings.js's; absent: the error card has no "Help"). */
  readonly help?: PlayerHelpHost;
  /** A kids viewer watches (step 81e2): the info bar has no pencil, the error card no "Help". */
  readonly kids?: boolean;
}

/** Help over the player (step 96r2): settings.js's page about the failure on the card, which main opens and closes. */
export interface PlayerHelpHost {
  /** Opens the page about `topic`; `stop` runs on STOP in it (the player closes). */
  open(topic: 'codes' | 'play', stop: () => void): void;
  /** Closes it, if it shows. */
  close(): void;
}

/** "Edit channel" over the player (step 36c): settings.js's menu, which main opens and closes. */
export interface ChannelEditHost {
  /**
   * Opens it for `item`; `closed` runs once it closes, `stop` on STOP in it (the player closes),
   * `streamInfo` on its "Stream info" row (step 96n2, W3: the panel on or off, after it closed),
   * `sleep` for its "Sleep timer" row (step 96n3, W5).
   */
  open(item: CatalogItem, closed: () => void, stop: () => void, streamInfo: () => void, sleep: SleepControl): void;
  /** Closes it, if it shows (the player closing, or a card). */
  close(): void;
}

/**
 * The card's refusal when the config's blocklist refuses the stream's server (step 30c3b). No
 * rule has its id (rule ids are lowercase), so the card tells it apart (`data-rule`).
 */
export const BLOCKLIST_REFUSAL: Refusal = { id: 'BLOCKLIST', message: null };

export interface Player {
  /** The player shows. */
  readonly open: ReadonlySignal<boolean>;
  /** Its screen on the navigator, while it shows. */
  readonly screen: ReadonlySignal<Screen | null>;
  /** The row the info bar shows (it leads the stream while a zap waits). */
  readonly target: ReadonlySignal<number>;
  /** The row whose stream was opened last (`-1`: none yet). */
  readonly playing: ReadonlySignal<number>;
  /** The row watched before (`-1`: none). */
  readonly previous: ReadonlySignal<number>;
  readonly status: ReadonlySignal<PlayerStatus>;
  readonly info: ReadonlySignal<boolean>;
  readonly entry: ReadonlySignal<NumberEntry | null>;
  /** Streams opened since the app started (the e2e checks the debounce with it). */
  readonly plays: ReadonlySignal<number>;
  /** The audio and subtitle menu over the player (it also holds the subtitles' size and timing). */
  readonly menu: TrackMenu;
  /** The favourites panel over the player (step 35c; `null`: no `favourites` option). */
  readonly favourites: FavouriteMenu | null;
  /** The subtitles to draw now. */
  readonly subtitles: ReadonlySignal<SubtitleView>;
  /** The stream info panel (on and off, and its figures). */
  readonly streamInfo: StreamInfoPanel;
  /** The picture's mode on show (the kept one until the controller is made). */
  readonly picture: ReadonlySignal<PictureMode>;
  /** The picture modes the engine can show (step 38d3: Settings › "Player"; makes the controller). */
  pictureModes(): readonly PictureMode[];
  /** Shows every stream in `mode` from now on, as the info bar's "Picture" does, and keeps it (`pictured`). */
  setPicture(mode: PictureMode): void;
  /** The subtitles' size from now on, as the track menu's "Size" does, kept (`sized`). */
  setSubtitleSize(size: SubtitleSize): void;
  /** "Clock while watching" (step 39a): the time over the video while the info bar is hidden. */
  readonly watchClock: ReadonlySignal<boolean>;
  /** The error card has "Help" (step 96r2). */
  readonly helps: boolean;
  /** Turns the clock over the video on or off from now on, kept (`watchClocked`). */
  setWatchClock(on: boolean): void;
  /** "Still watching?" (step 39c; `null`: not asked now): why it asks, and the seconds before the player closes. */
  readonly still: ReadonlySignal<StillPrompt | null>;
  /** The hours without a key before it asks (`null`: never). */
  readonly stillHours: ReadonlySignal<number | null>;
  /** Other hours from now on, kept (`stillSet`). */
  setStillHours(hours: number | null): void;
  /** "Info bar stays" (step 96n1, W4): the seconds the info bar stays after the last key. */
  readonly infoBar: ReadonlySignal<number>;
  /** Other seconds from the bar's next showing, kept (`infoBarSet`). */
  setInfoBar(seconds: number): void;
  /** The sleep timer (step 39c; `null`: off): for the app's run only. */
  readonly sleep: ReadonlySignal<SleepTimer | null>;
  /** Sets the sleep timer to `minutes` from now (`null`: off). */
  setSleep(minutes: number | null): void;
  /** A remote key was pressed, on any screen (step 39c): "Still watching?" counts from it. */
  activity(): void;
  /** The programme playing from the archive (step 25a; `null`: live). */
  readonly archive: ReadonlySignal<ArchiveProgramme | null>;
  /**
   * Where the catch-up is (step 25d; `null`: live), read every `POSITION_MS`; in a movie (step 26c)
   * `time` is its media time (ms from its start).
   */
  readonly position: ReadonlySignal<ArchivePosition | null>;
  /**
   * Whole minutes (at least 1) behind live (step 66d), from the position (a waiting seek's target)
   * to now, while a catch-up is a hold or was asked for while its programme was on air (a start
   * over, a resume, their play-ons); `null` otherwise, and for a waiting seek past now.
   */
  readonly behind: ReadonlySignal<number | null>;
  /**
   * The live seek bar (step 96o2, W1; `null`: none): on a channel playing live with a picture whose
   * programme on air has catch-up, the bar shows that programme's timeline at the live edge (the
   * position: now, `live`, moved every `POSITION_MS` while the bar shows). OK on it holds the
   * channel, LEFT rewinds. The same programme keeps its object.
   */
  readonly liveSeek: ReadonlySignal<ArchiveProgramme | null>;
  /** A plain pause on live played on live (step 66d): the hint shows for `INFO_MS`. */
  readonly liveAgain: ReadonlySignal<boolean>;
  /** A catch-up from live refused, its step back too (step 66f): the channel plays live, and this hint shows for `INFO_MS`. */
  readonly notYet: ReadonlySignal<boolean>;
  /** PLAY_PAUSE holds the channel (step 66d), its stream paused or (step 66f) stopped under a hold with catch-up: the bar says "Paused". */
  readonly holding: ReadonlySignal<boolean>;
  /** The movie playing (step 26c; `null`: a channel). */
  readonly movie: ReadonlySignal<PlayingMovie | null>;
  /** The info bar's buttons, in order: a movie's have no "Previous channel". */
  readonly actions: ReadonlySignal<readonly PlayerAction[]>;
  /** The next episode at an episode's end (step 27c2; `null`: none offered). */
  readonly upNext: ReadonlySignal<UpNext | null>;
  /** The config's rule that refused the last play, or stopped the stream (step 30c2b; `null`: none). */
  readonly refused: ReadonlySignal<Refusal | null>;
  /** The radio card's last logo that failed to load (step 37b; `null`: none): the card shows the radio mark for it. */
  readonly failedLogo: ReadonlySignal<string | null>;
  /** The radio card's logo `url` failed to load. */
  logoFailed(url: string): void;
  /**
   * The radio card (step 37b; `null`: none): the channel whose stream plays, while it plays (a
   * waiting zap leaves it up, as it would a picture), never over a movie. Reads signals: a screen
   * that calls it draws again when they change.
   */
  radio(): RadioCard | null;
  /** The live list's row playing in its preview box (step 67b; `-1`: none), from the ask on. */
  readonly previewing: ReadonlySignal<number>;
  /** Previews opened since the app started (step 67b: the e2e checks the wait with it; `plays` leaves them out). */
  readonly previews: ReadonlySignal<number>;
  /**
   * Plays row `index` of the list inside `box` (step 67b: the live list's preview, a place on the
   * 1920x1080 screen) with the player's screen closed: no info bar, no hold, not the last channel
   * (`tuned`), not a play. The same row again moves only its box. Nothing while the player shows
   * or the config refuses playback.
   */
  preview(index: number, box: Rect): void;
  /** Ends the preview: its hole closes, the picture leaves the box, its stream stops. */
  endPreview(): void;
  /**
   * A prayer alert pauses what plays (step 69e2b): a movie, an episode or a catch-up pauses; a
   * channel playing live is held (66d); the live list's preview ends. `false`: nothing the alert
   * may pause (nothing plays, a card shows, or the viewer paused it already).
   */
  pauseForAlert(): boolean;
  /**
   * The alert's end plays on what `pauseForAlert` paused, while the pause is still the alert's: a
   * movie where it paused, a hold from the archive at the pause minute or live again (66d), the
   * preview after the list's rest (`previewAgain`). Nothing after another play, a close or a hold
   * that ended by itself.
   */
  resumeAfterAlert(): void;
  /** Opens the player on row `index` of the list and plays it at once. */
  show(index: number): void;
  /**
   * Opens the player on row `index` of the list and plays `programme` from the channel's archive
   * (step 25a); the channel live when its URL can't carry catch-up.
   */
  catchup(index: number, programme: ArchiveProgramme): void;
  /**
   * Opens the player on `row`, a channel the list may not have yet (the start's last channel,
   * step 20c1), plays it at once, and moves to its row when the list finds it from row `guess`.
   */
  resume(row: LiveRow, guess: number): void;
  /**
   * Opens the player on `row`, a channel the list on show doesn't hold (step 35d: its group is
   * hidden), pinned at row `guess` as `resume` pins one: zapping goes on through the list from
   * there. Unlike the start's, it is the last channel from now on (`tuned`).
   */
  over(row: LiveRow, guess: number): void;
  /** Opens the player on a movie (step 26c) and plays it; Back closes it onto the details. */
  playMovie(film: MoviePlay): void;
  /** Row `index` as the player shows it: the resumed channel until the list has found it. */
  row(index: number): LiveRow | null;
  /**
   * The list is about to be replaced by a refreshed catalog (step 22a; the old one can still be
   * read): the channel playing stays as it is, and moves to its row once the new list finds it.
   */
  listChanging(): void;
  /*
   * The keys' commands for a touch screen (step 102c), each as its key does it, while the player
   * shows and "Still watching?" isn't asking (nothing otherwise). STOP's is `close`; the info bar's
   * buttons and the cards' are its screen's `click`.
   */
  /** CH+ and CH−: the info bar `delta` rows on, its stream once `ZAP_DELAY_MS` passes with no other; never in a movie. */
  zap(delta: number): void;
  /** PLAY_PAUSE: a catch-up or a movie pauses or plays on; a channel live is held or played on (step 66d). `false`: nothing to pause. */
  playPause(): boolean;
  /**
   * A seek bar's point, `time` in the position's terms (a movie's media time, else the wall
   * clock): the keys' waiting seek set there (within the movie or the programme, live past the live
   * edge), played once `SEEK_DELAY_MS` passes with no other. A channel live is rewound first (step
   * 66e) when the programme on air has catch-up and `time` is behind the live edge. `false`: nothing
   * to seek (no programme with catch-up, a card).
   */
  seek(time: number): boolean;
  /** AUDIO and SUBTITLES: the track menu open at `section` (never over a card). */
  openMenu(section: TrackSection): void;
  /**
   * While the player is open, its stream draws inside `box` (RELAY step 103c1: a phone's portrait
   * player, the picture across the top), a place in the page's CSS pixels; `null`: the whole
   * screen again. The stream plays on. Nothing while the player is closed; its close clears it.
   */
  frame(box: Rect | null): void;
  close(): void;
  dispose(): void;
}

const IDLE: PlayerStatus = { state: 'idle', session: 0, key: null, container: null, attempt: 0, failure: null, tracks: NO_TRACKS };
const NO_SUBTITLES: SubtitleView = { feed: null, cues: [] };

/**
 * A channel's info bar buttons: "Previous channel", "Audio and subtitles", "Picture", "Favourites"
 * and "Edit" (step 96n2, W3: "Stream info" moved into Edit's panel).
 */
export const ACTIONS = 5;
/** The info bar's "Audio and subtitles". */
export const TRACKS_ACTION = 1;
/** The info bar's "Picture" (step 20c2b). */
export const PICTURE_ACTION = 2;
/** The info bar's "Favourites" (step 35c). */
export const FAVOURITE_ACTION = 3;
/** The info bar's "Edit" (step 36c; a word with the pencil since step 96n2): last, after the star. */
export const EDIT_ACTION = 4;
/** The info bar's "Start over" (step 66c): after the five, while the programme on air can start over; drawn on the programme's line. */
export const START_OVER_ACTION = 5;
/** The info bar's "Go live" (step 66e): after the five, while a catch-up came from live; drawn at the end of the seek bar's row. Never with "Start over". */
export const GO_LIVE_ACTION = 5;
/** A movie's "Stream info" (step 26c), its second button. */
export const MOVIE_STATS_ACTION = 1;
/** A movie's "Sleep timer" (step 96n3, W5; a channel's is in its Edit panel), its last button. */
export const MOVIE_SLEEP_ACTION = 3;

/** An info bar button. */
export type PlayerAction = 'previous' | 'tracks' | 'stats' | 'picture' | 'sleep' | 'favourite' | 'edit' | 'startOver' | 'goLive';
/** A channel's buttons (`ACTIONS` of them, at `TRACKS_ACTION`, `PICTURE_ACTION`, `FAVOURITE_ACTION` and `EDIT_ACTION`). */
export const CHANNEL_ACTIONS: readonly PlayerAction[] = ['previous', 'tracks', 'picture', 'favourite', 'edit'];
/** The bar's buttons a colour key presses too (step 39b), drawn with its mark (PlayerScreen). */
export const ACTION_KEYS: { readonly [action in PlayerAction]?: ColourKey } = { previous: 'yellow', favourite: 'red' };
/** A channel's buttons with "Start over" (step 66c), at `START_OVER_ACTION`. */
const START_OVER_ACTIONS: readonly PlayerAction[] = [...CHANNEL_ACTIONS, 'startOver'];
/** A channel's buttons with "Go live" (step 66e), at `GO_LIVE_ACTION`. */
const GO_LIVE_ACTIONS: readonly PlayerAction[] = [...CHANNEL_ACTIONS, 'goLive'];
/** A movie's (step 26c): no "Previous channel", no "Favourites", no "Edit channel"; "Sleep timer" last (step 96n3, W5: OK steps it). */
export const MOVIE_ACTIONS: readonly PlayerAction[] = ['tracks', 'stats', 'picture', 'sleep'];

function actionsZone(count: number): ZoneSpec {
  return { kind: 'list', id: 'actions', axis: 'horizontal', count, neighbours: { up: 'seek' } };
}

/** The catch-up's seek bar above the buttons (step 25d): one item, none while live. */
function seekZone(count: number): ZoneSpec {
  return { kind: 'list', id: 'seek', axis: 'horizontal', count, neighbours: { down: 'actions' } };
}

function cardZone(count: number): ZoneSpec {
  return { kind: 'list', id: 'card', axis: 'horizontal', count };
}

/**
 * A live channel's request: Xtream live tries `.ts`, then `.m3u8` (`streamCandidates`), only
 * those of the two the account's `allowed_output_formats` allow when it names either. A radio
 * channel's says its stream has no picture (step 37b).
 */
export function liveRequest(row: LiveRow, outputFormats: readonly string[] | null = null): PlayRequest {
  return channelRequest(row, 'live', streamCandidates(row.item.url, 'live', outputFormats));
}

/** Whether two requests ask for the same content at the same URLs, in the same order (step 67c). */
export function sameRequest(a: PlayRequest, b: PlayRequest): boolean {
  if (a.key !== b.key || a.candidates.length !== b.candidates.length) return false;
  for (let i = 0; i < a.candidates.length; i += 1) if (a.candidates[i]!.url !== b.candidates[i]!.url) return false;
  return true;
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createPlayer(options: PlayerOptions): Player {
  const { nav, list } = options;
  const timers = options.timers ?? defaultTimers;

  const open = signal(false);
  const screen = signal<Screen | null>(null);
  const target = signal(0);
  const playing = signal(-1);
  const previous = signal(-1);
  const status = signal<PlayerStatus>(IDLE);
  const info = signal(false);
  const entry = signal<NumberEntry | null>(null);
  const plays = signal(0);
  const previewing = signal(-1);
  const previews = signal(0);
  const subtitles = signal<SubtitleView>(NO_SUBTITLES);
  const picture = signal<PictureMode>(options.picture ?? 'fit');
  const watchClock = signal(options.watchClock === true);
  const infoBar = signal(asInfoBar(options.infoBar));
  const archive = signal<ArchiveProgramme | null>(null);
  const position = signal<ArchivePosition | null>(null);
  const behind = signal<number | null>(null);
  const liveAgain = signal(false);
  const notYet = signal(false);
  const holding = signal(false);
  /** The catch-up on the bar came from live (step 66e: "Go live" shows): set with `behind`. */
  const fromLive = signal(false);
  const liveSeek = signal<ArchiveProgramme | null>(null);
  const movie = signal<PlayingMovie | null>(null);
  // A kids viewer's buttons (step 81e2): the channel's without the pencil, each list made once (the effect below compares them).
  const helps = options.help !== undefined && options.kids !== true;
  const own = (list: readonly PlayerAction[]): readonly PlayerAction[] => (options.kids === true ? list.filter((action) => action !== 'edit') : list);
  const channelActions = own(CHANNEL_ACTIONS);
  const startOverActions = own(START_OVER_ACTIONS);
  const goLiveActions = own(GO_LIVE_ACTIONS);
  const actions = signal<readonly PlayerAction[]>(channelActions);
  const upNext = signal<UpNext | null>(null);
  const refused = signal<Refusal | null>(null);
  const failedLogo = signal<string | null>(null);
  const keyClock = options.now ?? Date.now;
  const wall = options.clock ?? Date.now;

  let controller: PlayerLike | null = null;
  const streamInfo = createStreamInfo({
    stats: () => (controller === null ? null : controller.stats()),
    timers,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  let unsubscribe: (() => void) | null = null;
  let unsubscribeSubtitles: (() => void) | null = null;
  let zapTimer: unknown = null;
  let entryTimer: unknown = null;
  let infoTimer: unknown = null;
  /**
   * The resumed channel, shown at row `index` until the list finds it (step 20c1); dropped when
   * another row plays.
   */
  /**
   * A channel at its row before the list has it (`resume`, or one kept through a re-read), or one
   * the list doesn't hold (`over`, which `tune`s it). A signal, so a screen drawing the pinned row
   * draws again when the list's row takes over (step 36c: an edit's re-read shows the new name).
   */
  const pin = signal<{ readonly index: number; readonly row: LiveRow; readonly tune?: boolean } | null>(null);
  /** The resumed channel's first frame is still to be marked. */
  let resumeFrame = false;
  /** Bumps on every play, close and entry: late row reads and searches are dropped. */
  let seq = 0;
  /** The card's zone has its buttons. */
  let carded = false;
  /** The id of the screen the player opened over (step 39a: the Guide key). */
  let under = '';
  /** The catch-up stream's start (epoch ms at its media time 0), and where it was last seen (step 25d). */
  let streamFrom = 0;
  let lastAt = 0;
  /** A seek waiting for the keys to rest: where it goes, or the live channel. */
  let seekTo: number | null = null;
  let seekLive = false;
  let seekTimer: unknown = null;
  /** The live seek bar's time moves on while the bar shows it (step 96o2, W1). */
  let liveTimer: unknown = null;
  /** The bar shows and opened onto the live seek bar (step 96o2, W1; open question 4 (a)): UP and DOWN move between it and the buttons instead of zapping. */
  let liveKeys = false;
  /** The run of seek keys: their direction and kind, the presses so far, and the last one's time. */
  let run: { dir: number; kind: 'step' | 'jump'; count: number; last: number } = { dir: 0, kind: 'step', count: 0, last: -Infinity };
  let positionTimer: unknown = null;
  /** The programme whose end the catch-up played past, once its successor was asked for. */
  let playedOn: ArchiveProgramme | null = null;
  /** The catch-up on show was asked for while its programme was on air (step 66b: a start over, cut at that time). */
  let askedOnAir = false;
  /**
   * The catch-up on show came from live on this channel (step 66f): asked while its programme was on
   * air, or carrying on one that did (a seek, a play-on, the run-on, a step back, a hold's resume).
   */
  let liveChain = false;
  /** When the catch-up on show was asked for (wall clock), and whether it has shown a frame (step 66f). */
  let askedAt = 0;
  let framed = false;
  /** The catch-up on show is a refused one's step back (step 66f): a refusal of it goes live. */
  let steppedBack = false;
  /** The programme whose run-on was asked for (step 66f): a second `ended` shows the card. */
  let ranOn: ArchiveProgramme | null = null;
  /** How far behind now each source's archive runs, as its refusals taught (step 66f; ms, for the app's run). */
  const lags = new Map<string, number>();
  /** The next step after the stream's status (step 66b's play-on; step 66f's step back, run-on and live), from a 0 ms timer. */
  let onwardTimer: unknown = null;
  /** PLAY_PAUSE on live held the channel (step 66d): when (epoch ms; `null`: no hold). */
  let held: number | null = null;
  /**
   * The bar shows a catch-up over the channel's live stream (66d's hold with a programme, 66e's
   * rewind waiting for its seek): the stream's media time isn't the archive's, and it can't seek
   * into the archive.
   */
  let overLive = false;
  /** The hint after a plain hold played on live (step 66d). */
  let hintTimer: unknown = null;
  /** The movie's request and where Back goes (step 26c). */
  let film: MoviePlay | null = null;
  /** The movie on show was said to have started (`started`, step 92c): a new one (`startFilm`) clears it. */
  let filmStarted = false;
  /** When the movie's position was last saved (`keyClock`, step 26d). */
  let savedAt = 0;
  /** The app is hidden: the engine let the stream go, so its position isn't read (step 26d). */
  let hidden = false;
  /** The preview's box (step 67b), and whether its stream opened (its hole is open, the controller has the box). */
  let previewIn: Rect | null = null;
  /** The player's stream draws in a box of the page's (step 103c1: `frame`), not the whole screen. */
  let inFrame = false;
  let previewOpened = false;
  /** The request the preview's stream opened with (step 67c: OK takes it over while the row's request is the same). */
  let previewAsk: PlayRequest | null = null;
  /** The live request the player played last (`null`: a catch-up's; step 67c: Back keeps it on in the box). */
  let liveAsk: PlayRequest | null = null;
  /** The next episode's countdown (step 27c2). */
  let nextTimer: unknown = null;
  /**
   * What a prayer alert paused (step 69e2b), while its end may play it on: a stream's session
   * (a movie, an episode, a catch-up), a hold's time (live), or the preview.
   */
  let alertPause: { readonly session: number } | { readonly held: number } | 'preview' | null = null;

  const clear = (handle: unknown): null => {
    if (handle !== null) timers.clear(handle);
    return null;
  };

  /** Runs `next` from a 0 ms timer once the status has been told to everyone (one at a time; `cancelSeek` drops it). */
  const later = (next: () => void): void => {
    if (onwardTimer === null)
      onwardTimer = timers.set(() => {
        onwardTimer = null;
        next();
      }, 0);
  };

  /** The hold (step 66d): when, and the bar's "Paused". */
  const hold = (at: number | null): void => {
    held = at;
    holding.value = at !== null;
  };

  /** How far behind now `src`'s archive runs, as its refusals taught (step 66f; 0: none found). */
  const lagOf = (src: string): number => lags.get(src) ?? 0;

  /** The live edge of the channel playing (step 66f): 66b's `LIVE_EDGE_MS`, or its source's lag when larger. */
  const edge = (): number => {
    const row = rowAt(playing.value);
    return row === null ? LIVE_EDGE_MS : Math.max(LIVE_EDGE_MS, lagOf(row.item.src));
  };

  /** "Still watching?" and the sleep timer (step 39c): the prompt has room while no card is up, and closes the player at zero. */
  const guard = createWatchGuard({
    timers,
    clock: wall,
    now: keyClock,
    hours: options.stillHours === undefined ? DEFAULT_STILL_HOURS : options.stillHours,
    room: () => !carded,
    shown: () => askStill(),
    kept: () => stillKept(),
    stop: () => close(),
    // A preview left resting (step 67d2): it ends, then the app hears why.
    rested: (reason) => {
      endPreview(true);
      if (options.previewRested !== undefined) options.previewRested(reason);
    },
  });

  /** The info bar stays up by itself: the stream is opening, paused, ended or failed, a pause on live holds, or a catch-up was refused (its card). */
  const barStays = (): boolean => {
    const state = status.value.state;
    return refused.value !== null || held !== null || state === 'opening' || state === 'failed' || state === 'paused' || state === 'ended';
  };

  /** A picture plays (or buffers) with nothing holding the bar up: Back hides the bar first (step 96n1, W4). Not while a row waits for its chunk (`idle`), opens, fails, ends or is paused. */
  const pictureShows = (): boolean => {
    const state = status.value.state;
    return refused.value === null && held === null && (state === 'playing' || state === 'buffering');
  };

  /** Hides the info bar (the timer, Back on a playing picture: step 96n1); hidden, a catch-up's keys are the seek bar's again. */
  const hideInfo = (): void => {
    infoTimer = clear(infoTimer);
    info.value = false;
    focusSeek();
    // Live (step 96o2, W1): the next bar starts on the buttons, unless OK, INFO or RIGHT opens it onto the live seek bar.
    const top = screen.value;
    if (top !== null && archive.value === null && movie.value === null && top.active === 'seek') top.focus('actions', firstAction());
  };

  /** Hides the info bar "Info bar stays"'s seconds from now, unless it stays by itself (`barStays`). */
  const armInfo = (): void => {
    infoTimer = clear(infoTimer);
    infoTimer = timers.set(() => {
      infoTimer = null;
      if (barStays()) {
        armInfo();
        return;
      }
      hideInfo();
    }, infoBar.value * 1000);
  };

  /** Shows the info bar and arms its timer; never under "Still watching?" (step 39c), which has the screen to itself. */
  const showInfo = (): void => {
    if (guard.prompt.value !== null) return;
    info.value = true;
    armInfo();
  };

  /** Row `index`: the resumed channel at its row until the list found it, else the list's. */
  const rowAt = (index: number): LiveRow | null => {
    const pinned = pin.value;
    return pinned !== null && pinned.index === index ? pinned.row : list.row(index);
  };

  /** The info bar's channel: its now/next is asked when the list never asked it. */
  const aim = (index: number): void => {
    target.value = index;
    const row = rowAt(index);
    if (row !== null && list.guide(row.item.key) === undefined) list.askGuide(row.item.key);
  };

  /** The bar shows row `index`; a row the list never read is read now, for its name and now/next. */
  const point = (index: number): void => {
    aim(index);
    if (rowAt(index) !== null) return;
    list.load(index).then(
      () => {
        if (target.value === index) aim(index);
      },
      () => undefined,
    );
  };

  const onStatus = (s: PlayerStatus): void => {
    status.value = s;
    if (s.state === 'playing') framed = true;
    // "Watched" (step 92c): a movie or an episode counts once it plays.
    if (s.state === 'playing' && !filmStarted && movie.value !== null) {
      filmStarted = true;
      const shown = movie.value;
      if (options.started !== undefined) {
        if (shown.episode === null) options.started(shown.item);
        else options.started(shown.item, shown.episode.show.key);
      }
    }
    // A hold (step 66d) ends when the controller leaves the pause by itself (the app's return reopens the stream live; a failure).
    // With catch-up (step 66f) it outlives its stream: the stream stops, and resume plays the archive from the pause minute.
    if (held !== null && s.state !== 'paused' && s.state !== 'idle') {
      if (archive.value !== null && !(s.state === 'failed' && s.failure!.category === 'blocked')) {
        void ctrl().stop();
        return;
      }
      release();
    }
    // The blocklist refused the stream's server (step 30c3b): the refusal card, as for disable-playback.
    if (s.state === 'failed' && s.failure!.category === 'blocked' && open.value) {
      refuse(BLOCKLIST_REFUSAL, true);
      return;
    }
    if (resumeFrame && s.state === 'playing') {
      resumeFrame = false;
      mark('lablo:resume-frame');
    }
    const shown = archive.value;
    if (shown !== null && liveChain && !overLive) {
      // Refused (step 66f): failed before its first frame, as the provider's (not the account's). No card: a step back, or live.
      if (s.state === 'failed' && !framed && s.failure!.category === 'provider' && ACCOUNT_CODES.indexOf(s.failure!.code) === -1) {
        later(stepBack);
        return;
      }
      const last = shown.end * MINUTE_MS - MINUTE_MS;
      // Start over (step 66b): an archive asked for while its programme was on air, ended more than a
      // minute short of the programme's end, was cut at that time. No card: `onward` goes on.
      if (s.state === 'ended' && askedOnAir && lastAt < last) {
        later(onward);
        return;
      }
      // At its programme's end (step 66f): on into the next programme (once; then the card).
      if (s.state === 'ended' && lastAt >= last && ranOn !== shown && options.programmeAt !== undefined) {
        later(runOn);
        return;
      }
      // A reconnect near now (step 66f: a player that sends no `ended` stalls at the archive's end): live.
      if (s.state === 'reconnecting' && wall() - lastAt <= edge()) {
        later(() => go(playing.value));
        return;
      }
    }
    // A movie that stopped (step 26d): where it was, or watched once it ended.
    if (s.state === 'failed' || s.state === 'ended') keepFilm();
    // The error card, or a catch-up's or a movie's end (steps 25d, 26c): the card takes over from the menu and a waiting seek.
    // The config's refusal (step 30c2b) keeps its card whatever the stopped stream says.
    const card = refused.value !== null || s.state === 'failed' || (s.state === 'ended' && (archive.value !== null || movie.value !== null));
    if (card) {
      closeMenus();
      cancelSeek();
      // "Still watching?" (step 39c) gives way to the card, and waits for it to go.
      guard.covered();
    } else {
      menu.sync();
      // "Help" over the card goes with it (step 96r2: the network came back, and it plays again).
      options.help?.close();
    }
    const top = screen.value;
    if (top === null || card === carded) return;
    carded = card;
    // An episode's end (step 27c2): the next one, when its show has one.
    const filmEnded = card && s.state === 'ended' && film !== null;
    if (filmEnded) offerNext();
    // The error card has "Help" last (step 96r2). A movie's end has one button, "Back"; an episode's with a next one has "Play now" first.
    top.update(cardZone(!card ? 0 : helps && s.state === 'failed' && refused.value === null ? 3 : filmEnded && upNext.value === null ? 1 : 2));
    if (card) {
      top.focus('card', 0);
      showInfo();
      return;
    }
    if (top.active === 'card') top.focus('actions', firstAction());
    // The card went: a "Still watching?" that waited under it shows (step 39c).
    guard.retry();
  };

  /** The menu's style rows follow where the subtitles come from. */
  const onSubtitles = (view: SubtitleView): void => {
    const moved = view.feed !== subtitles.value.feed;
    subtitles.value = view;
    if (moved) menu.sync();
  };

  const ctrl = (): PlayerLike => {
    if (controller === null) {
      controller = options.player();
      unsubscribe = controller.subscribe(onStatus);
      unsubscribeSubtitles = controller.subscribeSubtitles(onSubtitles);
      status.value = controller.status;
      subtitles.value = controller.subtitles;
      // The kept mode, or `fit` where this engine can't show it (the kept one stays kept).
      picture.value = controller.setPicture(picture.value);
    }
    return controller;
  };

  /** Shows `mode` (the engine's, else `fit`) for every channel, and keeps it. */
  const choosePicture = (mode: PictureMode): void => {
    const shown = ctrl().setPicture(mode);
    picture.value = shown;
    if (options.pictured !== undefined) options.pictured(shown);
  };

  /** The next picture mode the engine can show, kept for every channel. */
  const nextMode = (): void => {
    // The controller first: once made, `picture` is the mode it shows.
    const modes = ctrl().pictureModes;
    choosePicture(nextPicture(picture.value, modes));
  };

  /** The config's rule refusing playback now (step 30c2b), else `null`. */
  const refusalNow = (): Refusal | null => (options.refusal === undefined ? null : options.refusal.peek());

  /** Row `row`'s live request, with the formats its source's account allows. */
  const askLive = (row: LiveRow): PlayRequest => liveRequest(row, options.outputFormats === undefined ? null : options.outputFormats(row.item.src));

  /** Whether the preview's stream is row `row`'s channel with the request it would get now (step 67c: a refresh may renumber it). */
  const previewIs = (row: LiveRow): boolean => previewAsk !== null && sameRequest(previewAsk, askLive(row));

  /**
   * The config refuses playback (step 30c2b): whatever waited goes, the stream stops, and the card
   * shows the rule with its one button, focused. `playing` (the rule arrived while it played): a
   * movie's place is kept first. (A waiting seek goes with the stream: `onStatus` on its stop.)
   */
  const refuse = (rule: Refusal, playing: boolean): void => {
    // A hold ends first (step 66f: one with catch-up would outlive the stopped stream).
    if (held !== null) release();
    if (playing) keepFilm();
    refused.value = rule;
    seq += 1;
    zapTimer = clear(zapTimer);
    positionTimer = clear(positionTimer);
    stopNext();
    closeMenus();
    options.help?.close();
    guard.covered();
    resumeFrame = false;
    // The card first: the stopped stream's states then find it shown.
    const top = screen.value!;
    carded = true;
    top.update(cardZone(1));
    top.focus('card', 0);
    showInfo();
    if (controller !== null) void controller.stop();
  };

  /**
   * Opens row `index`'s stream now (reading its chunk first when needed): live, or `programme`
   * from the channel's archive (step 25a).
   */
  const playRow = (index: number, programme: ArchiveProgramme | null = null, from?: number, keep = false, stepped = false, taken = false): void => {
    // `taken` (step 67c): the stream plays already, the live list's preview's: the player takes it over without a new play.
    // `keep`: the play carries on the catch-up on show, or the hold's or rewind's over the live stream (step 66f's chain).
    const chained = keep && (liveChain || overLive);
    zapTimer = clear(zapTimer);
    // Any play ends a hold and its hint (step 66d), and a rewind's wait over the live stream (step 66e).
    hold(null);
    overLive = false;
    cancelSeek();
    dropHint();
    seq += 1;
    const mine = seq;
    const start = (row: LiveRow | null): void => {
      if (mine !== seq || !open.value || row === null) return;
      const now = wall();
      // The lag the source's refusals taught (step 66f): a catch-up nearer now starts that far back, never before its programme.
      let at = from;
      if (programme !== null) {
        const latest = now - lagOf(row.item.src);
        if ((from === undefined ? programme.start * MINUTE_MS : from) > latest) at = Math.max(programme.start * MINUTE_MS, Math.floor(latest / MINUTE_MS) * MINUTE_MS);
      }
      const request = programme === null || options.catchupRequest === undefined ? null : options.catchupRequest(row, programme, at);
      if (playing.value !== -1 && playing.value !== index) previous.value = playing.value;
      const pinned = pin.peek();
      const resumed = pinned !== null && pinned.row === row;
      // A channel pinned by `over` is the last channel all the same (step 35d).
      const tune = !resumed || pinned!.tune === true;
      // Another row: the resumed channel is the list's own from now on.
      if (!resumed) pin.value = null;
      resumeFrame = false;
      playing.value = index;
      // The config's disable-playback (step 30c2b): no stream, the card (a programme asked for isn't set: the bar shows the channel).
      const refusal = refusalNow();
      if (refusal !== null) {
        refuse(refusal, false);
        return;
      }
      // A play goes through (the rule was lifted): its card goes as the stream opens (`onStatus`).
      refused.value = null;
      plays.value += 1;
      archive.value = request === null ? null : programme;
      // Step 25d: where the stream starts, and so where it is until it shows a picture.
      streamFrom = request === null || programme === null ? 0 : at === undefined ? programme.start * MINUTE_MS : at;
      lastAt = streamFrom;
      askedOnAir = request !== null && programme !== null && programme.end * MINUTE_MS > now;
      liveChain = request !== null && (askedOnAir || chained);
      askedAt = now;
      framed = false;
      steppedBack = stepped;
      ranOn = null;
      const c = ctrl();
      const ask = request ?? askLive(row);
      liveAsk = request === null ? ask : null;
      if (!taken) void c.play(ask);
      seekBar(request !== null);
      menu.showDelay(c.subtitleDelay);
      // The resumed channel was the last channel already: the list's row says where it is now.
      // A catch-up play isn't the last channel: the start plays live.
      if (tune && request === null && options.tuned !== undefined) options.tuned(row, index);
    };
    const row = rowAt(index);
    if (row !== null) start(row);
    else list.load(index).then(start, () => undefined);
  };

  /**
   * Plays the movie from its start, or from `from` (ms of its media time: "Resume from", a seek it
   * couldn't make inside the stream, or "Try again").
   */
  const playFilm = (from?: number): void => {
    const shown = film;
    if (shown === null) return;
    // The config's disable-playback (step 30c2b): no stream, the card.
    const refusal = refusalNow();
    if (refusal !== null) {
      refuse(refusal, false);
      return;
    }
    cancelSeek();
    seq += 1;
    plays.value += 1;
    streamFrom = 0;
    lastAt = from === undefined ? 0 : from;
    const playingFilm = movie.value;
    if (playingFilm !== null) movie.value = { item: playingFilm.item, lengthMs: playingFilm.lengthMs, fromMs: lastAt, episode: playingFilm.episode };
    savedAt = keyClock();
    const c = ctrl();
    const opts: PlayOptions = from === undefined ? {} : { startMs: from };
    void c.play(shown.request, opts);
    seekBar(true);
    menu.showDelay(c.subtitleDelay);
  };

  /** Plays `next` from its `fromMs`: a movie or an episode from its details, or the next episode (step 27c2). */
  const startFilm = (next: MoviePlay): void => {
    film = next;
    filmStarted = false;
    movie.value = { item: next.item, lengthMs: next.lengthMs, fromMs: 0, episode: next.episode ?? null };
    showInfo();
    playFilm(next.fromMs);
  };

  /** The next episode's offer goes, and its countdown (step 27c2). */
  function stopNext(): void {
    nextTimer = clear(nextTimer);
    upNext.value = null;
  }

  /** An episode ended (step 27c2): the next one is offered, and its countdown starts (not while the app is hidden). */
  function offerNext(): void {
    const ask = film!.next;
    const coming = ask === undefined ? null : ask();
    if (coming === null) return;
    upNext.value = { play: coming, seconds: hidden ? null : NEXT_COUNTDOWN_S };
    if (!hidden) countDown();
  }

  /** One step of the countdown: a second less, or the next episode plays. */
  function countDown(): void {
    nextTimer = timers.set(() => {
      nextTimer = null;
      // (The timer goes with the offer, and when the countdown stops.)
      const shown = upNext.value!;
      if (shown.seconds! > 1) {
        upNext.value = { play: shown.play, seconds: shown.seconds! - 1 };
        countDown();
      } else playNext();
    }, NEXT_TICK_MS);
  }

  /**
   * The next episode plays (step 27c2): "Play now", or the countdown's end. Its play's `opening`
   * takes the card away (`onStatus`, as for "Try again"); the seek bar takes the keys.
   */
  function playNext(): void {
    const coming = upNext.value!;
    stopNext();
    startFilm(coming.play);
  }

  /** Where the catch-up stream is now: its start plus its media time while it shows a picture, else where it was last. */
  const streamAt = (): number => {
    const state = status.value.state;
    if (!overLive && controller !== null && !hidden && (state === 'playing' || state === 'paused' || state === 'buffering')) lastAt = streamFrom + controller.positionMs();
    return lastAt;
  };

  /** The movie's position to the app (step 26d): where it is, or watched once it ended. */
  function keepFilm(): void {
    const shown = movie.value;
    if (shown === null || options.progressed === undefined) return;
    savedAt = keyClock();
    const at = streamAt();
    const ended = status.value.state === 'ended';
    // An episode (step 27c1) with its show's key, and whether one comes after it (step 27d).
    if (shown.episode === null) options.progressed(shown.item, at, shown.lengthMs, ended);
    else options.progressed(shown.item, at, shown.lengthMs, ended, shown.episode.show.key, shown.episode.more);
  }

  /** The info bar's position: a waiting seek's target, else the stream's (`null` live); a movie's length once the engine knows it. */
  const showPosition = (): void => {
    const shown = movie.value;
    const length = shown === null || controller === null ? 0 : controller.durationMs();
    if (shown !== null && length > 0 && length !== shown.lengthMs) movie.value = { item: shown.item, lengthMs: length, fromMs: shown.fromMs, episode: shown.episode };
    // Live: the live seek bar's edge (step 96o2, W1), or none.
    const edge = liveSeek.peek() === null ? null : { time: wall(), seeking: false, live: true };
    position.value = archive.value === null && shown === null ? edge : { time: seekLive ? wall() : seekTo === null ? streamAt() : seekTo, seeking: seekTo !== null || seekLive, live: seekLive };
    // The time behind live (step 66d): a catch-up over the live stream (a hold, a rewind's wait), or one asked for while its programme was on air.
    const came = archive.value !== null && (overLive || liveChain);
    fromLive.value = came;
    const at = position.value;
    behind.value = at === null || at.live || !came ? null : Math.max(1, Math.floor((wall() - at.time) / MINUTE_MS));
  };

  /**
   * A stream that plays on past its programme's end (step 25d: `shift`, Flussonic's
   * `timeshift_abs`): the info bar moves on to the programme aired there, asked once per end.
   */
  const playOn = (): void => {
    const shown = archive.value;
    const at = lastAt;
    if (shown === null || options.programmeAt === undefined || seekTo !== null || seekLive || playedOn === shown || at < shown.end * MINUTE_MS + PLAY_ON_MS) return;
    const row = rowAt(playing.value);
    if (row === null) return;
    playedOn = shown;
    const mine = seq;
    options.programmeAt(row, at).then(
      (found) => {
        if (mine !== seq || archive.value !== shown || found === null || found.start < shown.end) return;
        archive.value = found;
        showPosition();
      },
      () => undefined,
    );
  };

  /**
   * Reads the catch-up's position every `POSITION_MS` while it plays (stops once it is live or
   * closed); a movie's goes to the app every `SAVE_EVERY_MS` of it (step 26d).
   */
  const tickPosition = (): void => {
    positionTimer = clear(positionTimer);
    showPosition();
    if (archive.value === null && movie.value === null) return;
    playOn();
    if (movie.value !== null && !hidden && status.value.state === 'playing' && keyClock() - savedAt >= SAVE_EVERY_MS) keepFilm();
    positionTimer = timers.set(() => {
      positionTimer = null;
      tickPosition();
    }, POSITION_MS);
  };

  /** The seek bar on (a catch-up: focused) or off (live: the live seek bar may stay, step 96o2). */
  function seekBar(on: boolean): void {
    const top = screen.value;
    if (top !== null) {
      // Off, a channel playing live keeps its live seek bar (W1), and the focus on it while the bar opened onto it.
      const live = !on && liveSeek.peek() !== null;
      if (!on && top.active === 'seek' && !(live && liveKeys)) top.focus('actions', firstAction());
      top.update(seekZone(on || live ? 1 : 0));
      // "Still watching?" keeps the focus (step 39c: the next episode can start under it).
      if (on && guard.prompt.value === null) top.focus('seek', 0);
    }
    tickPosition();
  }

  /** A catch-up's keys go to the seek bar (never while a card shows: a stream that failed or ended keeps the bar up). */
  function focusSeek(): void {
    const top = screen.value;
    if (top !== null && (archive.value !== null || movie.value !== null) && top.active !== 'seek') top.focus('seek', 0);
  }

  /**
   * "Still watching?" is about to show (step 39c): it takes the card's zone, as a card does. The
   * menus over the player, a number being typed, a seek that waits and the info bar make room for it.
   */
  function askStill(): void {
    closeMenus();
    cancelEntry();
    cancelSeek();
    infoTimer = clear(infoTimer);
    info.value = false;
    const top = screen.value!;
    top.update(cardZone(2));
    top.focus('card', 0);
  }

  /** "Still watching?" went and the player stays (step 39c): its buttons go, and the keys are the bar's again (a catch-up's or a movie's seek bar's). */
  function stillKept(): void {
    const top = screen.value!;
    top.update(cardZone(0));
    top.focus('actions', firstAction());
    focusSeek();
  }

  /** Drops a waiting seek and its key run, and a start over's waiting next step (step 66b); a rewind from live that waited for it, too (step 66e). */
  function cancelSeek(): void {
    seekTimer = clear(seekTimer);
    onwardTimer = clear(onwardTimer);
    seekTo = null;
    seekLive = false;
    run = { dir: 0, kind: 'step', count: 0, last: -Infinity };
    if (overLive && held === null) backToLive();
  }

  /** The bar's catch-up over the live stream goes (a hold that ended, a rewind that never played): the channel is plainly live again, the seek bar gone. */
  function backToLive(): void {
    overLive = false;
    // The focus on the catch-up's seek bar stays on the live one, with its keys (step 96o2, W1).
    if (info.value && screen.value !== null && screen.value.active === 'seek') liveKeys = true;
    archive.value = null;
    seekBar(false);
  }

  /** The live seek bar's programme (step 96o2, W1): the channel playing live with a picture, no zap waiting, no hold, its programme on air with catch-up (`null`: none). */
  function liveSeekProgramme(): ArchiveProgramme | null {
    if (options.liveProgramme === undefined || !open.value || movie.value !== null || archive.value !== null || refused.value !== null || holding.value) return null;
    const state = status.value.state;
    const index = playing.value;
    if (index === -1 || target.value !== index || (state !== 'playing' && state !== 'buffering')) return null;
    const row = rowAt(index);
    return row === null ? null : options.liveProgramme(row, wall());
  }

  /** Shows the live seek bar for `programme` at now (`null`: none, and the focus leaves it); a catch-up's or a movie's seek bar keeps the zone. `false`: none. */
  function showLiveSeek(programme: ArchiveProgramme | null): boolean {
    const shown = liveSeek.peek();
    const same = shown !== null && programme !== null && shown.start === programme.start && shown.end === programme.end && shown.title === programme.title;
    if (!same) liveSeek.value = programme;
    showPosition();
    const top = screen.peek();
    if (top !== null && archive.peek() === null && movie.peek() === null) {
      if (programme === null && top.active === 'seek') top.focus('actions', firstAction());
      top.update(seekZone(programme === null ? 0 : 1));
    }
    return programme !== null;
  }

  /** The live seek bar's time moves on every `POSITION_MS` while the bar shows it. */
  function tickLive(): void {
    liveTimer = null;
    if (showLiveSeek(liveSeekProgramme()) && info.value) liveTimer = timers.set(tickLive, POSITION_MS);
  }

  /** The bar opens onto the live seek bar (step 96o2, W1; open question 4 (a): never a zap's bar). `false`: the channel has none. */
  function openOnLiveSeek(): boolean {
    const top = screen.value;
    if (top === null || !showLiveSeek(liveSeekProgramme())) return false;
    top.focus('seek', 0);
    showInfo();
    liveKeys = true;
    options.liveSeekOpened?.();
    return true;
  }

  /**
   * RW, or LEFT with the bar hidden, on a channel playing live (step 66e): the programme on air
   * shows as a catch-up over the live stream, with a seek waiting a step back (`seekBy`: to the
   * programme's start at most), and the archive plays once the keys rest. `false`: nothing to
   * rewind (no programme with catch-up, a zap waits, a card, a hold).
   */
  function rewindLive(kind: 'step' | 'jump'): boolean {
    const index = playing.value;
    const row = carded || held !== null || target.value !== index ? null : rowAt(index);
    const now = wall();
    const programme = row === null || options.heldProgramme === undefined ? null : options.heldProgramme(row, now);
    if (programme === null) return false;
    archive.value = programme;
    overLive = true;
    lastAt = now;
    seekBar(true);
    seekBy(-1, kind);
    return true;
  }

  /**
   * PLAY_PAUSE on live (step 66d): a channel playing live with a picture is held (the engine pauses
   * on it); with catch-up the bar shows the programme on air then as a paused catch-up, with no new
   * stream. A held channel plays on (`resumeHeld`). `false`: nothing to pause (no picture, or a zap
   * waits).
   */
  function pauseLive(): boolean {
    if (held !== null) {
      resumeHeld();
      return true;
    }
    const state = status.value.state;
    const index = playing.value;
    if (controller === null || target.value !== index || (state !== 'playing' && state !== 'buffering')) return false;
    const at = wall();
    const row = rowAt(index);
    const programme = row === null || options.heldProgramme === undefined ? null : options.heldProgramme(row, at);
    controller.pause();
    hold(at);
    if (programme !== null) {
      archive.value = programme;
      overLive = true;
      lastAt = at;
      seekBar(true);
    }
    showInfo();
    return true;
  }

  /**
   * A held channel plays on (step 66d): with catch-up, its programme from the archive from the
   * pause minute (66b's live edge takes over at the archive's end); else live again, with the hint.
   */
  function resumeHeld(): void {
    const minute = Math.floor(held! / MINUTE_MS) * MINUTE_MS;
    const index = playing.value;
    const shown = archive.value;
    if (shown !== null) {
      showInfo();
      playRow(index, shown, minute, true);
      return;
    }
    go(index);
    hint(liveAgain);
  }

  /** A hold ends by itself (step 66d): the channel is plainly live again, the seek bar gone. */
  function release(): void {
    hold(null);
    backToLive();
  }

  /** Shows a hint above the bar for `INFO_MS` (step 66d's `liveAgain`, step 66f's `notYet`). */
  function hint(which: Signal<boolean>): void {
    which.value = true;
    hintTimer = timers.set(() => {
      hintTimer = null;
      which.value = false;
    }, INFO_MS);
  }

  /** The hints above the bar go (step 66d). */
  function dropHint(): void {
    hintTimer = clear(hintTimer);
    liveAgain.value = false;
    notYet.value = false;
  }

  /**
   * A prayer alert's pause (step 69e2b): the preview ends; a movie, an episode or a catch-up with a
   * picture pauses as PLAY_PAUSE pauses it; a channel playing live is held (66d). `false`: nothing
   * to pause, and an earlier alert's pause stays as it is.
   */
  const pauseForAlert = (): boolean => {
    const s = status.value;
    const state = s.state;
    if (!open.value) {
      if (previewing.value === -1 || (state !== 'opening' && state !== 'playing' && state !== 'buffering' && state !== 'reconnecting')) return false;
      endPreview(true);
      alertPause = 'preview';
      return true;
    }
    // No picture (a card shows only with the stream failed, ended or stopped), or the viewer's own pause or hold: nothing that is the alert's.
    if (held !== null || (state !== 'playing' && state !== 'buffering')) return false;
    if (archive.value === null && movie.value === null) {
      if (!pauseLive()) return false;
      alertPause = { held: held! };
      return true;
    }
    togglePause();
    alertPause = { session: s.session };
    return true;
  };

  /** The alert's end (step 69e2b): what it paused plays on, while the pause is still the alert's. */
  const resumeAfterAlert = (): void => {
    const paused = alertPause;
    alertPause = null;
    if (paused === null) return;
    if (paused === 'preview') {
      if (!open.value && previewing.value === -1 && options.previewAgain !== undefined) options.previewAgain();
      return;
    }
    // (A close ends a hold and stops a stream: neither is the alert's then.)
    if ('held' in paused) {
      if (held === paused.held) resumeHeld();
      return;
    }
    const s = status.value;
    if (s.session === paused.session && s.state === 'paused') togglePause();
  };

  /** Pauses the catch-up, or plays it on; a held channel plays on from the archive (step 66d). */
  const togglePause = (): void => {
    if (held !== null) {
      resumeHeld();
      return;
    }
    const state = status.value.state;
    if (controller !== null && (state === 'playing' || state === 'buffering')) controller.pause();
    else if (controller !== null && state === 'paused') controller.resume();
    focusSeek();
    showInfo();
    showPosition();
  };

  /**
   * PLAY_PAUSE, and OK or a click on the seek bar: a catch-up or a movie pauses or plays on; a
   * channel live is held or played on (step 66d). `false`: nothing to pause.
   */
  const playPause = (): boolean => {
    if ((archive.value === null && movie.value === null) || carded) return pauseLive();
    togglePause();
    return true;
  };

  /**
   * Moves a catch-up's waiting seek one step (`dir` 1: forward): `step` for LEFT/RIGHT, `jump` for
   * FF/RW, further while the key is held. It stays within the programme (from its start to its
   * last minute); forward past now, it goes live. It happens `SEEK_DELAY_MS` after the last key.
   */
  const seekBy = (dir: number, kind: 'step' | 'jump'): void => {
    const playingFilm = movie.value;
    if (archive.value === null && playingFilm === null) return;
    const pressed = keyClock();
    run = pressed - run.last <= HOLD_MS && run.dir === dir && run.kind === kind ? { dir, kind, count: run.count + 1, last: pressed } : { dir, kind, count: 0, last: pressed };
    // (A movie's seek never goes live: `seekLive` is a catch-up's.)
    seekAt((seekLive ? wall() : seekTo === null ? streamAt() : seekTo) + dir * seekStep(kind, run.count, playingFilm !== null), dir > 0);
  };

  /**
   * Seeks to `time` (step 102c: a touch screen's seek bar), as the keys' seek does: a movie's media
   * time or a catch-up's wall clock (the position's), within the stream, once `SEEK_DELAY_MS` has
   * passed with no other. A channel live is rewound to it first (step 66e), when its programme on
   * air has catch-up and `time` is behind the live edge. `false`: nothing to seek (a card shows).
   */
  const seekPoint = (time: number): boolean => {
    if (carded || (archive.value === null && movie.value === null && (time >= wall() - edge() || !rewindLive('step')))) return false;
    seekAt(time, time > (seekTo === null ? streamAt() : seekTo));
    return true;
  };

  /** The seek waits at `target` (`ahead`: forward of where it was), within the movie or the catch-up's programme. */
  const seekAt = (target: number, ahead: boolean): void => {
    const shown = archive.value;
    const playingFilm = movie.value;
    if (playingFilm !== null) {
      // A movie (step 26c): within its media time, forward to the last step before its end when its length is known.
      const length = playingFilm.lengthMs;
      seekTo = Math.max(0, length === null ? target : Math.min(target, length - MOVIE_STEP_MS));
    } else if (shown !== null) {
      const now = wall();
      const first = shown.start * MINUTE_MS;
      // Forward to within the live edge of now, in a catch-up that came from live (step 66e: a hold, a rewind,
      // a play asked for on air), goes live: the archive has nothing newer, and the keys' time has moved on.
      seekLive = target >= now - (ahead && (overLive || liveChain) ? edge() : 0);
      seekTo = seekLive ? null : Math.min(Math.max(target, first), Math.max(first, shown.end * MINUTE_MS - SEEK_STEP_MS));
    }
    seekTimer = clear(seekTimer);
    seekTimer = timers.set(() => {
      seekTimer = null;
      applySeek();
    }, SEEK_DELAY_MS);
    focusSeek();
    showInfo();
    showPosition();
  };

  /**
   * A start over's archive ended short of its programme's end (step 66b): live when it stopped
   * within `LIVE_EDGE_MS` of now, or when this play gave under a minute (the archive has nothing
   * newer); otherwise on from the minute it stopped, to the programme's end, as a seek would.
   */
  const onward = (): void => {
    const shown = archive.value;
    const index = playing.value;
    if (shown === null || index === -1 || !open.value) return;
    const at = lastAt;
    if (wall() - at <= edge() || at - streamFrom < MINUTE_MS) go(index);
    else playRow(index, shown, Math.floor(at / MINUTE_MS) * MINUTE_MS, true);
  };

  /**
   * A catch-up from live was refused (step 66f). Within `NEWEST_MS` of now the source learns its
   * lag (how far behind it was asked, plus the minute that follows), and it plays one minute further
   * back, once per ask, while that stays in the programme. Otherwise the channel live, with the hint.
   */
  const stepBack = (): void => {
    const shown = archive.value;
    const index = playing.value;
    const row = rowAt(index);
    if (shown === null || row === null || !open.value) return;
    const by = askedAt - streamFrom;
    const newest = by <= NEWEST_MS;
    if (newest) lags.set(row.item.src, Math.max(lagOf(row.item.src), by + MINUTE_MS));
    const back = streamFrom - MINUTE_MS;
    if (newest && !steppedBack && back >= shown.start * MINUTE_MS) {
      playRow(index, shown, back, true, true);
      return;
    }
    go(index);
    hint(notYet);
  };

  /**
   * A catch-up from live played to its programme's end (step 66f): live when that end is within the
   * live edge of now; else on into the next programme from its start, as a play of the chain. No
   * next programme (no guide there): the end card (`onStatus` again, with `ranOn` set).
   */
  const runOn = (): void => {
    const shown = archive.value;
    const index = playing.value;
    const row = rowAt(index);
    if (shown === null || row === null || !open.value) return;
    ranOn = shown;
    const end = shown.end * MINUTE_MS;
    if (wall() - end <= edge()) {
      go(index);
      return;
    }
    const still = (): boolean => archive.value === shown && open.value && status.value.state === 'ended';
    options.programmeAt!(row, end).then(
      (found) => {
        if (!still()) return;
        if (found !== null && found.start >= shown.end) playRow(index, found, undefined, true);
        else onStatus(status.value);
      },
      () => {
        if (still()) onStatus(status.value);
      },
    );
  };

  /** The keys rested: live, inside an HLS archive on show, or a new URL from the target cut to the minute. */
  const applySeek = (): void => {
    const shown = archive.value;
    const to = seekTo;
    const live = seekLive;
    seekTo = null;
    seekLive = false;
    if (movie.value !== null) {
      if (to !== null) seekFilm(to);
      return;
    }
    const index = playing.value;
    if (shown === null || index === -1) return;
    if (live) {
      // A rewind back at now before it played (step 66e): the live stream never stopped.
      if (overLive && held === null) backToLive();
      else go(index);
      return;
    }
    if (to === null) return;
    const state = status.value.state;
    const c = controller;
    if (!overLive && c !== null && status.value.container === 'hls' && to >= streamFrom && (state === 'playing' || state === 'paused' || state === 'buffering')) {
      const mine = seq;
      void c.seek(to - streamFrom).then((ok) => {
        // The engine refused: a new URL from there.
        if (!ok && mine === seq && archive.value === shown) playRow(index, shown, Math.round(to / MINUTE_MS) * MINUTE_MS, true);
      });
      // The target until the engine has moved.
      position.value = { time: to, seeking: false, live: false };
      return;
    }
    // Whole minutes: the target is within the programme, which starts on one. From a stream that is
    // still live (a hold, a rewind: step 66e), down to the target's minute: the newest minutes are
    // the ones a provider may not have yet.
    playRow(index, shown, (overLive ? Math.floor(to / MINUTE_MS) : Math.round(to / MINUTE_MS)) * MINUTE_MS, true);
  };

  /** A movie's seek (step 26c): inside the stream on show, else (or when the engine refuses) a new play from there. */
  const seekFilm = (to: number): void => {
    const state = status.value.state;
    const c = controller;
    if (c === null || (state !== 'playing' && state !== 'paused' && state !== 'buffering')) {
      playFilm(to);
      return;
    }
    // A later seek, play or close drops this one's fallback: the newest target wins.
    seq += 1;
    const mine = seq;
    void c.seek(to).then((ok) => {
      if (!ok && mine === seq) playFilm(to);
    });
    // The target until the engine has moved.
    position.value = { time: to, seeking: false, live: false };
  };

  /** UP and DOWN in a catch-up: between the seek bar and the buttons once the bar shows (`false`: the navigator moves). */
  const upDown = (down: boolean, focus: Focus): boolean => {
    const shown = info.value;
    showInfo();
    return !(shown && (down ? focus.zone === 'seek' : focus.zone === 'actions'));
  };

  /** Moves the info bar `delta` rows on; the stream follows once the keys rest. Never in a movie. */
  const zap = (delta: number): void => {
    const count = list.count();
    if (count <= 0 || movie.value !== null) return;
    cancelEntry();
    cancelSeek();
    // A zap's bar zaps on (step 96o2, W1; open question 4 (a)).
    liveKeys = false;
    const next = (((target.value + delta) % count) + count) % count;
    point(next);
    showInfo();
    zapTimer = clear(zapTimer);
    zapTimer = timers.set(() => {
      zapTimer = null;
      playRow(target.value);
    }, ZAP_DELAY_MS);
  };

  /**
   * Ends the live list's preview (step 67b): a row still being read is dropped; an opened stream's
   * hole closes first (the page is opaque again), then the picture leaves the box, then the stream
   * stops (`stop`; the player opening plays its own stream instead).
   */
  const endPreview = (stop: boolean): void => {
    if (previewing.value === -1) return;
    seq += 1;
    previewing.value = -1;
    guard.previewing(false);
    if (!previewOpened) return;
    previewOpened = false;
    if (options.previewChrome !== undefined) options.previewChrome(false);
    const c = ctrl();
    c.setPreview(null);
    if (stop) void c.stop();
  };

  /**
   * Plays row `index` in the live list's box (step 67b): the box first, then the hole, then the
   * stream. The same row, or the channel playing at another row (step 67c: a refresh moved it),
   * moves only its box while the row's request is the one the stream opened with; a changed one
   * (a renumbered stream, other formats) opens again.
   */
  const preview = (index: number, box: Rect): void => {
    if (open.value || refusalNow() !== null) return;
    const row = list.row(index);
    if (index === previewing.value ? row === null || !previewOpened || previewIs(row) : previewOpened && row !== null && previewIs(row)) {
      // Only its box moves (the storage line came or went), the stream plays on.
      previewing.value = index;
      previewIn = box;
      if (previewOpened) ctrl().setPreview(box);
      return;
    }
    endPreview(true);
    seq += 1;
    const mine = seq;
    previewing.value = index;
    // "Still watching?"'s hours count from here (step 67d2).
    guard.previewing(true);
    previewIn = box;
    const start = (read: LiveRow | null): void => {
      // (The player opening ends the preview first: `seq` drops this start.)
      if (mine !== seq || read === null) return;
      const c = ctrl();
      const ask = askLive(read);
      c.setPreview(previewIn);
      previewOpened = true;
      previewAsk = ask;
      if (options.previewChrome !== undefined) options.previewChrome(true);
      previews.value += 1;
      void c.play(ask);
    };
    if (row !== null) start(row);
    else list.load(index).then(start, () => undefined);
  };

  /**
   * Whether OK on row `index` takes the preview's stream over (step 67c): it plays that row's
   * channel with the row's request as it is now, and is still on (opening, playing, buffering,
   * reconnecting).
   */
  const takesPreview = (index: number): boolean => {
    if (!previewOpened) return false;
    const row = list.row(index);
    const state = status.value.state;
    return row !== null && previewIs(row) && state !== 'failed' && state !== 'idle' && state !== 'ended';
  };

  /**
   * The bar's first button that does something (step 96b, V1): never "Previous channel" while there
   * is none. `coming`: the row about to play (-1: none); its play makes the channel played last
   * PRE-CH's (`go`'s `start`, which can run after the screen opens).
   */
  const firstAction = (coming = -1): number => {
    const back = previous.value !== -1 || (coming !== -1 && playing.value !== -1 && playing.value !== coming);
    const index = actions.value.findIndex((action) => action !== 'previous' || back);
    return index === -1 ? 0 : index;
  };

  /**
   * Puts the player's screen on the navigator and the page over the stage (`false`: it is open
   * already), its bar on the first button that does something once row `coming` plays.
   */
  const openScreen = (buttons: readonly PlayerAction[] = channelActions, coming = -1): boolean => {
    if (open.value) return false;
    // The live list's preview goes first (step 67b): the full screen never shows in its box, and the player's play replaces its stream.
    endPreview(false);
    open.value = true;
    under = nav.top.id;
    carded = false;
    actions.value = buttons;
    screen.value = nav.push({ id: 'player', zones: [seekZone(0), actionsZone(buttons.length), cardZone(0)], initial: 'actions', onIntent, onSelect });
    const first = firstAction(coming);
    if (first !== 0) screen.value.focus('actions', first);
    options.chrome(true);
    // "Still watching?" counts from here (step 39c).
    guard.watching(true);
    return true;
  };

  /**
   * Goes straight to row `index` (no debounce: one deliberate action), or to `programme` in its
   * archive. `taken` (step 67c): the live list's preview's stream of that row plays on, as the player's.
   */
  const go = (index: number, programme: ArchiveProgramme | null = null, taken = false): void => {
    point(index);
    showInfo();
    playRow(index, programme, undefined, false, false, taken);
  };

  /** "Start over" (step 66c): the programme on air on the bar's channel that can start over, while it plays live (`null`: none). */
  const startOverNow = (): ArchiveProgramme | null => {
    if (options.startOver === undefined || archive.value !== null) return null;
    const row = rowAt(target.value);
    return row === null ? null : options.startOver(row);
  };

  /** The bar's channel's programme on air from its start, out of the archive (the slot shows only while there is one). */
  const startOver = (): void => {
    go(target.value, startOverNow());
  };

  /** "Go live" (step 66e): the bar's channel live; a rewind still waiting over the live stream only goes. */
  const goLive = (): void => {
    if (overLive && held === null) cancelSeek();
    else go(target.value);
  };

  /**
   * Plays `row`, a channel the list doesn't hold (steps 35d and 36b), pinned at row `at`: zapping
   * goes on through the list from there, and it is the last channel (`tuned`).
   */
  const pinOver = (row: LiveRow, at: number): void => {
    pin.value = { index: at, row, tune: true };
    go(at);
  };

  /** A menu over the player closed: the info bar shows again. */
  const barAgain = (): void => {
    if (open.value) showInfo();
  };

  const menu = createTrackMenu({
    nav,
    tracks: () => status.value.tracks,
    feed: () => subtitles.value.feed,
    switcher: () => ctrl(),
    delayed: (ms) => ctrl().setSubtitleDelay(ms),
    ...(options.subtitleSize === undefined ? {} : { size: options.subtitleSize }),
    ...(options.sized === undefined ? {} : { sized: options.sized }),
    closed: barAgain,
    stop: () => close(),
  });

  /** Whether a menu may open over the player: not over a card (the track menu, step 20b; the favourites, step 35c). */
  const menuRoom = (): boolean => {
    if (!open.value || status.value.state === 'failed' || refused.value !== null) return false;
    cancelEntry();
    infoTimer = clear(infoTimer);
    info.value = false;
    return true;
  };

  /** The track menu over the player; the info bar makes room for it. */
  const openMenu = (section: TrackSection): void => {
    if (menuRoom()) menu.show(section);
  };

  /** The favourites panel (step 35c) for the channel on the bar; the info bar makes room for it. */
  const favourites =
    options.favourites === undefined
      ? null
      : createFavouriteMenu({
          ...options.favourites,
          nav,
          closed: barAgain,
          stop: () => close(),
        });

  const openFavourites = (): void => {
    const row = rowAt(target.value);
    if (favourites !== null && row !== null && menuRoom()) favourites.show(row.item);
  };

  /** The sleep timer's next value (step 96n3, W5): a movie's button and the Edit panel's row step it Off, 30, 60, 90, 120, Off. */
  const stepSleep = (): void => {
    const set = guard.sleep.peek();
    guard.setSleep(nextSleep(set === null ? null : set.minutes));
  };
  const sleepControl: SleepControl = { timer: guard.sleep, step: stepSleep };

  /** "Edit channel" (step 36c) for the channel on the bar; the info bar makes room for it. */
  const openEdit = (): void => {
    const row = rowAt(target.value);
    const edit = options.editChannel;
    if (edit !== undefined && row !== null && menuRoom()) edit.open(row.item, barAgain, () => close(), () => streamInfo.toggle(), sleepControl);
  };

  /** The menus over the player go (a card shows, or the player closes): their screens are on top of its own. */
  function closeMenus(): void {
    menu.close();
    favourites?.close();
    options.editChannel?.close();
  }

  const previousChannel = (): void => {
    showInfo();
    if (previous.value !== -1 && previous.value < list.count()) go(previous.value);
  };

  function cancelEntry(): void {
    entryTimer = clear(entryTimer);
    if (entry.value !== null) seq += 1;
    entry.value = null;
  }

  const commit = (): void => {
    const typed = entry.value;
    if (typed === null || typed.phase !== 'typing') return;
    entryTimer = clear(entryTimer);
    entry.value = { digits: typed.digits, phase: 'finding' };
    seq += 1;
    const mine = seq;
    list.find(Number(typed.digits)).then(
      (found) => {
        if (mine !== seq || !open.value) return;
        if (found === -1) {
          entry.value = { digits: typed.digits, phase: 'missing' };
          entryTimer = timers.set(() => {
            entryTimer = null;
            entry.value = null;
          }, MISSING_MS);
          return;
        }
        entry.value = null;
        // A channel no row holds (step 36b: one the user hid): over the list, at the bar's row.
        if (typeof found === 'number') go(found);
        else pinOver(found, Math.max(0, target.value));
      },
      () => {
        if (mine === seq) entry.value = null;
      },
    );
  };

  const digit = (d: number): void => {
    cancelSeek();
    const typed = entry.value;
    const digits = typed === null || typed.phase !== 'typing' ? String(d) : typed.digits.length < MAX_DIGITS ? typed.digits + d : typed.digits;
    entryTimer = clear(entryTimer);
    if (typed !== null && typed.phase !== 'typing') seq += 1;
    entry.value = { digits, phase: 'typing' };
    entryTimer = timers.set(() => {
      entryTimer = null;
      commit();
    }, DIGITS_MS);
  };

  /**
   * BACK on a live channel (step 67c): the row whose stream may go on in the live list's box, else
   * `null` (it stops). Only a live stream of a row of the list that is still on: no catch-up on the
   * bar (a hold's or a rewind's over the live stream too), no movie, no channel pinned over the
   * list; not failed, idle (a refusal stopped it), ended or paused (a plain hold). (Read before the
   * close clears them; the app is asked once the player's screen is gone.)
   */
  const keptRow = (): LiveRow | null => {
    const state = status.value.state;
    if (options.keep === undefined || film !== null || archive.value !== null || pin.peek() !== null) return null;
    if (state === 'failed' || state === 'idle' || state === 'ended' || state === 'paused') return null;
    return list.row(playing.value);
  };

  /** Closes the player's screen; `back` (the BACK key, step 67c): a live stream may go on in the live list's box. */
  const close = (back = false): void => {
    if (!open.value) return;
    const kept = back ? keptRow() : null;
    // The portrait player's box (step 103c1) goes with it: the next stream fills the screen, or the list's box below.
    if (inFrame) {
      inFrame = false;
      ctrl().setPreview(null);
    }
    // A movie left (step 26d): where it was, before the stream stops.
    keepFilm();
    // The menus' screens are on top of the player's: they go first.
    closeMenus();
    options.help?.close();
    streamInfo.hide();
    seq += 1;
    zapTimer = clear(zapTimer);
    entryTimer = clear(entryTimer);
    infoTimer = clear(infoTimer);
    // A hold goes with the player (step 66f: one with catch-up outlives its stopped stream).
    hold(null);
    cancelSeek();
    positionTimer = clear(positionTimer);
    stopNext();
    dropHint();
    // "Still watching?" and its count go with the player (step 39c); the sleep timer runs on.
    guard.watching(false);
    entry.value = null;
    info.value = false;
    open.value = false;
    archive.value = null;
    const left = film;
    film = null;
    movie.value = null;
    // The position, the time behind live and "Go live" (step 66e) go with them.
    showPosition();
    const shown = screen.value;
    screen.value = null;
    carded = false;
    refused.value = null;
    // A channel pinned over the list goes with the player: the list's own row plays at that row next time.
    pin.value = null;
    if (shown !== null && shown.open) nav.pop();
    options.chrome(false);
    // The app says where (the screen under the player is on top again).
    const box = kept === null ? null : options.keep!(playing.value, kept);
    if (box !== null) {
      // Into the live list's box (step 67c): the page is opaque again, then the picture goes into the box, then the hole opens; the stream plays on.
      previewing.value = playing.value;
      // "Still watching?"'s hours count from the close (step 67d2).
      guard.previewing(true);
      previewIn = box;
      previewOpened = true;
      previewAsk = liveAsk;
      ctrl().setPreview(box);
      if (options.previewChrome !== undefined) options.previewChrome(true);
    } else if (controller !== null) void controller.stop();
    resumeFrame = false;
    // A movie goes back to its details; a channel to its row.
    if (left !== null) left.closed();
    else options.closed(playing.value !== -1 ? playing.value : target.value, box !== null);
  };

  /** The list found the pinned channel (resumed, or kept through a catalog refresh) at row `found` (`-1`: it isn't in the list). */
  const located = (found: number, mine: { readonly index: number; readonly row: LiveRow }): void => {
    // Another row played (it dropped `pinned`), or a zap waits: the resumed channel isn't the one shown.
    if (pin.peek() !== mine || !open.value || found === -1 || target.value !== mine.index) return;
    // At its row now; the list's own row takes over once its chunk is in (no empty bar meanwhile).
    const moved = { index: found, row: mine.row };
    pin.value = moved;
    target.value = found;
    playing.value = found;
    const at = seq;
    list.load(found).then(
      (row) => {
        if (row !== null) pin.value = null;
        // Where the last channel is now, unless another play or a close came first.
        if (at === seq && row !== null && options.tuned !== undefined) options.tuned(row, found);
      },
      () => undefined,
    );
  };

  const onIntent = (intent: Intent, focus: Focus): boolean => {
    // "Still watching?" (step 39c): OK presses its focused button, LEFT and RIGHT move between the
    // two; STOP closes the player; any other key says someone is there, and does nothing else.
    if (guard.prompt.value !== null) {
      if (intent === 'OK' || intent === 'LEFT' || intent === 'RIGHT') return false;
      if (intent === 'STOP') close();
      else guard.keep();
      return true;
    }
    // A movie (step 26c): the channel keys do nothing (they don't reach the screens below either).
    const inFilm = movie.value !== null;
    const d = DIGIT_INTENTS.indexOf(intent as (typeof DIGIT_INTENTS)[number]);
    if (d !== -1) {
      if (!inFilm) digit(d);
      return true;
    }
    // A catch-up's and a movie's own keys (steps 25d, 26c), unless a card shows.
    const archived = (archive.value !== null || inFilm) && !carded;
    // The focus on the live seek bar with the bar up (step 96o2, W1).
    const onLiveSeek = !archived && !carded && info.value && focus.zone === 'seek' && liveSeek.value !== null;
    switch (intent) {
      case 'CH_UP':
      case 'CH_DOWN':
        zap(intent === 'CH_UP' ? 1 : -1);
        return true;
      case 'UP':
      case 'DOWN':
        if (archived) return upDown(intent === 'DOWN', focus);
        // A bar opened onto the live seek bar (W1, open question 4 (a)): between it and the buttons; a zap's bar zaps on.
        if (liveKeys && info.value && liveSeek.value !== null) return upDown(intent === 'DOWN', focus);
        zap(intent === 'UP' ? 1 : -1);
        return true;
      case 'PLAY_PAUSE':
        // On live (step 66d): a hold, or a held channel played on.
        return playPause();
      case 'FF':
      case 'RW':
        // On live (step 66e): RW rewinds; FF has nothing ahead.
        if (!archived) return intent === 'RW' && rewindLive('jump');
        seekBy(intent === 'FF' ? 1 : -1, 'jump');
        return true;
      case 'PREV_CH':
      case 'YELLOW':
        if (inFilm) return true;
        cancelEntry();
        previousChannel();
        return true;
      case 'RED':
        // The info bar's star (step 39b): a channel's favourites panel.
        if (!inFilm) openFavourites();
        return true;
      case 'AUDIO':
        openMenu('audio');
        return true;
      case 'SUBTITLES':
        openMenu('text');
        return true;
      case 'GUIDE':
      case 'GREEN': {
        // Step 39a: on a channel, where the app says the key acts (over the live screen or the guide).
        const then = inFilm || options.toGuide === undefined ? null : options.toGuide(under);
        if (then !== null) {
          const index = playing.value !== -1 ? playing.value : target.value;
          close();
          then(index);
        }
        return true;
      }
      case 'INFO':
        if (info.value) {
          infoTimer = clear(infoTimer);
          info.value = false;
        } else if (!openOnLiveSeek()) showInfo();
        return true;
      case 'BACK':
        if (entry.value !== null) cancelEntry();
        // Step 96n1 (W4): a bar that would hide by itself goes first; a second Back leaves. "Connecting…", a card or a hold leave at once.
        else if (info.value && pictureShows()) hideInfo();
        // A live stream may go on in the live list's box (step 67c).
        else close(true);
        return true;
      case 'STOP':
        close();
        return true;
      case 'OK':
        if (entry.value !== null) {
          commit();
          return true;
        }
        // On the live seek bar (W1): OK holds the channel, as PLAY_PAUSE does.
        if (onLiveSeek) {
          pauseLive();
          showInfo();
          return true;
        }
        // The first OK shows the info bar (onto the live seek bar when there is one); with it up, OK presses the focused button.
        if (!info.value && openOnLiveSeek()) return true;
        if (!info.value && focus.zone === 'actions') {
          showInfo();
          return true;
        }
        showInfo();
        return false;
      case 'LEFT':
      case 'RIGHT':
        // A catch-up seeks: on the seek bar, or with the bar hidden. The timeline runs left to right in every language.
        if (archived && (!info.value || focus.zone !== 'actions')) {
          seekBy(intent === 'RIGHT' ? 1 : -1, 'step');
          return true;
        }
        // Live with the bar hidden (step 66e): LEFT rewinds a minute.
        if (intent === 'LEFT' && !info.value && rewindLive('step')) return true;
        // On the live seek bar (W1): LEFT rewinds a minute; RIGHT, at the live edge, has nothing ahead.
        if (onLiveSeek) {
          if (intent === 'LEFT') rewindLive('step');
          showInfo();
          return true;
        }
        // Hidden, RIGHT opens the bar onto the live seek bar.
        if (!info.value && openOnLiveSeek()) return true;
        if (!info.value && focus.zone === 'actions') {
          showInfo();
          return true;
        }
        showInfo();
        return false;
      default:
        return false;
    }
  };

  const onSelect = (focus: Focus): void => {
    const action = focus.zone === 'actions' ? actions.value[focus.index] : undefined;
    if (action === 'tracks') openMenu('audio');
    else if (action === 'stats') streamInfo.toggle();
    else if (action === 'picture') nextMode();
    else if (action === 'sleep') stepSleep();
    else if (action === 'previous') previousChannel();
    else if (action === 'favourite') openFavourites();
    else if (action === 'edit') openEdit();
    else if (action === 'startOver') startOver();
    else if (action === 'goLive') goLive();
    // OK on a catch-up's or a movie's seek bar (steps 25d, 26c; hidden, the focus is on it) pauses it or plays it on;
    // a click on the live seek bar (W1) holds the channel, as OK on it does (step 102c).
    else if (focus.zone === 'seek') playPause();
    // "Still watching?" (step 39c): "Keep watching", or the way out.
    else if (focus.zone === 'card' && guard.prompt.value !== null) {
      if (focus.index === 0) guard.keep();
      else close();
    }
    // The config's refusal (step 30c2b): its one button closes the player.
    else if (focus.zone === 'card' && refused.value !== null) close();
    // The error card's "Help" (step 96r2; no other card has a third button).
    else if (focus.zone === 'card' && focus.index === 2) options.help?.open(status.value.failure?.category === 'internet' ? 'play' : 'codes', () => close());
    // A movie's cards (step 26c): the error card's "Try again" plays on from where it was; "Back" closes the player.
    else if (focus.zone === 'card' && film !== null && focus.index === 0 && status.value.state === 'failed') playFilm(lastAt);
    // An episode's end (step 27c2): "Play now" plays the next one; "Back" closes the player.
    else if (focus.zone === 'card' && film !== null && focus.index === 0 && upNext.value !== null) playNext();
    else if (focus.zone === 'card' && film !== null) close();
    // The end's card (step 25d): "Watch live" and "Back to the guide".
    else if (focus.zone === 'card' && focus.index === 0 && status.value.state === 'ended') go(playing.value);
    else if (focus.zone === 'card' && focus.index === 0) go(playing.value !== -1 ? playing.value : target.value, archive.value);
    else if (focus.zone === 'card') close();
  };

  // The app hides (step 26d): a movie's position is saved while the engine still has it.
  const stopLifecycle =
    options.lifecycle === undefined
      ? () => undefined
      : options.lifecycle((event) => {
          if (event === 'hidden') {
            keepFilm();
            hidden = true;
            // The next episode's countdown stops (step 27c2): the card stays, without it.
            nextTimer = clear(nextTimer);
            const shown = upNext.value;
            if (shown !== null) upNext.value = { play: shown.play, seconds: null };
            // "Still watching?" goes and the counts stop (step 39c): leaving the app is an answer.
            guard.hidden();
          } else if (event === 'visible') {
            hidden = false;
            guard.visible();
          }
        });

  // The network came back (step 42a): the internet's card plays again by itself, the way its "Try
  // again" does (a movie on from where it was, a channel or its programme again). Once per return:
  // a retry that fails shows the card again, and the next return tries again.
  const stopNetwork =
    options.networkBack === undefined
      ? () => undefined
      : options.networkBack(() => {
          const s = status.peek();
          if (!open.peek() || hidden || refused.peek() !== null || s.state !== 'failed' || s.failure === null || s.failure.category !== 'internet') return;
          if (film !== null) playFilm(lastAt);
          else go(playing.peek() !== -1 ? playing.peek() : target.peek(), archive.peek());
        });

  // The config's disable-playback arriving while the player is open (step 30c2b): the stream stops, the card shows.
  const stopRefusal =
    options.refusal === undefined
      ? () => undefined
      : options.refusal.subscribe((rule) => {
          if (rule === null) return;
          // A preview (step 67b) ends: nothing plays while the rule holds.
          if (!open.value) {
            endPreview(true);
            return;
          }
          if (refused.peek() === null) refuse(rule, true);
          // Already refused: the card shows the newest copy of the rule.
          else refused.value = rule;
        });

  // A config answer (step 30c3b): the blocklist may have changed, so the stream on show is asked about again,
  // the live list's box's too (RELAY step 91): a blocked preview fails, so OK opens a refused play instead of taking it over.
  const stopBlocklist =
    options.blocklist === undefined
      ? () => undefined
      : options.blocklist.subscribe(() => {
          if ((open.value || previewOpened) && controller !== null) controller.checkBlocklist();
        });

  // "Start over" (step 66c): a channel's bar has one more button, last, while the programme on air on
  // the bar's channel can start over. It follows the bar's row, live or catch-up, and the list.
  // "Go live" (step 66e) takes the place while the catch-up came from live.
  const stopSlot = effect(() => {
    if (options.listed !== undefined) void options.listed.value;
    const goingLive = fromLive.value;
    const top = screen.value;
    if (top === null || actions.peek() === MOVIE_ACTIONS) return;
    const buttons = goingLive ? goLiveActions : startOverNow() === null ? channelActions : startOverActions;
    // (The same buttons again change nothing: neither the signal nor the zone tells anyone.)
    actions.value = buttons;
    top.update(actionsZone(buttons.length));
  });

  // The live seek bar (step 96o2, W1) follows the channel playing, its state, a catch-up or a hold
  // over it, and the list's now/next and minute; its time moves on while the bar shows.
  const stopLiveSeek = effect(() => {
    if (options.listed !== undefined) void options.listed.value;
    const programme = liveSeekProgramme();
    const shown = info.value;
    untracked(() => {
      showLiveSeek(programme);
      liveTimer = clear(liveTimer);
      if (programme !== null && shown) liveTimer = timers.set(tickLive, POSITION_MS);
    });
  });

  // The bar went: its live seek bar's keys go with it (the next one opens onto it by OK, INFO or RIGHT).
  const stopLiveKeys = effect(() => {
    if (!info.value) liveKeys = false;
  });

  // The focus on a button with a colour key's mark, the bar up (step 96o3, W2): main's `colour-keys` tip. A
  // key moving the focus tells the navigator's listeners; the bar showing over a focus already there, this effect.
  const markFocused = (focus: Focus): void => {
    if (!info.peek() || focus.screen !== 'player' || focus.zone !== 'actions') return;
    const action = actions.peek()[focus.index];
    if (action === undefined || ACTION_KEYS[action] === undefined || (action === 'previous' && previous.peek() === -1)) return;
    options.colourKeyFocused?.();
  };
  const stopMarkFocus = nav.subscribe(markFocused);

  /** A touch screen's command acts (step 102c): the player shows, and "Still watching?" isn't asking. */
  const may = (): boolean => open.value && guard.prompt.value === null;
  const stopMarkBar = effect(() => {
    if (info.value) untracked(() => markFocused(nav.snapshot()));
  });

  return {
    open,
    screen,
    target,
    playing,
    previous,
    status,
    info,
    entry,
    plays,
    menu,
    favourites,
    subtitles,
    streamInfo,
    picture,
    pictureModes: () => ctrl().pictureModes,
    setPicture: choosePicture,
    setSubtitleSize: (size) => menu.setSize(size),
    watchClock,
    helps,
    setWatchClock(on: boolean): void {
      if (on === watchClock.value) return;
      watchClock.value = on;
      if (options.watchClocked !== undefined) options.watchClocked(on);
    },
    still: guard.prompt,
    stillHours: guard.hours,
    setStillHours(hours: number | null): void {
      if (hours === guard.hours.value) return;
      guard.setHours(hours);
      if (options.stillSet !== undefined) options.stillSet(hours);
    },
    infoBar,
    setInfoBar(seconds: number): void {
      if (seconds === infoBar.value || asInfoBar(seconds) !== seconds) return;
      infoBar.value = seconds;
      if (options.infoBarSet !== undefined) options.infoBarSet(seconds);
    },
    sleep: guard.sleep,
    setSleep: (minutes) => guard.setSleep(minutes),
    activity(): void {
      // A key for a screen that came over the prompt (settings.js loading late for the pencil): someone is there.
      if (guard.prompt.value !== null && nav.top !== screen.value) guard.keep();
      else guard.activity();
    },
    archive,
    position,
    behind,
    liveSeek,
    liveAgain,
    notYet,
    holding,
    movie,
    actions,
    upNext,
    refused,
    failedLogo,
    logoFailed(url: string): void {
      failedLogo.value = url;
    },
    radio(): RadioCard | null {
      return radioCard(rowAt(playing.value), status.value.state, movie.value !== null, failedLogo.value);
    },
    previewing,
    previews,
    preview,
    endPreview: () => endPreview(true),
    pauseForAlert,
    resumeAfterAlert,
    show(index: number): void {
      // The live list's preview of this row's channel (step 67c): the player takes its stream over, with no new play.
      const taken = takesPreview(index);
      if (openScreen(channelActions, index)) go(index, null, taken);
    },
    catchup(index: number, programme: ArchiveProgramme): void {
      if (openScreen(channelActions, index)) go(index, programme);
    },
    resume(row: LiveRow, guess: number): void {
      if (open.value) return;
      const mine = { index: guess, row };
      pin.value = mine;
      openScreen(channelActions, guess);
      go(mine.index);
      mark('lablo:resume');
      resumeFrame = true;
      list.locate(row.item.key, mine.index).then(
        (found) => located(found, mine),
        () => undefined,
      );
    },
    over(row: LiveRow, guess: number): void {
      if (openScreen(channelActions, guess)) pinOver(row, guess);
    },
    playMovie(next: MoviePlay): void {
      if (openScreen(MOVIE_ACTIONS)) startFilm(next);
    },
    row: rowAt,
    listChanging(): void {
      // A movie isn't in the list.
      if (!open.value || film !== null) return;
      // The stream playing (none: -1, no row; a zap that waits plays the new list's row when it fires).
      const at = playing.value;
      const row = rowAt(at);
      if (row !== null) {
        const mine = { index: at, row };
        pin.value = mine;
        list.locate(row.item.key, at).then(
          (found) => located(found, mine),
          () => undefined,
        );
      }
      // PRE-CH's channel: its row in the new list, or none when it is gone.
      const before = previous.value;
      const earlier = list.row(before);
      if (earlier === null) return;
      list.locate(earlier.item.key, before).then(
        (found) => {
          if (previous.value !== before) return;
          previous.value = found;
          // "Previous channel" went dim under the focus: it moves on to the next button (step 96b, V1).
          const top = screen.value;
          if (found === -1 && top !== null && top.active === 'actions' && actions.value[top.position('actions').index] === 'previous') top.focus('actions', firstAction());
        },
        () => undefined,
      );
    },
    zap(delta: number): void {
      if (may()) zap(delta);
    },
    playPause: () => may() && playPause(),
    seek: (time) => may() && seekPoint(time),
    openMenu(section: TrackSection): void {
      if (may()) openMenu(section);
    },
    frame(box: Rect | null): void {
      if (!open.value) return;
      inFrame = box !== null;
      ctrl().setPreview(box);
    },
    close: () => close(),
    dispose(): void {
      close();
      endPreview(true);
      stopSlot();
      stopLiveSeek();
      stopLiveKeys();
      stopMarkFocus();
      stopMarkBar();
      liveTimer = clear(liveTimer);
      stopLifecycle();
      stopNetwork();
      stopRefusal();
      stopBlocklist();
      guard.dispose();
      favourites?.dispose();
      if (unsubscribe !== null) unsubscribe();
      if (unsubscribeSubtitles !== null) unsubscribeSubtitles();
      unsubscribe = null;
      unsubscribeSubtitles = null;
    },
  };
}
