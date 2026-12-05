import type { SyncRunResult } from '@lablo/data/client';

/**
 * Main's half of a sync's apply (RELAY step 80f2, ADR-018 §G "Apply"). The sync worker has
 * committed the household's changes to the profile (step 80f1) and the query worker has read them
 * (`DataEngine.syncNow`); here the rest of the app catches up, for any answer whose commits
 * changed a section (`synced`, and the commits a `too-large` or `failed` run made before it
 * stopped):
 *
 * - **Sources removed:** each loses its catalog (`DataEngine.removeSource`: the profile already
 *   lacks it), one after another with no refresh running (main's `quiet`). A removal that fails is
 *   logged and the others still go. The refresh schedule starts again after the hold, and its first
 *   check loads any source that was added.
 * - **Sources added** (none removed): the refresh schedule's pass now, with the catalogs: a source
 *   with no catalog is due (`catalogRefreshDue`). As in every scheduled refresh, a file from the
 *   phone is never read, and a source without its login is refused before any request.
 * - **Guides added or removed** (no source either way): the schedule's guides pass now (a new guide
 *   is due at once, a removed one is deleted).
 * - **Then** the app reads the changed profile (`told`: the screens, the backup, and when
 *   `settings` changed, the prayer times and "My teams"' reminders).
 *
 * While the schedule is held or stopped, `refresh` does nothing: its next start checks the catalogs
 * and guides the same way.
 */

export interface SyncApplyHost {
  /** Deletes a removed source's catalog (`DataEngine.removeSource`). */
  removeSource(src: string): Promise<unknown>;
  /** Runs `job` with the refreshes held and none running (main's `quiet`). */
  quiet<T>(job: () => Promise<T>): Promise<T>;
  /** The refresh schedule's pass now (`RefreshScheduler.refreshNow`): with the catalogs, or the guides only. */
  refresh(catalogs: boolean): void;
  /** The app reads the changed profile; `settings`: that section changed. */
  told(settings: boolean): void;
}

/** Applies `answer` (the sync schedule's `last`). Rejects only when the host throws (a failed removal is logged). */
export async function applySync(answer: SyncRunResult | null, host: SyncApplyHost): Promise<void> {
  if (answer === null || !('changed' in answer)) return;
  const { sections, sources, guides } = answer.changed;
  if (sections.length === 0) return;
  if (sources.removed.length > 0) {
    await host.quiet(async () => {
      for (const src of sources.removed) await host.removeSource(src).catch((error: unknown) => console.warn('A source the sync removed kept its catalog', error));
    });
  } else if (sources.added.length > 0 || guides.added.length > 0 || guides.removed.length > 0) {
    host.refresh(sources.added.length > 0);
  }
  host.told(sections.indexOf('settings') !== -1);
}
