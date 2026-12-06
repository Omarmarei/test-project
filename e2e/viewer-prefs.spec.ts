import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';

/**
 * Each viewer's player choices (RELAY step 81f), on the mock's panel, in en-US and ar-SA.
 *
 * Checked: with two viewers, the second, with no choices yet, sees none of the main viewer's
 * languages or size on Settings › "Player", with the TV's picture and clock; its audio language
 * goes to its own data and the clock it turns off to the TV's options; at the next start the main
 * viewer has its own languages and size back, and the clock off. The captions' rows and the
 * projection's other cases are unit-tested (viewers.test.ts, query-service-viewers.test.ts).
 */
let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace('http://', '');
});

test.afterAll(async () => {
  await app.close();
});

const VIEWERS = [
  { id: 'main', name: null, colour: 0, kind: 'adult' },
  { id: 'two', name: null, colour: 4, kind: 'adult', data: { favourites: [], progress: {}, shows: {}, channels: [] } },
];
/** The main viewer's choices, and the TV's picture and clock (no channel played last: the start stays on the live screen). */
const PLAYER = { last: null, containers: {}, redirects: {}, tracks: {}, subtitleSize: 'l', picture: 'zoom', audioLang: 'en', subtitleLang: 'ar', options: { clock: 'on' } };
const ROWS = ['audio', 'subtitles', 'size', 'picture', 'clock'] as const;

/** Each row's value as stored (`data-value`). */
function values(page: Page): Promise<(string | null)[]> {
  return Promise.all(ROWS.map((row) => page.getByTestId(`player-settings-${row}`).getAttribute('data-value')));
}

/** The stored document's player choices: the main viewer's (`player`), the TV's clock, and the second viewer's `prefs`. */
function stored(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const doc = (req.result as { doc: { player: Record<string, unknown>; viewers: { data?: { prefs?: unknown } }[] } }).doc;
            const options = (doc.player['options'] ?? {}) as Record<string, unknown>;
            resolve({ audioLang: doc.player['audioLang'] ?? null, subtitleSize: doc.player['subtitleSize'] ?? null, clock: options['clock'] ?? null, two: doc.viewers[1]?.data?.prefs ?? null });
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';

  async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
    await settled(page.getByTestId('live'));
  }

  /** From the live list: Settings › "Player", on its first row. */
  async function playerPage(remote: RemoteDriver): Promise<void> {
    await openSettings(remote, next);
    await toSettingsRow(remote, 'player');
    await remote.go('OK', 'player-settings/rows/0');
  }

  test(`each viewer has its own subtitles and audio language, and the TV its own picture and clock (${locale}, step 81f)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { viewers: VIEWERS, player: PLAYER }, `/?locale=${locale}`);

    await test.step("the second viewer, with no choices yet: none of the main viewer's, the TV's picture and clock", async () => {
      await remote.expectFocus('who/viewers/0', 20_000);
      await remote.go(next, 'who/viewers/1');
      await remote.press('OK');
      await onLive(page, remote);
      await playerPage(remote);
      expect(await values(page)).toEqual(['app', 'off', 'm', 'zoom', 'on']);
    });

    await test.step('its audio language goes to its own data, the clock it turns off to the TV', async () => {
      await remote.press('OK');
      await expect(page.getByTestId('player-settings-audio')).toHaveAttribute('data-value', 'ar');
      for (let row = 1; row <= 4; row += 1) await remote.go('DOWN', `player-settings/rows/${row}`);
      await remote.press('OK');
      await expect(page.getByTestId('player-settings-clock')).toHaveAttribute('data-value', 'off');
      await expect.poll(() => stored(page)).toEqual({ audioLang: 'en', subtitleSize: 'l', clock: null, two: { audioLang: 'ar' } });
    });

    await test.step('the main viewer, at the next start: its own languages and size back, the clock off', async () => {
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('who/viewers/1', 20_000);
      await remote.go(back, 'who/viewers/0');
      await remote.press('OK');
      await onLive(page, remote);
      await playerPage(remote);
      expect(await values(page)).toEqual(['en', 'ar', 'l', 'zoom', 'off']);
    });

    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}
