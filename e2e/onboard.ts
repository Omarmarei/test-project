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
export async function addXtreamAndWatch(remote: RemoteDriver, login: XtreamLogin, query: string, loadTimeout = 20_000): Promise<Locator> {
  return startWatching(remote, await fillXtream(remote, login, query), loadTimeout);
}

/**
 * Onboarding by keys up to the Xtream form, filled, its "Add source" focused (RELAY step 30c2b);
 * `consent` answers the TV's ID ("Allow" unless it says `not-now`, step 78x1b), `atConsent` runs before it.
 */
export async function fillXtream(remote: RemoteDriver, login: XtreamLogin, query: string, consent: Consent = 'allow', atConsent?: () => Promise<void>): Promise<Locator> {
  const onboarding = await toSourceTypes(remote, query, consent, atConsent);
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
export async function addM3uAndWatch(remote: RemoteDriver, link: string, query: string, loadTimeout = 20_000): Promise<Locator> {
  const onboarding = await toSourceTypes(remote, query);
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

/** The answer to the TV's ID at onboarding's consent screen. */
export type Consent = 'allow' | 'not-now';

/**
 * The start URL with `query`, then the TV's language, the disclaimer and "Allow" (or "Not now",
 * step 78x1b): the source types. `atConsent` runs on the consent screen (text-fit's look).
 */
export async function toSourceTypes(remote: RemoteDriver, query: string, consent: Consent = 'allow', atConsent?: () => Promise<void>): Promise<Locator> {
  const { page } = remote;
  await page.goto(`${remote.start}?${query}`);
  const onboarding = page.getByTestId('onboarding');
  await expect(onboarding).toHaveAttribute('data-ready', 'true');
  const ar = /locale=ar/.test(query);
  // The TV's language is focused first, in LANGUAGES' order (en, ar, fr, es; steps 84c and 84d).
  const at = ar ? 1 : /locale=fr/.test(query) ? 2 : /locale=es/.test(query) ? 3 : 0;
  await remote.expectFocus(`language/languages/${at}`);
  await remote.go('OK', 'disclaimer/actions/0');
  await remote.go('OK', 'consent/actions/0');
  if (atConsent !== undefined) await atConsent();
  if (consent === 'not-now') await remote.go(ar ? 'LEFT' : 'RIGHT', 'consent/actions/1');
  await remote.go('OK', 'source/types/0');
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
