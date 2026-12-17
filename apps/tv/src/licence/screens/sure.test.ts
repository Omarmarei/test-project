import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import { ES } from '../../i18n/es';
import { FR } from '../../i18n/fr';
import { LOADED } from '../../i18n/loaded';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import type { HouseholdHost } from './household';
import { LICENCE_CODE_SCREEN, householdLine } from './household';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView } from './LicencePage';
import { LICENCE_SHARE_SCREEN } from './share';
import type { SureAct, SureState } from './sure';
import { LICENCE_SURE_SCREEN, sureActions } from './sure';
import { SureScreenView } from './SureScreen';

/**
 * "Make a new code" and "Ask for your money back", licence.js's two buttons that ask first
 * (sure.ts): when each is offered, the parental PIN, the run each one asks for, what its answer
 * shows, and the screen's words in the four languages.
 */

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const UNTIL = T0 + 15 * DAY;
const CODE = '7ABCDEFGHJKMNPQRSTVWXYZ012';
LOADED.fr = FR;
LOADED.es = ES;
const TAGS = ['en-US', 'ar-SA', 'fr-CA', 'es-US'] as const;
const i18nOf = (tag: string) => appI18n(tag, { isolate: false });
const en = i18nOf('en-US');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;

type Props = Record<string, unknown> & { children?: unknown };
const propsOf = (v: unknown): Props => ((v as VNode | undefined)?.props ?? {}) as Props;
function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) for (const child of node) walk(child, out);
  else if (node !== null && typeof node === 'object' && 'props' in node) {
    out.push(node as VNode);
    walk(propsOf(node).children, out);
  }
  return out;
}
const textOf = (node: unknown): string => (Array.isArray(node) ? node.map(textOf).join('') : typeof node === 'string' || typeof node === 'number' ? String(node) : node === null || typeof node !== 'object' ? '' : textOf(propsOf(node).children));
/** A paragraph's text by its test id; null when it isn't drawn. */
const said = (root: unknown, id: string): string | null => {
  const found = walk(root).filter((v) => propsOf(v)['data-testid'] === id);
  return found.length === 0 ? null : textOf(found[0]);
};
const buttonsOf = (root: unknown) =>
  walk(root)
    .filter((v) => typeof propsOf(v)['testId'] === 'string')
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'licensed', ends: null, reason: null, seats: 1, household: true, ahead: 0, kind: 'home', ...fields };
}
const OPEN = view({ refund: { state: 'open', until: UNTIL } });
const answer = (failure: LicenceResult['failure'], fields: Partial<LicenceResult> = {}): LicenceResult => ({
  status: { state: 'licensed', ends: null, reason: null, seats: 1, now: T0, changesAt: null },
  token: 'fresh',
  failure,
  household: true,
  ...fields,
});
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function setup(initial: LicenceView, options: { readonly pin?: boolean } = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const shown = signal<LicenceView | null>(initial);
  const asks: Array<{ ask: LicenceAsk | undefined; resolve(r: LicenceResult | null): void; reject(e: unknown): void }> = [];
  const pads: Array<() => void> = [];
  const keeps: boolean[] = [];
  const household: HouseholdHost = {
    code: () => Promise.resolve(CODE),
    info: () => Promise.resolve({ platform: 'webos', model: 'OLED55A1PVA' }),
    hasPin: () => Promise.resolve(options.pin === true),
    ask: (done) => {
      pads.push(done);
      nav.push({ id: 'pin', zones: [{ kind: 'list', id: 'pad', axis: 'horizontal', count: 12 }] });
    },
    seats: () => Promise.resolve({ ok: true, seats: [] }),
    remove: () => Promise.resolve({ ok: true, seats: [] }),
    sync: { last: signal(null), at: signal(0), idle: () => true, keep: (on) => void keeps.push(on) },
  };
  const page = createLicencePage({ nav, licence: { view: shown, checkNow: (ask?: LicenceAsk) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ ask, resolve, reject })) }, household });
  page.open();
  /** Presses one of the page's buttons. */
  const press = async (action: 'renew' | 'refund' | 'check'): Promise<void> => {
    const at = licenceActions(shown.peek(), true).indexOf(action);
    if (at < 0) throw new Error(`the page has no ${action}`);
    nav.top.focus('actions', at);
    nav.handle('OK');
    await settle();
  };
  const count = (): number => (nav.top.zone('actions') as { count: number }).count;
  return { nav, shown, asks, pads, keeps, page, sure: page.sure!, press, count };
}

describe('when the two buttons are offered', () => {
  it('"Ask for your money back" only while the view says it may be asked for, before "Check now"', () => {
    expect(licenceActions(OPEN, true)).toEqual(['show', 'tvs', 'renew', 'refund', 'check', 'close']);
    expect(licenceActions(view(), true)).not.toContain('refund');
    expect(licenceActions(view({ refund: { state: 'asked' } }), true)).not.toContain('refund');
    // On a licence of the TV's own, with no Lablo code.
    expect(licenceActions(view({ seats: 0, household: false, refund: { state: 'open', until: UNTIL } }), true)).toEqual(['make', 'join', 'refund', 'check', 'close']);
  });

  it('"Make a new code" only on a code that is kept here, and never on a blocked TV', () => {
    expect(licenceActions(view(), true)).toContain('renew');
    expect(licenceActions(view({ household: false }), true)).not.toContain('renew');
    expect(licenceActions(view({ seats: 0 }), true)).not.toContain('renew');
    expect(licenceActions(view({ state: 'locked', reason: 'blocked' }), true)).not.toContain('renew');
  });

  it('says that the money was asked back, on the page', () => {
    const draw = (shown: LicenceView) => LicencePageView({ i18n: en, view: shown, check: 'idle', clock: T0, button: () => idle, household: true });
    expect(said(draw(view({ refund: { state: 'asked' } })), 'licence-refund-line')).toBe('You asked for your money back. We pay it back the way you paid, and your licence then ends.');
    expect(said(draw(OPEN), 'licence-refund-line')).toBeNull();
    expect(said(draw(view()), 'licence-refund-line')).toBeNull();
  });
});

describe('"Ask for your money back"', () => {
  it('asks first, then runs once; it worked: back on the page', async () => {
    const t = setup(OPEN);
    await t.press('refund');
    expect([t.nav.top.id, t.sure.act.value, t.sure.state.value, t.count(), t.asks.length]).toEqual([LICENCE_SURE_SCREEN, 'refund', 'asking', 2, 0]);
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect([t.sure.state.value, t.asks.map((a) => a.ask)]).toEqual(['running', [{ refund: true }]]);
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect([t.nav.top.id, t.page.making.value, t.asks.length]).toEqual([LICENCE_SCREEN, 'idle', 1]);
  });

  it('Back and "Keep my licence" ask for nothing', async () => {
    for (const keys of [['BACK'], ['RIGHT', 'OK']] as const) {
      const t = setup(OPEN);
      await t.press('refund');
      for (const key of keys) t.nav.handle(key);
      await settle();
      expect([t.nav.top.id, t.asks.length]).toEqual([LICENCE_SCREEN, 0]);
    }
  });

  it('waits for the parental PIN when one is set', async () => {
    const t = setup(OPEN, { pin: true });
    await t.press('refund');
    expect([t.nav.top.id, t.pads.length]).toEqual(['pin', 1]);
    t.nav.pop();
    t.pads[0]!();
    expect(t.nav.top.id).toBe(LICENCE_SURE_SCREEN);
  });

  it('days that are over leave "Close" alone; another failure, or a run that threw, may be tried again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const late = setup(OPEN);
    await late.press('refund');
    late.nav.handle('OK');
    late.asks[0]!.resolve(answer('conflict'));
    await settle();
    expect([late.nav.top.id, late.sure.state.value, late.count()]).toEqual([LICENCE_SURE_SCREEN, 'late', 1]);
    late.nav.handle('OK');
    expect([late.nav.top.id, late.asks.length]).toEqual([LICENCE_SCREEN, 1]);
    for (const end of [(t: ReturnType<typeof setup>) => t.asks[0]!.resolve(answer('network')), (t: ReturnType<typeof setup>) => t.asks[0]!.resolve(null), (t: ReturnType<typeof setup>) => t.asks[0]!.reject(new Error('worker died'))]) {
      const t = setup(OPEN);
      await t.press('refund');
      t.nav.handle('OK');
      end(t);
      await settle();
      expect([t.sure.state.value, t.count()]).toEqual(['failed', 2]);
      t.nav.handle('OK');
      expect(t.asks).toHaveLength(2);
    }
    warn.mockRestore();
  });
});

describe('"Make a new code"', () => {
  it('makes it under this TV’s label; the new code shows with no second PIN, then what it shares is asked, and the page says where the code goes', async () => {
    const t = setup(view(), { pin: true });
    await t.press('renew');
    t.nav.pop();
    t.pads[0]!();
    expect([t.nav.top.id, t.sure.act.value]).toEqual([LICENCE_SURE_SCREEN, 'renew']);
    t.nav.handle('OK');
    await settle();
    expect(t.asks.map((a) => a.ask)).toEqual([{ label: 'LG OLED55A1PVA', fresh: true }]);
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect([t.nav.top.id, t.page.code.value, t.pads.length]).toEqual([LICENCE_CODE_SCREEN, CODE, 1]);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SHARE_SCREEN);
    t.nav.handle('BACK');
    expect([t.nav.top.id, t.keeps, t.page.making.value]).toEqual([LICENCE_SCREEN, [false], 'renewed']);
    expect(householdLine(en, t.shown.value, 'renewed')).toEqual({ text: 'This TV is on your new code. Send it to support with your proof of purchase, and they move your licence to it.', tone: 'info' });
  });

  it('a code that may lose no more TVs for now says from when; a refusal with no day, or a failure, is a failure', async () => {
    const t = setup(view());
    await t.press('renew');
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer('conflict', { until: UNTIL }));
    await settle();
    expect([t.sure.state.value, t.sure.until.value, t.count(), t.page.making.value]).toEqual(['capped', UNTIL, 1, 'idle']);
    for (const failure of ['conflict', 'status'] as const) {
      const u = setup(view());
      await u.press('renew');
      u.nav.handle('OK');
      await settle();
      u.asks[0]!.resolve(answer(failure));
      await settle();
      expect([u.sure.state.value, u.count()], failure).toEqual(['failed', 2]);
    }
  });

  it('left while it runs: opened again, it still runs; the new code shows once the page is back', async () => {
    const t = setup(view());
    await t.press('renew');
    t.nav.handle('OK');
    t.nav.handle('BACK');
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    await t.press('renew');
    t.nav.handle('OK');
    await settle();
    expect([t.sure.state.value, t.asks.length]).toEqual(['running', 1]);
    t.nav.handle('BACK');
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
  });
});

describe('a kept code that was replaced', () => {
  it('"Add this TV" says so, and the new one may be typed', async () => {
    const t = setup(view({ seats: 0 }));
    t.nav.top.focus('actions', licenceActions(t.shown.value, true).indexOf('add'));
    t.nav.handle('OK');
    await settle();
    t.shown.value = view({ seats: 0, household: false });
    t.asks[0]!.resolve(answer('replaced', { household: false }));
    await settle();
    expect([t.page.making.value, licenceActions(t.shown.value, true)]).toEqual(['replaced', ['make', 'join', 'check', 'close']]);
    expect(householdLine(en, t.shown.value, 'replaced')).toEqual({ text: 'This Lablo code was replaced by a new one. Type the new code.', tone: 'warn' });
  });
});

describe('the screen as drawn', () => {
  const draw = (act: SureAct, state: SureState, fields: { readonly view?: LicenceView | null; readonly until?: number | null } = {}, i18n = en) =>
    SureScreenView({ i18n, act, state, until: fields.until ?? null, view: fields.view === undefined ? OPEN : fields.view, button: () => idle });

  it('keeps the buttons by state', () => {
    expect((['asking', 'running', 'failed', 'late', 'capped'] as const).map((state) => sureActions(state).length)).toEqual([2, 2, 2, 1, 1]);
  });

  it('says what happens to the money and the licence, and the last whole day to ask', () => {
    const tree = draw('refund', 'asking');
    expect(said(tree, 'licence-sure-title')).toBe('Ask for your money back?');
    expect(said(tree, 'licence-sure-body')).toBe('We pay back what you paid, the way you paid it. Your licence then ends on every TV it covers.');
    // 15 days from 12 January at the same hour: the 26th is whole.
    expect(said(tree, 'licence-sure-note')).toBe('You can ask until Tuesday, January 26, 2027.');
    expect(said(tree, 'licence-sure-line')).toBeNull();
    expect(buttonsOf(tree)).toEqual([
      ['licence-sure-yes', 'Ask for it'],
      ['licence-sure-no', 'Keep my licence'],
    ]);
    // Its view moved on meanwhile: no day to name.
    expect(said(draw('refund', 'failed', { view: null }), 'licence-sure-note')).toBeNull();
    expect(said(draw('refund', 'running'), 'licence-sure-line')).toBe('Asking…');
    expect(buttonsOf(draw('refund', 'late'))).toEqual([['licence-sure-no', 'Close']]);
  });

  it('says what a new code costs, and the steps after it', () => {
    const tree = draw('renew', 'asking');
    expect(said(tree, 'licence-sure-title')).toBe('Make a new Lablo code?');
    expect(said(tree, 'licence-sure-body')).toContain('your licence stays there until support moves it');
    expect(said(tree, 'licence-sure-note')).toContain('proof of purchase');
    expect(buttonsOf(tree)).toEqual([
      ['licence-sure-yes', 'Make a new code'],
      ['licence-sure-no', 'Cancel'],
    ]);
    expect(said(draw('renew', 'capped', { until: UNTIL }), 'licence-sure-line')).toContain('Wednesday, January 27, 2027');
  });

  it('has its own words in every language, for each act and state', () => {
    for (const act of ['refund', 'renew'] as const)
      for (const state of ['running', 'failed', 'late', 'capped'] as const) {
        if ((act === 'refund' && state === 'capped') || (act === 'renew' && state === 'late')) continue;
        for (const part of ['licence-sure-title', 'licence-sure-body', 'licence-sure-note', 'licence-sure-line']) {
          const words = TAGS.map((tag) => said(draw(act, state, { until: UNTIL }, i18nOf(tag)), part));
          expect(new Set(words).size, `${act} ${state} ${part}: ${words.join(' | ')}`).toBe(4);
        }
      }
  });
});
