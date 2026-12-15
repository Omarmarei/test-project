/**
 * The remote on the phone's home screen (RELAY step 96x, ux-pass P3): what the page can offer, from
 * the browser it runs in.
 *
 * - `offer`: Android's browser said the page can be installed (`beforeinstallprompt`), so the page
 *   shows its own button; a press asks, once (the browser takes one answer per event).
 * - `ios`: Safari on an iPhone or iPad, which has no such event: the page says how. An app opened
 *   from the Home Screen there has its own storage, not Safari's, so a helper's keys kept in Safari
 *   don't show in it: the line says to type the TV's code in it once.
 * - `app`: the page already runs from the home screen. A camera's scan opens the browser, not the
 *   app, so its empty list leads to the typed code.
 * - `none`: nothing to offer (a computer, an in-app browser, an answer already given).
 *
 * The event may fire before React draws the page, so `pageInstall` listens as soon as this file runs.
 */

export type Install = 'none' | 'offer' | 'ios' | 'app';

/** Chrome's `beforeinstallprompt` event: not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  readonly prompt: () => Promise<unknown>;
}

/** The browser's parts the offer reads (`window`'s). */
export interface InstallWindow {
  readonly addEventListener: (type: string, listener: (event: Event) => void) => void;
  readonly matchMedia: (query: string) => { readonly matches: boolean };
  readonly navigator: { readonly userAgent: string; readonly maxTouchPoints?: number; readonly standalone?: boolean };
}

/** Safari itself on an iPhone or iPad: another browser's or an app's own page there names itself, or not Safari. An iPad says it is a Mac, with a touch screen. */
export function isIosSafari(nav: InstallWindow['navigator']): boolean {
  const agent = nav.userAgent;
  const apple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && (nav.maxTouchPoints ?? 0) > 1);
  return apple && /Version\/[\d.]+.*Safari\//.test(agent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo/.test(agent);
}

export interface InstallOffer {
  readonly get: () => Install;
  readonly subscribe: (listener: () => void) => () => void;
  /** Asks the browser to install the page: the button's press. Nothing when there is no offer. */
  readonly ask: () => void;
}

export function createInstall(win: InstallWindow): InstallOffer {
  const listeners = new Set<() => void>();
  let asked: InstallPromptEvent | null = null;
  const inApp = win.matchMedia('(display-mode: standalone)').matches || win.navigator.standalone === true;
  const still: Install = inApp ? 'app' : isIosSafari(win.navigator) ? 'ios' : 'none';
  const put = (event: InstallPromptEvent | null): void => {
    asked = event;
    for (const listener of listeners) listener();
  };
  win.addEventListener('beforeinstallprompt', (event) => {
    // The page's own button asks: the browser's bar would say it twice.
    event.preventDefault();
    put(event as InstallPromptEvent);
  });
  win.addEventListener('appinstalled', () => put(null));
  return {
    get: () => (asked === null ? still : 'offer'),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ask: () => {
      const event = asked;
      if (event === null) return;
      put(null);
      // A refusal (no press behind it) leaves the page as it is: the browser's menu still has it.
      event.prompt().catch(() => undefined);
    },
  };
}

const NO_OFFER: InstallOffer = { get: () => 'none', subscribe: () => () => undefined, ask: () => undefined };

/** This page's offer; none on the server. */
export const pageInstall: InstallOffer = typeof window === 'undefined' ? NO_OFFER : createInstall(window);
