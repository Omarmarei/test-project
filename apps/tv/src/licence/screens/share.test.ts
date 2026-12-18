import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { Store } from '@lablo/platform-api';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import { COUNSEL_PENDING } from '../../i18n/counsel';
import type { LicenceKey } from '../../i18n/en-licence';
import { ES } from '../../i18n/es';
import { FR } from '../../i18n/fr';
import { LICENCE_LOCK_SCREEN } from '../licence-lock';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import type { HouseholdHost, HouseholdSync } from './household';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_SCREEN, createLicencePage } from './licence-page';
import { LICENCE_SHARE_SCREEN, createShare } from './share';
import { ShareScreenView } from './ShareScreen';

// "Share with the TVs on your Lablo code?": the sync starts only with a yes given at this TV, asked
// each time it gets on a code.

const CODE = '7ABCDEFGHJKMNPQRSTVWXYZ012';
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const view = (fields: Partial<LicenceView> = {}): LicenceView => ({ state: 'trial', ends: null, reason: null, seats: 0, household: false, ahead: 0, ...fields });
const answer = (failure: LicenceResult['failure'] = null, state: 'trial' | 'licensed' = 'trial'): LicenceResult => ({
  status: { state, ends: null, reason: null, seats: 1, now: 0, changesAt: null },
  token: 'fresh',
  failure,
  household: true,
});

function navigator() {
  return createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
}

/** The Licence page over Settings, on a host that syncs; `keeps`: this TV's answers, in order. */
function setup(initial: LicenceView = view(), options: { pin?: boolean; code?: string | null; sync?: false; notOffered?: boolean } = {}) {
  const nav = navigator();
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const shown = signal<LicenceView | null>(initial);
  const asks: Array<{ ask: LicenceAsk | undefined; resolve: (r: LicenceResult | null) => void }> = [];
  const keeps: boolean[] = [];
  const pads: Array<() => void> = [];
  const sync: HouseholdSync = { last: signal(null), at: signal(0), idle: () => true, keep: (on) => void keeps.push(on) };
  const store: Store = {
    id: 'fake',
    products: () => Promise.resolve({ country: 'EG', offers: [{ product: 'one', price: '$1' }] }),
    buy: () => Promise.resolve({ ok: true, receipt: 'R' }),
    restore: () => Promise.resolve({ receipts: [], owned: [] }),
  };
  const host: HouseholdHost = {
    code: () => Promise.resolve(options.code === undefined ? CODE : options.code),
    info: () => Promise.resolve({ platform: 'webos', model: 'OLED55A1PVA' }),
    hasPin: () => Promise.resolve(options.pin === true),
    ask: (done) => {
      pads.push(done);
      nav.push({ id: 'pin', zones: [{ kind: 'list', id: 'pad', axis: 'horizontal', count: 12 }] });
    },
    seats: () => Promise.resolve({ ok: true, seats: [] }),
    remove: () => Promise.resolve({ ok: true, seats: [] }),
    id: () => Promise.resolve('HOUSEHOLD'),
    ...(options.sync === false ? {} : { sync }),
    ...(options.notOffered === undefined ? {} : { notOffered: signal(options.notOffered) }),
  };
  const licence = { view: shown, checkNow: (ask?: LicenceAsk) => new Promise<LicenceResult | null>((resolve) => asks.push({ ask, resolve })) };
  const page = createLicencePage({ nav, licence, household: host, editor: { open: () => true }, store });
  /** Presses the page's button with this action, by its place. */
  const press = (index: number): void => {
    nav.top.focus('actions', index);
    nav.handle('OK');
  };
  /** A typed code's join, answered. */
  const join = async (result: LicenceResult | null): Promise<void> => {
    page.seats!.join.open();
    page.seats!.join.setText(CODE);
    nav.top.focus('actions', 0);
    nav.handle('OK');
    await settle();
    asks[asks.length - 1]!.resolve(result);
    await settle();
  };
  return { nav, shown, asks, keeps, pads, page, press, join };
}

/** The place of "Make a Lablo code" or "Add this TV" on a page with Buy first. */
const MAKE = 1;

describe('"Share with the TVs on your Lablo code?"', () => {
  it('asks over the page once a typed code joined; nothing is kept before the answer, and "Share" is a yes', async () => {
    const t = setup();
    t.page.open();
    await t.join(answer());
    expect([t.nav.top.id, t.keeps, t.page.making.value]).toEqual([LICENCE_SHARE_SCREEN, [], 'joined']);
    expect(t.nav.snapshot()).toMatchObject({ zone: 'actions', index: 0 });
    t.nav.handle('OK');
    expect([t.nav.top.id, t.keeps]).toEqual([LICENCE_SCREEN, [true]]);
  });

  it.each([
    ['"Not now"', (nav: ReturnType<typeof navigator>) => [nav.handle('RIGHT'), nav.handle('OK')]],
    ['Back', (nav: ReturnType<typeof navigator>) => nav.handle('BACK')],
  ])('%s is a no: the TV stays on the code, its sync off', async (_name, no) => {
    const t = setup();
    t.page.open();
    await t.join(answer());
    no(t.nav);
    expect([t.nav.top.id, t.keeps, t.page.making.value]).toEqual([LICENCE_SCREEN, [false], 'joined']);
  });

  it('a join that failed asks nothing', async () => {
    const t = setup();
    t.page.open();
    await t.join(answer('unknown'));
    expect([t.nav.top.id, t.keeps]).toEqual(['licence-join', []]);
  });

  it('asks after a new code was seen: its screen first, then the question, by "Done" or Back', async () => {
    for (const leave of ['OK', 'BACK'] as const) {
      const t = setup();
      t.page.open();
      t.press(MAKE);
      await settle();
      t.asks[0]!.resolve(answer());
      await settle();
      expect([t.nav.top.id, t.keeps, t.page.code.value]).toEqual([LICENCE_CODE_SCREEN, [], CODE]);
      t.nav.handle(leave);
      expect([t.nav.top.id, t.page.code.value]).toEqual([LICENCE_SHARE_SCREEN, null]);
      t.nav.handle('OK');
      expect([t.nav.top.id, t.keeps]).toEqual([LICENCE_SCREEN, [true]]);
    }
  });

  it('a make that failed, or a code that can’t be read, asks nothing', async () => {
    const t = setup();
    t.page.open();
    t.press(MAKE);
    await settle();
    t.asks[0]!.resolve(answer('network'));
    await settle();
    expect([t.page.making.value, t.nav.top.id]).toEqual(['failed', LICENCE_SCREEN]);
    const none = setup(view(), { code: null });
    none.page.open();
    none.press(MAKE);
    await settle();
    none.asks[0]!.resolve(answer());
    await settle();
    expect([none.page.making.value, none.nav.top.id]).toEqual(['failed', LICENCE_SCREEN]);
  });

  it('"Add this TV" asks first, then shows the code, behind the PIN when one is set', async () => {
    const t = setup(view({ household: true }), { pin: true });
    t.page.open();
    t.press(MAKE);
    await settle();
    t.asks[0]!.resolve(answer());
    await settle();
    expect([t.nav.top.id, t.pads.length]).toEqual([LICENCE_SHARE_SCREEN, 0]);
    t.nav.handle('OK');
    await settle();
    expect([t.nav.top.id, t.keeps]).toEqual(['pin', [true]]);
    t.nav.pop();
    t.pads[0]!();
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    // The kept code shown again asks nothing more.
    t.nav.handle('OK');
    expect([t.nav.top.id, t.keeps]).toEqual([LICENCE_SCREEN, [true]]);
  });

  it('a purchase that made the code asks after the code was seen', async () => {
    const t = setup();
    t.page.open();
    t.press(0);
    await settle();
    t.nav.handle('OK');
    // The box beside the pay button (Task 10).
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer());
    await settle();
    t.asks[1]!.resolve(answer(null, 'licensed'));
    await settle();
    expect([t.nav.top.id, t.page.bought.value]).toEqual([LICENCE_CODE_SCREEN, true]);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.keeps]).toEqual([LICENCE_SHARE_SCREEN, []]);
  });

  it('a join that ends while the user is elsewhere asks at the page’s next opening, once', async () => {
    const t = setup();
    t.page.open();
    t.page.seats!.join.open();
    t.page.seats!.join.setText(CODE);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    while (t.nav.pop()) {
      // Down to the live list.
    }
    t.asks[0]!.resolve(answer());
    await settle();
    expect([t.nav.top.id, t.keeps]).toEqual(['live', []]);
    t.page.open();
    expect(t.nav.top.id).toBe(LICENCE_SHARE_SCREEN);
    t.nav.handle('BACK');
    t.nav.handle('BACK');
    t.page.open();
    expect([t.nav.top.id, t.keeps]).toEqual([LICENCE_SCREEN, [false]]);
  });

  it('a new code whose screen couldn’t show asks at the page’s next opening', async () => {
    const t = setup();
    t.page.open();
    t.press(MAKE);
    await settle();
    t.nav.pop();
    t.asks[0]!.resolve(answer());
    await settle();
    expect(t.nav.top.id).toBe('settings');
    t.page.open();
    expect(t.nav.top.id).toBe(LICENCE_SHARE_SCREEN);
  });

  it('without a host that syncs there is nothing to ask: "Add this TV" goes on to the code', async () => {
    const t = setup(view({ household: true }), { sync: false });
    t.page.open();
    t.press(MAKE);
    await settle();
    t.asks[0]!.resolve(answer());
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
  });

  it('Your TVs’ row follows the answer at once: syncing after a yes, off after a no', async () => {
    for (const [yes, line] of [[true, 'syncing'], [false, 'off']] as const) {
      const t = setup();
      t.page.open();
      await t.join(answer());
      if (!yes) t.nav.handle('RIGHT');
      t.nav.handle('OK');
      t.page.seats!.tvs.open(null);
      await settle();
      expect(t.page.seats!.tvs.sync.value!.line).toBe(line);
    }
  });
});

describe('where the question shows', () => {
  it('over the lock card too, and nowhere else; `then` still runs where it can’t ask', () => {
    const nav = navigator();
    const said: unknown[] = [];
    const share = createShare({ nav, page: LICENCE_SCREEN, answer: (yes) => said.push(yes) });
    share.ask(() => said.push('then'));
    expect([nav.top.id, said]).toEqual(['live', ['then']]);
    nav.push({ id: LICENCE_LOCK_SCREEN, zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 4 }] });
    share.ask(() => said.push('after'));
    expect(nav.top.id).toBe(LICENCE_SHARE_SCREEN);
    nav.handle('OK');
    expect([nav.top.id, said]).toEqual([LICENCE_LOCK_SCREEN, ['then', true, 'after']]);
    share.resume();
    expect(nav.top.id).toBe(LICENCE_LOCK_SCREEN);
  });
});

describe('where Lablo isn’t offered (`off`)', () => {
  it('asks nothing, now or at the next opening: nothing would be shared', () => {
    const nav = navigator();
    nav.push({ id: LICENCE_LOCK_SCREEN, zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 4 }] });
    const said: unknown[] = [];
    let off = true;
    const share = createShare({ nav, page: LICENCE_SCREEN, answer: (yes) => said.push(yes), off: () => off });
    share.ask(() => said.push('then'));
    expect([nav.top.id, said]).toEqual([LICENCE_LOCK_SCREEN, ['then']]);
    share.resume();
    expect(nav.top.id).toBe(LICENCE_LOCK_SCREEN);
    off = false;
    share.ask();
    expect(nav.top.id).toBe(LICENCE_SHARE_SCREEN);
  });

  it('a join there works and asks nothing; the sync row says why nothing is sent', async () => {
    const t = setup(view(), { notOffered: true });
    t.page.open();
    await t.join(answer());
    expect([t.nav.top.id, t.keeps, t.page.making.value]).toEqual([LICENCE_SCREEN, [], 'joined']);
    t.page.seats!.tvs.open(null);
    await settle();
    expect(t.page.seats!.tvs.sync.value!.line).toBe('not-offered');
  });
});

describe('the question as drawn', () => {
  type Props = Record<string, unknown> & { children?: unknown };
  const walk = (node: unknown, out: VNode[] = []): VNode[] => {
    if (Array.isArray(node)) for (const child of node) walk(child, out);
    else if (node !== null && typeof node === 'object' && 'props' in node) {
      out.push(node as VNode);
      walk(((node as VNode).props as Props).children, out);
    }
    return out;
  };
  const idle = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;

  it('says what is shared, the logins named, in each language; "Share" first, then "Not now"; its words wait for counsel', () => {
    expect([FR['licence.shareBody'], ES['licence.shareBody']]).toEqual([expect.stringContaining('identifiants'), expect.stringContaining('credenciales')]);
    for (const [locale, word] of [['en-US', 'logins'], ['ar-SA', 'بيانات الدخول']] as const) {
      const i18n = appI18n(locale, { isolate: false });
      const drawn = walk(ShareScreenView({ i18n, button: () => idle })).map((v) => v.props as Props);
      expect(drawn.find((p) => p['data-testid'] === 'licence-share-body')!.children).toContain(word);
      expect(drawn.filter((p) => typeof p.testId === 'string').map((p) => [p.testId, p.label, p.variant])).toEqual([
        ['licence-share-yes', i18n.t('licence.shareYes'), 'primary'],
        ['licence-share-no', i18n.t('licence.shareNo'), undefined],
      ]);
    }
    const words: LicenceKey[] = ['licence.shareTitle', 'licence.shareBody', 'licence.shareLater', 'licence.shareYes', 'licence.shareNo'];
    for (const key of words) expect(COUNSEL_PENDING).toContain(key);
  });
});
