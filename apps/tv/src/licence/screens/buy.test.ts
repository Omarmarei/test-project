import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { Store, StoreBuy, StoreProduct, StoreShelf } from '@lablo/platform-api';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import { BuyScreenView } from './BuyScreens';
import { LICENCE_BUY_SCREEN, buyActions, buyable } from './buy';
import type { HouseholdHost } from './household';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView } from './LicencePage';
import { LICENCE_VOUCHER_SCREEN } from './voucher';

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
const SHELF: StoreShelf = { country: 'AE', offers: [{ product: 'pass', price: 'AED 73.49' }, { product: 'lifetime', price: 'AED 183.49' }] };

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
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
/** A list zone's count on the top screen. */
const countOf = (nav: { top: { zone(id: string): unknown } }, id: string): number => (nav.top.zone(id) as { count: number }).count;
const focusOf = (nav: { top: { id: string; active: string; position(id: string): { index: number } } }): string => nav.top.id + '/' + nav.top.active + '/' + nav.top.position(nav.top.active).index;

interface Pending<T> {
  readonly args: unknown[];
  resolve(value: T): void;
  reject(error: unknown): void;
}

function setup(options: { initial?: LicenceView | null; store?: Store | null; id?: boolean; shelf?: StoreShelf | null } = {}) {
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
  const pending = <T,>(list: Pending<T>[], args: unknown[]): Promise<T> => new Promise<T>((resolve, reject) => list.push({ args, resolve, reject }));
  const store: Store = {
    id: 'fake',
    products: () => pending(shelves, []),
    buy: (product: StoreProduct, customId: string) => pending(buys, [product, customId]),
    restore: () => Promise.resolve([]),
  };
  const host: HouseholdHost = {
    code: () => Promise.resolve(CODE),
    info: () => Promise.resolve({ platform: 'tizen', model: 'UA32T5300AUXEG' }),
    hasPin: () => Promise.resolve(false),
    ask: () => undefined,
    seats: () => Promise.resolve({ ok: true, seats: [] }),
    remove: () => Promise.resolve({ ok: true, seats: [] }),
    ...(options.id === false ? {} : { id: () => pending(ids, []) }),
  };
  const licence = {
    view: shown,
    checkNow: (ask?: LicenceAsk) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ args: [ask], ask, resolve, reject })),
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
    page.open();
    const actions = licenceActions(shown.peek(), true, page.buy !== null);
    nav.top.focus('actions', actions.indexOf('buy'));
    nav.handle('OK');
    if (shelf !== 'pending' && options.store !== null) {
      shelves.at(-1)!.resolve(shelf);
      await settle();
    }
  };
  /** OK on the offer `index` and the create's answer, then the household's id. */
  const buyOffer = async (index: number, create: LicenceResult | null = answer(null)): Promise<void> => {
    nav.top.focus('offers', index);
    nav.handle('OK');
    await settle();
    asks.at(-1)!.resolve(create);
    await settle();
  };
  return { nav, shown, asks, shelves, buys, ids, page, store, openBuy, buyOffer };
}

describe('the Buy screen: ids, buttons, who offers it', () => {
  it('keeps the screens’ ids by value', () => {
    expect([LICENCE_BUY_SCREEN, LICENCE_VOUCHER_SCREEN]).toEqual(['licence-buy', 'licence-voucher']);
  });

  it('has "I have a voucher" and "Close"; only "Close" while buying; "Try again" and "Close" for a purchase not confirmed', () => {
    expect(buyActions('loading')).toEqual(['voucher', 'close']);
    expect(buyActions('ready')).toEqual(['voucher', 'close']);
    expect(buyActions('buying')).toEqual(['close']);
    expect(buyActions('unconfirmed')).toEqual(['retry', 'close']);
  });

  it('is offered for a trial, a lock and a pass; not for lifetime, no licence needed, or a state not known', () => {
    expect(buyable(view())).toBe(true);
    expect(buyable(view({ state: 'locked', ends: null, reason: 'over' }))).toBe(true);
    expect(buyable(view({ state: 'licensed', ends: T0 + 300 * DAY }))).toBe(true);
    expect(buyable(view({ state: 'licensed', ends: null }))).toBe(false);
    expect(buyable(view({ state: 'exempt', ends: null }))).toBe(false);
    expect(buyable(null)).toBe(false);
  });

  it('puts "Buy a licence" before "Close" on the page when it is offered and the page has a Buy screen', () => {
    expect(licenceActions(view(), true, true)).toEqual(['check', 'make', 'join', 'buy', 'close']);
    expect(licenceActions(view({ seats: 1, household: true }), true, true)).toEqual(['check', 'show', 'tvs', 'buy', 'close']);
    expect(licenceActions(view({ state: 'licensed', ends: null, seats: 1, household: true }), true, true)).toEqual(['check', 'show', 'tvs', 'close']);
    expect(licenceActions(view(), true, false)).toEqual(['check', 'make', 'join', 'close']);
    expect(licenceActions(view(), true)).toEqual(['check', 'make', 'join', 'close']);
  });

  it('has a Buy screen with a host that names the household, with a store or none; none without', () => {
    expect(setup().page.buy).not.toBeNull();
    expect(setup({ store: null }).page.buy).not.toBeNull();
    expect(setup({ id: false }).page.buy).toBeNull();
    const page = createLicencePage({ nav: setup().nav, licence: { view: signal(view()), checkNow: () => Promise.resolve(null) } });
    expect(page.buy).toBeNull();
  });
});

describe('the Buy screen: the shelf', () => {
  it('opens on the page’s button loading, then the store’s offers with the focus on the first', async () => {
    const t = setup();
    await t.openBuy('pending');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    expect(t.page.buy!.phase.value).toBe('loading');
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([0, 2]);
    expect(focusOf(t.nav)).toBe('licence-buy/actions/0');
    t.shelves[0]!.resolve(SHELF);
    await settle();
    expect(t.page.buy!.phase.value).toBe('ready');
    expect(t.page.buy!.shelf.value).toEqual(SHELF);
    expect([countOf(t.nav, 'offers'), countOf(t.nav, 'actions')]).toEqual([2, 2]);
    expect(focusOf(t.nav)).toBe('licence-buy/offers/0');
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
    t.shelves[1]!.resolve({ country: 'US', offers: [{ product: 'lifetime', price: 'US$49.99' }] });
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
    expect(t.buys.map((b) => b.args)).toEqual([['lifetime', HOUSEHOLD_ID]]);
    t.buys[0]!.resolve({ ok: true, receipt: RECEIPT });
    await settle();
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'Samsung UA32T5300AUXEG' }, { purchase: { country: 'AE', store: 'fake', product: 'lifetime', receipt: RECEIPT } }]);
  });

  it('while buying: no offers, "Close" only; Close leaves and the purchase goes on', async () => {
    const t = setup();
    await t.openBuy();
    t.nav.top.focus('offers', 0);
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
    expect(t.buys.map((b) => b.args)).toEqual([['pass', HOUSEHOLD_ID]]);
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
    t.ids[0]!.resolve(HOUSEHOLD_ID);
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
    t.ids[0]!.resolve(HOUSEHOLD_ID);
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

  it('a create that is refused: the conflict line; that fails or has no answer: the failure line; nothing bought', async () => {
    for (const [create, notice] of [
      [answer('conflict'), 'conflict'],
      [answer('network'), 'failed'],
      [null, 'failed'],
    ] as const) {
      const t = setup();
      await t.openBuy();
      await t.buyOffer(1, create);
      expect([t.page.buy!.phase.value, t.page.buy!.notice.value]).toEqual(['ready', notice]);
      expect(t.ids).toHaveLength(0);
      expect(t.buys).toHaveLength(0);
      expect(focusOf(t.nav)).toBe('licence-buy/offers/1');
    }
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
    expect(t.asks[2]!.ask).toEqual({ purchase: { country: 'AE', store: 'fake', product: 'lifetime', receipt: RECEIPT } });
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
    BuyScreenView({ i18n, phase: 'ready', shelf: SHELF, notice: null, row: () => idle, button: () => idle, ...fields });

  it('says what a licence is for and the refund, then each offer with the store’s price text, then its buttons', () => {
    const tree = draw();
    expect(textOf(byTestId(tree, 'licence-buy-title'))).toBe('Buy a licence');
    expect(textOf(byTestId(tree, 'licence-buy-body'))).toBe('One licence is for up to 5 of your TVs.');
    expect(textOf(byTestId(tree, 'licence-buy-refund'))).toBe('You can ask for a refund within 14 days.');
    const offers = byTestId(tree, 'licence-buy-offer-0').concat(byTestId(tree, 'licence-buy-offer-1'));
    expect(offers.map((o) => propsOf(o)['name'])).toEqual(['1-year pass', 'Lifetime licence']);
    expect(offers.map((o) => propsOf(o)['placeholder'])).toEqual(["For one year from today. It doesn't renew by itself.", 'Yours for good, with no end date.']);
    expect(pricesOf(tree).map((b) => b['label'])).toEqual(['AED 73.49', 'AED 183.49']);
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
    expect(textOf(byTestId(draw({ notice: 'conflict' }), 'licence-buy-notice'))).toBe(en.t('licence.makeConflict'));
    expect(byTestId(draw(), 'licence-buy-notice')).toHaveLength(0);
  });

  it('in Arabic: every line in Arabic, the store’s price text as it came', () => {
    for (const fields of [{}, { phase: 'loading' as const, shelf: null }, { shelf: null }, { phase: 'buying' as const }, { phase: 'unconfirmed' as const }, { notice: 'failed' as const }]) {
      const tree = draw(fields, ar);
      for (const id of ['licence-buy-title', 'licence-buy-body', 'licence-buy-refund']) expect(textOf(byTestId(tree, id)), id).toMatch(ARABIC);
      for (const [, label] of buttonsOf(tree)) expect(label).toMatch(ARABIC);
    }
    const tree = draw({}, ar);
    expect(pricesOf(tree).map((b) => b['label'])).toEqual(['AED 73.49', 'AED 183.49']);
    expect(String(propsOf(byTestId(tree, 'licence-buy-offer-0')[0])['name'])).toMatch(ARABIC);
  });
});

describe('the page’s thanks and its Buy button', () => {
  it('draws "Buy a licence" before "Close", and the thanks line after a purchase', () => {
    const tree = LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, buy: true, bought: true });
    expect(buttonsOf(tree).map(([id]) => id)).toEqual(['licence-check', 'licence-make', 'licence-join', 'licence-buy', 'licence-close']);
    expect(buttonsOf(tree)[3]![1]).toBe('Buy a licence');
    expect(textOf(byTestId(tree, 'licence-bought-line'))).toBe('Thank you. Your licence is on.');
    const plain = LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true });
    expect(byTestId(plain, 'licence-bought-line')).toHaveLength(0);
    expect(buttonsOf(plain).map(([id]) => id)).not.toContain('licence-buy');
    expect(textOf(byTestId(LicencePageView({ i18n: ar, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, buy: true, bought: true }), 'licence-bought-line'))).toMatch(ARABIC);
  });
});
