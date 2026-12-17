import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { TvQuestion } from '@lablo/data';
import type { RemoteDriver } from './remote-driver';

/**
 * This TV's own answers (`kv`'s `tv.answers`, packages/data/src/tv-answers.ts) in the browser walks:
 * the backup, the usage reports and the sync send nothing without a "yes" given at the TV.
 *
 * Onboarding's "Allow" gives the trial's and the backup's by keys (`toSourceTypes`). The others have
 * a switch in Settings: telemetry.spec.ts turns the reports on there, licence-seats-api.spec.ts the
 * sync and backup-settings.spec.ts the backup, so each wire is proved by keys; the rest write the
 * record with `answerOnTv`. Main reads the reports' answer only at its start: reload after writing it.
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

/**
 * A TV that said yes to the reports before its first source: the start URL (`query`), the language
 * and the disclaimer by keys (they make the profile), then the answer. The next start reads it.
 */
export async function agreeToReports(remote: RemoteDriver, query: string): Promise<void> {
  const { page } = remote;
  await page.goto(`${remote.start}?${query}`);
  await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
  await expect.poll(() => remote.focusPath()).toMatch(/^language\/languages\//);
  await remote.go('OK', 'disclaimer/actions/0');
  await remote.go('OK', 'consent/actions/0');
  await answerOnTv(page, ['reports'], true);
}

/**
 * A start after a restore, on "Welcome back": the backup brought the profile and no answer of this
 * TV's, so it says yes to the trial's and the backup's use of its ID here, before the live screen
 * (the licence chooses its key there).
 */
export async function allowOnWelcome(page: Page): Promise<void> {
  await expect(page.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome', { timeout: 30_000 });
  expect(await answersOnTv(page)).toEqual({});
  await answerOnTv(page, ['trialId', 'backup'], true);
}
