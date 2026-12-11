/**
 * Samsung's store (RELAY step 76a2): Samsung Checkout on the TV, `webapis.billing`. A receipt store:
 * Samsung's own screens take the payment, and the invoice id is the receipt the licence worker
 * posts (the server verifies and applies it, step 71c1).
 *
 * Its own entry, `@lablo/platform-tizen/checkout`, never in the package's index: licence.js makes
 * the store (apps/tv/src/licence/screens/samsung-store.ts), so main.js never holds it (tools/build's
 * `APP_LAZY`). Samsung's DPI key never reaches the TV: the two lists' `CheckValue`s come from our
 * server (step 76a1, `keys`), each with the app id and the zone the server's own calls use.
 *
 * - **The shelf:** the TV's service country (`productinfo`, two letters, upper case), the product
 *   list's key for it, then `getProductsList(appId, country, 100, 1, checkValue, zone)`; our
 *   items (`SAMSUNG_PRODUCT_IDS`, the upgrade's included: step 90c2), each at `Intl`'s English price text from `Price` and
 *   `CurrencyID`. The items and the key's app id and zone are kept for `buy`.
 * - **A purchase:** `buyItem(appId, zone, paymentDetails)` with the shelf's item and the household's
 *   id as `OrderCustomID`. `SUCCESS` gives `payDetail`'s `InvoiceID` as the receipt; without a
 *   readable one (the payment went through), the purchase list's unapplied invoice of that product.
 *   `CANCEL` is `cancelled`; anything else, an error or no answer within `SAMSUNG_BUY_MS`, `failed`
 *   (an invoice paid after that is unapplied: the next restore brings it).
 * - **Restore:** the household's purchase list, a key per page, to its last page (at most
 *   `SAMSUNG_PAGES_MAX`): our products' invoices neither cancelled nor applied (a purchase whose
 *   post never came, or whose apply failed) are the receipts; the products of those applied and not
 *   cancelled are `owned` (step 90b3b: Samsung sells a Non-consumable once per account, so the Buy
 *   screen leaves a One held off its shelf).
 *
 * Every list call has `SAMSUNG_CALL_MS`. The logic (`createSamsungStore`) works on a
 * `SamsungBilling`; `samsungBilling(window)` is the `webapis` side.
 */
import type { ReceiptStore, StoreBuy, StoreNoSale, StoreOffer, StoreProduct, StoreReceipt, StoreRestored, StoreShelf } from '@lablo/platform-api';
import { STORE_PRODUCTS } from '@lablo/platform-api';

/** The products as Samsung's DPI portal lists them (their `ItemID`): apps/web's `STORE_PRODUCT_IDS`. */
export const SAMSUNG_PRODUCT_IDS: Readonly<Record<StoreProduct, string>> = { one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' };
/** Each list call's time limit. */
export const SAMSUNG_CALL_MS = 20_000;
/** A purchase's time limit: Samsung's own screens are open meanwhile. */
export const SAMSUNG_BUY_MS = 15 * 60_000;
/** The product list's page size (Samsung's maximum): our three items fit the first page. */
export const SAMSUNG_PAGE_SIZE = 100;
/** The purchase list's pages read at most (protocol's `SAMSUNG_LIST_PAGES_MAX`, the server's limit). */
export const SAMSUNG_PAGES_MAX = 20;
/** `OrderTitle`'s and `OrderCustomID`'s longest (Samsung's buyItem table). */
export const SAMSUNG_TITLE_MAX = 100;
export const SAMSUNG_CUSTOM_ID_MAX = 100;
/** An invoice id the server takes (protocol's `storeRef`). */
export const SAMSUNG_INVOICE = /^[A-Za-z0-9_-]{1,128}$/;
/** `CPStatus` of an answer that worked. */
const SAMSUNG_OK = '100000';
/** `CPResult` of a purchase list's page with more after it. */
const SAMSUNG_MORE = 'hasNext:TRUE';

/** Samsung's zones: staging, operating. */
export type SamsungZone = 'DEV' | 'PRD';

/** What a list call needs from our server: the app id, the zone, and the list's `CheckValue`. */
export interface SamsungKey {
  readonly appId: string;
  readonly zone: SamsungZone;
  readonly checkValue: string;
}

/** The list whose key is asked: the product list in a country, or the household's purchase list's page. */
export type SamsungAsk = { readonly list: 'products'; readonly country: string } | { readonly list: 'purchases'; readonly country: string; readonly page: number };

/** Our server's key for `ask` (the licence worker's `samsungList`); `null` when it gave none. */
export type SamsungKeys = (ask: SamsungAsk) => Promise<SamsungKey | null>;

/** A list call's answer: `apiResult`, a JSON string. */
export interface SamsungListData {
  readonly apiResult?: unknown;
}

/** `buyItem`'s answer. */
export interface SamsungBuyData {
  readonly payResult?: unknown;
  readonly payDetail?: unknown;
}

/** What the store needs of `webapis` (`samsungBilling(window)`; tests pass a fake). */
export interface SamsungBilling {
  /** The TV's service country, as `productinfo` gives it. */
  country(): unknown;
  getProductsList(appId: string, countryCode: string, pageSize: number, pageNumber: number, checkValue: string, serverType: SamsungZone, onsuccess: (data: SamsungListData) => void, onerror: (error: unknown) => void): void;
  getUserPurchaseList(appId: string, customId: string, countryCode: string, pageNumber: number, checkValue: string, serverType: SamsungZone, onsuccess: (data: SamsungListData) => void, onerror: (error: unknown) => void): void;
  buyItem(appId: string, serverType: SamsungZone, paymentDetails: string, onsuccess: (data: SamsungBuyData) => void, onerror: (error: unknown) => void): void;
}

/**
 * `text` as a JSON string, written by hand (`JSON.stringify` would bring core-js's
 * `es.json.stringify` into the file): `"` and the backslash escaped, and every character outside
 * printable ASCII as a 4-digit escape.
 */
export function jsonText(text: string): string {
  const slash = String.fromCharCode(92);
  let out = '"';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 34 || code === 92) out += slash + text.charAt(i);
    else if (code < 32 || code > 126) out += slash + 'u' + ('000' + code.toString(16)).slice(-4);
    else out += text.charAt(i);
  }
  return out + '"';
}

/** A price's text: `price` in `currency`, written in English; `null` without both. */
export function samsungPrice(price: unknown, currency: unknown): string | null {
  const amount = typeof price === 'number' || typeof price === 'string' ? Number(price) : NaN;
  if (!(isFinite(amount) && amount > 0) || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return null;
  return new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
}

/** An item as `buy` orders it. */
interface SamsungItem {
  readonly id: string;
  readonly title: string;
  /** `OrderTotal`: the price as Samsung's sample writes it (`Price.toString()`). */
  readonly total: string;
  readonly currency: string;
}

/** What a shelf read keeps for `buy`. */
interface SamsungSold {
  readonly appId: string;
  readonly zone: SamsungZone;
  readonly items: Partial<Record<StoreProduct, SamsungItem>>;
}

type Fields = Readonly<Record<string, unknown>>;

/** An object's fields, from a JSON string or as it is; `null` for anything else. */
function fieldsOf(value: unknown): Fields | null {
  let read = value;
  if (typeof value === 'string') {
    try {
      read = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  return typeof read === 'object' && read !== null && !Array.isArray(read) ? (read as Fields) : null;
}

/** A Samsung boolean: `true`, or the text `"true"`. */
function yes(value: unknown): boolean {
  return value === true || value === 'true';
}

/** Our product that `itemId` names, if any. */
function productOf(itemId: unknown): StoreProduct | null {
  for (const product of STORE_PRODUCTS) if (SAMSUNG_PRODUCT_IDS[product] === itemId) return product;
  return null;
}

const FAILED: StoreNoSale = { ok: false, failure: 'failed' };

export interface SamsungStoreOptions {
  readonly billing: SamsungBilling;
  /** Our server's keys (the licence worker's `samsungList`). */
  readonly keys: SamsungKeys;
}

export function createSamsungStore(options: SamsungStoreOptions): ReceiptStore {
  const { billing, keys } = options;
  let sold: SamsungSold | null = null;

  /** The TV's country: two letters, upper case; `null` for anything else. */
  const country = (): string | null => {
    let given: unknown;
    try {
      given = billing.country();
    } catch (error) {
      console.warn('The TV gave no country', error);
      return null;
    }
    if (typeof given !== 'string') return null;
    const code = given.toUpperCase();
    return /^[A-Z]{2}$/.test(code) ? code : null;
  };

  /** Our server's key for `ask`, or `null`. */
  const key = async (ask: SamsungAsk): Promise<SamsungKey | null> => {
    try {
      return await keys(ask);
    } catch (error) {
      console.warn('No key for Samsung’s list', error);
      return null;
    }
  };

  /** A list call's answer within `SAMSUNG_CALL_MS`, when it worked; otherwise `null`. */
  const listed = (call: (onsuccess: (data: SamsungListData) => void, onerror: (error: unknown) => void) => void): Promise<Fields | null> =>
    new Promise<Fields | null>((resolve) => {
      let settled = false;
      const answer = (found: Fields | null): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(found);
      };
      const timer = setTimeout(() => answer(null), SAMSUNG_CALL_MS);
      try {
        call(
          (data) => {
            const fields = fieldsOf(typeof data === 'object' && data !== null ? data.apiResult : undefined);
            answer(fields !== null && String(fields.CPStatus) === SAMSUNG_OK ? fields : null);
          },
          () => answer(null),
        );
      } catch (error) {
        console.warn('Samsung’s list failed', error);
        answer(null);
      }
    });

  /** The household's unapplied, uncancelled invoices of our products, and the products applied (see the module's comment). */
  const restore = async (customId: string): Promise<StoreRestored> => {
    const found: StoreReceipt[] = [];
    const owned: StoreProduct[] = [];
    const where = country();
    if (where === null || customId.length === 0 || customId.length > SAMSUNG_CUSTOM_ID_MAX) return { receipts: found, owned };
    for (let page = 1; page <= SAMSUNG_PAGES_MAX; page++) {
      const given = await key({ list: 'purchases', country: where, page });
      if (given === null) break;
      const answer = await listed((onsuccess, onerror) => billing.getUserPurchaseList(given.appId, customId, where, page, given.checkValue, given.zone, onsuccess, onerror));
      if (answer === null) break;
      const invoices = answer.InvoiceDetails;
      if (Array.isArray(invoices)) {
        for (const one of invoices) {
          const invoice = fieldsOf(one);
          const product = invoice === null ? null : productOf(invoice.ItemID);
          if (invoice === null || product === null || yes(invoice.CancelStatus)) continue;
          if (yes(invoice.AppliedStatus)) {
            if (owned.indexOf(product) < 0) owned.push(product);
            continue;
          }
          const receipt = invoice.InvoiceID;
          if (typeof receipt !== 'string' || !SAMSUNG_INVOICE.test(receipt) || found.some((held) => held.receipt === receipt)) continue;
          found.push({ product, receipt });
        }
      }
      if (answer.CPResult !== SAMSUNG_MORE) break;
    }
    return { receipts: found, owned };
  };

  /** `buyItem`'s answer within `SAMSUNG_BUY_MS`; `null` for an error or none. */
  const pay = (shelf: SamsungSold, details: string): Promise<SamsungBuyData | null> =>
    new Promise<SamsungBuyData | null>((resolve) => {
      let settled = false;
      const answer = (data: SamsungBuyData | null): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(data);
      };
      const timer = setTimeout(() => answer(null), SAMSUNG_BUY_MS);
      try {
        billing.buyItem(shelf.appId, shelf.zone, details, (data) => answer(typeof data === 'object' && data !== null ? data : null), () => answer(null));
      } catch (error) {
        console.warn('Samsung’s purchase failed', error);
        answer(null);
      }
    });

  return {
    id: 'samsung',
    async products(): Promise<StoreShelf | null> {
      sold = null;
      const where = country();
      if (where === null) return null;
      const given = await key({ list: 'products', country: where });
      if (given === null) return null;
      const answer = await listed((onsuccess, onerror) => billing.getProductsList(given.appId, where, SAMSUNG_PAGE_SIZE, 1, given.checkValue, given.zone, onsuccess, onerror));
      const details = answer === null ? null : answer.ItemDetails;
      if (!Array.isArray(details)) return null;
      const items: Partial<Record<StoreProduct, SamsungItem>> = {};
      const offers: StoreOffer[] = [];
      for (const product of STORE_PRODUCTS) {
        for (const one of details) {
          const item = fieldsOf(one);
          if (item === null || item.ItemID !== SAMSUNG_PRODUCT_IDS[product]) continue;
          const price = samsungPrice(item.Price, item.CurrencyID);
          if (price === null) break;
          const title = typeof item.ItemTitle === 'string' && item.ItemTitle !== '' ? item.ItemTitle : SAMSUNG_PRODUCT_IDS[product];
          items[product] = { id: SAMSUNG_PRODUCT_IDS[product], title: title.slice(0, SAMSUNG_TITLE_MAX), total: String(item.Price), currency: item.CurrencyID as string };
          offers.push({ product, price });
          break;
        }
      }
      if (offers.length === 0) return null;
      sold = { appId: given.appId, zone: given.zone, items };
      return { country: where, offers };
    },
    async buy(product: StoreProduct, customId: string): Promise<StoreBuy> {
      const shelf = sold;
      const item = shelf === null ? undefined : shelf.items[product];
      if (shelf === null || item === undefined || customId.length === 0 || customId.length > SAMSUNG_CUSTOM_ID_MAX) return FAILED;
      const details = '{"OrderItemID":' + jsonText(item.id) + ',"OrderTitle":' + jsonText(item.title) + ',"OrderTotal":' + jsonText(item.total) + ',"OrderCurrencyID":' + jsonText(item.currency) + ',"OrderCustomID":' + jsonText(customId) + '}';
      const paid = await pay(shelf, details);
      if (paid === null) return FAILED;
      if (paid.payResult === 'CANCEL') return { ok: false, failure: 'cancelled' };
      if (paid.payResult !== 'SUCCESS') return FAILED;
      const detail = fieldsOf(paid.payDetail);
      const invoice = detail === null ? undefined : detail.InvoiceID;
      if (typeof invoice === 'string' && SAMSUNG_INVOICE.test(invoice)) return { ok: true, receipt: invoice };
      // Paid, with no invoice id to read: the purchase list's unapplied invoice of the product.
      const held = await restore(customId);
      for (const one of held.receipts) if (one.product === product) return { ok: true, receipt: one.receipt };
      return FAILED;
    },
    restore,
  };
}

/** The slice of Samsung's `webapis` the store's `samsungBilling` reads. */
export interface SamsungWebApis {
  readonly billing?: { readonly getProductsList?: unknown; readonly getUserPurchaseList?: unknown; readonly buyItem?: unknown };
  readonly productinfo?: { readonly getSystemConfig?: unknown; readonly ProductInfoConfigKey?: { readonly CONFIG_KEY_SERVICE_COUNTRY?: unknown } };
}

type Method = (...args: unknown[]) => unknown;

/**
 * The store's `webapis` side: `billing`'s three calls and the service country
 * (`productinfo.getSystemConfig(ProductInfoConfigKey.CONFIG_KEY_SERVICE_COUNTRY)`); `null` when
 * one of them is missing (no Checkout here, or the build declares no `billing` privilege).
 */
export function samsungBilling(win: object): SamsungBilling | null {
  const api = (win as { readonly webapis?: SamsungWebApis }).webapis;
  const billing = api === undefined ? undefined : api.billing;
  const info = api === undefined ? undefined : api.productinfo;
  if (billing === undefined || info === undefined) return null;
  const { getProductsList, getUserPurchaseList, buyItem } = billing;
  const { getSystemConfig } = info;
  if (typeof getProductsList !== 'function' || typeof getUserPurchaseList !== 'function' || typeof buyItem !== 'function' || typeof getSystemConfig !== 'function') return null;
  return {
    country: () => (getSystemConfig as Method).call(info, info.ProductInfoConfigKey === undefined ? undefined : info.ProductInfoConfigKey.CONFIG_KEY_SERVICE_COUNTRY),
    getProductsList: (appId, countryCode, pageSize, pageNumber, checkValue, serverType, onsuccess, onerror) => {
      (getProductsList as Method).call(billing, appId, countryCode, pageSize, pageNumber, checkValue, serverType, onsuccess, onerror);
    },
    getUserPurchaseList: (appId, customId, countryCode, pageNumber, checkValue, serverType, onsuccess, onerror) => {
      (getUserPurchaseList as Method).call(billing, appId, customId, countryCode, pageNumber, checkValue, serverType, onsuccess, onerror);
    },
    buyItem: (appId, serverType, paymentDetails, onsuccess, onerror) => {
      (buyItem as Method).call(billing, appId, serverType, paymentDetails, onsuccess, onerror);
    },
  };
}
