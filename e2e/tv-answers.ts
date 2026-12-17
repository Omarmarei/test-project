import type { Page } from '@playwright/test';
import type { TvQuestion } from '@lablo/data';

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
