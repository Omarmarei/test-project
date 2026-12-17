// This TV's own answers (`tv.answers`): how the record reads, and how an answer is kept.
import { afterEach, describe, expect, it } from 'vitest';
import { getValue, openDatabase, transact } from './idb';
import { STORE } from './schema';
import { freshFactory } from './test-support';
import type { TvAgreement, TvAnswer, TvAnswers, TvQuestion, TvText } from './tv-answers';
import { TV_ANSWERS_KEY, answeredYes, readTvAnswers, saidYes } from './tv-answers';
import type { TvTexts } from './tv-answers-store';
import { markTvSent, putTvAnswer } from './tv-answers-store';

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

  it('reads what was said to each text, and leaves a broken one out', () => {
    const said: TvAgreement = { version: '2026-12-16', lang: 'fr', at: 9, sentFor: null };
    const texts: readonly TvText[] = ['agreed', 'abroad', 'kept', 'later', 'policy'];
    for (const text of texts) {
      expect(readTvAnswers({ v: 1, [text]: said })).toEqual({ v: 1, [text]: said });
      expect(readTvAnswers({ v: 1, [text]: { ...said, sentFor: 'h1' } })[text]?.sentFor).toBe('h1');
      for (const broken of [{ ...said, version: 3 }, { ...said, sentFor: undefined }, { ...said, at: '9' }, { ...said, lang: null }, true, null]) expect(readTvAnswers({ v: 1, [text]: broken })).toEqual({ v: 1 });
    }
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

  it('keeps what was said to each text named, not sent yet, beside the answers', async () => {
    const db = await openDatabase(freshFactory());
    opened.push(db);
    const say = (texts: TvTexts, answer: TvAnswer): Promise<TvAnswers> => transact<TvAnswers>(db, STORE.kv, 'readwrite', (tx, done) => putTvAnswer(tx.objectStore(STORE.kv), [], answer, done, texts));
    await put(db, ['backup'], NO);
    const agreed = { version: '2026-12-16', lang: 'ar', at: 5, sentFor: null };
    expect(await say({ agreed: '2026-12-16', policy: '2026-12-01', abroad: undefined }, YES)).toEqual({ v: 1, backup: NO, agreed, policy: { ...agreed, version: '2026-12-01' } });
    // Said again: the new one, to be sent again; the others stay.
    await transact(db, STORE.kv, 'readwrite', (tx) => markTvSent(tx.objectStore(STORE.kv), [{ text: 'agreed', said: agreed }], 'h1'));
    expect((await say({ later: '2027-05-01' }, NO)).agreed).toEqual({ ...agreed, sentFor: 'h1' });
    expect((await say({ agreed: '2027-05-01' }, NO)).agreed).toEqual({ version: '2027-05-01', lang: 'en', at: 6, sentFor: null });
  });

  it('marks as sent only what is still as it was sent', async () => {
    const db = await openDatabase(freshFactory());
    opened.push(db);
    const now = { version: '2026-12-16', lang: 'ar', at: 5, sentFor: null };
    const mark = async (said: TvAgreement): Promise<unknown> => {
      await transact(db, STORE.kv, 'readwrite', (tx) => void tx.objectStore(STORE.kv).put({ v: 1, backup: NO, agreed: now }, TV_ANSWERS_KEY));
      await transact(db, STORE.kv, 'readwrite', (tx) => markTvSent(tx.objectStore(STORE.kv), [{ text: 'agreed', said }, { text: 'abroad', said }], 'h1'));
      return getValue(db, STORE.kv, TV_ANSWERS_KEY);
    };
    expect(await mark(now)).toEqual({ v: 1, backup: NO, agreed: { ...now, sentFor: 'h1' } });
    // Answered again while the check was on its way: that one still has to go.
    expect(await mark({ ...now, at: 4 })).toEqual({ v: 1, backup: NO, agreed: now });
    expect(await mark({ ...now, version: '2026-01-01' })).toEqual({ v: 1, backup: NO, agreed: now });
  });

  it('writes over a record it cannot read', async () => {
    const db = await openDatabase(freshFactory());
    opened.push(db);
    await transact(db, STORE.kv, 'readwrite', (tx) => void tx.objectStore(STORE.kv).put('broken', TV_ANSWERS_KEY));
    expect(await put(db, ['sync'], NO)).toEqual({ v: 1, sync: NO });
  });
});
