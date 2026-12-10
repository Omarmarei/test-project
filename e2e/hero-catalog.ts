import type { Catalog, LiveChannel } from '../apps/mock-provider/src/config';

/**
 * The website hero's demo catalog (RELAY step 89c, docs/design/site-redesign.md "The app on a
 * TV"): one Xtream panel per language with 12 channels in five groups, named for what they show
 * ("Your news channel"), never a brand, invented or real, and an evening's guide. hero-shots.spec.ts
 * captures the live screen from it at 8:47 PM; test/hero-catalog.test.ts holds the names to their form.
 */
export const HERO_LANGS = ['en', 'ar', 'fr', 'es'] as const;
export type HeroLang = (typeof HERO_LANGS)[number];

/** The TV app's locale for each language: the store shots' (docs/store/screenshots.md, rule 3). */
export const HERO_LOCALES: Readonly<Record<HeroLang, string>> = { en: 'en-US', ar: 'ar-SA', fr: 'fr-CA', es: 'es-US' };

/** The words a channel's name starts with in each language ("Your …"), so no name reads as a brand. */
export const HERO_NAME_STARTS: Readonly<Record<HeroLang, readonly string[]>> = {
  en: ['Your '],
  ar: ['قناتك', 'قناة '],
  fr: ['Votre chaîne'],
  es: ['Tu canal'],
};

/** The groups, in the panel's order. */
const GROUPS: Readonly<Record<HeroLang, readonly string[]>> = {
  en: ['News', 'Sports', 'Kids', 'Movies', 'Music'],
  ar: ['أخبار', 'رياضة', 'أطفال', 'أفلام', 'موسيقى'],
  fr: ['Infos', 'Sports', 'Jeunesse', 'Films', 'Musique'],
  es: ['Noticias', 'Deportes', 'Infantil', 'Cine', 'Música'],
};

/** A programme's place in the evening: minutes after 20:00, on the capture's day. */
interface Slot {
  readonly start: number;
  readonly end: number;
}

interface HeroChannel {
  /** Index into `GROUPS`. */
  readonly group: number;
  readonly names: Readonly<Record<HeroLang, string>>;
  /** Days of catch-up (the row's "Catch-up" chip), or 0. */
  readonly archiveDays: number;
  /** On at 8:47 PM, and what comes next. */
  readonly now: Slot & { readonly titles: Readonly<Record<HeroLang, string>> };
  readonly next: Slot & { readonly titles: Readonly<Record<HeroLang, string>> };
}

const CHANNELS: readonly HeroChannel[] = [
  {
    group: 0,
    names: { en: 'Your news channel', ar: 'قناتك الإخبارية', fr: 'Votre chaîne info', es: 'Tu canal de noticias' },
    archiveDays: 3,
    now: { start: 0, end: 60, titles: { en: 'Evening news', ar: 'نشرة المساء', fr: 'Le journal du soir', es: 'Noticias de la noche' } },
    next: { start: 60, end: 75, titles: { en: 'Weather', ar: 'الطقس', fr: 'La météo', es: 'El tiempo' } },
  },
  {
    group: 0,
    names: { en: 'Your world news channel', ar: 'قناتك للأخبار العالمية', fr: 'Votre chaîne info monde', es: 'Tu canal de noticias del mundo' },
    archiveDays: 0,
    now: { start: 30, end: 60, titles: { en: 'The world today', ar: 'العالم اليوم', fr: 'Le monde ce soir', es: 'El mundo hoy' } },
    next: { start: 60, end: 90, titles: { en: 'Headlines', ar: 'العناوين', fr: 'Les titres', es: 'Titulares' } },
  },
  {
    group: 0,
    names: { en: 'Your business channel', ar: 'قناتك الاقتصادية', fr: 'Votre chaîne économie', es: 'Tu canal de economía' },
    archiveDays: 0,
    now: { start: 30, end: 60, titles: { en: 'Markets', ar: 'الأسواق', fr: 'Les marchés', es: 'Mercados' } },
    next: { start: 60, end: 120, titles: { en: 'Business week', ar: 'أسبوع الأعمال', fr: 'La semaine économique', es: 'La semana económica' } },
  },
  {
    group: 1,
    names: { en: 'Your sports channel HD', ar: 'قناتك الرياضية HD', fr: 'Votre chaîne sport HD', es: 'Tu canal de deportes HD' },
    archiveDays: 3,
    now: { start: 30, end: 150, titles: { en: 'Football: live', ar: 'كرة القدم: مباشر', fr: 'Football : en direct', es: 'Fútbol: en vivo' } },
    next: { start: 150, end: 180, titles: { en: 'Highlights', ar: 'الملخص', fr: 'Les temps forts', es: 'Resumen' } },
  },
  {
    group: 1,
    names: { en: 'Your sports news channel', ar: 'قناتك للأخبار الرياضية', fr: 'Votre chaîne info sport', es: 'Tu canal de noticias deportivas' },
    archiveDays: 0,
    now: { start: 30, end: 60, titles: { en: 'Sports desk', ar: 'المجلة الرياضية', fr: 'Le mag des sports', es: 'Mesa deportiva' } },
    next: { start: 60, end: 90, titles: { en: 'Results', ar: 'النتائج', fr: 'Les résultats', es: 'Resultados' } },
  },
  {
    group: 2,
    names: { en: 'Your kids channel', ar: 'قناة أطفالك', fr: 'Votre chaîne jeunesse', es: 'Tu canal infantil' },
    archiveDays: 0,
    now: { start: 30, end: 60, titles: { en: 'Cartoon hour', ar: 'ساعة الكرتون', fr: 'L’heure des dessins animés', es: 'La hora de los dibujos' } },
    next: { start: 60, end: 90, titles: { en: 'Story time', ar: 'وقت الحكاية', fr: 'L’heure du conte', es: 'La hora del cuento' } },
  },
  {
    group: 2,
    names: { en: 'Your cartoon channel', ar: 'قناتك للرسوم المتحركة', fr: 'Votre chaîne dessins animés', es: 'Tu canal de dibujos animados' },
    archiveDays: 0,
    now: { start: 15, end: 60, titles: { en: 'Animal friends', ar: 'أصدقاء الحيوانات', fr: 'Les amis des animaux', es: 'Amigos animales' } },
    next: { start: 60, end: 90, titles: { en: 'Bedtime songs', ar: 'أغاني النوم', fr: 'Les chansons du soir', es: 'Canciones para dormir' } },
  },
  {
    group: 3,
    names: { en: 'Your movie channel', ar: 'قناة أفلامك', fr: 'Votre chaîne cinéma', es: 'Tu canal de cine' },
    archiveDays: 3,
    now: { start: -15, end: 100, titles: { en: 'Tonight’s film', ar: 'فيلم الليلة', fr: 'Le film du soir', es: 'La película de la noche' } },
    next: { start: 100, end: 220, titles: { en: 'Late film', ar: 'فيلم السهرة', fr: 'Le film de minuit', es: 'Película de medianoche' } },
  },
  {
    group: 3,
    names: { en: 'Your documentary channel', ar: 'قناتك الوثائقية', fr: 'Votre chaîne documentaire', es: 'Tu canal de documentales' },
    archiveDays: 0,
    now: { start: 0, end: 60, titles: { en: 'Oceans', ar: 'المحيطات', fr: 'Les océans', es: 'Océanos' } },
    next: { start: 60, end: 120, titles: { en: 'Deserts', ar: 'الصحارى', fr: 'Les déserts', es: 'Desiertos' } },
  },
  {
    group: 3,
    names: { en: 'Your series channel', ar: 'قناة مسلسلاتك', fr: 'Votre chaîne séries', es: 'Tu canal de series' },
    archiveDays: 0,
    now: { start: 0, end: 60, titles: { en: 'Family drama', ar: 'دراما عائلية', fr: 'Drame familial', es: 'Drama familiar' } },
    next: { start: 60, end: 90, titles: { en: 'Comedy night', ar: 'سهرة كوميدية', fr: 'Soirée comédie', es: 'Noche de comedia' } },
  },
  {
    group: 4,
    names: { en: 'Your music channel', ar: 'قناتك الموسيقية', fr: 'Votre chaîne musique', es: 'Tu canal de música' },
    archiveDays: 0,
    now: { start: 15, end: 60, titles: { en: 'Top 20', ar: 'أفضل 20', fr: 'Le top 20', es: 'Top 20' } },
    next: { start: 60, end: 120, titles: { en: 'Live session', ar: 'جلسة حية', fr: 'Session live', es: 'Sesión en vivo' } },
  },
  {
    group: 4,
    names: { en: 'Your concert channel', ar: 'قناتك للحفلات', fr: 'Votre chaîne concerts', es: 'Tu canal de conciertos' },
    archiveDays: 0,
    now: { start: 0, end: 120, titles: { en: 'Evening concert', ar: 'حفلة المساء', fr: 'Le concert du soir', es: 'Concierto de la tarde' } },
    next: { start: 120, end: 180, titles: { en: 'Night jazz', ar: 'جاز الليل', fr: 'Jazz de nuit', es: 'Jazz nocturno' } },
  },
];

/** The capture's time: 8:47 PM UTC on `day` (any time that day, ms); the spec runs the browser in UTC. */
export function heroTime(day: number): number {
  const d = new Date(day);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 20, 47);
}

/** A channel as the live screen should draw it: name, catch-up, and the titles on now and next. */
export interface HeroRow {
  readonly num: number;
  readonly name: string;
  readonly catchup: boolean;
  readonly now: string;
  readonly next: string;
}

/** The channels in the order "All channels" lists them (the groups', as the panel gives them). */
export function heroRows(lang: HeroLang): HeroRow[] {
  return GROUPS[lang].flatMap((_g, group) =>
    CHANNELS.map((ch, i) => ({ ch, num: i + 1 }))
      .filter(({ ch }) => ch.group === group)
      .map(({ ch, num }) => ({ num, name: ch.names[lang], catchup: ch.archiveDays > 0, now: ch.now.titles[lang], next: ch.next.titles[lang] })),
  );
}

/** The groups' names in `lang`, in order. */
export function heroGroups(lang: HeroLang): readonly string[] {
  return GROUPS[lang];
}

/** The mock panel's catalog in `lang`: live channels only. */
export function heroCatalog(lang: HeroLang): Catalog {
  const live: LiveChannel[] = CHANNELS.map((ch, i) => ({
    id: 9001 + i,
    num: i + 1,
    name: ch.names[lang],
    categoryId: 1 + ch.group,
    epgId: `hero${String(i + 1)}.demo`,
    xmltvId: null,
    logo: false,
    archiveDays: ch.archiveDays,
    catchup: null,
    radio: false,
    adult: false,
    addedDaysAgo: 1,
    media: 'bars',
  }));
  return {
    liveCategories: GROUPS[lang].map((name, i) => ({ id: 1 + i, name, parentId: 0 })),
    vodCategories: [],
    seriesCategories: [],
    live,
    movies: [],
    series: [],
  };
}

function xml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** XMLTV's `YYYYMMDDHHMMSS +0000`. */
function stamp(ms: number): string {
  return `${new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14)} +0000`;
}

/**
 * The panel's guide for the evening of `at` (from `heroTime`): each channel's programme on now and
 * the next, plus one before and one after so the evening has no gap. Those two take the now and
 * next titles again and never show at 8:47 PM.
 */
export function heroXmltv(lang: HeroLang, at: number): string {
  const eight = at - 47 * 60_000;
  const minute = (m: number): number => eight + m * 60_000;
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<tv generator-info-name="lablo-hero">'];
  CHANNELS.forEach((ch, i) => out.push(`  <channel id="hero${String(i + 1)}.demo"><display-name>${xml(ch.names[lang])}</display-name></channel>`));
  CHANNELS.forEach((ch, i) => {
    const id = `hero${String(i + 1)}.demo`;
    const programmes: [number, number, string][] = [
      [ch.now.start - 180, ch.now.start, ch.next.titles[lang]],
      [ch.now.start, ch.now.end, ch.now.titles[lang]],
      [ch.next.start, ch.next.end, ch.next.titles[lang]],
      [ch.next.end, ch.next.end + 180, ch.now.titles[lang]],
    ];
    for (const [start, stop, title] of programmes) {
      out.push(`  <programme start="${stamp(minute(start))}" stop="${stamp(minute(stop))}" channel="${id}"><title lang="${lang}">${xml(title)}</title></programme>`);
    }
  });
  out.push('</tv>', '');
  return out.join('\n');
}
