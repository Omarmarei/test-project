import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import { encodeQr } from '@lablo/core/qr';
import { RELAY_APP_LANGS } from '@lablo/protocol/relay-frames';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import { QrCode } from '../../pairing/PairPage';
import { BuyScreenView, PhoneScreenView } from './BuyScreens';
import type { PhoneCode } from './phone';
import { LICENCE_PHONE_SCREEN, PAGE_LANGS, PHONE_CHECKS, PHONE_EVERY_MS, createPhone, pageLang, phoneActions, phoneAddress, phoneLink } from './phone';

// RELAY step 78w4b2a: "Buy on your phone", the QR of the website's page for the household.

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const HOUSEHOLD_ID = 'aGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgY';
const LINK = 'https://api.lablo.test/buy?h=' + HOUSEHOLD_ID + '&lang=en';
const CODE: PhoneCode = { link: LINK, typed: 'api.lablo.test/buy', qr: encodeQr(LINK)! };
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
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id || propsOf(v)['testId'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};
const buttonsOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['label'] === 'string' && propsOf(v)['tone'] === undefined)
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label'], propsOf(b)['variant']]);
/** The paragraphs' texts, in order. */
const linesOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => v.type === 'p')
    .map((p) => textOf(p));

describe('"Buy on your phone": its link, its address, its checks', () => {
  it('keeps its screen id, its checks and its buttons by value', () => {
    expect(LICENCE_PHONE_SCREEN).toBe('licence-phone');
    expect([PHONE_CHECKS, PHONE_EVERY_MS]).toEqual([60, 10_000]);
    expect(phoneActions('waiting')).toEqual(['close']);
    expect(phoneActions('late')).toEqual(['again', 'close']);
  });

  it('names the website\'s page for the household on the API\'s base, in the TV\'s language (step 84e2: French and Spanish too)', () => {
    expect(phoneLink('https://api.lablo.test', HOUSEHOLD_ID, 'en')).toBe(LINK);
    expect(phoneLink('http://127.0.0.1:8787', 'AbC-_1', 'ar')).toBe('http://127.0.0.1:8787/buy?h=AbC-_1&lang=ar');
    expect(phoneLink('http://127.0.0.1:8787', 'AbC-_1', 'fr')).toBe('http://127.0.0.1:8787/buy?h=AbC-_1&lang=fr');
    // The household's mail link (step 87g1) last, as `&m=`, as the server signed it; none: nothing.
    const mail = HOUSEHOLD_ID + '.1765281600000.' + 'S'.repeat(43);
    expect(phoneLink('https://api.lablo.test', HOUSEHOLD_ID, 'es', mail)).toBe('https://api.lablo.test/buy?h=' + HOUSEHOLD_ID + '&lang=es&m=' + mail);
    expect(phoneLink('https://api.lablo.test', HOUSEHOLD_ID, 'en', null)).toBe(LINK);
    const tags = ['ar-SA', 'ar', 'AR-EG', 'en-US', 'en', 'fr-CA', 'fr-FR', 'FR', 'es-US', 'es-419', 'de-DE', 'arn', 'esp', ''];
    expect(tags.map(pageLang)).toEqual(['ar', 'ar', 'ar', 'en', 'en', 'fr', 'fr', 'fr', 'es', 'es', 'en', 'en', 'en', 'en']);
    // The website has the app's languages (its LANGS, pinned to the same list in apps/web's tests).
    expect([...PAGE_LANGS].sort()).toEqual([...RELAY_APP_LANGS].sort());
  });

  it('types the address without its scheme: the API\'s host and /buy', () => {
    expect(phoneAddress('https://api.lablo.test')).toBe('api.lablo.test/buy');
    expect(phoneAddress('http://127.0.0.1:8787')).toBe('127.0.0.1:8787/buy');
  });

  it('a link no QR holds: nothing shown, no check', () => {
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const checkNow = vi.fn(() => Promise.resolve(null));
    const phone = createPhone({ nav, licence: { view: signal(null), checkNow }, arrived: () => undefined });
    expect(phone.open('https://api.lablo.test/buy?h=' + 'x'.repeat(300), 'api.lablo.test/buy', () => true)).toBe(false);
    expect(nav.top.id).toBe('live');
    expect(phone.code.value).toBeNull();
    expect(checkNow).not.toHaveBeenCalled();
  });
});

describe('"Buy on your phone" as drawn', () => {
  it('says to scan the QR, that the TV unlocks by itself, the address typed for a phone that can\'t scan, and that it waits; Close', () => {
    const tree = PhoneScreenView({ i18n: en, phase: 'waiting', code: CODE, button: () => idle });
    expect(textOf(byTestId(tree, 'licence-phone-title'))).toBe('Buy on your phone');
    expect(linesOf(tree)).toEqual([
      "Scan the QR code with your phone's camera.",
      'Pay on your phone: this TV unlocks by itself.',
      "Can't scan it? Buy a code at this address, then choose I have a voucher on this TV:",
      'api.lablo.test/buy',
      'Waiting for your payment…',
    ]);
    expect(propsOf(byTestId(tree, 'licence-phone-state')[0])['class']).toBe('pair__state');
    expect(buttonsOf(tree)).toEqual([['licence-phone-close', 'Close', undefined]]);
    expect([propsOf(tree)['data-phase'], propsOf(tree)['data-link']]).toEqual(['waiting', LINK]);
  });

  it('draws the link\'s QR with the pairing screen\'s QrCode, the address left to right and never translated', () => {
    for (const i18n of [en, ar]) {
      const tree = PhoneScreenView({ i18n, phase: 'waiting', code: CODE, button: () => idle });
      expect(walk(tree).filter((v) => v.type === QrCode).map((v) => propsOf(v)['code'])).toEqual([CODE]);
      const address = byTestId(tree, 'licence-phone-address')[0];
      expect([textOf(address), propsOf(address)['dir'], propsOf(address)['translate']]).toEqual(['api.lablo.test/buy', 'ltr', false]);
      // Nothing around the QR turns it (no style, no mirroring class).
      for (const v of walk(tree)) expect(String(propsOf(v)['class'] ?? '')).not.toMatch(/mirror|flip/);
      expect(walk(tree).some((v) => propsOf(v)['style'] !== undefined)).toBe(false);
    }
  });

  it('late: the late line as trouble, "Check again" first and primary, then Close', () => {
    const tree = PhoneScreenView({ i18n: en, phase: 'late', code: CODE, button: () => idle });
    expect(textOf(byTestId(tree, 'licence-phone-state'))).toBe("Your payment hasn't reached Lablo yet. It can take a few minutes.");
    expect(propsOf(byTestId(tree, 'licence-phone-state')[0])['class']).toBe('pair__state pair__state--trouble');
    expect(buttonsOf(tree)).toEqual([
      ['licence-phone-again', 'Check again', 'primary'],
      ['licence-phone-close', 'Close', undefined],
    ]);
  });

  it('in Arabic: every line but the address in Arabic, the buttons too', () => {
    for (const phase of ['waiting', 'late'] as const) {
      const tree = PhoneScreenView({ i18n: ar, phase, code: CODE, button: () => idle });
      expect(textOf(byTestId(tree, 'licence-phone-title'))).toMatch(ARABIC);
      const lines = linesOf(tree);
      expect(lines).toHaveLength(5);
      for (const line of lines) {
        if (line === 'api.lablo.test/buy') continue;
        expect(line, phase).toMatch(ARABIC);
      }
      for (const [, label] of buttonsOf(tree)) expect(label).toMatch(ARABIC);
    }
  });

  it('the Buy screen: "Buy on your phone" first, before "I have a voucher", where it is offered', () => {
    const shelf = { country: 'AE', offers: [{ product: 'pass' as const, price: 'AED 73.49' }] };
    const on = BuyScreenView({ i18n: en, phase: 'ready', shelf, notice: null, web: true, row: () => idle, button: () => idle });
    const buttons = (tree: unknown) => walk(tree).filter((v) => String(propsOf(v)['testId']).startsWith('licence-buy-') && typeof propsOf(v)['label'] === 'string' && propsOf(v)['name'] === undefined && propsOf(v)['tone'] === undefined);
    expect(buttons(on).map((b) => [propsOf(b)['testId'], propsOf(b)['label']])).toEqual([
      ['licence-buy-phone', 'Buy on your phone'],
      ['licence-buy-voucher', 'I have a voucher'],
      ['licence-buy-close', 'Close'],
    ]);
    const off = BuyScreenView({ i18n: en, phase: 'ready', shelf, notice: null, row: () => idle, button: () => idle });
    expect(buttons(off).map((b) => propsOf(b)['testId'])).toEqual(['licence-buy-voucher', 'licence-buy-close']);
    const arabic = BuyScreenView({ i18n: ar, phase: 'ready', shelf, notice: null, web: true, row: () => idle, button: () => idle });
    expect(propsOf(buttons(arabic)[0])['label']).toMatch(ARABIC);
  });
});
