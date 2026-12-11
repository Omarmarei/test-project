/**
 * LG's store (RELAY step 75a2, Omar's choice of 2026-12-01): Paymentwall's own TV payment screens,
 * its Smart TV SDK (`pwsmart.1.4.js`), loaded from Paymentwall at the Buy screen's first opening.
 * Paymentwall takes the payment on its screens (the card on the remote, or a link or QR code for a
 * phone) and tells the server by its pingback; the TV only waits for the licence its checks bring
 * (a `PingbackStore`). No email and no card detail passes through Lablo; no luna call (the ACG
 * check stays empty).
 *
 * - **Loading:** the SDK's script, then its platform file (`PWSmartGatewayOnLoadedCallback`:
 *   `showPaymentForm` needs its `PWSmartPlatform`), within `PAYMENTWALL_LOAD_MS`. Google Analytics
 *   off first (`_googleAnalyticsWebPropertyId = false`: its `init` loads it otherwise), then
 *   `init({key, brand: 'lgtv', lang: 'en', containerId})`. A load that failed is tried again at the
 *   next opening.
 * - **The shelf:** `getProductDetails` for each product (the dashboard's price for the viewer's
 *   country, which Paymentwall finds by the address: the shelf names none), each within the same
 *   time (a network error leaves its answer out for ever). No product: no shelf.
 * - **A purchase:** the household id's 32 bytes as 64 hex digits (`userId`: Paymentwall takes up
 *   to 64 alphanumerics, and writes it into code it makes, so hex only), the form opened once the
 *   OK key that chose the offer is up (Paymentwall selects on keyup) or after `PAYMENTWALL_KEYUP_MS`,
 *   in a full-screen container shown only while the form is open. The answer comes when the form
 *   closes (`onExit`): paid when its success came first; `failed` after another failure than the
 *   viewer leaving (`PAYMENTWALL_USER_EXIT`), else `cancelled`. A failure that leaves the form up
 *   ("Product is not found") closes it, and so does a form that isn't up after `PAYMENTWALL_SHOW_MS`
 *   (a session with no answer leaves its preloader up for ever, and Back does nothing there).
 * - **Its stylesheets are on only while its form is open:** `pwsmart.css` has a global `input` rule
 *   with `!important` colour, size and indent that would restyle the app's own fields.
 *
 * The logic (`createPaymentwallStore`) works on a `PaymentwallPage`; `paymentwallPage(window)` is
 * the page's DOM side (e2e holds it, with a fake SDK served for its address).
 */
import type { PingbackStore, StoreNoSale, StoreOffer, StorePaid, StoreProduct, StoreRestored, StoreShelf } from '@lablo/platform-api';
import { PAYMENTWALL_STORE, STORE_PRODUCTS } from '@lablo/platform-api';

/** Where Paymentwall's files are (its SDK fetches its platform file, styles and words from here). */
export const PAYMENTWALL_ASSETS = 'https://api.paymentwall.com/js/pwsmart/';
/** The SDK. The Tizen build must never hold it (tools/build's `FOREIGN_MARKERS`: `pwsmart`). */
export const PAYMENTWALL_SDK_URL = PAYMENTWALL_ASSETS + 'ver/pwsmart.1.4.js';
/** The products as Paymentwall knows them (its `productId`, the pingback's `goodsid`): apps/web's `STORE_PRODUCT_IDS`. */
export const PAYMENTWALL_PRODUCT_IDS: Readonly<Record<StoreProduct, string>> = { one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' };
/** The SDK's load, and each product's details. */
export const PAYMENTWALL_LOAD_MS = 20_000;
/** How long the form may take to show (its session started) before it is closed as failed. */
export const PAYMENTWALL_SHOW_MS = 30_000;
/** The OK key's keyup waited for before the form opens. */
export const PAYMENTWALL_KEYUP_MS = 300;
/** Paymentwall's failure code for the viewer leaving its form ("User cancelled payment process"). */
export const PAYMENTWALL_USER_EXIT = 1000;
/** The form's container. */
export const PAYMENTWALL_CONTAINER = 'lablo-paymentwall';

/** A product as `getProductDetails` answers it (the fields read here). */
export interface PaymentwallProduct {
  readonly amount?: unknown;
  readonly currency?: unknown;
}

/** The slice of Paymentwall's `PWSmartGateway` used here. */
export interface PaymentwallGateway {
  _googleAnalyticsWebPropertyId?: unknown;
  init(options: { key: string; brand: string; lang: string; containerId: string }): void;
  getProductDetails(params: { productId: string }, onSuccess: (product: PaymentwallProduct) => void, onFailure: (answer: unknown) => void): void;
  showPaymentForm(params: { productId: string; userId: string; onExit: () => void }, onSuccess: () => void, onFailure: (error: unknown) => void): void;
  onClose(): void;
}

/** What the store needs of the page (`paymentwallPage(window)`; tests pass a fake). */
export interface PaymentwallPage {
  /** Adds the script at `url`; settles once it ran, or failed to load. */
  load(url: string): Promise<void>;
  /** Paymentwall's gateway once its script ran. */
  gateway(): PaymentwallGateway | undefined;
  /** `ready` runs when Paymentwall's platform file is in (its `PWSmartGatewayOnLoadedCallback`). */
  onPlatform(ready: () => void): void;
  /** The form's container's id (the container made at the first call). */
  container(): string;
  /** Shows the container and turns Paymentwall's stylesheets on, or hides it and turns them off. */
  showForm(open: boolean): void;
  /** Paymentwall's form is up (its `#pw_smart_wrapper`), not only its preloader. */
  formShown(): boolean;
  /** `listener` hears each keyup; returns a function that stops it. */
  onKeyUp(listener: () => void): () => void;
}

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * A household id (32 bytes as 43 base64url characters, the 2 spare bits zero) as 64 lowercase hex
 * digits, the pingback's `uid` (apps/web's `pingbackHouseholdId` maps it back); `null` for anything else.
 */
export function householdHex(id: string): string | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  let hex = '';
  let held = 0;
  let bits = 0;
  for (let i = 0; i < id.length; i++) {
    held = (held << 6) | BASE64URL.indexOf(id.charAt(i));
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      const byte = held >> bits;
      hex += (byte < 16 ? '0' : '') + byte.toString(16);
      held &= (1 << bits) - 1;
    }
  }
  return held === 0 ? hex : null;
}

/** A product's price text: its amount in its currency, written in English as Paymentwall's screens are; `null` without both. */
export function paymentwallPrice(product: PaymentwallProduct): string | null {
  const amount = typeof product.amount === 'number' || typeof product.amount === 'string' ? Number(product.amount) : NaN;
  const currency = product.currency;
  if (!(isFinite(amount) && amount > 0) || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return null;
  return new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
}

/** Paymentwall's failure code (`{type: 'error', code}`), if any. */
function failureCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null ? (error as { readonly code?: unknown }).code : undefined;
}

const FAILED: StoreNoSale = { ok: false, failure: 'failed' };

export interface PaymentwallStoreOptions {
  /** The project's public key (the build's `__PAYMENTWALL_KEY__`). */
  readonly key: string;
  readonly page: PaymentwallPage;
}

export function createPaymentwallStore(options: PaymentwallStoreOptions): PingbackStore {
  const { key, page } = options;
  let loading: Promise<PaymentwallGateway> | null = null;

  const load = (): Promise<PaymentwallGateway> =>
    new Promise<PaymentwallGateway>((resolve, reject) => {
      let ran = false;
      let platform = false;
      const timer = setTimeout(() => reject(new Error('Paymentwall did not load in time')), PAYMENTWALL_LOAD_MS);
      const both = (): void => {
        if (!ran || !platform) return;
        clearTimeout(timer);
        const gateway = page.gateway();
        if (gateway === undefined) {
          reject(new Error('Paymentwall loaded without its gateway'));
          return;
        }
        gateway._googleAnalyticsWebPropertyId = false;
        gateway.init({ key, brand: 'lgtv', lang: 'en', containerId: page.container() });
        // Its stylesheets came with it: off until its form opens.
        page.showForm(false);
        resolve(gateway);
      };
      page.onPlatform(() => {
        platform = true;
        both();
      });
      page.load(PAYMENTWALL_SDK_URL).then(
        () => {
          ran = true;
          both();
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });

  /** The gateway, loaded once (again after a failure). */
  const ready = (): Promise<PaymentwallGateway> => {
    if (loading === null)
      loading = load().catch((error: unknown) => {
        loading = null;
        throw error;
      });
    return loading;
  };

  /** One product's offer, or `null` (none at Paymentwall, no price, an error, no answer in time). */
  const offer = (gateway: PaymentwallGateway, product: StoreProduct): Promise<StoreOffer | null> =>
    new Promise<StoreOffer | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), PAYMENTWALL_LOAD_MS);
      const answer = (found: StoreOffer | null): void => {
        clearTimeout(timer);
        resolve(found);
      };
      try {
        gateway.getProductDetails(
          { productId: PAYMENTWALL_PRODUCT_IDS[product] },
          (details) => {
            const price = paymentwallPrice(details);
            answer(price === null ? null : { product, price });
          },
          () => answer(null),
        );
      } catch (error) {
        console.warn('Paymentwall could not read a product', error);
        answer(null);
      }
    });

  /** The form, open until it closes: paid, left, or failed. */
  const pay = (gateway: PaymentwallGateway, product: StoreProduct, userId: string): Promise<StorePaid> =>
    new Promise<StorePaid>((resolve) => {
      let paid = false;
      let failed = false;
      let settled = false;
      let shown: ReturnType<typeof setTimeout> | null = null;
      const settle = (): void => {
        if (settled) return;
        settled = true;
        if (shown !== null) clearTimeout(shown);
        page.showForm(false);
        resolve(paid ? { ok: true } : { ok: false, failure: failed ? 'failed' : 'cancelled' });
      };
      /** Closes a form that can't go on (its `onClose` answers through `onExit`). */
      const close = (): void => {
        failed = true;
        try {
          gateway.onClose();
        } catch (error) {
          console.warn('Paymentwall could not close its form', error);
        }
        settle();
      };
      const open = (): void => {
        page.showForm(true);
        shown = setTimeout(() => {
          if (!page.formShown()) close();
        }, PAYMENTWALL_SHOW_MS);
        try {
          gateway.showPaymentForm(
            { productId: PAYMENTWALL_PRODUCT_IDS[product], userId, onExit: settle },
            () => {
              paid = true;
            },
            (error) => {
              // The viewer leaving: its `onExit` came first.
              if (failureCode(error) !== PAYMENTWALL_USER_EXIT) close();
            },
          );
        } catch (error) {
          console.warn('Paymentwall could not open its form', error);
          close();
        }
      };
      // The OK key that chose the offer, up first: Paymentwall selects on keyup.
      let gone = false;
      const go = (): void => {
        if (gone) return;
        gone = true;
        clearTimeout(timer);
        stop();
        open();
      };
      const stop = page.onKeyUp(go);
      const timer = setTimeout(go, PAYMENTWALL_KEYUP_MS);
    });

  return {
    id: PAYMENTWALL_STORE,
    async products(): Promise<StoreShelf | null> {
      let gateway: PaymentwallGateway;
      try {
        gateway = await ready();
      } catch (error) {
        console.warn('Paymentwall could not be loaded', error);
        return null;
      }
      const offers: StoreOffer[] = [];
      const found = await Promise.all(STORE_PRODUCTS.map((product) => offer(gateway, product)));
      for (let i = 0; i < found.length; i++) if (found[i] !== null) offers.push(found[i]!);
      return offers.length === 0 ? null : { country: null, offers };
    },
    async buy(product: StoreProduct, customId: string): Promise<StorePaid> {
      const userId = householdHex(customId);
      if (userId === null) return FAILED;
      let gateway: PaymentwallGateway;
      try {
        gateway = await ready();
      } catch (error) {
        console.warn('Paymentwall could not be loaded', error);
        return FAILED;
      }
      return pay(gateway, product, userId);
    },
    // Paymentwall's pingback brings every purchase to the server: the TV holds none, and knows of none.
    restore: (): Promise<StoreRestored> => Promise.resolve({ receipts: [], owned: [] }),
  };
}

/** The window as Paymentwall's SDK leaves it. */
interface PaymentwallWindow {
  readonly document: Document;
  PWSmartGateway?: PaymentwallGateway;
  PWSmartGatewayOnLoadedCallback?: () => void;
}

/** The page's side of the store: the script, the container, Paymentwall's stylesheets, the keys. */
export function paymentwallPage(win: PaymentwallWindow): PaymentwallPage {
  const doc = win.document;
  let box: HTMLElement | null = null;
  const container = (): HTMLElement => {
    if (box === null) {
      box = doc.createElement('div');
      box.id = PAYMENTWALL_CONTAINER;
      box.style.cssText = 'display:none;position:fixed;left:0;top:0;width:100%;height:100%;z-index:100000';
      doc.body.appendChild(box);
    }
    return box;
  };
  return {
    load: (url) =>
      new Promise<void>((resolve, reject) => {
        const script = doc.createElement('script');
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Paymentwall could not be loaded'));
        script.src = url;
        doc.head.appendChild(script);
      }),
    gateway: () => win.PWSmartGateway,
    onPlatform(ready) {
      win.PWSmartGatewayOnLoadedCallback = ready;
    },
    container: () => container().id,
    showForm(open) {
      container().style.display = open ? 'block' : 'none';
      const links = doc.getElementsByTagName('link');
      for (let i = 0; i < links.length; i++) if (links[i]!.href.indexOf(PAYMENTWALL_ASSETS) === 0) links[i]!.disabled = !open;
    },
    formShown: () => doc.getElementById('pw_smart_wrapper') !== null,
    onKeyUp(listener) {
      doc.addEventListener('keyup', listener, true);
      return () => doc.removeEventListener('keyup', listener, true);
    },
  };
}
