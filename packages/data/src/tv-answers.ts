/**
 * This TV's own answers (`kv`'s `tv.answers`): whether its ID may start a trial, whether it keeps a
 * backup, sends usage reports, and syncs with the TVs on its code. Each is a "yes" or a "no" given
 * at this TV, with when and in which language; a question with no answer counts as a no.
 *
 * Beside them, what it said to a text that has versions (`TvText`): the terms it agreed to, and, where
 * the TV asks, that its data may be kept abroad. The licence's check sends those two once under each
 * number this TV has had there (`sentFor`; licence-service.ts).
 *
 * They are never in the profile: a backup, a typed code or another TV's sync brings a profile, and
 * none of them can bring a "yes" that nobody gave here. The profile's older fields for the same
 * things (`onboarding.consent`, `telemetry`) and the older keys (`backup.off`, `sync.off`) are
 * neither read nor written.
 *
 * Read wherever it counts: each worker reads the record itself before it sends anything, and main
 * gets it raw beside the profile (`LoadedProfile.tv`). Pure, and small: main.js carries it (through
 * @lablo/data/client). The transactions over `kv` are in tv-answers-store.ts. No array spread.
 */

/** `kv`'s key for this TV's answers. */
export const TV_ANSWERS_KEY = 'tv.answers';

export type TvQuestion = 'trialId' | 'backup' | 'reports' | 'sync';

export interface TvAnswer {
  readonly yes: boolean;
  /** When it was given (this TV's clock). */
  readonly at: number;
  /** The language the question was shown in. */
  readonly lang: string;
}

/**
 * A text with versions, and what was said to it here:
 * - `agreed`: the terms, agreed to;
 * - `abroad`: the data may be kept in another country;
 * - `kept`: changed terms, where a TV with a licence keeps the old ones;
 * - `later`: changed terms, where a TV without one said "not now" (its days count from `at`);
 * - `policy`: the privacy policy, shown.
 */
export type TvText = 'agreed' | 'abroad' | 'kept' | 'later' | 'policy';

/** Which version, in which language, when (this TV's clock), and the licence number our server has it under (`null`: not sent). */
export interface TvAgreement {
  readonly version: string;
  readonly lang: string;
  readonly at: number;
  readonly sentFor: string | null;
}

export interface TvAnswers {
  readonly v: 1;
  readonly trialId?: TvAnswer;
  readonly backup?: TvAnswer;
  readonly reports?: TvAnswer;
  readonly sync?: TvAnswer;
  readonly agreed?: TvAgreement;
  readonly abroad?: TvAgreement;
  readonly kept?: TvAgreement;
  readonly later?: TvAgreement;
  readonly policy?: TvAgreement;
}

const QUESTIONS: readonly TvQuestion[] = ['trialId', 'backup', 'reports', 'sync'];
const TEXTS: readonly TvText[] = ['agreed', 'abroad', 'kept', 'later', 'policy'];

function isAnswer(value: unknown): value is TvAnswer {
  if (typeof value !== 'object' || value === null) return false;
  const { yes, at, lang } = value as Partial<TvAnswer>;
  return typeof yes === 'boolean' && typeof at === 'number' && typeof lang === 'string';
}

function isAgreement(value: unknown): value is TvAgreement {
  if (typeof value !== 'object' || value === null) return false;
  const { version, lang, at, sentFor } = value as Partial<TvAgreement>;
  return typeof version === 'string' && typeof lang === 'string' && typeof at === 'number' && (sentFor === null || typeof sentFor === 'string');
}

/** The kept record as it reads: anything malformed counts as not answered. */
export function readTvAnswers(stored: unknown): TvAnswers {
  const answers: { -readonly [K in keyof TvAnswers]: TvAnswers[K] } = { v: 1 };
  if (typeof stored !== 'object' || stored === null || (stored as { v?: unknown }).v !== 1) return answers;
  const record = stored as Record<string, unknown>;
  for (let i = 0; i < QUESTIONS.length; i++) {
    const question = QUESTIONS[i]!;
    const answer = record[question];
    if (isAnswer(answer)) answers[question] = { yes: answer.yes, at: answer.at, lang: answer.lang };
  }
  for (let i = 0; i < TEXTS.length; i++) {
    const said = record[TEXTS[i]!];
    if (isAgreement(said)) answers[TEXTS[i]!] = { version: said.version, lang: said.lang, at: said.at, sentFor: said.sentFor };
  }
  return answers;
}

/** `true` or `false` as answered here, `null` when it wasn't. */
export function answeredYes(answers: TvAnswers, question: TvQuestion): boolean | null {
  const answer = answers[question];
  return answer === undefined ? null : answer.yes;
}

/** Whether this TV said yes: no answer is a no. */
export function saidYes(answers: TvAnswers, question: TvQuestion): boolean {
  return answeredYes(answers, question) === true;
}
