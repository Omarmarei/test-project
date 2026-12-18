import { PAIR_STATUSES } from '@lablo/protocol';
import { describe, expect, it } from 'vitest';
import type { ShareMessage, ShareNavigator } from '../src/phone/share';
import { growthShown, ratePage, remoteShown, shareLink, shareUrl } from '../src/phone/share';

/**
 * The success screen's "Share with family" and "Rate Lablo" (RELAY step 83b, src/phone/share.ts):
 * where they show, what share sends and by which way, and which store page rate opens. The page's
 * own buttons are e2e/phone.spec.ts'.
 */

const MESSAGE: ShareMessage = { title: 'Lablo', text: 'A player.', url: 'https://lablo.example/?lang=en' };

/** A navigator with the given parts, counting each call and checking it is called on its own object (as the browser's must be). */
function fakeNavigator(parts: { share?: (message: ShareMessage) => Promise<void>; writeText?: ((text: string) => Promise<void>) | null }) {
  const calls: string[] = [];
  const nav: { share?: (message: ShareMessage) => Promise<void>; clipboard?: { writeText?: (text: string) => Promise<void> } } = {};
  if (parts.share !== undefined) {
    const share = parts.share;
    nav.share = function (this: unknown, message: ShareMessage) {
      if (this !== nav) throw new TypeError('Illegal invocation');
      calls.push(`share ${JSON.stringify(message)}`);
      return share(message);
    };
  }
  if (parts.writeText !== undefined) {
    const clipboard: { writeText?: (text: string) => Promise<void> } = {};
    const writeText = parts.writeText;
    if (writeText !== null) {
      clipboard.writeText = function (this: unknown, text: string) {
        if (this !== clipboard) throw new TypeError('Illegal invocation');
        calls.push(`copy ${text}`);
        return writeText(text);
      };
    }
    nav.clipboard = clipboard;
  }
  return { nav: nav as ShareNavigator, calls };
}

const named = (name: string): Error => Object.assign(new Error(name), { name });

describe('where share and rate show', () => {
  it('on an add that worked and a TV that joined, never on a failure or a check’s end', () => {
    expect(PAIR_STATUSES.filter(growthShown)).toStrictEqual(['ok', 'joined']);
  });
});

describe('where "Use this phone as the remote" shows', () => {
  it('on a source added only: not on a TV that joined, a failure or a check’s end (step 96x)', () => {
    expect(PAIR_STATUSES.filter((status) => remoteShown(status))).toEqual(['ok']);
  });
});

describe('the address share sends', () => {
  it('is the landing page on this origin, in the page’s language', () => {
    expect(shareUrl('https://lablo.example', 'en')).toBe('https://lablo.example/?lang=en');
    expect(shareUrl('http://127.0.0.1:3101', 'ar')).toBe('http://127.0.0.1:3101/?lang=ar');
  });
});

describe('the store page rate opens', () => {
  it("is the TV's platform's", () => {
    const stores = { tizen: 'https://store.example/t', webos: 'https://store.example/w', android: 'https://store.example/a' };
    expect(ratePage(stores, 'tizen')).toBe('https://store.example/t');
    expect(ratePage(stores, 'webos')).toBe('https://store.example/w');
    // Step 100b: an Android device rates Android's page.
    expect(ratePage(stores, 'android')).toBe('https://store.example/a');
  });

  it('is none when the TV named no platform, or its store has no page', () => {
    expect(ratePage({ tizen: 'https://store.example/t', webos: 'https://store.example/w', android: null }, null)).toBeNull();
    expect(ratePage({ tizen: 'https://store.example/t', webos: null, android: null }, 'webos')).toBeNull();
    expect(ratePage({ tizen: null, webos: null, android: null }, 'tizen')).toBeNull();
    expect(ratePage({ tizen: 'https://store.example/t', webos: 'https://store.example/w', android: null }, 'android')).toBeNull();
  });
});

describe('shareLink', () => {
  it('uses the share sheet when there is one, and nothing else', async () => {
    const { nav, calls } = fakeNavigator({ share: () => Promise.resolve(), writeText: () => Promise.resolve() });
    expect(await shareLink(nav, MESSAGE)).toBe('shared');
    expect(calls).toStrictEqual([`share ${JSON.stringify(MESSAGE)}`]);
  });

  it('does nothing more when the person closes the sheet', async () => {
    for (const abort of [named('AbortError'), new DOMException('Share canceled', 'AbortError')]) {
      const { nav, calls } = fakeNavigator({ share: () => Promise.reject(abort), writeText: () => Promise.resolve() });
      expect(await shareLink(nav, MESSAGE)).toBeNull();
      expect(calls).toHaveLength(1);
    }
  });

  it('copies the link when the sheet refuses for another reason', async () => {
    for (const refusal of [new DOMException('No activation', 'NotAllowedError'), named('TypeError'), 'odd', null]) {
      const { nav, calls } = fakeNavigator({ share: () => Promise.reject(refusal), writeText: () => Promise.resolve() });
      expect(await shareLink(nav, MESSAGE)).toBe('copied');
      expect(calls).toStrictEqual([`share ${JSON.stringify(MESSAGE)}`, `copy ${MESSAGE.url}`]);
    }
  });

  it('copies the link when there is no sheet', async () => {
    const { nav, calls } = fakeNavigator({ writeText: () => Promise.resolve() });
    expect(await shareLink(nav, MESSAGE)).toBe('copied');
    expect(calls).toStrictEqual([`copy ${MESSAGE.url}`]);
  });

  it('shows the link when the copy fails, or there is no clipboard', async () => {
    const failed = fakeNavigator({ writeText: () => Promise.reject(named('NotAllowedError')) });
    expect(await shareLink(failed.nav, MESSAGE)).toBe('shown');
    expect(failed.calls).toStrictEqual([`copy ${MESSAGE.url}`]);
    expect(await shareLink(fakeNavigator({ writeText: null }).nav, MESSAGE)).toBe('shown');
    expect(await shareLink(fakeNavigator({}).nav, MESSAGE)).toBe('shown');
    // Both refuse: the link shows.
    const both = fakeNavigator({ share: () => Promise.reject(named('NotAllowedError')), writeText: () => Promise.reject(named('NotAllowedError')) });
    expect(await shareLink(both.nav, MESSAGE)).toBe('shown');
    expect(both.calls).toHaveLength(2);
  });
});
