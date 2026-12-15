import type { Intent } from '@lablo/platform-api';
import type { PictureMode } from '@lablo/player';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { EN_SETTINGS } from '../i18n/en-settings';
import { CAPTION_BACKGROUNDS, CAPTION_COLORS, CHANNEL_VIEWS, DENSITIES, LOGO_SIZES, THEMES } from '../player/appearance';
import type { SleepTimer } from '../player/watch-guard';
import { DEFAULT_STILL_HOURS, SLEEP_MINUTES, STILL_HOURS } from '../player/watch-guard';
import { BUFFER_MODES } from '../player/play-tuning';
import { SUBTITLE_SIZES } from '../player/track-menu';
import { INFO_BAR_SECONDS } from '../player/info-bar';
import { TRACK_LANGS } from '../player/player-memory';
import type { PlayerValueRow, PlayerValues } from './player-settings';
import { APPEARANCE_ROWS, APPEARANCE_SCREEN, CLOCK_CHOICES, PLAYER_ACCESS_ROWS, PLAYER_ACCESS_SCREEN, PLAYER_SETTINGS_ROWS, PLAYER_SETTINGS_SCREEN, SLEEP_CHOICES, STILL_CHOICES, TRACK_CHOICES, createPlayerSettings, nextValue, valueEnds } from './player-settings';

/**
 * Settings › "Player" (RELAY step 38d3): four rows, each changed in place by OK (round its values)
 * and by LEFT and RIGHT (towards the reading end, stopping at the ends); each change told to main
 * once, a value already shown told nothing.
 */

const ROW = 5;

function setup(values: PlayerValues, modes: readonly PictureMode[] = ['fit', 'zoom', 'stretch', '4:3']) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const settings = nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 10, visible: 7 }] });
  settings.focus('items', ROW);
  const told: string[] = [];
  /** The player's sleep timer, as main would give it: `setSleep` starts it at the test's time. */
  const timer: { set: SleepTimer | null } = { set: null };
  const options = {
    modes: vi.fn(() => modes),
    values: vi.fn(() => values),
    setAudio: vi.fn((lang: string | null) => told.push(`audio ${String(lang)}`)),
    setSubtitles: vi.fn((lang: string | null) => told.push(`subtitles ${String(lang)}`)),
    setSize: vi.fn((size: string) => told.push(`size ${size}`)),
    setPicture: vi.fn((mode: string) => told.push(`picture ${mode}`)),
    setClock: vi.fn((on: boolean) => told.push(`clock ${String(on)}`)),
    setStill: vi.fn((hours: number | null) => told.push(`still ${String(hours)}`)),
    setInfoBar: vi.fn((seconds: number) => told.push(`infoBar ${String(seconds)}`)),
    sleep: vi.fn(() => timer.set),
    setSleep: vi.fn((minutes: number | null) => {
      told.push(`sleep ${String(minutes)}`);
      timer.set = minutes === null ? null : { minutes, until: 1000 + minutes * 60_000 };
    }),
    setBuffer: vi.fn((mode: string) => told.push(`buffer ${mode}`)),
    setCaptionBg: vi.fn((value: string) => told.push(`captionBg ${value}`)),
    setCaptionColor: vi.fn((value: string) => told.push(`captionColor ${value}`)),
    setLargeText: vi.fn((on: boolean) => told.push(`largeText ${String(on)}`)),
    setPreview: vi.fn((on: boolean) => told.push(`preview ${String(on)}`)),
    setTheme: vi.fn((value: string) => told.push(`theme ${value}`)),
    setDensity: vi.fn((value: string) => told.push(`density ${value}`)),
    setLogos: vi.fn((value: string) => told.push(`logos ${value}`)),
    setView: vi.fn((value: string) => told.push(`view ${value}`)),
    setGuideDensity: vi.fn((value: string) => told.push(`guideDensity ${value}`)),
  };
  const page = createPlayerSettings(nav, options);
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = (...keys: Intent[]): void => {
    for (const key of keys) nav.handle(key);
  };
  const shown = (): unknown[] => [page.audio.value, page.subtitles.value, page.size.value, page.picture.value, page.clock.value];
  return { nav, settings, page, options, told, timer, at, press, shown };
}

const START: PlayerValues = { audio: null, subtitles: null, size: 'm', picture: 'fit', clock: false, still: 4, infoBar: 5, buffer: 'fast', preview: true, captionBg: 'dark', captionColor: 'white', largeText: false, theme: 'dark', density: 'normal', logos: 'off', view: 'list', guideDensity: 'normal' };

describe('nextValue (RELAY step 38d3)', () => {
  it('goes round the list on OK, and towards an end on LEFT or RIGHT, stopping there', () => {
    const list = ['a', 'b', 'c'];
    expect([nextValue(list, 'a', 0), nextValue(list, 'b', 0), nextValue(list, 'c', 0)]).toEqual(['b', 'c', 'a']);
    expect([nextValue(list, 'a', 1), nextValue(list, 'b', 1), nextValue(list, 'c', 1)]).toEqual(['b', 'c', 'c']);
    expect([nextValue(list, 'a', -1), nextValue(list, 'b', -1), nextValue(list, 'c', -1)]).toEqual(['a', 'a', 'b']);
  });

  it('moves a value the list lacks to its first, whichever way', () => {
    for (const step of [0, 1, -1] as const) expect(nextValue(['fit', 'stretch'], 'zoom', step)).toBe('fit');
    expect(nextValue([null, 'ar', 'en'], null, 0)).toBe('ar');
  });

  it('keeps a list of one where it is', () => {
    for (const step of [0, 1, -1] as const) expect(nextValue(['fit'], 'fit', step)).toBe('fit');
  });
});

describe('Settings › "Player" (RELAY step 38d3)', () => {
  it('opens its eleven rows over the settings, seven in view, the modes read before the values', () => {
    const t = setup({ audio: 'en', subtitles: 'ar', size: 'l', picture: 'stretch', clock: true, still: 6, infoBar: 30, buffer: 'stable', preview: false, captionBg: 'dark', captionColor: 'white', largeText: false, theme: 'dark', density: 'normal', logos: 'off', view: 'list', guideDensity: 'normal' }, ['fit', 'stretch', '4:3']);
    // Step 55: "Accessibility" last, which opens step 43's three rows on a page of their own; step 67c2's "Preview while browsing", then step 96n1's "Info bar stays" before it.
    expect(PLAYER_SETTINGS_ROWS).toEqual(['audio', 'subtitles', 'size', 'picture', 'clock', 'still', 'sleep', 'buffer', 'preview', 'infoBar', 'access']);
    expect(INFO_BAR_SECONDS).toEqual([5, 10, 30]);
    // Step 96d (G6): "Larger text" is Appearance's alone, and Settings' English says "subtitle", never "caption".
    expect(PLAYER_ACCESS_ROWS).toEqual(['captionBg', 'captionColor']);
    expect(Object.entries(EN_SETTINGS).filter(([, words]) => /caption/i.test(words)).map(([key]) => key)).toEqual([]);
    expect([EN_SETTINGS['playerSettings.captionBg'], EN_SETTINGS['playerSettings.captionColor']]).toEqual(['Subtitle background', 'Subtitle colour']);
    expect(TRACK_CHOICES).toEqual([null, ...TRACK_LANGS]);
    expect(TRACK_CHOICES).toEqual([null, 'ar', 'en', 'fr', 'es']);
    expect(CLOCK_CHOICES).toEqual([false, true]);
    // Nothing read before it opens.
    expect(t.options.modes).not.toHaveBeenCalled();
    expect(t.options.values).not.toHaveBeenCalled();
    t.page.open();
    expect(t.nav.top.id).toBe(PLAYER_SETTINGS_SCREEN);
    expect(t.nav.top.zone('rows')).toMatchObject({ kind: 'list', axis: 'vertical', count: 11, visible: 7 });
    expect(t.at()).toBe('player-settings · rows 0');
    expect(t.options.modes.mock.invocationCallOrder[0]!).toBeLessThan(t.options.values.mock.invocationCallOrder[0]!);
    expect(t.shown()).toEqual(['en', 'ar', 'l', 'stretch', true]);
    expect(t.page.still.value).toBe(6);
    expect(t.page.infoBar.value).toBe(30);
    expect(t.page.buffer.value).toBe('stable');
    expect(t.page.preview.value).toBe(false);
    expect(t.page.modes.value).toEqual(['fit', 'stretch', '4:3']);
    // Back returns to the settings' row.
    t.press('BACK');
    expect(t.at()).toBe('settings · items 5');
    expect(t.told).toEqual([]);
  });

  it('opens on a row by name (step 96i3, the "Still watching?" tip\'s "Show me"): OK there changes that row; Back returns to the settings\' row', () => {
    const t = setup(START);
    t.page.open('sleep');
    expect(t.at()).toBe(`player-settings · rows ${PLAYER_SETTINGS_ROWS.indexOf('sleep')}`);
    expect(PLAYER_SETTINGS_ROWS.indexOf('sleep')).toBe(6);
    t.press('OK');
    expect(t.told).toEqual(['sleep 30']);
    t.press('BACK');
    expect(t.at()).toBe(`settings · items ${ROW}`);
  });

  it('goes round each row on OK, telling main each new value once', () => {
    const t = setup(START);
    t.page.open();
    t.press('OK', 'OK', 'OK', 'OK', 'OK');
    expect(t.page.audio.value).toBeNull();
    expect(t.told).toEqual(['audio ar', 'audio en', 'audio fr', 'audio es', 'audio null']);
    t.told.length = 0;
    t.press('DOWN', 'OK', 'OK', 'OK', 'OK', 'OK');
    expect(t.at()).toBe('player-settings · rows 1');
    expect(t.told).toEqual(['subtitles ar', 'subtitles en', 'subtitles fr', 'subtitles es', 'subtitles null']);
    t.told.length = 0;
    t.press('DOWN', 'OK', 'OK', 'OK');
    expect(t.told).toEqual(['size l', 'size s', 'size m']);
    t.told.length = 0;
    t.press('DOWN', 'OK', 'OK', 'OK', 'OK');
    expect(t.told).toEqual(['picture zoom', 'picture stretch', 'picture 4:3', 'picture fit']);
    t.told.length = 0;
    t.press('DOWN', 'OK', 'OK', 'OK');
    expect(t.at()).toBe('player-settings · rows 4');
    expect(t.told).toEqual(['clock true', 'clock false', 'clock true']);
    expect(t.shown()).toEqual([null, null, 'm', 'fit', true]);
  });

  it("turns the clock on by the reading end's arrow and off by the other, stopping at each (step 39a)", () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      const t = setup(START);
      t.nav.setDir(dir);
      const on: Intent = dir === 'ltr' ? 'RIGHT' : 'LEFT';
      const off: Intent = dir === 'ltr' ? 'LEFT' : 'RIGHT';
      t.page.open();
      t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', off);
      expect(t.told).toEqual([]);
      t.press(on, on);
      expect(t.page.clock.value).toBe(true);
      t.press(off, off);
      expect(t.told).toEqual(['clock true', 'clock false']);
      expect(t.page.clock.value).toBe(false);
    }
  });

  it('steps by RIGHT towards the end in English, stopping there; LEFT back towards the start', () => {
    const t = setup(START);
    t.page.open();
    t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.page.audio.value).toBe('es');
    // The end told nothing more.
    expect(t.told).toEqual(['audio ar', 'audio en', 'audio fr', 'audio es']);
    t.press('LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT');
    expect(t.page.audio.value).toBeNull();
    expect(t.told).toEqual(['audio ar', 'audio en', 'audio fr', 'audio es', 'audio fr', 'audio en', 'audio ar', 'audio null']);
    // The focus stays on the row.
    expect(t.at()).toBe('player-settings · rows 0');
    t.told.length = 0;
    t.press('DOWN', 'DOWN', 'LEFT', 'LEFT', 'RIGHT');
    expect(t.told).toEqual(['size s', 'size m']);
  });

  it('steps by LEFT towards the end in Arabic', () => {
    const t = setup(START);
    t.nav.setDir('rtl');
    t.page.open();
    t.press('DOWN', 'DOWN', 'DOWN', 'LEFT', 'LEFT');
    expect(t.page.picture.value).toBe('stretch');
    t.press('RIGHT');
    expect(t.told).toEqual(['picture zoom', 'picture stretch', 'picture zoom']);
    t.press('UP', 'LEFT');
    expect(t.told.slice(-1)).toEqual(['size l']);
  });

  it("offers only the engine's picture modes: a TV without Zoom goes from Fit to Stretch", () => {
    const t = setup(START, ['fit', 'stretch', '4:3']);
    t.page.open();
    t.press('DOWN', 'DOWN', 'DOWN', 'OK', 'OK', 'OK');
    expect(t.told).toEqual(['picture stretch', 'picture 4:3', 'picture fit']);
    t.told.length = 0;
    // One mode only: nothing to change.
    const one = setup(START, ['fit']);
    one.page.open();
    one.press('DOWN', 'DOWN', 'DOWN', 'OK', 'RIGHT', 'LEFT');
    expect(one.told).toEqual([]);
  });

  it('reads the values again at each opening', () => {
    let values: PlayerValues = START;
    const t = setup(START);
    t.options.values.mockImplementation(() => values);
    t.page.open();
    t.press('BACK');
    values = { audio: 'ar', subtitles: 'en', size: 's', picture: 'zoom', clock: true, still: null, infoBar: 10, buffer: 'stable', preview: false, captionBg: 'dark', captionColor: 'white', largeText: false, theme: 'dark', density: 'compact', logos: 'large', view: 'grid', guideDensity: 'compact' };
    t.page.open();
    expect(t.shown()).toEqual(['ar', 'en', 's', 'zoom', true]);
    expect(t.page.still.value).toBeNull();
    expect(t.page.buffer.value).toBe('stable');
    expect(t.page.preview.value).toBe(false);
    expect(t.page.density.value).toBe('compact');
    expect(t.options.modes).toHaveBeenCalledTimes(2);
  });

  it('"Still watching?" (step 39c): never, then the guard\'s hours; 4 hours until main says otherwise', () => {
    expect(STILL_CHOICES).toEqual([null, ...STILL_HOURS]);
    expect(SLEEP_CHOICES).toEqual([null, ...SLEEP_MINUTES]);
    const t = setup(START);
    // Before the page opens: the default.
    expect(t.page.still.value).toBe(DEFAULT_STILL_HOURS);
    t.page.open();
    t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('player-settings · rows 5');
    // OK goes round: 6, never, 2, 4.
    t.press('OK', 'OK', 'OK', 'OK');
    expect(t.told).toEqual(['still 6', 'still null', 'still 2', 'still 4']);
    expect(t.page.still.value).toBe(4);
    t.told.length = 0;
    // The arrows stop at the ends.
    t.press('RIGHT', 'RIGHT', 'LEFT', 'LEFT', 'LEFT', 'LEFT');
    expect(t.told).toEqual(['still 6', 'still 4', 'still 2', 'still null']);
    expect(t.page.still.value).toBeNull();
    expect(t.options.setSleep).not.toHaveBeenCalled();
  });

  it("the sleep timer (step 39c): the row shows the player's own timer, and each new value starts it", () => {
    const t = setup(START);
    t.page.open();
    for (let i = 0; i < 6; i += 1) t.press('DOWN');
    expect(t.at()).toBe('player-settings · rows 6');
    expect(t.page.sleep()).toBeNull();
    // Off's start: LEFT changes nothing; RIGHT steps to the end and no further.
    t.press('LEFT');
    expect(t.told).toEqual([]);
    t.press('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(t.told).toEqual(['sleep 30', 'sleep 60', 'sleep 90', 'sleep 120']);
    expect(t.page.sleep()).toEqual({ minutes: 120, until: 1000 + 120 * 60_000 });
    // OK goes round, to off after the last.
    t.told.length = 0;
    t.press('OK', 'OK');
    expect(t.told).toEqual(['sleep null', 'sleep 30']);
    // The timer ended by itself (the player's): the row starts from off again.
    t.timer.set = null;
    t.told.length = 0;
    t.press('RIGHT');
    expect(t.told).toEqual(['sleep 30']);
    // In Arabic LEFT steps towards the end.
    t.nav.setDir('rtl');
    t.press('LEFT', 'RIGHT', 'RIGHT');
    expect(t.told).toEqual(['sleep 30', 'sleep 60', 'sleep 30', 'sleep null']);
    expect(t.options.setStill).not.toHaveBeenCalled();
    // The clock's row is still its own.
    t.press('UP', 'UP', 'OK');
    expect(t.told.slice(-1)).toEqual(['clock true']);
  });

  it('"Buffering" (step 39d): Fast start, then Stable; the arrows stop at the ends, OK goes round', () => {
    expect(BUFFER_MODES).toEqual(['fast', 'stable']);
    const t = setup(START);
    // Before the page opens: Fast start.
    expect(t.page.buffer.value).toBe('fast');
    t.page.open();
    for (let i = 0; i < 7; i += 1) t.press('DOWN');
    expect(t.at()).toBe('player-settings · rows 7');
    // The window scrolled: the eighth row is the last in view.
    expect(t.nav.top.position('rows').top).toBe(1);
    t.press('LEFT');
    expect(t.told).toEqual([]);
    t.press('RIGHT', 'RIGHT');
    expect(t.told).toEqual(['buffer stable']);
    expect(t.page.buffer.value).toBe('stable');
    t.press('OK', 'OK');
    expect(t.told).toEqual(['buffer stable', 'buffer fast', 'buffer stable']);
    // In Arabic LEFT steps towards the end.
    t.nav.setDir('rtl');
    t.press('RIGHT', 'RIGHT', 'LEFT');
    expect(t.told.slice(3)).toEqual(['buffer fast', 'buffer stable']);
    expect(t.options.setSleep).not.toHaveBeenCalled();
    // The sleep timer's row is still its own.
    t.press('UP', 'OK');
    expect(t.told.slice(-1)).toEqual(['sleep 30']);
  });

  it('"Preview while browsing" (step 67c2): on until main says otherwise; Off at the start, On at the end, OK goes round', () => {
    const t = setup(START);
    // Before the page opens: on.
    expect(t.page.preview.value).toBe(true);
    t.page.open();
    for (let i = 0; i < 8; i += 1) t.press('DOWN');
    expect(t.at()).toBe('player-settings · rows 8');
    // The window scrolled two rows: the ninth is the last in view.
    expect(t.nav.top.position('rows').top).toBe(2);
    // On is the end: the reading end's arrow tells nothing.
    t.press('RIGHT');
    expect(t.told).toEqual([]);
    t.press('LEFT', 'LEFT');
    expect(t.told).toEqual(['preview false']);
    expect(t.page.preview.value).toBe(false);
    t.press('OK', 'OK');
    expect(t.told).toEqual(['preview false', 'preview true', 'preview false']);
    // In Arabic LEFT steps towards the end (On).
    t.nav.setDir('rtl');
    t.press('LEFT', 'LEFT', 'RIGHT');
    expect(t.told.slice(3)).toEqual(['preview true', 'preview false']);
    expect(t.page.preview.value).toBe(false);
    // "Buffering"'s row is still its own.
    t.press('UP', 'OK');
    expect(t.told.slice(-1)).toEqual(['buffer stable']);
    expect(t.options.setBuffer).toHaveBeenCalledTimes(1);
  });

  it('reads "Preview while browsing" off from main at the opening', () => {
    const t = setup({ ...START, preview: false });
    t.page.open();
    expect(t.page.preview.value).toBe(false);
    for (let i = 0; i < 8; i += 1) t.press('DOWN');
    t.press('LEFT');
    expect(t.told).toEqual([]);
    t.press('RIGHT');
    expect(t.told).toEqual(['preview true']);
  });

  it('steps "Info bar stays" through 5, 10 and 30 seconds, read from main at the opening, and tells main once per change (step 96n1, W4)', () => {
    const t = setup({ ...START, infoBar: 10 });
    t.page.open();
    expect(t.page.infoBar.value).toBe(10);
    for (let i = 0; i < 9; i += 1) t.press('DOWN');
    expect(t.at()).toBe('player-settings · rows 9');
    // OK goes round; RIGHT stops at the end (English).
    t.press('OK', 'OK', 'OK');
    expect(t.told).toEqual(['infoBar 30', 'infoBar 5', 'infoBar 10']);
    t.press('RIGHT', 'RIGHT');
    expect(t.told.slice(3)).toEqual(['infoBar 30']);
    expect(t.page.infoBar.value).toBe(30);
    // In Arabic LEFT steps towards the end: at 30 already, nothing told; RIGHT goes back.
    t.nav.setDir('rtl');
    t.press('LEFT', 'RIGHT');
    expect(t.told.slice(4)).toEqual(['infoBar 10']);
    expect(t.options.setInfoBar).toHaveBeenCalledTimes(5);
  });

  it('opens "Accessibility" from its last row (step 55): the arrows move nothing there, Back comes back to it', () => {
    const t = setup(START);
    t.page.open();
    for (let i = 0; i < 10; i += 1) t.press('DOWN');
    expect(t.at()).toBe('player-settings · rows 10');
    // The row has no value: the arrows stay on it, telling nothing.
    t.press('RIGHT', 'LEFT', 'RIGHT');
    expect(t.at()).toBe('player-settings · rows 10');
    expect(t.told).toEqual([]);
    t.press('OK');
    expect(t.nav.top.id).toBe(PLAYER_ACCESS_SCREEN);
    expect(t.nav.top.zone('rows')).toMatchObject({ kind: 'list', axis: 'vertical', count: 2, visible: 7 });
    expect(t.at()).toBe('player-access · rows 0');
    expect(t.told).toEqual([]);
    t.press('DOWN', 'DOWN');
    t.press('BACK');
    expect(t.at()).toBe('player-settings · rows 10');
    // Opened again: at its first row.
    t.press('OK');
    expect(t.at()).toBe('player-access · rows 0');
    t.press('BACK', 'BACK');
    expect(t.at()).toBe('settings · items 5');
  });

  it('steps the two accessibility rows (step 43; "Larger text" left for Appearance, step 96d) on their page and tells main once per change', () => {
    const t = setup(START);
    t.page.open();
    expect(CAPTION_BACKGROUNDS).toEqual(['dark', 'none', 'solid']);
    expect(CAPTION_COLORS).toEqual(['white', 'yellow', 'cyan', 'green']);
    expect([t.page.captionBg.value, t.page.captionColor.value, t.page.largeText.value]).toEqual(['dark', 'white', false]);
    for (let i = 0; i < 10; i += 1) t.press('DOWN');
    t.press('OK');
    expect(t.at()).toBe('player-access · rows 0');
    t.press('OK', 'OK', 'OK');
    expect(t.told).toEqual(['captionBg none', 'captionBg solid', 'captionBg dark']);
    t.press('DOWN', 'OK', 'OK');
    expect(t.told.slice(3)).toEqual(['captionColor yellow', 'captionColor cyan']);
    // The last row: DOWN stays on it, nothing told.
    t.press('DOWN');
    expect(t.at()).toBe('player-access · rows 1');
    expect(t.told).toHaveLength(5);
    expect([t.page.captionBg.value, t.page.captionColor.value, t.page.largeText.value]).toEqual(['dark', 'cyan', false]);
    t.press('RIGHT');
    expect(t.told.slice(5)).toEqual(['captionColor green']);
    expect(t.page.captionColor.value).toBe('green');
    // Stopped at the end by RIGHT (English), nothing told; LEFT goes back.
    t.press('RIGHT');
    expect(t.told).toHaveLength(6);
    t.press('LEFT');
    expect(t.told.slice(6)).toEqual(['captionColor cyan']);
  });

  it('steps the accessibility rows by LEFT towards the end in Arabic (step 55)', () => {
    const t = setup(START);
    t.nav.setDir('rtl');
    t.page.open();
    for (let i = 0; i < 10; i += 1) t.press('DOWN');
    t.press('LEFT', 'OK');
    expect(t.at()).toBe('player-access · rows 0');
    t.press('LEFT', 'LEFT', 'LEFT', 'RIGHT');
    expect(t.told).toEqual(['captionBg none', 'captionBg solid', 'captionBg none']);
    t.press('DOWN', 'LEFT');
    expect(t.told.slice(3)).toEqual(['captionColor yellow']);
  });

  it('leaves other keys to the navigator', () => {
    const t = setup(START);
    t.page.open();
    t.press('DOWN');
    expect(t.at()).toBe('player-settings · rows 1');
    t.press('UP', 'UP');
    expect(t.at()).toBe('player-settings · rows 0');
    expect(t.told).toEqual([]);
  });
});

describe('Settings › "Appearance" (RELAY step 82b)', () => {
  it('opens its six rows over the settings on the values read again, the modes not read; Back returns to the settings row', () => {
    const t = setup({ ...START, theme: 'contrast', largeText: true, density: 'compact', logos: 'small', view: 'grid', guideDensity: 'compact' });
    expect(APPEARANCE_ROWS).toEqual(['theme', 'largeText', 'density', 'logos', 'view', 'guideDensity']);
    t.page.openAppearance();
    expect(t.nav.top.id).toBe(APPEARANCE_SCREEN);
    expect(t.nav.top.zone('rows')).toMatchObject({ kind: 'list', axis: 'vertical', count: 6, visible: 7 });
    expect(t.at()).toBe('appearance · rows 0');
    expect([t.page.theme.value, t.page.largeText.value, t.page.density.value, t.page.logos.value, t.page.view.value, t.page.guideDensity.value]).toEqual(['contrast', true, 'compact', 'small', 'grid', 'compact']);
    expect(t.options.values).toHaveBeenCalledTimes(1);
    expect(t.options.modes).not.toHaveBeenCalled();
    t.press('DOWN');
    expect(t.at()).toBe('appearance · rows 1');
    t.press('BACK');
    expect(t.at()).toBe('settings · items 5');
    // Opened again: the values read again, at its first row.
    t.options.values.mockReturnValue({ ...START, theme: 'black' });
    t.page.openAppearance();
    expect(t.at()).toBe('appearance · rows 0');
    expect([t.page.theme.value, t.page.largeText.value, t.page.density.value, t.page.logos.value, t.page.view.value, t.page.guideDensity.value]).toEqual(['black', false, 'normal', 'off', 'list', 'normal']);
    expect(t.told).toEqual([]);
  });

  it('"List density" (step 82c2): Normal and Compact, OK going round, RIGHT and LEFT stopping at the ends, each change told once', () => {
    const t = setup(START);
    expect(DENSITIES).toEqual(['normal', 'compact']);
    t.page.openAppearance();
    t.press('DOWN', 'DOWN');
    expect(t.at()).toBe('appearance · rows 2');
    t.press('OK');
    expect(t.told).toEqual(['density compact']);
    expect(t.page.density.value).toBe('compact');
    t.press('OK');
    expect(t.told.slice(1)).toEqual(['density normal']);
    t.press('RIGHT', 'RIGHT');
    expect(t.told.slice(2)).toEqual(['density compact']);
    t.press('LEFT', 'LEFT');
    expect(t.told.slice(3)).toEqual(['density normal']);
    // Arabic: LEFT goes towards the end.
    t.press('BACK');
    t.nav.setDir('rtl');
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'LEFT');
    expect(t.told.slice(4)).toEqual(['density compact']);
    expect(t.page.theme.value).toBe('dark');
    expect(t.page.largeText.value).toBe(false);
  });

  it('"Channel logos" (step 82c3): Off, Small and Large, OK going round, RIGHT and LEFT stopping at the ends, each change told once', () => {
    const t = setup(START);
    expect(LOGO_SIZES).toEqual(['off', 'small', 'large']);
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('appearance · rows 3');
    t.press('OK');
    expect(t.told).toEqual(['logos small']);
    expect(t.page.logos.value).toBe('small');
    t.press('OK', 'OK');
    expect(t.told.slice(1)).toEqual(['logos large', 'logos off']);
    t.press('RIGHT', 'RIGHT', 'RIGHT');
    expect(t.told.slice(3)).toEqual(['logos small', 'logos large']);
    t.press('LEFT', 'LEFT', 'LEFT');
    expect(t.told.slice(5)).toEqual(['logos small', 'logos off']);
    // Arabic: LEFT goes towards the end.
    t.press('BACK');
    t.nav.setDir('rtl');
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'DOWN', 'LEFT');
    expect(t.told.slice(7)).toEqual(['logos small']);
    expect(t.page.density.value).toBe('normal');
  });

  it('"Channel view" (step 82d): List and Grid, OK going round, RIGHT and LEFT stopping at the ends, each change told once', () => {
    const t = setup(START);
    expect(CHANNEL_VIEWS).toEqual(['list', 'grid']);
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('appearance · rows 4');
    t.press('OK');
    expect(t.told).toEqual(['view grid']);
    expect(t.page.view.value).toBe('grid');
    t.press('OK');
    expect(t.told.slice(1)).toEqual(['view list']);
    t.press('RIGHT', 'RIGHT');
    expect(t.told.slice(2)).toEqual(['view grid']);
    t.press('LEFT', 'LEFT');
    expect(t.told.slice(3)).toEqual(['view list']);
    // Arabic: LEFT goes towards the end.
    t.press('BACK');
    t.nav.setDir('rtl');
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'LEFT');
    expect(t.told.slice(4)).toEqual(['view grid']);
    expect(t.page.logos.value).toBe('off');
    expect(t.page.density.value).toBe('normal');
  });

  it('"Guide density" (step 82e): Normal and Compact, OK going round, RIGHT and LEFT stopping at the ends, each change told once, the list density kept', () => {
    const t = setup(START);
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('appearance · rows 5');
    t.press('OK');
    expect(t.told).toEqual(['guideDensity compact']);
    expect(t.page.guideDensity.value).toBe('compact');
    t.press('OK');
    expect(t.told.slice(1)).toEqual(['guideDensity normal']);
    t.press('RIGHT', 'RIGHT');
    expect(t.told.slice(2)).toEqual(['guideDensity compact']);
    t.press('LEFT', 'LEFT');
    expect(t.told.slice(3)).toEqual(['guideDensity normal']);
    // Arabic: LEFT goes towards the end.
    t.press('BACK');
    t.nav.setDir('rtl');
    t.page.openAppearance();
    t.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'LEFT');
    expect(t.told.slice(4)).toEqual(['guideDensity compact']);
    expect(t.page.density.value).toBe('normal');
    expect(t.page.view.value).toBe('list');
  });

  it('goes round the four themes on OK, telling main each once, then steps "Larger text"', () => {
    const t = setup(START);
    expect(THEMES).toEqual(['dark', 'light', 'contrast', 'black']);
    t.page.openAppearance();
    t.press('OK', 'OK', 'OK');
    expect(t.told).toEqual(['theme light', 'theme contrast', 'theme black']);
    expect(t.page.theme.value).toBe('black');
    t.press('OK');
    expect(t.told.slice(3)).toEqual(['theme dark']);
    // "Larger text": the same setter as Accessibility's row, and the same value.
    t.press('DOWN', 'OK');
    expect(t.told.slice(4)).toEqual(['largeText true']);
    expect([t.page.theme.value, t.page.largeText.value]).toEqual(['dark', true]);
    expect(t.at()).toBe('appearance · rows 1');
  });

  it('steps the theme by RIGHT towards the end in English and stops there; LEFT goes back', () => {
    const t = setup({ ...START, theme: 'contrast' });
    t.page.openAppearance();
    t.press('RIGHT');
    expect(t.told).toEqual(['theme black']);
    t.press('RIGHT');
    expect(t.told).toHaveLength(1);
    t.press('LEFT', 'LEFT', 'LEFT', 'LEFT');
    expect(t.told.slice(1)).toEqual(['theme contrast', 'theme light', 'theme dark']);
    expect(t.page.theme.value).toBe('dark');
    expect(t.at()).toBe('appearance · rows 0');
  });

  it('steps the theme by LEFT towards the end in Arabic', () => {
    const t = setup(START);
    t.nav.setDir('rtl');
    t.page.openAppearance();
    t.press('LEFT', 'LEFT', 'RIGHT');
    expect(t.told).toEqual(['theme light', 'theme contrast', 'theme light']);
    t.press('DOWN', 'LEFT');
    expect(t.told.slice(3)).toEqual(['largeText true']);
  });
});

describe('valueEnds (RELAY step 96s, ux-pass G3)', () => {
  const MODES: readonly PictureMode[] = ['fit', 'zoom', 'stretch', '4:3'];
  const SWITCH = [false, true];
  /** Every row's values in order. */
  const LISTS: Record<PlayerValueRow, readonly unknown[]> = {
    audio: TRACK_CHOICES,
    subtitles: TRACK_CHOICES,
    size: SUBTITLE_SIZES,
    picture: MODES,
    clock: SWITCH,
    still: STILL_CHOICES,
    sleep: SLEEP_CHOICES,
    buffer: BUFFER_MODES,
    preview: SWITCH,
    infoBar: INFO_BAR_SECONDS,
    captionBg: CAPTION_BACKGROUNDS,
    captionColor: CAPTION_COLORS,
    theme: THEMES,
    largeText: SWITCH,
    density: DENSITIES,
    logos: LOGO_SIZES,
    view: CHANNEL_VIEWS,
    guideDensity: DENSITIES,
  };

  /** The page that holds `row`, open on it. */
  function openOn(row: PlayerValueRow, values: PlayerValues, sleep: SleepTimer | null) {
    const t = setup(values, MODES);
    t.timer.set = sleep;
    const down = (times: number): void => {
      for (let i = 0; i < times; i += 1) t.press('DOWN');
    };
    if (APPEARANCE_ROWS.some((r) => r === row)) {
      t.page.openAppearance();
      down(APPEARANCE_ROWS.findIndex((r) => r === row));
    } else if (PLAYER_ACCESS_ROWS.some((r) => r === row)) {
      t.page.open('access');
      t.press('OK');
      down(PLAYER_ACCESS_ROWS.findIndex((r) => r === row));
    } else t.page.open(row as Exclude<PlayerValueRow, 'captionBg' | 'captionColor' | (typeof APPEARANCE_ROWS)[number]>);
    return t;
  }

  it('is at an end exactly where LEFT or RIGHT changes nothing, for every row and every value', () => {
    for (const row of Object.keys(LISTS) as PlayerValueRow[]) {
      const list = LISTS[row];
      list.forEach((value, n) => {
        const values = { ...START, ...(row === 'sleep' ? {} : { [row]: value }) } as PlayerValues;
        const sleep: SleepTimer | null = row === 'sleep' && value !== null ? { minutes: value as number, until: 1 } : null;
        const ends = valueEnds(row, { ...values, sleep }, MODES);
        expect([row, value, ends]).toEqual([row, value, { first: n === 0, last: n === list.length - 1 }]);
        for (const dir of ['ltr', 'rtl'] as const) {
          const still = (key: Intent): boolean => {
            const t = openOn(row, values, sleep);
            t.nav.setDir(dir);
            t.press(key);
            return t.told.length === 0;
          };
          const [back, on]: [Intent, Intent] = dir === 'ltr' ? ['LEFT', 'RIGHT'] : ['RIGHT', 'LEFT'];
          expect([row, value, dir, still(back), still(on)]).toEqual([row, value, dir, ends.first, ends.last]);
        }
      });
    }
  });

  it("takes the picture's ends from the modes the TV can show; a mode it lacks is at neither", () => {
    const values = { ...START, sleep: null };
    expect(valueEnds('picture', { ...values, picture: 'stretch' }, ['fit', 'stretch'])).toEqual({ first: false, last: true });
    expect(valueEnds('picture', { ...values, picture: 'zoom' }, ['fit', 'stretch'])).toEqual({ first: false, last: false });
    expect(valueEnds('picture', values, ['fit'])).toEqual({ first: true, last: true });
  });
});
