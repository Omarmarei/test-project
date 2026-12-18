import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceLockReason, LicenceResult } from '@lablo/data/client';
import type { RootBackPolicy } from '@lablo/platform-api';
import { LEGAL_CONTACT } from '@lablo/protocol/legal-common';
import { LICENCE_OFFLINE_DAYS } from '@lablo/protocol/rules';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import { AR } from '../../i18n/ar';
import { ENGLISH } from '../../i18n/english';
import { ES } from '../../i18n/es';
import { FR } from '../../i18n/fr';
import { LICENCE_LOCK_SCREEN } from '../licence-lock';
import type { LicenceView } from '../licence-schedule';
import { createLicenceCheck, createLicencePage } from './licence-page';
import { BLOCKED_ACTIONS, LICENCE_EXIT_SCREEN, LOCK_ACTIONS, OFFLINE_ACTIONS, createLockCard, lockActions } from './lock-card';
import { BLOCK_ANSWER_DAYS, blockedWriteLine } from './LicencePage';
import { LockCardView, lockLine, tvIdLine } from './LockCard';

// RELAY step 72c: licence.js's lock card. It says why Lablo is locked and what stays open, and
// offers Buy, "I already have a licence" (in 72c both open the Licence page), "Check now" (shared
// with the page) and Settings. Back is the platform's root Back.

const T0 = Date.UTC(2027, 1, 23, 9, 0, 0);
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const xa = appI18n('en-XA', { isolate: false });
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;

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
// An element's `data-testid`, or a component's `testId` (which the Button and the Dialog put on their element).
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id || propsOf(v)['testId'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};

const answer = (failure: LicenceResult['failure']): LicenceResult => ({ status: { state: 'locked', ends: null, reason: 'over', seats: 0, now: T0, changesAt: null }, token: failure === null ? 'fresh' : 'none', failure, household: false });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup(reason: LicenceLockReason | null = 'over', rootBack: RootBackPolicy = 'exit-dialog', connection = true) {
  const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
  const locked = signal<LicenceLockReason | null>(reason);
  const asks: Array<(r: LicenceResult | null) => void> = [];
  const licence = {
    view: signal<LicenceView | null>(null),
    checkNow: () => new Promise<LicenceResult | null>((resolve) => asks.push(resolve)),
  };
  const check = createLicenceCheck(licence);
  const page = createLicencePage({ nav, licence, check });
  const calls: string[] = [];
  const card = createLockCard({
    nav,
    locked,
    check,
    page: () => {
      calls.push('page');
      page.open();
    },
    settings: () => calls.push('settings'),
    ...(connection ? { connection: () => calls.push('connection') } : {}),
    rootBack,
    leave: () => calls.push('leave'),
  });
  return { nav, locked, asks, check, page, card, calls };
}

describe('the lock card’s state', () => {
  it('keeps its screens and its buttons by value', () => {
    expect(LICENCE_LOCK_SCREEN).toBe('licence-lock');
    expect(LICENCE_EXIT_SCREEN).toBe('licence-exit');
    expect(LOCK_ACTIONS).toEqual(['buy', 'have', 'check', 'settings']);
  });

  it('opens over the live list on Buy when the trial or pass ended, its four buttons in a row', () => {
    const { nav, card } = setup('over');
    card.open();
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', zone: 'actions', index: 0, depth: 2 });
    expect(nav.top.zone('actions')).toMatchObject({ kind: 'list', id: 'actions', axis: 'horizontal', count: 4 });
    expect(card.reason.value).toBe('over');
  });

  it('an offline card (step 96k3, T4): "Check now" first and focused, "Check the connection" next, Buy last', () => {
    expect(OFFLINE_ACTIONS).toEqual(['check', 'connection', 'have', 'settings', 'buy']);
    expect(lockActions('unchecked', true)).toEqual(OFFLINE_ACTIONS);
    // No connection check to open: no such button, the rest in the same order.
    expect(lockActions('unchecked', false)).toEqual(['check', 'have', 'settings', 'buy']);
    expect(lockActions('over', true)).toEqual(LOCK_ACTIONS);
    expect(lockActions('no-trial', true)).toEqual(LOCK_ACTIONS);
    expect(lockActions(null, true)).toEqual(LOCK_ACTIONS);
    const { nav, card, calls } = setup('unchecked');
    expect(card.connection).toBe(true);
    card.open();
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', zone: 'actions', index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ count: 5 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['connection']);
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['connection', 'page']);
    // Back from the page: the card, still on "I already have a licence".
    nav.pop();
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', index: 2 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['connection', 'page', 'settings']);
    nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ index: 4 });
    nav.handle('OK');
    expect(calls).toEqual(['connection', 'page', 'settings', 'page']);
  });

  it('an offline card with no connection check to open has no such button: the second is "I already have a licence"', () => {
    const { nav, card, calls } = setup('unchecked', 'exit-dialog', false);
    expect(card.connection).toBe(false);
    card.open();
    expect(nav.snapshot()).toMatchObject({ index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ count: 4 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['page']);
  });

  it('a check that answers while the offline card is open changes its buttons, the focus staying on "Check now"', () => {
    const { nav, card, locked, calls } = setup('unchecked');
    card.open();
    // The check reached the server: the trial is over. Four buttons, "Check now" third.
    locked.value = 'over';
    expect(nav.top.zone('actions')).toMatchObject({ count: 4 });
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', index: 2 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['settings']);
    // Offline again (the next check failed for too long): five, "Check now" first.
    locked.value = 'unchecked';
    expect(nav.top.zone('actions')).toMatchObject({ count: 5 });
    expect(nav.snapshot()).toMatchObject({ index: 0 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['settings', 'connection']);
  });

  it('opens on Buy for a TV with no free trial (step 78x1b)', () => {
    const { nav, card } = setup('no-trial');
    card.open();
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', zone: 'actions', index: 0 });
    expect(card.reason.value).toBe('no-trial');
  });

  it('a blocked TV’s card (step 94c4): "Check now" and Settings only, opening on "Check now"', () => {
    expect(BLOCKED_ACTIONS).toEqual(['check', 'settings']);
    expect(lockActions('blocked', true)).toEqual(['check', 'settings']);
    expect(lockActions('blocked', false)).toEqual(['check', 'settings']);
    expect(lockActions('over', false)).toEqual(LOCK_ACTIONS);
    const { nav, card, asks, calls } = setup('blocked');
    card.open();
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', zone: 'actions', index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ count: 2 });
    nav.handle('OK');
    expect(asks).toHaveLength(1);
    nav.handle('RIGHT');
    nav.handle('OK');
    // The second button is Settings, never "I already have a licence" (the page).
    expect(calls).toEqual(['settings']);
    nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ index: 1 });
  });

  it('a reason that turns blocked while the card is open drops Buy and "I already have a licence", and comes back with them', () => {
    const { nav, card, locked, calls } = setup('over');
    card.open();
    nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ index: 1 });
    locked.value = 'blocked';
    expect(nav.top.zone('actions')).toMatchObject({ count: 2 });
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', index: 0 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['settings']);
    // Unblocked, and the trial ended meanwhile: the four buttons again, on "Check now".
    locked.value = 'over';
    expect(nav.top.zone('actions')).toMatchObject({ count: 4 });
    expect(nav.snapshot()).toMatchObject({ index: 2 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['settings', 'settings']);
  });

  it('Buy and "I already have a licence" open the Licence page (72c; then 74a’s and 73b’s screens); Back returns to the card', () => {
    const { nav, card, calls } = setup();
    card.open();
    nav.handle('OK');
    expect(calls).toEqual(['page']);
    expect(nav.top.id).toBe('licence');
    nav.handle('BACK');
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', index: 0 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['page', 'page']);
    expect(nav.top.id).toBe('licence');
  });

  it('"I already have a licence" opens the link screen when it has one (step 73b2a); Buy still opens the page', () => {
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const licence = { view: signal<LicenceView | null>(null), checkNow: () => new Promise<LicenceResult | null>(() => undefined) };
    const check = createLicenceCheck(licence);
    const calls: string[] = [];
    const card = createLockCard({ nav, locked: signal<LicenceLockReason | null>('over'), check, page: () => calls.push('page'), have: () => calls.push('have'), settings: () => calls.push('settings'), rootBack: 'exit-dialog', leave: () => undefined });
    card.open();
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['have']);
    nav.handle('LEFT');
    nav.handle('OK');
    expect(calls).toEqual(['have', 'page']);
  });

  it('Buy opens the Buy screen when it has one (step 74a3); "I already have a licence" stays the link screen', () => {
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const licence = { view: signal<LicenceView | null>(null), checkNow: () => new Promise<LicenceResult | null>(() => undefined) };
    const check = createLicenceCheck(licence);
    const calls: string[] = [];
    const card = createLockCard({ nav, locked: signal<LicenceLockReason | null>('over'), check, page: () => calls.push('page'), buy: () => calls.push('buy'), have: () => calls.push('have'), settings: () => calls.push('settings'), rootBack: 'exit-dialog', leave: () => undefined });
    card.open();
    nav.handle('OK');
    expect(calls).toEqual(['buy']);
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['buy', 'have']);
  });

  it('"Settings" opens Settings', () => {
    const { nav, card, calls } = setup();
    card.open();
    nav.handle('RIGHT');
    nav.handle('RIGHT');
    nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ index: 3 });
    nav.handle('OK');
    expect(calls).toEqual(['settings']);
    expect(card.who).toBe(false);
  });

  it('has "Who’s watching?" in place of Settings for a kids viewer (step 81e2): it starts the picker, never Settings', () => {
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const check = createLicenceCheck({ view: signal<LicenceView | null>(null), checkNow: () => Promise.resolve(null) });
    const calls: string[] = [];
    const card = createLockCard({ nav, locked: signal<LicenceLockReason | null>('over'), check, page: () => calls.push('page'), settings: () => calls.push('settings'), who: () => calls.push('who'), rootBack: 'exit-dialog', leave: () => undefined });
    expect(card.who).toBe(true);
    card.open();
    for (const key of ['RIGHT', 'RIGHT', 'RIGHT', 'OK'] as const) nav.handle(key);
    expect(calls).toEqual(['who']);
  });

  it('"Check now": "Checking…", then its answer; the page shows the same check', async () => {
    const { nav, card, asks, page } = setup('unchecked');
    card.open();
    nav.handle('OK');
    expect(card.check.value).toBe('checking');
    nav.handle('OK');
    expect(asks).toHaveLength(1);
    asks[0]!(answer('network'));
    await settle();
    expect(card.check.value).toBe('failed');
    expect(page.check.value).toBe('failed');
    nav.handle('OK');
    asks[1]!(answer(null));
    await settle();
    expect(card.check.value).toBe('checked');
  });

  it('opens again with no check’s line, or "Checking…" while one runs', async () => {
    const { nav, card, asks } = setup('unchecked');
    card.open();
    nav.handle('OK');
    asks[0]!(answer(null));
    await settle();
    nav.pop();
    card.open();
    expect(card.check.value).toBe('idle');
    nav.handle('OK');
    nav.pop();
    card.open();
    expect(card.check.value).toBe('checking');
  });

  it('Back asks "Exit Lablo?" over the card where the platform’s root Back does (Tizen, the browser): Stay keeps it, Exit leaves', () => {
    const { nav, card, calls } = setup('over', 'exit-dialog');
    card.open();
    nav.handle('BACK');
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-exit', zone: 'buttons', index: 0 });
    expect(nav.top.zone('buttons')).toMatchObject({ kind: 'list', axis: 'horizontal', count: 2 });
    nav.handle('OK');
    expect(nav.top.id).toBe('licence-lock');
    expect(calls).toEqual([]);
    nav.handle('BACK');
    nav.handle('BACK');
    expect(nav.top.id).toBe('licence-lock');
    nav.handle('BACK');
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(calls).toEqual(['leave']);
    // (The browser can't close its tab: the dialog closes either way.)
    expect(nav.top.id).toBe('licence-lock');
  });

  it('Back leaves at once where the platform’s root Back does (webOS)', () => {
    const { nav, card, calls } = setup('over', 'platform-back');
    card.open();
    nav.handle('BACK');
    expect(calls).toEqual(['leave']);
    expect(nav.top.id).toBe('licence-lock');
  });

  it('takes the colour and Guide keys: nothing opens under it', () => {
    const { nav, card, calls } = setup();
    card.open();
    for (const key of ['GUIDE', 'GREEN', 'BLUE', 'RED'] as const) nav.handle(key);
    expect(nav.snapshot()).toMatchObject({ screen: 'licence-lock', index: 0, depth: 2 });
    expect(calls).toEqual([]);
  });
});

describe('the lock card’s words', () => {
  it('says why it is locked, in English and Arabic', () => {
    expect(lockLine(en, 'over')).toBe(ENGLISH['lock.over']);
    expect(lockLine(en, 'unchecked')).toBe(ENGLISH['licence.unchecked']);
    expect(lockLine(ar, 'over')).toBe(AR['lock.over']);
    expect(lockLine(ar, 'unchecked')).toBe(AR['licence.unchecked']);
    // A licence past its 60 days without our server, on a TV with no internet; only `unchecked` has it.
    expect(lockLine(en, 'unchecked', true)).toBe(ENGLISH['licence.overdue']);
    expect(lockLine(ar, 'unchecked', true)).toBe(AR['licence.overdue']);
    expect(lockLine(en, 'over', true)).toBe(ENGLISH['lock.over']);
    const days = new RegExp(`(^|\\D)${LICENCE_OFFLINE_DAYS}(\\D|$)`);
    for (const catalog of [ENGLISH, AR, FR, ES]) for (const key of ['licence.overdue', 'licence.buyPromise'] as const) expect(catalog[key], key).toMatch(days);
    // A TV with no free trial (step 78x1b): why, then Buy.
    expect(lockLine(en, 'no-trial')).toBe(ENGLISH['lock.noTrial']);
    expect(lockLine(ar, 'no-trial')).toBe(AR['lock.noTrial']);
    expect(ENGLISH['lock.noTrial']).toBe("You chose not to use this TV's ID at setup, so it has no free trial. Buy a licence to watch, or add this TV to a licence you have.");
    // Known only from the last start's hint, before the worker answers: the reason it kept.
    expect(lockLine(en, null)).toBe(ENGLISH['lock.over']);
  });

  it('words its buttons and what stays open (Arabic with no Latin letters)', () => {
    expect([ENGLISH['lock.buy'], ENGLISH['lock.have'], ENGLISH['lock.open']]).toEqual(['Buy', 'I already have a licence', 'Settings, Check the connection, Help and your backup stay open.']);
    // Decision 20 (step 90b3): a TV locked `over` is always past its own free trial.
    expect(ENGLISH['lock.over']).toBe('Your free trial has ended. Buy a licence to keep watching, or add this TV to a licence you have.');
    // The offline card (step 96k3); "Check the connection" in Settings' words.
    expect([ENGLISH['lock.offlineTitle'], ENGLISH['lock.stillOffline'], ENGLISH['lock.connection']]).toEqual(['Lablo needs the internet', "Lablo still can't reach the internet. Choose Check the connection to find out why.", 'Check the connection']);
    for (const [key, words] of [['lock.connection', 'settings.connection']] as const) {
      expect(AR[key], key).toBe(AR[words]);
      expect(ENGLISH[key], key).toBe(ENGLISH[words]);
    }
    for (const key of ['lock.buy', 'lock.have', 'lock.open', 'lock.over', 'lock.noTrial', 'licence.noTrial', 'licence.oneElsewhere', 'licence.onesElsewhere', 'licence.upgradeHere', 'lock.blockedTitle', 'licence.blocked', 'settings.tvId', 'lock.offlineTitle', 'lock.stillOffline', 'lock.connection'] as const) expect(AR[key], key).not.toMatch(/[A-Za-z]/);
    expect(AR['licence.tvIdLine'].replace('{id}', '')).not.toMatch(/[A-Za-z]/);
  });

  it('says a blocked TV is blocked, and how to reach support with its ID (step 94c4)', () => {
    expect(lockLine(en, 'blocked')).toBe(ENGLISH['licence.blocked']);
    expect(lockLine(ar, 'blocked')).toBe(AR['licence.blocked']);
    expect(ENGLISH['lock.blockedTitle']).toBe('This TV is blocked');
    expect(ENGLISH['licence.blocked']).toBe('Lablo has blocked this TV.');
    expect(tvIdLine(en, '7KQ-2MD-X9F')).toBe("This TV's number: 7KQ-2MD-X9F");
    expect(tvIdLine(en, undefined)).toBeNull();
    // The app isolates the ID: Arabic draws it left to right inside the sentence.
    const isolated = appI18n('ar-SA');
    const line = tvIdLine(isolated, '7KQ-2MD-X9F')!;
    expect(line).toContain('7KQ-2MD-X9F');
    expect(line).not.toBe(tvIdLine(ar, '7KQ-2MD-X9F'));
  });

  it('says the reason for a block, where to write and that we answer within 5 working days (legal Task 13, terms 19.2, 19.5, 19.6)', () => {
    const keys = { order: 'licence.blockedOrder', notice: 'licence.blockedNotice', security: 'licence.blockedSecurity', misuse: 'licence.blockedMisuse' } as const;
    for (const [why, key] of Object.entries(keys) as [keyof typeof keys, (typeof keys)[keyof typeof keys]][]) {
      expect(lockLine(en, 'blocked', false, why), why).toBe(ENGLISH[key]);
      expect(lockLine(ar, 'blocked', false, why), why).toBe(AR[key]);
      // Each catalog words each reason apart, and none is the plain "blocked".
      for (const catalog of [ENGLISH, AR, FR, ES]) expect(catalog[key], key).not.toBe(catalog['licence.blocked']);
      expect(AR[key], key).not.toMatch(/[A-Za-z]/);
    }
    // A reason only says why a blocked TV is blocked.
    expect(lockLine(en, 'over', false, 'order')).toBe(ENGLISH['lock.over']);
    expect(ENGLISH['licence.blockedOrder']).toBe('Lablo has blocked this TV because an official order or a law obliges us to.');
    expect(blockedWriteLine(en)).toBe("If you think this is a mistake, write to info@lablo.net with this TV's number. We answer within 5 working days.");
    for (const catalog of [ENGLISH, AR, FR, ES]) expect(catalog['licence.blockedWrite']).toMatch(/\{email\}.*\{days\}/);
    expect(blockedWriteLine(ar)).toContain(LEGAL_CONTACT);
    expect(AR['licence.blockedWrite'].replace('{email}', '').replace('{days}', '')).not.toMatch(/[A-Za-z]/);
    expect(BLOCK_ANSWER_DAYS).toBe(5);
  });

  it('says a used TV had its trial before (`before`, terms 12.5), only on a card locked `over`', () => {
    expect(lockLine(en, 'over', false, undefined, true)).toBe(ENGLISH['lock.trialBefore']);
    expect(lockLine(ar, 'over', false, undefined, true)).toBe(AR['lock.trialBefore']);
    expect(ENGLISH['lock.trialBefore']).toBe('This TV had its free trial before, perhaps with an earlier owner. Buy a licence to watch, or add this TV to a licence you have.');
    for (const reason of ['unchecked', 'no-trial', 'blocked', null] as const) expect(lockLine(en, reason, false, undefined, true), String(reason)).not.toBe(ENGLISH['lock.trialBefore']);
    for (const catalog of [ENGLISH, AR, FR, ES]) {
      expect(catalog['lock.trialBefore']).not.toBe(catalog['lock.over']);
      expect(catalog['licence.trialBefore']).not.toBe(catalog['licence.over']);
    }
    expect(AR['lock.trialBefore']).not.toMatch(/[A-Za-z]/);
    const v = LockCardView({ i18n: en, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, before: true });
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(ENGLISH['lock.trialBefore']);
  });
});

describe('the lock card as drawn', () => {
  it('draws the title, the reason, what stays open and the four buttons; no check’s line before a check', () => {
    const v = LockCardView({ i18n: en, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle });
    expect(propsOf(byTestId(v, 'licence-lock')[0])['data-reason']).toBe('over');
    expect(textOf(byTestId(v, 'licence-lock-title'))).toBe('Lablo is locked');
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(ENGLISH['lock.over']);
    expect(textOf(byTestId(v, 'licence-lock-open'))).toBe(ENGLISH['lock.open']);
    expect(byTestId(v, 'licence-lock-check-line')).toHaveLength(0);
    expect(['lock-buy', 'lock-have', 'lock-check', 'lock-settings'].map((id) => propsOf(byTestId(v, id)[0])['label'])).toEqual(['Buy', 'I already have a licence', 'Check now', 'Settings']);
    expect(propsOf(byTestId(v, 'lock-buy')[0])['variant']).toBe('primary');
    expect(byTestId(v, 'exit-dialog')).toHaveLength(0);
    expect(byTestId(v, 'lock-who')).toHaveLength(0);
    expect(byTestId(v, 'licence-lock-elsewhere')).toHaveLength(0);
  });

  it('draws that the code’s One covers another TV under the reason (step 90b3), from the card’s view on the live screen', () => {
    const v = LockCardView({ i18n: ar, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, elsewhere: AR['licence.oneElsewhere'] });
    expect(textOf(byTestId(v, 'licence-lock-elsewhere'))).toBe(AR['licence.oneElsewhere']);
    const order = walk(v)
      .map((one) => propsOf(one)['data-testid'])
      .filter((id) => id === 'licence-lock-line' || id === 'licence-lock-elsewhere' || id === 'licence-lock-upgrade' || id === 'licence-lock-open');
    expect(order).toEqual(['licence-lock-line', 'licence-lock-elsewhere', 'licence-lock-upgrade', 'licence-lock-open']);
    expect(textOf(byTestId(v, 'licence-lock-upgrade'))).toBe(AR['licence.upgradeHere']);
  });

  it('on a code holding a One, "Buy" says "Upgrade to Home" and the card says how to watch here (step 96m3, T7)', () => {
    const v = LockCardView({ i18n: en, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, elsewhere: ENGLISH['licence.oneElsewhere'], upgrade: true });
    expect(textOf(byTestId(v, 'licence-lock-upgrade'))).toBe('Upgrade to Home to watch on this TV too.');
    expect(propsOf(byTestId(v, 'lock-buy')[0])['label']).toBe('Upgrade to Home');
    expect(propsOf(byTestId(v, 'lock-buy')[0])['variant']).toBe('primary');
    // Offline, "Buy" is last and still says it.
    const offline = LockCardView({ i18n: ar, reason: 'unchecked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, connection: true, elsewhere: AR['licence.oneElsewhere'], upgrade: true });
    expect(propsOf(byTestId(offline, 'lock-buy')[0])['label']).toBe(AR['licence.upgrade']);
    // No code holding a One: "Buy", and no line.
    const plain = LockCardView({ i18n: en, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle });
    expect([propsOf(byTestId(plain, 'lock-buy')[0])['label'], byTestId(plain, 'licence-lock-upgrade').length]).toEqual(['Buy', 0]);
    // Blocked: neither line, and no "Buy" to rename.
    const blocked = LockCardView({ i18n: en, reason: 'blocked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, elsewhere: ENGLISH['licence.oneElsewhere'], upgrade: true });
    expect([byTestId(blocked, 'licence-lock-upgrade').length, byTestId(blocked, 'lock-buy').length]).toEqual([0, 0]);
  });

  it('draws a kids viewer’s card (step 81e2): "Who’s watching?" last, no Settings and no "what stays open" line', () => {
    for (const i18n of [en, ar]) {
      const v = LockCardView({ i18n, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, who: true });
      expect(propsOf(byTestId(v, 'lock-who')[0])['label']).toBe(i18n.t('viewers.switch'));
      expect(byTestId(v, 'lock-settings')).toHaveLength(0);
      expect(byTestId(v, 'licence-lock-open')).toHaveLength(0);
      expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(i18n.t('lock.over'));
    }
    expect(en.t('viewers.switch')).toBe(ENGLISH['viewers.switch']);
    expect(ar.t('viewers.switch')).toBe(AR['viewers.switch']);
  });

  it('draws a TV with no free trial’s line (step 78x1b), its reason on the card', () => {
    const v = LockCardView({ i18n: ar, reason: 'no-trial', check: 'idle', exit: false, button: () => idle, exitButton: () => idle });
    expect(propsOf(byTestId(v, 'licence-lock')[0])['data-reason']).toBe('no-trial');
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(AR['lock.noTrial']);
  });

  it('draws the check’s line, warned when it failed, and "Exit Lablo?" over the card', () => {
    const v = LockCardView({ i18n: ar, reason: 'unchecked', check: 'failed', exit: true, button: () => idle, exitButton: () => idle });
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(AR['licence.unchecked']);
    const line = byTestId(v, 'licence-lock-check-line')[0];
    expect(textOf(line)).toBe(AR['licence.checkFailed']);
    expect(propsOf(line)['data-tone']).toBe('warn');
    expect(propsOf(byTestId(v, 'exit-dialog')[0])['title']).toBe(AR['exit.title']);
    expect(['exit-stay', 'exit-leave'].map((id) => propsOf(byTestId(v, id)[0])['label'])).toEqual([AR['exit.stay'], AR['exit.confirm']]);
    // With "Check the connection" on the card (step 96k3): the failed check says to choose it.
    const offline = LockCardView({ i18n: ar, reason: 'unchecked', check: 'failed', exit: false, button: () => idle, exitButton: () => idle, connection: true });
    const still = byTestId(offline, 'licence-lock-check-line')[0];
    expect(textOf(still)).toBe(AR['lock.stillOffline']);
    expect(propsOf(still)['data-tone']).toBe('warn');
    // Another reason's failed check keeps the page's line.
    const over = LockCardView({ i18n: en, reason: 'over', check: 'failed', exit: false, button: () => idle, exitButton: () => idle, connection: true });
    expect(textOf(byTestId(over, 'licence-lock-check-line'))).toBe(ENGLISH['licence.checkFailed']);
  });

  it('draws an offline card (step 96k3, T4): "Lablo needs the internet", "Check now" teal and first, "Check the connection", Buy last and plain', () => {
    const v = LockCardView({ i18n: en, reason: 'unchecked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, connection: true });
    expect(propsOf(byTestId(v, 'licence-lock')[0])['data-reason']).toBe('unchecked');
    expect(textOf(byTestId(v, 'licence-lock-title'))).toBe('Lablo needs the internet');
    // The reason's line still serves the Licence page too.
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(ENGLISH['licence.unchecked']);
    const buttons = walk(v).filter((one) => typeof propsOf(one)['testId'] === 'string' && String(propsOf(one)['testId']).indexOf('lock-') === 0);
    expect(buttons.map((one) => propsOf(one)['testId'])).toEqual(['lock-check', 'lock-connection', 'lock-have', 'lock-settings', 'lock-buy']);
    expect(buttons.map((one) => propsOf(one)['label'])).toEqual(['Check now', 'Check the connection', 'I already have a licence', 'Settings', 'Buy']);
    expect(propsOf(byTestId(v, 'lock-check')[0])['variant']).toBe('primary');
    expect(propsOf(byTestId(v, 'lock-buy')[0])['variant']).toBeUndefined();
    // A kids viewer's: "Who's watching?" in Settings' place; Arabic words.
    const kids = LockCardView({ i18n: ar, reason: 'unchecked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, connection: true, who: true });
    const kidsButtons = walk(kids).filter((one) => typeof propsOf(one)['testId'] === 'string' && String(propsOf(one)['testId']).indexOf('lock-') === 0);
    expect(kidsButtons.map((one) => propsOf(one)['testId'])).toEqual(['lock-check', 'lock-connection', 'lock-have', 'lock-who', 'lock-buy']);
    expect(textOf(byTestId(kids, 'licence-lock-title'))).toBe(AR['lock.offlineTitle']);
    expect(propsOf(byTestId(kids, 'lock-connection')[0])['label']).toBe(AR['lock.connection']);
    // No connection check to open: four buttons.
    const paid = LockCardView({ i18n: en, reason: 'unchecked', overdue: true, check: 'idle', exit: false, button: () => idle, exitButton: () => idle, connection: true });
    expect(textOf(byTestId(paid, 'licence-lock-line'))).toBe(ENGLISH['licence.overdue']);
    expect(textOf(byTestId(paid, 'licence-lock-title'))).toBe('Lablo needs the internet');
    const plain = LockCardView({ i18n: en, reason: 'unchecked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle });
    expect(byTestId(plain, 'lock-connection')).toHaveLength(0);
    expect(textOf(byTestId(plain, 'licence-lock-title'))).toBe('Lablo needs the internet');
  });

  it('draws a blocked TV’s card (step 94c4): its title, why, the TV ID, then "Check now" and Settings; no Buy, no join, no "One elsewhere"', () => {
    const v = LockCardView({ i18n: en, reason: 'blocked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, elsewhere: ENGLISH['licence.oneElsewhere'], tvId: '7KQ-2MD-X9F' });
    expect(propsOf(byTestId(v, 'licence-lock')[0])['data-reason']).toBe('blocked');
    expect(textOf(byTestId(v, 'licence-lock-title'))).toBe('This TV is blocked');
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(ENGLISH['licence.blocked']);
    expect(textOf(byTestId(v, 'licence-lock-tv-id'))).toBe("This TV's number: 7KQ-2MD-X9F");
    expect(byTestId(v, 'licence-lock-elsewhere')).toHaveLength(0);
    expect(byTestId(v, 'lock-buy')).toHaveLength(0);
    expect(byTestId(v, 'lock-have')).toHaveLength(0);
    expect(['lock-check', 'lock-settings'].map((id) => propsOf(byTestId(v, id)[0])['label'])).toEqual(['Check now', 'Settings']);
    expect(propsOf(byTestId(v, 'lock-check')[0])['variant']).toBe('primary');
    // A kids viewer's: "Who's watching?" second; a card that isn't blocked shows no ID.
    const kids = LockCardView({ i18n: ar, reason: 'blocked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, who: true, tvId: '7KQ-2MD-X9F' });
    expect(propsOf(byTestId(kids, 'lock-who')[0])['label']).toBe(AR['viewers.switch']);
    expect(textOf(byTestId(kids, 'licence-lock-title'))).toBe(AR['lock.blockedTitle']);
    const over = LockCardView({ i18n: en, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, tvId: '7KQ-2MD-X9F' });
    expect(byTestId(over, 'licence-lock-tv-id')).toHaveLength(0);
    // No keys yet: no ID line.
    const none = LockCardView({ i18n: en, reason: 'blocked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle });
    expect(byTestId(none, 'licence-lock-tv-id')).toHaveLength(0);
  });

  it('draws the block’s reason, then where to write, then the TV ID (legal Task 13); no such line on another card', () => {
    const v = LockCardView({ i18n: en, reason: 'blocked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, tvId: '7KQ-2MD-X9F', why: 'notice' });
    expect(textOf(byTestId(v, 'licence-lock-line'))).toBe(ENGLISH['licence.blockedNotice']);
    expect(textOf(byTestId(v, 'licence-lock-write'))).toBe(blockedWriteLine(en));
    const order = walk(v)
      .map((one) => propsOf(one)['data-testid'])
      .filter((id) => id === 'licence-lock-line' || id === 'licence-lock-write' || id === 'licence-lock-tv-id');
    expect(order).toEqual(['licence-lock-line', 'licence-lock-write', 'licence-lock-tv-id']);
    // Without a reason: the plain line, and the same place to write.
    const plain = LockCardView({ i18n: en, reason: 'blocked', check: 'idle', exit: false, button: () => idle, exitButton: () => idle });
    expect(textOf(byTestId(plain, 'licence-lock-line'))).toBe(ENGLISH['licence.blocked']);
    expect(byTestId(plain, 'licence-lock-write')).toHaveLength(1);
    const over = LockCardView({ i18n: en, reason: 'over', check: 'idle', exit: false, button: () => idle, exitButton: () => idle, why: 'notice' });
    expect(textOf(byTestId(over, 'licence-lock-line'))).toBe(ENGLISH['lock.over']);
    expect(byTestId(over, 'licence-lock-write')).toHaveLength(0);
  });

  it('pseudo-localizes in en-XA', () => {
    const v = LockCardView({ i18n: xa, reason: 'over', check: 'checking', exit: false, button: () => idle, exitButton: () => idle });
    expect(textOf(byTestId(v, 'licence-lock-title'))).not.toBe('Lablo is locked');
    expect(textOf(byTestId(v, 'licence-lock-check-line'))).not.toBe(ENGLISH['licence.checking']);
    expect(propsOf(byTestId(v, 'licence-lock-check-line')[0])['data-tone']).toBe('info');
  });
});
