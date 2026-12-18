/**
 * The shape of "Your data"'s page token (`/data/<token>`, the protocol's `TV_DATA_TOKEN`): the site's
 * gate (`site-gate.ts`) lets the page through with one, while the site is closed too.
 */
import { TV_DATA_TOKEN } from '@lablo/protocol';

/** The page, with a token of the right shape. */
export function isDataPath(path: string): boolean {
  return path.startsWith('/data/') && TV_DATA_TOKEN.test(path.slice('/data/'.length));
}
