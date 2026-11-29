import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * No team, league or broadcaster names in the app, the tests or the store copy (RELAY step 68f,
 * PLAN-2 §6.7: "No names or logos ship with the app"). Lablo plays what the user's own provider
 * sends; its texts, sample channels, fixtures and store pages never name a rights holder. Sample
 * names are invented in the fixtures' style (Lablo, Lumen, Cedar, Falcon; الواحة, الصقر).
 *
 * - **The list** below is a guard, not a census: add a name when one comes up. Left out on
 *   purpose, because the app uses them as words or places: Arabic الهلال (the crescent, step 69),
 *   النصر, الاتحاد, الأهلي and الجزيرة alone (the fixtures' "island"), شاهد ("watch"), العربية (the
 *   language), الرجاء, الكأس; city names alone (Madrid, Barcelona, Manchester, Liverpool, Al Ain:
 *   step 69c's cities); Serie A (Spanish "serie a", step 84); nicknames that are English words
 *   (Heat, Magic, Kings); streaming services that are not broadcasters (`speed-test.ts` cites
 *   Netflix's and YouTube's help pages for its thresholds).
 * - **Matching** (`namesIn`): case and accents ignored; Arabic letter forms folded (أ إ آ to ا,
 *   ة to ه, ى to ي, no tashkeel or tatweel); a Latin name's words may be joined by nothing, a
 *   space, `-`, `_` or `.` (`beINSports`, `Al-Jazeera`), an Arabic name's by at least one of them;
 *   no letter or digit before a name (an Arabic و ب ف ك prefix allowed), no letter after it (a
 *   digit may follow: `MBC1`).
 * - **The scan:** every tracked text file of the app, its packages, tools, tests, platforms, CI
 *   and store copy, and the root's config files and README, their paths included; this file is
 *   left out (it holds the list). The plans, ADRs, research and runbooks discuss the market and
 *   are not scanned.
 */

/** Broadcasters and pay-TV platforms. */
const BROADCASTERS: readonly string[] = [
  'bein',
  'bein sports',
  'mbc',
  'rotana',
  'osn',
  'shahid',
  'starzplay',
  'jazeera',
  'arabiya',
  'alkass',
  'lbci',
  'ssc',
  'abu dhabi sports',
  'ad sports',
  'dubai sports',
  'ksa sports',
  'on time sports',
  'sky news',
  'sky sports',
  'bbc',
  'cnn',
  'france 24',
  'euronews',
  'espn',
  'tsn',
  'sportsnet',
  'fox sports',
  'fox news',
  'nbc',
  'cbs',
  'hbo',
  'dazn',
  'bt sport',
  'tnt sports',
  'canal+',
  'movistar',
  'eurosport',
  'rmc sport',
  'بي إن سبورت',
  'بي إن سبورتس',
  'إم بي سي',
  'روتانا',
  'أو إس إن',
  'ستارزبلاي',
  'سكاي نيوز',
  'قناة الجزيرة',
  'الجزيرة الرياضية',
  'الجزيرة الإخبارية',
  'الجزيرة الوثائقية',
  'الجزيرة مباشر',
  'الجزيرة للأطفال',
  'قناة العربية',
  'أبوظبي الرياضية',
  'دبي الرياضية',
  'السعودية الرياضية',
];

/** Leagues and competitions. */
const LEAGUES: readonly string[] = [
  'premier league',
  'la liga',
  'bundesliga',
  'ligue 1',
  'eredivisie',
  'champions league',
  'europa league',
  'conference league',
  'saudi pro league',
  'roshn',
  'uefa',
  'fifa',
  'world cup',
  'copa del rey',
  'copa america',
  'afcon',
  'nfl',
  'nba',
  'wnba',
  'nhl',
  'mlb',
  'mls',
  'super bowl',
  'stanley cup',
  'formula 1',
  'formula one',
  'motogp',
  'nascar',
  'ufc',
  'wwe',
  'ipl',
  'pga tour',
  'wimbledon',
  'الدوري الإنجليزي',
  'الدوري الإسباني',
  'الدوري الإيطالي',
  'الدوري الألماني',
  'الدوري الفرنسي',
  'الدوري السعودي',
  'دوري روشن',
  'دوري أبطال أوروبا',
  'دوري أبطال آسيا',
  'دوري أبطال أفريقيا',
  'كأس العالم',
  'الفيفا',
  'اليويفا',
];

/** Clubs. */
const CLUBS: readonly string[] = [
  'real madrid',
  'atletico madrid',
  'fc barcelona',
  'barca',
  'manchester united',
  'manchester city',
  'man utd',
  'liverpool fc',
  'chelsea fc',
  'arsenal fc',
  'tottenham',
  'bayern munich',
  'bayern munchen',
  'borussia dortmund',
  'juventus',
  'inter milan',
  'ac milan',
  'paris saint germain',
  'psg',
  'al hilal',
  'al nassr',
  'al ittihad',
  'al ahli',
  'al ahly',
  'zamalek',
  'al sadd',
  'al duhail',
  'al wasl',
  'wydad',
  'raja casablanca',
  'esperance de tunis',
  'yankees',
  'red sox',
  'dodgers',
  'blue jays',
  'lakers',
  'celtics',
  'knicks',
  'raptors',
  'maple leafs',
  'canadiens',
  'dallas cowboys',
  'new england patriots',
  'packers',
  'steelers',
  '49ers',
  'ريال مدريد',
  'أتلتيكو مدريد',
  'مانشستر يونايتد',
  'مانشستر سيتي',
  'يوفنتوس',
  'بايرن ميونخ',
  'باريس سان جيرمان',
  'تشيلسي',
  'آرسنال',
  'توتنهام',
  'الزمالك',
  'الأهلي المصري',
  'النادي الأهلي',
  'الهلال السعودي',
  'نادي الهلال',
  'النصر السعودي',
  'نادي النصر',
  'اتحاد جدة',
  'الوداد',
  'الترجي',
];

const NAMES: readonly string[] = [...BROADCASTERS, ...LEAGUES, ...CLUBS];

/**
 * A text as names are matched: compatibility forms plain (`ＭＢＣ`, `ᴴᴰ`), lower case, no accents,
 * no tashkeel or tatweel, Arabic letter forms folded (NFKD splits أ إ آ into ا and a mark).
 */
function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .toLowerCase()
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

const ARABIC = /[\u0600-\u06ff]/;

/** A name's pattern: its folded words, joined as the module comment says. */
function namePattern(name: string): string {
  const joiner = ARABIC.test(name) ? '[\\s\\-_.]+' : '[\\s\\-_.]*';
  return fold(name)
    .split(' ')
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join(joiner);
}

const edges = (pattern: string): string => `(?<![\\p{L}\\p{N}])(?:[وبفك])?(${pattern})(?!\\p{L})`;

/** Longest first, so a name's longer form is the one named. */
const BY_LENGTH = NAMES.slice().sort((a, b) => b.length - a.length);
const ANY = new RegExp(edges(BY_LENGTH.map(namePattern).join('|')), 'gu');
const EACH = BY_LENGTH.map((name) => [name, new RegExp(`^${namePattern(name)}$`, 'u')] as const);

/** The names in `text`, with the line each is on (1-based), in order. */
function namesIn(text: string): { line: number; name: string }[] {
  const folded = fold(text);
  const found: { line: number; name: string }[] = [];
  for (const match of folded.matchAll(ANY)) {
    const hit = match[1]!;
    const name = EACH.find(([, re]) => re.test(hit))?.[0] ?? hit;
    let line = 1;
    for (let i = 0; i < match.index; i++) if (folded.charCodeAt(i) === 10) line++;
    found.push({ line, name });
  }
  return found;
}

const ROOT = path.resolve(import.meta.dirname, '..');
const SELF = 'test/rights-names.test.ts';
const SCANNED_DIR = /^(apps|packages|tools|e2e|test|platforms|config|\.github|docs\/store)\//;
const SCANNED_ROOT = /^(README\.md|[^/]+\.(ts|js|mjs|cjs|json|ya?ml))$/;

/** The tracked files the scan reads. */
function scannedFiles(): string[] {
  const all = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0');
  return all.filter((file) => file !== '' && file !== SELF && file !== 'pnpm-lock.yaml' && (SCANNED_DIR.test(file) || SCANNED_ROOT.test(file)));
}

/** Every name in the files' paths and texts, as "file:line: name"; a binary file (a NUL in it) or one `read` can't give is checked by its path only. */
function hitsIn(files: readonly string[], read: (file: string) => string | null): string[] {
  const hits: string[] = [];
  for (const file of files) {
    for (const { name } of namesIn(file)) hits.push(`${file} (its path): ${name}`);
    const text = read(file);
    if (text === null || text.indexOf('\0') !== -1) continue;
    for (const { line, name } of namesIn(text)) hits.push(`${file}:${line}: ${name}`);
  }
  return hits;
}

/** A tracked file's text (null once deleted from the working tree). */
function readTracked(file: string): string | null {
  try {
    return readFileSync(path.join(ROOT, file), 'utf8');
  } catch {
    return null;
  }
}

describe('names (RELAY step 68f)', () => {
  it('finds broadcasters, leagues and clubs in any case, accents or joining', () => {
    expect(namesIn('AR: MBC 1 HD')).toEqual([{ line: 1, name: 'mbc' }]);
    expect(namesIn('VIP | beIN Sports 1 ᴴᴰ').map((n) => n.name)).toEqual(['bein sports']);
    expect(namesIn('beINSports1 · Al-Jazeera · al_jazeera · mbc1.ae').map((n) => n.name)).toEqual(['bein sports', 'jazeera', 'jazeera', 'mbc']);
    expect(namesIn('Atlético Madrid v Bayern München, Barça').map((n) => n.name)).toEqual(['atletico madrid', 'bayern munchen', 'barca']);
    expect(namesIn('The NBA on TSN\nUEFA Champions League').map((n) => `${n.line} ${n.name}`)).toEqual(['1 nba', '1 tsn', '2 uefa', '2 champions league']);
    expect(namesIn('RealMadrid / PREMIER-LEAGUE / canal+ / 49ers').map((n) => n.name)).toEqual(['real madrid', 'premier league', 'canal+', '49ers']);
    expect(namesIn('ＭＢＣ 1 · 𝐄𝐒𝐏𝐍').map((n) => n.name)).toEqual(['mbc', 'espn']);
  });

  it('folds Arabic letter forms, and takes a one-letter prefix', () => {
    expect(namesIn('قناه الجزيرة').map((n) => n.name)).toEqual(['قناة الجزيرة']);
    expect(namesIn('ام بي سي ١').map((n) => n.name)).toEqual(['إم بي سي']);
    expect(namesIn('بي ان سبورتس').map((n) => n.name)).toEqual(['بي إن سبورتس']);
    expect(namesIn('والزمالك · كاس العالم · دوري أبطال اوروبا').map((n) => n.name)).toEqual(['الزمالك', 'كأس العالم', 'دوري أبطال أوروبا']);
    expect(namesIn('الدَّوري الإِسباني').map((n) => n.name)).toEqual(['الدوري الإسباني']);
    expect(namesIn('الدورى السعودى · روتـانا').map((n) => n.name)).toEqual(['الدوري السعودي', 'روتانا']);
  });

  it('leaves words and places alone', () => {
    for (const text of [
      'being here',
      'xmbc',
      'mbcx',
      '1mbc',
      'Sky Kingdom',
      'Magic Remote',
      'Madrid',
      'Barcelona',
      'Manchester',
      'Netflix',
      'بيان',
      'بي ان',
      'بيان سبورت',
      'الجزيرة',
      'الهلال',
      'شاهد',
      'العربية',
      'الزمالكي',
      'لالزمالك',
    ]) {
      expect(namesIn(text), text).toEqual([]);
    }
  });

  it('keeps every list entry findable on its own', () => {
    for (const name of NAMES) expect(namesIn(` ${name} `).map((n) => n.name), name).toEqual([name]);
  });

  it('checks the paths and texts, a binary or missing file by its path only', () => {
    const texts: Record<string, string> = { 'a/b.ts': 'const x = 1;\nchannel("MBC 1");', 'c.png': '\u0000MBC', 'd/espn.png': '\u0000' };
    const read = (file: string): string | null => texts[file] ?? null;
    expect(hitsIn(['a/b.ts', 'c.png', 'd/espn.png', 'gone/bbc.ts'], read)).toEqual(['a/b.ts:2: mbc', 'd/espn.png (its path): espn', 'gone/bbc.ts (its path): bbc']);
  });

  it('finds none in the app, the tests, the tools or the store copy', () => {
    const files = scannedFiles();
    for (const file of ['apps/tv/src/i18n/en.ts', 'apps/tv/src/i18n/ar.ts', 'packages/protocol/src/legal.ts', 'docs/store/listing-ar.md', 'e2e/home.spec.ts', 'tools/fixtures/src/catalog.ts', 'package.json', 'README.md']) {
      expect(files).toContain(file);
    }
    for (const file of [SELF, 'pnpm-lock.yaml', 'docs/PLAN.md', 'RELAY.md']) expect(files).not.toContain(file);
    expect(hitsIn(files, readTracked)).toEqual([]);
  });
});
