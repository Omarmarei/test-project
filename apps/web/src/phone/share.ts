/**
 * The success screen's "Use this phone as the remote" (`remoteShown`) and its two growth links (RELAY step 83b), under the result of an add that worked
 * or a TV that joined its code:
 *
 * - "Share with family" sends the landing page's address in the page's language: the phone's share
 *   sheet where the browser has one (`navigator.share`), else the clipboard ("Link copied"), else
 *   the link shown to select. Closing the sheet is the person's answer: nothing follows it.
 * - "Rate Lablo" opens the store page of the TV's platform (`storePages`, from the server's env).
 *   No platform named, or no page for it (before the stores list Lablo): no button.
 */
import type { PairStatus, Platform } from '@lablo/protocol';
import type { StorePages } from '../server/store-pages';
import type { Lang } from './lang';

/** Whether the two show: an add that worked, or a TV on the code now. Never on a failure, nor at a check's end. */
export function growthShown(status: PairStatus): boolean {
  return status === 'ok' || status === 'joined';
}

/** Whether the end card names the phone's next use, the remote (step 96x, ux-pass P1): after a source added. */
export function remoteShown(status: PairStatus): boolean {
  return status === 'ok';
}

/** The landing page in `lang`, on `origin` (this page's). */
export function shareUrl(origin: string, lang: Lang): string {
  return origin + '/?lang=' + lang;
}

/** The store page for the TV's platform; null when it named none or that store has no page. */
export function ratePage(stores: StorePages, platform: Platform | null): string | null {
  // Android's store page comes with RELAY step 100b: none before it.
  return platform === 'tizen' || platform === 'webos' ? stores[platform] : null;
}

export interface ShareMessage {
  readonly title: string;
  readonly text: string;
  readonly url: string;
}

/** The browser's parts share uses (`navigator`'s), each of which may be missing. */
export interface ShareNavigator {
  readonly share?: (data: ShareMessage) => Promise<void>;
  readonly clipboard?: { readonly writeText?: (text: string) => Promise<void> };
}

/** The sheet took it, the link was copied, or the link is to be shown. */
export type ShareOutcome = 'shared' | 'copied' | 'shown';

/** Shares `message` by the first way `nav` has that works; null when the person closed the sheet. */
export async function shareLink(nav: ShareNavigator, message: ShareMessage): Promise<ShareOutcome | null> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share(message);
      return 'shared';
    } catch (error) {
      if (isAbort(error)) return null;
      // Refused for another reason (no permission, nothing it can share): the clipboard next.
    }
  }
  const clipboard = nav.clipboard;
  if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(message.url);
      return 'copied';
    } catch {
      return 'shown';
    }
  }
  return 'shown';
}

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}
