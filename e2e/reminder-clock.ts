import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { slotMinutes } from '../apps/mock-provider/src/epg';
import type { Cell } from './guide-grid';
import { focused, readGrid } from './guide-grid';
import type { RemoteDriver } from './remote-driver';

/**
 * Keeping a test's reminder from coming due while the test is still busy with it (RELAY steps 91
 * and 90c0). A reminder alerts a minute before its programme starts, and the alert takes the focus.
 * Set in the minute before a slot's end (XX:59 on the mock's 30- and 60-minute channels), the next
 * programme's reminder was due at once and its alert took the next OK. CI saw it in
 * reminders.spec.ts at 15:59, and in text-fit's walk and reminders-page.spec.ts at XX:59.
 */
export const MINUTE = 60_000;
/** How far ahead of the page's clock a test's reminded programme must start. */
export const CLEAR = 3 * MINUTE;

/**
 * Where a test that installs `page.clock` starts it: `now`, unless `channel`'s next programme
 * starts within `CLEAR`. Its reminder, set some 20 s into the test, would then be due at once.
 * In that case the clock starts just after that programme's start, so the next one is a whole
 * slot away. The workers keep the real time, minutes behind; the tests' own jumps go an hour
 * ahead of them anyway.
 */
export function startTime(channel: Parameters<typeof slotMinutes>[0], now = Date.now()): number {
  const slot = slotMinutes(channel) * MINUTE;
  const next = Math.ceil(now / slot) * slot;
  return next - now < CLEAR ? next + 30_000 : now;
}

/**
 * For a test on the real clock (text-fit's walk): from the guide's focused cell, `forward` to the
 * first programme that starts at least `CLEAR` after the page's clock, so a reminder set on it
 * can't be due while the test is still in its details. Normally one press (the next programme);
 * two when the next one starts within `CLEAR`. Returns that programme's cell.
 */
export async function toRemindable(page: Page, remote: RemoteDriver, forward: Parameters<RemoteDriver['press']>[0]): Promise<Cell> {
  const read = async (): Promise<Cell> => focused(await readGrid(page, 'guide-screen', '.guide__header > *'));
  for (let press = 0; press < 3; press += 1) {
    const from = await read();
    await remote.press(forward);
    await expect.poll(async () => (await read()).start).toBeGreaterThanOrEqual(from.end);
    const cell = await read();
    const now = await page.evaluate(() => Date.now());
    if (cell.start * MINUTE - now >= CLEAR) return cell;
  }
  throw new Error(`no programme to come starts ${CLEAR / MINUTE} minutes ahead of the page's clock within three presses`);
}
