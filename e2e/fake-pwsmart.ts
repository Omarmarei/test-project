import type { Page } from '@playwright/test';
import { PAYMENTWALL_SDK_URL } from '../packages/platform-webos/src/paymentwall';

/**
 * A fake of Paymentwall's Smart TV SDK (RELAY step 75a2) served for its address, so no e2e ever
 * loads Paymentwall's own code or reaches Paymentwall or Google. It acts as the real one where the
 * app meets it (`pwsmart.1.4.js` and `NetCast.js`, read in leg 239):
 *
 * - its script adds its stylesheet (`ver/1.4/pwsmart.css`, served here with a global `input` rule
 *   in red, as the real one's `!important` colour) and calls `PWSmartGatewayOnLoadedCallback` a
 *   moment later, as its platform file does;
 * - `init` loads Google Analytics unless `_googleAnalyticsWebPropertyId` is `false` or `0`;
 * - `getProductDetails` answers the prices the test gives (`amount`, `currency`), else fails;
 * - `showPaymentForm` draws its form (`#pw_smart_wrapper`) in the container and takes the keys as
 *   `document.body.onkeydown/onkeyup` (OK and Back on keyup): OK pays (success, then "Transaction
 *   Complete"), OK again or Back closes it (`onExit`); Back before paying closes it (`onExit`),
 *   then fails with 1000, "User cancelled payment process".
 *
 * The page's `window.__pwFake` records `init`'s options (with the GA setting at the call) and each
 * form's `productId` and `userId`.
 */
export const PAYMENTWALL_ORIGIN = 'https://api.paymentwall.com';
const CSS_URL = PAYMENTWALL_ORIGIN + '/js/pwsmart/ver/1.4/pwsmart.css';

export interface PaymentwallFakeRecord {
  readonly inits: { key: string; brand: string; lang: string; containerId: string; ga: unknown }[];
  readonly forms: { productId: string; userId: string }[];
}

/** Each product's details as Paymentwall answers them (by its id), for the test's prices. */
export type PaymentwallPrices = Readonly<Record<string, { readonly amount: number; readonly currency: string }>>;

export const FAKE_PAYMENTWALL_PRICES: PaymentwallPrices = {
  LABLO_ONE: { amount: 12.99, currency: 'USD' },
  LABLO_HOME: { amount: 24.99, currency: 'USD' },
  // One to Home (step 90c2; leg 473's test value).
  LABLO_HOME_UPGRADE: { amount: 12, currency: 'USD' },
};

function fakeSdk(prices: PaymentwallPrices): string {
  return `(function () {
  var record = (window.__pwFake = { inits: [], forms: [] });
  var prices = ${JSON.stringify(prices)};
  var link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ${JSON.stringify(CSS_URL)};
  document.head.appendChild(link);
  var gateway = {
    _googleAnalyticsWebPropertyId: '',
    _container: '',
    _exit: null,
    init: function (o) {
      record.inits.push({ key: o.key, brand: o.brand, lang: o.lang, containerId: o.containerId, ga: this._googleAnalyticsWebPropertyId });
      this._container = o.containerId;
      if (this._googleAnalyticsWebPropertyId !== false && this._googleAnalyticsWebPropertyId !== 0) {
        var ga = document.createElement('script');
        ga.src = 'https://www.google-analytics.com/analytics.js';
        document.head.appendChild(ga);
      }
    },
    getProductDetails: function (p, ok, fail) {
      var found = prices[p.productId];
      setTimeout(function () { if (found) ok({ id: p.productId, name: p.productId, amount: found.amount, currency: found.currency }); else fail('[]'); }, 50);
    },
    showPaymentForm: function (params, success, failure) {
      var self = this;
      record.forms.push({ productId: params.productId, userId: params.userId });
      self._exit = params.onExit;
      var wrapper = document.createElement('div');
      wrapper.id = 'pw_smart_wrapper';
      wrapper.setAttribute('data-state', 'form');
      wrapper.style.cssText = 'position:absolute;right:48px;top:48px;width:560px;padding:24px;background:#fff;color:#000;font:24px sans-serif';
      wrapper.textContent = 'Paymentwall (fake): ' + params.productId;
      document.getElementById(self._container).appendChild(wrapper);
      var down = document.body.onkeydown;
      var up = document.body.onkeyup;
      var close = function () {
        document.body.onkeydown = down;
        document.body.onkeyup = up;
        if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
        if (typeof self._exit === 'function') self._exit();
      };
      self.onClose = close;
      document.body.onkeydown = function () { return false; };
      document.body.onkeyup = function (e) {
        var paid = wrapper.getAttribute('data-state') === 'paid';
        if (e.keyCode === 13 && !paid) {
          wrapper.setAttribute('data-state', 'paid');
          wrapper.textContent = 'Transaction Complete';
          success();
        } else if (e.keyCode === 13 || e.keyCode === 27 || e.keyCode === 461) {
          close();
          if (!paid) failure({ type: 'error', code: 1000, error: 'User cancelled payment process' });
        }
      };
    },
    onClose: function () {}
  };
  window.PWSmartGateway = gateway;
  setTimeout(function () { try { window.PWSmartGatewayOnLoadedCallback(); } catch (e) {} }, 30);
})();`;
}

/** What reached Paymentwall's and Google's addresses (each answered here, never sent out). */
export interface PaymentwallTraffic {
  readonly paymentwall: string[];
  readonly google: string[];
}

/** Serves the fake for Paymentwall's address on `page`, and records every request to Paymentwall and Google. */
export async function servePaymentwall(page: Page, prices: PaymentwallPrices = FAKE_PAYMENTWALL_PRICES): Promise<PaymentwallTraffic> {
  const traffic: PaymentwallTraffic = { paymentwall: [], google: [] };
  await page.route(`${PAYMENTWALL_ORIGIN}/**`, (route) => {
    const url = route.request().url();
    traffic.paymentwall.push(url);
    if (url === PAYMENTWALL_SDK_URL) return route.fulfill({ contentType: 'application/javascript', body: fakeSdk(prices) });
    if (url === CSS_URL) return route.fulfill({ contentType: 'text/css', body: 'input { color: rgb(255, 0, 0) !important; }' });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route(/google-analytics\.com/, (route) => {
    traffic.google.push(route.request().url());
    return route.fulfill({ status: 404, body: '' });
  });
  return traffic;
}

/** The fake's record (`null` before its script ran). */
export function paymentwallRecord(page: Page): Promise<PaymentwallFakeRecord | null> {
  return page.evaluate(() => (window as unknown as { __pwFake?: PaymentwallFakeRecord }).__pwFake ?? null);
}

/** Paymentwall's stylesheet's `disabled` flags, and whether the form's container shows. */
export function paymentwallStyles(page: Page): Promise<{ disabled: boolean[]; shown: boolean }> {
  return page.evaluate((css) => {
    const links = Array.from(document.getElementsByTagName('link')).filter((link) => link.href === css);
    const box = document.getElementById('lablo-paymentwall');
    return { disabled: links.map((link) => link.disabled), shown: box !== null && getComputedStyle(box).display !== 'none' };
  }, CSS_URL);
}
