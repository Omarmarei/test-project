import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { RemoteDriver } from './remote-driver';

/** Playing once by keys, for what waits for a first play (tips.spec.ts, who-intro.spec.ts). */

/** The stored profile's field `name` (`null`: none). */
export function profileField(page: Page, name: string): Promise<unknown> {
  return page.evaluate(
    (field) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            resolve((req.result as { doc?: Record<string, unknown> } | undefined)?.doc?.[field] ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
    name,
  );
}

/** Plays the list's focused channel, then Back to the list: the profile's channels played last (`channels`) has it. */
export async function playOnce(page: Page, remote: RemoteDriver): Promise<void> {
  await remote.press('OK');
  await remote.expectFocus('player/actions/1', 20_000);
  await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1', { timeout: 20_000 });
  await expect
    .poll(async () => {
      const played = await profileField(page, 'channels');
      return Array.isArray(played) ? played.length : 0;
    })
    .toBe(1);
  await remote.press('BACK');
  await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\/channels\//);
}

/**
 * A start after a play: the player opens again on the last channel; `inPlayer` runs while it is open; Back closes it
 * (the offer waits for that).
 */
export async function startAfterPlay(page: Page, remote: RemoteDriver, url: string, inPlayer?: () => Promise<void>): Promise<void> {
  await page.goto(url);
  // The player drawn with its focus first (text-fit.spec.ts' wait: a Back on the engine's focus alone is lost).
  await remote.expectFocus('player/actions/1', 20_000);
  await inPlayer?.();
  await remote.press('BACK');
  await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\/channels\//);
}
