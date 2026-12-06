import { expect } from '@playwright/test';
import type { SettingsItem } from '../apps/tv/src/settings/settings-items';
import { SETTINGS_ITEMS } from '../apps/tv/src/settings/settings-items';
import type { RemoteDriver } from './remote-driver';

/**
 * The settings screen's rows by id (RELAY step 38d1). The order is the app's own
 * (`settings-items.ts`, which imports nothing), so a new row or a new order moves no spec.
 * In the e2e app every row shows but "Licence" (step 72b: only where the config's rule locks the
 * TV) and "Who's watching?" (step 81c3: only with more than one viewer), the last two
 * (`SETTINGS_SHOWN`); seven are in view and the list scrolls.
 */

export type { SettingsItem };

/** The rows a TV with one viewer can show, in screen order: the app's `SETTINGS_ITEMS` but the last, "Who's watching?" (step 81c3: only with more than one viewer). "Licence" is their last. */
export const SETTINGS_ROWS: readonly SettingsItem[] = SETTINGS_ITEMS.filter((item) => item !== 'viewers');

/** The rows shown where the lock is off and the TV has one viewer (every e2e start but a locking config's or a viewers spec's): all but the last two, "Licence" (step 72b) and "Who's watching?" (step 81c3). */
export const SETTINGS_SHOWN: readonly SettingsItem[] = SETTINGS_ITEMS.filter((item) => item !== 'licence' && item !== 'viewers');

/** The path the settings open on: their first row. */
export const SETTINGS_FIRST = 'settings/items/0';

/** A row's focus path. */
export function settingsRow(id: SettingsItem): string {
  return `settings/items/${SETTINGS_ITEMS.indexOf(id)}`;
}

/** From row `from` to row `to`, a row at a time: DOWN or UP, as the order has them. No key when they are the same row. */
export async function fromSettingsRow(remote: RemoteDriver, from: SettingsItem, to: SettingsItem): Promise<void> {
  const end = SETTINGS_ITEMS.indexOf(to);
  const step = end > SETTINGS_ITEMS.indexOf(from) ? 1 : -1;
  for (let i = SETTINGS_ITEMS.indexOf(from); i !== end; i += step) await remote.go(step === 1 ? 'DOWN' : 'UP', `settings/items/${i + step}`);
}

/**
 * From the live list: the header's "Settings" (UP lands on the header's last focused button, then
 * `next`, the key towards the reading end, to the last one), opening on the first row.
 */
export async function openSettings(remote: RemoteDriver, next: 'LEFT' | 'RIGHT'): Promise<void> {
  const focus = (): Promise<string> => remote.page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
  await remote.press('UP');
  await expect.poll(focus).toMatch(/^live\/header\/\d+$/);
  for (let i = Number((await focus()).split('/')[2]) + 1; i <= 5; i += 1) await remote.go(next, `live/header/${i}`);
  await remote.expectFocus('live/header/5');
  await remote.go('OK', SETTINGS_FIRST);
}

/** From the first row (the settings just opened): DOWN to row `id`, a row at a time. No key for the first row. */
export async function toSettingsRow(remote: RemoteDriver, id: SettingsItem): Promise<void> {
  await fromSettingsRow(remote, SETTINGS_ITEMS[0]!, id);
}
