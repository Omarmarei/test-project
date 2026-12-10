import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import { encodeQr, qrFits } from '@lablo/core/qr';
import type { LicenceMailLinkResult, LicenceResult } from '@lablo/data/client';
import { MAIL_LINK_TOKEN } from '@lablo/protocol/licence';
import type { ItemBinding } from '@lablo/ui';
import { Spinner, createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import { QrCode } from '../../pairing/PairPage';
import type { LicenceView } from '../licence-schedule';
import type { HouseholdHost } from './household';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import { LicencePageView } from './LicencePage';
import type { MailHost, MailTrouble } from './mail';
import { LICENCE_MAIL_SCREEN, MAIL_FRESH_MS, createMail, mailActions, mailOffered, mailTrouble, remindLink } from './mail';
import { MAIL_TROUBLES, MailScreenView } from './MailScreen';

// RELAY step 87g2 (decision 16): Settings › Licence › "Get reminders by email", the QR of the website's
// reminders page for the household's mail link.

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const BASE = 'https://api.lablo.test';
/** A token of the server's shape (`MAIL_LINK_TOKEN`): the household's id, `exp` in ms, the HMAC. */
const TOKEN = 'aGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgaGgY.1799999999999.bWFjbWFjbWFjbWFjbWFjbWFjbWFjbWFjbWFjbWFjbWE';
const LINK = BASE + '/remind?t=' + TOKEN + '&lang=en';
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');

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
const buttonsOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['label'] === 'string')
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label'], propsOf(b)['variant']]);
const linesOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => v.type === 'p')
    .map((p) => textOf(p));

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'licensed', ends: T0 + 200 * DAY, reason: null, seats: 2, household: true, ahead: 0, ...fields };
}

/** A host whose mail links the test settles, and timers it fires. */
function setup(hostFields: Partial<MailHost> = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: LICENCE_SCREEN, zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 5 }] });
  const asks: Array<{ resolve: (r: LicenceMailLinkResult) => void; reject: (e: unknown) => void }> = [];
  const timers: Array<{ run: () => void; ms: number; cleared: boolean }> = [];
  const host: MailHost = {
    mailLink: () => new Promise<LicenceMailLinkResult>((resolve, reject) => asks.push({ resolve, reject })),
    base: BASE,
    lang: () => 'en-US',
    ...hostFields,
  };
  const mail = createMail({
    nav,
    host,
    timers: {
      set: (run, ms) => {
        const one = { run, ms, cleared: false };
        timers.push(one);
        return one;
      },
      clear: (handle) => {
        (handle as { cleared: boolean }).cleared = true;
      },
    },
  });
  return { nav, mail, asks, timers };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const ok = (token = TOKEN): LicenceMailLinkResult => ({ ok: true, token, exp: T0 + 2 * 3_600_000 });

describe('"Get reminders by email": its link and when it is offered', () => {
  it('keeps its screen id, its refresh and its buttons by value', () => {
    expect(LICENCE_MAIL_SCREEN).toBe('licence-mail');
    // Before the server's 2 hours (`MAIL_LINK_MINUTES`) end.
    expect(MAIL_FRESH_MS).toBe(100 * 60_000);
    expect(mailActions('asking')).toEqual(['close']);
    expect(mailActions('ready')).toEqual(['close']);
    expect(mailActions('failed')).toEqual(['again', 'close']);
  });

  it('is offered only to a TV on a Lablo code (a seat, the code kept here) with a pass', () => {
    expect(mailOffered(view())).toBe(true);
    expect(mailOffered(null)).toBe(false);
    expect(mailOffered(view({ household: false }))).toBe(false);
    expect(mailOffered(view({ seats: 0 }))).toBe(false);
    expect(mailOffered(view({ ends: null }))).toBe(false);
    for (const state of ['trial', 'locked', 'exempt'] as const) expect(mailOffered(view({ state })), state).toBe(false);
  });

  it('words each failure: the code (none here, or none the server knows), the connection, or the server', () => {
    const cases: Array<[Parameters<typeof mailTrouble>[0], MailTrouble]> = [
      ['refused', 'code'],
      ['unknown', 'code'],
      ['network', 'network'],
      ['timeout', 'network'],
      ['status', 'unavailable'],
      ['rate', 'unavailable'],
      ['too-large', 'unavailable'],
      ['used', 'unavailable'],
      ['bad-token', 'unavailable'],
      ['storage', 'unavailable'],
    ];
    for (const [failure, trouble] of cases) expect([failure, mailTrouble(failure)]).toEqual([failure, trouble]);
  });

  it('names the website\'s reminders page with the token and the page\'s language; the longest base (51 characters) still fits a QR', () => {
    expect(MAIL_LINK_TOKEN.test(TOKEN)).toBe(true);
    expect(remindLink(BASE, TOKEN, 'en')).toBe(LINK);
    expect(remindLink(BASE, TOKEN, 'ar')).toBe(BASE + '/remind?t=' + TOKEN + '&lang=ar');
    const longest = 'https://' + 'a'.repeat(51 - 'https://'.length - '.io'.length) + '.io';
    expect(longest).toHaveLength(51);
    expect(qrFits(remindLink(longest, TOKEN, 'fr'))).toBe(true);
  });
});

describe('"Get reminders by email" on the navigator', () => {
  it('opens over the page asking, Close focused; the link\'s QR in the app\'s language when it comes', async () => {
    const { nav, mail, asks } = setup({ lang: () => 'ar-SA' });
    mail.open();
    expect(nav.top.id).toBe(LICENCE_MAIL_SCREEN);
    expect(nav.snapshot()).toMatchObject({ screen: LICENCE_MAIL_SCREEN, zone: 'actions', index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ kind: 'list', axis: 'horizontal', count: 1 });
    expect([mail.phase.value, mail.trouble.value, mail.code.value]).toEqual(['asking', null, null]);
    expect(asks).toHaveLength(1);
    asks[0]!.resolve(ok());
    await settle();
    const link = BASE + '/remind?t=' + TOKEN + '&lang=ar';
    expect(mail.phase.value).toBe('ready');
    expect(mail.code.value).toEqual({ link, qr: encodeQr(link) });
    expect(nav.top.zone('actions')).toMatchObject({ count: 1 });
  });

  it('a host with no language: English', async () => {
    const { mail, asks } = setup({ lang: undefined });
    mail.open();
    asks[0]!.resolve(ok());
    await settle();
    expect(mail.code.value?.link).toBe(LINK);
  });

  it('asks a new link before the old one ends, while the screen shows', async () => {
    const { mail, asks, timers } = setup();
    mail.open();
    asks[0]!.resolve(ok());
    await settle();
    expect(timers.map((one) => [one.ms, one.cleared])).toEqual([[MAIL_FRESH_MS, false]]);
    timers[0]!.run();
    expect(asks).toHaveLength(2);
    expect(mail.phase.value).toBe('asking');
    const next = TOKEN.replace('1799999999999', '1800000000000');
    asks[1]!.resolve(ok(next));
    await settle();
    expect(mail.code.value?.link).toBe(BASE + '/remind?t=' + next + '&lang=en');
    expect(timers).toHaveLength(2);
  });

  it.each([
    ['Close', (nav: ReturnType<typeof setup>['nav']) => nav.handle('OK')],
    ['Back', (nav: ReturnType<typeof setup>['nav']) => nav.handle('BACK')],
  ])('%s closes it: the refresh stops, and a late answer changes nothing', async (_name, close) => {
    const { nav, mail, asks, timers } = setup();
    mail.open();
    asks[0]!.resolve(ok());
    await settle();
    close(nav);
    expect(nav.top.id).toBe(LICENCE_SCREEN);
    expect(timers[0]!.cleared).toBe(true);
    // Its timer, had it run, asks nothing.
    timers[0]!.run();
    expect(asks).toHaveLength(1);
    // Open again and close before the answer: the answer is dropped.
    mail.open();
    expect(mail.code.value).toBe(null);
    close(nav);
    asks[1]!.resolve(ok());
    await settle();
    expect([mail.phase.value, mail.code.value]).toEqual(['asking', null]);
    expect(timers).toHaveLength(1);
  });

  it('a failure: its line, "Try again" focused first; Try again asks again, Close closes', async () => {
    const { nav, mail, asks } = setup();
    mail.open();
    asks[0]!.resolve({ ok: false, failure: 'status' });
    await settle();
    expect([mail.phase.value, mail.trouble.value]).toEqual(['failed', 'unavailable']);
    expect(nav.top.zone('actions')).toMatchObject({ count: 2 });
    expect(nav.snapshot()).toMatchObject({ screen: LICENCE_MAIL_SCREEN, zone: 'actions', index: 0 });
    nav.handle('OK');
    expect(asks).toHaveLength(2);
    expect([mail.phase.value, mail.trouble.value]).toEqual(['asking', null]);
    expect(nav.top.zone('actions')).toMatchObject({ count: 1 });
    asks[1]!.resolve({ ok: false, failure: 'network' });
    await settle();
    expect(mail.trouble.value).toBe('network');
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('a throw, or a link no QR holds: the server\'s trouble', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { mail, asks } = setup();
    mail.open();
    asks[0]!.reject(new Error('worker gone'));
    await settle();
    expect([mail.phase.value, mail.trouble.value]).toEqual(['failed', 'unavailable']);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    const long = setup({ base: 'https://' + 'a'.repeat(200) + '.test' });
    long.mail.open();
    long.asks[0]!.resolve(ok());
    await settle();
    expect([long.mail.phase.value, long.mail.trouble.value, long.mail.code.value]).toEqual(['failed', 'unavailable', null]);
  });

  it('an answer still counts under another screen; the focus stays with that one, and the buttons are right when it closes', async () => {
    const { nav, mail, asks } = setup();
    mail.open();
    nav.push({ id: 'over', zones: [{ kind: 'list', id: 'buttons', axis: 'horizontal', count: 1 }] });
    asks[0]!.resolve({ ok: false, failure: 'network' });
    await settle();
    expect([mail.phase.value, mail.trouble.value]).toEqual(['failed', 'network']);
    expect(nav.snapshot()).toMatchObject({ screen: 'over' });
    nav.pop();
    expect(nav.snapshot()).toMatchObject({ screen: LICENCE_MAIL_SCREEN, zone: 'actions', index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ count: 2 });
    nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ screen: LICENCE_MAIL_SCREEN, index: 1 });
  });

  it('an answer from before Back and an open again is dropped, a throw too; the new ask\'s answer counts', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { nav, mail, asks, timers } = setup();
    mail.open();
    nav.handle('BACK');
    mail.open();
    expect(asks).toHaveLength(2);
    asks[0]!.resolve(ok(TOKEN.replace('1799999999999', '1700000000000')));
    await settle();
    expect([mail.phase.value, mail.code.value, timers.length]).toEqual(['asking', null, 0]);
    asks[1]!.resolve(ok());
    await settle();
    expect([mail.phase.value, mail.code.value?.link]).toEqual(['ready', LINK]);
    nav.handle('BACK');
    mail.open();
    nav.handle('BACK');
    mail.open();
    asks[2]!.reject(new Error('worker gone'));
    await settle();
    expect([mail.phase.value, mail.trouble.value]).toEqual(['asking', null]);
    asks[3]!.resolve({ ok: false, failure: 'refused' });
    await settle();
    expect([mail.phase.value, mail.trouble.value]).toEqual(['failed', 'code']);
    warn.mockRestore();
  });

  it('popped without Close or Back (the lock pops every screen): a late answer or a throw changes nothing, its refresh asks nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { nav, mail, asks, timers } = setup();
    mail.open();
    nav.pop();
    expect(nav.top.id).toBe(LICENCE_SCREEN);
    asks[0]!.resolve(ok());
    await settle();
    expect([mail.phase.value, mail.code.value, timers.length]).toEqual(['asking', null, 0]);
    mail.open();
    nav.pop();
    asks[1]!.reject(new Error('worker gone'));
    await settle();
    expect([mail.phase.value, mail.trouble.value]).toEqual(['asking', null]);
    // Ready, then popped: the refresh, when it runs, asks nothing.
    mail.open();
    asks[2]!.resolve(ok());
    await settle();
    expect(mail.phase.value).toBe('ready');
    nav.pop();
    timers[0]!.run();
    expect(asks).toHaveLength(3);
    warn.mockRestore();
  });

  it('opening it while it shows does nothing', () => {
    const { mail, asks } = setup();
    mail.open();
    mail.open();
    expect(asks).toHaveLength(1);
  });
});

describe('"Get reminders by email" on the Licence page', () => {
  const pageWith = (shown: LicenceView | null, members: Partial<HouseholdHost> = {}) => {
    const nav = createNavigator({
      root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
      rootBack: 'exit-dialog',
      exit: () => undefined,
      exitDialog: () => undefined,
    });
    const asks: Array<(r: LicenceMailLinkResult) => void> = [];
    const host: HouseholdHost = {
      code: () => Promise.resolve('CODE'),
      info: () => Promise.resolve({ platform: 'webos', model: 'OLED55' }),
      hasPin: () => Promise.resolve(false),
      ask: (done) => done(),
      seats: () => Promise.reject(new Error('no')),
      remove: () => Promise.reject(new Error('no')),
      base: BASE,
      mailLink: () => new Promise<LicenceMailLinkResult>((resolve) => asks.push(resolve)),
      ...members,
    };
    const licence = { view: signal(shown), checkNow: () => new Promise<LicenceResult | null>(() => undefined) };
    const page = createLicencePage({ nav, licence, household: host });
    return { nav, page, asks, licence };
  };

  it('its row after Your TVs: Check now, Show, Your TVs, Get reminders by email, Close', () => {
    expect(licenceActions(view(), true, false, true)).toEqual(['check', 'show', 'tvs', 'mail', 'close']);
    expect(licenceActions(view(), true, true, true)).toEqual(['check', 'show', 'tvs', 'mail', 'buy', 'close']);
    expect(licenceActions(view(), true, true)).toEqual(['check', 'show', 'tvs', 'buy', 'close']);
    // A trial, a licence with no end (a One, a Home), no code kept here: no row.
    expect(licenceActions(view({ state: 'trial' }), true, false, true)).toEqual(['check', 'show', 'tvs', 'close']);
    expect(licenceActions(view({ ends: null }), true, false, true)).toEqual(['check', 'show', 'tvs', 'close']);
    expect(licenceActions(view({ household: false }), true, false, true)).toEqual(['check', 'join', 'close']);
  });

  it('OK on the row opens the screen, which asks the host\'s mail link', async () => {
    const { nav, page, asks } = pageWith(view());
    expect(page.mail).not.toBe(null);
    page.open();
    expect(nav.top.zone('actions')).toMatchObject({ count: 5 });
    for (let i = 0; i < 3; i += 1) nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ screen: LICENCE_SCREEN, index: 3 });
    nav.handle('OK');
    expect(nav.top.id).toBe(LICENCE_MAIL_SCREEN);
    expect(asks).toHaveLength(1);
    asks[0]!(ok());
    await settle();
    expect(page.mail!.code.value?.link).toBe(LINK);
    nav.handle('BACK');
    expect(nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('the row follows the view while the page is open', () => {
    const { nav, page, licence } = pageWith(view({ state: 'trial' }));
    page.open();
    expect(nav.top.zone('actions')).toMatchObject({ count: 4 });
    licence.view.value = view();
    expect(nav.top.zone('actions')).toMatchObject({ count: 5 });
  });

  it('no row, no screen, without the host\'s mail link or the API\'s base', () => {
    for (const members of [{ mailLink: undefined }, { base: undefined }] as Array<Partial<HouseholdHost>>) {
      const { nav, page } = pageWith(view(), members);
      expect(page.mail).toBe(null);
      page.open();
      expect(nav.top.zone('actions')).toMatchObject({ count: 4 });
    }
  });

  it('the page draws the row\'s words where it has one', () => {
    const labels = (mail: boolean) =>
      walk(LicencePageView({ i18n: en, view: view(), check: 'idle', clock: T0, button: () => idle, household: true, mail }))
        .filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['label'] === 'string')
        .map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);
    expect(labels(true)).toEqual([
      ['licence-check', 'Check now'],
      ['licence-show', 'Show the Lablo code'],
      ['licence-tvs', 'Your TVs'],
      ['licence-mail', 'Get reminders by email'],
      ['licence-close', 'Close'],
    ]);
    expect(labels(false).map(([id]) => id)).not.toContain('licence-mail');
  });
});

describe('"Get reminders by email" as drawn', () => {
  const code = { link: LINK, qr: encodeQr(LINK)! };

  it('ready: says to scan the QR, what the address is for and that a mail confirms it; the QR; Close', () => {
    const tree = MailScreenView({ i18n: en, phase: 'ready', trouble: null, code, button: () => idle });
    expect(textOf(byTestId(tree, 'licence-mail-title'))).toBe('Get reminders by email');
    expect(linesOf(tree)).toEqual([
      "Scan the QR code with your phone's camera.",
      'On your phone, enter an email address. Lablo mails it 30 days and 7 days before your pass ends, and about nothing else.',
      'First a mail asks you to confirm the address. This TV never sees it.',
    ]);
    expect(walk(tree).filter((v) => v.type === QrCode).map((v) => propsOf(v)['code'])).toEqual([{ qr: code.qr, typed: 'Get reminders by email' }]);
    expect(buttonsOf(tree)).toEqual([['licence-mail-close', 'Close', undefined]]);
    expect([propsOf(tree)['data-phase'], propsOf(tree)['data-link']]).toEqual(['ready', LINK]);
    // Nothing around the QR turns it.
    for (const v of walk(tree)) expect(String(propsOf(v)['class'] ?? '')).not.toMatch(/mirror|flip/);
  });

  it('asking: a spinner and its line, no QR (not even an old one)', () => {
    const tree = MailScreenView({ i18n: en, phase: 'asking', trouble: null, code, button: () => idle });
    expect(walk(tree).filter((v) => v.type === Spinner).map((v) => propsOf(v)['label'])).toEqual(['Getting the QR code…']);
    expect(textOf(byTestId(tree, 'licence-mail-asking'))).toBe('Getting the QR code…');
    expect(walk(tree).some((v) => v.type === QrCode)).toBe(false);
    expect(propsOf(tree)['data-link']).toBe('');
  });

  it('failed: each trouble\'s line as an alert, "Try again" first and primary, then Close', () => {
    expect(MAIL_TROUBLES).toEqual({ code: 'licence.mailCode', network: 'licence.mailNetwork', unavailable: 'licence.mailUnavailable' });
    const words: Record<MailTrouble, string> = {
      code: "Lablo couldn't find this TV's Lablo code. Choose Check now, then try again.",
      network: "Lablo couldn't reach its server. Check this TV's internet connection, then try again.",
      unavailable: "Reminders by email aren't available right now. Try again later.",
    };
    for (const trouble of ['code', 'network', 'unavailable'] as const) {
      const tree = MailScreenView({ i18n: en, phase: 'failed', trouble, code: null, button: () => idle });
      const error = byTestId(tree, 'licence-mail-error')[0];
      expect([textOf(error), propsOf(error)['role'], propsOf(error)['data-trouble'], propsOf(error)['class']]).toEqual([words[trouble], 'alert', trouble, 'pair__text pair__error']);
      expect(buttonsOf(tree)).toEqual([
        ['licence-mail-again', 'Try again', 'primary'],
        ['licence-mail-close', 'Close', undefined],
      ]);
      expect(walk(tree).some((v) => v.type === QrCode)).toBe(false);
    }
  });

  it('in Arabic: every line and button in Arabic', () => {
    for (const [phase, trouble] of [
      ['ready', null],
      ['asking', null],
      ['failed', 'code'],
      ['failed', 'network'],
      ['failed', 'unavailable'],
    ] as const) {
      const tree = MailScreenView({ i18n: ar, phase, trouble, code, button: () => idle });
      expect(textOf(byTestId(tree, 'licence-mail-title'))).toMatch(ARABIC);
      for (const line of linesOf(tree)) expect(line, phase + ' ' + String(trouble)).toMatch(ARABIC);
      for (const [, label] of buttonsOf(tree)) expect(label).toMatch(ARABIC);
    }
  });
});
