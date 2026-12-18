import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { QrMatrix } from '@lablo/core/qr';
import { encodeQr } from '@lablo/core/qr';
import type { LicenceAgreed, LicenceResult } from '@lablo/data/client';
import type { LifecycleEvent, StoreProduct } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import type { PairTimers } from '../../pairing/pair-state';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import type { BuyScreen, BuyStore } from './buy';
import { buyable, createBuy } from './buy';
import type { HouseholdHost, HouseholdMaking } from './household';
import { LICENCE_CODE_SCREEN, householdActions, seatLabel } from './household';
import type { LinkScreen } from './link';
import { createLink } from './link';
import { pageLang } from './phone';
import type { Seats } from './seats';
import { createSeats } from './seats';
import type { Share } from './share';
import { createShare } from './share';
import type { SureScreen } from './sure';
import { createSure } from './sure';

/**
 * Settings › "Licence" (RELAY step 72b), licence.js's page: the licence's state in words (the
 * trial's or the pass's days and end, lifetime, why it is locked, the lock off here) and the TVs
 * on it, then the Lablo code's button (step 73a: household.ts), "Check now" (a licence run now:
 * "Checking…", then "Checked just now" or that it couldn't) and "Close". Back closes it too.
 *
 * The state is main's licence schedule's (`LicenceSource`): the page reads its view and asks it
 * for a run. A check started before the page closed keeps going; the page shows it at its next
 * opening, and its answer after. The lock card (step 72c) shares the page's check
 * (`createLicenceCheck`): one "Check now" runs at a time, and both show it.
 *
 * The buttons follow the view while the page is open (step 73a): "Make a Lablo code" with no
 * seat, "Show the Lablo code" with a seat and a code kept, neither with a seat and no code kept.
 * Step 73b1 adds "Type a Lablo code" (no seat, or a seat and no code kept), "Add this TV" (no seat
 * and a code kept, in place of "Make") and "Your TVs" (a seat and a code kept): household.ts.
 * Step 74a3 adds "Buy a licence" (a trial, a lock or a pass: buy.ts) with a host that names the
 * household, and the thanks after a purchase or a voucher. (Step 87g2's "Get reminders by email"
 * went with the pass reminders: Q6, step 90b4b.) Step 96k2 (T3) puts Buy first, as the primary
 * button the page opens on, and "Check now" just before "Close". Step 96y (S6) adds "Allow this
 * TV's ID" after it, on a TV that said "Not now" at setup (allow.ts).
 *
 * "Make a new code" (a seat and a code kept) and "Ask for your money back" (while the licence's
 * token says it may be asked for) ask first (sure.ts), after the parental PIN when one is set. A
 * new code shows once it is made, and the page then says where it goes.
 *
 * licence.js code (a lazy file): main-safe as the settings are.
 */

export const LICENCE_SCREEN = 'licence';

/** "Your copy of the contract": its QR over the page. */
export const LICENCE_COPY_SCREEN = 'licence-copy';

/** The copy's address and its QR code. */
export interface CopyCode {
  readonly link: string;
  readonly qr: QrMatrix;
}

/** The page's buttons, in order (the household's when it has one: `licenceActions`). */
export const LICENCE_ACTIONS = ['buy', 'allow', 'make', 'add', 'join', 'show', 'tvs', 'renew', 'refund', 'copy', 'check', 'close'] as const;
export type LicenceAction = (typeof LICENCE_ACTIONS)[number];

/** The TVs a licence holds (`LICENCE_SEATS_MAX` in `@lablo/protocol/licence`, which licence.js doesn't load: a test pins them equal). */
export const LICENCE_SEAT_LIMIT = 5;

/** "Check now"'s state: none since the page opened, running, or how the last one went. */
export type LicenceCheck = 'idle' | 'checking' | 'checked' | 'failed';

/** What the page reads and asks of main's licence schedule (`LicenceSchedule` fits). */
export interface LicenceSource {
  readonly view: ReadonlySignal<LicenceView | null>;
  checkNow(ask?: LicenceAsk): Promise<LicenceResult | null>;
  /** The Buy screen offers the website's QR (step 78w4b1: main's `LicenceSchedule.web`; the Buy screen reads it from step 78w4b2). None: off. */
  readonly web?: ReadonlySignal<boolean>;
}

export interface LicencePageOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly licence: LicenceSource;
  /** The check it shares with the lock card (default: its own). */
  readonly check?: LicenceChecker;
  /** The Lablo code's host (step 73a); without it the page has no household button. */
  readonly household?: HouseholdHost;
  /** The text editor for a typed Lablo code (step 73b1; needed with `household`). */
  readonly editor?: Pick<TextEditor, 'open'>;
  /** The app's hidden and shown (step 73b2a: the link screen's poll stops while hidden; step 73b2b2: "Add a TV"'s too). */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  /** The platform's store, for the Buy screen (step 74a3; none: it says so, and takes vouchers). */
  readonly store?: BuyStore;
  /** Opens "Allow this TV's ID" (step 96y: allow.ts); none: no such button. */
  readonly allow?: () => void;
  /** Your TVs' sync row: its clock and redraws (step 80f3; default `Date.now` and `setTimeout`). */
  readonly now?: () => number;
  readonly timers?: PairTimers;
}

/** "Check now" (the page's and the lock card's): its state, and a run. */
export interface LicenceChecker {
  readonly check: ReadonlySignal<LicenceCheck>;
  /** A licence run now, unless one from here runs already. */
  run(): void;
  /** A screen showing it opened: a finished check's line goes, one still running stays. */
  opened(): void;
}

export function createLicenceCheck(licence: LicenceSource): LicenceChecker {
  const check = signal<LicenceCheck>('idle');
  return {
    check,
    run() {
      if (check.peek() === 'checking') return;
      check.value = 'checking';
      licence.checkNow().then(
        (result) => {
          check.value = result !== null && result.failure === null ? 'checked' : 'failed';
        },
        () => {
          check.value = 'failed';
        },
      );
    },
    opened() {
      if (check.peek() !== 'checking') check.value = 'idle';
    },
  };
}

/**
 * The page's buttons for `view`: "Buy a licence" first (with a Buy screen, step 74a3, when one
 * can be bought; step 96k2, T3: the page opens on it), the household's (with a host), "Ask for
 * your money back" while the view says it may be, "Check now", "Close". A blocked TV (step 94c4) has no Buy (nor its voucher) and no make, add or join:
 * the server refuses them all. "Allow this TV's ID" (`allow`, step 96y) while the TV may, with no
 * "Make a Lablo code" then: a code is for a licence, and a TV that keeps one can't allow its ID.
 */
export function licenceActions(view: LicenceView | null, household: boolean, buy = false, allow = false, copy = false): LicenceAction[] {
  const blocked = view !== null && view.reason === 'blocked';
  const actions: LicenceAction[] = [];
  if (buy && !blocked && buyable(view)) actions.push('buy');
  const allowing = allow && view !== null && view.canAllow === true;
  if (allowing) actions.push('allow');
  if (household) {
    const own = householdActions(view);
    for (let i = 0; i < own.length; i++) if (blocked ? own[i] === 'show' || own[i] === 'tvs' : !(allowing && own[i] === 'make')) actions.push(own[i]!);
  }
  if (view !== null && view.refund !== undefined && view.refund.state === 'open') actions.push('refund');
  if (copy && view !== null && view.receipt !== undefined) actions.push('copy');
  actions.push('check', 'close');
  return actions;
}

export interface LicencePage {
  /** The licence's state (`null`: not known yet). */
  readonly view: ReadonlySignal<LicenceView | null>;
  readonly check: ReadonlySignal<LicenceCheck>;
  /** Whether the page has the household's button (a host). */
  readonly household: boolean;
  /** Whether "Allow this TV's ID" can open (step 96y). */
  readonly allow: boolean;
  /** "Make a Lablo code"'s state (step 73a). */
  readonly making: ReadonlySignal<HouseholdMaking>;
  /** The making is "Add this TV"'s (step 73b1): its line words it as an add. */
  readonly adding: ReadonlySignal<boolean>;
  /** The code on the code screen while it shows (`null`: none). */
  readonly code: ReadonlySignal<string | null>;
  /** The join and Your TVs (step 73b1; `null` without a host). */
  readonly seats: Seats | null;
  /** The link screen (step 73b2a; `null` without a host that pairs). */
  readonly link: LinkScreen | null;
  /** The Buy screen (step 74a3; `null` without a host that names the household). */
  readonly buy: BuyScreen | null;
  /** "Make a new code" and "Ask for your money back" ask first (`null` without a host). */
  readonly sure: SureScreen | null;
  /** A purchase or a voucher worked since the page opened: it thanks. */
  readonly bought: ReadonlySignal<boolean>;
  /** "Your copy of the contract"'s address and QR while its screen shows (`null`: none). */
  readonly copy: ReadonlySignal<CopyCode | null>;
  /** Whether the page can show the copy (a host with the site's base): "Your copy of the contract" when the view has one. */
  readonly copyable: boolean;
  /** Opens the page on "Check now". */
  open(): void;
}

export function createLicencePage(options: LicencePageOptions): LicencePage {
  const { nav, licence } = options;
  const host = options.household;
  const checker = options.check ?? createLicenceCheck(licence);
  const making = signal<HouseholdMaking>('idle');
  const adding = signal(false);
  const code = signal<string | null>(null);
  const bought = signal(false);
  let watching: (() => void) | null = null;
  const joined = (): void => {
    batch(() => {
      making.value = 'joined';
      adding.value = false;
    });
    // On a code now: what it shares waits for this TV's yes (share.ts).
    share.ask();
  };
  const seats = host === undefined ? null : createSeats({ nav, licence, host, editor: options.editor ?? { open: () => false }, joined, lifecycle: options.lifecycle, now: options.now, timers: options.timers });
  // (A TV whose host doesn't sync has nothing to ask.)
  const share: Share = host?.sync === undefined ? { ask: (then) => then?.(), resume: () => undefined } : createShare({ nav, page: LICENCE_SCREEN, answer: (yes) => seats!.turnSync(yes), off: () => host.notOffered?.peek() === true });
  // (`seats` is null exactly when `host` is undefined.)
  const link =
    seats === null || host!.pairing === undefined
      ? null
      : createLink({
          nav,
          licence,
          host: { info: () => host!.info(), pairing: () => host!.pairing!(), base: host!.base ?? '' },
          lifecycle: options.lifecycle,
          type: () => seats.join.open(),
          see: (code) => seats.tvs.open(code),
          joined,
        });

  /**
   * The code screen over the page, or in place of `over` (step 74a3: the Buy screen) while that is
   * on top, with the kept code; `none` when the worker keeps none. `after`: once the code was seen,
   * or when it can't show here (a new code's question, share.ts).
   */
  const showCode = (none: () => void, over: Screen | null = null, after: () => void = () => undefined): void => {
    if (host === undefined) return;
    host.code().then(
      (kept) => {
        if (kept === null) {
          none();
          return;
        }
        const replacing = over !== null && nav.top === over;
        // Only over the page: one closed meanwhile keeps the code behind the PIN.
        if (!replacing && nav.top.id !== LICENCE_SCREEN) {
          after();
          return;
        }
        if (replacing) nav.pop();
        code.value = kept;
        const seen = (): void => {
          code.value = null;
          nav.pop();
          after();
        };
        nav.push({
          id: LICENCE_CODE_SCREEN,
          zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }],
          onIntent: (intent) => {
            if (intent !== 'BACK') return false;
            seen();
            return true;
          },
          onSelect: seen,
        });
      },
      (error: unknown) => {
        console.warn('The Lablo code could not be read', error);
        none();
      },
    );
  };

  /**
   * "Make a Lablo code", or "Add this TV" (`add`, step 73b1: the kept code's create, which the
   * server takes as a join). Then the code screen: at once after a make (the code is new), after
   * the parental PIN (when one is set) after an add, since the code was kept before (a failed
   * create's, a restore's, or this TV removed from Your TVs, perhaps on another TV, whose PIN isn't
   * this one's).
   */
  const make = (add: boolean): void => {
    if (host === undefined || making.peek() === 'making') return;
    batch(() => {
      making.value = 'making';
      adding.value = add;
    });
    host
      .info()
      .then((info) => licence.checkNow({ label: seatLabel(info) }))
      .then(
        (result) => {
          if (result === null || result.failure !== null) {
            making.value = result !== null && (result.failure === 'conflict' || result.failure === 'replaced') ? result.failure : 'failed';
            return;
          }
          making.value = 'idle';
          // On a code now: what it shares waits for this TV's yes (share.ts), after a new code was seen.
          if (add) share.ask(show);
          else
            showCode(
              () => {
                making.value = 'failed';
              },
              null,
              () => share.ask(),
            );
        },
        () => {
          making.value = 'failed';
        },
      );
  };

  /**
   * A purchase or a voucher worked (step 74a3): the page thanks when a licence came (`thanks`; not
   * for a reviewer's `lock` code, step 74b); a purchase that made the code shows it in the Buy
   * screen's place, and otherwise the Buy screen (`over`) closes when on top.
   */
  const thank = (made: boolean, over: Screen | null, thanks: boolean): void => {
    if (thanks) bought.value = true;
    const close = (): void => {
      if (over !== null && nav.top === over) nav.pop();
    };
    // (A code made for the purchase: what it shares waits for this TV's yes too.)
    if (made)
      showCode(
        () => {
          close();
          share.ask();
        },
        over,
        () => share.ask(),
      );
    else close();
  };
  // (`host.id` is read here, not kept: a host's method may use `this`.) "Buy on your phone" (step
  // 78w4b2a): the website is on the API's base, in the app's language.
  const buy =
    host === undefined || host.id === undefined
      ? null
      : createBuy({
          nav,
          licence,
          host: {
            info: () => host.info(),
            id: () => host.id!(),
            ...(host.base === undefined ? {} : { base: host.base }),
            ...(host.lang === undefined ? {} : { lang: () => host.lang!() }),
            // The TV about to pay at Paymentwall, which the One covers (step 90b1); the upgrade's
            // start, which the server may refuse (step 90c2).
            ...(host.paymentStart === undefined ? {} : { paymentStart: (product?: StoreProduct, agreed?: LicenceAgreed) => host.paymentStart!(product, agreed) }),
            // The box's agreement kept as this TV's (Task 10).
            ...(host.agree === undefined ? {} : { agree: (agreed: LicenceAgreed) => host.agree!(agreed) }),
            ...(host.country === undefined ? {} : { country: host.country }),
          },
          store: options.store,
          editor: options.editor ?? { open: () => false },
          done: thank,
          // A create refused for a full code (step 96k1, T10): Your TVs, after the PIN when set
          // (`tvs.open`'s own). `seats` is there whenever `buy` is: both need the host.
          seeTvs: () => seats?.tvs.open(null),
        });

  const actions = (): LicenceAction[] => licenceActions(licence.view.peek(), host !== undefined, buy !== null, options.allow !== undefined, host?.base !== undefined);

  /** "Your copy of the contract" (legal run Task 10 step 3): the site's copy of what this TV bought, as a QR. */
  const copy = signal<CopyCode | null>(null);
  const showCopy = (): void => {
    const token = licence.view.peek()?.receipt;
    if (token === undefined || host?.base === undefined) return;
    const link = host.base + '/receipt/' + token + (host.lang === undefined ? '' : '?lang=' + pageLang(host.lang()));
    const qr = encodeQr(link);
    if (qr === null) return;
    copy.value = { link, qr };
    const done = (): void => {
      copy.value = null;
      nav.pop();
    };
    nav.push({
      id: LICENCE_COPY_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }],
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        done();
        return true;
      },
      onSelect: done,
    });
  };
  const zone = (): ZoneSpec => ({ kind: 'list', id: 'actions', axis: 'horizontal', count: actions().length });

  /** `then` after the parental PIN when one is set, at once when none is. */
  const behindPin = (then: () => void): void => {
    host?.hasPin().then(
      (pin) => {
        if (pin) host.ask(then);
        else then();
      },
      (error: unknown) => console.warn('The PIN could not be read', error),
    );
  };
  const show = (): void => behindPin(() => showCode(() => undefined));

  const sure =
    host === undefined
      ? null
      : createSure({
          nav,
          licence,
          info: () => host.info(),
          done: (act) => {
            // (The money asked back: the view says so.)
            if (act === 'refund') return;
            making.value = 'renewed';
            // On another code now: what it shares waits for this TV's yes (share.ts), once the code was seen.
            showCode(
              () => share.ask(),
              null,
              () => share.ask(),
            );
          },
        });

  return {
    view: licence.view,
    check: checker.check,
    household: host !== undefined,
    allow: options.allow !== undefined,
    making,
    adding,
    code,
    seats,
    link,
    buy,
    bought,
    sure,
    copy,
    copyable: host?.base !== undefined,
    open() {
      // A check from an earlier opening still running shows as such; a finished one's line is gone.
      checker.opened();
      bought.value = false;
      if (making.peek() !== 'making')
        batch(() => {
          making.value = 'idle';
          adding.value = false;
        });
      if (watching !== null) watching();
      const screen: Screen = nav.push({
        id: LICENCE_SCREEN,
        zones: [zone()],
        onSelect: (focus) => {
          const action = actions()[focus.index];
          if (action === 'check') checker.run();
          else if (action === 'make' || action === 'add') make(action === 'add');
          else if (action === 'show') show();
          else if (action === 'join') {
            if (link !== null) link.open();
            else seats?.join.open();
          }
          else if (action === 'tvs') seats?.tvs.open(null);
          else if (action === 'buy') buy?.open();
          else if (action === 'allow') options.allow?.();
          else if (action === 'renew' || action === 'refund') behindPin(() => sure?.open(action));
          else if (action === 'copy') showCopy();
          else nav.pop();
        },
      });
      // The buttons follow the view (a create's answer, a check's): the zone's count with them.
      // Focus stays on the button it was on (step 96k2): "Check now" moves when Buy comes or goes.
      let shown = actions();
      watching = licence.view.subscribe(() => {
        if (!screen.open) return;
        const was = shown[screen.position('actions').index];
        shown = actions();
        screen.update(zone());
        const at = was === undefined ? -1 : shown.indexOf(was);
        if (at >= 0) screen.remember('actions', at);
      });
      share.resume();
    },
  };
}
