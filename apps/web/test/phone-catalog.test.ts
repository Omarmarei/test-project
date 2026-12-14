import { RELAY_APP_LANGS } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import config, { buildR2Origin, helperCsp, pageHeaders, phoneCsp, relayCsp } from '../next.config';
import type { Message, MessageKey } from '../src/phone/catalog';
import { AR, CATALOGS, EN, fileSize, FSI, PDI, statusKey, statusTitle, t } from '../src/phone/catalog';
import { CATALOG_DRAFT as ES_DRAFT, ES } from '../src/phone/catalog-es';
import { CATALOG_DRAFT as FR_DRAFT, FR } from '../src/phone/catalog-fr';
import { FILE_MAX_BYTES } from '../src/phone/form';
import { dirOf, fromAcceptLanguage, isLang, LANG_NAMES, LANGS, LOCALES, otherLangs, pickLang } from '../src/phone/lang';

/** The phone page's languages, catalog and headers (RELAY step 31b). */

const placeholders = (message: Message): string[] => {
  const texts = typeof message === 'string' ? [message] : Object.values(message);
  return [...new Set(texts.flatMap((text) => text.match(/\{\w+\}/g) ?? []))].sort();
};

describe('the catalog', () => {
  const keys = Object.keys(EN) as MessageKey[];

  // The languages beside English (French and Spanish since step 84e2).
  const OTHERS = { ar: AR, fr: FR, es: ES } as const;
  const categories = (lang: string): string[] => [...new Intl.PluralRules(lang).resolvedOptions().pluralCategories].sort();

  it('has the same keys in every language', () => {
    expect(CATALOGS).toEqual({ en: EN, ar: AR, fr: FR, es: ES });
    for (const [lang, catalog] of Object.entries(OTHERS)) expect(Object.keys(catalog).sort(), lang).toEqual([...keys].sort());
  });

  it.each(keys)('%s: the same placeholders, plural forms where the language has them', (key) => {
    const en = EN[key];
    if (typeof en !== 'string') expect(Object.keys(en).sort()).toEqual(categories('en'));
    for (const [lang, catalog] of Object.entries(OTHERS)) {
      const message = catalog[key];
      expect(placeholders(message), lang).toEqual(placeholders(en));
      expect(typeof message, lang).toBe(typeof en);
      if (typeof message !== 'string') {
        expect(Object.keys(message).sort(), lang).toEqual(categories(lang));
        for (const form of Object.values(message)) expect(form.trim(), lang).not.toBe('');
      } else expect(message.trim(), lang).not.toBe('');
    }
  });

  it('marks French and Spanish as drafts for the native reviewer, and translates them (step 84e2)', () => {
    expect([FR_DRAFT, ES_DRAFT]).toEqual([true, true]);
    for (const catalog of [FR, ES]) {
      const same = keys.filter((key) => JSON.stringify(catalog[key]) === JSON.stringify(EN[key]));
      // Lablo's own name and the remote's key labels (OK, CH +) stay as they are; nothing else.
      expect(same.length, same.join(' ')).toBeLessThan(15);
    }
  });

  it('writes French with OQLF spacing and Spanish with its opening marks (step 84e2)', () => {
    const texts = (message: Message): string[] => (typeof message === 'string' ? [message] : Object.values(message));
    const NB = String.fromCharCode(0xa0);
    for (const key of keys) {
      for (const text of texts(FR[key])) {
        expect(text, key).not.toMatch(/ [:;!?%»]/);
        expect(text, key).not.toMatch(/« /);
        expect(text, key).not.toMatch(new RegExp(`${NB}[;!?]`));
      }
      for (const text of texts(ES[key])) {
        expect(text.includes(NB), key).toBe(false);
        if (text.includes('?')) expect(text, key).toContain('¿');
        if (text.includes('!')) expect(text, key).toContain('¡');
      }
    }
    expect(t('fr', 'error.limited', { n: 0 })).toBe('Trop de tentatives. Réessayez dans 0 minute.');
    expect(t('fr', 'error.limited', { n: 2 })).toBe('Trop de tentatives. Réessayez dans 2 minutes.');
    expect(t('fr', 'remote.lineupCount', { n: 1000000 })).toBe('1000000 de chaînes');
    expect(t('es', 'remote.lineupCount', { n: 0 })).toBe('0 canales');
    expect(t('es', 'remote.lineupCount', { n: 1 })).toBe('1 canal');
    expect(t('fr', 'lang.switch')).toBe('Langue');
    expect(t('es', 'lang.switch')).toBe('Idioma');
  });

  it('writes Arabic in Arabic and English in English', () => {
    const arabic = /[\u0600-\u06ff]/;
    for (const key of keys) {
      expect(JSON.stringify(EN[key]), key).not.toMatch(arabic);
      expect(JSON.stringify(AR[key]), key).toMatch(arabic);
      for (const catalog of [FR, ES]) expect(JSON.stringify(catalog[key]), key).not.toMatch(arabic);
    }
    expect([EN['lang.switch'], AR['lang.switch']]).toEqual(['Language', 'اللغة']);
  });

  it('fills placeholders, each between FSI and PDI', () => {
    expect(FSI).toBe(String.fromCharCode(0x2068));
    expect(PDI).toBe(String.fromCharCode(0x2069));
    expect(t('en', 'form.for', { code: 'ABCD EFGH' })).toBe(`For the TV showing ${FSI}ABCD EFGH${PDI}`);
    expect(t('ar', 'type.xtream', { name: 'Xtream' })).toBe(`تسجيل دخول ${FSI}Xtream${PDI}`);
    expect(t('en', 'field.url', { http: 'http://', https: 'https://' })).toBe(`Enter a link that starts with ${FSI}http://${PDI} or ${FSI}https://${PDI}`);
    // A placeholder without a value stays as written; a value without a placeholder is unused.
    expect(t('en', 'form.for')).toBe('For the TV showing {code}');
    expect(t('en', 'done.ok', { code: 'x' })).toBe(EN['done.ok']);
  });

  it.each([
    ['en', 1, 'Too many tries. Try again in 1 minute.'],
    ['en', 10, 'Too many tries. Try again in 10 minutes.'],
    ['ar', 1, 'محاولات كثيرة جدًا. حاول مرة أخرى بعد دقيقة واحدة.'],
    ['ar', 2, 'محاولات كثيرة جدًا. حاول مرة أخرى بعد دقيقتين.'],
    ['ar', 3, 'محاولات كثيرة جدًا. حاول مرة أخرى بعد 3 دقائق.'],
    ['ar', 10, 'محاولات كثيرة جدًا. حاول مرة أخرى بعد 10 دقائق.'],
    ['ar', 11, 'محاولات كثيرة جدًا. حاول مرة أخرى بعد 11 دقيقة.'],
    ['ar', 0, 'محاولات كثيرة جدًا. حاول مرة أخرى بعد قليل.'],
  ] as const)('%s, %i minutes: the plural form', (lang, n, text) => {
    expect(t(lang, 'error.limited', { n })).toBe(text);
  });

  it.each([
    ['en', 0, '0 channels'],
    ['en', 1, '1 channel'],
    ['en', 24, '24 channels'],
    ['ar', 0, 'لا قنوات'],
    ['ar', 1, 'قناة واحدة'],
    ['ar', 2, 'قناتان'],
    ['ar', 3, '3 قنوات'],
    ['ar', 11, '11 قناةً'],
    ['ar', 100, '100 قناة'],
  ] as const)("%s, %i: a lineup row's count of channels (RELAY step 78e2)", (lang, n, text) => {
    expect(t(lang, 'remote.lineupCount', { n })).toBe(text);
  });

  it('words the lineup as the TV does: its default list, its sections and the marks (RELAY step 78e2)', () => {
    expect([EN['remote.tabLineup'], EN['remote.lineupFavourites'], EN['remote.lineupSources']]).toEqual(['Channels', 'Favourites', 'Sources']);
    expect([AR['remote.tabLineup'], AR['remote.lineupFavourites'], AR['remote.lineupSources']]).toEqual(['القنوات', 'المفضلة', 'المصادر']);
    expect(['hidden', 'locked', 'fav', 'edited'].map((mark) => AR[`remote.mark.${mark}` as MessageKey])).toEqual(['مخفية', 'مقفلة', 'مفضلة', 'معدّلة']);
  });

  it("words a row's edits as the TV's own menus do, and names the row an Edit opens (RELAY step 78f2a)", () => {
    const keys: MessageKey[] = ['remote.channelReset', 'remote.channelNumber', 'remote.channelHide', 'remote.channelShow', 'remote.moveUp', 'remote.moveDown', 'remote.channelNumberHint'];
    expect(keys.map((key) => EN[key])).toEqual(['Undo my changes', 'Channel number', 'Hide channel', 'Show channel', 'Move up', 'Move down', 'Leave it empty for its own number']);
    expect(keys.map((key) => AR[key])).toEqual(['التراجع عن تغييراتي', 'رقم القناة', 'إخفاء القناة', 'إظهار القناة', 'نقل إلى الأعلى', 'نقل إلى الأسفل', 'اتركه فارغًا لاستخدام رقمها الأصلي']);
    expect(t('en', 'remote.channelNumberError', { min: 1, max: 9999 })).toBe(`Type a number from ${FSI}1${PDI} to ${FSI}9999${PDI}.`);
    expect(t('ar', 'remote.channelNumberError', { min: 1, max: 9999 })).toBe(`اكتب رقمًا من ${FSI}1${PDI} إلى ${FSI}9999${PDI}.`);
    expect(t('en', 'remote.edit', { name: 'News' })).toBe(`Edit ${FSI}News${PDI}`);
    expect(t('ar', 'remote.edit', { name: 'أخبار' })).toBe(`تعديل ${FSI}أخبار${PDI}`);
  });

  it("words the favourites lists' edits as the TV's own panel and Groups screen do (RELAY step 78f2b)", () => {
    const keys: MessageKey[] = ['remote.addToList', 'remote.listNew', 'remote.listCreate', 'remote.listRefused', 'remote.listDelete', 'remote.listDeleteTitle'];
    expect(keys.map((key) => EN[key])).toEqual(['Add to a list', 'New list', 'Create list', 'Couldn’t make the list.', 'Delete', 'Delete this list?']);
    expect(keys.map((key) => AR[key])).toEqual(['أضف إلى قائمة', 'قائمة جديدة', 'أنشئ القائمة', 'تعذّر إنشاء القائمة.', 'حذف', 'حذف هذه القائمة؟']);
    expect(t('en', 'remote.listNameHint', { name: EN['remote.lineupFavourites'] as string })).toBe(`Leave it empty to call it ${FSI}Favourites${PDI}`);
    expect(t('ar', 'remote.listNameHint', { name: AR['remote.lineupFavourites'] as string })).toBe(`اتركه فارغًا لتُسمّى «${FSI}المفضلة${PDI}»`);
    expect(t('en', 'remote.listDeleteBody', { name: 'Weekend' })).toBe(`${FSI}Weekend${PDI} is deleted. Its channels stay in their groups and in your other lists.`);
    expect(t('ar', 'remote.listDeleteBody', { name: 'نهاية الأسبوع' })).toBe(`تُحذف قائمة ${FSI}نهاية الأسبوع${PDI}. تبقى قنواتها في مجموعاتها وفي قوائمك الأخرى.`);
  });

  it("words a helper's settings as the TV's Settings and Player pages do (RELAY step 79d2)", () => {
    const keys: MessageKey[] = [
      'helper.tabSettings',
      'helper.prefs.lang',
      'helper.prefs.en',
      'helper.prefs.ar',
      'helper.prefs.fr',
      'helper.prefs.es',
      'helper.prefs.large',
      'helper.prefs.largeOff',
      'helper.prefs.largeOn',
      'helper.prefs.subs',
      'helper.prefs.subsOff',
      'helper.prefs.size',
      'helper.prefs.size.s',
      'helper.prefs.size.m',
      'helper.prefs.size.l',
      'helper.prefs.bg',
      'helper.prefs.bg.dark',
      'helper.prefs.bg.none',
      'helper.prefs.bg.solid',
      'helper.prefs.color',
      'helper.prefs.color.white',
      'helper.prefs.color.yellow',
      'helper.prefs.color.cyan',
      'helper.prefs.color.green',
    ];
    expect(keys.map((key) => EN[key])).toEqual(['Settings', 'Language', 'English', 'Arabic', 'French', 'Spanish', 'Larger text', 'Off', 'On', 'Subtitles', 'Off', 'Subtitle size', 'Small', 'Medium', 'Large', 'Caption background', 'Dark', 'None', 'Solid', 'Caption colour', 'White', 'Yellow', 'Cyan', 'Green']);
    expect(keys.map((key) => AR[key])).toEqual(['الإعدادات', 'اللغة', 'الإنجليزية', 'العربية', 'الفرنسية', 'الإسبانية', 'نص أكبر', 'متوقفة', 'مفعّلة', 'الترجمة', 'إيقاف', 'حجم الترجمة', 'صغير', 'متوسط', 'كبير', 'خلفية الترجمة', 'داكنة', 'بلا', 'سوداء', 'لون الترجمة', 'أبيض', 'أصفر', 'سماوي', 'أخضر']);
  });

  it("says an edit went through as the saving line says it's on its way (RELAY step 78h1)", () => {
    expect([EN['remote.editSaving'], EN['remote.editSaved']]).toEqual(['Saving on your TV…', 'Saved on your TV.']);
    expect([AR['remote.editSaving'], AR['remote.editSaved']]).toEqual(['جارٍ الحفظ على تلفازك…', 'تم الحفظ على تلفازك.']);
  });

  it.each([
    ['en', 0, '0 KB'],
    ['en', 1, '1 KB'],
    ['en', 1024, '1 KB'],
    ['en', 1025, '2 KB'],
    ['en', 1048575, '1024 KB'],
    ['en', 1048576, '1 MB'],
    ['en', 2621440, '2.5 MB'],
    ['en', 2673869, '2.6 MB'],
    ['en', 2642412, '2.5 MB'],
    ['en', FILE_MAX_BYTES, '40 MB'],
    ['ar', 2621440, '2.5 ميغابايت'],
    ['ar', 3000, '3 كيلوبايت'],
  ] as const)('%s: %i bytes are %s (RELAY step 31d1)', (lang, bytes, text) => {
    expect(fileSize(lang, bytes).replace(FSI, '').replace(PDI, '')).toBe(text);
    expect(fileSize(lang, bytes).startsWith(FSI)).toBe(true);
  });

  it('words each status the TV sends, and a file it couldn’t read, matched or not as a file (RELAY steps 31d2b2b, 96e)', () => {
    const statuses = ['ok', 'auth_failed', 'expired', 'unreachable', 'blocked', 'match', 'no_match'] as const;
    const FILE_WORDS: Partial<Record<(typeof statuses)[number], string>> = { unreachable: 'done.unreachableFile', match: 'done.matchFile', no_match: 'done.noMatchFile' };
    for (const sentType of ['xtream', 'm3u', 'file', null] as const) {
      for (const status of statuses) {
        expect(statusKey(status, sentType), `${status} after ${String(sentType)}`).toBe((sentType === 'file' ? FILE_WORDS[status] : undefined) ?? `done.${status}`);
      }
    }
    expect(t('en', statusKey('match', 'file'))).toBe('Your TV recognised the file. Choose the new PIN on your TV.');
    expect(t('en', statusKey('no_match', 'file'))).toBe('This isn’t the file of a source on your TV. Choose the same file you added to it.');
    expect(t('en', statusKey('unreachable', 'file'))).toBe('Your TV couldn’t read the file. Check that it’s the playlist file your provider sent, then try again.');
    expect(t('ar', statusKey('unreachable', 'file'))).toBe('تعذّر على تلفازك قراءة الملف. تحقّق من أنه ملف قائمة التشغيل الذي أرسله مزوّد الخدمة، ثم حاول مرة أخرى.');
    expect(t('en', statusKey('unreachable', 'm3u'))).toBe('Your TV couldn’t reach the server. Check the address and try again.');
  });

  it('titles the result: an add’s, failed or not, and a check’s two (RELAY step 38c4)', () => {
    expect(['ok', 'auth_failed', 'expired', 'unreachable', 'blocked', 'match', 'no_match'].map((status) => statusTitle(status as Parameters<typeof statusTitle>[0]))).toEqual([
      'done.okTitle',
      'done.failedTitle',
      'done.failedTitle',
      'done.failedTitle',
      'done.failedTitle',
      'done.matchTitle',
      'done.noMatchTitle',
    ]);
    expect(t('en', statusKey('match', 'xtream'))).toBe('Your TV recognised the login. Choose the new PIN on your TV.');
    expect(t('ar', statusKey('no_match', 'm3u'))).toBe('هذه ليست بيانات الدخول لأي مصدر على تلفازك.');
    // A file's check has its own two (step 96e); the rest are the same after a file.
    expect(['match', 'no_match', 'ok', 'unreachable'].map((status) => statusTitle(status as Parameters<typeof statusTitle>[0], 'file'))).toEqual(['done.matchFileTitle', 'done.noMatchFileTitle', 'done.okTitle', 'done.failedTitle']);
    expect([statusTitle('match', 'xtream'), statusTitle('no_match', null)]).toEqual(['done.matchTitle', 'done.noMatchTitle']);
    expect(t('en', 'done.matchFileTitle')).toBe('File confirmed');
  });

  it('titles a link’s result: "TV added" for the join, the failure’s title for the rest (RELAY step 73b2a)', () => {
    expect(['joined', 'unknown_code', 'full', 'elsewhere', 'join_failed'].map((status) => statusTitle(status as Parameters<typeof statusTitle>[0]))).toEqual([
      'done.joinedTitle',
      'done.failedTitle',
      'done.failedTitle',
      'done.failedTitle',
      'done.failedTitle',
    ]);
    expect(t('en', 'done.joinedTitle')).toBe('TV added');
    expect(t('en', statusKey('unknown_code', 'xtream'))).toBe('No TVs use this Lablo code. Check it against the one on your other TV.');
    expect(t('en', 'field.labloCode', { n: 26 })).toBe(`A Lablo code has ${FSI}26${PDI} letters and numbers. Check it against the one on your TV.`);
  });
});

describe('the language', () => {
  it.each([
    [null, null],
    ['', null],
    ['ar', 'ar'],
    ['ar-SA,ar;q=0.9,en;q=0.8', 'ar'],
    ['en-US,en;q=0.9', 'en'],
    // French and Spanish since step 84e2.
    ['fr-FR,fr;q=0.9,ar;q=0.8,en;q=0.7', 'fr'],
    ['fr-CA', 'fr'],
    ['es-US,es;q=0.9,en;q=0.8', 'es'],
    ['es-419', 'es'],
    ['de-DE, es;q=0.5, ar;q=0.6', 'ar'],
    ['de, fr;q=0.4, es;q=0.6', 'es'],
    ['fr, en;q=0.5, ar;q=0.6', 'fr'],
    ['en;q=0.5, ar;q=0.5', 'en'],
    ['ar;q=0, en;q=0.1', 'en'],
    ['ar;q=0', null],
    // A tag without a weight weighs 1.
    ['en, ar;q=0.9', 'en'],
    ['ar-SA, en;q=0.99', 'ar'],
    ['en;q=0.1, ar;q=1.0', 'ar'],
    ['ar;q=oops, en;q=0.1', 'en'],
    ['AR-ae', 'ar'],
    ['de, it', null],
    ['*', null],
    ['arabic', null],
    ['french, esp', null],
  ])('Accept-Language %j gives %j', (header, lang) => {
    expect(fromAcceptLanguage(header)).toBe(lang);
  });

  it('takes ?lang first, then Accept-Language, then English', () => {
    expect(pickLang('ar', 'en')).toBe('ar');
    expect(pickLang(['en', 'ar'], 'ar')).toBe('en');
    expect(pickLang('fr', 'ar')).toBe('fr');
    expect(pickLang('es', 'fr')).toBe('es');
    expect(pickLang('de', 'es-MX')).toBe('es');
    expect(pickLang('FR', 'ar')).toBe('ar');
    expect(pickLang(undefined, 'ar-EG')).toBe('ar');
    expect(pickLang(undefined, null)).toBe('en');
    expect(pickLang([], 'de')).toBe('en');
  });

  it('knows its four languages, their directions, names and locales (step 84e2)', () => {
    expect(LANGS).toEqual(['en', 'ar', 'fr', 'es']);
    // The app's languages: the TV's helper list and the TV's pageLang (pinned to the same list there).
    expect([...LANGS].sort()).toEqual([...RELAY_APP_LANGS].sort());
    expect([isLang('en'), isLang('ar'), isLang('fr'), isLang('es'), isLang('de'), isLang('FR'), isLang(undefined)]).toEqual([true, true, true, true, false, false, false]);
    expect(LANGS.map(dirOf)).toEqual(['ltr', 'rtl', 'ltr', 'ltr']);
    expect(LANG_NAMES).toEqual({ en: 'English', ar: 'العربية', fr: 'Français', es: 'Español' });
    expect(LOCALES).toEqual({ en: 'en', ar: 'ar-u-nu-latn', fr: 'fr-CA', es: 'es-US' });
    expect(LANGS.map((lang) => otherLangs(lang).join(' '))).toEqual(['ar fr es', 'en fr es', 'en ar es', 'en ar fr']);
  });
});

describe('the phone page’s headers', () => {
  const ACCOUNT = '0123456789abcdef0123456789abcdef';
  const R2_ORIGIN = `https://${ACCOUNT}.r2.cloudflarestorage.com`;
  const policy = (connect: string): string[] => [
    "default-src 'self'",
    connect,
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ];
  const headersOf = (source: string, csp: string) => ({
    source,
    headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
    ],
  });
  // The remote page `/r` (step 77d2) has its own policy, with the build's relay (remote-origin.test.ts).
  // The buy page `/buy` (step 78w3) and the landing page `/` (step 83a) talk to their own origin only, whatever the build's R2.
  const headersWith = (csp: string) => [
    ...['/p', '/terms', '/privacy'].map((source) => headersOf(source, csp)),
    headersOf('/buy', phoneCsp(null)),
    headersOf('/r', relayCsp('ws://127.0.0.1:8790')),
    headersOf('/h', helperCsp('http://127.0.0.1:8790')),
    headersOf('/', phoneCsp(null)),
    // The email updates' link pages (step 83c2), as the landing page.
    headersOf('/subscribe/confirm', phoneCsp(null)),
    headersOf('/subscribe/stop', phoneCsp(null)),
    // A buyer's stop page (step 87a2), as the landing page.
    headersOf('/remind/stop', phoneCsp(null)),
    // "Lost your code?"'s two pages (step 87e2), as the landing page.
    headersOf('/buy/lost', phoneCsp(null)),
    headersOf('/buy/lost/new', phoneCsp(null)),
  ];

  it('hold the page to its own origin, and to R2’s for the file’s PUT once the build knows the account', () => {
    expect(phoneCsp(null).split('; ')).toEqual(policy("connect-src 'self'"));
    expect(phoneCsp(R2_ORIGIN).split('; ')).toEqual(policy(`connect-src 'self' ${R2_ORIGIN}`));
  });

  it('read R2’s origin from the build’s R2_ACCOUNT_ID, with the services’ own check', () => {
    expect(buildR2Origin({})).toBeNull();
    expect(buildR2Origin({ R2_ACCOUNT_ID: '' })).toBeNull();
    expect(buildR2Origin({ R2_ACCOUNT_ID: ACCOUNT })).toBe(R2_ORIGIN);
    expect(buildR2Origin({ R2_ACCOUNT_ID: ACCOUNT, VERCEL: '1' })).toBe(R2_ORIGIN);
    // An empty VERCEL is not Vercel.
    expect(buildR2Origin({ VERCEL: '' })).toBeNull();
    for (const id of ['0123456789ABCDEF0123456789ABCDEF', `${ACCOUNT}0`, ACCOUNT.slice(1), 'example.com', `${ACCOUNT}.evil.example`]) {
      expect(() => buildR2Origin({ R2_ACCOUNT_ID: id })).toThrow(new Error('R2_ACCOUNT_ID is not a Cloudflare account ID (32 hex characters)'));
    }
  });

  it('refuse a Vercel build without R2_ACCOUNT_ID: every file upload would be blocked', () => {
    for (const env of [{ VERCEL: '1' }, { VERCEL: '1', R2_ACCOUNT_ID: '' }]) {
      expect(() => buildR2Origin(env)).toThrow(new Error("on Vercel the build needs R2_ACCOUNT_ID (the phone page's connect-src; RELAY step 34)"));
      expect(() => pageHeaders(true, env)).toThrow('on Vercel the build needs R2_ACCOUNT_ID');
    }
  });

  it('go on the phone page, the legal pages, the buy page and the landing page in a production build only', () => {
    expect(pageHeaders(true, {})).toEqual(headersWith(phoneCsp(null)));
    expect(pageHeaders(true, { R2_ACCOUNT_ID: ACCOUNT })).toEqual(headersWith(phoneCsp(R2_ORIGIN)));
    // The buy page's and the landing page's policies name no R2 origin.
    expect(JSON.stringify(pageHeaders(true, { R2_ACCOUNT_ID: ACCOUNT }).find((h) => h.source === '/buy'))).not.toContain(ACCOUNT);
    expect(JSON.stringify(pageHeaders(true, { R2_ACCOUNT_ID: ACCOUNT }).find((h) => h.source === '/'))).not.toContain(ACCOUNT);
    for (const source of ['/subscribe/confirm', '/subscribe/stop', '/remind/stop', '/buy/lost', '/buy/lost/new']) {
      expect(JSON.stringify(pageHeaders(true, { R2_ACCOUNT_ID: ACCOUNT }).find((h) => h.source === source))).not.toContain(ACCOUNT);
    }
    // `next dev` gets none, and reads nothing.
    expect(pageHeaders(false, { R2_ACCOUNT_ID: 'not an id', VERCEL: '1' })).toEqual([]);
  });

  it('come from the build’s own env in the config', async () => {
    const env = process.env as Record<string, string | undefined>;
    const before = { NODE_ENV: env.NODE_ENV, R2_ACCOUNT_ID: env.R2_ACCOUNT_ID, VERCEL: env.VERCEL, LABLO_RELAY_ORIGIN: env.LABLO_RELAY_ORIGIN };
    const restore = () => {
      for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete env[name];
        else env[name] = value;
      }
    };
    try {
      delete env.R2_ACCOUNT_ID;
      delete env.VERCEL;
      delete env.LABLO_RELAY_ORIGIN;
      // None under Vitest (NODE_ENV=test), the policy under NODE_ENV=production.
      expect(await config.headers!()).toEqual([]);
      env.NODE_ENV = 'production';
      expect(await config.headers!()).toEqual(headersWith(phoneCsp(null)));
      env.R2_ACCOUNT_ID = ACCOUNT;
      expect(await config.headers!()).toEqual(headersWith(phoneCsp(R2_ORIGIN)));
      delete env.R2_ACCOUNT_ID;
      env.VERCEL = '1';
      await expect(config.headers!()).rejects.toThrow('on Vercel the build needs R2_ACCOUNT_ID');
    } finally {
      restore();
    }
  });
});
