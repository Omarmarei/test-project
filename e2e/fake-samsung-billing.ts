import type { Page } from '@playwright/test';

/**
 * A fake of Samsung's `webapis.billing` and `productinfo` (RELAY step 76a3) on the desktop, where
 * `?store=samsung` makes licence.js take platform-tizen's Samsung store over `window.webapis`
 * (`samsungBilling(window)`). Installed by `addInitScript` before the first load, so every page of
 * the test has it. It plays Samsung Checkout where the app meets it (Samsung's Billing API
 * reference and its sample's `checkout.js`, Lablo-docs/research/04-store-server-apis.md §3 and §10):
 *
 * - `productinfo.getSystemConfig(ProductInfoConfigKey.CONFIG_KEY_SERVICE_COUNTRY)` gives the
 *   country the test sets, exactly as set;
 * - `billing.getProductsList` answers `apiResult`, a JSON string: `CPStatus` `100000`, `CPResult`
 *   `EOF`, `ItemDetails` with our three items and one that isn't ours, each `Price` and `CurrencyID`
 *   the country's (`FAKE_SAMSUNG_PRICES`; a country with none lists nothing);
 * - `billing.buyItem` answers as the test sets `buy`: `success` (`SUCCESS`, `payDetail` a JSON
 *   string with the `InvoiceID`), `no-invoice` (`SUCCESS` and no `payDetail`), `cancel` (`CANCEL`),
 *   `fail` (`FAILED`); a paid one is listed, unapplied, under its `OrderCustomID`;
 * - `billing.getUserPurchaseList` gives the custom ID's invoices in pages of `pageSize`
 *   (`hasNext:TRUE` while more follow, then `EOF`), `CancelStatus` and `AppliedStatus` as given.
 *
 * Every answer comes 50 ms later, on the success callback. The page's `window.__samsungFake` keeps
 * the state (`setSamsung`, `addInvoices`) and records each call's arguments (`samsungRecord`), so a
 * test asserts that the TV used our server's key, app id and zone.
 */

/** An invoice in the fake's purchase lists. */
export interface SamsungFakeInvoice {
  /** The custom ID it was bought under: the household's id. */
  readonly customId: string;
  readonly InvoiceID: string;
  readonly ItemID: string;
  /** Samsung's booleans: `true`/`false`, or their text. */
  readonly AppliedStatus: boolean | string;
  readonly CancelStatus: boolean | string;
}

/** What `buyItem` answers next. */
export type SamsungFakeBuy = 'success' | 'no-invoice' | 'cancel' | 'fail';

export interface SamsungFakeSetup {
  /** The TV's service country, as `getSystemConfig` gives it. */
  readonly country: string;
  readonly buy: SamsungFakeBuy;
  /** The purchase list's page size (Samsung's is 100; small here to read several pages). */
  readonly pageSize: number;
  readonly invoices: readonly SamsungFakeInvoice[];
}

/** One country's prices: the currency, and each item's `Price`. */
export interface SamsungFakePrice {
  readonly currency: string;
  readonly one: number;
  readonly home: number;
  /** One to Home (step 90c2; test values, leg 473's). */
  readonly upgrade: number;
}

/** The prices the fake lists, by country. */
export const FAKE_SAMSUNG_PRICES: Readonly<Record<string, SamsungFakePrice>> = {
  US: { currency: 'USD', one: 12.99, home: 24.99, upgrade: 12 },
  SA: { currency: 'SAR', one: 49, home: 94, upgrade: 45 },
};

/** Our items as Samsung's DPI portal lists them (platform-tizen's `SAMSUNG_PRODUCT_IDS`), and their titles there. */
export const FAKE_SAMSUNG_ITEMS = {
  one: { id: 'LABLO_ONE', title: 'Lablo One' },
  home: { id: 'LABLO_HOME', title: 'Lablo Home' },
  upgrade: { id: 'LABLO_HOME_UPGRADE', title: 'Lablo One to Home' },
} as const;
/** An item of the product list that isn't ours. */
export const FAKE_SAMSUNG_OTHER_ITEM = 'OTHER_APP_COINS';

/** What the fake was asked. */
export interface SamsungFakeRecord {
  /** `getSystemConfig` calls. */
  readonly countries: number;
  readonly products: { appId: string; country: string; pageSize: number; page: number; checkValue: string; zone: string }[];
  readonly purchases: { appId: string; customId: string; country: string; page: number; checkValue: string; zone: string }[];
  /** `buyItem`'s calls, `paymentDetails` parsed. */
  readonly buys: { appId: string; zone: string; details: Record<string, unknown> }[];
}

export const SAMSUNG_FAKE_DEFAULTS: SamsungFakeSetup = { country: 'US', buy: 'success', pageSize: 100, invoices: [] };

interface FakeArgs {
  readonly setup: SamsungFakeSetup;
  readonly prices: Readonly<Record<string, SamsungFakePrice>>;
  readonly items: typeof FAKE_SAMSUNG_ITEMS;
  readonly other: string;
}

/** The fake, as the page runs it (serialised by Playwright: it sees nothing but `args`). */
function installFake(args: FakeArgs): void {
  type Callback = (data: unknown) => void;
  const state = { country: args.setup.country, buy: args.setup.buy, pageSize: args.setup.pageSize, invoices: args.setup.invoices.slice() };
  const record = { countries: 0, products: [] as unknown[], purchases: [] as unknown[], buys: [] as unknown[] };
  const later = (run: () => void): void => {
    setTimeout(run, 50);
  };
  const KEY = 'CONFIG_KEY_SERVICE_COUNTRY';
  (window as unknown as { __samsungFake: unknown }).__samsungFake = { state, record };
  (window as unknown as { webapis: unknown }).webapis = {
    productinfo: {
      ProductInfoConfigKey: { CONFIG_KEY_SERVICE_COUNTRY: KEY },
      getSystemConfig(key: unknown): string {
        record.countries += 1;
        if (key !== KEY) throw new Error('The fake knows no system config key ' + String(key));
        return state.country;
      },
    },
    billing: {
      getProductsList(appId: string, country: string, pageSize: number, page: number, checkValue: string, zone: string, onsuccess: Callback): void {
        record.products.push({ appId, country, pageSize, page, checkValue, zone });
        later(() => {
          const price = args.prices[country];
          const items =
            price === undefined
              ? []
              : [
                  { Seq: 1, ItemID: args.items.one.id, ItemTitle: args.items.one.title, ItemType: 2, Price: price.one, CurrencyID: price.currency },
                  { Seq: 2, ItemID: args.other, ItemTitle: 'Coins', ItemType: 1, Price: 0.99, CurrencyID: price.currency },
                  { Seq: 3, ItemID: args.items.home.id, ItemTitle: args.items.home.title, ItemType: 2, Price: price.home, CurrencyID: price.currency },
                  { Seq: 4, ItemID: args.items.upgrade.id, ItemTitle: args.items.upgrade.title, ItemType: 2, Price: price.upgrade, CurrencyID: price.currency },
                ];
          onsuccess({ apiResult: JSON.stringify({ CPStatus: '100000', CPResult: 'EOF', TotalCount: items.length, ItemDetails: items }) });
        });
      },
      getUserPurchaseList(appId: string, customId: string, country: string, page: number, checkValue: string, zone: string, onsuccess: Callback): void {
        record.purchases.push({ appId, customId, country, page, checkValue, zone });
        later(() => {
          const mine = state.invoices.filter((one) => one.customId === customId);
          const start = (page - 1) * state.pageSize;
          const shown = mine.slice(start, start + state.pageSize);
          const details = shown.map((one, i) => ({
            Seq: start + i + 1,
            InvoiceID: one.InvoiceID,
            ItemID: one.ItemID,
            ItemTitle: one.ItemID,
            ItemType: 2,
            OrderTime: '20261201090000',
            Price: '49.99',
            OrderCurrencyID: 'USD',
            CancelStatus: one.CancelStatus,
            AppliedStatus: one.AppliedStatus,
          }));
          onsuccess({ apiResult: JSON.stringify({ CPStatus: '100000', CPResult: start + state.pageSize < mine.length ? 'hasNext:TRUE' : 'EOF', TotalCount: details.length, InvoiceDetails: details }) });
        });
      },
      buyItem(appId: string, zone: string, paymentDetails: string, onsuccess: Callback): void {
        const details = JSON.parse(paymentDetails) as Record<string, unknown>;
        record.buys.push({ appId, zone, details });
        const answer = state.buy;
        later(() => {
          if (answer === 'cancel') {
            onsuccess({ payResult: 'CANCEL', payDetail: '{}' });
            return;
          }
          if (answer === 'fail') {
            onsuccess({ payResult: 'FAILED', payDetail: '{}' });
            return;
          }
          const invoice = 'DPI' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 8).toUpperCase();
          state.invoices.push({ customId: String(details.OrderCustomID), InvoiceID: invoice, ItemID: String(details.OrderItemID), AppliedStatus: false, CancelStatus: false });
          onsuccess(answer === 'no-invoice' ? { payResult: 'SUCCESS' } : { payResult: 'SUCCESS', payDetail: JSON.stringify({ InvoiceID: invoice }) });
        });
      },
    },
  };
}

/** Installs the fake for every page of the test, before the first load. */
export async function installSamsungBilling(page: Page, setup: Partial<SamsungFakeSetup> = {}): Promise<void> {
  const args: FakeArgs = { setup: { ...SAMSUNG_FAKE_DEFAULTS, ...setup }, prices: FAKE_SAMSUNG_PRICES, items: FAKE_SAMSUNG_ITEMS, other: FAKE_SAMSUNG_OTHER_ITEM };
  await page.addInitScript(installFake, args);
}

type FakeWindow = Window & { __samsungFake: { state: { country: string; buy: SamsungFakeBuy; pageSize: number; invoices: SamsungFakeInvoice[] }; record: SamsungFakeRecord } };

/** Changes the fake's country, its next purchase's answer or its page size. */
export async function setSamsung(page: Page, changes: Partial<Pick<SamsungFakeSetup, 'country' | 'buy' | 'pageSize'>>): Promise<void> {
  await page.evaluate((next) => Object.assign((window as unknown as FakeWindow).__samsungFake.state, next), changes);
}

/** Adds invoices to the fake's purchase lists, after those there. */
export async function addInvoices(page: Page, invoices: readonly SamsungFakeInvoice[]): Promise<void> {
  await page.evaluate((more) => {
    (window as unknown as FakeWindow).__samsungFake.state.invoices.push(...more);
  }, invoices);
}

/** The fake's purchase lists now. */
export function samsungInvoices(page: Page): Promise<SamsungFakeInvoice[]> {
  return page.evaluate(() => (window as unknown as FakeWindow).__samsungFake.state.invoices);
}

/** What the fake was asked so far. */
export function samsungRecord(page: Page): Promise<SamsungFakeRecord> {
  return page.evaluate(() => (window as unknown as FakeWindow).__samsungFake.record);
}

/** A price as the TV writes it (`Intl` in English, in the page's own engine). */
export function samsungPriceText(page: Page, amount: number, currency: string): Promise<string> {
  return page.evaluate(([value, code]) => new Intl.NumberFormat('en', { style: 'currency', currency: code }).format(value), [amount, currency] as const);
}
