import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { TvAgreement, TvAnswers, TvQuestion, TvText } from '@lablo/data';
import { stripIsolates } from '../packages/core/src/bidi';
import type { RemoteDriver } from './remote-driver';

/**
 * The box beside the pay button (legal Task 10): OK on an offer, or on "Buy on your phone", opens
 * it with its "I agree and pay" focused (`licence-buy/actions/0`). Checks that the box shows (and,
 * given `pay`, that its button says so, bidi marks aside), then presses OK on that button: the
 * payment goes on as the offer's own OK did before.
 */
export async function agreeAndPay(remote: RemoteDriver, pay?: string): Promise<void> {
  const page = remote.page;
  await remote.expectFocus('licence-buy/actions/0');
  await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'agree');
  await expect(page.getByTestId('licence-buy-box')).toBeVisible();
  if (pay !== undefined) await expect.poll(async () => stripIsolates((await page.getByTestId('licence-buy-pay').textContent()) ?? '')).toBe(pay);
  await remote.press('OK');
}

/**
 * This TV's own answers (`kv`'s `tv.answers`, packages/data/src/tv-answers.ts) in the browser walks:
 * the backup, the usage reports and the sync send nothing without a "yes" given at the TV.
 *
 * Setup asks about the trial, the backup and the reports by keys (onboard.ts, `answerQuestions`). The
 * last two and the sync have a switch in Settings too: telemetry.spec.ts turns the reports on there,
 * licence-seats-api.spec.ts the sync and backup-settings.spec.ts the backup, so each wire is proved
 * by keys; a walk that only needs the answer writes the record with `answerOnTv`. Main reads the
 * reports' answer only at its start: reload after writing it.
 */

/** Writes this answer to each of `questions` in the app's `kv`, the others kept as they are. The app has opened the database before. */
export function answerOnTv(page: Page, questions: readonly TvQuestion[], yes: boolean): Promise<void> {
  return page.evaluate(
    ({ questions, yes }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('kv', 'readwrite');
          const kv = tx.objectStore('kv');
          const read = kv.get('tv.answers');
          read.onsuccess = () => {
            const record: Record<string, unknown> = { v: 1, ...(read.result as Record<string, unknown> | undefined) };
            for (const question of questions) record[question] = { yes, at: Date.now(), lang: 'en' };
            kv.put(record, 'tv.answers');
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('aborted'));
        };
      }),
    { questions, yes },
  );
}

/** Writes `texts` (what was said to which version of the terms, and the others) over the record's own; `null` takes one out. */
export function textsOnTv(page: Page, texts: Partial<Record<TvText, Partial<TvAgreement> | null>>): Promise<void> {
  return page.evaluate(
    (changes) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('kv', 'readwrite');
          const kv = tx.objectStore('kv');
          const read = kv.get('tv.answers');
          read.onsuccess = () => {
            const record: Record<string, unknown> = { v: 1, ...(read.result as Record<string, unknown> | undefined) };
            for (const [text, change] of Object.entries(changes)) {
              if (change === null) delete record[text];
              else record[text] = { version: '', lang: 'en', at: Date.now(), sentFor: null, ...(record[text] as object | undefined), ...change };
            }
            kv.put(record, 'tv.answers');
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    texts,
  );
}

/** The whole record as kept: the texts with their versions too. */
export function storedAnswers(page: Page): Promise<Partial<TvAnswers>> {
  return page.evaluate(
    () =>
      new Promise<Partial<TvAnswers>>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db.transaction('kv').objectStore('kv').get('tv.answers');
          read.onsuccess = () => {
            db.close();
            resolve((read.result as Partial<TvAnswers> | undefined) ?? {});
          };
          read.onerror = () => reject(read.error);
        };
      }),
  );
}

/** What this TV answered: `true` or `false` for each question answered, nothing for the others. */
export function answersOnTv(page: Page): Promise<Partial<Record<TvQuestion, boolean>>> {
  return page.evaluate(
    () =>
      new Promise<Partial<Record<TvQuestion, boolean>>>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db.transaction('kv').objectStore('kv').get('tv.answers');
          read.onsuccess = () => {
            db.close();
            const said: Partial<Record<TvQuestion, boolean>> = {};
            for (const [question, answer] of Object.entries((read.result as Record<string, { yes?: unknown }> | undefined) ?? {})) {
              if (typeof answer.yes === 'boolean') said[question as TvQuestion] = answer.yes;
            }
            resolve(said);
          };
          read.onerror = () => reject(read.error);
        };
      }),
  );
}

/**
 * "Share with the TVs on your Lablo code?", which licence.js asks once this TV is on a code: up with
 * the focus on "Share", then a yes, or "Not now" (`next`: the key towards it, Left in Arabic).
 */
export async function answerShare(remote: RemoteDriver, yes: boolean, next: 'RIGHT' | 'LEFT' = 'RIGHT'): Promise<void> {
  await remote.expectFocus('licence-share/actions/0', 60_000);
  if (!yes) await remote.go(next, 'licence-share/actions/1');
  await remote.press('OK');
  await expect(remote.page.getByTestId('licence-share')).toHaveCount(0);
}

/** A phone's source on the pairing screen: the question names `named` (its server's host, or its file), and "Add" starts the load. */
export async function addFromPhone(remote: RemoteDriver, named: string): Promise<void> {
  const pair = remote.page.getByTestId('pair');
  await expect(pair).toHaveAttribute('data-view', 'confirm', { timeout: 15_000 });
  await expect(remote.page.getByTestId('pair-confirm')).toHaveText(named);
  await expect(pair).toHaveAttribute('data-sent', '');
  await remote.press('OK');
  await expect(pair).not.toHaveAttribute('data-view', 'confirm');
}
