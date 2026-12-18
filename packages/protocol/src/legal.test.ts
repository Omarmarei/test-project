import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalChrome, LegalDocId, LegalFacts, LegalLang, LegalTexts } from './legal';
import { BUYER_MAIL_FACTS, EMAIL_CONFIRM_HOURS, LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DOCS, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_LANGS, LEGAL_UPDATED, LICENCE_TERMS, RELAY_ROOM_LIMITS, REPORTS_TERMS, RETENTION_DAYS, legalDoc } from './legal';
import { arabicLegal } from './legal-ar';
import { englishLegal } from './legal-en';
import { spanishLegal } from './legal-es';
import { frenchLegal } from './legal-fr';
import { LICENCE_KINDS, LICENCE_SEATS_MAX, SEAT_REMOVALS_DAYS, SEAT_REMOVALS_MAX } from './licence';
import { REFUND_RULES } from './refunds';
import { RELAY_ROOM_IDLE_MS, RELAY_ROOM_TTL_MS } from './relay';
import { LICENCE_OFFLINE_DAYS } from './rules';
import { SYNC_KEEP_DAYS } from './sync-limits';
import { FUNNEL_STEPS, TELEMETRY_ID_DAYS } from './telemetry-buckets';

/**
 * The terms and the privacy policy (RELAY step 40d): every language says the same things (English,
 * Arabic, and French and Spanish since step 84e3), in sections that fit a TV page, and the privacy
 * text quotes the retention the servers keep.
 */

const LANGS: readonly LegalLang[] = ['en', 'ar', 'fr', 'es'];
const DOCS: readonly LegalDocId[] = ['terms', 'privacy'];
const WRITERS: readonly (readonly [LegalLang, LegalTexts])[] = [
  ['en', englishLegal],
  ['ar', arabicLegal],
  ['fr', frenchLegal],
  ['es', spanishLegal],
];
const NB = String.fromCharCode(0xa0);

/** Whether the text holds a letter of the Arabic block (U+0600 to U+06FF). */
function hasArabic(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x600 && c <= 0x6ff) return true;
  }
  return false;
}

function allText(lang: LegalLang, id: LegalDocId): string {
  const doc = legalDoc(lang, id);
  return [doc.title].concat(...doc.sections.map((s) => [s.heading].concat(s.paragraphs))).join('\n');
}

/** Every string of a language's text: both documents and the words around them. */
function everything(lang: LegalLang): string[] {
  const chrome: LegalChrome = LEGAL_CHROME[lang];
  const docs = DOCS.map((id) => allText(lang, id));
  return docs.concat([chrome.about, chrome.aboutLine, chrome.version, chrome.terms, chrome.termsHint, chrome.privacy, chrome.privacyHint, chrome.previous, chrome.next, chrome.close, chrome.pageOf(2, 6), chrome.updated, chrome.contact], chrome.disclaimer, chrome.credits);
}

describe('the legal text (RELAY step 40d)', () => {
  it("is a draft for counsel until counsel's text sets LEGAL_DRAFT to false, with a mark in each language", () => {
    expect(LEGAL_DRAFT).toBe(true);
    expect(LEGAL_LANGS).toEqual(LANGS);
    expect(Object.keys(LEGAL_DRAFT_MARK)).toEqual(LANGS);
    expect(LEGAL_DRAFT_MARK.en).toBe('Draft for counsel');
    expect(hasArabic(LEGAL_DRAFT_MARK.ar)).toBe(true);
    // Step 84e3: each draft says it in its own language.
    expect(LEGAL_DRAFT_MARK.fr).toBe('Ébauche pour révision juridique');
    expect(LEGAL_DRAFT_MARK.es).toBe('Borrador para revisión legal');
    expect(LEGAL_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(LEGAL_CONTACT).toBe('info@lablo.net');
  });

  it('has the same sections in every language, each with a heading and one to three paragraphs that fit a page', () => {
    expect(Object.keys(LEGAL_DOCS)).toEqual(LANGS);
    for (const id of DOCS) {
      for (const lang of LANGS) {
        expect(LEGAL_DOCS[lang][id].sections.length, `${lang} ${id}`).toBe(LEGAL_DOCS.en[id].sections.length);
        for (const section of legalDoc(lang, id).sections) {
          expect(section.heading.length).toBeGreaterThan(2);
          expect(section.paragraphs.length).toBeGreaterThanOrEqual(1);
          expect(section.paragraphs.length).toBeLessThanOrEqual(3);
          // A TV page holds about eight lines: the longest section stays under this many characters.
          expect(section.paragraphs.join('').length, `${lang} ${id} ${section.heading}`).toBeLessThan(620);
          for (const paragraph of section.paragraphs) expect(paragraph.length).toBeGreaterThan(20);
        }
        // Each paragraph count matches English's, section by section (the same things said).
        expect(LEGAL_DOCS[lang][id].sections.map((s) => s.paragraphs.length), `${lang} ${id}`).toEqual(LEGAL_DOCS.en[id].sections.map((s) => s.paragraphs.length));
      }
    }
    // 10 since step 85a1's trial, licence, TVs and refunds; 11 since step 90e's codes locked to a country's price.
    expect(LEGAL_DOCS.en.terms.sections.length).toBe(11);
    // 8 since step 83c's "Email updates"; 13 since step 85a1's sync, phone remote, setup steps, licence record and purchases;
    // 15 since step 87h's buyer's email: what it is for, and how long it is kept; 16 since step 94c6's licence check;
    // 17 since step 94e4's purchase amounts, currency and country; 18 since step 94f2's daily totals, kept after an erase.
    expect(LEGAL_DOCS.en.privacy.sections.length).toBe(18);
  });

  it('credits GeoNames in About and in the terms, in every language, as CC BY 4.0 asks (step 69c2)', () => {
    for (const lang of LANGS) {
      const credits = LEGAL_CHROME[lang].credits.join(' ');
      const terms = legalDoc(lang, 'terms');
      const last = terms.sections[terms.sections.length - 1]!.paragraphs.join(' ');
      for (const text of [credits, last]) {
        expect(text, lang).toContain('GeoNames');
        expect(text, lang).toContain('geonames.org');
        expect(text, lang).toContain('CC BY 4.0');
        expect(text, lang).toContain('creativecommons.org/licenses/by/4.0');
      }
      expect(last, lang).toContain(credits);
    }
    expect(LEGAL_CHROME.en.credits).toEqual(['City names and coordinates: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtered and changed by Lablo; provided as is.']);
    expect(LEGAL_CHROME.en.credits[0]).toContain('changed');
    expect(LEGAL_CHROME.en.credits[0]).toContain('as is');
    expect(LEGAL_CHROME.fr.credits[0]).toContain('modifiés');
    expect(LEGAL_CHROME.fr.credits[0]).toContain('tels quels');
    expect(LEGAL_CHROME.es.credits[0]).toContain('modificados');
    expect(LEGAL_CHROME.es.credits[0]).toContain('tal como están');
    expect(hasArabic(LEGAL_CHROME.ar.credits.join(''))).toBe(true);
    expect(hasArabic(LEGAL_CHROME.en.credits.join(''))).toBe(false);
  });

  it('writes the Arabic in Arabic and the others without it', () => {
    for (const id of DOCS) {
      for (const lang of LANGS) expect(hasArabic(allText(lang, id)), `${lang} ${id}`).toBe(lang === 'ar');
      expect(hasArabic(legalDoc('ar', id).title)).toBe(true);
    }
    for (const lang of LANGS) {
      const chrome = LEGAL_CHROME[lang];
      expect(hasArabic(chrome.about + chrome.next + chrome.disclaimer.join('')), lang).toBe(lang === 'ar');
    }
  });

  it('writes each language in its own words: no heading, paragraph or button shared with another (step 84e3)', () => {
    const credits = new Set(LANGS.map((lang) => LEGAL_CHROME[lang].credits[0]!));
    for (const lang of LANGS) {
      const mine = new Set(everything(lang).join('\n').split('\n'));
      for (const other of LANGS) {
        if (other === lang) continue;
        // (GeoNames' credit aside, which each language words its own way but compares as one, and
        // the words English and French spell alike, "Version" and "Contact".)
        const shared = everything(other)
          .join('\n')
          .split('\n')
          .filter((line) => mine.has(line) && !credits.has(line) && line !== 'Version' && line !== 'Contact');
        expect(shared, `${lang} and ${other}`).toEqual([]);
      }
    }
  });

  it("titles each document with its row's name in About, in every language", () => {
    for (const lang of LANGS) {
      expect(legalDoc(lang, 'terms').title, lang).toBe(LEGAL_CHROME[lang].terms);
      expect(legalDoc(lang, 'privacy').title, lang).toBe(LEGAL_CHROME[lang].privacy);
    }
    expect(LEGAL_CHROME.fr.terms).toBe('Conditions d’utilisation');
    expect(LEGAL_CHROME.fr.privacy).toBe('Politique de confidentialité');
    expect(LEGAL_CHROME.es.terms).toBe('Términos de uso');
    expect(LEGAL_CHROME.es.privacy).toBe('Política de privacidad');
  });

  it('gives the contact address in both documents of every language, and leaves no placeholder', () => {
    for (const lang of LANGS) {
      for (const id of DOCS) {
        const text = allText(lang, id);
        expect(text, `${lang} ${id}`).toContain(LEGAL_CONTACT);
        expect(text).not.toMatch(/TODO|TBD|XXX|undefined|\[object|\{n\}|\{total\}/);
      }
    }
  });

  it('says in the privacy policy how long the servers keep each thing, the numbers the servers use', () => {
    // Step 94c6's `country`: apps/web's daily.web.test.ts pins its `TV_COUNTRY_KEEP_MS` to it.
    expect(RETENTION_DAYS).toEqual({ backup: 180, telemetry: 90, report: 30, sync: 180, country: 365 });
    // Step 85a1: a Lablo code's synced copies go after the sync server's own number of days.
    expect(RETENTION_DAYS.sync).toBe(SYNC_KEEP_DAYS);
    for (const lang of LANGS) {
      const text = allText(lang, 'privacy');
      expect(text, lang).toContain('180');
      expect(text, lang).toContain('90');
      expect(text, lang).toContain('30');
    }
  });

  it("says what a licence check notes (the TV number, its countries for 365 days, the VPN check with no address) and that a TV can be blocked or its code frozen (step 94c6)", () => {
    const check = (lang: LegalLang): string => legalDoc(lang, 'privacy').sections[10]!.paragraphs.join(' ');
    const mustNot = (lang: LegalLang): string => legalDoc(lang, 'terms').sections[7]!.paragraphs.join(' ');
    for (const lang of LANGS) {
      expect(check(lang), lang).toMatch(new RegExp(`(^|\\D)${RETENTION_DAYS.country}(\\D|$)`));
      expect(check(lang), lang).toContain('VPN');
    }
    const claims: Readonly<Record<LegalLang, { readonly privacy: readonly string[]; readonly terms: readonly string[] }>> = {
      en: { privacy: ['The TV number shown in Settings', 'by its internet address and by its store', 'never the address', 'A block or a freeze is kept with our reason', 'codes tried in vain as dates and counts'], terms: ['block a TV, or freeze a Lablo code', 'A blocked TV locks'] },
      fr: { privacy: ['Le numéro de télé affiché dans les Paramètres', 'jamais l’adresse', 'plusieurs pays'], terms: ['bloquer une télé, ou geler un code Lablo', 'Une télé bloquée se verrouille'] },
      es: { privacy: ['El número del televisor que muestra Configuración', 'nunca la dirección', 'varios países'], terms: ['bloquear un televisor, o congelar un código Lablo', 'Un televisor bloqueado queda cerrado'] },
      ar: { privacy: ['رقم التلفاز الظاهر في الإعدادات', 'ولا يُحفظ العنوان أبدًا', 'عدة بلدان'], terms: ['حظر تلفاز، أو تجميد رمز لابلو', 'يُقفَل التلفاز المحظور'] },
    };
    for (const lang of LANGS) {
      for (const phrase of claims[lang].privacy) expect(check(lang), `${lang} ${phrase}`).toContain(phrase);
      for (const phrase of claims[lang].terms) expect(mustNot(lang), `${lang} ${phrase}`).toContain(phrase);
    }
  });

  it("quotes the licence's numbers from their constants: One's TV, 5 TVs, 5 removals in 30 days, the 42-day trial, the 60 days without the internet (step 85a1; One since 90b5)", () => {
    expect(LICENCE_TERMS).toEqual({ oneTvs: LICENCE_KINDS.one.tvs, tvs: LICENCE_SEATS_MAX, removals: SEAT_REMOVALS_MAX, removalDays: SEAT_REMOVALS_DAYS, trialDays: 42, offlineDays: LICENCE_OFFLINE_DAYS });
    expect(LICENCE_TERMS.tvs).toBe(LICENCE_KINDS.home.tvs);
    // Every text says a One covers "one TV" in words.
    expect(LICENCE_TERMS.oneTvs, 'reword the terms in four languages: a One covers more than one TV').toBe(1);
    // The trial's days are the config's (the committed one; production's comes with step 34).
    const config = JSON.parse(readFileSync(new URL('../../../config/config.json', import.meta.url), 'utf8')) as { licence: { trialDays: number } };
    expect(LICENCE_TERMS.trialDays).toBe(config.licence.trialDays);
    expect(LEGAL_FACTS.licence).toBe(LICENCE_TERMS);
    const sectionOf = (lang: LegalLang, n: number): string => legalDoc(lang, 'terms').sections[n]!.paragraphs.join(' ');
    for (const lang of LANGS) {
      // Each number in the section that says it, in every language: the trial's, the TVs', the offline days.
      expect(sectionOf(lang, 2), lang).toMatch(new RegExp(`(^|\\D)${LICENCE_TERMS.trialDays}(\\D|$)`));
      for (const n of [LICENCE_TERMS.tvs, LICENCE_TERMS.removals, LICENCE_TERMS.removalDays]) expect(sectionOf(lang, 5), `${lang} ${n}`).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
      expect(sectionOf(lang, 8), lang).toMatch(new RegExp(`(^|\\D)${LICENCE_TERMS.offlineDays}(\\D|$)`));
    }
  });

  it('says each country its own refund, the fault apart, and where to ask, in every language', () => {
    // The table's one first day, as each language writes it.
    expect(Object.values(REFUND_RULES).map((rule) => rule.from)).toEqual([null, null, '2027-05-26']);
    const SAID: Readonly<Record<LegalLang, { readonly names: readonly string[]; readonly from: string; readonly unused: string; readonly fault: string; readonly none: string }>> = {
      en: { names: ['Egypt', 'Qatar', 'Saudi Arabia'], from: '26 May 2027', unused: 'if the licence has not been used', fault: 'the warranty of the law stands', none: 'In other countries we offer none' },
      ar: { names: ['مصر', 'قطر', 'السعودية'], from: '26 مايو 2027', unused: 'إذا لم يُستخدم الترخيص', fault: 'يبقى ضمان القانون ساريًا', none: 'وفي البلدان الأخرى لا نقدّم استردادًا' },
      fr: { names: ['Égypte', 'Qatar', 'Arabie saoudite'], from: '26\u00a0mai 2027', unused: 'si la licence n’a pas été utilisée', fault: 'la garantie de la loi s’applique', none: 'Dans les autres pays, nous n’en offrons pas' },
      es: { names: ['Egipto', 'Catar', 'Arabia Saudita'], from: '26 de mayo de 2027', unused: 'si la licencia no se ha usado', fault: 'la garantía de la ley sigue vigente', none: 'En los demás países no ofrecemos ninguno' },
    };
    const { EG, QA, SA } = REFUND_RULES;
    for (const lang of LANGS) {
      const said = SAID[lang];
      const section = legalDoc(lang, 'terms').sections[6]!;
      const [rules, fault, ask] = section.paragraphs;
      const [egypt, qatar, saudi] = said.names.map((name) => rules!.indexOf(name));
      expect(Math.min(egypt!, qatar!, saudi!), lang).toBeGreaterThan(0);
      const numbers = (text: string): string[] => text.match(/\d+/g) ?? [];
      expect(numbers(rules!.slice(egypt, qatar)), `${lang} Egypt`).toEqual([String(EG.days), String(EG.moneyDays)]);
      expect(numbers(rules!.slice(qatar, saudi)), `${lang} Qatar`).toEqual([String(QA.days)]);
      expect(rules!.slice(qatar, saudi), lang).toContain(said.unused);
      expect(rules!.slice(saudi), lang).toContain(said.from);
      expect(numbers(rules!.slice(saudi).replace(said.from, '')), `${lang} Saudi Arabia`).toEqual([String(SA.days), String(SA.moneyDays)]);
      expect(rules, lang).toContain(said.none);
      expect(fault, lang).toContain(said.fault);
      expect(ask, lang).toContain(LEGAL_CONTACT);
    }
  });

  it("quotes the phone remote's rooms from the relay's constants: 12 hours, 10 idle minutes (step 85a1)", () => {
    expect(RELAY_ROOM_LIMITS.hours * 3600000).toBe(RELAY_ROOM_TTL_MS);
    expect(RELAY_ROOM_LIMITS.idleMinutes * 60000).toBe(RELAY_ROOM_IDLE_MS);
    expect(LEGAL_FACTS.room).toBe(RELAY_ROOM_LIMITS);
    for (const lang of LANGS) {
      const remote = legalDoc(lang, 'privacy').sections[5]!.paragraphs.join(' ');
      for (const n of [RELAY_ROOM_LIMITS.hours, RELAY_ROOM_LIMITS.idleMinutes]) expect(remote, `${lang} ${n}`).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
    }
  });

  it("says how long the reports' random number lasts, and that a kids profile sends none, in every language", () => {
    expect(REPORTS_TERMS.idDays).toBe(TELEMETRY_ID_DAYS);
    const KIDS: Readonly<Record<LegalLang, string>> = { en: 'while a kids profile is in use', ar: 'أثناء استخدام ملف للأطفال', fr: 'sous un profil enfant', es: 'mientras se usa un perfil para niños' };
    for (const lang of LANGS) {
      const reports = legalDoc(lang, 'privacy').sections[6]!.paragraphs;
      expect(reports[0], lang).toMatch(new RegExp(`(^|\\D)${REPORTS_TERMS.idDays}(\\D|$)`));
      expect(reports[1], lang).toContain(KIDS[lang]);
    }
  });

  it("names every setup step the reports send, and no other (FUNNEL_STEPS, step 85a1)", () => {
    // A new step fails here until the text says it.
    const SAID: Readonly<Record<(typeof FUNNEL_STEPS)[number], string>> = {
      install: 'the first start',
      first_source: 'the first source',
      first_play: 'the first play',
      return_d7: 'a return a week later',
      trial_start: 'the start of the trial',
      locked: 'the lock when it ends',
    };
    expect([...FUNNEL_STEPS].sort()).toEqual(Object.keys(SAID).sort());
    const steps = legalDoc('en', 'privacy').sections[7]!;
    expect(steps.heading).toBe('Setup steps in the reports');
    for (const phrase of Object.values(SAID)) expect(steps.paragraphs[0], phrase).toContain(phrase);
    expect(steps.paragraphs[0]).toContain('each once and with the same random number only');
    // Kept as long as the other reports, in every language.
    for (const lang of LANGS) expect(legalDoc(lang, 'privacy').sections[7]!.paragraphs.join(' '), lang).toMatch(new RegExp(`(^|\\D)${RETENTION_DAYS.telemetry}(\\D|$)`));
  });

  it('says what a paid app must: one-time purchases with no renewal, the TVs on a Lablo code, the refund, and a licence record with no name or card (step 85a1; an email only if given since step 87h)', () => {
    const terms = allText('en', 'terms');
    for (const phrase of ['one-time purchase', 'Nothing renews by itself', 'One, for one TV, or Home, for all the TVs on your Lablo code', 'A voucher from us gives what it says: One, Home, or the app for a time', 'One covers the TV that bought it or typed its code', 'the earliest-added TV that no licence covers takes it', 'The other TVs keep their own free trial', 'refunding a One also ends the upgrade bought for it', 'A licence belongs to a Lablo code', 'remove one and add the new TV with the code', 'keep it private', 'Ask the store you bought from', 'A refunded licence no longer counts', 'has no free trial', 'Settings, diagnostics, support and backup stay open']) expect(terms, phrase).toContain(phrase);
    const privacy = allText('en', 'privacy');
    for (const phrase of ['with no name or card, and an email only if you give one', 'cannot be linked to its backup or its device ID', 'we keep no name, card or postal address, and an email only if you give one', 'kept while Lablo runs the licence service', 'encrypted end to end', 'Our relay passes it on and keeps none of it', 'so we cannot read them', 'never sync', "to make the TV's licence ID"]) expect(privacy, phrase).toContain(phrase);
    // The app is no longer free of charge, in any language (the free trial aside).
    const warranty = (lang: LegalLang): string => legalDoc(lang, 'terms').sections[9]!.paragraphs[0]!;
    expect(warranty('en')).not.toContain('free');
    expect(warranty('ar')).not.toContain('مجان');
    expect(warranty('fr')).not.toContain('gratuit');
    expect(warranty('es')).not.toContain('sin costo');
    // The same claims in French and Spanish.
    for (const phrase of ['achat unique', 'Rien ne se renouvelle automatiquement', 'Une licence appartient à un code Lablo', 'gardez-le pour vous', 'Une licence remboursée ne compte plus']) expect(allText('fr', 'terms'), phrase).toContain(phrase);
    for (const phrase of ['sans nom ni carte, et un courriel seulement si vous en donnez un', 'chiffré de bout en bout', 'n’en conserve rien', 'nous ne conservons aucun nom, carte ni adresse postale']) expect(allText('fr', 'privacy'), phrase).toContain(phrase);
    for (const phrase of ['compra única', 'Nada se renueva solo', 'Una licencia pertenece a un código Lablo', 'así que no lo comparta', 'Una licencia reembolsada deja de contar']) expect(allText('es', 'terms'), phrase).toContain(phrase);
    for (const phrase of ['sin nombre ni tarjeta, y un correo solo si nos da uno', 'se cifra de extremo a extremo', 'no guarda nada', 'no guardamos ningún nombre, tarjeta ni dirección postal']) expect(allText('es', 'privacy'), phrase).toContain(phrase);
    for (const phrase of ['شراء لمرة واحدة', 'لا شيء يتجدد تلقائيًا', 'ينتمي الترخيص إلى رمز لابلو', 'فاحتفظ به لنفسك']) expect(allText('ar', 'terms'), phrase).toContain(phrase);
    for (const phrase of ['دون اسم أو بطاقة، ولا بريد إلكتروني إلا إن أعطيته', 'مشفّر من طرف إلى طرف', 'ولا يحفظ منه شيئًا']) expect(allText('ar', 'privacy'), phrase).toContain(phrase);
  });

  it('sells One and Home and no longer the 1-year pass or a lifetime licence, in any language (decision 20, step 90b5)', () => {
    const allText = (lang: LegalLang, doc: LegalDocId): string => legalDoc(lang, doc).sections.map((s) => s.paragraphs.join(' ')).join(' ');
    const GONE: Readonly<Record<LegalLang, readonly string[]>> = {
      en: ['lifetime', '1-year pass', 'when a pass ends'],
      ar: ['مدى الحياة', 'ترخيص السنة', 'لمدة سنة'],
      fr: ['à vie', 'passe d’un an'],
      es: ['de por vida', 'pase de 1 año'],
    };
    const NAMES: Readonly<Record<LegalLang, readonly string[]>> = {
      en: ['One', 'Home'],
      // The website's and the TV's Arabic names: a licence for one TV, a licence for all the TVs.
      ar: ['ترخيص لتلفاز واحد', 'ترخيص لكل أجهزة التلفاز'],
      fr: ['One, pour une télé, ou Home,'],
      es: ['One, para un televisor, o Home,'],
    };
    for (const lang of LANGS) {
      const text = allText(lang, 'terms') + ' ' + allText(lang, 'privacy');
      for (const word of GONE[lang]) expect(text, `${lang}: ${word}`).not.toContain(word);
      for (const name of NAMES[lang]) expect(allText(lang, 'terms'), `${lang}: ${name}`).toContain(name);
    }
  });

  it('says, after "Your purchases", that each purchase keeps its amount, currency, US dollars and country, never the address (step 94e4)', () => {
    const SAYS: Readonly<Record<LegalLang, readonly string[]>> = {
      en: ['amount and its currency', 'US dollars', 'country', 'never the address itself', 'licence record'],
      fr: ['montant et sa devise', 'dollars américains', 'pays', 'jamais l’adresse elle-même', 'dossier de licence'],
      es: ['importe y su moneda', 'dólares estadounidenses', 'país', 'nunca la dirección misma', 'registro de licencia'],
      ar: ['المبلغ وعملته', 'بالدولار الأمريكي', 'البلد', 'لا العنوان نفسه أبدًا', 'سجل الترخيص'],
    };
    for (const lang of LANGS) {
      const text = legalDoc(lang, 'privacy').sections[12]!.paragraphs.join(' ');
      for (const words of SAYS[lang]) expect(text, `${lang} ${words}`).toContain(words);
    }
  });

  it("says what a buyer's optional email is for and how long it is kept, with the server's numbers (decision 16, step 87h)", () => {
    // The pass reminders' days and the address kept after a pass's end went with decision 20's Q6 (steps 90b4, 90b5).
    expect(BUYER_MAIL_FACTS).toEqual({ lostLinkHours: 24, codeRetryDays: 7, unusedKeptDays: 365 });
    expect(LEGAL_FACTS.buyerMail).toBe(BUYER_MAIL_FACTS);
    // (apps/web/test/legal-page.test.ts pins these to the web server's constants.)
    const n = (x: number): RegExp => new RegExp(`(^|\\D)${x}(\\D|$)`);
    const HEADINGS: Readonly<Record<LegalLang, readonly [string, string]>> = {
      en: ['Emails about your purchase', 'How long we keep an email'],
      ar: ['رسائل عن مشترياتك', 'مدة الاحتفاظ ببريدك الإلكتروني'],
      fr: ['Courriels au sujet de votre achat', 'Durée de conservation d’un courriel'],
      es: ['Correos sobre su compra', 'Cuánto tiempo guardamos un correo'],
    };
    for (const lang of LANGS) {
      const sections = legalDoc(lang, 'privacy').sections;
      // Right after "Your purchases", before the email updates (which stay apart: no TV, no purchase).
      // (One further down since step 94c6's licence check, after the licence record; one more since
      // step 94e4's "What a purchase cost", which follows "Your purchases"; one more since step 94f2's
      // "Daily totals", which follows it.)
      expect(sections.slice(14, 16).map((s) => s.heading), lang).toEqual(HEADINGS[lang]);
      const kept = sections[14]!.paragraphs.join(' ');
      expect(kept, lang).toContain('Paymentwall');
      // An address comes only with a website code now: the TV's QR page asks for none, and nothing waits for a confirmation.
      expect(kept, lang).not.toContain('QR');
      const howLong = sections[15]!.paragraphs.join(' ');
      for (const x of [BUYER_MAIL_FACTS.codeRetryDays, BUYER_MAIL_FACTS.unusedKeptDays, BUYER_MAIL_FACTS.lostLinkHours]) expect(howLong, `${lang} ${x}`).toMatch(n(x));
      expect(howLong, lang).not.toMatch(n(EMAIL_CONFIRM_HOURS));
      // "Your rights" says how to delete an address, and no longer that nothing readable is held.
      expect(sections[17]!.paragraphs[0], lang).toContain(LEGAL_CONTACT);
    }
    const en = legalDoc('en', 'privacy').sections;
    expect(en[14]!.paragraphs.join(' ')).toContain('If you give an email when buying a code on our website');
    expect(en[14]!.paragraphs.join(' ')).not.toContain('reminder');
    expect(en[14]!.paragraphs.join(' ')).not.toContain('confirm');
    expect(en[14]!.paragraphs.join(' ')).toContain('The copy of your code kept for this mail is encrypted, and deleted once the mail has gone.');
    // Every code made is kept sealed for the admin panel (step 94d1, the spec's "generated codes kept encrypted"), in every language.
    const KEPT_SEALED: Readonly<Record<LegalLang, string>> = {
      en: 'Every code we make is also kept encrypted, so that only our support team can show it to you again.',
      ar: 'ونحتفظ أيضًا بنسخة مشفّرة من كل رمز نصنعه',
      fr: 'Chaque code que nous créons est aussi gardé chiffré',
      es: 'Cada código que creamos también se guarda cifrado',
    };
    for (const lang of LANGS) expect(legalDoc(lang, 'privacy').sections[14]!.paragraphs.join(' '), lang).toContain(KEPT_SEALED[lang]);
    expect(en[14]!.paragraphs.join(' ')).not.toContain('only until its mail has gone');
    expect(en[15]!.paragraphs.join(' ')).toContain('A refund deletes the address of its order at once');
    expect(en[15]!.paragraphs.join(' ')).toContain('the stop link in a mail about a purchase deletes it from all your purchases');
    expect(en[15]!.paragraphs.join(' ')).toContain('Email updates are a list of their own, with their own stop link');
    expect(en[17]!.paragraphs[0]).toContain('delete an email address with the stop link in our mails');
    expect(en[17]!.paragraphs[0]).not.toContain('no readable data');
    expect(legalDoc('fr', 'privacy').sections[17]!.paragraphs[0]).not.toContain('aucune donnée lisible');
    expect(legalDoc('es', 'privacy').sections[17]!.paragraphs[0]).not.toContain('datos legibles');
    expect(legalDoc('ar', 'privacy').sections[17]!.paragraphs[0]).not.toContain('بيانات مقروءة');
    // The terms' "Buying a licence" names the optional email and "Lost your code?", in every language. (The gift tick
    // went from it with the pass reminders, Q6: it now only words the code mail for a gift.)
    const LOST: Readonly<Record<LegalLang, string>> = { en: '"Lost your code?"', ar: '«هل فقدت رمزك؟»', fr: 'Code perdu', es: '“¿Perdió su código?”' };
    const GIFT: Readonly<Record<LegalLang, string>> = { en: 'gift', ar: 'هدية', fr: 'cadeau', es: 'regalo' };
    for (const lang of LANGS) {
      const buying = legalDoc(lang, 'terms').sections[3]!;
      expect(buying.paragraphs, lang).toHaveLength(3);
      expect(buying.paragraphs[2], lang).toContain(LOST[lang]);
      expect(buying.paragraphs.join(' '), lang).not.toContain(GIFT[lang]);
    }
    expect(legalDoc('en', 'terms').sections[3]!.paragraphs[2]).toContain('On our website an email is optional');
    // Step 90e: a code bought at a country's own price works only on TVs there (the terms), and its order keeps that country (the privacy policy).
    const LOCKED: Readonly<Record<LegalLang, readonly [string, string]>> = {
      en: ['works only on TVs in that country', 'any country a code bought on our website is locked to'],
      ar: ['لا يعمل إلا على أجهزة التلفاز في ذلك البلد', 'والبلد الذي يقتصر عليه رمز طلب من موقعنا'],
      fr: ['ne fonctionne que sur les télés de ce pays', 'l’éventuel pays auquel est réservé le code d’une commande sur notre site'],
      es: ['solo funciona en televisores de ese país', 'el país al que se limita el código de un pedido de nuestro sitio web'],
    };
    for (const lang of LANGS) {
      expect(legalDoc(lang, 'terms').sections[4]!.paragraphs.join(' '), lang).toContain(LOCKED[lang][0]);
      expect(legalDoc(lang, 'privacy').sections[11]!.paragraphs[0], lang).toContain(LOCKED[lang][1]);
    }
  });

  it('says what the email updates keep: the address, its language and two dates, gone 48 hours unconfirmed, deleted by the link in every mail (step 83c)', () => {
    expect(EMAIL_CONFIRM_HOURS).toBe(48);
    for (const lang of LANGS) expect(allText(lang, 'privacy'), lang).toContain(`${EMAIL_CONFIRM_HOURS}`);
    const en = allText('en', 'privacy');
    expect(en).toContain('we keep the email address you give, its language and the dates you signed up and confirmed');
    expect(en).toContain('not linked to any TV, backup, pairing or purchase');
    expect(en).toContain('Nothing is sent until you confirm it');
    expect(en).toContain('Every mail has a link to stop. Using it deletes your address at once.');
    expect(allText('ar', 'privacy')).toContain('ولغته وتاريخي اشتراكك وتأكيدك');
    expect(allText('ar', 'privacy')).toContain('في كل رسالة رابط للإيقاف');
    expect(allText('fr', 'privacy')).toContain('sa langue et les dates de votre abonnement et de votre confirmation');
    expect(allText('fr', 'privacy')).toContain('L’utiliser supprime aussitôt votre adresse.');
    expect(allText('es', 'privacy')).toContain('su idioma y las fechas en que se suscribió y confirmó');
    expect(allText('es', 'privacy')).toContain('Usarlo elimina su dirección de inmediato.');
  });

  it('says what the privacy policy must: the sources stay on the TV, the backup is encrypted, the reports never hold a link, a login or a channel', () => {
    const en = allText('en', 'privacy');
    expect(en).toContain('are kept on your TV');
    expect(en).toContain('encrypted');
    expect(en).toContain('They never hold your links, logins or channel names');
    expect(en).toContain('never see your streams');
    // "Three optional things" until step 85a1 added sync, the phone remote and the licence record.
    expect(en).toContain('A few optional things leave your TV');
    expect(en).toContain('To limit abuse we keep a keyed hash of your internet address for up to a day, never the address');
    expect(en).toContain('There is no account to make and no advertising, and we never learn which channels or films you watch');
    const terms = allText('en', 'terms');
    expect(terms).toContain('provides no channels');
    expect(terms).toContain('Do not use Lablo to watch, copy or share content you have no right to use');
    expect(terms).toContain('court order');
    // Step 84e3: the same claims in French and Spanish.
    const fr = allText('fr', 'privacy');
    for (const phrase of ['sont conservés sur votre télé', 'chiffrée', 'Ils ne contiennent jamais vos liens, vos identifiants ni les noms des chaînes', 'ne voient jamais vos flux', `Quelques éléments facultatifs quittent votre télé${NB}:`, 'un hachage à clé de votre adresse Internet un jour au plus, jamais l’adresse', 'aucun compte à créer ni aucune publicité']) expect(fr).toContain(phrase);
    expect(allText('fr', 'terms')).toContain('Il ne fournit aucune chaîne');
    expect(allText('fr', 'terms')).toContain('ordonnance d’un tribunal');
    const es = allText('es', 'privacy');
    for (const phrase of ['se guardan en su televisor', 'cifrada', 'Nunca contienen sus enlaces, credenciales ni nombres de canales', 'nunca ven sus transmisiones', 'Algunas cosas opcionales salen de su televisor:', 'un hash con clave de su dirección de internet durante un día como máximo, nunca la dirección', 'No hay que crear una cuenta ni hay publicidad']) expect(es).toContain(phrase);
    expect(allText('es', 'terms')).toContain('No ofrece canales');
    expect(allText('es', 'terms')).toContain('orden judicial');
  });

  it('promises no text to come, names no "one country", and calls nothing anonymous', () => {
    const GONE: Readonly<Record<LegalLang, readonly string[]>> = {
      en: ['for one country', 'before launch', 'will be named', 'will be added', 'Counsel'],
      ar: ['لبلد واحد', 'قبل الإطلاق', 'النص النهائي', 'المستشار القانوني'],
      fr: ['pour un seul pays', 'avant le lancement', 'texte final', 'conseiller juridique'],
      es: ['para un solo país', 'antes del lanzamiento', 'texto final', 'asesor legal'],
    };
    const ANONYMOUS: Readonly<Record<LegalLang, RegExp>> = { en: /anonym/i, ar: /مجهول/, fr: /anonym/i, es: /anónim/i };
    const WORD: Readonly<Record<LegalLang, string>> = { en: 'anonymous', ar: 'مجهولة', fr: 'anonymes', es: 'anónimos' };
    for (const lang of LANGS) {
      const text = DOCS.map((id) => allText(lang, id)).join('\n').toLowerCase();
      for (const phrase of GONE[lang]) expect(text, `${lang}: ${phrase}`).not.toContain(phrase.toLowerCase());
      // (A number is kept with the reports, so no text calls them that. Each pattern finds its language's own word.)
      expect(WORD[lang], lang).toMatch(ANONYMOUS[lang]);
      expect(text, lang).not.toMatch(ANONYMOUS[lang]);
    }
  });

  it('has the page counter in every language', () => {
    expect(LEGAL_CHROME.en.pageOf(2, 6)).toBe('Page 2 of 6');
    expect(LEGAL_CHROME.ar.pageOf(2, 6)).toContain('2');
    expect(hasArabic(LEGAL_CHROME.ar.pageOf(2, 6))).toBe(true);
    expect(LEGAL_CHROME.fr.pageOf(2, 6)).toBe('Page 2 de 6');
    expect(LEGAL_CHROME.es.pageOf(2, 6)).toBe('Página 2 de 6');
  });

  it("puts a label's colon each language's way: French's after a no-break space (step 84e3)", () => {
    expect(LEGAL_CHROME.en.colon).toBe(':');
    expect(LEGAL_CHROME.ar.colon).toBe(':');
    expect(LEGAL_CHROME.fr.colon).toBe(`${NB}:`);
    expect(LEGAL_CHROME.es.colon).toBe(':');
  });

  it('writes French the OQLF way: « » with no-break spaces inside, a no-break space before a colon, none before ; ! ?, the typographic apostrophe (step 84e3)', () => {
    const text = everything('fr').join('\n');
    expect(text).toContain(`«${NB}Envoyer un rapport au soutien${NB}»`);
    for (let i = 0; i < text.length; i++) {
      const c = text[i]!;
      const around = text.slice(Math.max(0, i - 20), i + 20);
      if (c === '«') expect(text[i + 1], around).toBe(NB);
      if (c === '»') expect(text[i - 1], around).toBe(NB);
      if (c === ':') expect(text[i - 1], around).toBe(NB);
      if (c === ';' || c === '!' || c === '?') expect(text[i - 1] === ' ' || text[i - 1] === NB, around).toBe(false);
    }
    expect(text).not.toContain("'");
    expect(text).not.toContain('"');
    // A number and its unit stay together.
    expect(text).not.toMatch(/\d (jours|heures)/);
    expect(text).toMatch(new RegExp(`180${NB}jours`));
  });

  it('writes Spanish with “ ” quotes and no straight ones (step 84e3)', () => {
    const text = everything('es').join('\n');
    expect(text).toContain('“Enviar un informe a soporte”');
    expect(text.split('“').length).toBe(text.split('”').length);
    expect(text).not.toContain('"');
    expect(text).not.toContain('«');
    // An opening ¿ or ¡ for every closing ? or !.
    expect(text.split('¿').length).toBe(text.split('?').length);
    expect(text.split('¡').length).toBe(text.split('!').length);
  });

  it('imports nothing but its own parts: legal-common.ts the refund table, each language only its types (step 84e1: the TV takes each with its language file; zod stays out)', () => {
    const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
    const imports = (source: string): string[] => source.split('\n').filter((line) => /^\s*(import|export)\s.*\sfrom\s/.test(line) || /require\(/.test(line));
    expect(imports(read('./legal-common.ts'))).toEqual(["import type { RefundRule } from './refunds';", "import { REFUND_RULES } from './refunds';", "import { TERMS_NOTICE_DAYS } from './legal-version';"]);
    for (const lang of LANGS) expect(imports(read(`./legal-${lang}.ts`)), lang).toEqual(["import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';"]);
    for (const line of imports(read('./legal.ts'))) expect(line).toMatch(/ from '\.\/legal-(common|en|ar|fr|es)';$/);
  });

  it("writes each language's text from the facts it is given, and names its language (step 84e1)", () => {
    // Numbers no text holds by itself, and none of them a real fact (step 85a1 added the licence's and the rooms').
    const facts: LegalFacts = {
      contact: 'legal@example.com',
      retention: { backup: 11, telemetry: 13, report: 17, sync: 19, country: 47 },
      confirmHours: 23,
      reports: { idDays: 53 },
      // (`oneTvs` is in words in every text: the test above asks for a rewording if it changes.)
      licence: { oneTvs: 1, tvs: 7, removals: 8, removalDays: 29, trialDays: 31, offlineDays: 73 },
      refunds: { EG: { days: 83, moneyDays: 89 }, QA: { days: 97, moneyDays: null }, SA: { days: 101, moneyDays: 103 } },
      room: { hours: 41, idleMinutes: 43 },
      // Step 87h.
      buyerMail: { lostLinkHours: 61, codeRetryDays: 67, unusedKeptDays: 71 },
      liabilityUsd: 79,
      noticeDays: 107,
    };
    const has = (text: string, n: number | string): boolean => new RegExp(`(^|\\D)${n}(\\D|$)`).test(text);
    expect(WRITERS.map(([lang]) => lang)).toEqual(LANGS);
    for (const [lang, write] of WRITERS) {
      const text = write(facts);
      expect(text.lang).toBe(lang);
      const privacy = text.docs.privacy.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      const terms = text.docs.terms.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      for (const n of [11, 13, 17, 19, 23, 41, 43, 47, 53, 61, 67, 71]) expect(has(privacy, n), `${lang} privacy ${n}`).toBe(true);
      for (const n of [7, 8, 29, 31, 73, 83, 89, 97, 101, 103, 107]) expect(has(terms, n), `${lang} terms ${n}`).toBe(true);
      // (Not the lost-code link's 24 hours: a file sent from the phone lasts 24 hours too. The 61 above is the link's.)
      const mail = BUYER_MAIL_FACTS;
      for (const n of [RETENTION_DAYS.backup, RETENTION_DAYS.telemetry, RETENTION_DAYS.report, RETENTION_DAYS.sync, RETENTION_DAYS.country, EMAIL_CONFIRM_HOURS, REPORTS_TERMS.idDays, RELAY_ROOM_LIMITS.hours, RELAY_ROOM_LIMITS.idleMinutes, mail.codeRetryDays, mail.unusedKeptDays]) {
        expect(has(privacy, n), `${lang} privacy ${n}`).toBe(false);
      }
      for (const n of [LICENCE_TERMS.tvs, LICENCE_TERMS.removals, LICENCE_TERMS.removalDays, LICENCE_TERMS.trialDays, LICENCE_TERMS.offlineDays, REFUND_RULES.EG.days]) {
        expect(has(terms, n), `${lang} terms ${n}`).toBe(false);
      }
      expect(terms, lang).toContain('legal@example.com');
      expect(privacy, lang).toContain('legal@example.com');
      expect(terms + privacy).not.toContain(LEGAL_CONTACT);
      expect(text.chrome).toBe(LEGAL_CHROME[lang]);
      // legal.ts's are written from LEGAL_FACTS.
      expect(write(LEGAL_FACTS).docs).toEqual(LEGAL_DOCS[lang]);
    }
    expect(LEGAL_FACTS).toEqual({ contact: LEGAL_CONTACT, retention: RETENTION_DAYS, confirmHours: EMAIL_CONFIRM_HOURS, reports: REPORTS_TERMS, licence: LICENCE_TERMS, refunds: REFUND_RULES, room: RELAY_ROOM_LIMITS, buyerMail: BUYER_MAIL_FACTS, liabilityUsd: 50, noticeDays: 30 });
  });
});
