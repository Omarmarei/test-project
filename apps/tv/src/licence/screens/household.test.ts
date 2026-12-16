import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import type { LicenceCreate, LicenceView } from '../licence-schedule';
import { CodeScreenView } from './CodeScreen';
import type { HouseholdHost } from './household';
import { HOUSEHOLD_LABEL_MAX, LICENCE_CODE_SCREEN, householdActions, householdLine, seatLabel } from './household';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView } from './LicencePage';

// RELAY step 73a: the Lablo code on licence.js's Licence page: made, shown once, then behind the PIN.

const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const CODE = '7ABCDEFGHJKMNPQRSTVWXYZ012';
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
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
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};
const buttonsOf = (tree: unknown) => walk(tree).filter((v) => typeof propsOf(v)['testId'] === 'string').map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'trial', ends: T0 + 40 * 86_400_000, reason: null, seats: 0, household: false, ahead: 0, ...fields };
}
const answer = (failure: LicenceResult['failure'], seats = 1): LicenceResult => ({ status: { state: 'trial', ends: null, reason: null, seats, now: T0, changesAt: null }, token: failure === null ? 'fresh' : 'none', failure, household: true });

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function setup(initial: LicenceView | null = view(), options: { pin?: boolean; code?: string | null; info?: { platform: 'tizen' | 'webos' | 'browser'; model: string }; sync?: boolean } = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const shown = signal<LicenceView | null>(initial);
  const asks: Array<{ create: LicenceCreate | undefined; resolve: (r: LicenceResult | null) => void; reject: (e: unknown) => void }> = [];
  const pads: Array<() => void> = [];
  const reads = { code: 0, pin: 0, pulls: 0 };
  let code = options.code === undefined ? CODE : options.code;
  const host: HouseholdHost = {
    code: () => {
      reads.code++;
      return Promise.resolve(code);
    },
    info: () => Promise.resolve(options.info ?? { platform: 'webos', model: 'OLED55A1PVA' }),
    hasPin: () => {
      reads.pin++;
      return Promise.resolve(options.pin === true);
    },
    ask: (done) => {
      pads.push(done);
      nav.push({ id: 'pin', zones: [{ kind: 'list', id: 'pad', axis: 'horizontal', count: 12 }] });
    },
    seats: () => Promise.resolve({ ok: true, seats: [] }),
    remove: () => Promise.resolve({ ok: true, seats: [] }),
    // Main's sync schedule (step 80g: a pull on joining), when asked for.
    ...(options.sync === true ? { sync: { last: signal(null), at: signal(0), idle: () => true, keep: () => undefined, pull: () => void (reads.pulls += 1) } } : {}),
  };
  const licence = {
    view: shown,
    checkNow: (create?: LicenceCreate) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ create, resolve, reject })),
  };
  const page = createLicencePage({ nav, licence, household: host });
  return {
    nav,
    shown,
    asks,
    pads,
    reads,
    page,
    setCode: (next: string | null) => {
      code = next;
    },
    /** The PIN typed right: the pad closes, then the page goes on. */
    rightPin: () => {
      nav.pop();
      pads.shift()!();
    },
  };
}

describe('the household’s button and label', () => {
  it('keeps the code screen’s id and the label’s length by value', () => {
    expect(LICENCE_CODE_SCREEN).toBe('licence-code');
    expect(HOUSEHOLD_LABEL_MAX).toBe(40);
  });

  it('offers to make or type a code with no seat (to add this TV with a kept one), to show it and the TVs with a seat and a code kept, and to type it with a seat and none (step 73b1)', () => {
    expect(householdActions(null)).toEqual([]);
    expect(householdActions(view())).toEqual(['make', 'join']);
    // A code kept with no seat (a create that failed, a restored code, this TV removed): "Add this TV" seats the TV with it.
    expect(householdActions(view({ household: true }))).toEqual(['add', 'join']);
    expect(householdActions(view({ seats: 2, household: true }))).toEqual(['show', 'tvs']);
    expect(householdActions(view({ seats: 2 }))).toEqual(['join']);
    for (const state of ['licensed', 'locked', 'exempt'] as const) expect(householdActions(view({ state }))).toEqual(['make', 'join']);
  });

  it('puts the buttons before "Check now" and "Close" (step 96k2)', () => {
    expect(licenceActions(view(), true)).toEqual(['make', 'join', 'check', 'close']);
    expect(licenceActions(view({ household: true }), true)).toEqual(['add', 'join', 'check', 'close']);
    expect(licenceActions(view({ seats: 1, household: true }), true)).toEqual(['show', 'tvs', 'check', 'close']);
    expect(licenceActions(view({ seats: 1 }), true)).toEqual(['join', 'check', 'close']);
    expect(licenceActions(null, true)).toEqual(['check', 'close']);
    // Without a household host (a page made without one): the two buttons.
    expect(licenceActions(view(), false)).toEqual(['check', 'close']);
  });

  it('labels this TV by its brand and model, at most 40 characters', () => {
    expect(seatLabel({ platform: 'webos', model: 'OLED55A1PVA' })).toBe('LG OLED55A1PVA');
    expect(seatLabel({ platform: 'tizen', model: 'UA32T5300AUXEG' })).toBe('Samsung UA32T5300AUXEG');
    expect(seatLabel({ platform: 'browser', model: 'Desktop browser' })).toBe('Desktop browser');
    expect(seatLabel({ platform: 'tizen', model: '' })).toBe('Samsung');
    expect(seatLabel({ platform: 'browser', model: '' })).toBe('TV');
    expect(seatLabel({ platform: 'webos', model: 'M'.repeat(60) })).toBe('LG ' + 'M'.repeat(37));
    expect(seatLabel({ platform: 'webos', model: 'M'.repeat(60) })).toHaveLength(HOUSEHOLD_LABEL_MAX);
  });
});

describe('"Make a Lablo code"', () => {
  it('makes the household with this TV’s label, then shows the code at once, with no PIN asked', async () => {
    const t = setup(view(), { pin: true });
    t.page.open();
    expect(t.nav.top.zone('actions')).toMatchObject({ count: 4 });
    // (It opens on "Make a Lablo code", the first button with no Buy: step 96k2.)
    t.nav.handle('OK');
    await settle();
    expect(t.page.making.value).toBe('making');
    expect(t.asks.map((a) => a.create)).toEqual([{ label: 'LG OLED55A1PVA' }]);
    // A second OK while it makes asks nothing more.
    t.nav.handle('OK');
    await settle();
    expect(t.asks).toHaveLength(1);
    t.shown.value = view({ seats: 1, household: true });
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.page.making.value).toBe('idle');
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.page.code.value).toBe(CODE);
    expect([t.reads.pin, t.pads.length]).toEqual([0, 0]);
    // "Done" back to the page, whose button now shows the code.
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.code.value).toBeNull();
    expect(licenceActions(t.page.view.value, true)).toEqual(['show', 'tvs', 'check', 'close']);
  });

  it.each([
    ['a failed create', (r: (v: LicenceResult | null) => void) => r(answer('network', 0)), 'failed'],
    ['a 409', (r: (v: LicenceResult | null) => void) => r(answer('conflict', 0)), 'conflict'],
    ['no run (its worker died)', (r: (v: LicenceResult | null) => void) => r(null), 'failed'],
  ] as const)('says it couldn’t after %s, and shows no code', async (_name, settleIt, said) => {
    const t = setup();
    t.page.open();
    t.nav.handle('OK');
    await settle();
    settleIt(t.asks[0]!.resolve);
    await settle();
    expect(t.page.making.value).toBe(said);
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.reads.code).toBe(0);
  });

  it('adds this TV with a kept code (step 73b1): the same create, then the code screen after the PIN (the code was kept before), at once with none', async () => {
    const t = setup(view({ household: true }), { pin: true });
    t.page.open();
    // "Add this TV" in place of "Make a Lablo code".
    t.nav.handle('OK');
    expect([t.page.making.value, t.page.adding.value]).toEqual(['making', true]);
    await settle();
    expect(t.asks.map((a) => a.create)).toEqual([{ label: 'LG OLED55A1PVA' }]);
    t.asks[0]!.resolve(answer(null));
    await settle();
    // The PIN first: no code read before it.
    expect([t.nav.top.id, t.page.making.value, t.reads.code, t.pads.length]).toEqual(['pin', 'idle', 0, 1]);
    t.rightPin();
    await settle();
    expect([t.nav.top.id, t.page.code.value]).toEqual([LICENCE_CODE_SCREEN, CODE]);
    t.nav.handle('OK');
    // A failure words it as an add; the next opening forgets it.
    t.shown.value = view({ household: true });
    t.page.open();
    t.nav.handle('OK');
    await settle();
    t.asks[1]!.resolve(answer('network'));
    await settle();
    expect([t.page.making.value, t.page.adding.value]).toEqual(['failed', true]);
    expect(householdLine(en, t.page.view.value, t.page.making.value, t.page.adding.value)!.text).toBe("Lablo couldn't add this TV. Try again later.");
    t.nav.pop();
    t.page.open();
    expect([t.page.making.value, t.page.adding.value]).toEqual(['idle', false]);
    // With no PIN set: the code screen at once.
    const none = setup(view({ household: true }));
    none.page.open();
    none.nav.handle('OK');
    await settle();
    none.asks[0]!.resolve(answer(null));
    await settle();
    expect([none.nav.top.id, none.page.code.value]).toEqual([LICENCE_CODE_SCREEN, CODE]);
  });

  it('asks main’s schedule for a pull once this TV is on the code, its first sync (step 80g): after a make or an add that worked, none for one that failed', async () => {
    const t = setup(view(), { sync: true });
    t.page.open();
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer('network', 0));
    await settle();
    expect([t.page.making.value, t.reads.pulls]).toEqual(['failed', 0]);
    t.nav.handle('OK');
    await settle();
    expect(t.reads.pulls).toBe(0);
    t.shown.value = view({ seats: 1, household: true });
    t.asks[1]!.resolve(answer(null));
    await settle();
    expect([t.nav.top.id, t.reads.pulls]).toEqual([LICENCE_CODE_SCREEN, 1]);
    // "Add this TV" with the kept code.
    const add = setup(view({ household: true }), { sync: true });
    add.page.open();
    add.nav.handle('OK');
    await settle();
    add.asks[0]!.resolve(answer(null));
    await settle();
    expect([add.nav.top.id, add.reads.pulls]).toEqual([LICENCE_CODE_SCREEN, 1]);
  });

  it('says it couldn’t when the run throws', async () => {
    const t = setup();
    t.page.open();
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.reject(new Error('gone'));
    await settle();
    expect(t.page.making.value).toBe('failed');
  });

  it('shows no code when the page closed meanwhile (it waits behind the PIN), and none the worker doesn’t keep', async () => {
    const t = setup();
    t.page.open();
    t.nav.handle('OK');
    await settle();
    t.nav.handle('BACK');
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe('settings');
    expect(t.page.code.value).toBeNull();

    const none = setup(view(), { code: null });
    none.page.open();
    none.nav.handle('OK');
    await settle();
    none.asks[0]!.resolve(answer(null));
    await settle();
    expect(none.nav.top.id).toBe(LICENCE_SCREEN);
    expect(none.page.making.value).toBe('failed');
  });

  it('starts each opening with no making’s line, unless one still runs', async () => {
    const t = setup();
    t.page.open();
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer('network', 0));
    await settle();
    expect(t.page.making.value).toBe('failed');
    t.nav.handle('BACK');
    t.page.open();
    expect(t.page.making.value).toBe('idle');
  });
});

describe('"Show the Lablo code"', () => {
  it('asks the PIN when one is set, then shows the code; Back on the pad shows nothing', async () => {
    const t = setup(view({ seats: 2, household: true }), { pin: true });
    t.page.open();
    t.nav.handle('OK');
    await settle();
    expect(t.nav.top.id).toBe('pin');
    expect(t.reads.code).toBe(0);
    t.rightPin();
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.page.code.value).toBe(CODE);
    // Back closes it.
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);

    // The pad closed without the PIN: no code.
    t.nav.handle('OK');
    await settle();
    t.nav.handle('BACK');
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.reads.code).toBe(1);
  });

  it('shows it at once with no PIN set', async () => {
    const t = setup(view({ seats: 1, household: true }), { pin: false });
    t.page.open();
    t.nav.handle('OK');
    await settle();
    expect(t.pads).toHaveLength(0);
    expect(t.nav.top.id).toBe(LICENCE_CODE_SCREEN);
    expect(t.page.code.value).toBe(CODE);
  });
});

describe('the page’s zone follows the buttons', () => {
  it('updates the count when the view changes while the page is open', async () => {
    const t = setup(view({ seats: 1 }));
    t.page.open();
    expect(t.nav.top.zone('actions')).toMatchObject({ count: 3 });
    t.shown.value = view({ seats: 1, household: true });
    expect(t.nav.top.zone('actions')).toMatchObject({ count: 4 });
    // "Close" is the last button: OK there closes the page.
    t.nav.handle('RIGHT');
    t.nav.handle('RIGHT');
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe('settings');
  });
});

describe('the household’s words and the code screen as drawn', () => {
  it('says what the code is for with no seat, that it isn’t kept here with a seat and none, and how making went', () => {
    expect(householdLine(en, view(), 'idle')).toEqual({ text: 'A Lablo code links your TVs: a Home licence covers them, and they can share sources, favourites and settings. No account needed.', tone: null });
    expect(householdLine(en, view({ seats: 2 }), 'idle')).toEqual({ text: "This TV's Lablo code isn't kept on it. You'll find it on your other TVs, in Settings › Licence.", tone: null });
    expect(householdLine(en, view({ seats: 2, household: true }), 'idle')).toBeNull();
    expect(householdLine(en, null, 'idle')).toBeNull();
    expect(householdLine(en, view(), 'making')).toEqual({ text: 'Making your Lablo code…', tone: 'info' });
    expect(householdLine(en, view(), 'failed')).toEqual({ text: "Lablo couldn't make the code. Try again later.", tone: 'warn' });
    expect(householdLine(en, view(), 'conflict')).toEqual({ text: "Lablo couldn't add this TV: its code has 5 TVs already, or this TV is on another code.", tone: 'warn' });
    // Step 73b1: a code kept with no seat ("Add this TV"), and a TV on a code now.
    expect(householdLine(en, view({ household: true }), 'idle')).toEqual({ text: "This TV keeps a Lablo code but isn't on it. Add it again, or type another code.", tone: null });
    // "Add this TV"'s making words it as an add; a make whose code was kept on failing still reads as a make.
    expect(householdLine(en, view({ household: true }), 'making', true)).toEqual({ text: 'Adding this TV…', tone: 'info' });
    expect(householdLine(en, view({ household: true }), 'failed', true)).toEqual({ text: "Lablo couldn't add this TV. Try again later.", tone: 'warn' });
    expect(householdLine(en, view({ household: true }), 'failed')).toEqual({ text: "Lablo couldn't make the code. Try again later.", tone: 'warn' });
    expect(householdLine(en, view({ seats: 2, household: true }), 'joined')).toEqual({ text: 'This TV is on your Lablo code now.', tone: 'info' });
    // Only while it has a seat: this TV removed afterwards (Your TVs) reads as a code kept with no seat (found by the e2e).
    expect(householdLine(en, view({ household: true }), 'joined')).toEqual({ text: "This TV keeps a Lablo code but isn't on it. Add it again, or type another code.", tone: null });
    expect(householdLine(ar, view({ seats: 1, household: true }), 'joined')!.text).toMatch(ARABIC);
    for (const making of ['idle', 'making', 'failed', 'conflict', 'joined'] as const) {
      expect(householdLine(ar, view(), making)!.text).toMatch(ARABIC);
      expect(householdLine(ar, view({ household: true }), making, true)!.text).toMatch(ARABIC);
    }
  });

  it('draws the page’s household button and line', () => {
    const tree = LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, making: 'idle' });
    expect(buttonsOf(tree)).toEqual([
      ['licence-make', 'Make a Lablo code'],
      // Step 73b2a: the link screen, which offers the typed code too.
      // Step 96l3 (T12): the lock card's words with no seat.
      ['licence-join', 'I already have a licence'],
      ['licence-check', 'Check now'],
      ['licence-close', 'Close'],
    ]);
    const add = LicencePageView({ i18n: en, view: view({ household: true }), check: 'idle', clock: T0, button: () => idle, household: true, making: 'idle' });
    expect(buttonsOf(add).map((b) => b[1])).toEqual(['Add this TV', 'I already have a licence', 'Check now', 'Close']);
    expect(textOf(byTestId(tree, 'licence-household-line'))).toBe('A Lablo code links your TVs: a Home licence covers them, and they can share sources, favourites and settings. No account needed.');
    const making = LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, making: 'failed' });
    expect(propsOf(byTestId(making, 'licence-household-line')[0])['data-tone']).toBe('warn');
    expect(propsOf(byTestId(making, 'licence-household-line')[0])['role']).toBe('status');
    const show = LicencePageView({ i18n: ar, view: view({ seats: 1, household: true }), check: 'idle', clock: T0, button: () => idle, household: true, making: 'idle' });
    expect(buttonsOf(show).map((b) => b[0])).toEqual(['licence-show', 'licence-tvs', 'licence-check', 'licence-close']);
    expect(byTestId(show, 'licence-household-line')).toHaveLength(0);
    // A seat and no code kept: it has a licence, so it types the code it's on (step 96l3, T12).
    const seated = LicencePageView({ i18n: en, view: view({ seats: 1 }), check: 'idle', clock: T0, button: () => idle, household: true, making: 'idle' });
    expect(buttonsOf(seated)[0]).toEqual(['licence-join', 'Type your Lablo code']);
  });

  it('draws the code in groups of four, left to right in both languages, what it is for, and "Done"', () => {
    for (const i18n of [en, ar]) {
      const tree = CodeScreenView({ i18n, code: CODE, button: () => idle });
      const value = byTestId(tree, 'licence-code-value')[0];
      expect(textOf(value)).toBe('7ABC DEFG HJKM NPQR STVW XYZ0 12');
      expect([propsOf(value)['dir'], propsOf(value)['data-code'], propsOf(value)['translate']]).toEqual(['ltr', CODE, false]);
      expect(textOf(byTestId(tree, 'licence-code-title'))).toBe(i18n.t('licence.codeTitle'));
      expect(textOf(byTestId(tree, 'licence-code-body'))).toBe(i18n.t('licence.codeBody'));
      expect(textOf(byTestId(tree, 'licence-code-later'))).toBe(i18n.t('licence.codeLater'));
      expect(buttonsOf(tree)).toEqual([['licence-code-done', i18n.t('licence.codeDone')]]);
    }
    expect(en.t('licence.codeTitle')).toBe('Your Lablo code');
    expect(ar.t('licence.codeTitle')).toMatch(ARABIC);
  });
});
