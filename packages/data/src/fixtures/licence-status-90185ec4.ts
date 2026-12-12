import type { LicenceTokenDoc } from '@lablo/protocol/licence';
import { RULE_DAY_MS, trialEndsAt } from '@lablo/protocol/rules';
import type { PolicyLicence } from '../config-policy';

/**
 * `licenceStatus` as builds before RELAY step 94c4 read a token: a frozen copy from commit
 * 90185ec4 (`packages/data/src/licence-state.ts`, `main` before step 94c), so a test can show what
 * such a TV makes of a blocked TV's token once its schema (`licenceTokenDocSchema3da5dda5`, in
 * protocol's fixtures) has dropped `blocked`. Never update it: the point is that it doesn't move
 * with the repo's code. (Tag `v1` has no licence at all: it never checks, so it never locks.)
 */
type Reason = 'over' | 'unchecked' | 'no-trial';

export interface LicenceStatus90185ec4 {
  state: 'trial' | 'licensed' | 'locked' | 'exempt';
  ends: number | null;
  reason: Reason | null;
  seats: number;
  now: number;
  changesAt: number | null;
  kind?: 'one' | 'home' | 'pass';
  code?: LicenceTokenDoc['codeLicence'];
}

export interface LicenceStatusInput90185ec4 {
  policy: PolicyLicence | null;
  token: LicenceTokenDoc | null;
  first: number;
  now: number;
  trial?: boolean;
}

function status(state: LicenceStatus90185ec4['state'], ends: number | null, reason: Reason | null, seats: number, now: number, changesAt: number | null): LicenceStatus90185ec4 {
  return { state, ends, reason, seats, now, changesAt };
}

function earlier(a: number, b: number | null): number {
  return b !== null && b < a ? b : a;
}

function withCode(found: LicenceStatus90185ec4, code: LicenceTokenDoc['codeLicence']): LicenceStatus90185ec4 {
  if (code !== undefined) found.code = code;
  return found;
}

function fromToken(token: LicenceTokenDoc, now: number, holds: number, refused: Reason): LicenceStatus90185ec4 {
  const seats = token.seats;
  const code = token.codeLicence;
  if (token.state === 'trial') {
    if (now >= token.trialEnds) return withCode(status('locked', null, 'over', seats, now, holds), code);
    return withCode(status('trial', token.trialEnds, null, seats, now, earlier(holds, token.trialEnds)), code);
  }
  if (token.state === 'licensed') {
    const licence = token.licence;
    let found: LicenceStatus90185ec4;
    if (licence.kind !== 'pass') found = status('licensed', null, null, seats, now, holds);
    else if (now >= licence.until) return withCode(status('locked', null, 'over', seats, now, holds), code);
    else found = status('licensed', licence.until, null, seats, now, earlier(holds, licence.until));
    found.kind = licence.kind;
    return withCode(found, code);
  }
  if (token.state === 'locked') return withCode(status('locked', null, refused, seats, now, holds), code);
  return withCode(status('exempt', null, null, seats, now, holds), code);
}

export function licenceStatus90185ec4(input: LicenceStatusInput90185ec4): LicenceStatus90185ec4 {
  const { policy, token, now } = input;
  if (policy === null) return status('exempt', null, null, 0, now, null);
  const noTrial = input.trial === false && policy.neverOnline !== true;
  if (token !== null) {
    const holds = token.expiresAt + policy.graceDays * RULE_DAY_MS;
    if (now < holds) return fromToken(token, now, holds, noTrial ? 'no-trial' : 'over');
    if (policy.lockFrom === null && token.state !== 'trial' && token.state !== 'locked') return status('exempt', null, null, token.seats, now, null);
    return status('locked', null, 'unchecked', token.seats, now, null);
  }
  if (policy.lockFrom === null) return status('exempt', null, null, 0, now, null);
  const ends = trialEndsAt(input.first, policy.lockFrom, noTrial ? 0 : policy.trialDays);
  if (now >= ends) return status('locked', null, noTrial ? 'no-trial' : 'unchecked', 0, now, null);
  return status('trial', ends, null, 0, now, ends);
}
