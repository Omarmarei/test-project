import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import { LEGAL_CONTACT } from '@lablo/protocol/legal-common';
import { LICENCE_SEATS_MAX } from '@lablo/protocol/licence';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import { AR } from '../../i18n/ar';
import type { LicenceView } from '../licence-schedule';
import type { LicenceCheck } from './licence-page';
import { LICENCE_ACTIONS, LICENCE_SCREEN, LICENCE_SEAT_LIMIT, createLicencePage } from './licence-page';
import { LicencePageView, checkLine, licenceText } from './LicencePage';

// RELAY step 72b: Settings › "Licence", licence.js's page: the licence's state in words, and "Check now".

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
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
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};

function view(state: LicenceView['state'], fields: Partial<LicenceView> = {}): LicenceView {
  return { state, ends: null, reason: null, seats: 0, household: false, ahead: 0, ...fields };
}
const answer = (failure: LicenceResult['failure']): LicenceResult => ({ status: { state: 'trial', ends: null, reason: null, seats: 0, now: T0, changesAt: null }, token: failure === null ? 'fresh' : 'none', failure, household: false });

/** A licence source whose checks the test settles. */
function source(initial: LicenceView | null = view('trial', { ends: T0 + 12 * DAY })) {
  const shown = signal<LicenceView | null>(initial);
  const asks: Array<{ resolve: (r: LicenceResult | null) => void; reject: (e: unknown) => void }> = [];
  return {
    shown,
    asks,
    licence: {
      view: shown,
      checkNow: () => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ resolve, reject })),
    },
  };
}

function setup(initial?: LicenceView | null) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const s = source(initial);
  return { nav, ...s, page: createLicencePage({ nav, licence: s.licence }) };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Licence page’s state', () => {
  it('keeps its screen, its buttons and the seats’ limit by value', () => {
    expect(LICENCE_SCREEN).toBe('licence');
    // (No "Get reminders by email" since Q6, step 90b4b.)
    expect(LICENCE_ACTIONS).toEqual(['buy', 'allow', 'make', 'add', 'join', 'show', 'tvs', 'renew', 'refund', 'copy', 'check', 'close']);
    expect(LICENCE_SEAT_LIMIT).toBe(5);
    expect(LICENCE_SEAT_LIMIT).toBe(LICENCE_SEATS_MAX);
  });

  it('opens on "Check now", its two buttons in a row', () => {
    const { nav, page } = setup();
    page.open();
    expect(nav.top.id).toBe('licence');
    expect(nav.snapshot()).toMatchObject({ screen: 'licence', zone: 'actions', index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 });
    expect(page.check.value).toBe('idle');
    // The schedule's view, as it is.
    expect(page.view.value).toEqual(view('trial', { ends: T0 + 12 * DAY }));
  });

  it('checks on OK: "Checking…", then checked on a fresh token', async () => {
    const { nav, page, asks } = setup();
    page.open();
    nav.handle('OK');
    expect(page.check.value).toBe('checking');
    expect(asks).toHaveLength(1);
    // A second OK while it checks asks nothing more.
    nav.handle('OK');
    expect(asks).toHaveLength(1);
    asks[0]!.resolve(answer(null));
    await settle();
    expect(page.check.value).toBe('checked');
    // Again: another check.
    nav.handle('OK');
    expect(page.check.value).toBe('checking');
    expect(asks).toHaveLength(2);
  });

  it.each([
    ['a failed check', (ask: { resolve: (r: LicenceResult | null) => void; reject: (e: unknown) => void }) => ask.resolve(answer('network'))],
    ['no run (its worker died)', (ask: { resolve: (r: LicenceResult | null) => void; reject: (e: unknown) => void }) => ask.resolve(null)],
    ['a run that threw', (ask: { resolve: (r: LicenceResult | null) => void; reject: (e: unknown) => void }) => ask.reject(new Error('gone'))],
  ])('says it couldn’t check after %s', async (_name, settleIt) => {
    const { nav, page, asks } = setup();
    page.open();
    nav.handle('OK');
    settleIt(asks[0]!);
    await settle();
    expect(page.check.value).toBe('failed');
  });

  it('closes on "Close" and on Back, and opens again with no check’s line', async () => {
    const { nav, page, asks } = setup();
    page.open();
    nav.handle('OK');
    asks[0]!.resolve(answer(null));
    await settle();
    nav.handle('RIGHT');
    expect(nav.snapshot()).toMatchObject({ screen: 'licence', index: 1 });
    nav.handle('OK');
    expect(nav.top.id).toBe('settings');
    page.open();
    expect(page.check.value).toBe('idle');
    nav.handle('BACK');
    expect(nav.top.id).toBe('settings');
  });

  it('opens again with "Checking…" while a check from before still runs, then its answer', async () => {
    const { nav, page, asks } = setup();
    page.open();
    nav.handle('OK');
    nav.handle('BACK');
    page.open();
    expect(page.check.value).toBe('checking');
    asks[0]!.resolve(answer('timeout'));
    await settle();
    expect(page.check.value).toBe('failed');
  });
});

describe('the Licence page’s words', () => {
  it('says a trial’s days left and its end’s date', () => {
    const text = licenceText(en, view('trial', { ends: T0 + 12 * DAY }), T0);
    expect(text.heading).toBe('Free trial');
    expect(text.line).toBe(`12 days left, until ${en.date(new Date(T0 + 12 * DAY), 'full')}.`);
    expect(text.seats).toBeNull();
    expect(licenceText(en, view('trial', { ends: T0 + 1 }), T0).line).toBe(`1 day left, until ${en.date(new Date(T0 + 1), 'full')}.`);
    // Counted on the trusted clock (the view's `ahead`).
    expect(licenceText(en, view('trial', { ends: T0 + 12 * DAY, ahead: 2 * DAY }), T0).line).toBe(`10 days left, until ${en.date(new Date(T0 + 12 * DAY), 'full')}.`);
    // Past its end (the worker's run locks it next): ended.
    expect(licenceText(en, view('trial', { ends: T0 }), T0).line).toBe('Your free trial has ended.');
  });

  it('says a pass’s end, with its days in its last 30', () => {
    const near = licenceText(en, view('licensed', { ends: T0 + 30 * DAY, seats: 2, kind: 'pass' }), T0);
    expect(near.heading).toBe('1-year pass');
    expect(near.line).toBe(`30 days left, until ${en.date(new Date(T0 + 30 * DAY), 'full')}.`);
    expect(near.seats).toBe('TVs on your Lablo code: 2 of 5');
    const far = licenceText(en, view('licensed', { ends: T0 + 30 * DAY + 1, seats: 1, kind: 'pass' }), T0);
    expect(far.line).toBe(`Until ${en.date(new Date(T0 + 30 * DAY + 1), 'full')}.`);
    expect(far.seats).toBe('TVs on your Lablo code: 1 of 5');
    // Past its end (the worker's run locks it next): the pass's words, not the trial's.
    expect(licenceText(en, view('licensed', { ends: T0 - 1, kind: 'pass' }), T0).line).toBe('Your pass has ended.');
  });

  it('names a One and a Home (decision 20, step 90b3): what each covers, for as long as Lablo is offered (legal Task 10: never "no end date")', () => {
    expect(licenceText(en, view('licensed', { seats: 3, kind: 'one', code: { kind: 'one', ones: 1 } }), T0)).toEqual({
      heading: 'One licence',
      line: 'It covers this TV, for as long as we offer Lablo for it.',
      seats: 'TVs on your Lablo code: 3 of 5',
      elsewhere: null,
    });
    expect(licenceText(en, view('licensed', { seats: 5, kind: 'home', code: { kind: 'home' } }), T0)).toEqual({
      heading: 'Home licence',
      line: 'It covers all your TVs, up to 5, for as long as we offer Lablo for them.',
      seats: 'TVs on your Lablo code: 5 of 5',
      elsewhere: null,
    });
  });

  it('says when the code’s One covers another TV (or its Ones other TVs), in the trial or locked only (step 90b3)', () => {
    const one = { kind: 'one', ones: 1 } as const;
    const two = { kind: 'one', ones: 2 } as const;
    expect(licenceText(en, view('trial', { ends: T0 + DAY, seats: 2, code: one }), T0).elsewhere).toBe("Your Lablo code's One licence (1 TV) covers another TV.");
    expect(licenceText(en, view('locked', { reason: 'over', seats: 3, code: two }), T0)).toEqual({
      heading: 'Lablo is locked',
      line: 'Your free trial has ended.',
      seats: 'TVs on your Lablo code: 3 of 5',
      elsewhere: "Your Lablo code's One licences (1 TV each) cover other TVs.",
    });
    // Licensed (this TV's own One, a Home), exempt, a code holding a Home or a pass, or nothing: none.
    for (const shown of [view('licensed', { kind: 'one', code: one }), view('exempt', { code: one }), view('trial', { ends: T0 + DAY, code: { kind: 'home' } }), view('locked', { code: { kind: 'pass', until: T0 } }), view('trial', { ends: T0 + DAY })]) {
      expect(licenceText(en, shown, T0).elsewhere, JSON.stringify(shown)).toBeNull();
    }
    expect(licenceText(ar, view('trial', { ends: T0 + DAY, code: one }), T0).elsewhere).toBe('ترخيص التلفاز الواحد على رمز لابلو يغطي تلفازًا آخر.');
  });

  it('says why it is locked', () => {
    expect(licenceText(en, view('locked', { reason: 'over', seats: 3 }), T0)).toEqual({ heading: 'Lablo is locked', line: 'Your free trial has ended.', seats: 'TVs on your Lablo code: 3 of 5', elsewhere: null });
    expect(licenceText(en, view('locked', { reason: 'unchecked' }), T0)).toEqual({
      heading: 'Lablo is locked',
      line: "Lablo couldn't check your licence for too long. Connect the TV to the internet, then choose Check now.",
      seats: null,
      elsewhere: null,
    });
    // A licence on a TV with no internet for more than 60 days.
    expect(licenceText(en, view('locked', { reason: 'unchecked', overdue: true }), T0).line).toBe('This TV has had no internet for more than 60 days. Connect it, then choose Check now: your licence is still yours.');
    // A TV with no free trial (step 78x1b).
    expect(licenceText(en, view('locked', { reason: 'no-trial' }), T0)).toEqual({ heading: 'Lablo is locked', line: "You chose not to use this TV's ID at setup, so it has no free trial.", seats: null, elsewhere: null });
    expect(licenceText(ar, view('locked', { reason: 'no-trial' }), T0).line).toBe('اخترت عدم استخدام معرّف هذا التلفاز عند الإعداد، فليست له فترة تجريبية مجانية.');
    // A used TV: its trial went before (terms 12.5); only a lock `over` says so.
    expect(licenceText(en, view('locked', { reason: 'over', before: true }), T0).line).toBe('This TV had its free trial before, perhaps with an earlier owner.');
    expect(licenceText(ar, view('locked', { reason: 'over', before: true }), T0).line).toBe(AR['licence.trialBefore']);
    expect(licenceText(en, view('locked', { reason: 'unchecked', before: true }), T0).line).toBe("Lablo couldn't check your licence for too long. Connect the TV to the internet, then choose Check now.");
  });

  it('says that a licence from a stopped code ends, on which day and where to write (terms 9.3, legal Task 13), for a One, a Home and a pass', () => {
    const until = T0 + 20 * 86_400_000;
    const notice = { kind: 'stopping', until } as const;
    const date = en.date(new Date(until), 'full');
    const words = `This licence came from a code that was sold against our terms, so it ends on ${date}. Until then, write to ${LEGAL_CONTACT}, tell us where the offer came from, and remove the sources that came with it. If we were paid for the code, we give you a new one or pay back what we received for it.`;
    expect(licenceText(en, view('licensed', { kind: 'home', notice }), T0)).toEqual({ heading: 'Home licence', line: words, seats: null, elsewhere: null });
    expect(licenceText(en, view('licensed', { kind: 'one', notice }), T0).line).toBe(words);
    expect(licenceText(en, view('licensed', { kind: 'pass', ends: until + 86_400_000, notice }), T0).line).toBe(words);
    expect(licenceText(ar, view('licensed', { kind: 'home', notice }), T0).line).toContain(LEGAL_CONTACT);
    expect(licenceText(en, view('licensed', { kind: 'home' }), T0).line).not.toBe(words);
  });

  it('says a warning’s reason, its date, what may follow and where to write (terms 20.3, legal Task 13), in any state; a locked TV keeps its own line first', () => {
    const until = T0 + 14 * 86_400_000;
    const date = en.date(new Date(until), 'full');
    const after = `Please put this right by ${date}. If it goes on, we may block this TV or end its licence. If you think this is a mistake, write to ${LEGAL_CONTACT} with this TV's number.`;
    const warn = (why: 'order' | 'notice' | 'security' | 'misuse') => ({ kind: 'warn', why, until }) as const;
    expect(licenceText(en, view('licensed', { kind: 'home', notice: warn('misuse') }), T0)).toEqual({ heading: 'Home licence', line: `We have seen misuse on this TV, as our terms describe it. ${after}`, seats: null, elsewhere: null });
    expect(licenceText(en, view('trial', { ends: T0 + 30 * 86_400_000, notice: warn('notice') }), T0).line).toBe(`We have a notice, or facts we hold, that a source used on this TV offers content without the right to do so. ${after}`);
    expect(licenceText(en, view('exempt', { notice: warn('security') }), T0).line).toBe(`A use of Lablo on this TV puts the security of its users, of Lablo or of others at risk. ${after}`);
    expect(licenceText(en, view('locked', { reason: 'over', notice: warn('order') }), T0).line).toBe(`Your free trial has ended. An official order or a law obliges us to ask you to stop a use of Lablo on this TV. ${after}`);
    expect(licenceText(ar, view('licensed', { kind: 'one', notice: warn('misuse') }), T0).line).toBe(`${AR['licence.warnMisuse']} ${AR['licence.warnUntil'].replace('{date}', ar.date(new Date(until), 'full')).replace('{email}', LEGAL_CONTACT)}`);
  });

  it('says that our server is down, in place of the failed check’s line, on a TV with a licence only; never with a lock', () => {
    const page = (shown: LicenceView, check: LicenceCheck = 'idle') => LicencePageView({ i18n: en, view: shown, check, clock: T0, button: () => idle });
    const words = "Lablo's server isn't answering. There is nothing to do: your licence goes on.";
    const down = view('licensed', { kind: 'home', reach: 'us-down' });
    for (const check of ['idle', 'failed'] as const) {
      expect(textOf(byTestId(page(down, check), 'licence-us-down')), check).toBe(words);
      expect(byTestId(page(down, check), 'licence-check-line'), check).toHaveLength(0);
    }
    expect(byTestId(page(down, 'checking'), 'licence-check-line')).toHaveLength(1);
    const none = [view('licensed', { kind: 'home', reach: 'answered' }), view('licensed', { kind: 'home', reach: 'checking' }), view('licensed', { kind: 'home' }), view('locked', { reason: 'unchecked', overdue: true, reach: 'no-internet' }), view('locked', { reason: 'over', reach: 'us-down' }), view('trial', { ends: T0 + DAY, reach: 'us-down' }), view('exempt', { reach: 'us-down' })];
    for (const shown of none) {
      expect(byTestId(page(shown, 'failed'), 'licence-us-down'), JSON.stringify(shown)).toHaveLength(0);
      expect(textOf(byTestId(page(shown, 'failed'), 'licence-check-line')), JSON.stringify(shown)).toBe("Lablo couldn't check it. Try again later.");
    }
    expect(textOf(byTestId(LicencePageView({ i18n: ar, view: down, check: 'idle', clock: T0, button: () => idle }), 'licence-us-down'))).toBe(AR['licence.usDown']);
  });

  it('says the lock is off here, or that it hasn’t checked yet', () => {
    expect(licenceText(en, view('exempt'), T0)).toEqual({ heading: 'No licence needed', line: 'Lablo needs no licence here for now. It locks only if this TV goes 42 days without reaching our server.', seats: null, elsewhere: null });
    expect(licenceText(en, null, T0)).toEqual({ heading: 'Checking your licence', line: "Lablo hasn't checked your licence yet.", seats: null, elsewhere: null });
  });

  it('speaks Arabic, with its plural forms', () => {
    const when = ar.date(new Date(T0 + 12 * DAY), 'full');
    expect(licenceText(ar, view('trial', { ends: T0 + 12 * DAY }), T0)).toEqual({ heading: 'الفترة التجريبية المجانية', line: `تبقّى 12 يومًا، حتى ${when}.`, seats: null, elsewhere: null });
    expect(licenceText(ar, view('trial', { ends: T0 + 2 * DAY }), T0).line).toBe(`تبقّى يومان، حتى ${ar.date(new Date(T0 + 2 * DAY), 'full')}.`);
    expect(licenceText(ar, view('trial', { ends: T0 + 3 * DAY }), T0).line).toBe(`تبقّى 3 أيام، حتى ${ar.date(new Date(T0 + 3 * DAY), 'full')}.`);
    expect(licenceText(ar, view('licensed', { seats: 2, kind: 'home' }), T0)).toEqual({ heading: 'ترخيص لكل أجهزة التلفاز', line: 'يغطي كل أجهزة التلفاز لديك، حتى 5، ما دمنا نتيح لابلو لها.', seats: 'أجهزة التلفاز على رمز لابلو: 2 من 5', elsewhere: null });
  });

  it('words the header’s chip (main’s catalog: a trial reads as a trial, a pass as a pass, step 96h1; short enough for Arabic with Larger text)', () => {
    expect([1, 2, 12, 42].map((n) => en.t('licence.chip', { n }))).toEqual(['Free trial: 1 day', 'Free trial: 2 days', 'Free trial: 12 days', 'Free trial: 42 days']);
    expect([1, 2, 30].map((n) => en.t('licence.chipPass', { n }))).toEqual(['1-year pass: 1 day', '1-year pass: 2 days', '1-year pass: 30 days']);
    expect([1, 2, 3, 12, 100].map((n) => ar.t('licence.chip', { n }))).toEqual(['تجربة مجانية: يوم واحد', 'تجربة مجانية: يومان', 'تجربة مجانية: 3 أيام', 'تجربة مجانية: 12 يومًا', 'تجربة مجانية: 100 يوم']);
    expect([1, 2, 3, 12].map((n) => ar.t('licence.chipPass', { n }))).toEqual(['ترخيص لمدة سنة: يوم واحد', 'ترخيص لمدة سنة: يومان', 'ترخيص لمدة سنة: 3 أيام', 'ترخيص لمدة سنة: 12 يومًا']);
  });

  it('says the check’s state', () => {
    expect(checkLine(en, 'idle')).toBeNull();
    expect(checkLine(en, 'checking')).toBe('Checking…');
    expect(checkLine(en, 'checked')).toBe('Checked just now.');
    expect(checkLine(en, 'failed')).toBe("Lablo couldn't check it. Try again later.");
  });
});

describe('the Licence page as drawn', () => {
  it('draws the title, the state, its line, the seats, the check’s line and the two buttons', () => {
    const tree = LicencePageView({ i18n: en, view: view('licensed', { ends: T0 + 3 * DAY, seats: 2, kind: 'pass' }), check: 'failed', clock: T0, button: () => idle });
    expect(propsOf(byTestId(tree, 'licence')[0])['data-state']).toBe('licensed');
    expect(propsOf(byTestId(tree, 'licence')[0])['data-check']).toBe('failed');
    expect(textOf(byTestId(tree, 'licence-title'))).toBe('Licence');
    expect(textOf(byTestId(tree, 'licence-heading'))).toBe('1-year pass');
    expect(textOf(byTestId(tree, 'licence-line'))).toBe(`3 days left, until ${en.date(new Date(T0 + 3 * DAY), 'full')}.`);
    expect(textOf(byTestId(tree, 'licence-seats'))).toBe('TVs on your Lablo code: 2 of 5');
    expect(byTestId(tree, 'licence-elsewhere')).toHaveLength(0);
    expect(byTestId(tree, 'licence-upgrade-line')).toHaveLength(0);
    expect(textOf(byTestId(tree, 'licence-check-line'))).toBe("Lablo couldn't check it. Try again later.");
    expect(propsOf(byTestId(tree, 'licence-check-line')[0])['data-tone']).toBe('warn');
    // The buttons (their `testId`, which the Button puts on its element).
    const buttons = walk(tree).filter((v) => typeof propsOf(v)['testId'] === 'string');
    expect(buttons.map((b) => [propsOf(b)['testId'], propsOf(b)['label'], propsOf(b)['variant']])).toEqual([
      // No Buy here: no primary button (step 96k2, T3: Buy is the primary one).
      ['licence-check', 'Check now', undefined],
      ['licence-close', 'Close', undefined],
    ]);
  });

  it('draws the line that the code’s One covers another TV between the state’s line and the seats (step 90b3), then how to watch here (step 96m3, T7)', () => {
    const tree = LicencePageView({ i18n: en, view: view('trial', { ends: T0 + DAY, seats: 2, code: { kind: 'one', ones: 1 } }), check: 'idle', clock: T0, button: () => idle });
    expect(textOf(byTestId(tree, 'licence-elsewhere'))).toBe("Your Lablo code's One licence (1 TV) covers another TV.");
    expect(textOf(byTestId(tree, 'licence-upgrade-line'))).toBe('Upgrade to Home to watch on this TV too.');
    const order = walk(tree)
      .map((v) => propsOf(v)['data-testid'])
      .filter((id) => id === 'licence-line' || id === 'licence-elsewhere' || id === 'licence-upgrade-line' || id === 'licence-seats');
    expect(order).toEqual(['licence-line', 'licence-elsewhere', 'licence-upgrade-line', 'licence-seats']);
    // Not on a TV a licence covers, nor on a code holding a Home, nor with an old view that names no code.
    const none = [
      view('licensed', { ends: null, seats: 2, kind: 'one', code: { kind: 'one', ones: 1 } }),
      view('trial', { ends: T0 + DAY, seats: 2, code: { kind: 'home' } }),
      view('trial', { ends: T0 + DAY, seats: 2 }),
    ];
    for (const shown of none) expect(byTestId(LicencePageView({ i18n: en, view: shown, check: 'idle', clock: T0, button: () => idle }), 'licence-upgrade-line')).toHaveLength(0);
  });

  it('draws no seats’ line with none, no check’s line before a check, and the unknown state', () => {
    const tree = LicencePageView({ i18n: en, view: null, check: 'idle', clock: T0, button: () => idle });
    expect(propsOf(byTestId(tree, 'licence')[0])['data-state']).toBe('unknown');
    expect(byTestId(tree, 'licence-seats')).toHaveLength(0);
    expect(byTestId(tree, 'licence-check-line')).toHaveLength(0);
    const checking = LicencePageView({ i18n: en, view: null, check: 'checking', clock: T0, button: () => idle });
    expect(propsOf(byTestId(checking, 'licence-check-line')[0])['data-tone']).toBe('info');
  });

  it('pseudo-localizes in en-XA', () => {
    const tree = LicencePageView({ i18n: xa, view: view('exempt'), check: 'idle', clock: T0, button: () => idle });
    expect(textOf(byTestId(tree, 'licence-heading'))).not.toBe('No licence needed');
    expect(textOf(byTestId(tree, 'licence-heading')).length).toBeGreaterThan('No licence needed'.length);
  });
});
