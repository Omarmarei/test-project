import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { RemoteDriver } from './remote-driver';

/**
 * OK on the focused field (its input takes DOM focus: a TV's keyboard opens), the text typed on
 * the desktop keyboard, OK again. Keys aimed at the input never reach the focus engine.
 */
export async function typeInto(remote: RemoteDriver, root: Locator, field: string, text: string): Promise<void> {
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', `onboarding-${field}`);
  await remote.page.keyboard.type(text);
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', '');
}

export interface XtreamLogin {
  /** The panel's `host:port`, typed the way a user would (no `http://`). */
  readonly host: string;
  readonly username: string;
  readonly password: string;
}

/**
 * Onboarding by keys in the TV's language with an Xtream login, then "Start watching": the live
 * screen, its channels shown. `query` goes on the start URL (`locale=…`, `tier=low`).
 */
export async function addXtreamAndWatch(remote: RemoteDriver, login: XtreamLogin, query: string, loadTimeout = 20_000, consent: Consent = 'allow'): Promise<Locator> {
  return startWatching(remote, await fillXtream(remote, login, query, consent), loadTimeout);
}

/**
 * Onboarding by keys up to the Xtream form, filled, its "Add source" focused (RELAY step 30c2b);
 * `consent` answers setup's questions, `atQuestion` runs on each first.
 */
export async function fillXtream(remote: RemoteDriver, login: XtreamLogin, query: string, consent: Consent = 'allow', atQuestion?: AtQuestion): Promise<Locator> {
  const onboarding = await toSourceTypes(remote, query, consent, atQuestion);
  // An Xtream login.
  await toSourceRow(remote, 'xtream');
  await remote.go('OK', 'form/fields/0');
  await typeInto(remote, onboarding, 'server', login.host);
  await typeInto(remote, onboarding, 'username', login.username);
  await typeInto(remote, onboarding, 'password', login.password);
  // Three fields at first start (step 96f2): Done on the password lands on "Add source".
  await remote.expectFocus('form/actions/0');
  return onboarding;
}

/**
 * Onboarding by keys in the TV's language with an M3U link (typed the way a user would, without
 * `http://`), then "Start watching": the live screen, its channels shown (RELAY step 25b).
 */
export async function addM3uAndWatch(remote: RemoteDriver, link: string, query: string, loadTimeout = 20_000, consent: Consent = 'allow'): Promise<Locator> {
  const onboarding = await toSourceTypes(remote, query, consent);
  await toSourceRow(remote, 'm3u');
  await remote.go('OK', 'form/fields/0');
  await typeInto(remote, onboarding, 'playlist', link);
  await remote.expectFocus('form/fields/1');
  await remote.go('DOWN', 'form/fields/2');
  await remote.go('DOWN', 'form/actions/0');
  return startWatching(remote, onboarding, loadTimeout);
}

/**
 * The source screen's rows (step 96f1, S1): "Use your phone" first, then the Xtream login, the
 * M3U link and the backup code. The app can always pair and restore, so these never move in e2e.
 */
export const SOURCE_ROW = { phone: 0, xtream: 1, m3u: 2, restore: 3 } as const;

/** From the source screen's first row down to `row`, a key at a time. */
export async function toSourceRow(remote: RemoteDriver, row: keyof typeof SOURCE_ROW): Promise<void> {
  for (let i = 1; i <= SOURCE_ROW[row]; i += 1) await remote.go('DOWN', `source/types/${i}`);
}

/**
 * What setup's questions are answered: `allow` starts the trial (where it is asked about) and turns
 * the backup on, `not-now` says no to both, and both leave the usage reports off; `all` turns the
 * reports on too.
 */
export type Consent = 'allow' | 'not-now' | 'all';

/** Runs on each question's screen before it is answered (text-fit's look). */
export type AtQuestion = (screen: 'trial' | 'choices') => Promise<void>;

/**
 * From the first question on show to its last answer's OK: the trial's, only where the config locks
 * TVs, then "Your choices" (off when it opens, "Continue" focused). What comes next is the caller's
 * to expect. Setup asks them, and so does the start of a TV whose profile came back from a backup.
 */
export async function answerQuestions(remote: RemoteDriver, rtl: boolean, consent: Consent = 'allow', atQuestion?: AtQuestion, timeout = 10_000): Promise<void> {
  // (The screen before waits for the config a moment, to know whether a trial is at stake.)
  await expect.poll(() => remote.focusPath(), { timeout, message: 'a question of setup should show' }).toMatch(/^(trial|choices)\/actions\/0$/);
  if ((await remote.focusPath()) === 'trial/actions/0') {
    await remote.expectFocus('trial/actions/0');
    if (atQuestion !== undefined) await atQuestion('trial');
    if (consent === 'not-now') await remote.go(rtl ? 'LEFT' : 'RIGHT', 'trial/actions/1');
    await remote.go('OK', 'choices/actions/0');
  }
  await remote.expectFocus('choices/actions/0');
  for (const id of ['choice-backup', 'choice-reports']) await expect(remote.page.getByTestId(id)).toHaveAttribute('data-on', 'false');
  if (atQuestion !== undefined) await atQuestion('choices');
  if (consent !== 'not-now') {
    await remote.go('UP', 'choices/rows/1');
    if (consent === 'all') await turnOn(remote, 'choice-reports');
    await remote.go('UP', 'choices/rows/0');
    await turnOn(remote, 'choice-backup');
    await remote.go('DOWN', 'choices/rows/1');
    await remote.go('DOWN', 'choices/actions/0');
  }
  await remote.press('OK');
}

async function turnOn(remote: RemoteDriver, id: string): Promise<void> {
  await remote.press('OK');
  await expect(remote.page.getByTestId(id)).toHaveAttribute('data-on', 'true');
}

/** From the terms' first key point to "I agree" and its OK. What comes next is the caller's to expect. */
export async function agree(remote: RemoteDriver, rtl: boolean): Promise<void> {
  await remote.expectFocus('agree/points/0');
  await remote.go(rtl ? 'LEFT' : 'RIGHT', 'agree/actions/0');
  await remote.press('OK');
}

/**
 * From OK on the language to "New here": the terms, which a TV that agreed to them before isn't asked
 * again, and the question about its data's country on a TV of Egypt's or Oman's store (a yes;
 * agreement.spec.ts walks both).
 */
export async function pastTerms(remote: RemoteDriver, rtl: boolean): Promise<void> {
  const next = async (screens: RegExp): Promise<string | null> => {
    await expect.poll(() => remote.focusPath(), { timeout: 10_000, message: 'the terms, or what comes after them' }).toMatch(screens);
    return remote.focusPath();
  };
  if ((await next(/^(agree\/points|abroad\/actions|used\/rows)\/0$/)) === 'agree/points/0') await agree(remote, rtl);
  if ((await next(/^(abroad\/actions|used\/rows)\/0$/)) === 'abroad/actions/0') await remote.press('OK');
  await remote.expectFocus('used/rows/0');
}

/** From the language screen, the TV's language focused, to the source types: the terms, "New here", the questions. */
export async function fromLanguage(remote: RemoteDriver, rtl: boolean, consent: Consent = 'allow', atQuestion?: AtQuestion): Promise<void> {
  await remote.press('OK');
  await pastTerms(remote, rtl);
  await remote.press('OK');
  await answerQuestions(remote, rtl, consent, atQuestion);
  await remote.expectFocus('source/types/0');
}

/** The language screen of the start URL with `query`, the TV's language focused. */
async function openSetup(remote: RemoteDriver, query: string): Promise<Locator> {
  await remote.page.goto(`${remote.start}?${query}`);
  const onboarding = remote.page.getByTestId('onboarding');
  await expect(onboarding).toHaveAttribute('data-ready', 'true');
  // The TV's language is focused first, in LANGUAGES' order (en, ar, fr, es; steps 84c and 84d).
  const at = /locale=ar/.test(query) ? 1 : /locale=fr/.test(query) ? 2 : /locale=es/.test(query) ? 3 : 0;
  await remote.expectFocus(`language/languages/${at}`);
  return onboarding;
}

/** A TV whose data was wiped, at its next start: the TV's language, then "I used Lablo on this TV before", which looks for its backup. */
export async function lookForBackup(remote: RemoteDriver, query: string): Promise<void> {
  await openSetup(remote, query);
  await remote.press('OK');
  await pastTerms(remote, /locale=ar/.test(query));
  await remote.go('DOWN', 'used/rows/1');
  await remote.go('OK', 'looking/actions/0');
}

/** "Welcome back" after a restore, OK on it, then what the TV is asked (its answers are in no backup). What comes next is the caller's to expect. */
export async function welcomeBack(remote: RemoteDriver, rtl: boolean, consent: Consent = 'allow', atQuestion?: AtQuestion): Promise<void> {
  await expect(remote.page.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome', { timeout: 30_000 });
  await remote.press('OK');
  await answerQuestions(remote, rtl, consent, atQuestion);
}

/** The start URL with `query`, then the TV's language and `fromLanguage`: the source types. */
export async function toSourceTypes(remote: RemoteDriver, query: string, consent: Consent = 'allow', atQuestion?: AtQuestion): Promise<Locator> {
  const onboarding = await openSetup(remote, query);
  await fromLanguage(remote, /locale=ar/.test(query), consent, atQuestion);
  return onboarding;
}

/**
 * On onboarding's done screen, the focus is on "Start watching", first, whether or not the screen
 * offers a PIN (RELAY step 96g1, U2: "Set a PIN now" is second).
 */
export async function toStartButton(remote: RemoteDriver, onboarding: Locator): Promise<void> {
  await expect(onboarding).toHaveAttribute('data-screen', 'done');
  await remote.expectFocus('done/actions/0');
}

/**
 * OK on the focused "Add" (or "Try again"): the source loads, then "Start watching" opens the live screen. `atDone`
 * runs on the done screen first (text-fit's look at it, step 96j1).
 */
export async function startWatching(remote: RemoteDriver, onboarding: Locator, loadTimeout: number, atDone?: () => Promise<unknown>): Promise<Locator> {
  const { page } = remote;
  await remote.press('OK');
  await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: loadTimeout });
  await toStartButton(remote, onboarding);
  if (atDone !== undefined) await atDone();
  await remote.press('OK');
  const live = page.getByTestId('live');
  await expect(live).toHaveAttribute('data-status', 'ready');
  await remote.expectFocus('live/channels/0');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return live;
}

/** Waits until the live screen's data requests have all answered (the focus's 600 ms wait included). */
export async function settled(root: Locator, timeout = 10_000): Promise<void> {
  await expect(root).toHaveAttribute('data-pending', '0', { timeout });
}

export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}
