/** This TV's own answers (tv-answers.ts) in `kv`: read, one kept beside the others, or one forgotten. Worker code. */
import { onSuccess } from './idb';
import type { TvAgreement, TvAnswer, TvAnswers, TvQuestion, TvText } from './tv-answers';
import { TV_ANSWERS_KEY, readTvAnswers } from './tv-answers';

/** Reads the answers in a running transaction over `kv`. */
export function getTvAnswers(kv: IDBObjectStore, then: (answers: TvAnswers) => void): void {
  onSuccess(kv.get(TV_ANSWERS_KEY), (stored) => then(readTvAnswers(stored)));
}

/** What was said to each text named: its version, or absent where nothing was. */
export type TvTexts = { readonly [K in TvText]?: string };

/**
 * Keeps `answer` for each of `questions` in a running read-write transaction over `kv`, and what was
 * said to each of `texts` (not sent yet), the others as they are.
 */
export function putTvAnswer(kv: IDBObjectStore, questions: readonly TvQuestion[], answer: TvAnswer, then?: (answers: TvAnswers) => void, texts: TvTexts = {}): void {
  getTvAnswers(kv, (kept) => {
    const next: { -readonly [K in keyof TvAnswers]: TvAnswers[K] } = { ...kept };
    for (let i = 0; i < questions.length; i++) next[questions[i]!] = answer;
    for (const text in texts) {
      const version = texts[text as TvText];
      if (version !== undefined) next[text as TvText] = { version, lang: answer.lang, at: answer.at, sentFor: null };
    }
    kv.put(next, TV_ANSWERS_KEY);
    if (then !== undefined) then(next);
  });
}

/** Forgets the answer to `question` in a running read-write transaction over `kv`, the others as they are: it counts as not asked. */
export function forgetTvAnswer(kv: IDBObjectStore, question: TvQuestion): void {
  getTvAnswers(kv, (kept) => {
    if (kept[question] === undefined) return;
    const next: { -readonly [K in keyof TvAnswers]: TvAnswers[K] } = { ...kept };
    delete next[question];
    kv.put(next, TV_ANSWERS_KEY);
  });
}

/** A text whose answer the server has now: it was sent as it stood in `said`. */
export interface TvSent {
  readonly text: TvText;
  readonly said: TvAgreement;
}

/** Notes in a running read-write transaction over `kv` that the server has each of `sent` under the number `tvIdHash`; one answered again meanwhile stays unsent. */
export function markTvSent(kv: IDBObjectStore, sent: readonly TvSent[], tvIdHash: string): void {
  getTvAnswers(kv, (kept) => {
    const next: { -readonly [K in keyof TvAnswers]: TvAnswers[K] } = { ...kept };
    for (let i = 0; i < sent.length; i++) {
      const { text, said } = sent[i]!;
      const now = kept[text];
      if (now !== undefined && now.version === said.version && now.at === said.at) next[text] = { version: now.version, lang: now.lang, at: now.at, sentFor: tvIdHash };
    }
    kv.put(next, TV_ANSWERS_KEY);
  });
}
