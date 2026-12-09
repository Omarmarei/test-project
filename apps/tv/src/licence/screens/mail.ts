import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { QrMatrix } from '@lablo/core/qr';
import { encodeQr } from '@lablo/core/qr';
import type { LicenceMailLinkResult } from '@lablo/data/client';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import type { PairTimers } from '../../pairing/pair-state';
import type { LicenceView } from '../licence-schedule';
import type { PageLang } from './phone';
import { pageLang } from './phone';

/**
 * Settings › Licence › "Get reminders by email" (decision 16, RELAY step 87g2): licence.js's screen
 * over the Licence page, for a TV on a Lablo code with a pass (`mailOffered`). It asks the server
 * for the household's mail link (the licence worker's `mailLink`, step 87g1: a signed token that
 * lives `MAIL_LINK_MINUTES`, 2 hours) and shows the QR of the website's reminders page for it
 * (`<API base>/remind?t=<token>&lang=<en|ar|fr|es>`, step 87f2). There the phone types an address;
 * a confirm mail follows, and the reminders start once it is confirmed (30 and 7 days before the
 * pass ends). The TV never sees the address.
 *
 * - **No typed address:** the token is too long to type, so the QR is the only way in (the
 *   screen's line says what the address is for instead).
 * - **Each showing asks afresh**, and a QR left on screen is replaced by a new one after
 *   `MAIL_FRESH_MS`, before its link ends.
 * - **No QR** (`failed`): a line for why (`MailTrouble`) and "Try again". A server that can't mail
 *   yet answers 503 (`status`): before step 34's mail provider, that is every server.
 *
 * licence.js code (a lazy file).
 */

export const LICENCE_MAIL_SCREEN = 'licence-mail';

/** A QR's link is asked again this long after it came (the server's link lives 2 hours). */
export const MAIL_FRESH_MS = 100 * 60_000;

/** Asking the server for the link, the QR shown, or no QR. */
export type MailPhase = 'asking' | 'ready' | 'failed';
/**
 * Why there is no QR: this TV isn't on the Lablo code the server knows (`code`: no key or household
 * kept here, or the server knows neither), no connection (`network`), or the server can't give one
 * now (`unavailable`: a server that can't mail yet, a limit, an answer it shouldn't give).
 */
export type MailTrouble = 'code' | 'network' | 'unavailable';
/** The screen's buttons. */
export type MailAction = 'again' | 'close';

/** The buttons for `phase`: "Try again" when there is no QR. */
export function mailActions(phase: MailPhase): MailAction[] {
  return phase === 'failed' ? ['again', 'close'] : ['close'];
}

/** The Licence page offers the reminders for a TV on a Lablo code (a seat, the code kept here) with a pass. */
export function mailOffered(view: LicenceView | null): boolean {
  return view !== null && view.household && view.seats > 0 && view.state === 'licensed' && view.ends !== null;
}

/** Why a failed ask gives no QR. */
export function mailTrouble(failure: Extract<LicenceMailLinkResult, { ok: false }>['failure']): MailTrouble {
  if (failure === 'refused' || failure === 'unknown') return 'code';
  return failure === 'network' || failure === 'timeout' ? 'network' : 'unavailable';
}

/** The website's reminders page for a household's mail link (`token`, step 87f2's `/remind?t=`). */
export function remindLink(base: string, token: string, lang: PageLang): string {
  return base + '/remind?t=' + token + '&lang=' + lang;
}

/** What the screen shows: the page's link and its QR. */
export interface MailCode {
  readonly link: string;
  readonly qr: QrMatrix;
}

export interface MailHost {
  /** The household's mail link (the licence worker's `mailLink` on the API's base). */
  mailLink(): Promise<LicenceMailLinkResult>;
  /** The API's base, which the website is on. */
  readonly base: string;
  /** The app's language tag (none: English). */
  lang?(): string;
}

export interface MailOptions {
  readonly nav: Navigator;
  readonly host: MailHost;
  /** The refresh's timer (default `setTimeout`). */
  readonly timers?: PairTimers;
}

export interface MailScreen {
  readonly phase: ReadonlySignal<MailPhase>;
  /** Why there is no QR (`null` unless `failed`). */
  readonly trouble: ReadonlySignal<MailTrouble | null>;
  /** The QR shown (`null` until the first link came). */
  readonly code: ReadonlySignal<MailCode | null>;
  /** Opens the screen over the page and asks for a link. */
  open(): void;
}

const REAL_TIMERS: PairTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createMail(options: MailOptions): MailScreen {
  const { nav, host } = options;
  const timers = options.timers ?? REAL_TIMERS;
  const phase = signal<MailPhase>('asking');
  const trouble = signal<MailTrouble | null>(null);
  const code = signal<MailCode | null>(null);
  let screen: Screen | null = null;
  /** The ask whose answer counts (a later ask, or the screen closed, makes an earlier one's stale). */
  let asking = 0;
  let timer: unknown = null;

  const zones = (): ZoneSpec[] => [{ kind: 'list', id: 'actions', axis: 'horizontal', count: mailActions(phase.peek()).length }];
  const onTop = (): boolean => screen !== null && nav.top === screen;
  /** The screen is on the stack (perhaps under another): its answers still count. */
  const shown = (): boolean => screen !== null && screen.open;
  /**
   * The buttons follow the phase, under another screen too (so they are right when it closes). The
   * focus is on the first already: each phase change comes from a one-button phase or "Try again".
   */
  const show = (): void => {
    if (screen !== null) for (const one of zones()) screen.update(one);
  };
  const stop = (): void => {
    asking += 1;
    if (timer !== null) timers.clear(timer);
    timer = null;
  };
  const fail = (why: MailTrouble): void => {
    batch(() => {
      trouble.value = why;
      phase.value = 'failed';
    });
    show();
  };

  const ask = (): void => {
    stop();
    const mine = asking;
    batch(() => {
      phase.value = 'asking';
      trouble.value = null;
    });
    show();
    host.mailLink().then(
      (got) => {
        if (mine !== asking || !shown()) return;
        if (!got.ok) {
          fail(mailTrouble(got.failure));
          return;
        }
        const link = remindLink(host.base, got.token, pageLang(host.lang === undefined ? 'en' : host.lang()));
        const qr = encodeQr(link);
        // (A base too long for the QR: step 34's base is 51 characters at most, so never.)
        if (qr === null) {
          fail('unavailable');
          return;
        }
        batch(() => {
          code.value = { link, qr };
          phase.value = 'ready';
        });
        show();
        timer = timers.set(() => {
          timer = null;
          if (shown()) ask();
        }, MAIL_FRESH_MS);
      },
      (error: unknown) => {
        console.warn('The mail link could not be asked', error);
        if (mine === asking && shown()) fail('unavailable');
      },
    );
  };

  return {
    phase,
    trouble,
    code,
    open() {
      if (onTop()) return;
      batch(() => {
        code.value = null;
        phase.value = 'asking';
        trouble.value = null;
      });
      screen = nav.push({
        id: LICENCE_MAIL_SCREEN,
        zones: zones(),
        initial: 'actions',
        onIntent: (intent) => {
          if (intent === 'BACK') stop();
          return false;
        },
        onSelect: (focus) => {
          if (mailActions(phase.peek())[focus.index] === 'again') ask();
          else {
            stop();
            nav.pop();
          }
        },
      });
      ask();
    },
  };
}
