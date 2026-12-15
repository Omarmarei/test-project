import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { programmes } from '../apps/mock-provider/src/epg';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { guideOf, ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { fromSettingsRow, openSettings, settingsRow, toSettingsRow } from './settings-rows';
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
 *
 * RELAY step 68d2, OK on a match: the texts are the titles of "Lablo Test 1 SMPTE"'s (101, seven
 * days of archive) programme on air and the one after it, written into the profile:
 * - the one to come: the guide's details over the page, "Remind me" (focused), "Watch the
 *   channel", "Close" and no "Guide channel"; OK sets the reminder (the profile holds it);
 *   "Watch the channel" plays the channel live, the player over the page; Back returns to it;
 * - the one on air: "Watch live" (focused), "Start over", "Close"; "Start over" plays the
 *   programme from the archive, from its start (the mock is asked for it); "Watch live" plays live.
 *
 * RELAY step 96q2, "Follow" on a programme's details in the guide: "My teams" over the guide with
 * its add form filled in; OK follows the title (its row, the profile), Back returns to the guide's
 * cell. Its details then read "Following", and OK on that opens "My teams" on its row.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;

/** One archive answer of the mock: the path asked, its status and the window's start (s). */
interface ArchiveAnswer {
  readonly url: string;
  readonly status: number;
  readonly start: number;
}

let app: MockServer;
let host: string;
const answers: ArchiveAnswer[] = [];

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  // Before listen: the hook sees every archive answer (step 68d2's "Start over").
  app.addHook('onResponse', async (request, reply) => {
    const start = reply.getHeader('x-mock-archive-start');
    if (request.url.indexOf('/timeshift/') === -1 && start === undefined) return;
    answers.push({ url: request.url, status: reply.statusCode, start: Number(start ?? NaN) });
  });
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

/** The reminders the stored profile holds: each one's start (minutes) and title. */
function storedReminders(page: Page): Promise<{ start: number; title: string }[]> {
  return page.evaluate(
    () =>
      new Promise<{ start: number; title: string }[]>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const list = (req.result as { doc?: { reminders?: { start: number; title: string }[] } } | undefined)?.doc?.reminders ?? [];
            resolve(list.map((r) => ({ start: r.start, title: r.title })));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** The stored profile's follows, reminders and skips (step 68e1): each reminder as `key@start`. */
function storedDoc(page: Page): Promise<{ follows: unknown[]; reminders: string[]; skips: string[] }> {
  return page.evaluate(
    () =>
      new Promise<{ follows: unknown[]; reminders: string[]; skips: string[] }>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const doc = (req.result as { doc?: { follows?: unknown[]; reminders?: { key: string; start: number }[]; reminderSkips?: { key: string; start: number }[] } } | undefined)?.doc;
            resolve({
              follows: doc?.follows ?? [],
              reminders: (doc?.reminders ?? []).map((r) => `${r.key}@${r.start}`),
              skips: (doc?.reminderSkips ?? []).map((s) => `${s.key}@${s.start}`),
            });
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** `text`'s matches on live channels whose alert minute is still ahead (as "Remind me of all" takes them), as `key@start`, by start then key. */
function ahead(page: Page, text: string): Promise<string[]> {
  return page.evaluate(async (t) => {
    const found = await window.__LABLO_TEST__!.guideMatches(t);
    const now = Date.now();
    return (found?.matches ?? []).filter((m) => m.start * 60_000 - 60_000 > now).map((m) => `${m.key}@${m.start}`);
  }, text);
}

/** The catch-up channel whose programmes step 68d2 follows: 101, seven days of archive. */
const CATCHUP = ordered[0]!;

/** 101's programme on air at `ms`, in minutes. */
function onAirAt(ms: number): { start: number; end: number; title: string } {
  const p = programmes(guideOf(CATCHUP)!, ms, ms + 1)[0]!;
  return { start: p.start / MINUTE, end: p.stop / MINUTE, title: p.title };
}

/** 101's programme on air with three minutes of it left at least (waiting for the next one if not), and the one after it. */
async function steadyOnAir(): Promise<{ now: { start: number; end: number; title: string }; next: { start: number; end: number; title: string } }> {
  for (;;) {
    const ms = Date.now();
    const now = onAirAt(ms);
    if (now.end * MINUTE - ms >= 3 * MINUTE) return { now, next: onAirAt(now.end * MINUTE) };
    await new Promise((resolve) => setTimeout(resolve, now.end * MINUTE - ms + 2_000));
  }
}

async function text(page: Page, testId: string): Promise<string> {
  return stripIsolates((await page.getByTestId(testId).first().textContent()) ?? '');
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
      await remote.go('OK', 'follow/rows/2');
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
      await remote.go('UP', 'follow/rows/1');
      await remote.go('OK', 'follows/rows/0');
      await expect(follows).toHaveAttribute('data-count', '0');
      await expect(page.getByTestId('follows-intro')).toHaveText(says.none);
      await expect.poll(() => stored(page)).toEqual([]);
      await remote.go('BACK', settingsRow('follows'));
    });
    expect(errors).toEqual([]);
  });
}

test.describe('a match’s details (RELAY step 68d2)', () => {
  test.beforeAll(() => {
    expect([CATCHUP.id, CATCHUP.archiveDays]).toEqual([101, 7]);
  });

  for (const { locale, tag } of [
    { locale: 'en-US', tag: 'en' },
    { locale: 'ar-SA', tag: 'ar' },
  ] as const) {
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

    test(`OK on a match: "Remind me" and "Watch the channel" for one to come, "Start over" for one on air (${locale})`, async ({ page }) => {
      test.setTimeout(300_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      const { now: onAir, next: coming } = await steadyOnAir();
      await expect.poll(() => matchCount(page, onAir.title), { timeout: 30_000 }).toBeGreaterThan(0);
      // The two titles followed: the one to come first.
      await restartWith(page, { follows: [{ text: coming.title }, { text: onAir.title }] }, `/?locale=${locale}`);
      await expect(live).toHaveAttribute('data-status', 'ready');
      await settled(live);
      const settings = page.getByTestId('settings-screen');
      const one = page.getByTestId('follow');
      const dialog = page.getByTestId('programme');
      const player = page.getByTestId('player');
      await openSettings(remote, next);
      await toSettingsRow(remote, 'follows');
      await remote.go('OK', 'follows/rows/0');
      await expect(page.getByTestId('follows')).toHaveAttribute('data-count', '2', { timeout: 10_000 });

      await test.step('a match to come: "Remind me" focused, "Watch the channel", "Close"', async () => {
        await remote.go('DOWN', 'follows/rows/1');
        await remote.go('OK', 'follow/rows/2');
        await expect(one).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
        await settled(settings);
        await expect(page.getByTestId('follow-row-2')).toHaveAttribute('data-start', String(coming.start));
        await remote.go('OK', 'follow-programme/actions/0');
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('.z-dialog__title')).toHaveText(coming.title);
        await expect(dialog).toContainText(CATCHUP.name);
        expect(await text(page, 'programme-remind')).toBe(words['details.remind']);
        expect(await text(page, 'programme-watch')).toBe(words['details.watch']);
        expect(await text(page, 'programme-close')).toBe(words['details.close']);
        await expect(page.getByTestId('programme-map')).toHaveCount(0);
        await expect(page.getByTestId('programme-remind')).toHaveAttribute('data-state', 'focused');
        await settled(settings);
        expect(await misfits(page)).toEqual([]);
        await page.screenshot({ path: path.join(SHOTS, `follows-details-coming-${tag}.png`), animations: 'disabled' });
      });

      await test.step('"Remind me": "Remove reminder" under "Reminder set", the profile holds it', async () => {
        await remote.press('OK');
        await expect(page.getByTestId('programme-remind')).toHaveText(words['details.unremind']);
        await expect(page.getByTestId('programme-reminded')).toHaveText(words['details.reminded']);
        await expect.poll(() => storedReminders(page)).toEqual([{ start: coming.start, title: coming.title }]);
        await remote.expectFocus('follow-programme/actions/0');
      });

      await test.step('"Watch the channel": the channel live, the player over the page; Back returns to it', async () => {
        await remote.go(next, 'follow-programme/actions/1');
        await remote.go('OK', 'player/actions/1');
        await expect(dialog).toHaveCount(0);
        await expect(player).toContainText(CATCHUP.name);
        await expect(player).toHaveAttribute('data-archive', '');
        await remote.go('BACK', 'follow/rows/2');
        await expect(player).toHaveCount(0);
        await expect(one).toBeVisible();
      });

      await test.step('a match on air: "Watch live" focused, "Start over", "Close"', async () => {
        await remote.go('BACK', 'follows/rows/1');
        await remote.go('DOWN', 'follows/rows/2');
        await remote.go('OK', 'follow/rows/2');
        await expect(one).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
        await settled(settings);
        await expect(page.getByTestId('follow-row-2')).toHaveAttribute('data-start', String(onAir.start));
        await remote.go('OK', 'follow-programme/actions/0');
        await expect(dialog.locator('.z-dialog__title')).toHaveText(onAir.title);
        expect(await text(page, 'programme-live')).toBe(words['player.watchLive']);
        expect(await text(page, 'programme-start-over')).toBe(words['player.startOver']);
        expect(await text(page, 'programme-close')).toBe(words['details.close']);
        await expect(page.getByTestId('programme-remind')).toHaveCount(0);
        await expect(page.getByTestId('programme-live')).toHaveAttribute('data-state', 'focused');
        await settled(settings);
        expect(await misfits(page)).toEqual([]);
        await page.screenshot({ path: path.join(SHOTS, `follows-details-on-air-${tag}.png`), animations: 'disabled' });
      });

      await test.step('"Start over": the programme from the archive, from its start; Back returns to the page', async () => {
        await remote.go(next, 'follow-programme/actions/1');
        const asked = answers.length;
        await remote.go('OK', 'player/seek/0');
        await expect(player).toHaveAttribute('data-archive', String(onAir.start));
        await expect.poll(() => answers.length).toBeGreaterThan(asked);
        const mine = answers.slice(asked);
        // (Channel 101 or 112: both carry 101's guide and its archive.)
        expect(mine[0]!.url).toMatch(new RegExp(`^/timeshift/${U}/${P}/\\d+/\\d{4}-\\d{2}-\\d{2}:\\d{2}-\\d{2}/(101|112)\\.ts$`));
        for (const a of mine) expect([a.status, a.start]).toEqual([200, onAir.start * 60]);
        await remote.go('BACK', 'follow/rows/2');
      });

      await test.step('"Watch live": the channel live', async () => {
        await remote.go('OK', 'follow-programme/actions/0');
        await remote.go('OK', 'player/actions/1');
        await expect(player).toHaveAttribute('data-archive', '');
        await remote.go('BACK', 'follow/rows/2');
      });
      expect(errors).toEqual([]);
    });
  }
});

test.describe('"Follow" on a programme in the guide (RELAY step 96q2)', () => {
  for (const { locale, tag } of [
    { locale: 'en-US', tag: 'en' },
    { locale: 'ar-SA', tag: 'ar' },
  ] as const) {
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

    test(`two OKs follow the programme's title, and its details then say so (${locale})`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      await remote.go('GREEN', 'guide/grid/0');
      const guide = page.getByTestId('guide-screen');
      await settled(guide);
      const onAir = Number(await guide.getAttribute('data-time'));
      await remote.press(next);
      await expect.poll(async () => Number(await guide.getAttribute('data-time'))).toBeGreaterThan(onAir);
      const at = await guide.getAttribute('data-time');

      await remote.go('OK', 'programme/actions/0');
      const title = (await page.getByTestId('programme').locator('.z-dialog__title').textContent())!;
      expect(title.length).toBeGreaterThan(0);
      await remote.go(next, 'programme/actions/1');
      await expect(page.getByTestId('programme-follow')).toHaveText(words['details.follow']);
      await remote.go('OK', 'follow-add/actions/0');
      await expect(page.locator('#follow-text-input')).toHaveValue(title);
      await expect(page.getByTestId('programme')).toHaveCount(0);
      await remote.go('OK', 'follows/rows/1');
      await expect(page.getByTestId('follows-row-1-text')).toHaveText(title);
      expect(await stored(page)).toEqual([title]);
      await remote.go('BACK', 'guide/grid/0');
      await expect(guide).toHaveAttribute('data-time', at!);

      await remote.go('OK', 'programme/actions/0');
      await expect(page.getByTestId('programme-follow')).toHaveText(words['details.following']);
      await page.screenshot({ path: path.join(SHOTS, `guide-details-following-${tag}.png`), animations: 'disabled' });
      await remote.go(next, 'programme/actions/1');
      await remote.go('OK', 'follows/rows/1');
      await expect(page.getByTestId('follow-add')).toHaveCount(0);
      expect(await stored(page)).toEqual([title]);
      await remote.go('BACK', 'guide/grid/0');
      expect(errors).toEqual([]);
    });
  }
});

test.describe('"Remind me of all" (RELAY step 68e1)', () => {
  for (const { locale, tag } of [
    { locale: 'en-US', tag: 'en' },
    { locale: 'ar-SA', tag: 'ar' },
  ] as const) {
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

    test(`the switch adds a reminder for each programme to come; one taken out stays out; a start adds them (${locale})`, async ({ page }) => {
      test.setTimeout(300_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      // A programme to come in 3 minutes or more: its alert minute ahead for the whole test.
      const { next: coming } = await steadyOnAir();
      await expect.poll(() => matchCount(page, coming.title), { timeout: 30_000 }).toBeGreaterThan(0);
      await restartWith(page, { follows: [{ text: coming.title }] }, `/?locale=${locale}`);
      await expect(live).toHaveAttribute('data-status', 'ready');
      await settled(live);
      const settings = page.getByTestId('settings-screen');
      const one = page.getByTestId('follow');
      const reminders = page.getByTestId('reminders');
      const expected = await ahead(page, coming.title);
      expect(expected.length).toBeGreaterThan(0);
      expect(expected.some((id) => id.endsWith(`@${coming.start}`))).toBe(true);

      await test.step('the text’s page: the switch off first, "Stop following", then the matches (the first focused)', async () => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'follows');
        await remote.go('OK', 'follows/rows/0');
        await expect(page.getByTestId('follows')).toHaveAttribute('data-count', '1', { timeout: 10_000 });
        await remote.go('DOWN', 'follows/rows/1');
        await remote.go('OK', 'follow/rows/2');
        await expect(one).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
        await settled(settings);
        await expect(page.getByTestId('follow-row-0')).toHaveAttribute('data-value', 'off');
        expect(await text(page, 'follow-remind')).toBe(words['follows.remind']);
        expect(await text(page, 'follow-remind-value')).toBe(words['follows.off']);
        expect(await text(page, 'follow-remind-line')).toBe(words['follows.remindOffHint']);
        expect(await text(page, 'follow-stop')).toBe(words['follows.stop']);
        await expect(page.getByTestId('follow-row-2')).toHaveAttribute('data-start', /\d+/);
        expect((await storedDoc(page)).reminders).toEqual([]);
      });

      await test.step('OK on it: on, the profile’s switch, and a reminder for each match ahead', async () => {
        await remote.go('UP', 'follow/rows/1');
        await remote.go('UP', 'follow/rows/0');
        await remote.press('OK');
        await expect(page.getByTestId('follow-row-0')).toHaveAttribute('data-value', 'on');
        expect(await text(page, 'follow-remind-value')).toBe(words['follows.on']);
        expect(await text(page, 'follow-remind-line')).toBe(words['follows.remindOnHint']);
        await expect.poll(() => storedDoc(page).then((d) => d.reminders), { timeout: 15_000 }).toEqual(expected);
        expect((await storedDoc(page)).follows).toEqual([{ text: coming.title, remind: true }]);
        await remote.expectFocus('follow/rows/0');
        await settled(settings);
        expect(await misfits(page)).toEqual([]);
        await page.screenshot({ path: path.join(SHOTS, `follows-remind-on-${tag}.png`), animations: 'disabled' });
      });

      await test.step('the first taken out on the Reminders page: its skip kept, and a run (as after a refresh) leaves it out', async () => {
        await remote.go('BACK', 'follows/rows/1');
        await remote.go('BACK', settingsRow('follows'));
        await fromSettingsRow(remote, 'follows', 'reminders');
        await remote.press('OK');
        await expect(reminders).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
        await settled(settings);
        const [key, start] = expected[0]!.split('@');
        await expect(page.getByTestId('reminders-row-0')).toHaveAttribute('data-key', key!);
        await expect(page.getByTestId('reminders-row-0')).toHaveAttribute('data-start', start!);
        await remote.go('OK', 'reminder-menu/actions/0');
        await remote.press('OK');
        await expect.poll(() => storedDoc(page)).toEqual({ follows: [{ text: coming.title, remind: true }], reminders: expected.slice(1), skips: [expected[0]] });
        expect(await page.evaluate(() => window.__LABLO_TEST__!.remindFollows())).toBe(true);
        expect((await storedDoc(page)).reminders).toEqual(expected.slice(1));
      });

      await test.step('a start with the switch on and no reminders adds them all (the start’s run)', async () => {
        await restartWith(page, { follows: [{ text: coming.title, remind: true }], reminders: [], reminderSkips: [] }, `/?locale=${locale}`);
        await expect(live).toHaveAttribute('data-status', 'ready');
        await expect.poll(() => storedDoc(page).then((d) => d.reminders), { timeout: 30_000 }).toEqual(expected);
      });
      expect(errors).toEqual([]);
    });
  }
});
