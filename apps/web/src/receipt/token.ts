/**
 * The shape of a copy's token (`/receipt/<token>`, the protocol's `RECEIPT_TOKEN`): the site's gate
 * (`site-gate.ts`) lets the page through with one.
 */
import { RECEIPT_TOKEN } from '@lablo/protocol';

export { RECEIPT_TOKEN };

/** The copy's page, with a token of the right shape. */
export function isReceiptPath(path: string): boolean {
  return path.startsWith('/receipt/') && RECEIPT_TOKEN.test(path.slice('/receipt/'.length));
}
