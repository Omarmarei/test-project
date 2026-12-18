import type { BackupCallRequest, BackupSwitchRequest, BackupSwitchResult, LoadedProfile } from '@lablo/data';
import type { LicenceDataRequest, LicenceDataResult, LicenceEraseResult, TelemetryEraseResult } from '@lablo/data/client';
import { answeredYes } from '@lablo/data/client';
import { answersOf } from '../backup/backup-request';
import type { YourDataHost } from './your-data';

/**
 * "Your data"'s host (legal run, Task 11), built in settings.js from main's raw parts so that
 * main.js carries none of it: the data engine's calls with the API's base, the backup's own delete,
 * and "Clear this TV".
 *
 * - **The backup** is deleted the way its switch turns it off (`setBackup` with `on: false`), and
 *   only on a TV that said yes to it: one that never did has nothing on the server, and an
 *   answer it never gave isn't written for it.
 * - **Clear this TV** stops the data engine's workers, deletes the database (`DB_NAME`, `lablo`)
 *   and what little localStorage holds, then starts the app again. A delete that another
 *   connection holds up for `CLEAR_WAIT_MS` fails: the page says to turn the TV off and on.
 */

/** The data package's database (`DB_NAME`; a test pins them equal). */
export const YOUR_DATA_DB = 'lablo';
/** How long a blocked delete may wait. */
export const CLEAR_WAIT_MS = 5000;

/** The data engine's calls the page needs. */
export interface YourDataEngine {
  yourData(what: 'data', request: LicenceDataRequest): Promise<LicenceDataResult>;
  yourData(what: 'erase', request: LicenceDataRequest): Promise<LicenceEraseResult>;
  yourData(what: 'reports', request: LicenceDataRequest): Promise<TelemetryEraseResult>;
  profile(): Promise<LoadedProfile | null>;
  setBackup(request: BackupSwitchRequest): Promise<BackupSwitchResult>;
  dispose(): void;
}

/** What main gives: raw parts only. */
export interface YourDataParts {
  readonly engine: YourDataEngine;
  /** The API's and the website's origin. */
  readonly base: string;
  /** The app's language tag now (`ar-SA`). */
  lang(): string;
  /** The backup's call (main's `backupCall`). */
  backup(): Promise<BackupCallRequest>;
  /** The address to write to (settings.js adds Settings' `SUPPORT_EMAIL`). */
  readonly email: string;
  /** Starts the app again (default `location.reload()`). */
  restart?: () => void;
  /** Tests pass a fake. */
  indexedDB?: IDBFactory;
  storage?: () => Storage | null;
  wait?: (ms: number) => Promise<void>;
}

const PAGE_LANGS = ['en', 'ar', 'fr', 'es'];

/** The website's page language for a tag: its first two letters when the site has them, else English. */
export function yourDataLang(tag: string): string {
  const lang = tag.slice(0, 2).toLowerCase();
  return PAGE_LANGS.indexOf(lang) === -1 ? 'en' : lang;
}

export function yourDataHost(parts: YourDataParts): YourDataHost {
  const { engine, base } = parts;
  return {
    base,
    email: parts.email,
    lang: () => yourDataLang(parts.lang()),
    data: () => engine.yourData('data', { base }),
    erase: () => engine.yourData('erase', { base }),
    eraseReports: () => engine.yourData('reports', { base }),
    eraseBackup: () =>
      engine.profile().then((profile) => {
        if (answeredYes(answersOf(profile), 'backup') !== true) return true;
        return parts
          .backup()
          .then((call) => engine.setBackup({ ...call, on: false, lang: parts.lang() }))
          .then((switched) => switched.state === 'off' && switched.deleted);
      }),
    clear: () => clearTv(parts),
  };
}

/** "Clear this TV": see the module's comment. */
function clearTv(parts: YourDataParts): Promise<void> {
  const factory = parts.indexedDB ?? indexedDB;
  const wait = parts.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  parts.engine.dispose();
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const request = factory.deleteDatabase(YOUR_DATA_DB);
    request.onsuccess = () => {
      if (settled) return;
      settled = true;
      try {
        const storage = parts.storage === undefined ? localStorage : parts.storage();
        if (storage !== null) storage.clear();
      } catch {
        // Nothing important is kept there (CLAUDE.md): a storage that refuses changes nothing.
      }
      resolve();
      (parts.restart ?? (() => location.reload()))();
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error('The database could not be deleted'));
    };
    request.onblocked = () => {
      void wait(CLEAR_WAIT_MS).then(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Another connection holds the database'));
      });
    };
  });
}
