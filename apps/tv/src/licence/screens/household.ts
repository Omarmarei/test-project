import type { DeviceInfo } from '@lablo/platform-api';
import type { AppI18n } from '../../i18n';
import type { LicenceView } from '../licence-schedule';

/**
 * The Lablo code on the Licence page (RELAY step 73a, ADR-016 §B; PLAN-2 §6.2): "these TVs are
 * mine", with no email. licence.js code (a lazy file).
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
 */

/** The code screen's id. */
export const LICENCE_CODE_SCREEN = 'licence-code';

/** A label's characters at most (the server keeps 160 bytes of UTF-8: 40 characters at 4 bytes each). */
export const HOUSEHOLD_LABEL_MAX = 40;

/** The page's household button: make the code, or show it. */
export type HouseholdAction = 'make' | 'show';

/** "Make a Lablo code"'s state: none since the page opened, making, or why it didn't work. */
export type HouseholdMaking = 'idle' | 'making' | 'failed' | 'conflict';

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
}

/**
 * The household's button for `view`: `make` with no seat (a code kept or not: a create that
 * failed, or a code a restore brought, seats the TV with that code), `show` with a seat and a code
 * kept, none with a seat and no code kept (its code is on the other TVs; 73b types it).
 */
export function householdAction(view: LicenceView | null): HouseholdAction | null {
  if (view === null) return null;
  if (view.seats === 0) return 'make';
  return view.household ? 'show' : null;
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

export function householdLine(i18n: AppI18n, view: LicenceView | null, making: HouseholdMaking): HouseholdLine | null {
  const { t } = i18n;
  if (making === 'making') return { text: t('licence.making'), tone: 'info' };
  if (making === 'failed') return { text: t('licence.makeFailed'), tone: 'warn' };
  if (making === 'conflict') return { text: t('licence.makeConflict'), tone: 'warn' };
  const action = householdAction(view);
  if (action === 'make') return { text: t('licence.about'), tone: null };
  return view !== null && action === null ? { text: t('licence.codeElsewhere'), tone: null } : null;
}
