import type { ReadonlySignal } from '@preact/signals';
import type { LicenceAgreed, LicenceLinkProgress, LicenceLinkResult, LicencePaymentStartResult, LicenceSamsungResult, LicenceSeatsResult } from '@lablo/data/client';
import type { DeviceInfo, StoreProduct } from '@lablo/platform-api';
import type { SamsungAsk } from '@lablo/platform-tizen/checkout';
import type { PairSession } from '../../data/engine';
import type { AppI18n } from '../../i18n';
import type { SyncSchedule } from '../../sync/sync-schedule';
import type { LicenceView } from '../licence-schedule';

/**
 * The Lablo code on the Licence page (RELAY step 73a, ADR-016 §B; PLAN-2 §6.2): "these TVs are
 * mine", with no account (an email is optional, for a buyer's code and receipts: decision 16).
 * licence.js code (a lazy file).
 *
 * - **"Make a Lablo code"** (no seat): a licence run that makes the household and seats this TV
 *   under its label (the brand and the model), in place of the check: main's schedule
 *   (`checkNow({label})`), the licence worker doing the work. When it works the code screen opens
 *   at once, with no PIN: it shows the code once. A failure says so; a 409 says the code is full
 *   or the TV is on another one.
 * - **"Show the Lablo code"** (a seat and a code kept): after the parental PIN when one is set
 *   (main's pad), at once when none is (a call of step 73a: setting a PIN only to see one's own
 *   code needs a source's login typed again).
 * - **The code screen** (`LICENCE_CODE_SCREEN`): the code in groups of four, what it is for, and
 *   "Done". The code comes from the licence worker for each showing; it never sits in main.
 * - **Step 73b2a:** the `join` button reads "I have a Lablo code" and opens the link screen (link.ts:
 *   a short code and a QR code for a phone), which offers 73b1's typed code too.
 * - **Step 73b1:** "Type a Lablo code" (`join`: seats.ts's screen) with no seat, or with a seat and
 *   no code kept; "Add this TV" (`add`) with no seat and a code kept (a restore's, a failed
 *   create's, or this TV removed): 73a's create with the kept code, which the server takes as a
 *   join, then the code screen after the parental PIN when one is set (the code was kept before:
 *   only a new code shows at once); "Your TVs" (`tvs`) with a seat and a code kept.
 */

/** The code screen's id. */
export const LICENCE_CODE_SCREEN = 'licence-code';

/** A label's characters at most (the server keeps 160 bytes of UTF-8: 40 characters at 4 bytes each). */
export const HOUSEHOLD_LABEL_MAX = 40;

/** The page's household buttons: make the code, add this TV with the kept one, type one, show it, the TVs, a new code in its place. */
export type HouseholdAction = 'make' | 'add' | 'join' | 'show' | 'tvs' | 'renew';

/**
 * "Make a Lablo code"'s (and "Add this TV"'s) state: none since the page opened, making, why it
 * didn't work (`replaced`: the kept code's licences moved to a new one), or that it did: `joined`
 * (step 73b1: this TV is on a code now, by "Add this TV" or a typed code) or `renewed` (by "Make a
 * new code").
 */
export type HouseholdMaking = 'idle' | 'making' | 'failed' | 'conflict' | 'replaced' | 'joined' | 'renewed';

/** What licence.js needs from main for the household. */
export interface HouseholdHost {
  /** The kept Lablo code (the licence worker's), `null`: none. */
  code(): Promise<string | null>;
  /** The TV, for its label: the platform and the model. */
  info(): Promise<Pick<DeviceInfo, 'platform' | 'model'>>;
  /** Whether a parental PIN is set. */
  hasPin(): Promise<boolean>;
  /** The PIN pad (main's parental control): `done` after the right PIN; closed without it, nothing. */
  ask(done: () => void): void;
  /** The household's TVs (step 73b1): the kept code's household, or `code`'s (typed). */
  seats(code: string | null): Promise<LicenceSeatsResult>;
  /** Frees `seat` and answers the TVs left (step 73b1). */
  remove(seat: string, code: string | null): Promise<LicenceSeatsResult>;
  /**
   * A pairing session in a pair worker of its own (step 73b2a: the link screen). Without it, "I
   * have a Lablo code" opens the typed code's screen.
   */
  pairing?(): PairSession;
  /** The API's base, which the link's codes are on (with `pairing`), and the website's page of "Buy on your phone" (step 78w4b2a). */
  readonly base?: string;
  /** The app's language tag (`document.documentElement.lang`), for the website's page (step 78w4b2a; none: English). */
  lang?(): string;
  /**
   * Sends the kept Lablo code to a new TV's link code (step 73b2b2: Your TVs › "Add a TV", the
   * licence worker's `link`). Without it and `linkProgress`, Your TVs has no "Add a TV".
   */
  link?(pairCode: string): Promise<LicenceLinkResult>;
  /** How far the code sent to `pairCode` got (the licence worker's `linkProgress`). */
  linkProgress?(pairCode: string): Promise<LicenceLinkProgress>;
  /**
   * The kept household's id (step 74a3: the licence worker's `householdId`, `null` with none kept),
   * which a store's purchase names (Samsung's `CustomID`). Without it the page has no Buy screen.
   */
  id?(): Promise<string | null>;
  /**
   * What one of Samsung Checkout's lists needs from our server (step 76a2: the licence worker's
   * `samsungList` on the API's base). licence.js makes the Samsung store with it; without it, none.
   */
  samsungList?(ask: SamsungAsk): Promise<LicenceSamsungResult>;
  /**
   * Tells the server this TV is about to pay at Paymentwall (decision 20, step 90b1: the licence
   * worker's `paymentStart` on the API's base), so the One paid covers this TV. Without it, the
   * One covers the code's earliest-added TV that no licence covers. `product`: the upgrade, when
   * that is what Paymentwall's form sells (step 90c2), which the server may refuse (`conflict`).
   * `agreed`: the box beside the pay button (Task 10); none, the terms this TV agreed to last.
   */
  paymentStart?(product?: StoreProduct, agreed?: LicenceAgreed): Promise<LicencePaymentStartResult>;
  /** Keeps the Buy screen's box's agreement as this TV's own (Task 10: main's `answerTv` with the terms' version). */
  agree?(agreed: LicenceAgreed): Promise<unknown>;
  /** The country the TV's own store is in (main's; `null`: not known): the Buy screen's refund line where the shelf names none. */
  readonly country?: ReadonlySignal<string | null>;
  /** Lablo isn't offered in this TV's country (main's): the sync sends nothing, and its row says so. */
  readonly notOffered?: ReadonlySignal<boolean>;
  /**
   * The sync with the household (step 80f3: main's schedule, `sync/sync-schedule.ts`): its last
   * answer and when it came, whether a run is in progress, and "Keep this TV in sync". Without it,
   * Your TVs has no sync row, and nothing asks to share (share.ts): once this TV is on a code (made,
   * added or joined) the page asks, and the answer is a `keep`, whose yes makes the first sync.
   */
  readonly sync?: HouseholdSync;
}

/** What Your TVs reads of main's sync schedule (step 80f3), and where this TV's answer goes. */
export type HouseholdSync = Pick<SyncSchedule, 'last' | 'at' | 'idle' | 'keep'>;

/**
 * The household's buttons for `view`: with no seat, `make` (no code kept) or `add` (a code kept:
 * a create that failed, a restored code, or this TV removed, seats the TV with that code), then
 * `join`; with a seat and a code kept, `show`, `tvs` and `renew` (sure.ts); with a seat and no code kept (its code is
 * on the other TVs), `join`.
 */
export function householdActions(view: LicenceView | null): HouseholdAction[] {
  if (view === null) return [];
  if (view.seats === 0) return [view.household ? 'add' : 'make', 'join'];
  return view.household ? ['show', 'tvs', 'renew'] : ['join'];
}

/** This TV's label in the household: its brand and model, at most `HOUSEHOLD_LABEL_MAX` characters. */
export function seatLabel(info: Pick<DeviceInfo, 'platform' | 'model'>): string {
  const brand = info.platform === 'tizen' ? 'Samsung' : info.platform === 'webos' ? 'LG' : '';
  const label = brand === '' ? info.model : info.model === '' ? brand : brand + ' ' + info.model;
  if (label === '') return 'TV';
  return label.length > HOUSEHOLD_LABEL_MAX ? label.slice(0, HOUSEHOLD_LABEL_MAX) : label;
}

/** The household's line on the page: how making went, else what the code is for, or that it isn't kept here. */
export interface HouseholdLine {
  readonly text: string;
  /** A status's tone (`null`: a plain line). */
  readonly tone: 'info' | 'warn' | null;
}

/** `adding`: the making is "Add this TV"'s (step 73b1), worded as an add. */
export function householdLine(i18n: AppI18n, view: LicenceView | null, making: HouseholdMaking, adding = false): HouseholdLine | null {
  const { t } = i18n;
  if (making === 'making') return { text: t(adding ? 'licence.adding' : 'licence.making'), tone: 'info' };
  if (making === 'failed') return { text: t(adding ? 'licence.addFailed' : 'licence.makeFailed'), tone: 'warn' };
  if (making === 'conflict') return { text: t('licence.makeConflict'), tone: 'warn' };
  if (making === 'replaced') return { text: t('licence.replaced'), tone: 'warn' };
  if (view === null) return null;
  // Only while the TV has a seat: one removed since (Your TVs) reads as below.
  if ((making === 'joined' || making === 'renewed') && view.seats > 0) return { text: t(making === 'joined' ? 'licence.joined' : 'licence.renewed'), tone: 'info' };
  if (view.seats === 0) return { text: t(view.household ? 'licence.codeKept' : 'licence.about'), tone: null };
  return view.household ? null : { text: t('licence.codeElsewhere'), tone: null };
}
