import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { RelayAnswer, RelayRequest } from '@lablo/data/client';
import type { HelperListenerSession } from '../data/engine';
import type { HelpersEngine } from '../settings/helpers-page';

/**
 * The TV's link to its helper phones (ADR-017 "How a helper reaches the TV", RELAY step 79b3a):
 * main's side of the helper listener, which runs in a relay worker of its own
 * (`DataEngine.helperListener`). It lives in main, beside remote.js's host: everything under
 * apps/tv/src/remote/ is remote.js's.
 *
 * - `start()`: main calls it once the live screen's language is in, after that paint (step 79b3b:
 *   `lang` is read at `listen`, and the hello says it; also after a switch of language, which
 *   only reads the record again), and after each "Allow" of a phone that asked to stay. With no
 *   listener, a new one `listen`s: the listener reads the helpers record
 *   itself, so a TV with no helper (`none`), or one whose record can't be read (`failed`), ends that
 *   worker at once and opens no socket. With a listener sitting at the door, the record is read
 *   again (`helpersChanged`), so a phone just allowed is known before it knocks.
 * - `changed()`: Settings › "Family helpers" removed a phone (`linkedHelpers`). The listener reads
 *   the record again and ends a removed phone's session with a bye; with no phone left (false) the
 *   listener ends.
 * - A call that comes while `listen` is still answering waits for it: then the record is read
 *   again (sitting) or `listen` runs again (not sitting), so neither an "Allow" nor a removal
 *   during the start is lost.
 * - The door's end (`stopped`: another TV sat at it, the relay refused us, or the worker died) and
 *   a failed call end the listener too. Nothing listens again until the next start or "Allow":
 *   the link isn't a person's action, so nothing is said.
 * - `connected`: the helpers connected now (each `helper` until its `helperLeft`), cleared when the
 *   listener ends.
 * - A helper's requests go to `serve` (step 79d1: remote.js's, through main's `serveHelpers`),
 *   each answered once on its own session; each session's end goes there too (its `helperLeft`,
 *   or every connected one when the listener ends). With no `serve` each is acked `refused`.
 *
 * An empty relay origin (`__RELAY_BASE__` in a build without a relay) starts nothing.
 */

/** A helper phone connected now: the listener's number for its session, and the phone's id and name on this TV. */
export interface ConnectedHelper {
  readonly id: number;
  readonly phone: string;
  readonly name: string;
}

export interface HelperLinkOptions {
  /** A new listener in a relay worker of its own (`DataEngine.helperListener`). */
  readonly listener: () => HelperListenerSession;
  /** The relay's http(s) origin (`__RELAY_BASE__`): empty starts nothing. */
  readonly relay: string;
  /** The TV's language tag, read at each `listen` (`remoteLang` makes it two letters). */
  readonly lang: () => string;
  /** What answers a helper's requests (step 79d1: remote.js's, `serveHelpers`); none: each is `refused`. */
  readonly serve?: HelperServe;
}

/** Answers helper sessions' requests (step 79d1). */
export interface HelperServe {
  /** Helper session `id`'s request: `answer` sends its one answer. */
  request(id: number, body: RelayRequest, answer: (body: RelayAnswer) => void): void;
  /** Helper session `id` ended: its `helperLeft`, or the listener's end. */
  left(id: number): void;
}

export interface HelperLink {
  /** Listens for the TV's helpers: once the live screen's language is in, and after each "Allow". */
  start(): void;
  /** The helpers record changed (a removal): read again; with no phone left the listener ends. */
  changed(): void;
  /** The helpers connected now, in the order they came. */
  readonly connected: ReadonlySignal<readonly ConnectedHelper[]>;
}

const ignore = (): void => undefined;

/** Two lower-case letters (`[a-z]{2}`, `exec`: `test` brings a core-js module). */
const LETTERS = /^[a-z]{2}$/;

/**
 * The relay's language from the TV's (`ar-SA`, `en-XA`): its first two letters, else English. The
 * remote's room (companion.ts, step 78a1) and the helper listener (step 79b3a) both say it.
 */
export function remoteLang(tag: string): string {
  const lang = tag.slice(0, 2).toLowerCase();
  return LETTERS.exec(lang) === null ? 'en' : lang;
}

export function createHelperLink(options: HelperLinkOptions): HelperLink {
  const { serve } = options;
  const connected = signal<readonly ConnectedHelper[]>([]);
  let session: HelperListenerSession | null = null;
  /** Whether `session`'s `listen` answered `listening` (it sits at the door). */
  let sitting = false;
  /** A start or a change came while `listen` was still answering. */
  let again = false;

  const end = (ended: HelperListenerSession): void => {
    if (session !== ended) return;
    session = null;
    sitting = false;
    again = false;
    const was = connected.value;
    if (was.length > 0) connected.value = [];
    // Every helper's session ends with the listener (a new one numbers its sessions afresh).
    for (let i = 0; i < was.length; i += 1) serve?.left(was[i]!.id);
    ended.close();
  };

  const listen = (opened: HelperListenerSession): void => {
    opened.listen(options.relay, remoteLang(options.lang())).then(
      (found) => {
        if (session !== opened) return;
        const more = again;
        again = false;
        if (found === 'listening') {
          sitting = true;
          if (more) changed();
        } else if (more) listen(opened);
        else end(opened);
      },
      () => end(opened),
    );
  };

  const changed = (): void => {
    const opened = session;
    if (opened === null) return;
    if (!sitting) {
      again = true;
      return;
    }
    opened.helpersChanged().then(
      (kept) => {
        if (!kept) end(opened);
      },
      () => end(opened),
    );
  };

  const start = (): void => {
    if (options.relay === '') return;
    if (session !== null) {
      changed();
      return;
    }
    const opened = options.listener();
    session = opened;
    opened.on('helper', (helper) => {
      connected.value = connected.value.concat({ id: helper.id, phone: helper.phone, name: helper.name });
    });
    opened.on('helperLeft', (left) => {
      connected.value = connected.value.filter((helper) => helper.id !== left.id);
      serve?.left(left.id);
    });
    // Step 79d1: remote.js answers (`serve`); without it nothing a helper asks is done.
    opened.on('helperRequest', (request) => {
      const answer = (body: RelayAnswer): void => void opened.answer(request.id, body).catch(ignore);
      if (serve === undefined) answer({ k: 'ack', re: request.body.n, why: 'refused' });
      else serve.request(request.id, request.body, answer);
    });
    opened.on('stopped', () => end(opened));
    listen(opened);
  };

  return { start, changed, connected };
}

/**
 * Settings › "Family helpers"' engine (step 79b3a): the data engine's calls, each removal told to
 * the link and to `removed` (step 98f2: the backup's upload, so the copy forgets the phone too),
 * and the ids of the phones the link has connected now (step 79b3b: "Connected now").
 */
export function linkedHelpers(engine: Pick<HelpersEngine, 'helpers' | 'forgetHelper'>, link: Pick<HelperLink, 'changed' | 'connected'>, removed: () => void): HelpersEngine {
  return {
    connected: computed(() => link.connected.value.map((helper) => helper.phone)),
    helpers: () => engine.helpers(),
    forgetHelper: (id) =>
      engine.forgetHelper(id).then((gone) => {
        if (gone) {
          link.changed();
          removed();
        }
        return gone;
      }),
  };
}
