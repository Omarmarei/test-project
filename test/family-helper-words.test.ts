import { describe, expect, it } from 'vitest';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { EN_SETTINGS } from '../apps/tv/src/i18n/en-settings';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { t } from '../apps/web/src/phone/catalog';
import type { Lang } from '../apps/web/src/phone/lang';

/**
 * Where the phone's pages send someone to the TV's "Family helpers" (RELAY step 96s, ux-pass G2):
 * they name Settings and its row in the words the TV shows, in all four languages. A phone that
 * says "Settings › Trusted phones" sends them to a row the TV no longer has. The same for the end
 * card's "Use this phone as the remote" (step 96x, P1) and Settings' "Phone remote".
 */

/** The TV's catalogs; English keeps Settings' words in a file of their own. */
const TV: Readonly<Record<Lang, Readonly<Record<string, string>>>> = { en: { ...EN, ...EN_SETTINGS }, ar: AR, fr: FR, es: ES };

describe("the phone's way to the TV's phone remote", () => {
  for (const lang of Object.keys(TV) as Lang[]) {
    it(`names the TV's row in its words: ${lang}`, () => {
      expect(t(lang, 'done.remoteHow')).toContain(`${TV[lang]['settings.title']!} › ${TV[lang]['settings.remote']!}`);
    });
  }
});

describe("the phone's way to the TV's helpers", () => {
  for (const lang of Object.keys(TV) as Lang[]) {
    it(`names the TV's row in its words: ${lang}`, () => {
      const row = `${TV[lang]['settings.title']!} › ${TV[lang]['settings.helpers']!}`;
      for (const key of ['remote.helperFull', 'helper.tvs.forgetBody'] as const) expect(t(lang, key)).toContain(row);
    });
  }
});
