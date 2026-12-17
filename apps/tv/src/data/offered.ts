import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { SyncRunRequest, SyncRunResult, TvAnswerRequest, TvAnswers } from '@lablo/data/client';
import { offeredIn, saidYes } from '@lablo/data/client';
import type { Platform } from '@lablo/platform-api';
import type { HintStorage } from '../licence/licence-schedule';

/**
 * Whether Lablo is offered in this TV's country: the config's list of open countries (`offer`)
 * against the country the TV's own store is in. No list, or a country not known (yet), counts as
 * offered. The country is kept in `localStorage`, as the lock's hint is, so the next start knows it
 * before the store answers: it asks what only some countries ask (`abroadDue`) before anything is
 * sent. Where it isn't offered: setup stops after the language, and on a TV set up before the usage
 * reports, the backup and the sync send nothing (a "no" to one still reaches the server, which
 * deletes its copy).
 */
export interface Offered {
  /** The country of the TV's own store (`null`: not known yet, or the TV doesn't say). */
  readonly country: ReadonlySignal<string | null>;
  readonly notOffered: ReadonlySignal<boolean>;
  /** Asks the TV's store again (an LG takes up to 3 s); one that doesn't answer leaves the country known before. */
  read(): Promise<string | null>;
}

/** `localStorage`'s key for the country. */
export const STORE_COUNTRY_KEY = 'lablo.store.country';

export function createOffered(platform: Pick<Platform, 'storeCountry'>, offer: () => { readonly countries: readonly string[] } | null, storage: HintStorage | null = null): Offered {
  let kept: string | null = null;
  try {
    kept = storage === null ? null : storage.getItem(STORE_COUNTRY_KEY);
  } catch {
    // Not readable: known once the store answers.
  }
  const country = signal(kept);
  return {
    country,
    notOffered: computed(() => !offeredIn(offer(), country.value)),
    read: () =>
      (platform.storeCountry === undefined ? Promise.resolve(null) : platform.storeCountry()).then((found) => {
        if (found !== null) {
          country.value = found;
          try {
            storage?.setItem(STORE_COUNTRY_KEY, found);
          } catch {
            // The next start waits for the store again.
          }
        }
        return country.peek();
      }),
  };
}

/** What `offeredSync` needs from the data engine. */
export interface OfferedSyncEngine {
  syncNow(request: SyncRunRequest): Promise<SyncRunResult>;
  answerTv(request: TvAnswerRequest): Promise<TvAnswers>;
}

/**
 * The sync schedule's run: the worker's, or where Lablo isn't offered (`notOffered`) none. There a
 * switch turned is still kept as this TV's answer, and the result says whether the sync is on
 * (`none`) or off (`answers` reads the kept one).
 */
export function offeredSync(engine: OfferedSyncEngine, answers: () => Promise<TvAnswers>, notOffered: () => boolean): (request: SyncRunRequest) => Promise<SyncRunResult> {
  return (request) => {
    if (!notOffered()) return engine.syncNow(request);
    const kept = request.on === undefined ? answers() : engine.answerTv({ questions: ['sync'], yes: request.on, lang: request.lang! });
    return kept.then((said) => ({ state: saidYes(said, 'sync') ? 'none' : 'off' }));
  };
}
