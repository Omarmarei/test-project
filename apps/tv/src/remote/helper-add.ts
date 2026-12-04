import type { ReadonlySignal } from '@preact/signals';
import type { RelayAddPayload, RelayAddStatus } from '@lablo/protocol/relay-frames';
import type { Refusal } from '../gate/gate-state';
import type { LoadResult, SourceLoader } from '../onboarding/loader';
import { LoadError } from '../onboarding/loader';
import type { FileParts } from '../pairing/pair-draft';
import { pairDraft, statusFor } from '../pairing/pair-draft';

/**
 * A family helper's source on the TV (RELAY step 79d3, ADR-017 "What a helper can do"): the
 * pairing's payload, carried in the helper session's sealed frame, added the way Sources › "Add a
 * source" adds one, in the background (nothing shows on the TV beyond the helper's mark).
 *
 * - **The pairing's checks** (`pairDraft`: the TV form's own): a payload they refuse is `bad`.
 * - **One add at a time**, whoever asks: another meanwhile is `busy`.
 * - **The config's `block-new-sources`** is read at each add: `blocked`, nothing loaded.
 * - **The load** is Settings' (`SettingsOptions.addSource`, main's `addLoader`), with the
 *   refreshes held while it runs (`busy`), as for Sources › Add, which the licence's lock doesn't
 *   stop either. Its one status comes at the end: `ok` once the source is in (then main's
 *   `sourceAdded`: the screens read it), with `pin` when locked groups came in and no PIN is set
 *   (the result's `askPin`: nothing is asked on the TV, the adult lock holds them); a failure's
 *   is the pairing's (`statusFor`). The load runs on if the helper leaves; nothing cancels it.
 */

/** What main gives with Settings' options (`SettingsOptions`' `addSource` and `sourceAdded`, both optional there). */
export interface HelperAddSettings {
  readonly addSource?: {
    readonly loader: SourceLoader;
    readonly refusal?: ReadonlySignal<Refusal | null>;
    readonly busy?: (on: boolean) => void;
  };
  readonly sourceAdded?: () => void;
}

/** An add's status (with `pin`), or the ack it gets instead. */
export type HelperAddOutcome = { readonly status: RelayAddStatus; readonly pin?: true } | 'bad' | 'busy' | 'refused';

export interface HelperAdd {
  /** Adds `payload` with `settings` (null: main has none yet, `refused`). */
  add(settings: HelperAddSettings | null, payload: RelayAddPayload): Promise<HelperAddOutcome>;
}

/** A helper's payload never holds a file (the protocol has none), so nothing is fetched. */
const NO_FILE: FileParts = { name: '', file: () => Promise.reject(new LoadError('file')) };

const ignore = (): void => undefined;

export function createHelperAdd(): HelperAdd {
  let running = false;
  return {
    add(settings, payload) {
      const add = settings === null ? undefined : settings.addSource;
      if (add === undefined) return Promise.resolve('refused');
      const draft = pairDraft(payload, NO_FILE);
      if (draft === null) return Promise.resolve('bad');
      if (running) return Promise.resolve('busy');
      if (add.refusal !== undefined && add.refusal.peek() !== null) return Promise.resolve({ status: statusFor('refused') as RelayAddStatus });
      running = true;
      add.busy?.(true);
      const end = (): void => {
        running = false;
        add.busy?.(false);
      };
      return add.loader.start(draft, ignore).done.then(
        (result: LoadResult): HelperAddOutcome => {
          end();
          settings!.sourceAdded?.();
          return result.askPin === true ? { status: 'ok', pin: true } : { status: 'ok' };
        },
        (error: unknown): HelperAddOutcome => {
          end();
          return { status: statusFor(error instanceof LoadError ? error.code : 'other') as RelayAddStatus };
        },
      );
    },
  };
}
