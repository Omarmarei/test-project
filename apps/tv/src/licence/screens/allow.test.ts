import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceLockReason, LicenceResult } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import { ENGLISH } from '../../i18n/english';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import type { AllowState } from './allow';
import { LICENCE_ALLOW_SCREEN, createAllow } from './allow';
import { AllowScreenView } from './AllowScreen';
import { createLicenceCheck, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView } from './LicencePage';
import { ALLOW_ACTIONS, LOCK_ACTIONS, createLockCard, lockActions } from './lock-card';
import { LockCardView } from './LockCard';

// RELAY step 96y (S6): "Allow this TV's ID" after "Not now", from the Licence page and the lock card.

const en = appI18n('en-US', { isolate: false });
const idle = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;

type Props = Record<string, unknown> & { children?: unknown };
function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  out.push(node as VNode);
  walk(((node as VNode).props as Props).children, out);
  return out;
}
const byId = (root: unknown, id: string): Props | undefined => walk(root).map((v) => v.props as Props).find((p) => p['data-testid'] === id || p.testId === id);
const buttons = (root: unknown): unknown[] => walk(root).map((v) => v.props as Props).filter((p) => typeof p.testId === 'string').map((p) => p.testId);

const view = (fields: Partial<LicenceView> = {}): LicenceView => ({ state: 'locked', ends: null, reason: 'no-trial', seats: 0, household: false, ahead: 0, canAllow: true, ...fields });
const answer = (failure: LicenceResult['failure'], canAllow?: true): LicenceResult => ({ status: { state: 'trial', ends: 9, reason: null, seats: 0, now: 0, changesAt: null }, token: 'fresh', failure, household: false, ...(canAllow ? { canAllow } : {}) });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup(options: { who?: boolean; view?: LicenceView | null; reason?: LicenceLockReason } = {}) {
  const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
  const asks: { ask: LicenceAsk | undefined; resolve: (r: LicenceResult | null) => void; reject: (e: unknown) => void }[] = [];
  const shown = signal<LicenceView | null>(options.view === undefined ? view() : options.view);
  const locked = signal<LicenceLockReason | null>(options.reason ?? 'no-trial');
  const licence = { view: shown, checkNow: (ask?: LicenceAsk) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ ask, resolve, reject })) };
  const allow = createAllow({ nav, licence });
  const check = createLicenceCheck(licence);
  const page = createLicencePage({ nav, licence, check, allow: () => allow.open() });
  const card = createLockCard({ nav, locked, view: shown, check, page: () => page.open(), allow: () => allow.open(), settings: () => undefined, connection: () => undefined, ...(options.who ? { who: () => undefined } : {}), rootBack: 'exit-dialog', leave: () => undefined });
  return { nav, asks, shown, locked, allow, page, card };
}

describe('"Allow this TV\'s ID" (step 96y)', () => {
  it('opens on "Allow" and asks nothing until OK; then one run with the ID, and it closes on the answer', async () => {
    const t = setup();
    t.allow.open();
    expect(t.nav.snapshot()).toMatchObject({ screen: LICENCE_ALLOW_SCREEN, zone: 'actions', index: 0 });
    expect(t.asks).toEqual([]);
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect(t.asks.map((a) => a.ask)).toEqual([{ allow: true }]);
    expect(t.allow.state.value).toBe('allowing');
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe('live');
    expect(t.allow.state.value).toBe('idle');
  });

  it('"Not now" and Back close it with nothing asked', () => {
    const t = setup();
    t.allow.open();
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe('live');
    t.allow.open();
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe('live');
    expect(t.asks).toEqual([]);
  });

  it('says why when it fails, stays open for another try, and forgets the line at the next opening', async () => {
    const cases: [LicenceResult | null | Error, AllowState][] = [
      [answer('network', true), 'failed'],
      [null, 'failed'],
      [new Error('worker'), 'failed'],
      [answer('refused', true), 'no-id'],
      // Refused for another reason (a code kept meanwhile): not the ID.
      [answer('refused'), 'failed'],
    ];
    for (const [result, state] of cases) {
      const t = setup();
      t.allow.open();
      t.nav.handle('OK');
      if (result instanceof Error) t.asks[0]!.reject(result);
      else t.asks[0]!.resolve(result);
      await settle();
      expect(t.allow.state.value).toBe(state);
      expect(t.nav.top.id).toBe(LICENCE_ALLOW_SCREEN);
      t.nav.handle('OK');
      expect(t.asks).toHaveLength(2);
      t.asks[1]!.resolve(null);
      await settle();
      t.nav.handle('BACK');
      t.allow.open();
      expect(t.allow.state.value).toBe('idle');
    }
  });

  it('closed while it runs: the answer closes no other screen', async () => {
    const t = setup();
    t.page.open();
    t.allow.open();
    t.nav.handle('OK');
    t.nav.handle('BACK');
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe('licence');
  });

  it('opened again while it runs: it still says so, and OK asks nothing more', async () => {
    const t = setup();
    t.allow.open();
    t.nav.handle('OK');
    t.nav.handle('BACK');
    t.allow.open();
    expect(t.allow.state.value).toBe('allowing');
    t.nav.handle('OK');
    expect(t.asks).toHaveLength(1);
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe('live');
  });

  it('draws the question, what the ID is for, and the line of each state', () => {
    const line = (state: AllowState) => byId(AllowScreenView({ i18n: en, state, button: () => idle }), 'licence-allow-line');
    const drawn = AllowScreenView({ i18n: en, state: 'idle', button: () => idle });
    expect(byId(drawn, 'licence-allow-title')!.children).toBe("Allow Lablo to use this TV's ID?");
    expect(byId(drawn, 'licence-allow-body')!.children).toContain("if this TV hasn't had one");
    expect(byId(drawn, 'licence-allow-id')!.children).toBe("Lablo makes a number from the TV's ID and sends that number, not the ID.");
    expect(buttons(drawn)).toEqual(['licence-allow-yes', 'licence-allow-no']);
    expect(line('idle')).toBeUndefined();
    expect(line('allowing')).toMatchObject({ 'data-tone': 'info', children: ENGLISH['licence.allowing'] });
    expect(line('failed')).toMatchObject({ 'data-tone': 'warn', children: ENGLISH['licence.allowFailed'] });
    expect(line('no-id')).toMatchObject({ 'data-tone': 'warn', children: ENGLISH['licence.allowNoId'] });
  });
});

describe('where it is offered (step 96y)', () => {
  it('on the Licence page after Buy while the TV may, with no "Make a Lablo code" then', () => {
    expect(licenceActions(view(), true, true, true)).toEqual(['buy', 'allow', 'join', 'check', 'close']);
    expect(licenceActions(view(), true, true)).toEqual(['buy', 'make', 'join', 'check', 'close']);
    for (const canAllow of [false, undefined]) expect(licenceActions(view({ canAllow }), true, true, true)).toEqual(['buy', 'make', 'join', 'check', 'close']);
    expect(licenceActions(null, true, true, true)).not.toContain('allow');
    expect(buttons(LicencePageView({ i18n: en, view: view(), check: 'idle', clock: 0, button: () => idle, household: true, buy: true, allow: true }))).toEqual(['licence-buy', 'licence-allow-open', 'licence-join', 'licence-check', 'licence-close']);
    const t = setup();
    t.page.open();
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_ALLOW_SCREEN);
  });

  it('on the lock card after Buy, with its line; not offline, not blocked, not on a kids viewer’s card', () => {
    expect(lockActions('no-trial', true, true)).toEqual(['buy', 'allow', 'have', 'check', 'settings']);
    expect(lockActions('unchecked', true, true)).not.toContain('allow');
    expect(lockActions('blocked', true, true)).not.toContain('allow');
    const t = setup();
    t.card.open();
    expect(t.card.allow.value).toBe(true);
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_ALLOW_SCREEN);
    expect(setup({ who: true }).card.allow.value).toBe(false);
    expect(setup({ view: view({ canAllow: undefined }) }).card.allow.value).toBe(false);
    const drawn = (reason: LicenceLockReason, allow: boolean) => LockCardView({ i18n: en, reason, check: 'idle', exit: false, allow, button: () => idle, exitButton: () => idle });
    expect(buttons(drawn('no-trial', true))).toEqual(['lock-buy', 'lock-allow', 'lock-have', 'lock-check', 'lock-settings']);
    expect(byId(drawn('no-trial', true), 'licence-lock-allow')!.children).toBe("To start a free trial, if this TV hasn't had one, choose Allow this TV's ID.");
    expect(byId(drawn('no-trial', false), 'licence-lock-allow')).toBeUndefined();
    // Past a pass ("Your free trial has ended"), the button without the line.
    expect(byId(drawn('over', true), 'licence-lock-allow')).toBeUndefined();
  });

  it('is on the card from the first paint of a start, before the first answer, for a TV kept as having no free trial', () => {
    const t = setup({ view: null });
    expect(t.card.allow.value).toBe(true);
    t.card.open();
    expect((t.nav.top.zone('actions') as { count: number }).count).toBe(ALLOW_ACTIONS.length);
    t.shown.value = view();
    expect([t.card.allow.value, t.nav.snapshot().index]).toEqual([true, 0]);
    // Another reason kept, or a kids viewer's card: not before the answer.
    expect(setup({ view: null, reason: 'over' }).card.allow.value).toBe(false);
    expect(setup({ view: null, who: true }).card.allow.value).toBe(false);
  });

  it('the card keeps the focus on its button when the action comes with the first answer, and gives Buy the focus when it goes', () => {
    // Past a pass: the reason kept can't say whether the ID may be allowed.
    const t = setup({ view: null, reason: 'over' });
    t.card.open();
    const count = (): unknown => (t.nav.top.zone('actions') as { count: number }).count;
    expect(count()).toBe(LOCK_ACTIONS.length);
    t.nav.handle('RIGHT');
    t.shown.value = view();
    expect(count()).toBe(ALLOW_ACTIONS.length);
    // Still "I already have a licence", one further on.
    expect(t.nav.snapshot().index).toBe(ALLOW_ACTIONS.indexOf('have'));
    t.nav.handle('LEFT');
    t.shown.value = view({ canAllow: undefined });
    expect([count(), t.nav.snapshot().index]).toEqual([LOCK_ACTIONS.length, 0]);
  });
});
