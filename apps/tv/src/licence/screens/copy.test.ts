import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import { AR } from '../../i18n/ar';
import { ES } from '../../i18n/es';
import { FR } from '../../i18n/fr';
import { LOADED } from '../../i18n/loaded';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import { QrCode } from '../../pairing/PairPage';
import { CopyScreenView } from './CopyScreen';
import type { HouseholdHost } from './household';
import { LICENCE_ACTIONS, LICENCE_COPY_SCREEN, LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView } from './LicencePage';

/**
 * "Your copy of the contract" (legal run Task 10 step 3): the Licence page's button while the
 * licence token names a copy and the page knows the site, and its screen with the copy's QR code.
 */

const T0 = Date.UTC(2026, 11, 18, 9);
const TOKEN = `42.${'Ab_-'.repeat(10)}xyz`;
const BASE = 'https://lablo.example';

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (node === null || node === undefined || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  const v = node as VNode;
  out.push(v);
  walk((v.props as { children?: unknown }).children, out);
  return out;
}
const propsOf = (v: unknown): Record<string, unknown> => ((v as VNode | undefined)?.props ?? {}) as Record<string, unknown>;
const testIds = (root: unknown): unknown[] => walk(root).map((v) => propsOf(v)['testId'] ?? propsOf(v)['data-testid']);
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
LOADED.ar = AR;
LOADED.fr = FR;
LOADED.es = ES;
const i18nOf = (tag: string) => appI18n(tag, { isolate: false });

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'licensed', ends: null, reason: null, seats: 1, household: true, ahead: 0, kind: 'one', receipt: TOKEN, ...fields };
}

function setup(initial: LicenceView, host: Partial<HouseholdHost> = { base: BASE, lang: () => 'ar-SA' }) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const shown = signal<LicenceView | null>(initial);
  const household: HouseholdHost = {
    code: () => Promise.resolve('ABCDEFGHJKMN'),
    info: () => Promise.resolve({ platform: 'webos', model: 'OLED55A1PVA' }),
    hasPin: () => Promise.resolve(false),
    ask: () => undefined,
    seats: () => Promise.resolve({ ok: true, seats: [] }),
    remove: () => Promise.resolve({ ok: true, seats: [] }),
    ...host,
  };
  const page = createLicencePage({ nav, licence: { view: shown, checkNow: (_ask?: LicenceAsk) => new Promise<LicenceResult | null>(() => undefined) }, household });
  page.open();
  const press = (action: 'copy'): void => {
    const at = licenceActions(shown.peek(), true, false, false, page.copyable).indexOf(action);
    if (at < 0) throw new Error(`the page has no ${action}`);
    nav.top.focus('actions', at);
    nav.handle('OK');
  };
  return { nav, shown, page, press };
}

describe('"Your copy of the contract"', () => {
  it('is a button after the refund’s, while the view names a copy and the page knows the site', () => {
    expect(LICENCE_ACTIONS.indexOf('copy')).toBe(LICENCE_ACTIONS.indexOf('refund') + 1);
    expect(licenceActions(view(), true, false, false, true)).toEqual(['show', 'tvs', 'renew', 'copy', 'check', 'close']);
    expect(licenceActions(view({ refund: { state: 'open', until: T0 } }), true, false, false, true)).toEqual(['show', 'tvs', 'renew', 'refund', 'copy', 'check', 'close']);
    expect(licenceActions(view(), true)).not.toContain('copy');
    expect(licenceActions(view({ receipt: undefined }), true, false, false, true)).not.toContain('copy');
    // A blocked TV still has its buyer's copy.
    expect(licenceActions(view({ state: 'locked', reason: 'blocked' }), true, false, false, true)).toContain('copy');
    expect(setup(view()).page.copyable).toBe(true);
    expect(setup(view(), { base: undefined }).page.copyable).toBe(false);
  });

  it('opens its QR code over the page, the site’s copy in the app’s language; Done and Back close it', () => {
    const t = setup(view());
    expect((t.nav.top.zone('actions') as { count: number }).count).toBe(6);
    t.press('copy');
    expect(t.nav.top.id).toBe(LICENCE_COPY_SCREEN);
    expect(t.page.copy.value!.link).toBe(`${BASE}/receipt/${TOKEN}?lang=ar`);
    expect(t.page.copy.value!.qr.size).toBeGreaterThan(20);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.page.copy.value]).toEqual([LICENCE_SCREEN, null]);
    t.press('copy');
    t.nav.handle('BACK');
    expect([t.nav.top.id, t.page.copy.value]).toEqual([LICENCE_SCREEN, null]);
    // Without the app's language the site picks the phone's.
    const plain = setup(view(), { base: BASE });
    plain.press('copy');
    expect(plain.page.copy.value!.link).toBe(`${BASE}/receipt/${TOKEN}`);
  });

  it('is drawn in each language: the page’s button, the screen’s title, line, QR code and Done', () => {
    const t = setup(view());
    t.press('copy');
    const copy = t.page.copy.value!;
    for (const language of ['en-US', 'ar-SA', 'fr-CA', 'es-US']) {
      const i18n = i18nOf(language);
      const page = LicencePageView({ i18n, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, copy: true });
      const button = walk(page).find((v) => propsOf(v)['testId'] === 'licence-copy');
      expect(propsOf(button)['label'], language).toBe(i18n.t('licence.copy'));
      const screen = CopyScreenView({ i18n, copy, button: () => idle });
      expect(testIds(screen), language).toEqual(expect.arrayContaining(['licence-copy-page', 'licence-copy-title', 'licence-copy-body', 'licence-copy-done']));
      // The QR code of the copy's address (the pairing page's drawing, its label the address).
      const qr = walk(screen).find((v) => v.type === QrCode);
      expect(propsOf(qr)['code'], language).toStrictEqual({ qr: copy.qr, typed: copy.link });
      for (const key of ['licence.copy', 'licence.copyTitle', 'licence.copyBody'] as const) expect(i18n.t(key), `${language} ${key}`).not.toBe(key);
    }
    // The page without the site draws no such button.
    const i18n = i18nOf('en-US');
    expect(testIds(LicencePageView({ i18n, view: view(), check: 'idle', clock: T0, button: () => idle, household: true }))).not.toContain('licence-copy');
  });
});
