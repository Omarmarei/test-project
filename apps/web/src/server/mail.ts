/**
 * Mail (RELAY step 83c): what the email updates send goes through `MailSender`, so no route knows
 * the provider.
 *
 * - **Development and tests:** `MemoryMailSender` keeps each mail in memory. Nothing leaves the
 *   machine; the development route `/dev/mail` (dev-mail.ts) reads the outbox, as e2e:web does.
 * - **On Vercel:** Resend (decision 17, step 88a: resend-sender.ts), once `MAIL_ENV` is all set
 *   (step 34). Until then `mailSetup` throws there, naming what is missing, so the mail routes
 *   answer 503 and no other route is touched (the mail setup is apart from services.ts on
 *   purpose). Development has no switch to Resend: its live check is step 34's. Its meter
 *   (step 88b, mail-meter.ts) counts the day's mails and warns Omar through ntfy; it asks the
 *   services' limiter only when it needs it, and nothing it lacks stops a mail.
 *
 * One setup per process, kept on `globalThis` like the services (Next's dev reloads).
 */
import { randomBytes } from 'node:crypto';
import { MailMeter, warnAtFrom } from './mail-meter';
import { alertFrom } from './ntfy-alert';
import { ResendMailSender, resendSetupFrom } from './resend-sender';
import { services } from './services';

export interface Mail {
  /** One address, as the subscriber table keeps it. */
  readonly to: string;
  readonly subject: string;
  /** Plain text: no markup, no images, nothing that loads. */
  readonly text: string;
  /** `List-Unsubscribe` and `List-Unsubscribe-Post` (RFC 8058) on every mail. */
  readonly headers: Readonly<Record<string, string>>;
}

export interface MailSender {
  /** Resolves once the provider has taken the mail; rejects when it refuses. */
  send(mail: Mail): Promise<void>;
}

/** The most mails the memory outbox keeps: the oldest go first. */
export const OUTBOX_MAX = 200;

/** The memory sender's mark (`isMemorySender`): registered, so every copy of this module has the same one. */
const MEMORY_SENDER = Symbol.for('lablo.memory-mail-sender');

/**
 * The development and test sender: the mails stay in memory, the newest last. Its refuse switch
 * (step 87a2; `POST /dev/mail?to=&refuse=1`) makes it reject every mail to one address, as a
 * provider that is down would, so the tests see what a refused mail does. One address at a time:
 * e2e:web's specs run side by side on one server, and another spec's mails still go.
 */
export class MemoryMailSender implements MailSender {
  /** Its mark, the same in every copy of this module (`isMemorySender`). */
  readonly [MEMORY_SENDER] = true;
  readonly #outbox: Mail[] = [];
  readonly #refused = new Set<string>();

  /** Whether it refuses the mails to `to` now. */
  refusing(to: string): boolean {
    return this.#refused.has(to);
  }

  /** Refuses every mail to `to` from now on (`true`), or sends them again (`false`). */
  refuse(to: string, on: boolean): void {
    if (on) this.#refused.add(to);
    else this.#refused.delete(to);
  }

  send(mail: Mail): Promise<void> {
    if (this.#refused.has(mail.to)) return Promise.reject(Object.assign(new Error('the memory sender refuses mails to this address (POST /dev/mail?refuse=1)'), { code: 'MAIL_REFUSED' }));
    this.#outbox.push(mail);
    if (this.#outbox.length > OUTBOX_MAX) this.#outbox.shift();
    return Promise.resolve();
  }

  /** The mails sent to `to`, the newest first. */
  sentTo(to: string): readonly Mail[] {
    return this.#outbox.filter((mail) => mail.to === to).reverse();
  }
}

export interface MailSetup {
  readonly sender: MailSender;
  /** What unsubscribe tokens are signed with: `LABLO_MAIL_SECRET` (at least 32 characters), else a random one for this process. */
  readonly secret: string;
  /** The site's origin for a mail's links (`LABLO_SITE_ORIGIN`); null when unset: the request's own (development). */
  readonly origin: string | null;
  /** Resend's count and warnings (step 88b): on Vercel only. */
  readonly meter?: MailMeter;
}

type Env = Readonly<Record<string, string | undefined>>;

const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

/** Whether `value` is an http(s) origin as the URL standard writes it: no path, no trailing slash. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

/** What the mail needs on Vercel (step 88a); `LABLO_MAIL_REPLY_TO` is optional. */
export const MAIL_ENV = ['RESEND_API_KEY', 'LABLO_MAIL_FROM', 'LABLO_MAIL_SECRET', 'LABLO_SITE_ORIGIN'] as const;

/** `a`, `a and b`, `a, b and c`. */
const listed = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * The setup for `env`: off Vercel the memory sender, whatever else is set; on Vercel Resend, or an
 * error naming every name of `MAIL_ENV` that is missing. An error names variables, never a value.
 * `meter: false` (the admin panel's few mails, RELAY step 94b3) leaves the day's meter out: it
 * would want the site's Upstash, which the panel doesn't have.
 */
export function createMailSetup(env: Env, options: { readonly meter?: boolean } = {}): MailSetup {
  const vercel = isSet(env, 'VERCEL');
  const missing = MAIL_ENV.filter((name) => !isSet(env, name));
  if (vercel && missing.length > 0) throw new Error(`on Vercel the mail needs ${listed(missing)} (RELAY step 34)`);
  const secret = env.LABLO_MAIL_SECRET;
  if (isSet(env, 'LABLO_MAIL_SECRET') && secret!.length < 32) throw new Error('LABLO_MAIL_SECRET is shorter than 32 characters');
  const origin = env.LABLO_SITE_ORIGIN;
  if (isSet(env, 'LABLO_SITE_ORIGIN') && !isOrigin(origin!)) throw new Error('LABLO_SITE_ORIGIN must be an http(s) origin, such as https://lablo.example (no path, no trailing slash)');
  if (vercel && !origin!.startsWith('https:')) throw new Error('LABLO_SITE_ORIGIN must be https on Vercel');
  const base = {
    secret: isSet(env, 'LABLO_MAIL_SECRET') ? secret! : randomBytes(32).toString('base64url'),
    origin: isSet(env, 'LABLO_SITE_ORIGIN') ? origin! : null,
  };
  if (!vercel) return { ...base, sender: new MemoryMailSender() };
  const resend = resendSetupFrom(env);
  if (options.meter === false) return { ...base, sender: new ResendMailSender(resend) };
  const meter = new MailMeter({ limiter: () => services(env).limiter, alert: alertFrom(env), warnAt: warnAtFrom(env), now: Date.now });
  return { ...base, sender: new ResendMailSender(resend, { watch: meter }), meter };
}

const kept = globalThis as typeof globalThis & { labloMail?: MailSetup };

/** The process's mail setup, made on first use. */
export function mailSetup(env: Env = process.env): MailSetup {
  kept.labloMail ??= createMailSetup(env);
  return kept.labloMail;
}

/**
 * Whether this server can mail (step 87b2): false while the setup throws (on Vercel until step 34
 * sets `MAIL_ENV`). The buy page shows its address box only then, so no buyer types an address
 * the order would refuse with 503. Says nothing more: the routes log the setup's error when asked.
 */
export function mailOffered(setup: () => MailSetup = mailSetup): boolean {
  try {
    setup();
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether `sender` is the memory sender, made by any copy of this module. Next bundles a page and
 * a route apart, each with its own copy, and the process's setup is made by whichever asks first:
 * since step 87b2 that can be the buy page (`mailOffered`), so `instanceof` in a route would miss
 * it. The mark is a registered symbol, which every copy shares.
 */
export function isMemorySender(sender: MailSender): sender is MemoryMailSender {
  return (sender as Partial<Record<typeof MEMORY_SENDER, unknown>>)[MEMORY_SENDER] === true;
}

/** Forgets the process's mail setup (tests). */
export function resetMailSetup(): void {
  delete kept.labloMail;
}
