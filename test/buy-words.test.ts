import { REFUND_RULES } from '@lablo/protocol/refunds';
import { describe, expect, it } from 'vitest';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { EN_LICENCE } from '../apps/tv/src/i18n/en-licence';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { arabicHelp } from '../apps/tv/src/i18n/help-ar';
import { englishHelp } from '../apps/tv/src/i18n/help-en';
import { spanishHelp } from '../apps/tv/src/i18n/help-es';
import { frenchHelp } from '../apps/tv/src/i18n/help-fr';
import { helpNamesBy } from '../apps/tv/src/settings/help-text';
import type { MessageKey as WebKey } from '../apps/web/src/phone/catalog';
import { t } from '../apps/web/src/phone/catalog';
import type { Lang } from '../apps/web/src/phone/lang';

/**
 * The website's offers in the TV's words (RELAY step 90b4, decision 20): `/buy` names a One and a
 * Home as the TV's Buy screen and Licence page do, says the Home's line and Q4's promise in the
 * same words, in all four languages. A buyer who reads "Home licence" on the phone reads it again
 * on the TV once the code is typed.
 */

/** The TV's catalogs; English keeps the licence's words in a file of their own. */
const TV: Readonly<Record<Lang, Readonly<Record<string, string>>>> = { en: { ...EN, ...EN_LICENCE }, ar: AR, fr: FR, es: ES };

/** Each website key and the TV's key it repeats. */
const SAME: readonly (readonly [WebKey, string])[] = [
  ['buy.promise', 'licence.buyPromise'],
  ['buy.refundEgypt', 'licence.refundEgypt'],
  ['buy.refundQatar', 'licence.refundQatar'],
  ['buy.refundSaudiArabia', 'licence.refundSaudiArabia'],
  ['buy.refundNone', 'licence.refundNone'],
  ['buy.refundUnknown', 'licence.refundUnknown'],
  ['buy.boxWarrantySA', 'licence.boxWarrantySA'],
  ['buy.one', 'licence.one'],
  ['buy.home', 'licence.home'],
  ['buy.homeLine', 'licence.buyHomeLine'],
  // Step 90c2: the upgrade, on the TV's Buy screen as on a TV's QR page.
  ['buy.upgrade', 'licence.upgrade'],
  ['buy.upgradeLine', 'licence.buyUpgradeLine'],
];

describe('the website’s offers in the TV’s words (step 90b4)', () => {
  it.each(['en', 'ar', 'fr', 'es'] as const)('in %s: the names, the Home’s line and the promise', (lang) => {
    for (const [web, tv] of SAME) {
      expect(TV[lang][tv], `${lang} ${tv}`).toBeTypeOf('string');
      // The website's catalogs type the curly apostrophe (step 84e2), the TV's French the straight one.
      expect(t(lang, web), `${lang} ${web}`).toBe(TV[lang][tv]!.replace(/'/g, '’'));
    }
  });

  it.each(['en', 'ar', 'fr', 'es'] as const)('in %s: each country’s refund line holds its rule’s numbers, and no other line has one', (lang) => {
    const numbers = (key: WebKey): number[] => (t(lang, key).match(/\d+/g) ?? []).map(Number);
    const { EG, QA, SA } = REFUND_RULES;
    expect(numbers('buy.refundEgypt')).toEqual([EG.days, EG.moneyDays]);
    expect(numbers('buy.refundQatar')).toEqual([QA.days]);
    expect(numbers('buy.refundSaudiArabia')).toEqual([SA.days, SA.moneyDays]);
    for (const key of ['buy.refundNone', 'buy.refundUnknown'] as const) expect(numbers(key), key).toEqual([]);
    // Saudi Arabia's warranty (the terms' Saudi Arabia 7): at least a year (in Arabic the word, "سنة").
    if (lang === 'ar') expect([numbers('buy.boxWarrantySA'), t(lang, 'buy.boxWarrantySA').includes('سنة على الأقل')]).toEqual([[], true]);
    else expect(numbers('buy.boxWarrantySA')).toEqual([1]);
  });

  it.each(['en', 'ar', 'fr', 'es'] as const)('in %s: the Help names each country’s days, and the Licence page’s button', (lang) => {
    const help = { en: englishHelp, ar: arabicHelp, fr: frenchHelp, es: spanishHelp }[lang](helpNamesBy((_, name) => name)).licence.blocks.map((block) => ('text' in block ? block.text : ''));
    const line = help.filter((text) => text.includes(TV[lang]['licence.refund']!.replace(/'/g, '’')));
    expect(line).toHaveLength(1);
    const { EG, QA, SA } = REFUND_RULES;
    expect((line[0]!.match(/\d+/g) ?? []).map(Number)).toEqual([EG.days, QA.days, SA.days, +SA.from.slice(8), +SA.from.slice(0, 4)]);
  });

  it('keeps the One’s line the website’s own: a code covers the TV it is typed on, not "this TV"', () => {
    for (const lang of ['en', 'ar', 'fr', 'es'] as const) expect(t(lang, 'buy.oneLine'), lang).not.toBe(TV[lang]['licence.buyOneLine']);
    expect(t('en', 'buy.oneLine')).toBe('One TV: the one you type the code on. You can move it to another later.');
    expect(t('en', 'buy.tvOneLine')).toBe('This TV: the one that showed this QR code. You can move it to another later.');
  });
});
