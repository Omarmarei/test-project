import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { answerTip, expectShown, shownAlert } from './alerts';
import type { Grid } from './guide-grid';
import { focused, readGrid as readAny } from './guide-grid';
import { ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { startTime } from './reminder-clock';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * RELAY step 68b2: Settings › "Reminders", on `page.clock` (installed before the start, so the
 * jumps fire the app's timers; started past a slot's end when one is near, step 90c0's
 * `startTime`), on the mock's panel in English and Arabic:
 * - two reminders made in the guide (the first channel's next two programmes, as
 *   `reminders.spec.ts` makes them);
 * - the page lists both in order: each title, and under it the channel, the day and the times;
 * - OK on the first: its dialog ("Remove reminder" focused, "Cancel"); Cancel keeps it;
 * - OK, "Remove reminder": the row goes (the focus on the other, now first) and the profile
 *   loses it;
 * - a jump to a minute before the removed one's start: no alert (the removal reached main's alert
 *   clock); a jump to a minute before the other's: its alert, which BACK dismisses;
 * - the page again: "You have no reminders…", no list, and "Open the guide", from the live list
 *   and from Home (step 96s).
 * Each look fits its boxes (the text-fit check; both sizes in text-fit.spec.ts).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

const SAYS = {
  en: { title: 'Reminders', none: 'You have no reminders. In the guide, open a programme to come and choose "Remind me".', remove: 'Remove reminder', cancel: 'Cancel', openGuide: 'Open the guide' },
  ar: { title: 'التذكيرات', none: 'ليس لديك أي تذكير. افتح في الدليل برنامجًا قادمًا واختر «ذكّرني».', remove: 'حذف التذكير', cancel: 'إلغاء', openGuide: 'افتح الدليل' },
} as const;

function readGrid(page: Page): Promise<Grid> {
  return readAny(page, 'guide-screen', '.guide__header > *');
}

/** The reminders the stored profile holds: `key@start`, in its order. */
function stored(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const list = (req.result as { doc?: { reminders?: { key: string; start: number }[] } } | undefined)?.doc?.reminders ?? [];
            resolve(list.map((r) => `${r.key}@${r.start}`));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** Moves the page's clock to one minute before `start` (UTC minutes), and a second on. */
async function toMinuteBefore(page: Page, start: number): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  const target = start * MINUTE - MINUTE + 1_000;
  expect(target).toBeGreaterThan(now);
  await page.clock.fastForward(target - now);
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const says = SAYS[tag];
  const forward = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`Settings › "Reminders": lists them, Cancel keeps one, "Remove reminder" takes it out and its alert with it (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await page.clock.install({ time: startTime(ordered[0]!) });
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    // Two reminders in the guide: the first channel's next two programmes.
    await remote.go('UP', 'live/header/0');
    await remote.go('OK', 'guide/grid/0');
    await settled(page.getByTestId('guide-screen'));
    const channel = ordered[0]!;
    const onAir = focused(await readGrid(page));
    const body = page.getByTestId('programme-body');
    await remote.press(forward);
    await expect.poll(async () => (await readGrid(page)).time).toBe(onAir.end);
    const first = focused(await readGrid(page));
    await remote.go('OK', 'programme/actions/0');
    await remote.press('OK');
    await expect(body).toHaveAttribute('data-reminded', 'true');
    await remote.go('BACK', 'guide/grid/0');
    // The start's first reminder: "My teams"' tip once its dialog closed (step 96i2), BACK says "Not now".
    await answerTip(page, 'follow-after-reminder', () => remote.press('BACK'));
    await remote.press(forward);
    await expect.poll(async () => (await readGrid(page)).time).toBe(first.end);
    const second = focused(await readGrid(page));
    await remote.go('OK', 'programme/actions/0');
    await remote.press('OK');
    await expect(body).toHaveAttribute('data-reminded', 'true');
    await expect.poll(() => stored(page)).toHaveLength(2);
    const [firstId, secondId] = await stored(page);
    expect(firstId).toMatch(new RegExp(`@${first.start}$`));
    expect(secondId).toMatch(new RegExp(`@${second.start}$`));
    await remote.go('BACK', 'guide/grid/0');
    await remote.go('BACK', 'live/channels/0');

    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const reminders = page.getByTestId('reminders');
    const toPage = async (): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'reminders');
      await remote.press('OK');
      await expect(reminders).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
      await settled(page.getByTestId('settings-screen'));
    };

    await test.step('the page lists both in order: title, then channel, day and times', async () => {
      await toPage();
      await remote.expectFocus('reminders/rows/0');
      await expect(page.getByTestId('reminders-title')).toHaveText(says.title);
      await expect(reminders).toHaveAttribute('data-count', '2');
      await expect(page.getByTestId('reminders-row-0')).toHaveAttribute('data-start', String(first.start));
      await expect(page.getByTestId('reminders-row-0-title')).toHaveText(first.title);
      await expect(page.getByTestId('reminders-row-0-line')).toContainText(channel.name);
      await expect(page.getByTestId('reminders-row-1')).toHaveAttribute('data-start', String(second.start));
      await expect(page.getByTestId('reminders-row-1-title')).toHaveText(second.title);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `reminders-page-${tag}.png`), animations: 'disabled' });
    });

    await test.step('OK: the dialog; Cancel keeps it; "Remove reminder" takes it out', async () => {
      await remote.go('OK', 'reminder-menu/actions/0');
      const dialog = page.getByTestId('reminder-menu');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(first.title);
      await expect(page.getByTestId('reminder-menu-remove')).toHaveText(says.remove);
      await expect(page.getByTestId('reminder-menu-cancel')).toHaveText(says.cancel);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `reminders-menu-${tag}.png`), animations: 'disabled' });
      await remote.go(forward, 'reminder-menu/actions/1');
      await remote.go('OK', 'reminders/rows/0');
      await expect(dialog).toHaveCount(0);
      await expect(reminders).toHaveAttribute('data-count', '2');
      expect(await stored(page)).toEqual([firstId, secondId]);
      // Back on the dialog keeps it too.
      await remote.go('OK', 'reminder-menu/actions/0');
      await remote.go('BACK', 'reminders/rows/0');
      await expect(reminders).toHaveAttribute('data-count', '2');
      // Remove: the other is first now, the focus on it.
      await remote.go('OK', 'reminder-menu/actions/0');
      await remote.go('OK', 'reminders/rows/0');
      await expect(reminders).toHaveAttribute('data-count', '1');
      await expect(page.getByTestId('reminders-row-0-title')).toHaveText(second.title);
      await expect.poll(() => stored(page)).toEqual([secondId]);
      await remote.go('BACK', settingsRow('reminders'));
      await remote.go('BACK', 'live/header/5');
    });

    await test.step('no alert for the removed one; the other alerts, and BACK dismisses it', async () => {
      await toMinuteBefore(page, first.start);
      // (Past the look-up a due reminder would make.)
      await page.waitForTimeout(1_500);
      expect((await shownAlert(page)).id).toBe('');
      await toMinuteBefore(page, second.start);
      await expectShown(page, `reminder:${secondId!.replace(/@\d+$/, '')}:${second.start}`);
      await remote.press('BACK');
      await expectShown(page, '');
      await expect.poll(() => stored(page)).toEqual([]);
    });

    await test.step('the page again: none, no list, and the way to the guide (step 96s)', async () => {
      await toPage();
      await expect(reminders).toHaveAttribute('data-count', '0');
      await expect(page.getByTestId('reminders-intro')).toHaveText(says.none);
      await expect(page.getByTestId('reminders-list')).toHaveCount(0);
      await expect(page.getByTestId('reminders-lead')).toHaveText(says.openGuide);
      await remote.expectFocus('reminders/actions/0');
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `reminders-none-${tag}.png`), animations: 'disabled' });
      await remote.go('BACK', settingsRow('reminders'));
      // OK: Settings closes and the guide opens on the list's channel; Back from it is the live list's.
      await remote.go('OK', 'reminders/actions/0');
      await remote.go('OK', 'guide/grid/0');
      await settled(page.getByTestId('guide-screen'));
      await expect(page.getByTestId('settings-screen')).toHaveCount(0);
      await remote.go('BACK', 'live/channels/0');
    });

    await test.step('the same from Home: Home closes too, and the guide opens on the live list', async () => {
      const before = tag === 'ar' ? 'RIGHT' : 'LEFT';
      // (The header's own last button, "Settings".)
      await remote.go('UP', 'live/header/5');
      await remote.go(before, 'live/header/4');
      await remote.go(before, 'live/header/3');
      await remote.press('OK');
      await expect(page.getByTestId('home-screen')).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
      await settled(page.getByTestId('home-screen'));
      await remote.go('UP', 'home/header/0');
      for (let i = 1; i <= 5; i += 1) await remote.go(next, `home/header/${i}`);
      await remote.go('OK', 'settings/items/0');
      await toSettingsRow(remote, 'reminders');
      await remote.go('OK', 'reminders/actions/0');
      await remote.go('OK', 'guide/grid/0');
      await settled(page.getByTestId('guide-screen'));
      await expect(page.getByTestId('home-screen')).toHaveCount(0);
      await expect(page.getByTestId('settings-screen')).toHaveCount(0);
      await remote.press('BACK');
      await expect(page.getByTestId('guide-screen')).toHaveCount(0);
      await expect(page.getByTestId('live')).toBeVisible();
    });
    expect(errors).toEqual([]);
  });
}
