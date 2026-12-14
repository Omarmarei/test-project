import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { expectShown, shownAlert } from './alerts';
import type { Grid } from './guide-grid';
import { focused, readGrid as readAny } from './guide-grid';
import { ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { startTime } from './reminder-clock';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

/**
 * RELAY step 68b1: "Remind me" in a programme to come's details, and the alert one minute before,
 * on `page.clock` (installed before the start, so the jumps fire the app's timers), on the mock's
 * panel in English and Arabic:
 * - the guide's next programme on the first channel: "Remind me" first and focused; OK makes it
 *   "Remove reminder" under a "Reminder set" line (step 96c; the dialog stays, its focus kept)
 *   and stores the reminder; OK again takes it
 *   out, a third OK keeps it. The programme after it gets one too;
 * - a jump to a minute before the first: the alert over the guide ("Starting in 1 minute", the
 *   title, the channel, "Watch" focused and "Dismiss"); Watch plays the channel (the player over
 *   the guide), and the reminder is gone from the profile; Back returns to the guide;
 * - a restart (the reminders read from the start's profile; the channel watched last resumes),
 *   then a jump to a minute before the second: its alert over the player; BACK answers "Dismiss":
 *   the player stays as it was, and the reminder is gone.
 * The dialog and the alert fit their boxes (the text-fit check; both sizes in text-fit.spec.ts).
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
  // (Step 96c, V4: once set, the button says what OK does, and a line says the state.)
  en: { remind: 'Remind me', unremind: 'Remove reminder', reminded: 'Reminder set', soon: 'Starting in 1 minute', on: ' on ', watch: 'Watch', dismiss: 'Dismiss' },
  ar: { remind: 'ذكّرني', unremind: 'إزالة التذكير', reminded: 'تم ضبط التذكير', soon: 'يبدأ بعد دقيقة', on: ' على ', watch: 'شاهد', dismiss: 'تجاهل' },
} as const;

/** The dark theme's `--color-success` (tokens.css), the check's colour before "Reminder set". */
const SUCCESS = 'rgb(92, 201, 141)';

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

  test(`"Remind me" on a programme to come, its alert a minute before, Watch and Dismiss (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await page.clock.install({ time: startTime(ordered[0]!) });
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await remote.go('UP', 'live/header/0');
    await remote.go('OK', 'guide/grid/0');
    const screen = page.getByTestId('guide-screen');
    await settled(screen);
    const channel = ordered[0]!;
    const onAir = focused(await readGrid(page));
    const body = page.getByTestId('programme-body');
    const remind = page.getByTestId('programme-remind');
    const line = page.getByTestId('programme-reminded');

    // The next programme: "Remind me" first and focused.
    await remote.press(forward);
    await expect.poll(async () => (await readGrid(page)).time).toBe(onAir.end);
    const first = focused(await readGrid(page));
    await remote.go('OK', 'programme/actions/0');
    await expect(body).toHaveAttribute('data-status', 'read');
    await expect(remind).toHaveText(says.remind);
    await expect(remind).toHaveAttribute('data-state', 'focused');
    await expect(body).toHaveAttribute('data-reminded', 'false');
    await expect(line).toHaveCount(0);
    const key = await page.evaluate(() => window.__LABLO_TEST__!.focusPath());
    expect(key).toBe('programme/actions/0');

    // OK: "Remove reminder" under a "Reminder set" line with a check in the success colour, the
    // dialog open on it; stored. OK again takes it out (no line); a third keeps it.
    await remote.press('OK');
    await expect(remind).toHaveText(says.unremind);
    await expect(line).toHaveText(says.reminded);
    await expect(line.locator('svg')).toHaveCSS('fill', SUCCESS);
    await expect(body).toHaveAttribute('data-reminded', 'true');
    await remote.expectFocus('programme/actions/0');
    await expect.poll(() => stored(page)).toHaveLength(1);
    const firstId = (await stored(page))[0]!;
    expect(firstId).toMatch(new RegExp(`@${first.start}$`));
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `reminder-details-${tag}.png`), animations: 'disabled' });
    await remote.press('OK');
    await expect(remind).toHaveText(says.remind);
    await expect(line).toHaveCount(0);
    await expect.poll(() => stored(page)).toEqual([]);
    await remote.press('OK');
    await expect(remind).toHaveText(says.unremind);
    await expect.poll(() => stored(page)).toEqual([firstId]);
    await remote.go('BACK', 'guide/grid/0');
    // The start's first reminder: "My teams"' tip once the dialog closed (step 96i2, tips.spec.ts); BACK answers "Not now".
    await expectShown(page, 'tip-follow-after-reminder');
    await remote.press('BACK');
    await expectShown(page, '');

    // The programme after it gets one too.
    await remote.press(forward);
    await expect.poll(async () => (await readGrid(page)).time).toBe(first.end);
    const second = focused(await readGrid(page));
    await remote.go('OK', 'programme/actions/0');
    await expect(remind).toHaveText(says.remind);
    await remote.press('OK');
    await expect(remind).toHaveText(says.unremind);
    await expect.poll(() => stored(page)).toHaveLength(2);
    const secondId = (await stored(page))[1]!;
    expect(secondId).toMatch(new RegExp(`@${second.start}$`));
    await remote.go('BACK', 'guide/grid/0');

    await test.step('a minute before the first: the alert over the guide; Watch plays the channel', async () => {
      await toMinuteBefore(page, first.start);
      const id = `reminder:${firstId.replace(/@\d+$/, '')}:${first.start}`;
      await expectShown(page, id);
      const shown = await shownAlert(page);
      expect(shown.title).toBe(says.soon);
      expect(shown.message).toContain(`${first.title}${says.on}${channel.name}`);
      expect(shown.labels).toEqual([says.watch, says.dismiss]);
      expect(shown.focused).toBe(0);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `reminder-alert-${tag}.png`), animations: 'disabled' });
      // The guide under it doesn't move.
      await remote.press('DOWN');
      await remote.expectFocus('guide/grid/0');
      await remote.press('OK');
      await expectShown(page, '');
      const player = page.getByTestId('player');
      await expect(player).toBeVisible();
      await expect(page.getByTestId('player-name')).toHaveText(channel.name);
      await expect.poll(() => stored(page)).toEqual([secondId]);
      await remote.press('BACK');
      await expect(player).toHaveCount(0);
      await expect(screen).toBeVisible();
      await expect.poll(() => remote.focusPath()).toMatch(/^guide\/grid\//);
    });

    await test.step('a restart, then a minute before the second: its alert over the player; BACK dismisses it', async () => {
      await page.reload();
      // The channel watched last (the first alert's) resumes over the live screen.
      const player = page.getByTestId('player');
      await expect(player).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('player-name')).toHaveText(channel.name);
      await toMinuteBefore(page, second.start);
      await expectShown(page, `reminder:${secondId.replace(/@\d+$/, '')}:${second.start}`);
      const shown = await shownAlert(page);
      expect(shown.message).toContain(second.title);
      expect(shown.labels).toEqual([says.watch, says.dismiss]);
      await page.screenshot({ path: path.join(SHOTS, `reminder-alert-player-${tag}.png`), animations: 'disabled' });
      await remote.press('BACK');
      await expectShown(page, '');
      await expect.poll(() => stored(page)).toEqual([]);
      // The player as it was: on the channel, with the keys.
      await expect(player).toBeVisible();
      await expect.poll(() => remote.focusPath()).toMatch(/^player\//);
    });
    expect(errors).toEqual([]);
  });
}
