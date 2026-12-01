/**
 * The desktop's store (RELAY step 74a2): what `pnpm dev` and e2e buy in. The server takes its
 * receipts as they come (store `fake`), outside production only.
 *
 * The page's query steers it:
 * - `?store-pass=<text>` and `?store-lifetime=<text>`: each product's price text (default
 *   `FAKE_STORE_PRICES`); an empty one leaves that product out, as a store that doesn't sell it here;
 * - `?country=XX`: the country it sells in (two capital letters; otherwise `US`), the same override
 *   as the device info's;
 * - `?store=cancel`: the viewer cancels each purchase; `?store=fail`: the store fails it;
 *   `?store=none`: it can't sell here (no shelf, and a purchase fails).
 *
 * A purchase gives a receipt `fake-` and 32 hex digits; `restore()` gives this page's purchases.
 */
import type { ReceiptStore, StoreBuy, StoreOffer, StoreProduct, StoreReceipt, StoreShelf } from '@lablo/platform-api';
import { STORE_PRODUCTS } from '@lablo/platform-api';

/** Made-up price text, for a store whose query names none. */
export const FAKE_STORE_PRICES: Readonly<Record<StoreProduct, string>> = { pass: 'US$19.99', lifetime: 'US$49.99' };

/** Samsung's `OrderCustomID` is at most 100 characters; the fake holds the app to it. */
const CUSTOM_ID_MAX = 100;

export interface FakeStoreOptions {
  /** `location.search`. */
  readonly search: string;
  /** Random bytes for receipts (default the platform's CSPRNG). */
  readonly random?: (length: number) => Uint8Array;
}

function cryptoRandom(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function hex(bytes: Uint8Array): string {
  let text = '';
  // (An index loop: a typed array's iterator would bring a polyfill into an old engine's build.)
  for (let i = 0; i < bytes.length; i++) text += (bytes[i]! < 16 ? '0' : '') + bytes[i]!.toString(16);
  return text;
}

export function createFakeStore(options: FakeStoreOptions): ReceiptStore {
  const params = new URLSearchParams(options.search);
  const random = options.random ?? cryptoRandom;
  const mode = params.get('store');
  const asked = params.get('country');
  const country = asked !== null && /^[A-Z]{2}$/.test(asked) ? asked : 'US';
  const offers: StoreOffer[] = [];
  for (const product of STORE_PRODUCTS) {
    const price = params.get('store-' + product) ?? FAKE_STORE_PRICES[product];
    if (price !== '') offers.push({ product, price });
  }
  const bought: StoreReceipt[] = [];

  return {
    id: 'fake',
    products(): Promise<StoreShelf | null> {
      return Promise.resolve(mode === 'none' ? null : { country, offers: offers.slice() });
    },
    buy(product: StoreProduct, customId: string): Promise<StoreBuy> {
      const sold = offers.some((offer) => offer.product === product);
      if (mode === 'none' || mode === 'fail' || !sold || customId === '' || customId.length > CUSTOM_ID_MAX) return Promise.resolve({ ok: false, failure: 'failed' });
      if (mode === 'cancel') return Promise.resolve({ ok: false, failure: 'cancelled' });
      const receipt = 'fake-' + hex(random(16));
      bought.push({ product, receipt });
      return Promise.resolve({ ok: true, receipt });
    },
    restore(): Promise<readonly StoreReceipt[]> {
      return Promise.resolve(bought.slice());
    },
  };
}
