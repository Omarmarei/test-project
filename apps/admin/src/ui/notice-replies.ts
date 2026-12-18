/**
 * The takedown desk's answers (legal Task 13, step 2; the desk's procedure is in the private docs,
 * `legal/procedures/notices.md`): the first answer to a notice, done, refused with the reason, an
 * objection passed on to the notice's sender, thanks for a report of Lablo sold with channels, and
 * "we can't help to find channels". Each in the four languages the TV offers, filled in with the
 * notice's reference and dates. Pure, so the page and its unit tests share it.
 *
 * An answer quotes only what the register holds and the terms' numbers (48 hours, 6 hours, 10
 * working days): never a person's name, a code, or what anybody watched.
 */
import type { DiagLocale } from '@lablo/protocol';

/** Which answer. */
export const NOTICE_REPLIES = ['first', 'done', 'refused', 'objection', 'bundle', 'channels'] as const;
export type NoticeReply = (typeof NOTICE_REPLIES)[number];

/** What an answer names: the register's reference, and the date or reason it needs (written by the desk, in the answer's language). */
export interface NoticeReplyFacts {
  readonly ref: string;
  /** `first`: when the notice came. `done`: when the block took effect. `objection`: the day the block lifts. */
  readonly date?: string;
  /** `refused`: why we did not act (what was missing, or the reason). */
  readonly reason?: string;
}

type Template = Readonly<Record<NoticeReply, (facts: NoticeReplyFacts) => string>> & { readonly hello: string; readonly sign: string };

const gap = '…';

const TEMPLATES: Readonly<Record<DiagLocale, Template>> = {
  en: {
    hello: 'Hello,',
    first: (f) => `We received your notice on ${f.date ?? gap} (our reference ${f.ref}). We act on a valid notice normally within 48 hours, with weekends counted, and sooner for a live event. We will write to you again when it is done, or tell you why we did not act.`,
    done: (f) => `About your notice ${f.ref}: on ${f.date ?? gap} we blocked the address you named, for every Lablo user. The block reaches each device at its next start, or within 6 hours while it runs. It stops Lablo from reaching the address; it does not remove the content from where it is kept.`,
    refused: (f) => `About your notice ${f.ref}: we did not act on it, for this reason: ${f.reason ?? gap}. If you send us what is missing, we will look at it again.`,
    objection: (f) => `About your notice ${f.ref}: the person concerned has objected to the block. Their objection is attached, with their name and address. The block will be lifted on ${f.date ?? gap}, 10 working days after today, unless you show us before then that a court or an authority has been asked to decide about it.`,
    bundle: (f) => `Thank you for your report (our reference ${f.ref}). Lablo is sold without channels, and nobody may sell it with them. We will look at the offer you sent and act on what it shows.`,
    channels: () => 'Thank you for your message. Lablo is a player only: it comes with no channels, films or lists, and we can’t help to find any. Add the playlist or the login that your provider gave you in Settings › Sources.',
    sign: 'Lablo',
  },
  ar: {
    hello: 'مرحبًا،',
    first: (f) => `استلمنا إخطارك في ${f.date ?? gap} (مرجعنا ${f.ref}). نتصرف في الإخطار الصحيح عادةً خلال 48 ساعة، مع احتساب عطلات نهاية الأسبوع، وبشكل أسرع إذا تعلق بحدث مباشر. سنراسلك مجددًا عند التنفيذ، أو نخبرك بسبب عدم التصرف.`,
    done: (f) => `بشأن إخطارك ${f.ref}: في ${f.date ?? gap} حظرنا العنوان الذي ذكرته، لجميع مستخدمي لابلو. يصل الحظر إلى كل جهاز عند تشغيله التالي، أو خلال 6 ساعات أثناء عمله. يمنع الحظر لابلو من الوصول إلى العنوان، ولا يزيل المحتوى من مكان حفظه.`,
    refused: (f) => `بشأن إخطارك ${f.ref}: لم نتصرف فيه، للسبب التالي: ${f.reason ?? gap}. إذا أرسلت إلينا ما ينقصه، فسننظر فيه مجددًا.`,
    objection: (f) => `بشأن إخطارك ${f.ref}: اعترض الشخص المعني على الحظر. نرفق اعتراضه، مع اسمه وعنوانه. سيُرفع الحظر في ${f.date ?? gap}، بعد 10 أيام عمل من اليوم، ما لم تُثبت لنا قبل ذلك أنه طُلب من محكمة أو جهة رسمية الفصل فيه.`,
    bundle: (f) => `شكرًا على بلاغك (مرجعنا ${f.ref}). يُباع لابلو دون قنوات، ولا يجوز لأحد أن يبيعه معها. سننظر في العرض الذي أرسلته ونتصرف وفق ما يُظهره.`,
    channels: () => 'شكرًا على رسالتك. لابلو مشغّل فقط: لا يأتي بأي قنوات أو أفلام أو قوائم، ولا يمكننا المساعدة في العثور عليها. أضف قائمة التشغيل أو بيانات الدخول التي أعطاك إياها مزودك من الإعدادات › المصادر.',
    sign: 'لابلو',
  },
  fr: {
    hello: 'Bonjour,',
    first: (f) => `Nous avons reçu votre notification le ${f.date ?? gap} (notre référence ${f.ref}). Nous agissons sur une notification valable en principe sous 48 heures, week-ends compris, et plus vite pour un événement en direct. Nous vous écrirons quand ce sera fait, ou nous vous dirons pourquoi nous n’avons pas agi.`,
    done: (f) => `Votre notification ${f.ref} : le ${f.date ?? gap}, nous avons bloqué l’adresse que vous avez indiquée, pour tous les utilisateurs de Lablo. Le blocage atteint chaque appareil à son prochain démarrage, ou sous 6 heures pendant qu’il fonctionne. Il empêche Lablo d’atteindre l’adresse ; il ne retire pas le contenu de l’endroit où il est conservé.`,
    refused: (f) => `Votre notification ${f.ref} : nous n’y avons pas donné suite, pour la raison suivante : ${f.reason ?? gap}. Si vous nous envoyez ce qui manque, nous l’examinerons à nouveau.`,
    objection: (f) => `Votre notification ${f.ref} : la personne concernée a contesté le blocage. Sa contestation est jointe, avec son nom et son adresse. Le blocage sera levé le ${f.date ?? gap}, 10 jours ouvrés après aujourd’hui, sauf si vous nous montrez d’ici là qu’un tribunal ou une autorité a été saisi.`,
    bundle: (f) => `Merci de votre signalement (notre référence ${f.ref}). Lablo est vendu sans chaînes, et personne n’a le droit de le vendre avec. Nous examinerons l’offre que vous avez envoyée et agirons selon ce qu’elle montre.`,
    channels: () => 'Merci de votre message. Lablo est uniquement un lecteur : il ne contient ni chaînes, ni films, ni listes, et nous ne pouvons pas aider à en trouver. Ajoutez la playlist ou l’identifiant que votre fournisseur vous a donné dans Paramètres › Sources.',
    sign: 'Lablo',
  },
  es: {
    hello: 'Hola:',
    first: (f) => `Recibimos su aviso el ${f.date ?? gap} (nuestra referencia ${f.ref}). Actuamos ante un aviso válido normalmente en 48 horas, contando los fines de semana, y antes si se trata de un evento en directo. Le escribiremos de nuevo cuando esté hecho, o le diremos por qué no actuamos.`,
    done: (f) => `Sobre su aviso ${f.ref}: el ${f.date ?? gap} bloqueamos la dirección que indicó, para todos los usuarios de Lablo. El bloqueo llega a cada dispositivo en su próximo inicio, o en 6 horas mientras funciona. Impide que Lablo llegue a la dirección; no retira el contenido del lugar donde se guarda.`,
    refused: (f) => `Sobre su aviso ${f.ref}: no actuamos, por este motivo: ${f.reason ?? gap}. Si nos envía lo que falta, lo examinaremos de nuevo.`,
    objection: (f) => `Sobre su aviso ${f.ref}: la persona afectada se ha opuesto al bloqueo. Adjuntamos su oposición, con su nombre y su dirección. El bloqueo se levantará el ${f.date ?? gap}, 10 días hábiles después de hoy, salvo que antes nos muestre que se ha pedido a un tribunal o a una autoridad que lo decida.`,
    bundle: (f) => `Gracias por su denuncia (nuestra referencia ${f.ref}). Lablo se vende sin canales, y nadie puede venderlo con ellos. Examinaremos la oferta que nos envió y actuaremos según lo que muestre.`,
    channels: () => 'Gracias por su mensaje. Lablo es solo un reproductor: no trae canales, películas ni listas, y no podemos ayudar a encontrarlos. Añada la lista o el acceso que le dio su proveedor en Configuración › Fuentes.',
    sign: 'Lablo',
  },
};

/** The answer `kind` in `lang`: the greeting, the text, the signature. */
export function noticeReplyText(lang: DiagLocale, kind: NoticeReply, facts: NoticeReplyFacts): string {
  const template = TEMPLATES[lang];
  return `${template.hello}\n\n${template[kind](facts)}\n\n${template.sign}`;
}
