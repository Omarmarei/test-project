import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { QrMatrix } from '@lablo/core/qr';
import { encodeQr } from '@lablo/core/qr';
import type { LicenceDataResult, LicenceEraseResult, LicenceHeldCount, TelemetryEraseResult } from '@lablo/data/client';
import type { TvEraseKept } from '@lablo/protocol/tv-data';
import type { Navigator, Screen } from '@lablo/ui';

/**
 * Settings › "Your data" (legal run, Task 11): what Lablo keeps here and with us, and the ways to
 * erase it, pushed on the live navigator from the settings screen.
 *
 *   page     (`YOUR_DATA_SCREEN`: what this TV keeps; what our server keeps, counted, read at each
 *            opening; then the buttons, one under the other: "Show it on my phone" (only with a
 *            page to show), "Erase what you keep about this TV", "Clear this TV"; then the address
 *            to write to, with "5 working days")
 *   phone    (`YOUR_DATA_PHONE`: the page's QR, good for 10 minutes, and "Close")
 *   confirm  (`YOUR_DATA_CONFIRM`: the question before an erase or a clear, saying what stays or
 *            goes; its first button does it, "Cancel" is focused first)
 *   done     (`YOUR_DATA_DONE`: what the erase or the clear did, and "OK"; a dialog over the page,
 *            whose server part, read again, is under it: the list of what stays didn't fit beside
 *            it in French with Larger text)
 *
 * - **Erase** asks the server first (`erase`): `blocked` (the panel's block or a frozen household)
 *   stops there and the page says to write to us. Then the usage reports, by their own number
 *   (`eraseReports`), and the backup (`eraseBackup`): one that fails says so, and pressing again
 *   finishes. After it the server's part is read again, and what stayed is listed (`kept`).
 * - **Clear** wipes what this TV keeps and starts the app again (`clear`, main's); one that fails
 *   says so.
 * - `pending` counts the calls in flight: 0 means the page is settled (e2e).
 */

export const YOUR_DATA_SCREEN = 'your-data';
export const YOUR_DATA_PHONE = 'your-data-phone';
export const YOUR_DATA_CONFIRM = 'your-data-confirm';
export const YOUR_DATA_DONE = 'your-data-done';
/** The screens the page puts on the live navigator. */
export const YOUR_DATA_SCREENS: readonly string[] = [YOUR_DATA_SCREEN, YOUR_DATA_PHONE, YOUR_DATA_CONFIRM, YOUR_DATA_DONE];

/** The page's buttons, in order; "phone" only while there is a page to show. */
export type YourDataAction = 'phone' | 'erase' | 'clear';
/** How long the phone's link works (protocol's `TV_DATA_PAGE_MS`, which a test pins: importing it would bring zod into settings.js). */
export const YOUR_DATA_LINK_MINUTES = 10;
/** The question's buttons: "Cancel" first, focused. */
export const YOUR_DATA_CANCEL = 0;
export const YOUR_DATA_YES = 1;

export type YourDataStatus = 'loading' | 'ready' | 'failed' | 'blocked';

/** What the last erase or clear did. `partial`: the server's part went, the reports' or the backup's didn't. */
export type YourDataDone = { readonly erased: readonly TvEraseKept[] } | 'partial' | 'failed' | 'blocked' | 'clear-failed';

/** What the page needs from main (tests pass a fake). */
export interface YourDataHost {
  /** What the server keeps (the licence worker's `data`). */
  data(): Promise<LicenceDataResult>;
  /** The server's erase (the licence worker's `erase`). */
  erase(): Promise<LicenceEraseResult>;
  /** The usage reports' erase (the telemetry worker's). */
  eraseReports(): Promise<TelemetryEraseResult>;
  /** The backup's own delete: true when nothing of it is left on the server. */
  eraseBackup(): Promise<boolean>;
  /** Wipes what this TV keeps and starts the app again; rejects when it can't. */
  clear(): Promise<void>;
  /** The website's origin, which the page's path follows. */
  readonly base: string;
  /** The page's language for the link (`?lang=`). */
  lang(): string;
  /** The address to write to (Settings' `SUPPORT_EMAIL`). */
  readonly email: string;
}

export interface YourDataPage {
  readonly screen: ReadonlySignal<Screen | null>;
  /** The address to write to. */
  readonly email: string;
  readonly status: ReadonlySignal<YourDataStatus>;
  /** What the server keeps, counted (`null`: nothing, this TV never checked with us). */
  readonly held: ReadonlySignal<LicenceHeldCount | null>;
  /** The phone's link and its QR while there is one. */
  readonly link: ReadonlySignal<YourDataLink | null>;
  readonly actions: ReadonlySignal<readonly YourDataAction[]>;
  /** The question on screen. */
  readonly asking: ReadonlySignal<'erase' | 'clear' | null>;
  /** What the last erase or clear did, while its dialog shows (`YOUR_DATA_DONE`). */
  readonly done: ReadonlySignal<YourDataDone | null>;
  readonly pending: ReadonlySignal<number>;
  open(): void;
  dispose(): void;
}

/** The phone's link and its QR. */
export interface YourDataLink {
  readonly url: string;
  readonly qr: QrMatrix;
}

/** The page's link: the website, the page's path, the language. */
export function yourDataLink(base: string, page: string, lang: string): string {
  return base + page + '?lang=' + lang;
}

export function createYourDataPage(nav: Navigator, host: YourDataHost): YourDataPage {
  const screen = signal<Screen | null>(null);
  const status = signal<YourDataStatus>('loading');
  const held = signal<LicenceHeldCount | null>(null);
  const link = signal<YourDataLink | null>(null);
  const actions = signal<readonly YourDataAction[]>(['erase', 'clear']);
  const asking = signal<'erase' | 'clear' | null>(null);
  const done = signal<YourDataDone | null>(null);
  const pending = signal(0);
  let disposed = false;
  /** Bumps at each opening, closing and disposal: an answer for an earlier opening is dropped. */
  let opening = 0;

  const showActions = (list: readonly YourDataAction[]): void => {
    const before = actions.peek();
    actions.value = list;
    const shown = screen.peek();
    if (shown === null || before.length === list.length) return;
    shown.update({ kind: 'list', id: 'actions', axis: 'vertical', count: list.length });
    shown.focus('actions', 0);
  };

  /** Reads the server's part for opening `mine`. */
  const read = (mine: number): void => {
    pending.value += 1;
    host.data().then(
      (answer) => {
        pending.value -= 1;
        if (mine !== opening) return;
        if (!answer.ok) {
          status.value = answer.failure === 'blocked' ? 'blocked' : 'failed';
          link.value = null;
          showActions(['erase', 'clear']);
          return;
        }
        held.value = answer.held;
        const url = answer.page === null ? null : yourDataLink(host.base, answer.page, host.lang());
        const qr = url === null ? null : encodeQr(url);
        link.value = url === null || qr === null ? null : { url, qr };
        status.value = 'ready';
        showActions(link.peek() === null ? ['erase', 'clear'] : ['phone', 'erase', 'clear']);
      },
      (error: unknown) => {
        pending.value -= 1;
        if (mine !== opening) return;
        console.warn('What the server keeps could not be read', error);
        status.value = 'failed';
      },
    );
  };

  const closeDone = (): void => {
    done.value = null;
    nav.pop();
  };

  /** What opening `mine`'s erase or clear did, in its dialog (nothing once the page has closed). */
  const showDone = (mine: number, what: YourDataDone): void => {
    if (mine !== opening) return;
    // (A second result over the first: one dialog, the newer words.)
    if (done.peek() !== null && nav.top.id === YOUR_DATA_DONE) nav.pop();
    done.value = what;
    nav.push({
      id: YOUR_DATA_DONE,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }],
      onSelect: closeDone,
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        closeDone();
        return true;
      },
    });
  };

  /** The server's erase, then the reports' and the backup's, then the server's part read again. */
  const erase = async (mine: number): Promise<void> => {
    const server = await host.erase();
    if (mine !== opening) return;
    if (!server.ok) {
      showDone(mine, server.failure === 'blocked' ? 'blocked' : 'failed');
      return;
    }
    const reports = await host.eraseReports().then(
      (answer) => answer.state === 'erased',
      () => false,
    );
    const backup = await host.eraseBackup().catch(() => false);
    if (mine !== opening) return;
    showDone(mine, reports && backup ? { erased: server.kept } : 'partial');
    read(mine);
  };

  const closeQuestion = (): void => {
    asking.value = null;
    nav.pop();
  };

  const ask = (what: 'erase' | 'clear'): void => {
    asking.value = what;
    nav.push({
      id: YOUR_DATA_CONFIRM,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onSelect: (focus) => {
        closeQuestion();
        if (focus.index !== YOUR_DATA_YES) return;
        const mine = opening;
        done.value = null;
        pending.value += 1;
        const run =
          what === 'erase'
            ? erase(mine)
            : host.clear().then(undefined, (error: unknown) => {
                console.warn('This TV could not be cleared', error);
                showDone(mine, 'clear-failed');
              });
        void run
          .catch((error: unknown) => {
            console.warn('What the server keeps could not be erased', error);
            showDone(mine, 'failed');
          })
          .then(() => {
            pending.value -= 1;
          });
      },
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        closeQuestion();
        return true;
      },
    });
  };

  const showPhone = (): void => {
    nav.push({
      id: YOUR_DATA_PHONE,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }],
      onSelect: () => nav.pop(),
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        nav.pop();
        return true;
      },
    });
  };

  const close = (): void => {
    opening += 1;
    screen.value = null;
    asking.value = null;
    nav.pop();
  };

  return {
    screen,
    email: host.email,
    status,
    held,
    link,
    actions,
    asking,
    done,
    pending,
    open(): void {
      if (disposed) return;
      opening += 1;
      status.value = 'loading';
      held.value = null;
      link.value = null;
      done.value = null;
      asking.value = null;
      actions.value = ['erase', 'clear'];
      screen.value = nav.push({
        id: YOUR_DATA_SCREEN,
        zones: [{ kind: 'list', id: 'actions', axis: 'vertical', count: 2 }],
        onSelect: (focus) => {
          const action = actions.peek()[focus.index];
          if (action === 'phone') showPhone();
          else if (action !== undefined) ask(action);
        },
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          close();
          return true;
        },
      });
      read(opening);
    },
    dispose(): void {
      disposed = true;
      opening += 1;
    },
  };
}
