import { messageIn } from '../gate/gate-state';
import type { Refusal } from '../gate/gate-state';
import type { AppI18n } from '../i18n';
import type { LoadErrorCode, LoadPhase, LoadProgress } from './loader';

/**
 * The words of a source's load (RELAY step 13a), shared by onboarding's loading screen and the
 * pairing screen's (step 31c2a).
 */

type Translate = AppI18n['t'];

/** Why a load failed, in words; a file from the phone (step 31d2b1) has its own words where a link's would be wrong. */
export function errorText(t: Translate, code: LoadErrorCode, status: number | null, file = false): string {
  if (code === 'file') return t('error.file');
  if (file && code === 'format') return t('error.fileFormat');
  if (file && code === 'network') return t('error.fileNetwork');
  if (code === 'http') return t('error.http', { status: status ?? 0 });
  if (code === 'auth') return t('error.auth');
  if (code === 'expired') return t('error.expired');
  if (code === 'blocked') return t('error.blocked');
  if (code === 'blocklisted') return t('error.blocklisted');
  if (code === 'network') return t('error.network');
  if (code === 'format') return t('error.format');
  if (code === 'empty') return t('error.empty');
  if (code === 'storage') return t('error.storage');
  return t('error.other');
}

/** The config's refusal (step 30c2b): the rule's own words in the UI's language, else the catalog's. */
export function refusalText(i18n: AppI18n, refusal: Refusal): string {
  const message = refusal.message;
  return message === null ? i18n.t('error.refused') : messageIn(message, i18n.locale.language);
}

/**
 * A second try may fix the failure (S8, step 96g2): the connection, the server's status, the TV's
 * storage, or what has no words. Then "Try again" leads the failed screen (primary, focused); for
 * the rest (a refused login, an expired or blocked account, a list that isn't one or is empty, a
 * refused server, the config's refusal, a phone file the TV can't open) the details must change,
 * so "Edit details" (or the pair page's "Show a new code") leads.
 */
export function retryFirst(code: LoadErrorCode | 'refused'): boolean {
  return code === 'network' || code === 'http' || code === 'other' || code === 'storage';
}

/**
 * The index of the failed screen's lead button (S8): every failed screen puts "Edit details" (or
 * "Show a new code") at 0 and "Try again" at 1, and leads with "Try again" only when `retryFirst`.
 */
export function failedLead(code: LoadErrorCode | 'refused'): 0 | 1 {
  return retryFirst(code) ? 1 : 0;
}

/** A source's title words while it loads, after it failed, and once it is in (S8). */
export type SourceWords = 'loading' | 'failed' | 'done';

/**
 * The words naming the source being added (S8): its name when one was typed or sent (`named`),
 * else "your source" (the stored name is then the server's host, or `pair.fileName`).
 */
export function sourceText(t: Translate, words: SourceWords, name: string, named: boolean): string {
  if (words === 'loading') return named ? t('loading.title', { name }) : t('loading.titleYours');
  if (words === 'failed') return named ? t('loading.failed', { name }) : t('loading.failedYours');
  return named ? t('done.body', { name }) : t('done.bodyYours');
}

/** What the load is doing, in words; the guide's programmes once it has kept some (S9, step 96g3). */
export function phaseText(t: Translate, phase: LoadPhase, items: number, kept = 0): string {
  if (phase === 'checking') return t('loading.checking');
  if (phase === 'saving') return t('loading.saving');
  if (phase === 'guide') return kept > 0 ? t('loading.guideCount', { n: kept }) : t('loading.guide');
  return t('loading.download', { n: items });
}

/**
 * How much of the load is done, for its bar (S9, step 96g3): `null` while nobody knows (no
 * length from the server, or none read yet), so the bar moves without claiming a share.
 */
export function loadFraction(progress: LoadProgress | null): number | null {
  return progress !== null && progress.total !== null && progress.total > 0 ? progress.bytes / progress.total : null;
}

/** The long phases (S9): the screens add "Big lists can take a minute." under the status. */
export function slowPhase(phase: LoadPhase): boolean {
  return phase === 'download' || phase === 'guide';
}
