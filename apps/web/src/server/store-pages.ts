/**
 * The stores' pages for Lablo (RELAY step 83a): the landing page's links, and the phone page's
 * "Rate Lablo" (step 83b). They come from the server's env, `LABLO_STORE_TIZEN`,
 * `LABLO_STORE_WEBOS` and `LABLO_STORE_ANDROID` (step 100b), set once each store lists the app (no
 * store ID exists before).
 * Only an `https:` address counts; anything else is no link, never an error: a bad value hides one
 * link and takes no page down.
 */
/** The stores' platforms: the TVs' and Android's (RELAY step 100b: Google Play, or the website's download). */
export type StorePlatform = 'tizen' | 'webos' | 'android';

export type StorePages = Readonly<Record<StorePlatform, string | null>>;

/** The env names, by platform. */
export const STORE_ENV: Readonly<Record<StorePlatform, string>> = { tizen: 'LABLO_STORE_TIZEN', webos: 'LABLO_STORE_WEBOS', android: 'LABLO_STORE_ANDROID' };

/** A store's address as given, if it is an `https:` URL with a host; else null. */
export function storePage(value: string | undefined): string | null {
  if (value === undefined) return null;
  const text = value.trim();
  if (text === '' || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  return url.protocol === 'https:' && url.hostname !== '' && url.username === '' && url.password === '' ? url.href : null;
}

/** Each platform's store page from `env` (the process's own by default). */
export function storePages(env: Readonly<Record<string, string | undefined>> = process.env): StorePages {
  return { tizen: storePage(env[STORE_ENV.tizen]), webos: storePage(env[STORE_ENV.webos]), android: storePage(env[STORE_ENV.android]) };
}
