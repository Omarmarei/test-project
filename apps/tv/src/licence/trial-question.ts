import type { ConfigResult, PolicyLicence } from '@lablo/data/client';
import type { HintStorage } from './licence-schedule';
import { licencePolicyOf, trialWeeksAtStake } from './licence-schedule';

/**
 * The free trial's question and the licence: a TV's licence number is chosen once, at the licence's
 * first run (the one made from its ID, or a random one), so the question comes before that run.
 *
 * - **`trialWeeks`:** what the question says, once the config has answered for this start.
 * - **`heldPolicy`:** until this TV has answered, the licence works as with no policy: open, no
 *   check, and no number chosen.
 * - **The note** (`localStorage`, as the lock's hint): a rule that locks TVs came while this TV had
 *   no answer (none was asked for at its setup), so its next start asks first. Lost with the
 *   storage, the same rule writes it again. A start without it waits for no config.
 */

/** `localStorage`'s key for the note. */
export const TRIAL_ASK_KEY = 'lablo.trial.ask';

/**
 * The weeks of the free trial at stake (0: under one), `null` where no rule locks this TV, or
 * `undefined` while this start's config isn't known: neither a kept copy nor the fetch's answer.
 */
export function trialWeeks(last: ConfigResult | null, neverOnline: boolean): number | null | undefined {
  if (last === null || (last.status === 'none' && last.failure === null)) return undefined;
  return trialWeeksAtStake(licencePolicyOf(last, neverOnline));
}

/** The weeks a start goes by when its config takes too long: the never-online trial where the build has one, else none. */
export function trialWeeksUnknown(neverOnline: boolean): number | null {
  return neverOnline ? trialWeeksAtStake(undefined) : null;
}

/** The policy the licence runs with: none until this TV has said whether its ID may start a trial. */
export function heldPolicy(policy: PolicyLicence | null | undefined, answered: boolean): PolicyLicence | null | undefined {
  return answered || policy === undefined ? policy : null;
}

/** Whether an earlier start left the note (`false` where the storage can't be read). */
export function readTrialAsk(storage: HintStorage | null): boolean {
  try {
    return storage !== null && storage.getItem(TRIAL_ASK_KEY) === '1';
  } catch {
    return false;
  }
}

/** Leaves the note, or takes it away (best effort). */
export function keepTrialAsk(storage: HintStorage | null, ask: boolean): void {
  try {
    if (storage === null) return;
    if (ask) storage.setItem(TRIAL_ASK_KEY, '1');
    else storage.removeItem(TRIAL_ASK_KEY);
  } catch {
    // Asked at a later start, once the rule writes it again.
  }
}
