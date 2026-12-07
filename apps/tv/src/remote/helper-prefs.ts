import type { Language } from '@lablo/ui';
import type { RelayPrefs, RelayPrefsSet } from '@lablo/protocol/relay-frames';
import type { LanguageOptions } from '../settings/language-choice';
import type { PlayerSettingsOptions } from '../settings/player-settings';

/**
 * A family helper's settings on the TV (RELAY step 79d2, ADR-017 "What a helper can do"): the
 * app's language, "Larger text", and the subtitles' language, size, box and colour. Read from and
 * changed through what Settings › "Language" and "Player" use (main's `SettingsOptions`, passed to
 * remote.js by a getter), so a helper's change is the TV's own: the profile keeps it and the screen
 * shows it at once. None of the six sits behind the parental PIN on the TV either.
 */

type HelperPlayer = Pick<PlayerSettingsOptions, 'values' | 'setLargeText' | 'setSubtitles' | 'setSize' | 'setCaptionBg' | 'setCaptionColor'>;

/** What main gives: Settings' own `language` and `player` options (`SettingsOptions`, where both may be left out). */
export interface HelperSettings {
  readonly language?: LanguageOptions;
  readonly player?: HelperPlayer;
}

/**
 * The page's language as the helper's list has it (`RELAY_APP_LANGS`, onboarding's `LANGUAGES`):
 * every app language since Spanish joined (RELAY step 84d; French in 84c). The type keeps the two
 * lists in step: a language the helper's list lacks fails to compile here.
 */
function relayLang(language: Language): RelayPrefs['lang'] {
  return language;
}

function read(player: HelperPlayer, lang: RelayPrefs['lang']): RelayPrefs {
  const values = player.values();
  return { lang, large: values.largeText, subs: values.subtitles, size: values.size, bg: values.captionBg, color: values.captionColor };
}

/**
 * Changes what `set` names and isn't so already, each through its setter, then answers the six;
 * null without both of Settings' options. The language goes last: it paints the live screen again,
 * and the page's language follows only once that paint's effect runs, so the answer says the
 * language it switched to.
 */
export function helperPrefs(settings: HelperSettings, set: RelayPrefsSet | undefined): RelayPrefs | null {
  const language = settings.language;
  const player = settings.player;
  if (language === undefined || player === undefined) return null;
  const now = read(player, relayLang(language.current()));
  if (set === undefined) return now;
  if (set.large !== undefined && set.large !== now.large) player.setLargeText(set.large);
  if (set.subs !== undefined && set.subs !== now.subs) player.setSubtitles(set.subs);
  if (set.size !== undefined && set.size !== now.size) player.setSize(set.size);
  if (set.bg !== undefined && set.bg !== now.bg) player.setCaptionBg(set.bg);
  if (set.color !== undefined && set.color !== now.color) player.setCaptionColor(set.color);
  let lang = now.lang;
  if (set.lang !== undefined && set.lang !== lang) {
    language.set(set.lang);
    lang = set.lang;
  }
  return read(player, lang);
}
