import type { TvAnswers } from '@lablo/data';

/**
 * What setup asks this TV about itself, each question on its own (its answers are `tv.answers`,
 * packages/data/src/tv-answers.ts): the terms (`agree`), the free trial's use of the TV's ID
 * (`trialId`), and "Your choices" (the backup and the usage reports, one screen).
 *
 * A first start asks them in this order on its way to the source. A TV that has a source and no
 * answer of its own (its profile came back from a backup, which brings none) is asked what is
 * missing at its start, before the live screen: the licence chooses the TV's number there.
 *
 * Pure. main.js carries it.
 */
export type SetupQuestion = 'agree' | 'trialId' | 'choices';

/**
 * What this TV still has to answer, in order. `termsVersion`: the terms to agree to (`null`: none
 * yet). `trialAtStake`: a rule locks this TV, so a "no" to its ID costs the free trial; where none
 * does, the question isn't asked.
 */
export function missingQuestions(answers: TvAnswers, termsVersion: string | null, trialAtStake: boolean): readonly SetupQuestion[] {
  const missing: SetupQuestion[] = [];
  if (termsVersion !== null && (answers.agreed === undefined || answers.agreed.version !== termsVersion)) missing.push('agree');
  if (trialAtStake && answers.trialId === undefined) missing.push('trialId');
  if (answers.backup === undefined || answers.reports === undefined) missing.push('choices');
  return missing;
}
