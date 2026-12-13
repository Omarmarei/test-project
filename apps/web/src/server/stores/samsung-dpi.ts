/**
 * Samsung Checkout's DPI calls from our server (RELAY step 71c1; ADR-016 §G;
 * Lablo-docs/research/04-store-server-apis.md Part 1): the purchase list, verify and apply.
 *
 * - **The hosts are Samsung's two**, chosen by zone and never by a request: `PRD`
 *   `checkoutapi.samsungcheckout.com` and `DEV` `sbox-checkoutapi.samsungcheckout.com` (the
 *   staging host Samsung's sample names), each under `/openapi/invoice/`. This is the one file the
 *   outbound-network lint lets call `fetch` for a store (eslint.config.js `FETCH_ALLOWED_RULES`),
 *   and every call goes through `serviceRequest`, which checks the origin first.
 * - **The DPI key never leaves the server:** it only keys `CheckValue`, Base64 of HMAC-SHA256 under
 *   the key's text over the list's fields joined with nothing between (`AppID + CustomID +
 *   CountryCode + ItemType + PageNumber`). Verify and apply take none.
 * - **`CustomID` is the household id**, which the TV passes to `buyItem` as `OrderCustomID`
 *   (step 74), so the list holds the household's invoices only.
 * - **The TV reads two lists itself** (step 76a1): Samsung's product list and the household's
 *   purchase list, through `webapis.billing`. Their `CheckValue` needs the key, so the server makes
 *   it (`productsKey`, `purchasesKey`: no call to Samsung) and answers it with the app id and the
 *   zone, so the TV buys where the server verifies.
 * - **Every call is a JSON POST** with a 5 s limit. Anything but `CPStatus` `"100000"`, an HTTP
 *   error, an answer it can't read or a timeout throws a `ServiceError` whose code (`SAMSUNG_…`)
 *   is all the log shows: never a key, an invoice or a household.
 * - **The answer's own `CheckValue` isn't checked:** TLS to a pinned host proves who answered, and
 *   Samsung's page gives its field range as `[0]…[TotalCount]`, which looks off by one.
 *
 * Env (step 34): `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, all three or none. They
 * are read when the first Samsung purchase comes, so an unset or malformed value answers 503 for
 * Samsung's purchases only (the message names the variables) and the checks go on.
 */
import { createHmac } from 'node:crypto';
import { SAMSUNG_LIST_PAGES_MAX } from '@lablo/protocol';
import { isSet, LicenceSetupError, requiredEnv } from '../licence-setup';
import type { PaidPrice } from '../purchase-price';
import { paidPrice } from '../purchase-price';
import { drain, serviceRequest, ServiceError } from '../service-request';

export const SAMSUNG_DPI_ORIGINS = { PRD: 'https://checkoutapi.samsungcheckout.com', DEV: 'https://sbox-checkoutapi.samsungcheckout.com' } as const;
export type SamsungZone = keyof typeof SAMSUNG_DPI_ORIGINS;
const PATH = '/openapi/invoice/';

/** How long one call may take; a purchase makes three or more. */
export const SAMSUNG_DPI_TIMEOUT_MS = 5_000;
/** Pages of 100 invoices read at most before the list is refused as too long (the TV's limit too: protocol's). */
export { SAMSUNG_LIST_PAGES_MAX };
/** `CPStatus` for success. */
const SUCCESS = '100000';
/** "All items" (Samsung: the server "MUST use 2"). */
const ALL_ITEMS = '2';

export const SAMSUNG_ENV = ['SAMSUNG_DPI_KEY', 'SAMSUNG_APP_ID', 'SAMSUNG_DPI_ZONE'] as const;

export interface SamsungDpiSetup {
  readonly key: string;
  readonly appId: string;
  readonly zone: SamsungZone;
}

/** One invoice of the household's list, as the purchase reads it. */
export interface SamsungInvoice {
  readonly invoiceId: string;
  /** Our product id (`STORE_PRODUCT_IDS`), or any other the list holds. */
  readonly itemId: string;
  /** Samsung's `CancelStatus`: the sale was cancelled (refunded). */
  readonly cancelled: boolean;
  /** Samsung's `AppliedStatus`. */
  readonly applied: boolean;
  /**
   * Its `Price` (before promotions) in its `OrderCurrencyID` (RELAY step 94e4), read leniently: null
   * when either is missing or odd, which never fails the purchase.
   */
  readonly price: PaidPrice | null;
}

/** What the TV needs to read one of Samsung's lists itself (step 76a1): protocol's `SamsungListResponse`. */
export interface SamsungListKey {
  readonly appId: string;
  readonly zone: SamsungZone;
  readonly checkValue: string;
}

/** What the licence routes ask of Samsung Checkout (tests give a fake). */
export interface SamsungCheckout {
  /** The invoice `invoiceId` in the list for `customId`, or null when the list has none. */
  findInvoice(customId: string, country: string, invoiceId: string): Promise<SamsungInvoice | null>;
  /** Every invoice in the list for `customId`, all its pages (the daily job's re-read, RELAY step 94f6c). */
  allInvoices(customId: string, country: string): Promise<readonly SamsungInvoice[]>;
  /** Resolves when Samsung says the purchase succeeded; throws otherwise. */
  verify(customId: string, country: string, invoiceId: string): Promise<void>;
  /** Tells Samsung the product was given; throws unless it says so. */
  apply(customId: string, country: string, invoiceId: string): Promise<void>;
  /** The product list's key for `country` (`AppID + CountryCode`); calls nobody. */
  productsKey(country: string): SamsungListKey;
  /** The purchase list's for the household `customId`, page `page` (as `findInvoice` keys its own); calls nobody. */
  purchasesKey(customId: string, country: string, page: number): SamsungListKey;
}

/** Base64 of HMAC-SHA256 under the key's text, over the fields joined with nothing between. */
export function checkValue(key: string, fields: readonly (string | number)[]): string {
  return createHmac('sha256', Buffer.from(key, 'utf8')).update(fields.join(''), 'utf8').digest('base64');
}

type Answer = Readonly<Record<string, unknown>>;

const badAnswer = (): ServiceError => new ServiceError('SAMSUNG_BAD_ANSWER');

/** A JSON boolean, or Samsung's text for one. */
function flag(value: unknown): boolean {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw badAnswer();
}

/** An id as text (Samsung documents strings; a number is taken as its digits). */
function idText(value: unknown): string {
  if (typeof value === 'string' && value !== '') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  throw badAnswer();
}

function invoiceOf(value: unknown): SamsungInvoice {
  if (typeof value !== 'object' || value === null) throw badAnswer();
  const fields = value as Answer;
  return {
    invoiceId: idText(fields.InvoiceID),
    itemId: idText(fields.ItemID),
    cancelled: flag(fields.CancelStatus),
    applied: flag(fields.AppliedStatus),
    price: paidPrice(fields.Price, fields.OrderCurrencyID),
  };
}

export interface SamsungDpiOptions {
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

export class SamsungDpiClient implements SamsungCheckout {
  private readonly setup: SamsungDpiSetup;
  private readonly origin: string;
  private readonly send: typeof fetch;
  private readonly timeoutMs: number;

  constructor(setup: SamsungDpiSetup, options: SamsungDpiOptions = {}) {
    this.setup = setup;
    this.origin = SAMSUNG_DPI_ORIGINS[setup.zone];
    this.send = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? SAMSUNG_DPI_TIMEOUT_MS;
  }

  /** One call: the answer's fields once its `CPStatus` says success. */
  private async call(name: 'list' | 'verify' | 'apply', body: Answer): Promise<Answer> {
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json;charset=UTF-8', accept: 'application/json;charset=UTF-8' },
      body: JSON.stringify(body),
    };
    const response = await serviceRequest('SAMSUNG', this.send, this.origin, `${this.origin}${PATH}${name}`, init, this.timeoutMs);
    if (!response.ok) {
      await drain(response);
      throw new ServiceError(`SAMSUNG_HTTP_${response.status}`);
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch {
      throw badAnswer();
    }
    if (typeof answer !== 'object' || answer === null) throw badAnswer();
    const status = (answer as Answer).CPStatus;
    if (typeof status !== 'string') throw badAnswer();
    if (status !== SUCCESS) throw new ServiceError(`SAMSUNG_DPI_${/^\d{1,10}$/.test(status) ? status : 'STATUS'}`);
    return answer as Answer;
  }

  /** The purchase list's fields joined for its `CheckValue`. */
  private purchasesValue(customId: string, country: string, page: number): string {
    const { key, appId } = this.setup;
    return checkValue(key, [appId, customId, country, ALL_ITEMS, page]);
  }

  /**
   * Reads the household's list page by page, each invoice in turn, until `take` answers true or the
   * list ends. A list past `SAMSUNG_LIST_PAGES_MAX` pages is refused.
   */
  private async eachInvoice(customId: string, country: string, take: (invoice: SamsungInvoice) => boolean): Promise<void> {
    const { appId } = this.setup;
    for (let page = 1; page <= SAMSUNG_LIST_PAGES_MAX; page++) {
      const answer = await this.call('list', {
        AppID: appId,
        CustomID: customId,
        CountryCode: country,
        ItemType: ALL_ITEMS,
        PageNumber: page,
        CheckValue: this.purchasesValue(customId, country, page),
      });
      const details = answer.InvoiceDetails ?? [];
      if (!Array.isArray(details)) throw badAnswer();
      for (const detail of details) if (take(invoiceOf(detail))) return;
      // "hasNext:TRUE" while there are more pages; "EOF" on the last; "Your Invoice Not Found" for none.
      if (typeof answer.CPResult !== 'string' || answer.CPResult.trim().toLowerCase() !== 'hasnext:true') return;
    }
    throw new ServiceError('SAMSUNG_LIST_TOO_LONG');
  }

  async findInvoice(customId: string, country: string, invoiceId: string): Promise<SamsungInvoice | null> {
    const found: SamsungInvoice[] = [];
    await this.eachInvoice(customId, country, (invoice) => {
      if (invoice.invoiceId !== invoiceId) return false;
      found.push(invoice);
      return true;
    });
    return found[0] ?? null;
  }

  async allInvoices(customId: string, country: string): Promise<readonly SamsungInvoice[]> {
    const all: SamsungInvoice[] = [];
    await this.eachInvoice(customId, country, (invoice) => {
      all.push(invoice);
      return false;
    });
    return all;
  }

  async verify(customId: string, country: string, invoiceId: string): Promise<void> {
    await this.call('verify', { AppID: this.setup.appId, InvoiceID: invoiceId, CustomID: customId, CountryCode: country });
  }

  async apply(customId: string, country: string, invoiceId: string): Promise<void> {
    await this.call('apply', { AppID: this.setup.appId, InvoiceID: invoiceId, CustomID: customId, CountryCode: country });
  }

  productsKey(country: string): SamsungListKey {
    const { key, appId, zone } = this.setup;
    return { appId, zone, checkValue: checkValue(key, [appId, country]) };
  }

  purchasesKey(customId: string, country: string, page: number): SamsungListKey {
    const { appId, zone } = this.setup;
    return { appId, zone, checkValue: this.purchasesValue(customId, country, page) };
  }
}

type Env = Readonly<Record<string, string | undefined>>;

/** The DPI key: printable, no spaces (Samsung shows it only as `********`). */
const DPI_KEY = /^[\x21-\x7e]{8,256}$/;
/** Samsung's app id (digits today; letters, dots, dashes and underscores allowed). */
const APP_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** Samsung's setup from the env; a `LicenceSetupError` naming the variables, never a value. */
export function samsungSetupFrom(env: Env): SamsungDpiSetup {
  const { SAMSUNG_DPI_KEY: key, SAMSUNG_APP_ID: appId, SAMSUNG_DPI_ZONE: zone } = requiredEnv(env, SAMSUNG_ENV, 'Samsung Checkout');
  if (zone !== 'PRD' && zone !== 'DEV') throw new LicenceSetupError('SAMSUNG_DPI_ZONE is neither PRD nor DEV');
  if (!DPI_KEY.test(key)) throw new LicenceSetupError('SAMSUNG_DPI_KEY is not a key (8 to 256 printable characters, no spaces)');
  if (!APP_ID.test(appId)) throw new LicenceSetupError('SAMSUNG_APP_ID is not an app id (1 to 64 letters, digits, dots, dashes or underscores)');
  if (zone === 'DEV' && isSet(env, 'VERCEL') && env.VERCEL_ENV === 'production') throw new LicenceSetupError('SAMSUNG_DPI_ZONE is DEV on Vercel’s production');
  return { key, appId, zone };
}

const kept = globalThis as typeof globalThis & { labloSamsungCheckout?: SamsungCheckout };

/** The process's client, made from the env on first use (the purchase route's `deps.samsung`). */
export function samsungCheckout(env: Env = process.env): SamsungCheckout {
  kept.labloSamsungCheckout ??= new SamsungDpiClient(samsungSetupFrom(env));
  return kept.labloSamsungCheckout;
}

/** Forgets the process's client (tests). */
export function resetSamsungCheckout(): void {
  delete kept.labloSamsungCheckout;
}
