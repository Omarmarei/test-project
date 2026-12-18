import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceAgreed, LicencePaymentStartResult, LicenceResult } from '@lablo/data/client';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { PingbackStore, Store, StoreBuy, StorePaid, StoreProduct, StoreReceipt, StoreRestored, StoreShelf } from '@lablo/platform-api';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import { AR } from '../../i18n/ar';
import { ES } from '../../i18n/es';
import { FR } from '../../i18n/fr';
import { LOADED } from '../../i18n/loaded';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import { BuyScreenView } from './BuyScreens';
import type { BuyChoice, BuyNotice, BuyStore } from './buy';
import { CONFIRM_CHECKS, CONFIRM_EVERY_MS, HOME_FOCUS_TVS, LICENCE_BUY_SCREEN, OFFER_ORDER, buyActions, buyable, focusedOffer, homeFirst, paidArrived, paidFor, shelfFor, upgradeOffered } from './buy';
import type { HouseholdHost } from './household';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView, blockedWriteLine, elsewhereText } from './LicencePage';
import { LICENCE_VOUCHER_SCREEN } from './voucher';
import { LICENCE_PHONE_SCREEN, PHONE_CHECKS, PHONE_EVERY_MS } from './phone';
import { LICENCE_TVS_SCREEN } from './seats';
import { encodeQr } from '@lablo/core/qr';

// RELAY step 74a3: the Buy screen, licence.js's screen over the Licence page or the lock card.

const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const DAY = 86_400_000;
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const CODE = '7ABCDEFGHJKMNPQRSTVWXYZ012';
const HOUSEHOLD_ID = 'aGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgY';
const RECEIPT = 'fake-00112233445566778899aabbccddeeff';
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
const SHELF: StoreShelf = { country: 'AE', offers: [{ product: 'one', price: 'AED 73.49' }, { product: 'home', price: 'AED 183.49' }] };
/** SHELF as the Buy screen shows it (decision 20, RELAY step 90b3, Q4): Home first, whatever the store's order. */
const SHOWN: StoreShelf = { country: 'AE', offers: [{ product: 'home', price: 'AED 183.49' }, { product: 'one', price: 'AED 73.49' }] };
/** SHELF as shown when the store account holds a One already (step 90b3b): Home alone. */
const HOME_ONLY: StoreShelf = { country: 'AE', offers: [{ product: 'home', price: 'AED 183.49' }] };
/** A store's `restore` answer: the purchases to post, and the products the account holds (step 90b3b). */
const kept = (receipts: readonly StoreReceipt[] = [], owned: readonly StoreProduct[] = []): StoreRestored => ({ receipts, owned });

type Props = Record<string, unknown> & { children?: unknown };
function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const propsOf = (v: unknown): Props => ((v as VNode | undefined)?.props ?? {}) as Props;
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id || propsOf(v)['testId'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};
/** The price badges on the offers' rows (a row's `badges` prop). */
const pricesOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => String(propsOf(v)['testId']).startsWith('licence-buy-offer-'))
    .map((row) => propsOf(propsOf(row)['badges']));
const buttonsOf = (tree: unknown) =>
  walk(tree)
    // (A badge has a label too: the price's.)
    .filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['label'] === 'string' && propsOf(v)['name'] === undefined && propsOf(v)['tone'] === undefined)
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'trial', ends: T0 + 40 * DAY, reason: null, seats: 0, household: false, ahead: 0, ...fields };
}
const answer = (failure: LicenceResult['failure'], state: LicenceResult['status']['state'] = 'trial'): LicenceResult => ({
  status: { state, ends: null, reason: null, seats: 1, now: T0, changesAt: null },
  token: failure === null ? 'fresh' : 'none',
  failure,
  household: failure === null,
});

const settle = async (): Promise<void> => {
  // (Under fake timers, step 75a2's: their zero-delay turns.)
  for (let i = 0; i < 8; i++) {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
    else await new Promise((resolve) => setTimeout(resolve, 0));
  }
};
/** A list zone's count on the top screen. */
const countOf = (nav: { top: { zone(id: string): unknown } }, id: string): number => (nav.top.zone(id) as { count: number }).count;
const focusOf = (nav: { top: { id: string; active: string; position(id: string): { index: number } } }): string => nav.top.id + '/' + nav.top.active + '/' + nav.top.position(nav.top.active).index;

interface Pending<T> {
  readonly args: unknown[];
  resolve(value: T): void;
  reject(error: unknown): void;
}

/** The API's base in the tests of "Buy on your phone" (step 78w4b2a). */
const BASE = 'https://api.lablo.test';

/**
 * `web` (step 78w4b2a): the licence's `web` switch with that value, and a host with the API's base
 * and the app's language (`base: false`: none).
 */
function setup(options: { initial?: LicenceView | null; store?: Store | null; id?: boolean; shelf?: StoreShelf | null; restoring?: boolean; web?: boolean; base?: boolean | string; start?: boolean; country?: string | null; agree?: boolean; terms?: boolean } = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const shown = signal<LicenceView | null>(options.initial === undefined ? view() : options.initial);
  const asks: Array<Pending<LicenceResult | null> & { ask: LicenceAsk | undefined }> = [];
  const shelves: Pending<StoreShelf | null>[] = [];
  const buys: Pending<StoreBuy>[] = [];
  const ids: Pending<string | null>[] = [];
  const restores: Pending<StoreRestored>[] = [];
  const starts: Pending<LicencePaymentStartResult>[] = [];
  /** What each payment start agreed to (Task 10). */
  const startsAgreed: (LicenceAgreed | undefined)[] = [];
  const pending =<T,>(list: Pending<T>[], args: unknown[]): Promise<T> => new Promise<T>((resolve, reject) => list.push({ args, resolve, reject }));
  /** The box's agreements kept as this TV's (Task 10: `agree`), each held for the test. */
  const agreements: Pending<unknown>[] = [];
  /** Whether the store's last shelf was refused for this TV's kept terms (`terms`: Samsung's `agreeFirst`). */
  const refusing = signal(false);
  const store: BuyStore = {
    id: 'fake',
    products: () => pending(shelves, []),
    buy: (product: StoreProduct, customId: string) => pending(buys, [product, customId]),
    // (Step 76a2: `restoring` holds its answers for the test; otherwise none.)
    restore: (customId: string) => (options.restoring === true ? pending(restores, [customId]) : Promise.resolve(kept())),
    ...(options.terms === true ? { agreeFirst: () => refusing.peek() } : {}),
  };
  const country = signal<string | null>(options.country ?? null);
  const host: HouseholdHost = {
    code: () => Promise.resolve(CODE),
    info: () => Promise.resolve({ platform: 'tizen', model: 'UA32T5300AUXEG' }),
    hasPin: () => Promise.resolve(false),
    ask: () => undefined,
    seats: () => Promise.resolve({ ok: true, seats: [] }),
    remove: () => Promise.resolve({ ok: true, seats: [] }),
    ...(options.id === false ? {} : { id: () => pending(ids, []) }),
    ...(options.country === undefined ? {} : { country }),
    ...(options.web === undefined || options.base === false ? {} : { base: typeof options.base === 'string' ? options.base : BASE, lang: () => lang.value }),
    // The payment start (step 90b1), held for the test; its product, when named (step 90c2), in its args.
    ...(options.start === true ? { paymentStart: (product?: StoreProduct, agreed?: LicenceAgreed) => (startsAgreed.push(agreed), pending(starts, product === undefined ? [] : [product])) } : {}),
    ...(options.agree === true ? { agree: (agreed: LicenceAgreed) => pending(agreements, [agreed]) } : {}),
  };
  const web = signal(options.web === true);
  const lang = signal('en-US');
  const licence = {
    view: shown,
    checkNow: (ask?: LicenceAsk) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ args: [ask], ask, resolve, reject })),
    ...(options.web === undefined ? {} : { web }),
  };
  const page = createLicencePage({
    nav,
    licence,
    household: host,
    editor: { open: () => true },
    ...(options.store === null ? {} : { store: options.store ?? store }),
  });
  /** Opens the page and its Buy screen, the shelf answered (`pending`: left loading). */
  const openBuy = async (shelf: StoreShelf | null | 'pending' = SHELF): Promise<void> => {
    const before = ids.length;
    page.open();
    const actions = licenceActions(shown.peek(), true, page.buy !== null);
    nav.top.focus('actions', actions.indexOf('buy'));
    nav.handle('OK');
    if (shelf !== 'pending' && options.store !== null) {
      shelves.at(-1)!.resolve(shelf);
      await settle();
      // A code kept (step 76a2): the restore's household id, answered unless the test holds the restore.
      if (ids.length > before && options.restoring !== true) {
        ids.at(-1)!.resolve(HOUSEHOLD_ID);
        await settle();
      }
    }
  };
  /** OK on the offer `index` and the create's answer, then the household's id. */
  const buyOffer = async (index: number, create: LicenceResult | null = answer(null)): Promise<void> => {
    nav.top.focus('offers', index);
    nav.handle('OK');
    // The box (Task 10), its button focused.
    nav.handle('OK');
    await settle();
    asks.at(-1)!.resolve(create);
    await settle();
  };
  return { nav, shown, asks, shelves, buys, ids, restores, starts, startsAgreed, agreements, refusing, page, store, web, lang, country, openBuy, buyOffer };
}

/** What the box's button agrees to (Task 10): the terms now published, in the app's language, at the press. */
const AGREED = { version: TERMS_VERSION, lang: 'en', at: expect.any(Number) as number };

describe('the Buy screen: ids, buttons, who offers it', () => {
  it('keeps the screens’ ids by value', () => {
    expect([LICENCE_BUY_SCREEN, LICENCE_VOUCHER_SCREEN]).toEqual(['licence-buy', 'licence-voucher']);
  });

  it('has "I have a voucher" and "Close"; only "Close" while buying; "Try again" and "Close" for a purchase not confirmed', () => {
    expect(buyActions('loading')).toEqual(['voucher', 'close']);
    expect(buyActions('ready')).toEqual(['voucher', 'close']);
    expect(buyActions('buying')).toEqual(['close']);
    expect(buyActions('unconfirmed')).toEqual(['retry', 'close']);
    // A store that tells the server itself (step 75a2): none while its screens are open, Close while confirming, "Check again" when late.
    expect(buyActions('paying')).toEqual([]);
    expect(buyActions('confirming')).toEqual(['close']);
    expect(buyActions('late')).toEqual(['again', 'close']);
  });

  it('a create refused for a full code (step 96k1, T10): "See the TVs" before the voucher, with the offers only; none for this TV on another code or a failure', () => {
    expect(buyActions('ready', false, 'full')).toEqual(['see', 'voucher', 'close']);
    expect(buyActions('ready', true, 'full')).toEqual(['phone', 'see', 'voucher', 'close']);
    expect(buyActions('ready', false, 'elsewhere')).toEqual(['voucher', 'close']);
    expect(buyActions('ready', false, 'failed')).toEqual(['voucher', 'close']);
    expect(buyActions('loading', false, 'full')).toEqual(['voucher', 'close']);
    expect(buyActions('buying', false, 'full')).toEqual(['close']);
  });

  it('is offered for a trial, a lock and a pass (a voucher’s); not for a licence with no end (a One, a Home), no licence needed, or a state not known', () => {
    expect(buyable(view())).toBe(true);
    expect(buyable(view({ state: 'locked', ends: null, reason: 'over' }))).toBe(true);
    expect(buyable(view({ state: 'licensed', ends: T0 + 300 * DAY }))).toBe(true);
    expect(buyable(view({ state: 'licensed', ends: null }))).toBe(false);
    expect(buyable(view({ state: 'exempt', ends: null }))).toBe(false);
    expect(buyable(null)).toBe(false);
  });

  it('puts "Buy a licence" first on the page when it is offered and the page has a Buy screen; "Check now" just before "Close" (step 96k2, T3)', () => {
    expect(licenceActions(view(), true, true)).toEqual(['buy', 'make', 'join', 'check', 'close']);
    expect(licenceActions(view({ seats: 1, household: true }), true, true)).toEqual(['buy', 'show', 'tvs', 'renew', 'check', 'close']);
    expect(licenceActions(view({ state: 'licensed', ends: null, seats: 1, household: true }), true, true)).toEqual(['show', 'tvs', 'renew', 'check', 'close']);
    expect(licenceActions(view(), true, false)).toEqual(['make', 'join', 'check', 'close']);
    expect(licenceActions(view(), true)).toEqual(['make', 'join', 'check', 'close']);
  });

  it('opens a trial’s page on "Buy a licence" (step 96k2, T3): OK there opens the Buy screen', () => {
    const t = setup();
    t.page.open();
    expect(focusOf(t.nav)).toBe('licence/actions/0');
    expect(t.nav.top.zone('actions')).toMatchObject({ count: 5 });
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
  });

  it('keeps the focus on its button when the buttons change while the page is open (step 96k2): "Check now" stays focused as Buy goes and comes', async () => {
    const t = setup();
    t.page.open();
    // Trial: buy, make, join, check, close. Focus on "Check now".
    t.nav.top.focus('actions', 3);
    t.nav.handle('OK');
    expect(t.asks).toHaveLength(1);
    // Its answer: a Home on a code (nothing to buy): show, tvs, renew, check, close.
    t.shown.value = view({ state: 'licensed', ends: null, seats: 1, household: true });
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect([focusOf(t.nav), countOf(t.nav, 'actions')]).toEqual(['licence/actions/3', 5]);
    // Refunded since: locked, Buy first again; the focus still on "Check now".
    t.shown.value = view({ state: 'locked', ends: null, reason: 'over', seats: 1, household: true });
    await settle();
    expect([focusOf(t.nav), countOf(t.nav, 'actions')]).toEqual(['licence/actions/4', 6]);
    t.nav.handle('OK');
    expect(t.asks).toHaveLength(2);
    // A button that goes (Buy, focused) leaves the focus where it was, on the next one.
    t.nav.top.focus('actions', 0);
    t.shown.value = view({ state: 'licensed', ends: null, seats: 1, household: true });
    await settle();
    expect(focusOf(t.nav)).toBe('licence/actions/0');
  });

  it('offers a blocked TV no Buy (nor its voucher) and no make, add or join; its code’s own buttons stay (step 94c4)', () => {
    const blocked = { state: 'locked', ends: null, reason: 'blocked' } as const;
    expect(licenceActions(view(blocked), true, true)).toEqual(['check', 'close']);
    expect(licenceActions(view({ ...blocked, household: true }), true, true)).toEqual(['check', 'close']);
    expect(licenceActions(view({ ...blocked, seats: 1, household: true }), true, true)).toEqual(['show', 'tvs', 'check', 'close']);
    expect(licenceActions(view({ ...blocked, seats: 1 }), true, true)).toEqual(['check', 'close']);
    // Another lock keeps them.
    expect(licenceActions(view({ ...blocked, reason: 'over' }), true, true)).toEqual(['buy', 'make', 'join', 'check', 'close']);
  });

  it('has a Buy screen with a host that names the household, with a store or none; none without', () => {
    expect(setup().page.buy).not.toBeNull();
    expect(setup({ store: null }).page.buy).not.toBeNull();
    expect(setup({ id: false }).page.buy).toBeNull();
    const page = createLicencePage({ nav: setup().nav, licence: { view: signal(view()), checkNow: () => Promise.resolve(null) } });
    expect(page.buy).toBeNull();
  });
});

describe('the offers’ order and focus (decision 20, RELAY step 90b3, Q4)', () => {
  const HOME = { product: 'home', price: 'H' } as const;
  const ONE = { product: 'one', price: 'O' } as const;
  /** A product a later store may list (the upgrade, step 90c2): kept, after the known ones. */
  const LATER = { product: 'later' as StoreProduct, price: 'L' };

  it('keeps its order and threshold by value', () => {
    expect([OFFER_ORDER, HOME_FOCUS_TVS]).toEqual([['upgrade', 'home', 'one'], 2]);
  });

  it('puts Home first whatever the store’s order; a product it doesn’t know after them, as listed; the country kept', () => {
    expect(homeFirst({ country: 'AE', offers: [ONE, HOME] })).toEqual({ country: 'AE', offers: [HOME, ONE] });
    expect(homeFirst({ country: 'US', offers: [HOME, ONE] })).toEqual({ country: 'US', offers: [HOME, ONE] });
    expect(homeFirst({ country: null, offers: [LATER, ONE, HOME] })).toEqual({ country: null, offers: [HOME, ONE, LATER] });
    expect(homeFirst({ country: 'SA', offers: [ONE] })).toEqual({ country: 'SA', offers: [ONE] });
    expect(homeFirst({ country: 'SA', offers: [] })).toEqual({ country: 'SA', offers: [] });
    // The store's shelf itself is left as it came.
    const found: StoreShelf = { country: 'AE', offers: [ONE, HOME] };
    homeFirst(found);
    expect(found.offers).toEqual([ONE, HOME]);
  });

  it('focuses One below 2 TVs on the code (none, 1, or no view), Home from 2', () => {
    const offers = [HOME, ONE];
    expect([0, 1].map((seats) => focusedOffer(offers, view({ seats })))).toEqual([1, 1]);
    expect([2, 3, 5].map((seats) => focusedOffer(offers, view({ seats })))).toEqual([0, 0, 0]);
    expect(focusedOffer(offers, null)).toBe(1);
    // Wherever the offer stands.
    expect(focusedOffer([LATER, ONE, HOME], view({ seats: 2 }))).toBe(2);
    expect(focusedOffer([LATER, ONE, HOME], view({ seats: 0 }))).toBe(1);
  });

  it('focuses the first offer when the one it wants isn’t on the shelf', () => {
    expect(focusedOffer([HOME], view({ seats: 0 }))).toBe(0);
    expect(focusedOffer([LATER, ONE], view({ seats: 2 }))).toBe(0);
    expect(focusedOffer([], view({ seats: 2 }))).toBe(0);
  });

  it('shelfFor: Home first, and no One when the store account holds one already; a Home held stays (step 90b3b)', () => {
    expect(shelfFor({ country: 'AE', offers: [ONE, HOME] }, [])).toEqual({ country: 'AE', offers: [HOME, ONE] });
    expect(shelfFor({ country: 'AE', offers: [ONE, HOME] }, ['one'])).toEqual({ country: 'AE', offers: [HOME] });
    expect(shelfFor({ country: 'US', offers: [ONE, LATER, HOME] }, ['home', 'one'])).toEqual({ country: 'US', offers: [HOME, LATER] });
    expect(shelfFor({ country: 'AE', offers: [ONE, HOME] }, ['home'])).toEqual({ country: 'AE', offers: [HOME, ONE] });
    expect(shelfFor({ country: 'SA', offers: [ONE] }, ['one'])).toEqual({ country: 'SA', offers: [] });
    // The store's shelf itself is left as it came.
    const found: StoreShelf = { country: 'AE', offers: [ONE, HOME] };
    shelfFor(found, ['one']);
    expect(found.offers).toEqual([ONE, HOME]);
  });
});

describe('the Buy screen: the shelf', () => {
  it('opens on the page’s button loading, then the store’s offers, Home first, with the focus on One (a code with fewer than 2 TVs)', async () => {
    const t = setup();
    await t.openBuy('pending');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    expect(t.page.buy!.phase.value).toBe('loading');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 2]);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    t.shelves[0]!.resolve(SHELF);
    await settle();
    expect(t.page.buy!.phase.value).toBe('ready');
    expect(t.page.buy!.shelf.value).toEqual(SHOWN);
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([2, 2]);
    expect(focusOf(t.nav)).toBe('licence-buy/offers/1');
  });

  it('starts the focus on Home with 2 TVs or more on the code, on One with 1; the store’s order changes nothing (Q4)', async () => {
    for (const [seats, focus] of [
      [1, 'licence-buy/offers/1'],
      [2, 'licence-buy/offers/0'],
      [5, 'licence-buy/offers/0'],
    ] as const) {
      for (const shelf of [SHELF, SHOWN]) {
        const t = setup({ initial: view({ seats, household: true }) });
        await t.openBuy(shelf);
        expect(t.page.buy!.shelf.value, String(seats)).toEqual(SHOWN);
        expect(focusOf(t.nav), String(seats)).toBe(focus);
      }
    }
  });

  it('gives the screen the page’s view (the line about the code’s Ones reads it)', () => {
    const t = setup({ initial: view({ code: { kind: 'one', ones: 1 } }) });
    expect(t.page.buy!.view.value).toEqual(view({ code: { kind: 'one', ones: 1 } }));
    t.shown.value = view({ state: 'locked', ends: null, reason: 'over', code: { kind: 'one', ones: 2 } });
    expect(t.page.buy!.view.value?.code).toEqual({ kind: 'one', ones: 2 });
  });

  it('with no store, or a store that can’t sell here or fails to answer: no offers, the focus on "I have a voucher"', async () => {
    const none = setup({ store: null });
    await none.openBuy();
    expect([none.page.buy!.phase.value, none.page.buy!.shelf.value, countOf(none.nav, 'offers')]).toEqual(['ready', null, 0]);
    expect(focusOf(none.nav)).toBe('licence-buy/actions/0');
    const empty = setup();
    await empty.openBuy(null);
    expect([empty.page.buy!.phase.value, empty.page.buy!.shelf.value, countOf(empty.nav, 'offers')]).toEqual(['ready', null, 0]);
    const broken = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await broken.openBuy('pending');
    broken.shelves[0]!.reject(new Error('store down'));
    await settle();
    expect([broken.page.buy!.phase.value, broken.page.buy!.shelf.value]).toEqual(['ready', null]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('reads the shelf afresh at each opening; an earlier opening’s late answer is dropped', async () => {
    const t = setup();
    await t.openBuy('pending');
    t.nav.handle('BACK');
    await t.openBuy('pending');
    expect(t.shelves).toHaveLength(2);
    t.shelves[1]!.resolve({ country: 'US', offers: [{ product: 'home', price: 'US$24.99' }] });
    await settle();
    t.shelves[0]!.resolve(SHELF);
    await settle();
    expect(t.page.buy!.shelf.value?.country).toBe('US');
    expect(countOf(t.nav, 'offers')).toBe(1);
  });

  it('"I have a voucher" opens the voucher screen; "Close" and Back close the Buy screen', async () => {
    const t = setup();
    await t.openBuy();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_VOUCHER_SCREEN);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    t.nav.top.focus('actions', 1);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
  });
});

describe('the Buy screen: a purchase', () => {
  it('runs a create, reads the household’s id, buys with it, then posts the receipt with the shelf’s country and the store', async () => {
    const t = setup();
    await t.openBuy();
    await t.buyOffer(1);
    expect(t.asks[0]!.ask).toEqual({ label: 'Samsung UA32T5300AUXEG' });
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    // (The second offer: One, Home being first.)
    expect(t.buys.map((b) => b.args)).toEqual([['one', HOUSEHOLD_ID]]);
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'Samsung UA32T5300AUXEG' }, { purchase: { country: 'AE', store: 'fake', product: 'one', receipt: RECEIPT, agreed: AGREED } }]);
  });

  it('while buying: no offers, "Close" only; Close leaves and the purchase goes on', async () => {
    const t = setup();
    await t.openBuy();
    t.nav.top.focus('offers', 0);
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect(t.page.buy!.phase.value).toBe('buying');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    await settle();
    t.asks[0]!.resolve(answer(null));
    await settle();
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.buys.map((b) => b.args)).toEqual([['home', HOUSEHOLD_ID]]);
  });

  it('a purchase that made the code: the code screen in place of the Buy screen, then the page thanks', async () => {
    const t = setup();
    await t.openBuy();
    await t.buyOffer(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.page.code.value).toBe(CODE);
    expect(t.page.bought.value).toBe(true);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.buy!.phase.value).toBe('ready');
  });

  it('a purchase with a code kept before: the Buy screen closes, the page thanks; the next opening clears the thanks', async () => {
    const t = setup({ initial: view({ seats: 2, household: true }) });
    await t.openBuy();
    await t.buyOffer(0);
    // (The restore's id came first, step 76a2.)
    expect(t.ids).toHaveLength(2);
    t.ids[1]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
    t.nav.handle('BACK');
    t.page.open();
    expect(t.page.bought.value).toBe(false);
  });

  it('a purchase that worked after the Buy screen closed: the page thanks, nothing closes', async () => {
    const t = setup({ initial: view({ seats: 2, household: true }) });
    await t.openBuy();
    await t.buyOffer(0);
    // (The restore's id came first, step 76a2.)
    expect(t.ids).toHaveLength(2);
    t.ids[1]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('a create that is refused: its cause by the view held at the start, as a join tells them apart (a TV with no seat: the code is full; with one: this TV is on another code); that fails or has no answer: the failure line; nothing bought', async () => {
    for (const [initial, create, notice] of [
      [view(), answer('conflict'), 'full'],
      [view({ seats: 1 }), answer('conflict'), 'elsewhere'],
      [view(), answer('network'), 'failed'],
      [view({ seats: 1 }), null, 'failed'],
    ] as const) {
      const t = setup({ initial });
      await t.openBuy();
      await t.buyOffer(1, create);
      expect([t.page.buy!.phase.value, t.page.buy!.notice.value]).toEqual(['ready', notice]);
      expect(t.ids).toHaveLength(0);
      expect(t.buys).toHaveLength(0);
      expect(focusOf(t.nav)).toBe('licence-buy/offers/1');
    }
  });

  it('a full code (step 96k1, T10): "See the TVs" before the voucher opens Your TVs over the Buy screen; the cause stays under it; the next purchase takes the button away', async () => {
    const t = setup();
    await t.openBuy();
    await t.buyOffer(1, answer('conflict'));
    expect(t.page.buy!.notice.value).toBe('full');
    expect(countOf(t.nav, 'actions')).toBe(3);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_TVS_SCREEN);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    expect(t.page.buy!.notice.value).toBe('full');
    // The voucher is the next button.
    t.nav.top.focus('actions', 1);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_VOUCHER_SCREEN);
    t.nav.handle('BACK');
    await t.buyOffer(1, answer(null));
    expect(t.page.buy!.notice.value).toBeNull();
    expect(countOf(t.nav, 'actions')).toBe(1);
  });

  it('this TV on another code: the cause and no "See the TVs" (its TVs are on that code)', async () => {
    const t = setup({ initial: view({ seats: 1 }) });
    await t.openBuy();
    await t.buyOffer(1, answer('conflict'));
    expect(t.page.buy!.notice.value).toBe('elsewhere');
    expect(countOf(t.nav, 'actions')).toBe(2);
  });

  it('no household id: the failure line, nothing bought', async () => {
    const t = setup();
    await t.openBuy();
    await t.buyOffer(0);
    t.ids[0]!.resolve(null);
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.notice.value]).toEqual(['ready', 'failed']);
    expect(t.buys).toHaveLength(0);
  });

  it('the viewer cancels in the store: quietly back on the offer; the store fails: the failure line', async () => {
    const t = setup();
    await t.openBuy();
    await t.buyOffer(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[0]!.resolve({ ok: false, failure: 'cancelled' });
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.notice.value]).toEqual(['ready', null]);
    expect(focusOf(t.nav)).toBe('licence-buy/offers/1');
    expect(t.asks).toHaveLength(1);
    await t.buyOffer(0);
    t.ids[1]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[1]!.resolve({ ok: false, failure: 'failed' });
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.notice.value]).toEqual(['ready', 'failed']);
    expect(t.asks).toHaveLength(2);
  });

  it('a step that throws: the failure line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    await t.openBuy();
    await t.buyOffer(0);
    t.ids[0]!.reject(new Error('worker died'));
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.notice.value]).toEqual(['ready', 'failed']);
    warn.mockRestore();
  });

  it('a receipt the server didn’t take: "Try again" posts the same receipt; it stays so at the next opening; it works', async () => {
    const t = setup();
    await t.openBuy();
    await t.buyOffer(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    t.asks[1]!.resolve(answer('status'));
    await settle();
    expect(t.page.buy!.phase.value).toBe('unconfirmed');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 2]);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    // Closed and opened again: still not confirmed, the shelf not read again.
    t.nav.handle('BACK');
    await t.openBuy('pending');
    expect(t.shelves).toHaveLength(1);
    expect(t.page.buy!.phase.value).toBe('unconfirmed');
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    t.nav.handle('OK');
    expect(t.page.buy!.phase.value).toBe('buying');
    await settle();
    expect(t.asks[2]!.ask).toEqual({ purchase: { country: 'AE', store: 'fake', product: 'one', receipt: RECEIPT, agreed: AGREED } });
    t.asks[2]!.resolve(null);
    await settle();
    expect(t.page.buy!.phase.value).toBe('unconfirmed');
    t.nav.handle('OK');
    await settle();
    t.asks[3]!.resolve(answer(null, 'licensed'));
    await settle();
    // (No code was kept when it began: the code screen.)
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.buys).toHaveLength(1);
    t.nav.handle('OK');
    t.nav.handle('BACK');
    await t.openBuy('pending');
    expect(t.page.buy!.phase.value).toBe('loading');
  });
});

describe('the Buy screen: the store’s purchases at its opening (step 76a2)', () => {
  const KEPT = view({ seats: 2, household: true });
  const R1: StoreReceipt = { product: 'home', receipt: 'R1' };
  const R2: StoreReceipt = { product: 'one', receipt: 'R2' };

  /** Opened with a code kept: the shelf answered; the restore's id and the restore held. */
  async function restoring(initial: LicenceView = KEPT) {
    const t = setup({ initial, restoring: true });
    await t.openBuy();
    return t;
  }

  it('with a code kept: after the shelf, the household’s id and the store’s purchases, still loading; none: the offers', async () => {
    const t = await restoring();
    expect(t.page.buy!.phase.value).toBe('loading');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 2]);
    expect(t.ids).toHaveLength(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.restores.map((r) => r.args)).toEqual([[HOUSEHOLD_ID]]);
    expect(t.page.buy!.phase.value).toBe('loading');
    t.restores[0]!.resolve(kept());
    await settle();
    expect(t.page.buy!.phase.value).toBe('ready');
    expect(t.page.buy!.shelf.value).toEqual(SHOWN);
    // (2 TVs on the code: the focus on Home.)
    expect(focusOf(t.nav)).toBe('licence-buy/offers/0');
    expect(t.asks).toEqual([]);
  });

  it('asks nothing with no code kept, no shelf, or a shelf with no country', async () => {
    const none = setup({ restoring: true });
    await none.openBuy();
    expect([none.page.buy!.phase.value, none.ids.length, none.restores.length]).toEqual(['ready', 0, 0]);
    for (const shelf of [null, { country: null, offers: SHELF.offers }] as const) {
      const t = setup({ initial: KEPT, restoring: true });
      await t.openBuy(shelf);
      expect([t.page.buy!.phase.value, t.page.buy!.shelf.value, t.ids.length, t.restores.length]).toEqual(['ready', null, 0, 0]);
    }
  });

  it('no id kept, an id that fails, a restore that fails: the offers (a warning for a failure)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const noId = await restoring();
    noId.ids[0]!.resolve(null);
    await settle();
    expect([noId.page.buy!.phase.value, noId.restores.length, countOf(noId.nav, 'offers')]).toEqual(['ready', 0, 2]);
    const idFails = await restoring();
    idFails.ids[0]!.reject(new Error('worker'));
    await settle();
    expect([idFails.page.buy!.phase.value, idFails.restores.length]).toEqual(['ready', 0]);
    const restoreFails = await restoring();
    restoreFails.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    restoreFails.restores[0]!.reject(new Error('store'));
    await settle();
    expect([restoreFails.page.buy!.phase.value, countOf(restoreFails.nav, 'offers'), restoreFails.asks.length]).toEqual(['ready', 2, 0]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('posts each purchase in turn as a purchase run with the shelf’s country and the store, Close only; all taken: the thanks, the Buy screen closes', async () => {
    const t = await restoring();
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[0]!.resolve(kept([R1, R2]));
    await settle();
    expect(t.page.buy!.phase.value).toBe('buying');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    expect(t.asks.map((a) => a.ask)).toEqual([{ purchase: { country: 'AE', store: 'fake', product: 'home', receipt: 'R1' } }]);
    t.asks[0]!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.asks.map((a) => a.ask)).toEqual([
      { purchase: { country: 'AE', store: 'fake', product: 'home', receipt: 'R1' } },
      { purchase: { country: 'AE', store: 'fake', product: 'one', receipt: 'R2' } },
    ]);
    expect(t.page.bought.value).toBe(false);
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    // (The household was there: no code screen.)
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
    expect(t.buys).toEqual([]);
    expect(t.page.buy!.phase.value).toBe('ready');
  });

  it('a purchase the server doesn’t take: "Try again" posts it again; the rest wait for the next opening', async () => {
    const t = await restoring();
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[0]!.resolve(kept([R1, R2]));
    await settle();
    t.asks[0]!.resolve(answer('network'));
    await settle();
    expect(t.page.buy!.phase.value).toBe('unconfirmed');
    expect(t.asks).toHaveLength(1);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    t.nav.handle('OK');
    await settle();
    expect(t.asks[1]!.ask).toEqual({ purchase: { country: 'AE', store: 'fake', product: 'home', receipt: 'R1' } });
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.asks).toHaveLength(2);
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('an opening while the purchases are read drops the earlier opening’s answer', async () => {
    const t = await restoring();
    t.nav.handle('BACK');
    await t.openBuy();
    expect(t.ids).toHaveLength(2);
    t.ids[1]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[0]!.resolve(kept());
    await settle();
    expect(t.page.buy!.phase.value).toBe('ready');
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[1]!.resolve(kept([R1]));
    await settle();
    expect(t.asks).toEqual([]);
    expect(t.page.buy!.phase.value).toBe('ready');
  });

  it('a store that tells the server itself: no restore, even with a shelf that names a country', async () => {
    const restore = vi.fn(() => Promise.resolve(kept([R1])));
    const store: PingbackStore = { id: 'paymentwall', products: () => Promise.resolve(SHELF), buy: () => Promise.resolve({ ok: true }), restore };
    const t = setup({ initial: KEPT, store });
    t.page.open();
    t.page.buy!.open();
    await settle();
    expect([t.page.buy!.phase.value, t.ids.length, restore.mock.calls.length, t.asks.length]).toEqual(['ready', 0, 0, 0]);
  });

  it('the store account holds a One for the household already (step 90b3b): Home alone, the line, the focus on Home; afresh at each opening', async () => {
    // (One TV on the code: the focus would start on One.)
    const t = await restoring(view({ seats: 1, household: true }));
    expect(t.page.buy!.oneOwned.value).toBe(false);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[0]!.resolve(kept([], ['one']));
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.shelf.value, t.page.buy!.oneOwned.value]).toEqual(['ready', HOME_ONLY, true]);
    expect([countOf(t.nav, 'offers'), focusOf(t.nav)]).toEqual([1, 'licence-buy/offers/0']);
    t.nav.handle('BACK');
    await t.openBuy();
    expect([t.page.buy!.phase.value, t.page.buy!.oneOwned.value]).toEqual(['loading', false]);
    t.ids[1]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[1]!.resolve(kept());
    await settle();
    expect([t.page.buy!.shelf.value, t.page.buy!.oneOwned.value, focusOf(t.nav)]).toEqual([SHOWN, false, 'licence-buy/offers/1']);
  });

  it('a Home held leaves the shelf whole and says nothing (the upgrade is step 90c2’s)', async () => {
    const t = await restoring(view({ seats: 1, household: true }));
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[0]!.resolve(kept([], ['home']));
    await settle();
    expect([t.page.buy!.shelf.value, t.page.buy!.oneOwned.value, focusOf(t.nav)]).toEqual([SHOWN, false, 'licence-buy/offers/1']);
  });

  it('a One held with purchases to post: the shelf without it while they post', async () => {
    const t = await restoring();
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.restores[0]!.resolve(kept([R1], ['one']));
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.shelf.value, t.page.buy!.oneOwned.value]).toEqual(['buying', HOME_ONLY, true]);
    t.asks[0]!.resolve(answer('network'));
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.shelf.value]).toEqual(['unconfirmed', HOME_ONLY]);
  });
});

describe('the Buy screen over the lock card', () => {
  it('opens from the card’s Buy; a purchase that made the code shows it in its place, over the card', async () => {
    const t = setup({ initial: view({ state: 'locked', ends: null, reason: 'over' }) });
    // (licence.ts gives the card the Buy screen: here the test opens it as the card does.)
    t.nav.push({ id: 'licence-lock', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 4 }] });
    t.page.buy!.open();
    t.shelves[0]!.resolve(SHELF);
    await settle();
    await t.buyOffer(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe('licence-lock');
  });
});

describe('the Buy screen as drawn', () => {
  const draw = (fields: Partial<Parameters<typeof BuyScreenView>[0]> = {}, i18n = en) =>
    BuyScreenView({ i18n, phase: 'ready', shelf: SHOWN, notice: null, row: () => idle, button: () => idle, ...fields });

  it('says the promise (paid once, no subscription, the refund), then each offer as the shelf lists it with the store’s price text, how to pay, then its buttons', () => {
    const tree = draw();
    expect(textOf(byTestId(tree, 'licence-buy-title'))).toBe('Buy a licence');
    expect(textOf(byTestId(tree, 'licence-buy-promise'))).toBe('Pay once, no subscription. The TV needs the internet at least once every 60 days.');
    expect(textOf(byTestId(tree, 'licence-buy-how'))).toBe('Choose one to pay on this TV.');
    expect(byTestId(tree, 'licence-buy-elsewhere')).toHaveLength(0);
    const offers = byTestId(tree, 'licence-buy-offer-0').concat(byTestId(tree, 'licence-buy-offer-1'));
    expect(offers.map((o) => propsOf(o)['name'])).toEqual(['Home licence', 'One licence']);
    expect(offers.map((o) => propsOf(o)['placeholder'])).toEqual(['All your TVs, up to 5.', 'This TV. You can move it to another later.']);
    expect(pricesOf(tree).map((b) => b['label'])).toEqual(['AED 183.49', 'AED 73.49']);
    // The view draws the shelf in its own order (buy.ts puts Home first).
    const asListed = draw({ shelf: SHELF });
    expect([0, 1].map((i) => propsOf(byTestId(asListed, 'licence-buy-offer-' + i)[0])['name'])).toEqual(['One licence', 'Home licence']);
    // The price is the store's own text: never translated.
    expect(pricesOf(tree).map((b) => [b['data'], b['testId']])).toEqual([
      [true, 'licence-buy-price'],
      [true, 'licence-buy-price'],
    ]);
    expect(buttonsOf(tree)).toEqual([
      ['licence-buy-voucher', 'I have a voucher'],
      ['licence-buy-close', 'Close'],
    ]);
    expect(byTestId(tree, 'licence-buy')[0]!.props).toMatchObject({ 'data-phase': 'ready', 'data-notice': '', 'data-count': 2 });
  });

  it('says that the code’s One covers another TV above the promise, when it is given (step 90b3)', () => {
    const line = elsewhereText(en, view({ code: { kind: 'one', ones: 1 } }));
    expect(line).toBe("Your Lablo code's One licence (1 TV) covers another TV.");
    const tree = draw({ elsewhere: line });
    expect(textOf(byTestId(tree, 'licence-buy-elsewhere'))).toBe(line);
    const order = walk(tree)
      .map((v) => propsOf(v)['data-testid'] ?? propsOf(v)['testId'])
      .filter((id) => id === 'licence-buy-elsewhere' || id === 'licence-buy-promise' || id === 'licence-buy-offer-0');
    expect(order).toEqual(['licence-buy-elsewhere', 'licence-buy-promise', 'licence-buy-offer-0']);
    expect(textOf(byTestId(draw({ elsewhere: elsewhereText(en, view({ code: { kind: 'one', ones: 3 } })) }), 'licence-buy-elsewhere'))).toBe("Your Lablo code's One licences (1 TV each) cover other TVs.");
  });

  it('says that the store account holds a One already, after the elsewhere line and above the promise, when told (step 90b3b)', () => {
    expect(byTestId(draw(), 'licence-buy-owned')).toHaveLength(0);
    expect(byTestId(draw({ oneOwned: false }), 'licence-buy-owned')).toHaveLength(0);
    const tree = draw({ oneOwned: true, shelf: HOME_ONLY, elsewhere: elsewhereText(en, view({ code: { kind: 'one', ones: 1 } })) });
    expect(textOf(byTestId(tree, 'licence-buy-owned'))).toBe('This Samsung account has bought a One licence (1 TV) already.');
    const order = walk(tree)
      .map((v) => propsOf(v)['data-testid'] ?? propsOf(v)['testId'])
      .filter((id) => id === 'licence-buy-elsewhere' || id === 'licence-buy-owned' || id === 'licence-buy-promise' || id === 'licence-buy-offer-0');
    expect(order).toEqual(['licence-buy-elsewhere', 'licence-buy-owned', 'licence-buy-promise', 'licence-buy-offer-0']);
    expect(byTestId(tree, 'licence-buy')[0]!.props).toMatchObject({ 'data-count': 1 });
    const arabic = textOf(byTestId(draw({ oneOwned: true, shelf: HOME_ONLY }, ar), 'licence-buy-owned'));
    expect(arabic).toBe(AR['licence.oneOwned']);
    expect(arabic).toMatch(ARABIC);
    expect(arabic).not.toMatch(/[A-Za-z]/);
    expect(FR['licence.oneOwned']).toBe('Ce compte Samsung a déjà acheté une licence One (1 télé).');
  });

  it('loading: a spinner and its line; no shelf: the store can’t sell here', () => {
    expect(textOf(byTestId(draw({ phase: 'loading', shelf: null }), 'licence-buy-line'))).toBe('Loading the prices…');
    expect(byTestId(draw({ phase: 'loading', shelf: null }), 'licence-buy-offer-0')).toHaveLength(0);
    expect(textOf(byTestId(draw({ shelf: null }), 'licence-buy-line'))).toBe("This TV's store doesn't sell Lablo here. If you have a voucher, you can still use it.");
  });

  it('buying: its line and "Close"; not confirmed: its line, "Try again" and "Close"; a failure’s line', () => {
    const buying = draw({ phase: 'buying' });
    expect(textOf(byTestId(buying, 'licence-buy-line'))).toBe('Completing your purchase…');
    expect(byTestId(buying, 'licence-buy-offer-0')).toHaveLength(0);
    expect(buttonsOf(buying)).toEqual([['licence-buy-close', 'Close']]);
    const unconfirmed = draw({ phase: 'unconfirmed' });
    expect(textOf(byTestId(unconfirmed, 'licence-buy-line'))).toBe("Your purchase went through, but Lablo couldn't confirm it yet. Try again: you won't pay twice.");
    expect(buttonsOf(unconfirmed)).toEqual([
      ['licence-buy-retry', 'Try again'],
      ['licence-buy-close', 'Close'],
    ]);
    expect(textOf(byTestId(draw({ notice: 'failed' }), 'licence-buy-notice'))).toBe("The purchase didn't go through. Try again later.");
    expect(byTestId(draw(), 'licence-buy-notice')).toHaveLength(0);
  });

  it('a payment start with no yes: "You haven\'t paid anything" first, then why, in each language its own', () => {
    const say = (notice: BuyNotice, i18n = en): string => textOf(byTestId(draw({ notice }, i18n), 'licence-buy-notice'));
    expect(say('no-answer')).toBe("You haven't paid anything. Lablo's server didn't answer: try again in a few minutes.");
    expect(say('not-offered')).toBe("You haven't paid anything. Lablo isn't offered in your country yet.");
    expect([say('no-answer', ar), say('not-offered', ar)]).toEqual([AR['licence.buyNoAnswer'], AR['licence.buyNotOffered']]);
    expect(buttonsOf(draw({ notice: 'not-offered' })).map(([id]) => id)).toEqual(['licence-buy-voucher', 'licence-buy-close']);
  });

  it('the refund’s line is the country’s it is given, with the prices still loading too', () => {
    const line = (country: string | null | undefined, shelf: StoreShelf | null = SHOWN): string => textOf(byTestId(draw({ country, shelf }), 'licence-buy-refund'));
    expect(line('EG')).toBe(en.t('licence.refundEgypt'));
    expect(line('EG', null)).toBe(en.t('licence.refundEgypt'));
    expect(line('US')).toBe(en.t('licence.refundNone'));
    expect([line(null), line(undefined)]).toEqual([en.t('licence.refundUnknown'), en.t('licence.refundUnknown')]);
  });

  it('a create refused (step 96k1, T10): "You haven\'t paid anything" first, one cause, and for a full code "See the TVs" before the voucher', () => {
    const full = draw({ notice: 'full' });
    expect(textOf(byTestId(full, 'licence-buy-notice'))).toBe("You haven't paid anything. Your Lablo code has 5 TVs already: remove one in Your TVs, then buy.");
    expect(byTestId(full, 'licence-buy-notice')[0]!.props).toMatchObject({ 'data-notice': 'full' });
    expect(buttonsOf(full)).toEqual([
      ['licence-buy-see', 'See the TVs'],
      ['licence-buy-voucher', 'I have a voucher'],
      ['licence-buy-close', 'Close'],
    ]);
    const elsewhere = draw({ notice: 'elsewhere' });
    expect(textOf(byTestId(elsewhere, 'licence-buy-notice'))).toBe("You haven't paid anything. This TV is on another Lablo code: remove it there first, in Your TVs.");
    expect(buttonsOf(elsewhere).map(([id]) => id)).toEqual(['licence-buy-voucher', 'licence-buy-close']);
    // In Arabic and French, each line its catalog's own.
    expect(textOf(byTestId(draw({ notice: 'full' }, ar), 'licence-buy-notice'))).toBe(AR['licence.buyFull']);
    expect(textOf(byTestId(draw({ notice: 'elsewhere' }, ar), 'licence-buy-notice'))).toMatch(ARABIC);
    LOADED.fr = FR;
    try {
      const french = appI18n('fr-CA', { isolate: false });
      expect(textOf(byTestId(draw({ notice: 'elsewhere' }, french), 'licence-buy-notice'))).toBe(FR['licence.buyElsewhere']);
      expect(textOf(byTestId(draw({}, french), 'licence-buy-how'))).toBe(FR['licence.buyHow']);
    } finally {
      delete LOADED.fr;
    }
  });

  it('says how to pay only under offers (step 96k1, T9): none while loading, buying, or with nothing for sale', () => {
    expect(byTestId(draw(), 'licence-buy-how')).toHaveLength(1);
    for (const fields of [{ phase: 'loading' as const, shelf: null }, { phase: 'buying' as const }, { shelf: null }, { shelf: { ...SHOWN, offers: [] } }]) {
      expect(byTestId(draw(fields), 'licence-buy-how'), JSON.stringify(fields)).toHaveLength(0);
    }
  });

  it('in Arabic: every line in Arabic, the store’s price text as it came', () => {
    for (const fields of [{}, { phase: 'loading' as const, shelf: null }, { shelf: null }, { phase: 'buying' as const }, { phase: 'unconfirmed' as const }, { notice: 'failed' as const }]) {
      const tree = draw({ elsewhere: elsewhereText(ar, view({ code: { kind: 'one', ones: 1 } })), ...fields }, ar);
      for (const id of ['licence-buy-title', 'licence-buy-elsewhere', 'licence-buy-promise']) expect(textOf(byTestId(tree, id)), id).toMatch(ARABIC);
      for (const [, label] of buttonsOf(tree)) expect(label).toMatch(ARABIC);
    }
    const tree = draw({}, ar);
    expect(pricesOf(tree).map((b) => b['label'])).toEqual(['AED 183.49', 'AED 73.49']);
    // Each offer's name and line, the Home's then the One's, in Arabic.
    const offers = ['licence-buy-offer-0', 'licence-buy-offer-1'].map((id) => propsOf(byTestId(tree, id)[0])).map((o) => [String(o['name']), String(o['placeholder'])]);
    expect(offers).toEqual([
      [ar.t('licence.home'), ar.t('licence.buyHomeLine')],
      [ar.t('licence.one'), ar.t('licence.buyOneLine')],
    ]);
    for (const text of offers.flat()) expect(text).toMatch(ARABIC);
  });
});

describe('the page’s thanks and its Buy button', () => {
  it('draws "Buy a licence" first, the one primary button (step 96k2, T3), and the thanks line after a purchase', () => {
    const tree = LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, buy: true, bought: true });
    expect(buttonsOf(tree).map(([id]) => id)).toEqual(['licence-buy', 'licence-make', 'licence-join', 'licence-check', 'licence-close']);
    expect(buttonsOf(tree)[0]![1]).toBe('Buy a licence');
    const looks = walk(tree).filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['variant'] !== 'undefined');
    expect(looks.map((v) => [propsOf(v)['testId'], propsOf(v)['variant']])).toEqual([['licence-buy', 'primary']]);
    expect(textOf(byTestId(tree, 'licence-bought-line'))).toBe('Thank you. Your licence is on.');
    const plain = LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true });
    expect(byTestId(plain, 'licence-bought-line')).toHaveLength(0);
    expect(buttonsOf(plain).map(([id]) => id)).not.toContain('licence-buy');
    expect(textOf(byTestId(LicencePageView({ i18n: ar, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, buy: true, bought: true }), 'licence-bought-line'))).toMatch(ARABIC);
  });

  it('draws a blocked TV’s page (step 94c4): why, its TV ID, "Check now" and Close; no line about a code it can’t make', () => {
    const blocked = view({ state: 'locked', ends: null, reason: 'blocked', tvId: '7KQ-2MD-X9F' });
    const tree = LicencePageView({ i18n: en, view: blocked, check: 'idle', clock: T0, button: () => idle, household: true, buy: true });
    expect(buttonsOf(tree).map(([id]) => id)).toEqual(['licence-check', 'licence-close']);
    // Why (none given: the plain line), then where to write (legal Task 13).
    expect(textOf(byTestId(tree, 'licence-line'))).toBe(`${en.t('licence.blocked')} ${blockedWriteLine(en)}`);
    const withWhy = LicencePageView({ i18n: en, view: { ...blocked, why: 'security' }, check: 'idle', clock: T0, button: () => idle, household: true, buy: true });
    expect(textOf(byTestId(withWhy, 'licence-line'))).toBe(`${en.t('licence.blockedSecurity')} ${blockedWriteLine(en)}`);
    expect(textOf(byTestId(tree, 'licence-tv-id'))).toBe("This TV's number: 7KQ-2MD-X9F");
    expect(byTestId(tree, 'licence-household-line')).toHaveLength(0);
    // Seated in a household: its code's buttons and line stay.
    const seated = LicencePageView({ i18n: en, view: { ...blocked, seats: 2, household: true }, check: 'idle', clock: T0, button: () => idle, household: true, buy: true });
    expect(buttonsOf(seated).map(([id]) => id)).toEqual(['licence-show', 'licence-tvs', 'licence-check', 'licence-close']);
    // (A seated, idle household's page has no household line either way.)
    const unblocked = LicencePageView({ i18n: en, view: { ...blocked, reason: 'over' }, check: 'idle', clock: T0, button: () => idle, household: true, buy: true });
    expect(byTestId(unblocked, 'licence-household-line')).toHaveLength(1);
    // No keys yet: no ID line.
    expect(byTestId(LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle }), 'licence-tv-id')).toHaveLength(0);
  });
});

describe('paidArrived (step 75a2: the licence a pingback store\'s purchase gives)', () => {
  it('is licensed with no end, as a One and a Home are (decision 20), in a household or not', () => {
    expect(paidArrived(view({ state: 'licensed', ends: null }))).toBe(true);
    expect(paidArrived(view({ state: 'licensed', ends: null, seats: 3, household: true }))).toBe(true);
  });

  it('is never a pass (a voucher’s, it ends: no purchase gives one), however late its end', () => {
    for (const ends of [T0 + DAY, T0 + 365 * DAY, T0 + 3650 * DAY]) expect(paidArrived(view({ state: 'licensed', ends }))).toBe(false);
  });

  it('is nothing else: a trial (its end is no pass), a lock, no licence needed, a state not known', () => {
    expect(paidArrived(view())).toBe(false);
    expect(paidArrived(view({ state: 'locked', ends: null, reason: 'over' }))).toBe(false);
    expect(paidArrived(view({ state: 'exempt', ends: null }))).toBe(false);
    expect(paidArrived(null)).toBe(false);
  });

  it('keeps its checks by value', () => {
    expect([CONFIRM_CHECKS, CONFIRM_EVERY_MS]).toEqual([12, 5_000]);
  });
});

/** A store that tells the server itself, its shelves and purchases answered by the test. */
function pingbackStore() {
  const shelves: Pending<StoreShelf | null>[] = [];
  const buys: Pending<StorePaid>[] = [];
  const store: PingbackStore = {
    id: 'paymentwall',
    products: () => new Promise<StoreShelf | null>((resolve, reject) => shelves.push({ args: [], resolve, reject })),
    buy: (product: StoreProduct, customId: string) => new Promise<StorePaid>((resolve, reject) => buys.push({ args: [product, customId], resolve, reject })),
    restore: () => Promise.resolve(kept()),
  };
  return { store, shelves, buys };
}
const PW_SHELF: StoreShelf = { country: null, offers: [{ product: 'one', price: '$12.99' }, { product: 'home', price: '$24.99' }] };
/** PW_SHELF as shown: Home first (offer 0), then One (offer 1). */
const PW_SHOWN: StoreShelf = { country: null, offers: [{ product: 'home', price: '$24.99' }, { product: 'one', price: '$12.99' }] };
/** What a purchase gives (decision 20): a One or a Home, licensed with no end. */
const PAID = view({ state: 'licensed', ends: null, seats: 1, household: true });

describe('the Buy screen: a store that tells the server itself (step 75a2)', () => {
  /** The Buy screen on Paymentwall's shelf, a purchase of `index` (0 Home, 1 One) paid for up to the store's form. */
  async function paying(index = 0, initial?: LicenceView) {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, ...(initial === undefined ? {} : { initial }) });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_SHELF);
    await settle();
    await t.buyOffer(index);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    return { ...t, pw };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('takes a shelf with no country; it is in English only; a receipt store\'s shelf without one is none', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_SHELF);
    await settle();
    expect(t.page.buy!.shelf.value).toEqual(PW_SHOWN);
    expect(countOf(t.nav, 'offers')).toBe(2);
    expect(t.page.buy!.english).toBe(true);
    expect(setup().page.buy!.english).toBe(false);
    const fake = setup();
    await fake.openBuy({ country: null, offers: SHELF.offers });
    expect([fake.page.buy!.shelf.value, countOf(fake.nav, 'offers')]).toEqual([null, 0]);
  });

  it('after the create and the id: its own screens open, no buttons, every key theirs; nothing posted', async () => {
    const t = await paying();
    expect(t.pw.buys.map((b) => b.args)).toEqual([['home', HOUSEHOLD_ID]]);
    expect(t.page.buy!.phase.value).toBe('paying');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 0]);
    for (const intent of ['OK', 'BACK', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'RED', 'CH_UP'] as const) expect(t.nav.handle(intent), intent).toBe('screen');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    expect(t.asks).toHaveLength(1);
  });

  it('the buyer’s country: the shelf’s, else the TV’s own store’s as it becomes known (an LG’s shelf names none)', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, country: null });
    expect(t.page.buy!.country.value).toBeNull();
    t.country.value = 'EG';
    await t.openBuy('pending');
    expect(t.page.buy!.country.value).toBe('EG');
    pw.shelves[0]!.resolve(PW_SHELF);
    await settle();
    expect(t.page.buy!.country.value).toBe('EG');
    const samsung = setup({ country: 'EG' });
    await samsung.openBuy();
    expect(samsung.page.buy!.country.value).toBe('AE');
    // A host that doesn't say: not known.
    expect(setup({ store: pw.store }).page.buy!.country.value).toBeNull();
  });

  it('tells the server this TV is about to pay (step 90b1) after the id and before its screens open', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, start: true });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_SHELF);
    await settle();
    await t.buyOffer(0);
    expect(t.starts).toHaveLength(0);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    // The start awaited: no form yet, the screen still buying.
    expect([t.starts.length, pw.buys.length, t.page.buy!.phase.value]).toEqual([1, 0, 'buying']);
    t.starts[0]!.resolve({ ok: true });
    await settle();
    expect(pw.buys.map((b) => b.args)).toEqual([['home', HOUSEHOLD_ID]]);
    expect(t.page.buy!.phase.value).toBe('paying');
    expect(t.starts).toHaveLength(1);
  });

  it('opens nothing unless the server said yes to the start: the line says why, nothing is paid, the focus back on the offer', async () => {
    const cases: Array<[Exclude<LicencePaymentStartResult, { ok: true }>['failure'] | 'thrown', BuyNotice]> = [
      ['network', 'no-answer'],
      ['timeout', 'no-answer'],
      ['rate', 'no-answer'],
      ['status', 'no-answer'],
      ['not-offered', 'not-offered'],
      ['conflict', 'failed'],
      ['unknown', 'failed'],
      ['refused', 'failed'],
      ['blocked', 'failed'],
      ['thrown', 'failed'],
    ];
    for (const [ending, notice] of cases) {
      const pw = pingbackStore();
      const t = setup({ store: pw.store, start: true });
      await t.openBuy('pending');
      pw.shelves[0]!.resolve(PW_SHELF);
      await settle();
      await t.buyOffer(1);
      t.ids[0]!.resolve(HOUSEHOLD_ID);
      await settle();
      if (ending === 'thrown') t.starts[0]!.reject(new Error('worker gone'));
      else t.starts[0]!.resolve({ ok: false, failure: ending });
      await settle();
      expect(pw.buys, ending).toHaveLength(0);
      expect([t.page.buy!.phase.value, t.page.buy!.notice.value, focusOf(t.nav)], ending).toEqual(['ready', notice, 'licence-buy/offers/1']);
      // OK again tries again, its line gone.
      await t.buyOffer(1);
      expect(t.page.buy!.notice.value, ending).toBeNull();
      t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
      await settle();
      t.starts[1]!.resolve({ ok: true });
      await settle();
      expect(pw.buys.map((b) => b.args), ending).toEqual([['one', HOUSEHOLD_ID]]);
    }
  });

  it('a receipt store’s purchase tells the server nothing before it (its receipt names the TV)', async () => {
    const t = setup({ start: true });
    await t.openBuy();
    await t.buyOffer(0);
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.buys.map((b) => b.args)).toEqual([['home', HOUSEHOLD_ID]]);
    expect(t.starts).toHaveLength(0);
  });

  it('the viewer leaving its screens: quietly back on the offer; its failure: the line; no check', async () => {
    const left = await paying(1);
    left.pw.buys[0]!.resolve({ ok: false, failure: 'cancelled' });
    await settle();
    expect([left.page.buy!.phase.value, left.page.buy!.notice.value]).toEqual(['ready', null]);
    expect(focusOf(left.nav)).toBe('licence-buy/offers/1');
    expect(left.nav.handle('BACK')).toBe('popped');
    const failed = await paying(0);
    failed.pw.buys[0]!.resolve({ ok: false, failure: 'failed' });
    await settle();
    expect([failed.page.buy!.phase.value, failed.page.buy!.notice.value]).toEqual(['ready', 'failed']);
    expect(focusOf(failed.nav)).toBe('licence-buy/offers/0');
    await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS * 3);
    expect([left.asks.length, failed.asks.length]).toEqual([1, 1]);
  });

  it('paid: "Confirming", Close only; a plain check at once, then one every 5 s, 12 in all; then "Check again"', async () => {
    const t = await paying();
    t.pw.buys[0]!.resolve({ ok: true });
    await settle();
    expect(t.page.buy!.phase.value).toBe('confirming');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'Samsung UA32T5300AUXEG' }, undefined]);
    for (let n = 2; n <= CONFIRM_CHECKS; n++) {
      t.asks.at(-1)!.resolve(answer(null));
      await settle();
      await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS - 1);
      expect(t.asks, String(n)).toHaveLength(n);
      await vi.advanceTimersByTimeAsync(1);
      expect(t.asks, String(n)).toHaveLength(n + 1);
      expect(t.asks.at(-1)!.ask).toBeUndefined();
      expect(t.page.buy!.phase.value).toBe('confirming');
    }
    // The 12th check's answer: late.
    t.asks.at(-1)!.resolve(null);
    await settle();
    expect(t.page.buy!.phase.value).toBe('late');
    expect(buyActions('late')).toEqual(['again', 'close']);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS * 2);
    expect(t.asks).toHaveLength(CONFIRM_CHECKS + 1);
    // "Check again": one check, then late again.
    t.nav.handle('OK');
    expect(t.page.buy!.phase.value).toBe('confirming');
    expect(t.asks).toHaveLength(CONFIRM_CHECKS + 2);
    t.asks.at(-1)!.reject(new Error('worker gone'));
    await settle();
    expect(t.page.buy!.phase.value).toBe('late');
    await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS * 2);
    expect(t.asks).toHaveLength(CONFIRM_CHECKS + 2);
  });

  it('the licence a purchase made the code with: the code in the Buy screen\'s place, the thanks, no more checks', async () => {
    const t = await paying();
    t.pw.buys[0]!.resolve({ ok: true });
    await settle();
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    // Another check's answer (the licence worker's) brings it between two of these.
    t.shown.value = PAID;
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.page.code.value).toBe(CODE);
    expect(t.page.bought.value).toBe(true);
    expect(t.page.buy!.phase.value).toBe('ready');
    await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS * CONFIRM_CHECKS);
    expect(t.asks).toHaveLength(2);
    // The view moves on: nothing more.
    t.shown.value = view({ state: 'licensed', ends: null, seats: 2, household: true });
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
  });

  it('a check\'s own answer brings it while it runs: done once; a code kept before: the Buy screen closes', async () => {
    const t = await paying(1, view({ seats: 2, household: true }));
    t.pw.buys[0]!.resolve({ ok: true });
    await settle();
    t.shown.value = PAID;
    t.asks.at(-1)!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
    await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS * 2);
    expect(t.asks).toHaveLength(2);
  });

  it('comes while late, from another check: done', async () => {
    const t = await paying(1, view({ seats: 2, household: true }));
    t.pw.buys[0]!.resolve({ ok: true });
    await settle();
    for (let n = 1; n <= CONFIRM_CHECKS; n++) {
      t.asks.at(-1)!.resolve(answer(null));
      await settle();
      await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS);
    }
    expect(t.page.buy!.phase.value).toBe('late');
    t.shown.value = PAID;
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('a One over a pass (a voucher’s): the pass still shown isn’t it, nor a pass ending later; licensed with no end is', async () => {
    const held = T0 + 30 * DAY;
    const t = await paying(1, view({ state: 'licensed', ends: held, seats: 2, household: true }));
    expect(t.pw.buys.map((b) => b.args)).toEqual([['one', HOUSEHOLD_ID]]);
    t.pw.buys[0]!.resolve({ ok: true });
    await settle();
    t.shown.value = view({ state: 'licensed', ends: held, seats: 3, household: true });
    await settle();
    expect(t.page.buy!.phase.value).toBe('confirming');
    t.shown.value = view({ state: 'licensed', ends: held + 365 * DAY, seats: 3, household: true });
    await settle();
    expect([t.nav.top.id, t.page.buy!.phase.value, t.page.bought.value]).toEqual([LICENCE_BUY_SCREEN, 'confirming', false]);
    t.shown.value = view({ state: 'licensed', ends: null, seats: 3, household: true });
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('Close leaves while it waits; the screen opens on the wait; it comes after: the page thanks', async () => {
    const t = await paying(1, view({ seats: 2, household: true }));
    t.pw.buys[0]!.resolve({ ok: true });
    await settle();
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    await vi.advanceTimersByTimeAsync(CONFIRM_EVERY_MS);
    expect(t.asks).toHaveLength(3);
    // Opening it again: no shelf read, the wait shown.
    const actions = licenceActions(t.shown.peek(), true, true);
    t.nav.top.focus('actions', actions.indexOf('buy'));
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    expect(t.pw.shelves).toHaveLength(1);
    expect(t.page.buy!.phase.value).toBe('confirming');
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    t.nav.handle('BACK');
    t.shown.value = PAID;
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
    // The next opening reads the shelf afresh.
    t.nav.top.focus('actions', 0);
    t.page.buy!.open();
    expect(t.pw.shelves).toHaveLength(2);
  });
});

describe('the Buy screen as drawn: the wait (step 75a2)', () => {
  const draw = (fields: Partial<Parameters<typeof BuyScreenView>[0]> = {}, i18n = en) =>
    BuyScreenView({ i18n, phase: 'ready', shelf: PW_SHELF, notice: null, row: () => idle, button: () => idle, ...fields });
  const spinning = (tree: unknown): boolean => walk(tree).some((v) => propsOf(v)['class'] === 'licence__spinner');

  it('paying: its line and a spinner, no buttons; confirming: its line, a spinner and Close; late: its line, "Check again" and Close', () => {
    const payingTree = draw({ phase: 'paying' });
    expect(textOf(byTestId(payingTree, 'licence-buy-line'))).toBe('Finish paying on the payment screens.');
    expect(buttonsOf(payingTree)).toEqual([]);
    expect(byTestId(payingTree, 'licence-buy-offer-0')).toHaveLength(0);
    expect(spinning(payingTree)).toBe(true);
    const confirming = draw({ phase: 'confirming' });
    expect(textOf(byTestId(confirming, 'licence-buy-line'))).toBe('Confirming your payment…');
    expect(buttonsOf(confirming)).toEqual([['licence-buy-close', 'Close']]);
    expect(spinning(confirming)).toBe(true);
    const late = draw({ phase: 'late' });
    expect(textOf(byTestId(late, 'licence-buy-line'))).toBe("Your payment hasn't reached Lablo yet. It can take a few minutes.");
    expect(buttonsOf(late)).toEqual([
      ['licence-buy-again', 'Check again'],
      ['licence-buy-close', 'Close'],
    ]);
    expect(spinning(late)).toBe(false);
    expect(spinning(draw({ phase: 'loading', shelf: null }))).toBe(true);
    expect(spinning(draw({ phase: 'buying' }))).toBe(true);
    expect(spinning(draw())).toBe(false);
    expect(spinning(draw({ phase: 'unconfirmed' }))).toBe(false);
  });

  it('says in every language but English (Arabic, French: step 84c), with the offers, that the payment screens are in English', () => {
    const arabic = draw({ english: true }, ar);
    expect(textOf(byTestId(arabic, 'licence-buy-english'))).toBe(AR['licence.paymentEnglish']);
    expect(textOf(byTestId(arabic, 'licence-buy-english'))).toMatch(ARABIC);
    LOADED.fr = FR;
    try {
      const french = draw({ english: true }, appI18n('fr-CA', { isolate: false }));
      expect(textOf(byTestId(french, 'licence-buy-english'))).toBe(FR['licence.paymentEnglish']);
    } finally {
      delete LOADED.fr;
    }
    expect(byTestId(draw({ english: true }), 'licence-buy-english')).toHaveLength(0);
    expect(byTestId(draw({}, ar), 'licence-buy-english')).toHaveLength(0);
    expect(byTestId(draw({ english: true, shelf: null }, ar), 'licence-buy-english')).toHaveLength(0);
    expect(byTestId(draw({ english: true, phase: 'confirming' }, ar), 'licence-buy-english')).toHaveLength(0);
    for (const phase of ['paying', 'confirming', 'late'] as const) {
      const tree = draw({ phase }, ar);
      expect(textOf(byTestId(tree, 'licence-buy-line')), phase).toMatch(ARABIC);
      for (const [, label] of buttonsOf(tree)) expect(label).toMatch(ARABIC);
    }
  });
});

describe('the Buy screen: "Buy on your phone" (step 78w4b2a)', () => {
  const LINK = BASE + '/buy?h=' + HOUSEHOLD_ID + '&lang=en';
  /** The Buy screen with the switch on, then OK on "Buy on your phone" and the create's answer. */
  async function phoneOk(t: ReturnType<typeof setup>, create: LicenceResult | null = answer(null)): Promise<void> {
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    // The box (Task 10), its button focused.
    t.nav.handle('OK');
    await settle();
    t.asks.at(-1)!.resolve(create);
    await settle();
  }
  /** As `phoneOk`, then the household's id: the QR screen shows. */
  async function showing(initial?: LicenceView) {
    const t = setup({ web: true, ...(initial === undefined ? {} : { initial }) });
    await t.openBuy();
    await phoneOk(t);
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    return t;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps its buttons: "Buy on your phone" first with the offers, never while loading or busy', () => {
    expect(buyActions('ready', true)).toEqual(['phone', 'voucher', 'close']);
    expect(buyActions('ready', false)).toEqual(['voucher', 'close']);
    expect(buyActions('ready')).toEqual(['voucher', 'close']);
    expect(buyActions('loading', true)).toEqual(['voucher', 'close']);
    expect(buyActions('buying', true)).toEqual(['close']);
    expect(buyActions('unconfirmed', true)).toEqual(['retry', 'close']);
    expect(buyActions('late', true)).toEqual(['again', 'close']);
    expect(buyActions('paying', true)).toEqual([]);
  });

  it('is offered where the switch holds at the opening and the host has the API\'s base; not otherwise', async () => {
    const on = setup({ web: true });
    await on.openBuy('pending');
    // Loading: not yet.
    expect(on.page.buy!.web.value).toBe(true);
    expect(countOf(on.nav, 'actions')).toBe(2);
    on.shelves[0]!.resolve(SHELF);
    await settle();
    expect(countOf(on.nav, 'actions')).toBe(3);
    // A switch that turns while the screen is open: the opening's answer stays until the next opening.
    on.web.value = false;
    expect(on.page.buy!.web.value).toBe(true);
    on.nav.handle('BACK');
    await on.openBuy();
    expect(on.page.buy!.web.value).toBe(false);
    expect(countOf(on.nav, 'actions')).toBe(2);
    for (const options of [{ web: false }, { web: true, base: false }, {}]) {
      const t = setup(options);
      await t.openBuy();
      expect(t.page.buy!.web.value, JSON.stringify(options)).toBe(false);
      expect(countOf(t.nav, 'actions'), JSON.stringify(options)).toBe(2);
    }
  });

  it('runs a create with the TV\'s label, reads the household\'s id, then shows the QR of the website\'s page for it over the Buy screen, and checks at once', async () => {
    const t = setup({ web: true });
    await t.openBuy();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    // The box (Task 10).
    t.nav.handle('OK');
    await settle();
    expect(t.page.buy!.phase.value).toBe('buying');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'Samsung UA32T5300AUXEG' }]);
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.ids).toHaveLength(1);
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_PHONE_SCREEN);
    expect(focusOf(t.nav)).toBe('licence-phone/actions/0');
    expect(countOf(t.nav, 'actions')).toBe(1);
    const code = t.page.buy!.phone.code.value!;
    expect(code.link).toBe(LINK);
    expect(code.typed).toBe('api.lablo.test/buy');
    expect(code.qr).toEqual(encodeQr(LINK));
    expect(t.page.buy!.phone.phase.value).toBe('waiting');
    // The Buy screen under it is as before; nothing bought in a store.
    expect(t.page.buy!.phase.value).toBe('ready');
    expect(t.page.buy!.notice.value).toBeNull();
    expect(t.buys).toHaveLength(0);
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'Samsung UA32T5300AUXEG' }, undefined]);
  });

  it('tells the server this TV is about to pay (step 90b1) after the id and before the QR shows; a start without its yes shows no QR, and the line says why', async () => {
    for (const [ending, notice] of [['ok', null], ['network', 'no-answer'], ['not-offered', 'not-offered'], ['conflict', 'failed'], ['thrown', 'failed']] as const) {
      const t = setup({ web: true, start: true });
      await t.openBuy();
      await phoneOk(t);
      expect(t.starts, ending).toHaveLength(0);
      t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
      await settle();
      expect([t.starts.length, t.nav.top.id], ending).toEqual([1, LICENCE_BUY_SCREEN]);
      if (ending === 'ok') t.starts[0]!.resolve({ ok: true });
      else if (ending === 'thrown') t.starts[0]!.reject(new Error('worker gone'));
      else t.starts[0]!.resolve({ ok: false, failure: ending });
      await settle();
      expect(t.starts, ending).toHaveLength(1);
      expect([t.page.buy!.phase.value, t.page.buy!.notice.value], ending).toEqual(['ready', notice]);
      if (notice === null) {
        expect(t.nav.top.id, ending).toBe(LICENCE_PHONE_SCREEN);
        expect(t.page.buy!.phone.code.value!.link, ending).toBe(LINK);
      } else {
        expect(focusOf(t.nav), ending).toBe('licence-buy/actions/0');
        expect(t.page.buy!.phone.code.value, ending).toBeNull();
      }
    }
  });

  it('names the page\'s language from the app\'s: its own when the site has it (French and Spanish since step 84e2), else English', async () => {
    for (const [tag, lang] of [['ar-SA', 'ar'], ['ar', 'ar'], ['en-GB', 'en'], ['fr-FR', 'fr'], ['es-US', 'es'], ['de-DE', 'en']] as const) {
      const t = setup({ web: true });
      t.lang.value = tag;
      await t.openBuy();
      await phoneOk(t);
      t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
      await settle();
      expect(t.page.buy!.phone.code.value!.link, tag).toBe(BASE + '/buy?h=' + HOUSEHOLD_ID + '&lang=' + lang);
    }
  });

  it('a create refused: the conflict line; failing, no answer, no id or a throw: the failure line; no QR, "Buy on your phone" focused', async () => {
    const cases: Array<[string, (t: ReturnType<typeof setup>) => Promise<void>, string]> = [
      ['refused', (t) => phoneOk(t, answer('conflict')), 'full'],
      ['failed', (t) => phoneOk(t, answer('network')), 'failed'],
      ['no answer', (t) => phoneOk(t, null), 'failed'],
      [
        'no id',
        async (t) => {
          await phoneOk(t);
          t.ids.at(-1)!.resolve(null);
          await settle();
        },
        'failed',
      ],
      [
        'a throw',
        async (t) => {
          await phoneOk(t);
          t.ids.at(-1)!.reject(new Error('worker gone'));
          await settle();
        },
        'failed',
      ],
    ];
    for (const [name, run, found] of cases) {
      const t = setup({ web: true });
      await t.openBuy();
      await run(t);
      expect(t.nav.top.id, name).toBe(LICENCE_BUY_SCREEN);
      expect(t.page.buy!.notice.value, name).toBe(found);
      expect(t.page.buy!.phase.value, name).toBe('ready');
      expect(focusOf(t.nav), name).toBe('licence-buy/actions/0');
      expect(t.page.buy!.phone.code.value, name).toBeNull();
      // No check for a payment.
      await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS * 2);
      expect(t.asks, name).toHaveLength(1);
    }
  });

  it('checks at once and every 10 s, 60 in all; then late: "Check again" first, which runs one more', async () => {
    const t = await showing();
    expect(t.asks).toHaveLength(2);
    for (let n = 3; n <= PHONE_CHECKS + 1; n++) {
      t.asks.at(-1)!.resolve(answer(null));
      await settle();
      await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS - 1);
      expect(t.asks, String(n)).toHaveLength(n - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(t.asks, String(n)).toHaveLength(n);
      expect(t.asks.at(-1)!.ask).toBeUndefined();
      expect(t.page.buy!.phone.phase.value).toBe('waiting');
    }
    // The 60th check's answer: late.
    t.asks.at(-1)!.reject(new Error('worker gone'));
    await settle();
    expect(t.page.buy!.phone.phase.value).toBe('late');
    expect(countOf(t.nav, 'actions')).toBe(2);
    expect(focusOf(t.nav)).toBe('licence-phone/actions/0');
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS * 2);
    expect(t.asks).toHaveLength(PHONE_CHECKS + 1);
    // "Check again": one check, then late again.
    t.nav.handle('OK');
    expect(t.page.buy!.phone.phase.value).toBe('waiting');
    expect(countOf(t.nav, 'actions')).toBe(1);
    expect(t.asks).toHaveLength(PHONE_CHECKS + 2);
    t.asks.at(-1)!.resolve(null);
    await settle();
    expect(t.page.buy!.phone.phase.value).toBe('late');
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS * 2);
    expect(t.asks).toHaveLength(PHONE_CHECKS + 2);
  });

  it('Close and Back go back to the Buy screen and the checks go on; OK again runs the create and starts the checks afresh', async () => {
    const t = await showing(view({ seats: 2, household: true }));
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS);
    expect(t.asks).toHaveLength(3);
    // Again: the create, the id, the QR screen; the earlier showing's check ends nothing.
    await phoneOk(t);
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_PHONE_SCREEN);
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'Samsung UA32T5300AUXEG' }, undefined, undefined, { label: 'Samsung UA32T5300AUXEG' }, undefined]);
    t.asks[2]!.resolve(answer(null));
    await settle();
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS - 1);
    expect(t.asks).toHaveLength(5);
    t.asks[4]!.resolve(answer(null));
    await settle();
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS);
    expect(t.asks).toHaveLength(6);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    t.asks[5]!.resolve(answer(null));
    await settle();
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS);
    expect(t.asks).toHaveLength(7);
    // Again while the next check waits for its turn: that turn is the earlier showing's, and never comes.
    t.asks[6]!.resolve(answer(null));
    await settle();
    await phoneOk(t);
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.asks).toHaveLength(9);
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS * 2);
    expect(t.asks).toHaveLength(9);
  });

  it('the licence comes from another check (a One or a Home: no end), a code kept before: the QR screen and the Buy screen close, the page thanks, no more checks', async () => {
    const t = await showing(view({ seats: 2, household: true }));
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    t.shown.value = PAID;
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
    await vi.advanceTimersByTimeAsync(PHONE_EVERY_MS * PHONE_CHECKS);
    expect(t.asks).toHaveLength(2);
  });

  it('the licence that came with the code this showing made: the code in the Buy screen\'s place, the thanks', async () => {
    const t = await showing();
    t.shown.value = PAID;
    t.asks.at(-1)!.resolve(answer(null, 'licensed'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.page.code.value).toBe(CODE);
    expect(t.page.bought.value).toBe(true);
  });

  it('a later showing, the code kept since: its licence closes the Buy screen, no code screen again', async () => {
    const t = await showing();
    t.shown.value = PAID;
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    // (Refunded since: locked, on the code it kept; a licence with no end has nothing to buy.)
    expect(licenceActions(t.shown.peek(), true, true)).not.toContain('buy');
    t.shown.value = view({ state: 'locked', ends: null, reason: 'over', seats: 1, household: true });
    await settle();
    const actions = licenceActions(t.shown.peek(), true, true);
    t.nav.top.focus('actions', actions.indexOf('buy'));
    t.nav.handle('OK');
    t.shelves.at(-1)!.resolve(SHELF);
    await settle();
    // (The restore's id: a code is kept.)
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    await phoneOk(t);
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_PHONE_SCREEN);
    t.shown.value = view({ state: 'licensed', ends: null, seats: 1, household: true });
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('over a pass (a voucher’s): the pass still shown isn’t it, nor a pass ending later, nor a trial; licensed with no end is', async () => {
    const pass = view({ state: 'licensed', ends: T0 + 100 * DAY, seats: 2, household: true });
    const t = await showing(pass);
    t.shown.value = view({ state: 'trial', ends: T0 + 200 * DAY, seats: 2, household: true });
    await settle();
    t.shown.value = view({ ...pass, seats: 3 });
    await settle();
    t.shown.value = view({ ...pass, ends: T0 + 465 * DAY });
    await settle();
    expect([t.nav.top.id, t.page.bought.value]).toEqual([LICENCE_PHONE_SCREEN, false]);
    t.shown.value = view({ ...pass, ends: null });
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('comes after Close, while the Buy screen is on top: the Buy screen closes, the page thanks', async () => {
    const t = await showing(view({ seats: 2, household: true }));
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    t.shown.value = PAID;
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });
});

describe('the upgrade (decision 20, RELAY step 90c2)', () => {
  const HOME = { product: 'home', price: 'H' } as const;
  const ONE = { product: 'one', price: 'O' } as const;
  const UP = { product: 'upgrade', price: 'U' } as const;
  /** A TV in its trial on a code whose One covers another TV. */
  const ON_ONE = view({ seats: 2, household: true, code: { kind: 'one', ones: 1 } });
  /** A TV a One covers, on a code holding it. */
  const COVERED = view({ state: 'licensed', ends: null, seats: 2, household: true, kind: 'one', code: { kind: 'one', ones: 1 } });
  /** A TV a Home covers. */
  const ON_HOME = view({ state: 'licensed', ends: null, seats: 2, household: true, kind: 'home', code: { kind: 'home' } });
  const UP_AE = { product: 'upgrade', price: 'AED 44.07' } as const;
  const ONE_AE = SHELF.offers[0]!;
  /** SHELF with the upgrade, as a store that sells it lists it. */
  const UP_SHELF: StoreShelf = { country: 'AE', offers: [...SHELF.offers, UP_AE] };
  const PW_UP_SHELF: StoreShelf = { country: null, offers: [...PW_SHELF.offers, { product: 'upgrade', price: '$12.00' }] };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is offered on every TV of a code holding a One and no Home, covered or not; never on a Home, a pass or no code', () => {
    const locked = view({ state: 'locked', ends: null, reason: 'over', seats: 3, household: true, code: { kind: 'one', ones: 2 } });
    const pass = view({ state: 'licensed', ends: T0 + DAY, seats: 2, household: true, code: { kind: 'one', ones: 1 } });
    expect([ON_ONE, COVERED, locked, pass].map(upgradeOffered)).toEqual([true, true, true, true]);
    const passCode = view({ seats: 2, household: true, code: { kind: 'pass', until: T0 + DAY } });
    expect([ON_HOME, passCode, view({ seats: 1, household: true }), view(), null].map(upgradeOffered)).toEqual([false, false, false, false, false]);
    // A covered TV may buy it, and only so: the page has its button.
    expect([buyable(COVERED), buyable(ON_HOME), buyable(view({ ...COVERED, code: { kind: 'pass', until: T0 + DAY } }))]).toEqual([true, false, false]);
    expect(licenceActions(COVERED, true, true)).toEqual(['buy', 'show', 'tvs', 'renew', 'check', 'close']);
    expect(licenceActions(ON_HOME, true, true)).toEqual(['show', 'tvs', 'renew', 'check', 'close']);
    expect([paidFor(COVERED), paidFor(ON_HOME), paidFor(ON_ONE), paidFor(pass)]).toEqual([true, true, false, false]);
  });

  it('shelfFor: the upgrade in Home’s place, then One; a covered TV the upgrade alone; otherwise never the upgrade', () => {
    expect(shelfFor({ country: 'US', offers: [ONE, HOME, UP] }, [], ON_ONE)).toEqual({ country: 'US', offers: [UP, ONE] });
    expect(shelfFor({ country: 'US', offers: [UP, ONE, HOME] }, [], COVERED)).toEqual({ country: 'US', offers: [UP] });
    // A One the store account holds: the upgrade alone.
    expect(shelfFor({ country: 'US', offers: [ONE, HOME, UP] }, ['one'], ON_ONE)).toEqual({ country: 'US', offers: [UP] });
    // No upgrade sold here, or one the account holds already: Home, as before (a covered TV: Home alone).
    expect(shelfFor({ country: 'US', offers: [ONE, HOME] }, [], ON_ONE)).toEqual({ country: 'US', offers: [HOME, ONE] });
    expect(shelfFor({ country: 'US', offers: [ONE, HOME, UP] }, ['upgrade'], ON_ONE)).toEqual({ country: 'US', offers: [HOME, ONE] });
    expect(shelfFor({ country: 'US', offers: [ONE, HOME] }, [], COVERED)).toEqual({ country: 'US', offers: [HOME] });
    for (const other of [view(), view({ seats: 2, household: true, code: { kind: 'pass', until: T0 + DAY } }), view({ seats: 2, household: true, code: { kind: 'home' } }), null]) {
      expect(shelfFor({ country: 'US', offers: [UP, ONE, HOME] }, [], other), JSON.stringify(other)).toEqual({ country: 'US', offers: [HOME, ONE] });
    }
  });

  it('focuses the upgrade where Home would be (2 TVs or more on the code), One below', () => {
    expect([1, 2, 5].map((seats) => focusedOffer([UP, ONE], view({ seats })))).toEqual([1, 0, 0]);
    expect(focusedOffer([ONE, UP], view({ seats: 2 }))).toBe(1);
    expect(focusedOffer([UP], view({ seats: 1 }))).toBe(0);
  });

  it('paidArrived: a TV covered before it paid waits for its code’s holding to grow, a Home or one more One; any other as before', () => {
    expect(paidArrived(COVERED, COVERED)).toBe(false);
    expect(paidArrived(view({ ...COVERED, seats: 3 }), COVERED)).toBe(false);
    expect(paidArrived(view({ ...COVERED, kind: 'home', code: { kind: 'home' } }), COVERED)).toBe(true);
    expect(paidArrived(view({ ...COVERED, code: { kind: 'one', ones: 2 } }), COVERED)).toBe(true);
    expect(paidArrived(view({ ...COVERED, code: { kind: 'pass', until: T0 + DAY } }), COVERED)).toBe(false);
    expect(paidArrived(ON_HOME, ON_HOME)).toBe(false);
    // A TV covered by its own One, on no code's holding before: any holding now is new.
    const own = view({ state: 'licensed', ends: null, seats: 2, household: true, kind: 'one' });
    expect([paidArrived(own, own), paidArrived(ON_HOME, own)]).toEqual([false, true]);
    // Not covered before: covered now is enough, whatever the code holds.
    expect([paidArrived(COVERED, ON_ONE), paidArrived(ON_HOME, ON_ONE), paidArrived(ON_ONE, ON_ONE), paidArrived(COVERED, null)]).toEqual([true, true, false, true]);
  });

  it('an uncovered TV: the upgrade then One, the focus on the upgrade; bought, its receipt posted as the upgrade’s; the page thanks', async () => {
    const t = setup({ initial: ON_ONE });
    await t.openBuy(UP_SHELF);
    expect(t.page.buy!.shelf.value).toEqual({ country: 'AE', offers: [UP_AE, ONE_AE] });
    expect([countOf(t.nav, 'offers'), focusOf(t.nav)]).toEqual([2, 'licence-buy/offers/0']);
    await t.buyOffer(0);
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.buys.map((b) => b.args)).toEqual([['upgrade', HOUSEHOLD_ID]]);
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    expect(t.asks.at(-1)!.ask).toEqual({ purchase: { country: 'AE', store: 'fake', product: 'upgrade', receipt: RECEIPT, agreed: AGREED } });
    t.asks.at(-1)!.resolve(answer(null, 'licensed'));
    await settle();
    expect([t.nav.top.id, t.page.bought.value]).toEqual([LICENCE_SCREEN, true]);
  });

  it('a covered TV: the upgrade alone, focused; a store that doesn’t sell it: Home alone; a TV a Home covers has no Buy screen to open', async () => {
    const t = setup({ initial: COVERED });
    await t.openBuy(UP_SHELF);
    expect([t.page.buy!.shelf.value, focusOf(t.nav)]).toEqual([{ country: 'AE', offers: [UP_AE] }, 'licence-buy/offers/0']);
    t.nav.handle('BACK');
    await t.openBuy(SHELF);
    expect(t.page.buy!.shelf.value).toEqual(HOME_ONLY);
    expect(licenceActions(ON_HOME, true, true)).not.toContain('buy');
  });

  it('Paymentwall: the upgrade’s start names it; refused, no form: the line, a check, then the shelf afresh for the code’s holding now', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, start: true, initial: ON_ONE });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_UP_SHELF);
    await settle();
    expect(t.page.buy!.shelf.value!.offers.map((offer) => offer.product)).toEqual(['upgrade', 'one']);
    await t.buyOffer(0);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.starts.map((start) => start.args)).toEqual([['upgrade']]);
    t.starts[0]!.resolve({ ok: false, failure: 'conflict' });
    await settle();
    expect(pw.buys).toHaveLength(0);
    expect([t.page.buy!.notice.value, t.page.buy!.phase.value, t.asks.length, t.asks.at(-1)!.ask]).toEqual(['changed', 'buying', 2, undefined]);
    // The check: the code's One was refunded, so it holds nothing now.
    t.shown.value = view({ seats: 2, household: true });
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    expect(t.page.buy!.phase.value).toBe('loading');
    pw.shelves[1]!.resolve(PW_UP_SHELF);
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.notice.value, t.page.buy!.shelf.value]).toEqual(['ready', 'changed', PW_SHOWN]);
    expect(focusOf(t.nav)).toBe('licence-buy/offers/0');
  });

  it('Paymentwall: the upgrade refused because the code holds a Home now: no shelf read again, the screen closes on the Licence page, no thanks', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, start: true, initial: COVERED });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_UP_SHELF);
    await settle();
    await t.buyOffer(0);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.starts[0]!.resolve({ ok: false, failure: 'conflict' });
    await settle();
    // The check: another TV upgraded the code.
    t.shown.value = ON_HOME;
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    expect([pw.shelves.length, pw.buys.length]).toEqual([1, 0]);
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(false);
  });

  it('Paymentwall: any other failure of the upgrade’s start opens no form either, with its own line and no check; a Home’s or a One’s start names no product, and its conflict is a failure', async () => {
    for (const [failure, notice] of [['network', 'no-answer'], ['not-offered', 'not-offered'], ['refused', 'failed'], ['unknown', 'failed']] as const) {
      const pw = pingbackStore();
      const t = setup({ store: pw.store, start: true, initial: ON_ONE });
      await t.openBuy('pending');
      pw.shelves[0]!.resolve(PW_UP_SHELF);
      await settle();
      await t.buyOffer(0);
      t.ids[0]!.resolve(HOUSEHOLD_ID);
      await settle();
      t.starts[0]!.resolve({ ok: false, failure });
      await settle();
      expect([pw.buys.length, t.page.buy!.phase.value, t.page.buy!.notice.value, t.asks.length], failure).toEqual([0, 'ready', notice, 1]);
    }
    for (const index of [0, 1]) {
      const pw = pingbackStore();
      const t = setup({ store: pw.store, start: true, initial: view({ seats: 2, household: true }) });
      await t.openBuy('pending');
      pw.shelves[0]!.resolve(PW_UP_SHELF);
      await settle();
      expect(t.page.buy!.shelf.value).toEqual(PW_SHOWN);
      await t.buyOffer(index);
      t.ids[0]!.resolve(HOUSEHOLD_ID);
      await settle();
      expect(t.starts.map((start) => start.args)).toEqual([[]]);
      t.starts[0]!.resolve({ ok: false, failure: 'conflict' });
      await settle();
      expect([pw.buys.length, t.page.buy!.notice.value]).toEqual([0, 'failed']);
    }
  });

  it('Paymentwall: a covered TV paid for the upgrade waits past its own One for the code’s Home', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, initial: COVERED });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_UP_SHELF);
    await settle();
    await t.buyOffer(0);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(pw.buys.map((b) => b.args)).toEqual([['upgrade', HOUSEHOLD_ID]]);
    pw.buys[0]!.resolve({ ok: true });
    await settle();
    expect(t.page.buy!.phase.value).toBe('confirming');
    t.asks.at(-1)!.resolve(answer(null, 'licensed'));
    t.shown.value = view({ ...COVERED });
    await settle();
    expect([t.page.buy!.phase.value, t.nav.top.id]).toEqual(['confirming', LICENCE_BUY_SCREEN]);
    t.shown.value = view({ ...COVERED, kind: 'home', code: { kind: 'home' } });
    await settle();
    expect([t.nav.top.id, t.page.bought.value]).toEqual([LICENCE_SCREEN, true]);
  });

  it('"Buy on your phone" on a covered TV: the wait ends only when the code’s holding grows, a Home or one more One', async () => {
    const grown: NonNullable<LicenceView['code']>[] = [{ kind: 'home' }, { kind: 'one', ones: 2 }];
    for (const code of grown) {
      const t = setup({ web: true, initial: COVERED });
      await t.openBuy(UP_SHELF);
      t.nav.top.focus('actions', 0);
      t.nav.handle('OK');
      // The box (Task 10).
      t.nav.handle('OK');
      await settle();
      t.asks.at(-1)!.resolve(answer(null));
      await settle();
      t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
      await settle();
      expect(t.nav.top.id, code.kind).toBe(LICENCE_PHONE_SCREEN);
      t.shown.value = view({ ...COVERED });
      await settle();
      expect(t.nav.top.id, code.kind).toBe(LICENCE_PHONE_SCREEN);
      t.shown.value = view({ ...COVERED, code });
      await settle();
      expect([t.nav.top.id, t.page.bought.value], code.kind).toEqual([LICENCE_SCREEN, true]);
    }
  });

  it('draws the upgrade’s row in its words with the store’s price; the line when the code may no longer upgrade; in Arabic too', () => {
    const tree = BuyScreenView({ i18n: en, phase: 'ready', shelf: { country: 'AE', offers: [UP_AE, ONE_AE] }, notice: 'changed', row: () => idle, button: () => idle });
    const offers = [0, 1].map((i) => propsOf(byTestId(tree, 'licence-buy-offer-' + i)[0]));
    expect(offers.map((o) => [o['name'], o['placeholder']])).toEqual([
      ['Upgrade to Home', 'Your One licence (1 TV) becomes a Home licence (up to 5 TVs).'],
      ['One licence', 'This TV. You can move it to another later.'],
    ]);
    expect(pricesOf(tree).map((b) => b['label'])).toEqual(['AED 44.07', 'AED 73.49']);
    expect(textOf(byTestId(tree, 'licence-buy-notice'))).toBe("Your Lablo code has changed: it can't be upgraded to Home now.");
    expect(byTestId(tree, 'licence-buy-notice')[0]!.props).toMatchObject({ 'data-notice': 'changed' });
    const arabic = BuyScreenView({ i18n: ar, phase: 'ready', shelf: { country: 'AE', offers: [UP_AE] }, notice: 'changed', row: () => idle, button: () => idle });
    const row = propsOf(byTestId(arabic, 'licence-buy-offer-0')[0]);
    expect([row['name'], row['placeholder'], textOf(byTestId(arabic, 'licence-buy-notice'))].every((text) => ARABIC.test(String(text)))).toBe(true);
  });

  it('the page’s Buy button says "Upgrade to Home" on every TV of a code holding a One, covered or not (step 96m3, T7); "Buy a licence" otherwise', () => {
    const page = (shown: LicenceView, i18n = en) => buttonsOf(LicencePageView({ i18n, view: shown, check: 'idle', clock: T0, button: () => idle, household: true, buy: true })).find(([id]) => id === 'licence-buy');
    expect(page(COVERED)).toEqual(['licence-buy', 'Upgrade to Home']);
    expect(page(ON_ONE)).toEqual(['licence-buy', 'Upgrade to Home']);
    expect(page(view({ ...ON_ONE, state: 'locked', ends: null, reason: 'over' }))).toEqual(['licence-buy', 'Upgrade to Home']);
    // A code holding nothing, a pass, or an old view that names no code.
    expect(page(view({ seats: 2, household: true }))).toEqual(['licence-buy', 'Buy a licence']);
    expect(page(view({ seats: 2, household: true, code: { kind: 'pass', until: T0 + 30 * DAY } }))).toEqual(['licence-buy', 'Buy a licence']);
    expect(page(COVERED, ar)![1]).toBe(AR['licence.upgrade']);
    expect(page(ON_ONE, ar)![1]).toBe(AR['licence.upgrade']);
  });
});

describe('the Buy screen: the box beside the pay button (Task 10)', () => {
  it('an offer opens the box for it, "I agree and pay {price}" focused; nothing is asked or bought; Cancel and Back return to the offer', async () => {
    for (const leave of ['cancel', 'back'] as const) {
      const t = setup();
      await t.openBuy();
      t.nav.top.focus('offers', 1);
      t.nav.handle('OK');
      await settle();
      expect([t.page.buy!.phase.value, t.page.buy!.chosen.value], leave).toEqual(['agree', SHOWN.offers[1]]);
      expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions'), focusOf(t.nav)], leave).toEqual([0, 2, 'licence-buy/actions/0']);
      expect([t.asks.length, t.buys.length, t.ids.length], leave).toEqual([0, 0, 0]);
      if (leave === 'cancel') {
        t.nav.top.focus('actions', 1);
        t.nav.handle('OK');
      } else t.nav.handle('BACK');
      await settle();
      expect([t.nav.top.id, t.page.buy!.phase.value, t.page.buy!.chosen.value, focusOf(t.nav)], leave).toEqual([LICENCE_BUY_SCREEN, 'ready', null, 'licence-buy/offers/1']);
      expect(t.asks, leave).toHaveLength(0);
    }
  });

  it('draws the box: the licence, the promise, tax, the refund where the buyer is, the way to the terms, and the price on the button', () => {
    const box = (chosen: BuyChoice, i18n = en) => BuyScreenView({ i18n, phase: 'agree', shelf: SHOWN, notice: null, country: 'SA', chosen, row: () => idle, button: () => idle });
    const tree = box(SHOWN.offers[1]!);
    expect(textOf(byTestId(tree, 'licence-buy-box'))).toBe('Before you pay');
    expect(textOf(byTestId(tree, 'licence-buy-choice'))).toBe('One licence, AED 73.49');
    expect(textOf(byTestId(tree, 'licence-buy-licence'))).toContain('a licence, not ownership');
    expect(textOf(byTestId(tree, 'licence-buy-promise'))).toContain('60 days');
    expect(textOf(byTestId(tree, 'licence-buy-tax'))).toBe('The price includes every tax and every charge.');
    expect(byTestId(tree, 'licence-buy-refund')).toHaveLength(1);
    expect(textOf(byTestId(tree, 'licence-buy-terms'))).toContain('Settings › About Lablo');
    // No offers in the box: its button is the payment.
    expect(byTestId(tree, 'licence-buy-offer-0')).toHaveLength(0);
    expect(buttonsOf(tree)).toEqual([
      ['licence-buy-pay', 'I agree and pay AED 73.49'],
      ['licence-buy-back', 'Cancel'],
    ]);
    expect(buttonsOf(box('phone'))[0]).toEqual(['licence-buy-pay', 'I agree and pay on my phone']);
    expect(buttonsOf(box(SHOWN.offers[0]!, ar))[0]![1]).toBe(AR['licence.agreePay'].replace('{price}', 'AED 183.49'));
    // On the offers, none of the box's lines.
    const offers = BuyScreenView({ i18n: en, phase: 'ready', shelf: SHOWN, notice: null, row: () => idle, button: () => idle });
    expect(['licence-buy-box', 'licence-buy-licence', 'licence-buy-tax', 'licence-buy-terms'].map((id) => byTestId(offers, id).length)).toEqual([0, 0, 0, 0]);
    expect(buyActions('agree')).toEqual(['pay', 'back']);
  });

  it('the box’s button: Paymentwall’s start carries what was agreed to (the terms now published, the app’s language, the press’s time); a receipt store’s purchase too', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, start: true });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_SHELF);
    await settle();
    const before = Date.now();
    await t.buyOffer(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.startsAgreed).toEqual([AGREED]);
    expect(t.startsAgreed[0]!.at).toBeGreaterThanOrEqual(before);
  });

  it('a start our server refuses for newer terms (`agree`): the box again, its line, nothing paid; Cancel leaves the line on the offers', async () => {
    const pw = pingbackStore();
    const t = setup({ store: pw.store, start: true });
    await t.openBuy('pending');
    pw.shelves[0]!.resolve(PW_SHELF);
    await settle();
    await t.buyOffer(1);
    t.ids[0]!.resolve(HOUSEHOLD_ID);
    await settle();
    t.starts[0]!.resolve({ ok: false, failure: 'agree' });
    await settle();
    expect(pw.buys).toHaveLength(0);
    expect([t.page.buy!.phase.value, t.page.buy!.notice.value, t.page.buy!.chosen.value, focusOf(t.nav)]).toEqual(['agree', 'agree', PW_SHOWN.offers[1], 'licence-buy/actions/0']);
    expect(textOf(byTestId(BuyScreenView({ i18n: en, phase: 'agree', shelf: PW_SHOWN, notice: 'agree', chosen: PW_SHOWN.offers[1]!, row: () => idle, button: () => idle }), 'licence-buy-notice'))).toBe(
      "You haven't paid anything. Lablo's terms of use have changed: update Lablo, then buy again.",
    );
  });

  it('"Buy on your phone" opens the box too; its button starts the payment with the agreement, then the QR', async () => {
    const t = setup({ web: true, start: true });
    await t.openBuy();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.chosen.value, t.asks.length]).toEqual(['agree', 'phone', 0]);
    t.nav.handle('OK');
    await settle();
    t.asks.at(-1)!.resolve(answer(null));
    await settle();
    t.ids.at(-1)!.resolve(HOUSEHOLD_ID);
    await settle();
    expect(t.startsAgreed).toEqual([AGREED]);
    t.starts[0]!.resolve({ ok: true });
    await settle();
    expect([t.nav.top.id, t.page.buy!.chosen.value]).toEqual([LICENCE_PHONE_SCREEN, null]);
  });

  it('the box’s button keeps what was agreed to as this TV’s own (`agree`), beside the purchase: an offer’s and the phone’s alike', async () => {
    const t = setup({ agree: true });
    await t.openBuy();
    await t.buyOffer(1);
    expect(t.agreements.map((a) => a.args)).toEqual([[AGREED]]);
    const p = setup({ web: true, agree: true });
    await p.openBuy();
    p.nav.top.focus('actions', 0);
    p.nav.handle('OK');
    p.nav.handle('OK');
    await settle();
    expect(p.agreements.map((a) => a.args)).toEqual([[AGREED]]);
  });

  it('a shelf refused for this TV’s kept terms (Samsung’s `agree_first`): the box first, no price; its "I agree" keeps the terms, then the shelf loads again with the offers', async () => {
    const t = setup({ agree: true, terms: true });
    t.refusing.value = true;
    await t.openBuy(null);
    expect([t.page.buy!.phase.value, t.page.buy!.chosen.value, t.page.buy!.shelf.value, focusOf(t.nav), t.shelves.length]).toEqual(['agree', 'terms', null, 'licence-buy/actions/0', 1]);
    t.nav.handle('OK');
    await settle();
    expect([t.page.buy!.phase.value, t.agreements.map((a) => a.args), t.shelves.length]).toEqual(['loading', [[AGREED]], 1]);
    // The shelf is asked again only once the terms are kept.
    t.agreements[0]!.resolve(undefined);
    await settle();
    expect(t.shelves).toHaveLength(2);
    t.refusing.value = false;
    t.shelves[1]!.resolve(SHELF);
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.shelf.value, t.page.buy!.notice.value]).toEqual(['ready', SHOWN, null]);
    // An offer opens the box beside the pay button as always.
    t.nav.top.focus('offers', 0);
    t.nav.handle('OK');
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.chosen.value, t.asks.length]).toEqual(['agree', SHOWN.offers[0], 0]);
  });

  it('refused again after its "I agree": the app’s own terms are old, "update Lablo", no box again; a failed keep still loads the shelf', async () => {
    const t = setup({ agree: true, terms: true });
    t.refusing.value = true;
    await t.openBuy(null);
    t.nav.handle('OK');
    await settle();
    t.agreements[0]!.reject(new Error('IndexedDB'));
    await settle();
    t.shelves[1]!.resolve(null);
    await settle();
    expect([t.page.buy!.phase.value, t.page.buy!.chosen.value, t.page.buy!.notice.value, t.agreements.length]).toEqual(['ready', null, 'agree', 1]);
    const tree = BuyScreenView({ i18n: en, phase: 'ready', shelf: null, notice: 'agree', row: () => idle, button: () => idle });
    expect([byTestId(tree, 'licence-buy-line').length, textOf(byTestId(tree, 'licence-buy-notice'))]).toEqual([0, EN_AGREE]);
  });

  it('Cancel or Back on that box: no prices, a line saying why, the focus on the buttons; the next opening asks again', async () => {
    for (const leave of ['cancel', 'back'] as const) {
      const t = setup({ agree: true, terms: true });
      t.refusing.value = true;
      await t.openBuy(null);
      if (leave === 'cancel') {
        t.nav.top.focus('actions', 1);
        t.nav.handle('OK');
      } else t.nav.handle('BACK');
      await settle();
      expect([t.nav.top.id, t.page.buy!.phase.value, t.page.buy!.notice.value, t.page.buy!.chosen.value, focusOf(t.nav), t.agreements.length], leave).toEqual([LICENCE_BUY_SCREEN, 'ready', 'terms', null, 'licence-buy/actions/0', 0]);
    }
    const tree = BuyScreenView({ i18n: en, phase: 'ready', shelf: null, notice: 'terms', row: () => idle, button: () => idle });
    expect([byTestId(tree, 'licence-buy-line').length, textOf(byTestId(tree, 'licence-buy-notice'))]).toEqual([
      0,
      "You haven't paid anything. The prices show once you agree to the terms of use: open “Buy a licence” again when you're ready.",
    ]);
  });

  it('without a way to keep the terms (no `agree`), or a shelf refused for another cause: no box, the store’s "doesn’t sell here"', async () => {
    for (const [agree, refusing] of [
      [false, true],
      [true, false],
    ] as const) {
      const t = setup({ agree, terms: true });
      t.refusing.value = refusing;
      await t.openBuy(null);
      expect([t.page.buy!.phase.value, t.page.buy!.chosen.value, t.page.buy!.notice.value], String(agree)).toEqual(['ready', null, refusing ? 'agree' : null]);
    }
  });

  it('draws the box for Samsung’s prices: no choice line, "I agree and see the prices", its own terms line; in every language', () => {
    const box = (i18n = en) => BuyScreenView({ i18n, phase: 'agree', shelf: null, notice: null, country: 'AE', chosen: 'terms', row: () => idle, button: () => idle });
    const tree = box();
    expect(byTestId(tree, 'licence-buy-choice')).toHaveLength(0);
    expect(byTestId(tree, 'licence-buy-line')).toHaveLength(0);
    expect(textOf(byTestId(tree, 'licence-buy-licence'))).toContain('a licence, not ownership');
    expect(textOf(byTestId(tree, 'licence-buy-terms'))).toBe('With “I agree and see the prices” you agree to the terms of use. Read them in Settings › About Lablo.');
    expect(buttonsOf(tree)).toEqual([
      ['licence-buy-pay', 'I agree and see the prices'],
      ['licence-buy-back', 'Cancel'],
    ]);
    // The terms line names the button as it is written, in each language.
    LOADED.fr = FR;
    try {
      for (const [i18n, catalog] of [
        [ar, AR],
        [appI18n('fr-CA', { isolate: false }), FR],
      ] as const) {
        expect(buttonsOf(box(i18n))[0]![1]).toBe(catalog['licence.agreeSee']);
        expect(textOf(byTestId(box(i18n), 'licence-buy-terms'))).toBe(catalog['licence.boxTermsSee']);
        expect(catalog['licence.boxTermsSee']).toContain(catalog['licence.agreeSee']);
      }
    } finally {
      delete LOADED.fr;
    }
    expect(ES['licence.boxTermsSee']).toContain(ES['licence.agreeSee']);
  });

  it('in Saudi Arabia from 26 May 2027 (Riyadh’s day), the box tells of the warranty after the refund; not before, not elsewhere, not on the offers', () => {
    const lines = (country: string, at: number, phase: 'agree' | 'ready' = 'agree', i18n = en): string[] => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(at);
      try {
        const tree = BuyScreenView({ i18n, phase, shelf: SHOWN, notice: null, country, chosen: SHOWN.offers[0]!, row: () => idle, button: () => idle });
        return walk(tree)
          .map((v) => propsOf(v)['data-testid'] as string | undefined)
          .filter((id): id is string => id === 'licence-buy-refund' || id === 'licence-buy-warranty' || id === 'licence-buy-terms');
      } finally {
        vi.useRealTimers();
      }
    };
    const SAUDI_START = Date.UTC(2027, 4, 25, 21);
    expect(lines('SA', SAUDI_START)).toEqual(['licence-buy-refund', 'licence-buy-warranty', 'licence-buy-terms']);
    expect(lines('SA', SAUDI_START - 1)).toEqual(['licence-buy-refund', 'licence-buy-terms']);
    expect(lines('AE', SAUDI_START)).toEqual(['licence-buy-refund', 'licence-buy-terms']);
    expect(lines('SA', SAUDI_START, 'ready')).toEqual(['licence-buy-refund']);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SAUDI_START);
    try {
      const tree = BuyScreenView({ i18n: ar, phase: 'agree', shelf: SHOWN, notice: null, country: 'SA', chosen: 'terms', row: () => idle, button: () => idle });
      expect(textOf(byTestId(tree, 'licence-buy-warranty'))).toBe(AR['licence.boxWarrantySA']);
    } finally {
      vi.useRealTimers();
    }
  });
});

const EN_AGREE = "You haven't paid anything. Lablo's terms of use have changed: update Lablo, then buy again.";
