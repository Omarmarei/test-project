/** This TV's own answers (tv-answers.ts) in `kv`: read, one kept beside the others, or one forgotten. Worker code. */
import { onSuccess } from './idb';
import type { TvAnswer, TvAnswers, TvQuestion } from './tv-answers';
import { TV_ANSWERS_KEY, readTvAnswers } from './tv-answers';

/** Reads the answers in a running transaction over `kv`. */
export function getTvAnswers(kv: IDBObjectStore, then: (answers: TvAnswers) => void): void {
  onSuccess(kv.get(TV_ANSWERS_KEY), (stored) => then(readTvAnswers(stored)));
}

/** Keeps `answer` for each of `questions` in a running read-write transaction over `kv`, the others as they are. */
export function putTvAnswer(kv: IDBObjectStore, questions: readonly TvQuestion[], answer: TvAnswer, then?: (answers: TvAnswers) => void): void {
  getTvAnswers(kv, (kept) => {
    const next: { -readonly [K in keyof TvAnswers]: TvAnswers[K] } = { ...kept };
    for (let i = 0; i < questions.length; i++) next[questions[i]!] = answer;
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
