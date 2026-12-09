import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { QrMatrix } from '@lablo/core/qr';
import { encodeQr } from '@lablo/core/qr';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import type { LicenceView } from '../licence-schedule';
import type { LicenceSource } from './licence-page';

/**
 * "Buy on your phone" (RELAY step 78w4b2a, the website's QR of step 78w4): licence.js's screen over
 * the Buy screen, as "I have a voucher" is. The Buy screen runs the create run and reads the
 * household's id (buy.ts); this screen shows the QR of the website's page for that household
 * (`<API base>/buy?h=<id>&lang=<en|ar|fr|es>`: whoever pays there licenses the household, step 78w4a;
 * with `&m=<the household's mail link>` when the server gave one, step 87g1) and waits for the licence.
 *
 * - **The QR:** core's `encodeQr` (licence.js's own copy, bundle.ts's `LAZY_COPIES`), drawn by the
 *   pairing screen's `QrCode`, never mirrored. Beside it, the address `<host>/buy` typed for a phone
 *   that can't scan: the household's id is too long to type, so that address sells a code instead.
 * - **The wait:** a check at once and every `PHONE_EVERY_MS`, `PHONE_CHECKS` in all, from each
 *   showing (the check's limit is 120 in 10 minutes per address); then `late`, whose "Check again"
 *   runs one more. Close (or Back) goes back to the Buy screen and the checks go on.
 * - **The licence's arrival** (what the Buy screen's `came` says), from these checks or any other:
 *   the wait ends, the screen closes when on top, and `arrived` tells the Buy screen.
 *
 * The page doesn't confirm the payment (a household's licence state stays off the web): the TV is
 * the confirmation. licence.js code (a lazy file).
 */

export const LICENCE_PHONE_SCREEN = 'licence-phone';

/** The checks from a showing: at once, then every `PHONE_EVERY_MS` (10 minutes in all). */
export const PHONE_CHECKS = 60;
export const PHONE_EVERY_MS = 10_000;

/** The wait: checks running, or all done and the licence not come. */
export type PhonePhase = 'waiting' | 'late';
/** The screen's buttons. */
export type PhoneAction = 'again' | 'close';

/** The buttons for `phase`: "Check again" once the checks are done. */
export function phoneActions(phase: PhonePhase): PhoneAction[] {
  return phase === 'late' ? ['again', 'close'] : ['close'];
}

/** The website's languages, as its `LANGS` (apps/web/src/phone/lang.ts, out of the TV's reach): French and Spanish since step 84e2. */
export type PageLang = 'en' | 'ar' | 'fr' | 'es';
export const PAGE_LANGS: readonly PageLang[] = ['en', 'ar', 'fr', 'es'];

/** The website's language for the TV's (`document.documentElement.lang`): its own when the site has it, else English. */
export function pageLang(tag: string): PageLang {
  const primary = tag.split('-')[0]!.toLowerCase() as PageLang;
  return PAGE_LANGS.indexOf(primary) === -1 ? 'en' : primary;
}

/**
 * The website's page for a household (step 78w4a's `?h=` view): `base` is the API's, `household` its
 * id (base64url); `mail`, the household's mail link (decision 16, step 87g1: base64url, dots and
 * digits), goes as `&m=`, and the page then offers its reminders box.
 */
export function phoneLink(base: string, household: string, lang: PageLang, mail: string | null = null): string {
  return base + '/buy?h=' + household + '&lang=' + lang + (mail === null ? '' : '&m=' + mail);
}

/** The address typed beside the QR: the API's host and `/buy`, no scheme (as pairing's). */
export function phoneAddress(base: string): string {
  return base.slice(base.indexOf('//') + 2) + '/buy';
}

/** What the screen shows: the page's link, the address typed, the link's QR. */
export interface PhoneCode {
  readonly link: string;
  readonly typed: string;
  readonly qr: QrMatrix;
}

export interface PhoneOptions {
  readonly nav: Navigator;
  readonly licence: Pick<LicenceSource, 'view' | 'checkNow'>;
  /** The awaited licence came (the screen closed already when it was on top). */
  readonly arrived: () => void;
}

export interface PhoneScreen {
  readonly phase: ReadonlySignal<PhonePhase>;
  /** The QR shown (`null` before the first showing). */
  readonly code: ReadonlySignal<PhoneCode | null>;
  /**
   * Shows `link`'s QR with `typed` beside it and waits for the licence `came` says has come; a wait
   * already on starts again. `false`: the link makes no QR (nothing shown).
   */
  open(link: string, typed: string, came: (view: LicenceView | null) => boolean): boolean;
}

export function createPhone(options: PhoneOptions): PhoneScreen {
  const { nav, licence } = options;
  const phase = signal<PhonePhase>('waiting');
  const code = signal<PhoneCode | null>(null);
  let screen: Screen | null = null;
  /** The licence awaited (`null`: no wait on). */
  let came: ((view: LicenceView | null) => boolean) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unwatch: (() => void) | null = null;

  const zones = (): ZoneSpec[] => [{ kind: 'list', id: 'actions', axis: 'horizontal', count: phoneActions(phase.peek()).length }];
  const onTop = (): boolean => screen !== null && nav.top === screen;
  /** The buttons follow the phase; the focus goes to the first (on top only). */
  const show = (): void => {
    if (screen === null || !screen.open) return;
    for (const one of zones()) screen.update(one);
    if (onTop()) screen.focus('actions', 0);
  };

  const stop = (): void => {
    came = null;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (unwatch !== null) unwatch();
    unwatch = null;
  };

  /** `wait`'s licence came: unless a new showing has started a wait of its own since. */
  const arrive = (wait: (view: LicenceView | null) => boolean): void => {
    if (came === null || came !== wait) return;
    stop();
    if (onTop()) nav.pop();
    options.arrived();
  };

  /** A check, and `left - 1` more every `PHONE_EVERY_MS` while the licence hasn't come; then `late`. */
  const check = (left: number): void => {
    timer = null;
    phase.value = 'waiting';
    show();
    const mine = came;
    licence
      .checkNow()
      .catch((error: unknown) => console.warn('The check for a payment on the phone failed', error))
      .then(() => {
        // (The licence came, or a new showing started its own checks.)
        if (came === null || came !== mine) return;
        if (left > 1) timer = setTimeout(() => check(left - 1), PHONE_EVERY_MS);
        else {
          phase.value = 'late';
          show();
        }
      });
  };

  return {
    phase,
    code,
    open(link, typed, wanted) {
      const qr = encodeQr(link);
      if (qr === null) return false;
      stop();
      // A new wait of its own: an earlier showing's check, still running, ends nothing.
      const mine = (view: LicenceView | null): boolean => wanted(view);
      came = mine;
      batch(() => {
        code.value = { link, typed, qr };
        phase.value = 'waiting';
      });
      unwatch = licence.view.subscribe((shown) => {
        // (A microtask later: the subscribe's first call comes before `unwatch` is set.)
        if (came === mine && mine(shown)) void Promise.resolve().then(() => arrive(mine));
      });
      if (!onTop()) {
        screen = nav.push({
          id: LICENCE_PHONE_SCREEN,
          zones: zones(),
          initial: 'actions',
          onSelect: (focus) => {
            const action = phoneActions(phase.peek())[focus.index];
            if (action === 'again') {
              if (came !== null) check(1);
            } else nav.pop();
          },
        });
      }
      check(PHONE_CHECKS);
      return true;
    },
  };
}
