/**
 * The support report's reply templates (RELAY step 94b3; docs/design/admin-panel.md "### 2. Find
 * and support desk"): a reply to the person who sent the report, in each language the TV offers,
 * filled in with what the report shows. Pure, so the report page and its unit tests share it.
 *
 * A reply names only what the report holds: its code, the app's version, the TV's maker and model,
 * and counts. Never a source's or channel's name (the report has none). Counts are written as
 * "label: number", so no language needs plural forms.
 */
import type { DiagLocale, DiagReport } from '@lablo/protocol';
import { DIAG_LOCALES } from '@lablo/protocol';

/** How many minutes the TV's clock may be off before a reply asks for automatic time. */
export const CLOCK_OFF_MIN = 5;

/** What a reply says, read from a report. */
export interface ReplyFacts {
  readonly code: string;
  readonly version: string;
  /** The TV's maker and model ("LG OLED55A1PVA"). */
  readonly tv: string;
  readonly sources: number;
  /** Sources that came back from a backup without their login or link. */
  readonly needLogin: number;
  /** Each failing guide's error, once: its code and its HTTP status. */
  readonly guideFailures: readonly string[];
  readonly plays: number;
  readonly failedPlays: number;
  /** Stalls that didn't recover. */
  readonly lostStalls: number;
  readonly crashes: number;
  /** How far the TV's clock was from the server's when it sent the report, in whole minutes. */
  readonly clockOffMin: number;
}

const MAKERS: Readonly<Record<string, string>> = { tizen: 'Samsung', webos: 'LG', android: 'Android' };

/** The facts a reply uses, from the report's row and its sections. */
export function replyFacts(row: { readonly code: string; readonly platform: string; readonly appVersion: string; readonly createdAt: Date }, report: DiagReport): ReplyFacts {
  const plays = report.events.filter((event) => event.kind === 'play_result');
  const failures: string[] = [];
  for (const guide of report.guides) {
    if (guide.failure === null) continue;
    const text = guide.failure.status === null ? guide.failure.code : `${guide.failure.code} ${guide.failure.status}`;
    if (!failures.includes(text)) failures.push(text);
  }
  return {
    code: row.code,
    version: row.appVersion,
    tv: `${MAKERS[row.platform] ?? row.platform} ${report.model}`,
    sources: report.sources.length,
    needLogin: report.sources.filter((source) => source.needs !== null).length,
    guideFailures: failures,
    plays: plays.length,
    failedPlays: plays.filter((event) => event.error !== null).length,
    lostStalls: report.events.filter((event) => event.kind === 'stall' && !event.recovered).length,
    crashes: report.events.filter((event) => event.kind === 'crash').length,
    clockOffMin: Math.round(Math.abs(report.at - row.createdAt.getTime()) / 60_000),
  };
}

/** One language's reply: the greeting, the report's line, each finding, then how to send another. */
interface Template {
  readonly hello: string;
  readonly thanks: (facts: ReplyFacts) => string;
  readonly noSources: string;
  readonly needLogin: (count: number) => string;
  readonly guide: (failures: readonly string[]) => string;
  readonly plays: (failed: number, plays: number) => string;
  readonly stalls: (count: number) => string;
  readonly crashes: (count: number) => string;
  readonly clock: (minutes: number) => string;
  readonly nothing: string;
  readonly again: string;
  readonly sign: string;
}

// The TV's own words for its screens (apps/tv/src/i18n: settings.sources, settings.report), so the reply names what the person sees.
const TEMPLATES: Readonly<Record<DiagLocale, Template>> = {
  en: {
    hello: 'Hello,',
    thanks: (facts) => `Thank you for sending the report from your TV (support code ${facts.code}). It shows Lablo ${facts.version} on your ${facts.tv}.`,
    noSources: 'No source has been added on this TV yet. Add your provider’s playlist or Xtream login in Settings › Sources.',
    needLogin: (count) => `Sources that came back from a backup without their login or link: ${count}. Give them again in Settings › Sources.`,
    guide: (failures) => `The programme guide could not be loaded (${failures.join(', ')}). Please check the guide’s link with your provider.`,
    plays: (failed, plays) => `Recent plays that failed: ${failed} of ${plays}. Lablo plays the streams your provider sends; if a channel fails on every device, please ask your provider about it.`,
    stalls: (count) => `Streams that stopped and did not recover: ${count}. This usually comes from the connection or the provider’s server; a wired connection can help.`,
    crashes: (count) => `Times the app stopped unexpectedly: ${count}. The report tells us where; thank you, it helps us find the cause.`,
    clock: (minutes) => `Your TV’s clock is off by ${minutes} min. Please set the date and time to automatic in the TV’s settings: the guide and catch-up rely on it.`,
    nothing: 'The report shows nothing wrong on the TV’s side. Please tell us what you see on the screen and when, and we will look further.',
    again: 'If it happens again, send a new report from Settings › Send a report to support, and reply with its code.',
    sign: 'Lablo support',
  },
  ar: {
    hello: 'مرحبًا،',
    thanks: (facts) => `شكرًا لإرسال التقرير من التلفاز (رمز الدعم ${facts.code}). يظهر فيه الإصدار ${facts.version} من Lablo على تلفاز ${facts.tv}.`,
    noSources: 'لم يُضَف أي مصدر على هذا التلفاز بعد. أضف قائمة التشغيل أو بيانات دخول Xtream من مزوّدك في الإعدادات › المصادر.',
    needLogin: (count) => `مصادر عادت من نسخة احتياطية بلا بيانات الدخول أو الرابط: ${count}. أدخلها مجددًا من الإعدادات › المصادر.`,
    guide: (failures) => `تعذّر تحميل دليل البرامج (${failures.join('، ')}). يُرجى التحقق من رابط الدليل مع مزوّدك.`,
    plays: (failed, plays) => `محاولات تشغيل فشلت مؤخرًا: ${failed} من ${plays}. يشغّل Lablo البث الذي يرسله مزوّدك؛ إن فشلت قناة على كل الأجهزة فيُرجى سؤال مزوّدك عنها.`,
    stalls: (count) => `بث توقّف ولم يُستأنف: ${count}. يعود ذلك عادةً إلى الاتصال أو إلى خادم المزوّد، وقد يساعد الاتصال السلكي.`,
    crashes: (count) => `مرات توقّف فيها التطبيق فجأة: ${count}. يبيّن لنا التقرير أين حدث ذلك، وشكرًا لك: فهو يساعدنا على معرفة السبب.`,
    clock: (minutes) => `ساعة التلفاز مختلفة عن الوقت الصحيح (الفرق بالدقائق: ${minutes}). يُرجى ضبط التاريخ والوقت على الوضع التلقائي من إعدادات التلفاز، فدليل البرامج والبرامج السابقة يعتمدان عليها.`,
    nothing: 'لا يُظهر التقرير أي خلل من جهة التلفاز. أخبرنا بما تراه على الشاشة ومتى، وسنبحث في الأمر أكثر.',
    again: 'إن تكرّر الأمر، أرسل تقريرًا جديدًا من الإعدادات › إرسال تقرير إلى الدعم، ثم أرسل لنا رمزه في ردّك.',
    sign: 'فريق دعم Lablo',
  },
  fr: {
    hello: 'Bonjour,',
    thanks: (facts) => `Merci d’avoir envoyé le rapport de votre télé (code de soutien ${facts.code}). Il montre Lablo ${facts.version} sur une télé ${facts.tv}.`,
    noSources: 'Aucune source n’a encore été ajoutée sur cette télé. Ajoutez la liste de lecture ou l’identifiant Xtream de votre fournisseur dans Paramètres › Sources.',
    needLogin: (count) => `Sources revenues d’une sauvegarde sans leur identifiant ou leur lien : ${count}. Entrez-les de nouveau dans Paramètres › Sources.`,
    guide: (failures) => `Le guide des programmes n’a pas pu être chargé (${failures.join(', ')}). Vérifiez le lien du guide auprès de votre fournisseur.`,
    plays: (failed, plays) => `Lectures échouées récemment : ${failed} sur ${plays}. Lablo lit les flux que votre fournisseur envoie ; si une chaîne échoue sur tous les appareils, demandez-lui ce qu’il en est.`,
    stalls: (count) => `Flux arrêtés sans reprise : ${count}. Cela vient en général de la connexion ou du serveur du fournisseur ; une connexion filaire peut aider.`,
    crashes: (count) => `Arrêts inattendus de l’application : ${count}. Le rapport nous indique où : merci, il nous aide à trouver la cause.`,
    clock: (minutes) => `L’horloge de votre télé est décalée de ${minutes} min. Réglez la date et l’heure en automatique dans les paramètres de la télé : le guide et le replay s’en servent.`,
    nothing: 'Le rapport ne montre aucun problème du côté de la télé. Dites-nous ce que vous voyez à l’écran et à quel moment, et nous chercherons plus loin.',
    again: 'Si cela se reproduit, envoyez un nouveau rapport depuis Paramètres › Envoyer un rapport au soutien, et répondez-nous avec son code.',
    sign: 'Le soutien Lablo',
  },
  es: {
    hello: 'Hola:',
    thanks: (facts) => `Gracias por enviar el informe desde su televisor (código de soporte ${facts.code}). Muestra Lablo ${facts.version} en un televisor ${facts.tv}.`,
    noSources: 'Todavía no se ha añadido ninguna fuente en este televisor. Añada la lista o el acceso Xtream de su proveedor en Configuración › Fuentes.',
    needLogin: (count) => `Fuentes recuperadas de una copia de seguridad sin sus credenciales o su enlace: ${count}. Vuelva a escribirlas en Configuración › Fuentes.`,
    guide: (failures) => `No se pudo cargar la guía de programación (${failures.join(', ')}). Compruebe el enlace de la guía con su proveedor.`,
    plays: (failed, plays) => `Reproducciones fallidas recientes: ${failed} de ${plays}. Lablo reproduce lo que envía su proveedor; si un canal falla en todos los dispositivos, consúltelo con su proveedor.`,
    stalls: (count) => `Emisiones detenidas que no se recuperaron: ${count}. Suele deberse a la conexión o al servidor del proveedor; una conexión por cable puede ayudar.`,
    crashes: (count) => `Cierres inesperados de la aplicación: ${count}. El informe nos indica dónde; gracias, nos ayuda a encontrar la causa.`,
    clock: (minutes) => `El reloj de su televisor tiene un desfase de ${minutes} min. Ponga la fecha y la hora en automático en los ajustes del televisor: la guía y la televisión a la carta dependen de ello.`,
    nothing: 'El informe no muestra ningún problema en el televisor. Cuéntenos qué ve en la pantalla y cuándo, y seguiremos investigando.',
    again: 'Si vuelve a ocurrir, envíe un nuevo informe desde Configuración › Enviar un informe a soporte y responda con su código.',
    sign: 'Soporte de Lablo',
  },
};

/** The reply in `lang`: one paragraph per finding the report shows, or one that it shows none. */
export function replyText(lang: DiagLocale, facts: ReplyFacts): string {
  const t = TEMPLATES[lang];
  const found: string[] = [];
  if (facts.sources === 0) found.push(t.noSources);
  if (facts.needLogin > 0) found.push(t.needLogin(facts.needLogin));
  if (facts.guideFailures.length > 0) found.push(t.guide(facts.guideFailures));
  if (facts.failedPlays > 0) found.push(t.plays(facts.failedPlays, facts.plays));
  if (facts.lostStalls > 0) found.push(t.stalls(facts.lostStalls));
  if (facts.crashes > 0) found.push(t.crashes(facts.crashes));
  if (facts.clockOffMin > CLOCK_OFF_MIN) found.push(t.clock(facts.clockOffMin));
  if (found.length === 0) found.push(t.nothing);
  return [t.hello, t.thanks(facts), ...found, t.again, t.sign].join('\n\n');
}

/** The page's languages in order: the TV's own first, then the rest as the TV lists them. */
export function replyLanguages(tvLocale: DiagLocale): DiagLocale[] {
  return [tvLocale, ...DIAG_LOCALES.filter((lang) => lang !== tvLocale)];
}

/** Each language's writing direction, for the reply's box. */
export const REPLY_DIRECTION: Readonly<Record<DiagLocale, 'ltr' | 'rtl'>> = { en: 'ltr', ar: 'rtl', fr: 'ltr', es: 'ltr' };
