import type { Language } from '@lablo/ui';
import { RELAY_APP_LANGS, RELAY_CAPTION_BACKGROUNDS, RELAY_CAPTION_COLORS, RELAY_SUBTITLE_LANGS, RELAY_SUBTITLE_SIZES } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../onboarding/onboarding-state';
import type { CaptionBackground, CaptionColor } from '../player/appearance';
import { CAPTION_BACKGROUNDS, CAPTION_COLORS } from '../player/appearance';
import type { TrackLang } from '../player/player-memory';
import { TRACK_LANGS } from '../player/player-memory';
import type { SubtitleSize } from '../player/track-menu';
import { SUBTITLE_SIZES } from '../player/track-menu';
import type { HelperSettings } from './helper-prefs';
import { helperPrefs } from './helper-prefs';

/**
 * A helper's settings on the TV (RELAY step 79d2): the six read from, and changed through, what
 * Settings › "Language" and "Player" use. Over a stand-in that records each setter's call and,
 * like main's, paints the new language only later (the page's `lang` moves on LiveApp's effect).
 */

function fakeSettings() {
  const now = { lang: 'en' as Language, large: false, subs: null as TrackLang | null, size: 'm' as SubtitleSize, bg: 'dark' as CaptionBackground, color: 'white' as CaptionColor };
  const told: string[] = [];
  const settings: HelperSettings = {
    language: {
      current: () => now.lang,
      // main's paints the live screen again; the page's language follows after this returns.
      set: (lang) => told.push(`lang ${lang}`),
    },
    player: {
      values: () => ({
        audio: null,
        subtitles: now.subs,
        size: now.size,
        picture: 'fit',
        clock: false,
        still: null,
        infoBar: 5,
        buffer: 'stable',
        preview: true,
        captionBg: now.bg,
        captionColor: now.color,
        largeText: now.large,
        theme: 'dark',
        density: 'normal',
        logos: 'off',
        view: 'list',
        guideDensity: 'normal',
      }),
      setLargeText: (on) => {
        told.push(`large ${String(on)}`);
        now.large = on;
      },
      setSubtitles: (lang) => {
        told.push(`subs ${String(lang)}`);
        now.subs = lang;
      },
      setSize: (size) => {
        told.push(`size ${size}`);
        now.size = size;
      },
      setCaptionBg: (bg) => {
        told.push(`bg ${bg}`);
        now.bg = bg;
      },
      setCaptionColor: (color) => {
        told.push(`color ${color}`);
        now.color = color;
      },
    },
  };
  return { settings, now, told };
}

describe("a helper's settings on the TV (step 79d2)", () => {
  it("carries the TV's own lists: the protocol's copies are the app's languages, the subtitles' languages and sizes, the captions' boxes and colours", () => {
    expect([...RELAY_APP_LANGS]).toEqual([...LANGUAGES]);
    expect([...RELAY_SUBTITLE_LANGS]).toEqual([...TRACK_LANGS]);
    expect([...RELAY_SUBTITLE_SIZES]).toEqual([...SUBTITLE_SIZES]);
    expect([...RELAY_CAPTION_BACKGROUNDS]).toEqual([...CAPTION_BACKGROUNDS]);
    expect([...RELAY_CAPTION_COLORS]).toEqual([...CAPTION_COLORS]);
  });

  it('reads the six as Settings shows them, changing nothing', () => {
    const t = fakeSettings();
    t.now.subs = 'ar';
    t.now.color = 'cyan';
    expect(helperPrefs(t.settings, undefined)).toEqual({ lang: 'en', large: false, subs: 'ar', size: 'm', bg: 'dark', color: 'cyan' });
    expect(helperPrefs(t.settings, {})).toEqual({ lang: 'en', large: false, subs: 'ar', size: 'm', bg: 'dark', color: 'cyan' });
    expect(t.told).toEqual([]);
  });

  it('reads the language on show, each of the four (French since step 84c, Spanish since 84d)', () => {
    const t = fakeSettings();
    t.now.lang = 'ar';
    expect(helperPrefs(t.settings, undefined)).toMatchObject({ lang: 'ar' });
    // Already Arabic: no second paint.
    expect(helperPrefs(t.settings, { lang: 'ar' })).toMatchObject({ lang: 'ar' });
    expect(t.told).toEqual([]);
    t.now.lang = 'fr';
    expect(helperPrefs(t.settings, undefined)).toMatchObject({ lang: 'fr' });
    t.now.lang = 'es';
    expect(helperPrefs(t.settings, undefined)).toMatchObject({ lang: 'es' });
    t.now.lang = 'en';
    expect(helperPrefs(t.settings, undefined)).toMatchObject({ lang: 'en' });
  });

  it("changes each through Settings' own setter, the language last (it paints the screen again), and answers the six after", () => {
    const t = fakeSettings();
    expect(helperPrefs(t.settings, { lang: 'ar', large: true, subs: 'en', size: 'l', bg: 'solid', color: 'yellow' })).toEqual({
      lang: 'ar',
      large: true,
      subs: 'en',
      size: 'l',
      bg: 'solid',
      color: 'yellow',
    });
    expect(t.told).toEqual(['large true', 'subs en', 'size l', 'bg solid', 'color yellow', 'lang ar']);
    // French or Spanish subtitles from the phone (step 84b).
    t.told.length = 0;
    expect(helperPrefs(t.settings, { subs: 'fr' })).toMatchObject({ subs: 'fr' });
    expect(helperPrefs(t.settings, { subs: 'es' })).toMatchObject({ subs: 'es' });
    expect(t.told).toEqual(['subs fr', 'subs es']);
  });

  it('calls no setter for a value that is already so: no second paint, no profile write', () => {
    const t = fakeSettings();
    t.now.subs = 'ar';
    expect(helperPrefs(t.settings, { lang: 'en', large: false, subs: 'ar', size: 'm', bg: 'dark', color: 'white' })).toEqual({
      lang: 'en',
      large: false,
      subs: 'ar',
      size: 'm',
      bg: 'dark',
      color: 'white',
    });
    expect(t.told).toEqual([]);
  });

  it("answers null, changing nothing, while main gives either of Settings' options not", () => {
    const t = fakeSettings();
    expect(helperPrefs({ player: t.settings.player }, { large: true })).toBeNull();
    expect(helperPrefs({ language: t.settings.language }, { lang: 'ar' })).toBeNull();
    expect(helperPrefs({}, undefined)).toBeNull();
    expect(t.told).toEqual([]);
  });

  it('turns the subtitles off with null, and changes only what the set names', () => {
    const t = fakeSettings();
    t.now.subs = 'en';
    expect(helperPrefs(t.settings, { subs: null })).toMatchObject({ subs: null, large: false, size: 'm' });
    expect(helperPrefs(t.settings, { color: 'green' })).toMatchObject({ subs: null, color: 'green' });
    expect(t.told).toEqual(['subs null', 'color green']);
  });
});
