import type { TvAnswers } from '@lablo/data';
import { ABROAD_COUNTRIES, ABROAD_VERSION, POLICY_VERSION, TERMS_NOTICE_DAYS, TERMS_VERSION } from '@lablo/protocol/legal-version';

/**
 * What setup asks this TV, each question on its own (its answers are `tv.answers`,
 * packages/data/src/tv-answers.ts): the terms (`agree`), whether its data may be kept in another
 * country (`abroad`, only where `ABROAD_COUNTRIES` says), the free trial's use of the TV's ID
 * (`trialId`), and "Your choices" (the backup and the usage reports, one screen). `policy` tells of a
 * changed privacy policy, and asks nothing.
 *
 * A first start asks them in this order on its way to the source. A TV that has a source and lacks
 * one (its profile came back from a backup, which brings none; the terms changed) is asked what is
 * missing at its start, before the live screen: the licence chooses the TV's number there.
 *
 * Pure. main.js carries it.
 */
export type SetupQuestion = 'agree' | 'abroad' | 'policy' | 'trialId' | 'choices';

/**
 * Why the terms are asked about:
 * - `first`: this TV never agreed to any;
 * - `changed`: it agreed to older ones, and a "no" is an answer;
 * - `over`: it said "not now" to the change `TERMS_NOTICE_DAYS` ago, and has to agree to go on. Where
 *   it has a licence by now, it may still keep the old ones.
 */
export type AgreeDue = 'first' | 'changed' | 'over';

/** Whether the terms are to be asked about at `now` (this TV's clock), and why; `null`: no. */
export function agreeDue(answers: TvAnswers, now: number): AgreeDue | null {
  const { agreed, kept, later } = answers;
  if (agreed === undefined) return 'first';
  if (agreed.version === TERMS_VERSION || (kept !== undefined && kept.version === TERMS_VERSION)) return null;
  if (later === undefined || later.version !== TERMS_VERSION) return 'changed';
  return now - later.at >= TERMS_NOTICE_DAYS * 86400000 ? 'over' : null;
}

/** Whether a TV whose store is in `country` has still to say that its data may be kept in another one. */
export function abroadDue(answers: TvAnswers, country: string | null): boolean {
  return country !== null && ABROAD_COUNTRIES.indexOf(country) !== -1 && (answers.abroad === undefined || answers.abroad.version !== ABROAD_VERSION);
}

/**
 * What this TV still has to answer at `now`, in order. `trialAtStake`: a rule locks this TV, so a "no"
 * to its ID costs the free trial; where none does, the question isn't asked. `country`: its store's.
 */
export function missingQuestions(answers: TvAnswers, now: number, trialAtStake: boolean, country: string | null): readonly SetupQuestion[] {
  const missing: SetupQuestion[] = [];
  if (agreeDue(answers, now) !== null) missing.push('agree');
  if (abroadDue(answers, country)) missing.push('abroad');
  // (A first "I agree" comes with today's policy, so nothing has changed for it.)
  if (answers.agreed !== undefined && (answers.policy === undefined || answers.policy.version !== POLICY_VERSION)) missing.push('policy');
  if (trialAtStake && answers.trialId === undefined) missing.push('trialId');
  if (answers.backup === undefined || answers.reports === undefined) missing.push('choices');
  return missing;
}
