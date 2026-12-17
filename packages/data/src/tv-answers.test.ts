// This TV's own answers (`tv.answers`): how the record reads, and how an answer is kept.
import { afterEach, describe, expect, it } from 'vitest';
import { getValue, openDatabase, transact } from './idb';
import { STORE } from './schema';
import { freshFactory } from './test-support';
import type { TvAnswer, TvAnswers, TvQuestion } from './tv-answers';
import { TV_ANSWERS_KEY, answeredYes, readTvAnswers, saidYes } from './tv-answers';
import { putTvAnswer } from './tv-answers-store';

const opened: IDBDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

const QUESTIONS: readonly TvQuestion[] = ['trialId', 'backup', 'reports', 'sync'];
const YES: TvAnswer = { yes: true, at: 5, lang: 'ar' };
const NO: TvAnswer = { yes: false, at: 6, lang: 'en' };

describe('readTvAnswers', () => {
  it('keeps its key (pinned: a TV that changed it would ask everything again)', () => {
    expect(TV_ANSWERS_KEY).toBe('tv.answers');
  });

  it('counts anything malformed as not answered', () => {
    const broken: unknown[] = [
      undefined,
      null,
      'x',
      7,
      [],
      {},
      { v: 2, backup: YES },
      { backup: YES },
      { v: 1, backup: true, trialId: null, reports: 'yes', sync: 1 },
      { v: 1, backup: { yes: 1, at: 5, lang: 'ar' }, trialId: { yes: true, lang: 'ar' }, reports: { yes: true, at: '5', lang: 'ar' }, sync: { yes: true, at: 5 } },
    ];
    for (const stored of broken) {
      const answers = readTvAnswers(stored);
      expect([stored, answers]).toEqual([stored, { v: 1 }]);
      for (const question of QUESTIONS) expect([saidYes(answers, question), answeredYes(answers, question)]).toEqual([false, null]);
    }
  });

  it('gives each question its own answer, a broken one beside it left out', () => {
    const answers = readTvAnswers({ v: 1, trialId: YES, backup: NO, reports: 'yes', other: YES });
    expect(answers).toEqual({ v: 1, trialId: YES, backup: NO });
    expect(QUESTIONS.map((q) => saidYes(answers, q))).toEqual([true, false, false, false]);
    expect(QUESTIONS.map((q) => answeredYes(answers, q))).toEqual([true, false, null, null]);
  });

  it('reads the agreement, and leaves a broken one out', () => {
    const agreed = { version: '2026-12', lang: 'fr', at: 9, yes: true, sentFor: null };
    expect(readTvAnswers({ v: 1, agreed })).toEqual({ v: 1, agreed });
    expect(readTvAnswers({ v: 1, agreed: { ...agreed, sentFor: 'h1' } }).agreed?.sentFor).toBe('h1');
    for (const broken of [{ ...agreed, version: 3 }, { ...agreed, sentFor: undefined }, { ...agreed, yes: 'yes' }, true]) expect(readTvAnswers({ v: 1, agreed: broken })).toEqual({ v: 1 });
  });
});

describe('putTvAnswer', () => {
  async function put(db: IDBDatabase, questions: readonly TvQuestion[], answer: TvAnswer): Promise<TvAnswers> {
    return transact<TvAnswers>(db, STORE.kv, 'readwrite', (tx, done) => putTvAnswer(tx.objectStore(STORE.kv), questions, answer, done));
  }

  it('keeps the answer for the questions named and leaves the others, two at once both kept', async () => {
    const db = await openDatabase(freshFactory());
    opened.push(db);
    expect(await put(db, ['trialId', 'backup'], YES)).toEqual({ v: 1, trialId: YES, backup: YES });
    await Promise.all([put(db, ['backup'], NO), put(db, ['reports'], YES)]);
    expect(await getValue(db, STORE.kv, TV_ANSWERS_KEY)).toEqual({ v: 1, trialId: YES, backup: NO, reports: YES });
  });

  it('writes over a record it cannot read', async () => {
    const db = await openDatabase(freshFactory());
    opened.push(db);
    await transact(db, STORE.kv, 'readwrite', (tx) => void tx.objectStore(STORE.kv).put('broken', TV_ANSWERS_KEY));
    expect(await put(db, ['sync'], NO)).toEqual({ v: 1, sync: NO });
  });
});
