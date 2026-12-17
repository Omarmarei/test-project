import type { ReadonlySignal } from '@preact/signals';
import type { RelayAddPayload, RelayAddStatus } from '@lablo/protocol/relay-frames';
import type { AlertHandle, AlertSpec } from '../alerts/alert-host';
import type { Refusal } from '../gate/gate-state';
import { isNamed, linkHost } from '../onboarding/form';
import type { SourceDraft } from '../onboarding/form';
import type { LoadResult, SourceLoader } from '../onboarding/loader';
import { LoadError } from '../onboarding/loader';
import type { FileParts } from '../pairing/pair-draft';
import { pairDraft, statusFor } from '../pairing/pair-draft';

/**
 * A family helper's source on the TV (RELAY step 79d3, ADR-017 "What a helper can do"): the
 * pairing's payload, carried in the helper session's sealed frame, added the way Sources › "Add a
 * source" adds one, once somebody at the TV says yes to it.
 *
 * - **The pairing's checks** (`pairDraft`: the TV form's own): a payload they refuse is `bad`.
 * - **One add at a time**, its question included, whoever asks: another meanwhile is `busy`.
 * - **The config's `block-new-sources`** is read at each add, before the question and after its
 *   yes: `blocked`, nothing loaded.
 * - **The question** (main's alert host, over any screen and the player): the source's server (the
 *   host alone, no login) and the name the helper gave it, with "Add" and "Cancel", as the
 *   pairing's `confirm` view has. Nothing of the source is opened before "Add". "Cancel", Back and
 *   the question's end after `HELPER_ADD_ASK_MS` are `declined`. It stays if the helper leaves:
 *   the yes is the TV's, not the phone's.
 * - **The load**, in the background, is Settings' (`SettingsOptions.addSource`, main's `addLoader`), with the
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

/** The question's id on the alert host, its buttons' answers, and how long it waits for one (protocol's `RELAY_ADD_ASK_MS`). */
export const HELPER_ADD_ALERT = 'helper-add';
export const HELPER_ADD_YES = 'add';
export const HELPER_ADD_NO = 'cancel';
export const HELPER_ADD_ASK_MS = 300000;

export interface HelperAddOptions {
  /** Where the TV asks: main's alert host. */
  readonly alerts: { show(spec: AlertSpec): AlertHandle };
  /** The wall clock (ms): the question's end. Default `Date.now`. */
  readonly now?: () => number;
}

export interface HelperAdd {
  /** Asks at the TV, then adds `payload` with `settings` (null: main has none yet, `refused`). */
  add(settings: HelperAddSettings | null, payload: RelayAddPayload): Promise<HelperAddOutcome>;
}

/** A helper's payload never holds a file (the protocol has none), so nothing is fetched. */
const NO_FILE: FileParts = { name: '', file: () => Promise.reject(new LoadError('file')) };

const ignore = (): void => undefined;

export function createHelperAdd(options: HelperAddOptions): HelperAdd {
  const now = options.now ?? (() => Date.now());
  let running = false;
  /** The question about `draft`: true for "Add". */
  const ask = (draft: SourceDraft): Promise<boolean> => {
    const server = linkHost(draft.type === 'xtream' ? draft.account.base : draft.type === 'm3u' ? draft.url : '');
    const name = isNamed(draft) ? draft.name : '';
    return options.alerts
      .show({
        id: HELPER_ADD_ALERT,
        actions: [HELPER_ADD_YES, HELPER_ADD_NO],
        until: now() + HELPER_ADD_ASK_MS,
        text: (i18n) => ({
          title: i18n.t('pair.confirmTitle'),
          message: name === '' ? i18n.t('remote.addBody', { server }) : i18n.t('remote.addNamed', { server, name }),
          labels: [i18n.t('pair.add'), i18n.t('action.cancel')],
        }),
      })
      .answer.then((answer) => answer === HELPER_ADD_YES);
  };
  return {
    add(settings, payload) {
      const add = settings === null ? undefined : settings.addSource;
      if (add === undefined) return Promise.resolve('refused');
      const draft = pairDraft(payload, NO_FILE);
      if (draft === null) return Promise.resolve('bad');
      if (running) return Promise.resolve('busy');
      /** The config refuses new sources now. */
      const blocked = (): boolean => add.refusal !== undefined && add.refusal.peek() !== null;
      const refused: HelperAddOutcome = { status: statusFor('refused') as RelayAddStatus };
      if (blocked()) return Promise.resolve(refused);
      running = true;
      return ask(draft).then((yes): HelperAddOutcome | Promise<HelperAddOutcome> => {
        if (!yes || blocked()) {
          running = false;
          return yes ? refused : { status: 'declined' };
        }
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
      });
    },
  };
}
