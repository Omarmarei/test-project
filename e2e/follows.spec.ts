import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * RELAY step 68d1: Settings › "My teams" on the mock's panel, in English and Arabic:
 * - none followed: the line says how to start, only "Add a team or show";
 * - "Follow" with nothing typed says so;
 * - a text typed in the add dialog (English "clock", Arabic "نشرة"): its row focused, its count as
 *   the engine's `guideMatches` gives it (the test hook), the profile holds it;
 * - the same text again in other case: no new row, its row focused;
 * - OK on it: its page, the first match focused, the rows the engine's matches with their
 *   channels' names, each day named on its first row only;
 * - "Stop following": back to an empty page, the profile without it.
 * Each look fits its boxes (the text-fit check; both sizes in text-fit.spec.ts). No team, league
 * or broadcaster names: the mock's own titles.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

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
  en: {
    title: 'My teams',
    none: 'Add a team, a show or any words: Lablo lists the programmes to come that hold them.',
    add: 'Add a team or show',
    empty: 'Type a word or a name.',
    stop: 'Stop following',
    today: 'Today',
    tomorrow: 'Tomorrow',
    text: 'clock',
    again: 'CLOCK',
    title1: /clock/i,
  },
  ar: {
    title: 'فرقي',
    none: 'أضف فريقًا أو برنامجًا أو أي كلمات، وسيعرض لابلو البرامج القادمة التي تحملها.',
    add: 'إضافة فريق أو برنامج',
    empty: 'اكتب كلمة أو اسمًا.',
    stop: 'إيقاف المتابعة',
    today: 'اليوم',
    tomorrow: 'غدًا',
    text: 'نشرة',
    again: 'نشرة',
    title1: /نشرة/,
  },
} as const;

/** The followed texts the stored profile holds, in its order. */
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
            const list = (req.result as { doc?: { follows?: { text: string }[] } } | undefined)?.doc?.follows ?? [];
            resolve(list.map((f) => f.text));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** The engine's matches for `text` (the test hook), as many as there are. */
async function matchCount(page: Page, text: string): Promise<number> {
  return page.evaluate(async (t) => (await window.__LABLO_TEST__!.guideMatches(t))?.matches.length ?? -1, text);
}

/** The match rows in view: `days`, whether first, the day column's text, the title and the line. */
function rowsInView(page: Page): Promise<{ days: number; first: boolean; day: string; title: string; line: string }[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="follow-row-"][data-days]')).map((row) => ({
      days: Number(row.dataset.days),
      first: row.dataset.first === 'true',
      day: row.querySelector('.follows__day')?.textContent ?? '',
      title: row.querySelector('.groups__name')?.textContent ?? '',
      line: row.querySelector('.groups__line')?.textContent ?? '',
    })),
  );
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const says = SAYS[tag];
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`Settings › "My teams": a text added with the keyboard, its programmes by day, then no longer followed (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    // The mock's guide is in once the engine finds the text's programmes.
    await expect.poll(() => matchCount(page, says.text), { timeout: 30_000 }).toBeGreaterThan(0);
    const settings = page.getByTestId('settings-screen');
    const follows = page.getByTestId('follows');

    await test.step('none followed: how to start, and "Add a team or show"', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'follows');
      await remote.go('OK', 'follows/rows/0');
      await expect(follows).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
      await expect(page.getByTestId('follows-title')).toHaveText(says.title);
      await expect(follows).toHaveAttribute('data-count', '0');
      await expect(page.getByTestId('follows-intro')).toHaveText(says.none);
      await expect(page.getByTestId('follows-add')).toHaveText(says.add);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `follows-none-${tag}.png`), animations: 'disabled' });
    });

    await test.step('"Follow" with nothing typed says so', async () => {
      await remote.go('OK', 'follow-add/field/0');
      await expect(page.getByTestId('follow-add')).toBeVisible();
      await remote.go('DOWN', 'follow-add/actions/0');
      await remote.press('OK');
      await expect(page.getByTestId('follow-add')).toContainText(says.empty);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `follows-add-empty-${tag}.png`), animations: 'disabled' });
    });

    await test.step('a text typed and followed: its row, its count as the engine gives it, kept in the profile', async () => {
      await remote.go('UP', 'follow-add/field/0');
      await remote.press('OK');
      await expect(settings).toHaveAttribute('data-editing', 'follow-text-input');
      await page.keyboard.type(`  ${says.text} `);
      await remote.press('OK');
      await expect(settings).toHaveAttribute('data-editing', '');
      await remote.expectFocus('follow-add/actions/0');
      await remote.go('OK', 'follows/rows/1');
      await expect(page.getByTestId('follow-add')).toHaveCount(0);
      await expect(follows).toHaveAttribute('data-count', '1');
      await expect(page.getByTestId('follows-row-1-text')).toHaveText(says.text);
      await expect(page.getByTestId('follows-row-1')).toHaveAttribute('data-scan', 'done', { timeout: 10_000 });
      await settled(settings);
      // (A programme may end between the two reads: the hook's count before or after.)
      const before = await matchCount(page, says.text);
      const shown = Number(await page.getByTestId('follows-row-1').getAttribute('data-count'));
      const after = await matchCount(page, says.text);
      expect([before, after]).toContain(shown);
      expect(shown).toBeGreaterThan(0);
      expect(await stored(page)).toEqual([says.text]);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `follows-text-${tag}.png`), animations: 'disabled' });
    });

    await test.step('the same text again: no new row, its row focused', async () => {
      await remote.go('UP', 'follows/rows/0');
      await remote.go('OK', 'follow-add/field/0');
      await remote.press('OK');
      await expect(settings).toHaveAttribute('data-editing', 'follow-text-input');
      await page.keyboard.type(says.again);
      await remote.press('OK');
      await remote.expectFocus('follow-add/actions/0');
      await remote.go('OK', 'follows/rows/1');
      await expect(follows).toHaveAttribute('data-count', '1');
      expect(await stored(page)).toEqual([says.text]);
    });

    await test.step('OK on it: its programmes by day, with their channels, the first focused', async () => {
      await remote.go('OK', 'follow/rows/1');
      const one = page.getByTestId('follow');
      await expect(one).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
      await settled(settings);
      await expect(page.getByTestId('follow-title')).toHaveText(says.text);
      await expect(page.getByTestId('follow-stop')).toHaveText(says.stop);
      const count = Number(await one.getAttribute('data-count'));
      expect([await matchCount(page, says.text), count]).toContain(count);
      expect(count).toBeGreaterThan(0);
      const rows = await rowsInView(page);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0]!.first).toBe(true);
      const names = ordered.map((c) => c.name);
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i]!;
        expect(row.title).toMatch(says.title1);
        // (The channel's name is isolated: bidi marks around it.)
        expect(names.some((n) => row.line.indexOf(n) !== -1)).toBe(true);
        // Each day named on its first row only.
        expect(row.first).toBe(i === 0 || rows[i - 1]!.days !== row.days);
        if (!row.first) expect(row.day).toBe('');
        else if (row.days === 0) expect(row.day).toBe(says.today);
        else if (row.days === 1) expect(row.day).toBe(says.tomorrow);
        else expect(row.day).not.toBe('');
      }
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `follows-matches-${tag}.png`), animations: 'disabled' });
    });

    await test.step('"Stop following": back to an empty page, the profile without it', async () => {
      await remote.go('UP', 'follow/rows/0');
      await remote.go('OK', 'follows/rows/0');
      await expect(follows).toHaveAttribute('data-count', '0');
      await expect(page.getByTestId('follows-intro')).toHaveText(says.none);
      await expect.poll(() => stored(page)).toEqual([]);
      await remote.go('BACK', settingsRow('follows'));
    });
    expect(errors).toEqual([]);
  });
}
