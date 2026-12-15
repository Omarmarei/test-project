import type { ReadonlySignal, Signal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { PictureMode } from '@lablo/player';
import type { Navigator, ScreenSpec } from '@lablo/ui';
import type { TrackLang } from '../player/player-memory';
import type { CaptionBackground, CaptionColor, ChannelView, Density, Logos, Theme } from '../player/appearance';
import { CAPTION_BACKGROUNDS, CAPTION_COLORS, CHANNEL_VIEWS, DENSITIES, LOGO_SIZES, THEMES } from '../player/appearance';
import type { SubtitleSize } from '../player/track-menu';
import { DEFAULT_SUBTITLE_SIZE, SUBTITLE_SIZES } from '../player/track-menu';
import type { SleepTimer } from '../player/watch-guard';
import { DEFAULT_STILL_HOURS } from '../player/watch-guard';
import { DEFAULT_INFO_BAR, INFO_BAR_SECONDS } from '../player/info-bar';
import type { BufferMode } from '../player/play-tuning';
import { BUFFER_MODES } from '../player/play-tuning';
import { SETTINGS_VISIBLE } from './settings-window';

/**
 * Settings › "Player" (RELAY step 38d3): a page of rows, each with its value beside its name.
 * OK goes round a row's values; LEFT and RIGHT step towards the reading end (RIGHT in English,
 * LEFT in Arabic) and stop at the ends, as the track menu's style rows do. The focused row's value
 * has a chevron on each side that says so, the one towards an end dimmed (`valueEnds`, step 96s).
 *
 *   audio      "Same as the app", Arabic, English: the sound a stream plays first
 *   subtitles  Off, Arabic, English: the subtitles turned on when a stream has them
 *   size       Small, Medium, Large: the player's subtitle size (the track menu's "Size")
 *   picture    the modes the TV's engine can show (the info bar's "Picture")
 *   clock      Off, On: the time over the video while the info bar is hidden (step 39a)
 *   still      Never, After 2, 4 or 6 hours: "Still watching?" after that long with no key (step 39c)
 *   sleep      Off, 30, 60, 90 or 120 minutes: the sleep timer, counted from the change (step 39c)
 *   buffer     Fast start, Stable: "Buffering", the watchdog's patience and AVPlay's buffers (step 39d)
 *   preview    Off, On: "Preview while browsing" (step 67c2), the live list's box beside the list
 *   infoBar    5, 10 or 30 seconds: "Info bar stays" (step 96n1), the player's bar after the last key
 *   access     "Accessibility" (step 55): opens a page of its own with step 43's three rows,
 *              captionBg, captionColor, largeText: the captions' box (Dark, None, Solid), their
 *              colour, and "Larger text"; Back returns to this row
 *
 * Main gives the values and their changes (`PlayerSettingsOptions`): the languages are the
 * profile's (`player-memory.ts`), read at each stream's tracks; the size and the picture are the
 * player's own, so the next play shows them (the clock at once). A content's own remembered
 * track choice still wins. The sleep timer is the player's own too, for the app's run only: its
 * row reads it as it stands (`sleep`), so it shows Off once the timer has ended. "Buffering" is the
 * profile's, read at each play (`play-tuning.ts`). "Preview while browsing" is the profile's and
 * the live screen's, shown at once (on: the box's column; off: the list at its full width, nothing
 * previews). The rows scroll, seven in view (step 39d), as
 * the settings list does. "Accessibility"'s page shares the values and their changes: it opens
 * only from this page, so the values it shows are the ones this page read at its opening.
 *
 * Settings › "Appearance" (step 82b) is a third page of the same values, opened from its own
 * Settings row (`openAppearance`): the theme (Dark, Light, High contrast, Black; the player stays
 * dark in each), then "Larger text", the same setting as Accessibility's row, then "List density"
 * (step 82c2: Normal, Compact; the live channel list's rows), then "Channel logos" (step 82c3: Off,
 * Small, Large; in the same rows), then "Channel view" (step 82d: List, Grid; the live screen's),
 * then "Guide density" (step 82e: Normal, Compact; the guide's rows and minutes in view).
 * Each is the profile's (`player.options`, each TV's own) and shown at once (the density, the logos
 * and the view when Settings closes, the guide's density at its next open).
 *
 * Main-safe as the settings are: no `trim`, `.sort(`, regex or object spread.
 */

export const PLAYER_SETTINGS_SCREEN = 'player-settings';
/** "Accessibility"'s page (step 55), over Settings › "Player". */
export const PLAYER_ACCESS_SCREEN = 'player-access';
/** Settings › "Appearance"'s page (step 82b), over the settings list. */
export const APPEARANCE_SCREEN = 'appearance';

/** "Accessibility"'s rows (step 43's, on their own page since step 55): the subtitles' look; "Larger text" is Appearance's alone since step 96d (G6). */
export type PlayerAccessRow = 'captionBg' | 'captionColor';
export const PLAYER_ACCESS_ROWS: readonly PlayerAccessRow[] = ['captionBg', 'captionColor'];

/** "Appearance"'s rows (step 82b): the theme, "Larger text" (its one place since step 96d), then the live list's density (step 82c2) and logos (step 82c3), the live screen's view (step 82d), and the guide's density (step 82e). */
export type AppearanceRow = 'theme' | 'largeText' | 'density' | 'logos' | 'view' | 'guideDensity';
export const APPEARANCE_ROWS: readonly AppearanceRow[] = ['theme', 'largeText', 'density', 'logos', 'view', 'guideDensity'];

/** The rows with a value, on any of the pages. */
export type PlayerValueRow = 'audio' | 'subtitles' | 'size' | 'picture' | 'clock' | 'still' | 'sleep' | 'buffer' | 'preview' | 'infoBar' | PlayerAccessRow | AppearanceRow;
/** Settings › "Player"'s rows: the values, then "Accessibility", which opens its page. */
export type PlayerSettingsRow = Exclude<PlayerValueRow, PlayerAccessRow | AppearanceRow> | 'access';
export const PLAYER_SETTINGS_ROWS: readonly PlayerSettingsRow[] = ['audio', 'subtitles', 'size', 'picture', 'clock', 'still', 'sleep', 'buffer', 'preview', 'infoBar', 'access'];

/** The languages the audio and subtitle rows go round: `null` ("Same as the app", "Off") first. */
export const TRACK_CHOICES: readonly (TrackLang | null)[] = [null, 'ar', 'en', 'fr', 'es'];

/** The clock row's values (step 39a): Off, then On. */
export const CLOCK_CHOICES: readonly boolean[] = [false, true];

/** "Still watching?"'s values (step 39c), in hours: never (`null`), then the guard's `STILL_HOURS`. */
export const STILL_CHOICES: readonly (number | null)[] = [null, 2, 4, 6];

/** The sleep timer's values (step 39c), in minutes: off (`null`), then the guard's `SLEEP_MINUTES`. */
export const SLEEP_CHOICES: readonly (number | null)[] = [null, 30, 60, 90, 120];

/** The rows' values now. */
export interface PlayerValues {
  /** `null`: the app's language first. */
  readonly audio: TrackLang | null;
  /** `null`: none turned on. */
  readonly subtitles: TrackLang | null;
  readonly size: SubtitleSize;
  readonly picture: PictureMode;
  /** "Clock while watching" (step 39a). */
  readonly clock: boolean;
  /** "Still watching?" (step 39c): the hours without a key before it asks (`null`: never). */
  readonly still: number | null;
  /** "Info bar stays" (step 96n1): the player's bar's seconds after the last key. */
  readonly infoBar: number;
  /** "Buffering" (step 39d). */
  readonly buffer: BufferMode;
  /** "Preview while browsing" (step 67c2). */
  readonly preview: boolean;
  /** Step 43: the captions' box and colour, and "Larger text". */
  readonly captionBg: CaptionBackground;
  readonly captionColor: CaptionColor;
  readonly largeText: boolean;
  /** Step 82b: the app's colours. */
  readonly theme: Theme;
  /** Step 82c2: the live list's density. */
  readonly density: Density;
  /** Step 82c3: logos in the live list's rows. */
  readonly logos: Logos;
  /** Step 82d: the live screen's channel view. */
  readonly view: ChannelView;
  /** Step 82e: the guide's density. */
  readonly guideDensity: Density;
}

/** What main gives (step 38d3): the player's values and their changes. */
export interface PlayerSettingsOptions {
  /** The picture modes the TV's engine can show (this makes the player's controller). */
  modes(): readonly PictureMode[];
  /** The values now, read after `modes` (a kept mode the engine lacks shows as `fit` once the controller is made). */
  values(): PlayerValues;
  setAudio(lang: TrackLang | null): void;
  setSubtitles(lang: TrackLang | null): void;
  setSize(size: SubtitleSize): void;
  setPicture(mode: PictureMode): void;
  setClock(on: boolean): void;
  setStill(hours: number | null): void;
  setInfoBar(seconds: number): void;
  /** The sleep timer as it stands (step 39c; `null`: off), read from the player's signal: a row that reads it while drawing follows it. */
  sleep(): SleepTimer | null;
  /** Sets the sleep timer to `minutes` from now (`null`: off). */
  setSleep(minutes: number | null): void;
  setBuffer(mode: BufferMode): void;
  setPreview(on: boolean): void;
  setCaptionBg(value: CaptionBackground): void;
  setCaptionColor(value: CaptionColor): void;
  setLargeText(on: boolean): void;
  setTheme(value: Theme): void;
  setDensity(value: Density): void;
  setLogos(value: Logos): void;
  setView(value: ChannelView): void;
  setGuideDensity(value: Density): void;
}

export interface PlayerSettings {
  readonly audio: ReadonlySignal<TrackLang | null>;
  readonly subtitles: ReadonlySignal<TrackLang | null>;
  readonly size: ReadonlySignal<SubtitleSize>;
  readonly picture: ReadonlySignal<PictureMode>;
  readonly clock: ReadonlySignal<boolean>;
  readonly still: ReadonlySignal<number | null>;
  readonly infoBar: ReadonlySignal<number>;
  readonly buffer: ReadonlySignal<BufferMode>;
  readonly preview: ReadonlySignal<boolean>;
  readonly captionBg: ReadonlySignal<CaptionBackground>;
  readonly captionColor: ReadonlySignal<CaptionColor>;
  readonly largeText: ReadonlySignal<boolean>;
  readonly theme: ReadonlySignal<Theme>;
  readonly density: ReadonlySignal<Density>;
  readonly logos: ReadonlySignal<Logos>;
  readonly view: ReadonlySignal<ChannelView>;
  readonly guideDensity: ReadonlySignal<Density>;
  /** The sleep timer as it stands (main's `sleep`). */
  sleep(): SleepTimer | null;
  /** The picture modes the page offers (read at each opening). */
  readonly modes: ReadonlySignal<readonly PictureMode[]>;
  /** Opens the page over the settings, its values read again; on `row` (a tip's "Show me", step 96i3), else the first. */
  open(row?: PlayerSettingsRow): void;
  /** Opens "Appearance"'s page over the settings (step 82b), its values read again. */
  openAppearance(): void;
}

/** A row of any page by the focus's place: Settings › "Player"'s, "Accessibility"'s or "Appearance"'s. */
function rowAt(screen: string, index: number): PlayerSettingsRow | PlayerAccessRow | AppearanceRow | undefined {
  if (screen === APPEARANCE_SCREEN) return APPEARANCE_ROWS[index];
  return screen === PLAYER_ACCESS_SCREEN ? PLAYER_ACCESS_ROWS[index] : PLAYER_SETTINGS_ROWS[index];
}

/**
 * The value after `value` in `list`: OK (`step` 0) goes round the list; LEFT or RIGHT (`step` 1 or
 * -1) goes towards an end and no further. A value the list lacks (`indexOf` -1) moves to its first
 * either way.
 */
export function nextValue<T>(list: readonly T[], value: T, step: 0 | 1 | -1): T {
  const at = list.indexOf(value);
  if (step === 0) return list[(at + 1) % list.length]!;
  const to = at + step;
  return list[to < 0 ? 0 : to >= list.length ? list.length - 1 : to]!;
}

/** Which way LEFT or RIGHT steps a value: RIGHT towards the list's end in English, LEFT in Arabic. */
export function stepOf(intent: 'LEFT' | 'RIGHT', dir: 'ltr' | 'rtl'): 1 | -1 {
  return (intent === 'RIGHT') === (dir === 'ltr') ? 1 : -1;
}

/** Where a row's value stands in its list (step 96s, G3): at an end, LEFT or RIGHT goes no further that way. */
export interface ValueEnds {
  readonly first: boolean;
  readonly last: boolean;
}

/** `value`'s place in `list`; a value the list lacks is at neither end (`nextValue` moves it to the first). */
export function endsOf<T>(list: readonly T[], value: T): ValueEnds {
  const at = list.indexOf(value);
  return { first: at === 0, last: at >= 0 && at === list.length - 1 };
}

/** An Off / On switch's: Off first. */
export function switchEnds(on: boolean): ValueEnds {
  return { first: !on, last: on };
}

/** Row `row`'s value's place among what `change` steps it through; the picture's are the `modes` the TV can show. */
export function valueEnds(row: PlayerValueRow, values: PlayerValues & { readonly sleep: SleepTimer | null }, modes: readonly PictureMode[]): ValueEnds {
  if (row === 'audio' || row === 'subtitles') return endsOf(TRACK_CHOICES, values[row]);
  if (row === 'size') return endsOf(SUBTITLE_SIZES, values.size);
  if (row === 'picture') return endsOf(modes, values.picture);
  if (row === 'still') return endsOf(STILL_CHOICES, values.still);
  if (row === 'sleep') return endsOf(SLEEP_CHOICES, values.sleep === null ? null : values.sleep.minutes);
  if (row === 'infoBar') return endsOf(INFO_BAR_SECONDS, values.infoBar);
  if (row === 'buffer') return endsOf(BUFFER_MODES, values.buffer);
  if (row === 'captionBg') return endsOf(CAPTION_BACKGROUNDS, values.captionBg);
  if (row === 'captionColor') return endsOf(CAPTION_COLORS, values.captionColor);
  if (row === 'theme') return endsOf(THEMES, values.theme);
  if (row === 'density' || row === 'guideDensity') return endsOf(DENSITIES, values[row]);
  if (row === 'logos') return endsOf(LOGO_SIZES, values.logos);
  if (row === 'view') return endsOf(CHANNEL_VIEWS, values.view);
  return switchEnds(values[row]);
}

/** `value` moved in `list` by `step`; a new value is shown and told once (`set`). */
function move<T>(value: Signal<T>, list: readonly T[], step: 0 | 1 | -1, set: (next: T) => void): void {
  const next = nextValue(list, value.value, step);
  if (next === value.value) return;
  value.value = next;
  set(next);
}

export function createPlayerSettings(nav: Navigator, options: PlayerSettingsOptions): PlayerSettings {
  const audio = signal<TrackLang | null>(null);
  const subtitles = signal<TrackLang | null>(null);
  const size = signal<SubtitleSize>(DEFAULT_SUBTITLE_SIZE);
  const picture = signal<PictureMode>('fit');
  const modes = signal<readonly PictureMode[]>(['fit']);
  const clock = signal(false);
  const still = signal<number | null>(DEFAULT_STILL_HOURS);
  const infoBar = signal(DEFAULT_INFO_BAR);
  const buffer = signal<BufferMode>('fast');
  const preview = signal(true);
  const captionBg = signal<CaptionBackground>('dark');
  const captionColor = signal<CaptionColor>('white');
  const largeText = signal(false);
  const theme = signal<Theme>('dark');
  const density = signal<Density>('normal');
  const logos = signal<Logos>('off');
  const view = signal<ChannelView>('list');
  const guideDensity = signal<Density>('normal');

  const change = (row: PlayerSettingsRow | PlayerAccessRow | AppearanceRow | undefined, step: 0 | 1 | -1): void => {
    if (row === 'audio') move(audio, TRACK_CHOICES, step, (lang) => options.setAudio(lang));
    else if (row === 'subtitles') move(subtitles, TRACK_CHOICES, step, (lang) => options.setSubtitles(lang));
    else if (row === 'size') move(size, SUBTITLE_SIZES, step, (next) => options.setSize(next));
    else if (row === 'picture') move(picture, modes.value, step, (mode) => options.setPicture(mode));
    else if (row === 'clock') move(clock, CLOCK_CHOICES, step, (on) => options.setClock(on));
    else if (row === 'still') move(still, STILL_CHOICES, step, (hours) => options.setStill(hours));
    else if (row === 'infoBar') move(infoBar, INFO_BAR_SECONDS, step, (seconds) => options.setInfoBar(seconds));
    else if (row === 'buffer') move(buffer, BUFFER_MODES, step, (mode) => options.setBuffer(mode));
    else if (row === 'preview') move(preview, CLOCK_CHOICES, step, (on) => options.setPreview(on));
    else if (row === 'captionBg') move(captionBg, CAPTION_BACKGROUNDS, step, (value) => options.setCaptionBg(value));
    else if (row === 'captionColor') move(captionColor, CAPTION_COLORS, step, (value) => options.setCaptionColor(value));
    else if (row === 'largeText') move(largeText, CLOCK_CHOICES, step, (on) => options.setLargeText(on));
    else if (row === 'theme') move(theme, THEMES, step, (value) => options.setTheme(value));
    else if (row === 'density') move(density, DENSITIES, step, (value) => options.setDensity(value));
    else if (row === 'logos') move(logos, LOGO_SIZES, step, (value) => options.setLogos(value));
    else if (row === 'view') move(view, CHANNEL_VIEWS, step, (value) => options.setView(value));
    else if (row === 'guideDensity') move(guideDensity, DENSITIES, step, (value) => options.setGuideDensity(value));
    else if (row === 'sleep') {
      // The sleep timer is the player's: the row shows what main says, and a new value starts it from now.
      const set = options.sleep();
      const minutes = set === null ? null : set.minutes;
      const next = nextValue(SLEEP_CHOICES, minutes, step);
      if (next !== minutes) options.setSleep(next);
    }
  };

  /** The values read again (at each page's opening). */
  const read = (): void => {
    const now = options.values();
    audio.value = now.audio;
    subtitles.value = now.subtitles;
    size.value = now.size;
    picture.value = now.picture;
    clock.value = now.clock;
    still.value = now.still;
    infoBar.value = now.infoBar;
    buffer.value = now.buffer;
    preview.value = now.preview;
    captionBg.value = now.captionBg;
    captionColor.value = now.captionColor;
    largeText.value = now.largeText;
    theme.value = now.theme;
    density.value = now.density;
    logos.value = now.logos;
    view.value = now.view;
    guideDensity.value = now.guideDensity;
  };
  const onIntent: ScreenSpec['onIntent'] = (intent, focus) => {
    if (intent !== 'LEFT' && intent !== 'RIGHT') return false;
    // ("Accessibility"'s row has no value: nothing moves.)
    change(rowAt(focus.screen, focus.index), stepOf(intent, focus.dir));
    return true;
  };

  return {
    audio,
    subtitles,
    size,
    picture,
    clock,
    still,
    infoBar,
    buffer,
    preview,
    captionBg,
    captionColor,
    largeText,
    theme,
    density,
    logos,
    view,
    guideDensity,
    sleep: () => options.sleep(),
    modes,
    openAppearance(): void {
      read();
      nav.push({
        id: APPEARANCE_SCREEN,
        zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: APPEARANCE_ROWS.length, visible: SETTINGS_VISIBLE }],
        onIntent,
        onSelect: (focus) => change(rowAt(focus.screen, focus.index), 0),
      });
    },
    open(row?: PlayerSettingsRow): void {
      modes.value = options.modes();
      read();
      const page = nav.push({
        id: PLAYER_SETTINGS_SCREEN,
        zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: PLAYER_SETTINGS_ROWS.length, visible: SETTINGS_VISIBLE }],
        onIntent,
        onSelect: (focus) => {
          const row = rowAt(focus.screen, focus.index);
          if (row !== 'access') {
            change(row, 0);
            return;
          }
          // "Accessibility" (step 55): its page over this one; Back comes back to this row.
          nav.push({
            id: PLAYER_ACCESS_SCREEN,
            zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: PLAYER_ACCESS_ROWS.length, visible: SETTINGS_VISIBLE }],
            onIntent,
            onSelect: (inner) => change(rowAt(inner.screen, inner.index), 0),
          });
        },
      });
      if (row !== undefined) page.focus('rows', PLAYER_SETTINGS_ROWS.indexOf(row));
    },
  };
}
