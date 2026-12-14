import { expect } from '@playwright/test';
import type { SettingsItem } from '../apps/tv/src/settings/settings-items';
import { SETTINGS_ITEMS, settingsOrder } from '../apps/tv/src/settings/settings-items';
import type { RemoteDriver } from './remote-driver';

/**
 * The settings screen's rows by id (RELAY step 38d1). The order is the app's own
 * (`settings-items.ts`, which imports nothing: `settingsOrder`, step 96d), so a new row or a new
 * order moves no spec. In the e2e app every row shows but "Licence" (step 72b: only where the
 * config's rule locks the TV; on top in the trial or the lock, step 96d) and "Who's watching?"
 * (step 81c3: only with more than one viewer, under "Profiles"); six rows are in view with their
 * section headings, and the list scrolls.
 *
 * The walks (`toSettingsRow`, `fromSettingsRow`) read the order the app shows from the list
 * (`data-items`), so they hold in every licence state; `settingsRow` takes the order a spec is in.
 */

export type { SettingsItem };

/** The rows shown where the lock is off and the TV has one viewer (every e2e start but a locking config's or a viewers spec's). */
export const SETTINGS_SHOWN: readonly SettingsItem[] = settingsOrder((item) => item !== 'licence' && item !== 'viewers', false);

/** The rows where the config's rule locks the TV and it has one viewer, once it has a licence: "Licence" in "This TV". */
export const SETTINGS_ROWS: readonly SettingsItem[] = settingsOrder((item) => item !== 'viewers', false);

/** The same rows in the trial or the lock (step 96d, T3): "Licence" on top. */
export const SETTINGS_TRIAL: readonly SettingsItem[] = settingsOrder((item) => item !== 'viewers', true);

/** The path the settings open on: their first row. */
export const SETTINGS_FIRST = 'settings/items/0';

/** A row's focus path in `rows` (default: no "Licence", one viewer). */
export function settingsRow(id: SettingsItem, rows: readonly SettingsItem[] = SETTINGS_SHOWN): string {
  const index = rows.indexOf(id);
  if (index < 0) throw new Error(`settings row ${id} is not in ${rows.join(' ')}`);
  return `settings/items/${index}`;
}

/** The rows as the open settings list shows them (its `data-items`, worked out at its opening). */
export async function shownSettingsRows(remote: RemoteDriver): Promise<readonly SettingsItem[]> {
  const items = await remote.page.locator('[data-testid="settings"] .settings__items').getAttribute('data-items');
  expect(items, 'the settings list is open').not.toBeNull();
  const rows = (items ?? '').split(' ') as SettingsItem[];
  for (const row of rows) expect(SETTINGS_ITEMS).toContain(row);
  return rows;
}

/**
 * `intent` on a page over the settings (BACK, or OK on its "Close"), landing on row `id` of the
 * list as it shows (its order is the one at its opening: "Licence" stays on top when a licence
 * arrives on its page, step 96d).
 */
export async function goSettingsRow(remote: RemoteDriver, intent: 'BACK' | 'OK', id: SettingsItem): Promise<void> {
  await remote.press(intent);
  await remote.expectFocus(settingsRow(id, await shownSettingsRows(remote)));
}

/** From row `from` to row `to`, a row at a time: DOWN or UP, as the open list has them. No key when they are the same row. */
export async function fromSettingsRow(remote: RemoteDriver, from: SettingsItem, to: SettingsItem): Promise<void> {
  const rows = await shownSettingsRows(remote);
  const start = rows.indexOf(from);
  const end = rows.indexOf(to);
  expect(start, `row ${from} is shown`).toBeGreaterThanOrEqual(0);
  expect(end, `row ${to} is shown`).toBeGreaterThanOrEqual(0);
  const step = end > start ? 1 : -1;
  for (let i = start; i !== end; i += step) await remote.go(step === 1 ? 'DOWN' : 'UP', `settings/items/${i + step}`);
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
  const rows = await shownSettingsRows(remote);
  await fromSettingsRow(remote, rows[0]!, id);
}
