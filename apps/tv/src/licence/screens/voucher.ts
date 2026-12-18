import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { DeviceInfo } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import { codeTyped } from '../../onboarding/code-text';
import { seatLabel } from './household';
import type { LicenceSource } from './licence-page';

/**
 * "I have a voucher" (RELAY step 74a3, decision 4: closed-beta testers and store reviewers get a
 * free licence by voucher), licence.js's screen over the Buy screen:
 *
 * - the own keyboard's field (`codeTyped`: upper case, in groups of four, as "Type a Lablo code"),
 *   then "Redeem" and "Close" (T11, as Back). OK on "Redeem" checks the field first (`voucherProblem`): text that can't be a voucher
 *   puts its problem under the field and the focus back on it, and no run starts;
 * - a voucher that reads (`readVoucher`: 12 Crockford characters, I and L read as 1, O as 0) is a
 *   licence run on main's schedule (`checkNow({voucher})`), in place of the check. While it runs:
 *   "Redeeming your voucher…" and "Close"; Back or Close leaves, and the run goes on (its answer
 *   sets the view);
 * - it gave a licence that was paid for (a website's code: a One or a Home) to a TV on no Lablo
 *   code, with none kept: the code is made next, as a store's purchase makes it, so that the
 *   licence can be taken to another TV; the Buy screen's end then shows it. A create that fails
 *   changes nothing: the licence is this TV's, and the page offers "Make a Lablo code";
 * - it works: the screen closes (when on top) and `redeemed` closes the Buy screen; the page thanks
 *   when the answer is a licence (step 74b: a reviewer's `lock` code is taken but gives none);
 *   it doesn't: a line under the field, the focus on the field (`unknown`: no such voucher;
 *   `used`: used already; `country`: a website code locked to another country, step 90e) or on
 *   the button (`failed`).
 *
 * licence.js code (a lazy file): main-safe.
 */

export const LICENCE_VOUCHER_SCREEN = 'licence-voucher';
/** The field's input (the text editor finds it by this DOM id). */
export const VOUCHER_FIELD = 'licence-voucher-code';
/** A voucher's characters (protocol's `voucherCode`, which licence.js doesn't load). */
export const VOUCHER_LENGTH = 12;

/** The screen's state: the field and its button, or a voucher being redeemed. */
export type VoucherPhase = 'typing' | 'redeeming';
/** Why the typed text can't be a voucher. */
export type VoucherProblem = 'required' | 'length' | 'invalid';
/** Why a voucher wasn't taken: none has the code, it was used, it is for another country's TVs (step 90e), it is past its redeem-by date (step 94d1), we stopped it (terms 9.3), or the run failed. */
export type VoucherNotice = 'unknown' | 'used' | 'stopped' | 'country' | 'expired' | 'blocked' | 'failed';
/** The screen's buttons. */
export type VoucherAction = 'redeem' | 'close';

/** The phase's buttons: "Redeem" then a plain "Close" (T11); while redeeming, "Close" alone. */
export function voucherActions(phase: VoucherPhase): VoucherAction[] {
  return phase === 'typing' ? ['redeem', 'close'] : ['close'];
}

/** 12 of Crockford's base32 (no I, L, O or U). */
const VOUCHER = /^[0-9A-HJKMNP-TV-Z]{12}$/;

function skipped(char: string): boolean {
  return char === ' ' || char === '-' || char === '\t' || char === '\n';
}

/** The typed text without what a person types between groups, upper case, Crockford's way: I and L as 1, O as 0. */
function plain(typed: string): string {
  let text = '';
  for (let i = 0; i < typed.length; i++) {
    const char = typed.charAt(i);
    if (skipped(char)) continue;
    const upper = char.toUpperCase();
    text += upper === 'I' || upper === 'L' ? '1' : upper === 'O' ? '0' : upper;
  }
  return text;
}

/** The voucher as support gave it, from what a person typed (`null`: it can't be one). */
export function readVoucher(typed: string): string | null {
  const code = plain(typed);
  return VOUCHER.exec(code) === null ? null : code;
}

/** Why `typed` can't be a voucher (`null`: it can). */
export function voucherProblem(typed: string): VoucherProblem | null {
  if (readVoucher(typed) !== null) return null;
  const count = plain(typed).length;
  if (count === 0) return 'required';
  return count === VOUCHER_LENGTH ? 'invalid' : 'length';
}

/** What a voucher run's answer says (`null`: it worked). */
export function voucherNotice(result: LicenceResult | null): VoucherNotice | null {
  if (result === null) return 'failed';
  if (result.failure === null) return null;
  if (result.failure === 'unknown' || result.failure === 'used' || result.failure === 'stopped' || result.failure === 'country' || result.failure === 'expired' || result.failure === 'blocked') return result.failure;
  return 'failed';
}

export interface VoucherOptions {
  readonly nav: Navigator;
  readonly licence: LicenceSource;
  /** Opens the field's edit (OK on the field). */
  readonly editor: Pick<TextEditor, 'open'>;
  /**
   * A voucher was taken (this screen closed already when it was on top). `licensed`: its answer
   * says a licence (a reviewer's `lock` code gives none: the trial ends instead, step 74b).
   * `made`: a Lablo code was made for it.
   */
  readonly redeemed: (licensed: boolean, made: boolean) => void;
  /** The TV, for its label on a code made for a paid licence. */
  readonly info: () => Promise<Pick<DeviceInfo, 'platform' | 'model'>>;
}

export interface VoucherScreen {
  /** The field's text as drawn: upper case, in groups of four. */
  readonly text: ReadonlySignal<string>;
  readonly problem: ReadonlySignal<VoucherProblem | null>;
  readonly notice: ReadonlySignal<VoucherNotice | null>;
  readonly phase: ReadonlySignal<VoucherPhase>;
  /** Each change of the field: drawn again, its problem and the last answer cleared. */
  setText(value: string): void;
  /** Pushes the screen with an empty field (a voucher still being redeemed shows as such). */
  open(): void;
}

function zones(phase: VoucherPhase): ZoneSpec[] {
  return [
    { kind: 'list', id: 'field', axis: 'vertical', count: phase === 'typing' ? 1 : 0, neighbours: { down: 'actions' } },
    // While redeeming, one button: "Close" (the run goes on).
    { kind: 'list', id: 'actions', axis: 'horizontal', count: voucherActions(phase).length, neighbours: { up: 'field' } },
  ];
}

export function createVoucher(options: VoucherOptions): VoucherScreen {
  const { nav, licence, editor } = options;
  const text = signal('');
  const problem = signal<VoucherProblem | null>(null);
  const notice = signal<VoucherNotice | null>(null);
  const phase = signal<VoucherPhase>('typing');
  let form: Screen | null = null;

  const refresh = (): void => {
    if (form !== null && form.open) for (const zone of zones(phase.peek())) form.update(zone);
  };

  const taken = (licensed: boolean, made: boolean): void => {
    batch(() => {
      text.value = '';
      phase.value = 'typing';
    });
    if (form !== null && nav.top === form) nav.pop();
    options.redeemed(licensed, made);
  };

  const answered = (result: LicenceResult | null): void => {
    const found = voucherNotice(result);
    if (found === null) {
      const { status, household } = result!;
      const licensed = status.state === 'licensed';
      if (!licensed || status.kind === 'pass' || household || status.seats > 0) taken(licensed, false);
      else
        options
          .info()
          .then((info) => licence.checkNow({ label: seatLabel(info) }))
          .then(
            (made) => taken(true, made !== null && made.failure === null),
            (error: unknown) => {
              console.warn('The Lablo code for the voucher was not made', error);
              taken(true, false);
            },
          );
      return;
    }
    batch(() => {
      notice.value = found;
      phase.value = 'typing';
    });
    refresh();
    if (form === null || nav.top !== form) return;
    if (found === 'failed') form.focus('actions', 0);
    else form.focus('field', 0);
  };

  const submit = (): void => {
    const typed = text.peek();
    const found = voucherProblem(typed);
    problem.value = found;
    if (found !== null) {
      form?.focus('field', 0);
      return;
    }
    batch(() => {
      phase.value = 'redeeming';
      notice.value = null;
    });
    refresh();
    licence.checkNow({ voucher: readVoucher(typed)! }).then(answered, (error: unknown) => {
      console.warn('The voucher run failed', error);
      answered(null);
    });
  };

  return {
    text,
    problem,
    notice,
    phase,
    setText(value) {
      batch(() => {
        text.value = codeTyped(value);
        problem.value = null;
        notice.value = null;
      });
    },
    open() {
      batch(() => {
        if (phase.peek() === 'typing') text.value = '';
        problem.value = null;
        notice.value = null;
      });
      form = nav.push({
        id: LICENCE_VOUCHER_SCREEN,
        zones: zones(phase.peek()),
        initial: phase.peek() === 'typing' ? 'field' : 'actions',
        onSelect: (focus) => {
          const now = phase.peek();
          if (focus.zone === 'field' && now === 'typing') {
            // The editor's Done moves Down: onto "Redeem", whichever button was last.
            form?.remember('actions', 0);
            editor.open(VOUCHER_FIELD);
          } else if (voucherActions(now)[focus.index] === 'redeem') submit();
          else nav.pop();
        },
      });
    },
  };
}
