import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import { VoucherScreenView, voucherProblemText } from './BuyScreens';
import { LICENCE_BUY_SCREEN } from './buy';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_SCREEN, createLicencePage } from './licence-page';
import { LICENCE_VOUCHER_SCREEN, VOUCHER_FIELD, VOUCHER_LENGTH, readVoucher, voucherActions, voucherNotice, voucherProblem } from './voucher';

// RELAY step 74a3: "I have a voucher", licence.js's screen over the Buy screen.

const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
const editing = { editing: false, onEditStart: () => undefined, onEditEnd: () => undefined } as never;
const VOUCHER = 'K7Q2M9XW4HTB';
const LABLO_CODE = '7ABCDEFGHJKMNPQRSTVWXYZ012';
/** The create after a paid code, under this TV's label. */
const MAKE = { label: 'LG OLED55A1PVA' };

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
const buttonsOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['label'] === 'string' && propsOf(v)['id'] === undefined)
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'locked', ends: null, reason: 'over', seats: 0, household: false, ahead: 0, ...fields };
}
const answer = (failure: LicenceResult['failure'], state: LicenceResult['status']['state'] = failure === null ? 'licensed' : 'locked'): LicenceResult => ({
  status: { state, ends: null, reason: null, seats: 0, now: T0, changesAt: null },
  token: failure === null ? 'fresh' : 'none',
  failure,
  household: false,
});
/** A code that worked: a One on this TV alone, unless `fields` say otherwise. */
const given = (fields: Partial<LicenceResult> = {}): LicenceResult => ({ ...answer(null), status: { ...answer(null).status, kind: 'one' }, ...fields });
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const countOf = (nav: { top: { zone(id: string): unknown } }, id: string): number => (nav.top.zone(id) as { count: number }).count;
const focusOf = (nav: { top: { id: string; active: string; position(id: string): { index: number } } }): string => nav.top.id + '/' + nav.top.active + '/' + nav.top.position(nav.top.active).index;

/** `code`: the Lablo code kept once one was made. */
function setup(code: string | null = null) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const shown = signal<LicenceView | null>(view());
  const asks: Array<{ ask: LicenceAsk | undefined; resolve(r: LicenceResult | null): void; reject(e: unknown): void }> = [];
  const edits: string[] = [];
  const page = createLicencePage({
    nav,
    licence: { view: shown, checkNow: (ask?: LicenceAsk) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ ask, resolve, reject })) },
    household: {
      code: () => Promise.resolve(code),
      info: () => Promise.resolve({ platform: 'webos', model: 'OLED55A1PVA' }),
      hasPin: () => Promise.resolve(false),
      ask: () => undefined,
      seats: () => Promise.resolve({ ok: true, seats: [] }),
      remove: () => Promise.resolve({ ok: true, seats: [] }),
      id: () => Promise.resolve(null),
    },
    editor: {
      open: (id: string) => {
        edits.push(id);
        return true;
      },
    },
  });
  const voucher = page.buy!.voucher;
  /** The page, Buy (no store: no shelf), then "I have a voucher". */
  const open = async (): Promise<void> => {
    page.open();
    page.buy!.open();
    await settle();
    nav.top.focus('actions', 0);
    nav.handle('OK');
  };
  const submit = (typed: string): void => {
    voucher.setText(typed);
    nav.top.focus('actions', 0);
    nav.handle('OK');
  };
  return { nav, asks, edits, page, voucher, open, submit };
}

describe('the voucher: its text', () => {
  it('keeps the screen’s id, the field’s and the length by value', () => {
    expect([LICENCE_VOUCHER_SCREEN, VOUCHER_FIELD, VOUCHER_LENGTH]).toEqual(['licence-voucher', 'licence-voucher-code', 12]);
  });

  it('reads a voucher as support gives it: spaces and dashes dropped, lower case as upper, I and L as 1, O as 0', () => {
    expect(readVoucher(VOUCHER)).toBe(VOUCHER);
    expect(readVoucher('k7q2 m9xw-4htb')).toBe(VOUCHER);
    expect(readVoucher('IL0O ABCD EFGH')).toBe('1100ABCDEFGH');
    expect(readVoucher('il0o abcd efgh')).toBe('1100ABCDEFGH');
    expect(readVoucher(' K7Q2\tM9XW\n4HTB ')).toBe(VOUCHER);
  });

  it('refuses a U, a symbol, 11 or 13 characters, and nothing', () => {
    expect(readVoucher('K7Q2M9XW4HTU')).toBeNull();
    expect(readVoucher('K7Q2M9XW4HT@')).toBeNull();
    expect(readVoucher('K7Q2M9XW4HT')).toBeNull();
    expect(readVoucher('K7Q2M9XW4HTBB')).toBeNull();
    expect(readVoucher('')).toBeNull();
  });

  it('says why a text can’t be a voucher: nothing, too few or many characters, a character no voucher has', () => {
    expect(voucherProblem(VOUCHER)).toBeNull();
    expect(voucherProblem('')).toBe('required');
    expect(voucherProblem(' - ')).toBe('required');
    expect(voucherProblem('K7Q2')).toBe('length');
    expect(voucherProblem('K7Q2 M9XW 4HTB B')).toBe('length');
    expect(voucherProblem('K7Q2 M9XW 4HTU')).toBe('invalid');
    expect(voucherProblem('K7Q2 M9XW 4HT!')).toBe('invalid');
  });

  it('reads a run’s answer: it worked, no such voucher, one used already, one for another country’s TVs, anything else', () => {
    expect(voucherNotice(answer(null))).toBeNull();
    expect(voucherNotice(answer('unknown'))).toBe('unknown');
    expect(voucherNotice(answer('used'))).toBe('used');
    expect(voucherNotice(answer('stopped'))).toBe('stopped');
    expect(voucherNotice(answer('country'))).toBe('country');
    expect(voucherNotice(answer('expired'))).toBe('expired');
    // A TV blocked before it knew (step 94c4): the check that follows shows the blocked lock.
    expect(voucherNotice(answer('blocked'))).toBe('blocked');
    for (const failure of ['network', 'timeout', 'status', 'rate', 'refused', 'conflict', 'too-large', 'bad-token', 'storage'] as const) expect(voucherNotice(answer(failure)), failure).toBe('failed');
    expect(voucherNotice(null)).toBe('failed');
  });
});

describe('"I have a voucher"', () => {
  it('opens over the Buy screen on its field, empty; OK on the field opens the editor; the text in upper case, in groups of four', async () => {
    const t = setup();
    await t.open();
    expect(t.nav.top.id).toBe(LICENCE_VOUCHER_SCREEN);
    expect(focusOf(t.nav)).toBe('licence-voucher/field/0');
    expect(t.voucher.text.value).toBe('');
    t.nav.handle('OK');
    expect(t.edits).toEqual([VOUCHER_FIELD]);
    t.voucher.setText('k7q2-m9xw 4htb');
    expect(t.voucher.text.value).toBe('K7Q2 M9XW 4HTB');
  });

  it('checks the field first: no run starts, the problem shows, the focus back on the field; typing clears it', async () => {
    const t = setup();
    await t.open();
    for (const [typed, problem] of [
      ['', 'required'],
      ['K7Q2', 'length'],
      ['K7Q2 M9XW 4HTU', 'invalid'],
    ] as const) {
      t.submit(typed);
      expect(t.voucher.problem.value, typed).toBe(problem);
      expect(focusOf(t.nav), typed).toBe('licence-voucher/field/0');
    }
    t.voucher.setText('K');
    expect(t.voucher.problem.value).toBeNull();
    await settle();
    expect(t.asks).toHaveLength(0);
  });

  it('redeems the code as read; while it runs: no field, "Close" only; it works: the voucher and Buy screens close, the page thanks', async () => {
    const t = setup();
    await t.open();
    t.submit('k7q2 m9xw 4htb');
    expect(t.voucher.phase.value).toBe('redeeming');
    expect([countOf(t.nav, 'field'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    await settle();
    expect(t.asks.map((a) => a.ask)).toEqual([{ voucher: VOUCHER }]);
    t.asks[0]!.resolve(given({ status: { ...given().status, kind: 'pass' } }));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
    expect([t.voucher.text.value, t.voucher.phase.value]).toEqual(['', 'typing']);
    // A pass was given, not paid for: no Lablo code is made for it.
    expect(t.asks).toHaveLength(1);
  });

  it('a paid code on a TV with no Lablo code: one is made next, still "Redeeming", and shown; then the page thanks', async () => {
    for (const kind of ['one', 'home'] as const) {
      const t = setup(LABLO_CODE);
      await t.open();
      t.submit(VOUCHER);
      await settle();
      t.asks[0]!.resolve(given({ status: { ...given().status, kind } }));
      await settle();
      expect([t.asks.map((a) => a.ask), t.voucher.phase.value, t.nav.top.id], kind).toEqual([[{ voucher: VOUCHER }, MAKE], 'redeeming', LICENCE_VOUCHER_SCREEN]);
      t.asks[1]!.resolve(given({ household: true }));
      await settle();
      expect([t.nav.top.id, t.page.code.value, t.page.bought.value, t.voucher.phase.value], kind).toEqual([LICENCE_CODE_SCREEN, LABLO_CODE, true, 'typing']);
      t.nav.handle('OK');
      expect(t.nav.top.id, kind).toBe(LICENCE_SCREEN);
    }
  });

  it('no Lablo code for it when one is kept or the TV is on one; one that can’t be made never hides that the code worked', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const on of [given({ household: true }), given({ status: { ...given().status, seats: 2 } })]) {
      const t = setup(LABLO_CODE);
      await t.open();
      t.submit(VOUCHER);
      await settle();
      t.asks[0]!.resolve(on);
      await settle();
      expect([t.asks.length, t.nav.top.id, t.page.bought.value]).toEqual([1, LICENCE_SCREEN, true]);
    }
    for (const end of [(t: ReturnType<typeof setup>) => t.asks[1]!.resolve(answer('network')), (t: ReturnType<typeof setup>) => t.asks[1]!.resolve(null), (t: ReturnType<typeof setup>) => t.asks[1]!.reject(new Error('worker died'))]) {
      const t = setup(LABLO_CODE);
      await t.open();
      t.submit(VOUCHER);
      await settle();
      t.asks[0]!.resolve(given());
      await settle();
      end(t);
      await settle();
      expect([t.nav.top.id, t.page.bought.value, t.voucher.notice.value]).toEqual([LICENCE_SCREEN, true, null]);
    }
    warn.mockRestore();
  });

  // RELAY step 74b: a store reviewer's `lock` code is taken but gives no licence.
  it('a code taken with no licence (a reviewer’s `lock` code: locked, or exempt where the lock is off): the voucher and Buy screens close; the page doesn’t thank', async () => {
    for (const state of ['locked', 'exempt', 'trial'] as const) {
      const t = setup();
      await t.open();
      t.submit(VOUCHER);
      await settle();
      t.asks[0]!.resolve(answer(null, state));
      await settle();
      expect(t.nav.top.id, state).toBe(LICENCE_SCREEN);
      expect(t.page.bought.value, state).toBe(false);
      expect([t.voucher.text.value, t.voucher.phase.value, t.voucher.notice.value], state).toEqual(['', 'typing', null]);
    }
  });

  it('a `lock` code whose answer comes after "Close": the Buy screen closes too; no thanks', async () => {
    const t = setup();
    await t.open();
    t.submit(VOUCHER);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    await settle();
    t.asks[0]!.resolve(answer(null, 'locked'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(false);
  });

  it('a `lock` code, then a `home` code: the page thanks for the second', async () => {
    const t = setup();
    await t.open();
    t.submit(VOUCHER);
    await settle();
    t.asks[0]!.resolve(answer(null, 'locked'));
    await settle();
    expect(t.page.bought.value).toBe(false);
    t.page.buy!.open();
    await settle();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    t.submit('M3RB 7KXH 2QDA');
    await settle();
    expect(t.asks.map((a) => a.ask)).toEqual([{ voucher: VOUCHER }, { voucher: 'M3RB7KXH2QDA' }]);
    t.asks[1]!.resolve(given({ household: true }));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('no such voucher, one used or one for another country: its notice, the focus on the field; a failure: its notice, the focus on the button', async () => {
    for (const [failure, notice, focus] of [
      ['unknown', 'unknown', 'licence-voucher/field/0'],
      ['used', 'used', 'licence-voucher/field/0'],
      ['country', 'country', 'licence-voucher/field/0'],
      ['expired', 'expired', 'licence-voucher/field/0'],
      ['network', 'failed', 'licence-voucher/actions/0'],
    ] as const) {
      const t = setup();
      await t.open();
      t.submit(VOUCHER);
      await settle();
      t.asks[0]!.resolve(answer(failure));
      await settle();
      expect([t.voucher.phase.value, t.voucher.notice.value], failure).toEqual(['typing', notice]);
      expect([countOf(t.nav, 'field'), countOf(t.nav, 'actions')]).toEqual([1, 2]);
      expect(focusOf(t.nav), failure).toBe(focus);
      expect(t.voucher.text.value).toBe('K7Q2 M9XW 4HTB');
      t.voucher.setText('K7Q2 M9XW 4HTC');
      expect(t.voucher.notice.value).toBeNull();
    }
  });

  it('a run that throws: the failure notice', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    await t.open();
    t.submit(VOUCHER);
    await settle();
    t.asks[0]!.reject(new Error('worker died'));
    await settle();
    expect(t.voucher.notice.value).toBe('failed');
    warn.mockRestore();
  });

  it('"Redeem" then a plain "Close" while typing, "Close" alone while it runs (T11)', () => {
    expect(voucherActions('typing')).toEqual(['redeem', 'close']);
    expect(voucherActions('redeeming')).toEqual(['close']);
  });

  it('"Close" beside "Redeem" leaves for the Buy screen as Back does: no run starts (T11)', async () => {
    const t = setup();
    await t.open();
    expect(countOf(t.nav, 'actions')).toBe(2);
    t.voucher.setText(VOUCHER);
    t.nav.top.focus('actions', 1);
    t.nav.handle('OK');
    await settle();
    expect([t.nav.top.id, t.asks.length, t.voucher.phase.value]).toEqual([LICENCE_BUY_SCREEN, 0, 'typing']);
  });

  it('lands on "Redeem", not "Close", when the field\'s editor ends (Done moves Down) (T11)', async () => {
    const t = setup();
    await t.open();
    t.nav.top.focus('actions', 1);
    t.nav.handle('UP');
    t.nav.handle('OK');
    expect(t.edits).toEqual([VOUCHER_FIELD]);
    t.nav.handle('DOWN');
    expect(focusOf(t.nav)).toBe('licence-voucher/actions/0');
  });

  it('"Close" while it runs leaves for the Buy screen; its answer later closes the Buy screen too, and the page thanks', async () => {
    const t = setup();
    await t.open();
    t.submit(VOUCHER);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_BUY_SCREEN);
    await settle();
    t.asks[0]!.resolve(given({ household: true }));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.bought.value).toBe(true);
  });

  it('opened again while it runs: still running; after a notice: an empty field, no notice', async () => {
    const t = setup();
    await t.open();
    t.submit(VOUCHER);
    t.nav.handle('BACK');
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect(t.voucher.phase.value).toBe('redeeming');
    expect(focusOf(t.nav)).toBe('licence-voucher/actions/0');
    await settle();
    t.asks[0]!.resolve(answer('used'));
    await settle();
    t.nav.handle('BACK');
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect([t.voucher.text.value, t.voucher.notice.value, t.voucher.problem.value]).toEqual(['', null, null]);
  });
});

describe('the voucher screen as drawn', () => {
  const draw = (fields: Partial<Parameters<typeof VoucherScreenView>[0]> = {}, i18n = en) =>
    VoucherScreenView({ i18n, phase: 'typing', text: '', problem: null, notice: null, field: idle, button: () => idle, edit: editing, onValue: () => undefined, ...fields });

  it('its title, what to type, the field (left to right) and "Redeem"', () => {
    const tree = draw({ text: 'K7Q2 M9XW' });
    expect(textOf(byTestId(tree, 'licence-voucher-title'))).toBe('Redeem a voucher');
    expect(textOf(byTestId(tree, 'licence-voucher-body'))).toBe('Type the code on your voucher. It has 12 letters and digits.');
    const field = byTestId(tree, 'licence-voucher-field')[0]!;
    expect(propsOf(field)).toMatchObject({ id: VOUCHER_FIELD, label: 'Voucher code', value: 'K7Q2 M9XW', dir: 'ltr', error: null });
    expect(buttonsOf(tree)).toEqual([
      ['licence-voucher-confirm', 'Redeem'],
      ['licence-voucher-close', 'Close'],
    ]);
  });

  it('each problem and notice in words', () => {
    expect(voucherProblemText(en.t, 'required')).toBe("Type your voucher's code.");
    expect(voucherProblemText(en.t, 'length')).toBe('A voucher code has 12 letters and digits. Check that none is missing or extra.');
    expect(voucherProblemText(en.t, 'invalid')).toBe("This isn't a voucher code. Check it and try again.");
    expect(voucherProblemText(en.t, null)).toBeNull();
    expect(propsOf(byTestId(draw({ problem: 'length' }), 'licence-voucher-field')[0])['error']).toBe(voucherProblemText(en.t, 'length'));
    expect(textOf(byTestId(draw({ notice: 'unknown' }), 'licence-voucher-notice'))).toBe('No voucher has this code. Check it and try again.');
    expect(textOf(byTestId(draw({ notice: 'used' }), 'licence-voucher-notice'))).toBe('This voucher has been used already.');
    // A code we stopped (terms 9.3): it says so, with the address to write to.
    expect(textOf(byTestId(draw({ notice: 'stopped' }), 'licence-voucher-notice'))).toBe('Lablo has stopped this code. If you got it in good faith, write to info@lablo.net and tell us where it came from: we will help.');
    expect(textOf(byTestId(draw({ notice: 'country' }), 'licence-voucher-notice'))).toBe('This code works only on a TV in the country where it was bought.');
    expect(textOf(byTestId(draw({ notice: 'expired' }), 'licence-voucher-notice'))).toBe('This code has expired.');
    expect(textOf(byTestId(draw({ notice: 'failed' }), 'licence-voucher-notice'))).toBe("Lablo couldn't redeem it. Try again later.");
    expect(byTestId(draw(), 'licence-voucher-notice')).toHaveLength(0);
  });

  it('redeeming: its title, a spinner and "Close", no field', () => {
    const tree = draw({ phase: 'redeeming' });
    expect(textOf(byTestId(tree, 'licence-voucher-title'))).toBe('Redeeming your voucher…');
    expect(byTestId(tree, 'licence-voucher-field')).toHaveLength(0);
    expect(buttonsOf(tree)).toEqual([['licence-voucher-close', 'Close']]);
  });

  it('in Arabic: every word in Arabic', () => {
    for (const fields of [{}, { phase: 'redeeming' as const }, { notice: 'used' as const }, { notice: 'unknown' as const }, { notice: 'failed' as const }]) {
      const tree = draw(fields, ar);
      expect(textOf(byTestId(tree, 'licence-voucher-title'))).toMatch(ARABIC);
      for (const [, label] of buttonsOf(tree)) expect(label).toMatch(ARABIC);
      for (const notice of byTestId(tree, 'licence-voucher-notice')) expect(textOf(notice)).toMatch(ARABIC);
    }
    for (const problem of ['required', 'length', 'invalid'] as const) expect(voucherProblemText(ar.t, problem)).toMatch(ARABIC);
    expect(textOf(byTestId(draw({}, ar), 'licence-voucher-body'))).toMatch(ARABIC);
  });
});
