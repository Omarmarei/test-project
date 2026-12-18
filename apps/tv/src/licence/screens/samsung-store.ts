import type { LicenceSamsungResult } from '@lablo/data/client';
import type { ReceiptStore } from '@lablo/platform-api';
import type { SamsungAsk, SamsungBilling, SamsungKey } from '@lablo/platform-tizen/checkout';
import { createSamsungStore } from '@lablo/platform-tizen/checkout';

/**
 * Samsung Checkout's store (RELAY step 76a2), made by licence.js so main.js never holds it:
 * licence.ts makes it on a Tizen build with `__SAMSUNG_CHECKOUT__` (the Partner build), or on the
 * desktop with `?store=samsung` (step 76a3's fake `webapis`), and otherwise takes the platform's
 * store. Its way to our server is the household host's `samsungList` (the licence worker's).
 */

/** The desktop's switch to Samsung's store (a regex: `URLSearchParams` would bring polyfills). */
export const SAMSUNG_QUERY = /[?&]store=samsung(?:&|$)/;

/** The server's answer as the store's key: `null` when it gave none. */
export function samsungKey(result: LicenceSamsungResult): SamsungKey | null {
  return result.ok ? { appId: result.appId, zone: result.zone, checkValue: result.checkValue } : null;
}

/** Samsung's store, and whether the server refused its last product list for this TV's kept terms (Task 10: `agree_first`). */
export type CheckoutStore = ReceiptStore & { readonly agreeFirst: () => boolean };

/**
 * The store on `billing` (`samsungBilling(window)`) with `samsungList` as its way to the server;
 * none without either (a TV without Checkout, a host without the worker's ask).
 */
export function checkoutStore(billing: SamsungBilling | null, samsungList: ((ask: SamsungAsk) => Promise<LicenceSamsungResult>) | undefined): CheckoutStore | undefined {
  if (billing === null || samsungList === undefined) return undefined;
  let refused = false;
  const store = createSamsungStore({
    billing,
    keys: (ask) =>
      samsungList(ask).then((result) => {
        if (ask.list === 'products') refused = !result.ok && result.failure === 'agree';
        return samsungKey(result);
      }),
  });
  return { ...store, agreeFirst: () => refused };
}
