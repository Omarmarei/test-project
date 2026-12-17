/** This TV's own answers (tv-answers.ts) in `kv`: read, and one kept beside the others. Worker code. */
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
