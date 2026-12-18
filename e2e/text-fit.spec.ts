import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { xtreamKey } from '@lablo/core';
import { backupCodeText, deriveHouseholdKey, householdKeys, sealSeatLabel } from '@lablo/crypto';
import { parseScenario } from '../apps/mock-provider/src/faults';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, lockingLicence, webEveryTv } from '../tools/engines/src/licence-stand-in';
import { phoneLinks, phoneSends } from '../tools/engines/src/pair-phone';
import { REMINDER, expectAnswer, expectShown, pushAlert, shownAlert } from './alerts';
import { setHidden } from './tv-clock';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { newTv, newTvReads, newTvSays } from './new-tv';
import { addXtreamAndWatch, fillXtream, settled, startWatching, toSourceRow, toSourceTypes, typeInto } from './onboard';
import { restartWith } from './profile-edit';
import { toRemindable } from './reminder-clock';
import { RemoteDriver } from './remote-driver';
import { chooseAll } from './search-steps';
import { SETTINGS_FIRST, SETTINGS_ROWS, fromSettingsRow, openSettings, settingsRow, toSettingsRow, goSettingsRow } from './settings-rows';
import type { Misfit } from './text-fit';
import { misfits } from './text-fit';
import { agreeAndPay, answerOnTv, answerShare } from './tv-answers';

/**
 * RELAY step 58a: every screen's text inside its box, in English and Arabic (and French and Spanish since step 84f), at both text sizes
 * (`e2e/text-fit.ts`). Found on the LG in leg 168: Settings' "Player" hint wrapped out of its
 * 120 px row, and with "Larger text" Settings, the search results and the groups' rows drew or cut
 * their second line. With larger text a vertical list now shows fewer, taller rows (`shownRows`).
 *
 * One walk per language and size: onboarding (checked at the normal size: larger text is a
 * setting, so a first start is never large; its consent screen since step 78x1b, its done screen since step 96j1), then Larger text on as a viewer turns it on, then
 * each screen from a fresh start: live, an alert over it (step 62a), its header, the guide and its
 * cell on air's menu (step 66c), a programme to come's details with "Remind me" and "Reminder
 * set" and the cap's line (step 68b1: the reminder taken out again, so no later clock jump alerts), the live list's preview with its failure line (step 67b: stream
 * 104, row 5, is gone from the panel, as in player.spec.ts) and with "Preview while browsing" off
 * (step 67c2: the list at its full width with its next column), the list at "List density: Compact" beside the
 * preview and at full width (step 82c2: one-line rows; the programme on now only at full width), and with Large
 * logos beside the preview (step 82c3: the tightest rows), "Channel view: Grid"'s tiles beside the
 * preview and at full width (step 82d: 2 and 4 columns), movies and a film (and its player, the time left under
 * the seek bar: step 92a), series and a
 * show (both rails with "Watched", step 92c: a film and a show written into the profile), home, its last shelf "Get more
 * from Lablo" (step 96q1; alone on Home in a test of its own, below), home's "Coming up for you" and a programme's details over it (step 68e2: three
 * reminders written into the profile, one on a channel with no logo, its name drawn instead; taken
 * out again after the look), search (empty, with results, and the app's own keyboard), the city
 * picker (step 69c2: empty, its longest rows, and the app's own keyboard), every
 * Settings row's page (Player's lower rows and its Accessibility page too, Sources' row menu and
 * add form, "Reminders" with a row made in the guide, its dialog, then empty: step 68b2; "My teams" empty, its add
 * dialog's empty line, a text with its line, its programmes by day and a text with none: step 68d1; "Prayer times" with a prayer's "Alert" on Pause and its "For",
 * then a prayer's card with the city's label and the longest message: steps 69e2a, 69e2b), Back on the live screen, and the player (with "Picture: Stretch", its longest row:
 * step 66e; then its "Start over", whose seek bar ends with the time behind live and "Go live":
 * steps 66d and 66e; a pause needs a picture, so player-media.spec.ts checks the paused bar), and
 * last the live list's box after a preview left resting ended (step 67d2: Back keeps the stream in
 * the box, then four hours pass on `page.clock`). The licence (step 72b): the config locks every
 * TV, so a start on the config server shows the trial's chip in the header, Settings' last row
 * "Licence", and its page (the trial, "Check now" failing, a pass with two TVs; step 73a: "Make a
 * Lablo code" failing, then the code screen); then the lock card
 * (step 72c: "Check now" failing, "Exit Lablo?" over it, the longer line of a TV not checked;
 * step 94c4: a blocked TV's card with its TV ID, its Licence page and About's page with the ID).
 * A TV with no free trial has a test of its own, below (step 96y). At
 * each look at the player no button of the info bar may reach into its padding (`misfits` measures
 * a box's border, not its padding). Screenshots: artifacts/screenshots/text-fit/.
 * "Check the connection" opens with a config naming the test stream and the speed test file (step
 * 64b), its speed measured first.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots/text-fit');
/** The programme details' line at the cap of reminders (step 68b1: `details.remindersFull` at 100). */
const FULL = {
  en: 'You have 100 reminders. Remove one to add another.',
  ar: 'لديك 100 تذكير. احذف واحدًا منها لإضافة آخر.',
  fr: 'Vous avez 100 rappels. Retirez-en un pour en ajouter un autre.',
  es: 'Tiene 100 recordatorios. Elimine uno para agregar otro.',
};

type Key = Parameters<RemoteDriver['press']>[0];

let app: MockServer;
let host: string;
/** The config for "Check the connection": the test stream's line and the speed's (steps 40b, 64b). */
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  // Stream 104 (row 5) is gone: the live list's preview of it fails within seconds (step 67b).
  const scenario = parseScenario({ description: 'Stream 104 is gone', rules: [{ match: { path: '/live/**', stream_id: 104 }, faults: [{ type: 'status', status: 404 }] }] }, 'text-fit');
  app = await mock({ now: () => Date.now(), scenario });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
  // The licence's lock on for every TV (step 72b): with the check failing, the TV counts its own 42 days. The website's
  // QR on for every TV (step 78w4b2b): the Buy screen's three buttons and "Buy on your phone".
  config.serve(
    devSignedAnswer(
      doc({
        kill: [],
        testStream: { url: `${config.origin}/test/pattern.m3u8` },
        speedTest: { url: `http://${host}/speedtest/25000000`, bytes: 25_000_000 },
        licence: { ...lockingLicence(42, Date.now() - 86_400_000), web: webEveryTv(true) },
      }),
    ),
  );
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});

function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

/** The calculation method with the longest name in every language. */
const LONGEST_METHOD = 'mwl';

/** "Prayer times"' rows of the prayers that take an alert (sunrise, row 4, takes none), Isha first. */
const ALERTED_ROWS = [
  ['isha', 8],
  ['maghrib', 7],
  ['asr', 6],
  ['dhuhr', 5],
  ['fajr', 3],
] as const;

/**
 * UP from row `from` to the row of a prayer whose alert can't come due while the walk sets one (Isha
 * unless the clock is near it): its minute, moved one on, more than 3 minutes ahead or its card (at
 * most 10 minutes) over, today's and tomorrow's. Each prayer's time is read once its row is focused
 * (so drawn). The walk runs on the real clock: on 2026-12-12 at 22:47Z Isha in the walk's city had
 * come due, its card took the second key, and Alert stayed Notice; on 2026-12-14 at 22:51Z, with
 * Larger text, Isha's was the only row drawn, so a check of the drawn rows found none (PR #49).
 */
async function upToPrayerClearOfNow(page: Page, remote: RemoteDriver, from: number): Promise<number> {
  const MINUTE = 60_000;
  const read: Record<string, number> = {};
  let at = from;
  for (const [name, row] of ALERTED_ROWS) {
    while (at > row) {
      at -= 1;
      await remote.go('UP', `prayer-times/rows/${at}`);
    }
    const time = Number(await page.getByTestId(`prayer-${name}`).getAttribute('data-time'));
    read[name] = time;
    const now = Date.now();
    const clear = Number.isFinite(time) && [time, time + 1440 * MINUTE].every((t) => t + MINUTE > now + 3 * MINUTE || t + MINUTE + 12 * MINUTE <= now);
    if (clear) return row;
  }
  throw new Error(`no prayer clear of the clock: ${JSON.stringify(read)}`);
}

/** The prayer cards' messages (steps 69e2a, 69e2b): a notice, a pause, a mute, a pause in a mute's place. */
const PRAYER_MESSAGES = ['prayerAlert.notice', 'prayerAlert.paused', 'prayerAlert.muted', 'prayerAlert.pausedVoice', 'prayerAlert.pausedNoMute'] as const;

/**
 * A prayer's card in main's catalog words: Isha, late times and `city` (the page's label), with the
 * longest of the cards' messages in each language (a pause in a mute's place) and "Resume now".
 */
/** The walk's languages (step 84f: French and Spanish too) and each one's catalog. */
type Tag = 'en' | 'ar' | 'fr' | 'es';
const CATALOG = { en: ENGLISH, ar: AR, fr: FR, es: ES } as const;

function prayerCard(city: string): LabloTestAlert {
  // The card's times never break (a no-break space before the day's half; French's `22 h 59`).
  const nb = String.fromCharCode(0xa0);
  const time = { en: `10:59${nb}PM`, ar: `10:59${nb}م`, fr: `22${nb}h${nb}59`, es: `10:59${nb}p.m.` };
  const until = { en: `11:29${nb}PM`, ar: `11:29${nb}م`, fr: `23${nb}h${nb}29`, es: `11:29${nb}p.m.` };
  const longest = (tag: Tag): string =>
    PRAYER_MESSAGES.map((key) => CATALOG[tag][key].replace('{time}', time[tag]).replace('{city}', city).replace('{until}', until[tag])).reduce((a, b) => (b.length > a.length ? b : a));
  const words = (pick: (tag: Tag) => string) => ({ en: pick('en'), ar: pick('ar'), fr: pick('fr'), es: pick('es') });
  return {
    id: 'prayer',
    title: words((tag) => CATALOG[tag]['prayer.isha']),
    message: words(longest),
    actions: [{ id: 'resume', label: words((tag) => CATALOG[tag]['prayerAlert.resume']) }],
  };
}

/** The prayer offer's "Prayer times are on" (step 96j3) for `city` (the page's label), in tips.js's words, OK alone. */
function prayerDoneCard(city: string): LabloTestAlert {
  const words = (pick: (tag: Tag) => string) => ({ en: pick('en'), ar: pick('ar'), fr: pick('fr'), es: pick('es') });
  return {
    id: 'prayer-done',
    title: words((tag) => CATALOG[tag]['prayerOffer.done']),
    message: words((tag) => CATALOG[tag]['prayerOffer.doneBody'].replace('{city}', city)),
    actions: [{ id: 'ok', label: words((tag) => CATALOG[tag]['whatsNew.ok']) }],
  };
}

/** The prayer offer's Ramadan card (step 96j4) in tips.js's words: "Choose your city" and "Not now". */
function prayerRamadanCard(): LabloTestAlert {
  const words = (pick: (tag: Tag) => string) => ({ en: pick('en'), ar: pick('ar'), fr: pick('fr'), es: pick('es') });
  return {
    id: 'prayer-ramadan',
    title: words((tag) => CATALOG[tag]['prayerRamadan.title']),
    message: words((tag) => CATALOG[tag]['prayerRamadan.body']),
    actions: [
      { id: 'other', label: words((tag) => CATALOG[tag]['prayerOffer.choose']) },
      { id: 'later', label: words((tag) => CATALOG[tag]['tips.later']) },
    ],
  };
}

/**
 * A welcome tour's card (step 96j5) in tips.js's words: `last` is the third card ("Show me", "Done"; the profiles'
 * line), else a card with "Show me", "Next" and "Skip" over the longest of the lines such a card can carry (the phone,
 * prayer times, "My teams"). The walk's starts never show the tour: the test copy shows it only with `?tour=on`.
 */
function welcomeCard(last: boolean): LabloTestAlert {
  const words = (pick: (tag: Tag) => string) => ({ en: pick('en'), ar: pick('ar'), fr: pick('fr'), es: pick('es') });
  const longest = (tag: Tag): string =>
    (['welcome.phone', 'welcome.prayer', 'welcome.follow'] as const).map((key) => CATALOG[tag][key]).reduce((a, b) => (b.length > a.length ? b : a));
  const show = { id: 'show', label: words((tag) => CATALOG[tag]['tips.showMe']) };
  return {
    id: 'welcome',
    title: words((tag) => CATALOG[tag]['welcome.title'].replace('{n}', last ? '3' : '1').replace('{count}', '3')),
    message: words((tag) => (last ? CATALOG[tag]['welcome.viewers'] : longest(tag))),
    actions: last
      ? [show, { id: 'ok', label: words((tag) => CATALOG[tag]['tips.done']) }]
      : [show, { id: 'next', label: words((tag) => CATALOG[tag]['tips.next']) }, { id: 'later', label: words((tag) => CATALOG[tag]['tips.skip']) }],
  };
}

/**
 * A household's code the walk fills with five TVs (step 73b1), and the longest label a TV makes (40 characters; a
 * French or Spanish TV names itself as an English one does, with the widest Latin letters).
 */
const FULL_CODE = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 71 + 5) & 255));
const LATIN_LABEL = 'Samsung QE85QN900DTXXU Living Room WWMMM';
const LONG_LABEL = { en: LATIN_LABEL, ar: 'تلفاز غرفة المعيشة الكبيرة في الطابق الع', fr: LATIN_LABEL, es: LATIN_LABEL } as const;

/** The live header's meta line's spare room with Larger text, in px (step 84f: Spanish's clock is up to 25 px wider). */
const HEADER_ROOM = 40;

/** Five recent searches (step 96p3) of the longest kept (`MAX_SEARCH_CHARS`, 60), as typed: wide Latin letters, or Arabic. */
function recentSearches(arabic: boolean): string[] {
  const words = arabic ? 'قناة الاختبار الإخبارية ' : 'WWW Lablo Test Mire ';
  return [1, 2, 3, 4, 5].map((n) => `${n} ${words.repeat(4)}`.slice(0, 60).trimEnd());
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'fr-CA', tag: 'fr' },
  { locale: 'es-US', tag: 'es' },
] as const) {
  for (const size of ['normal', 'large'] as const) {
    test(`every screen's text fits its box (${locale}, ${size} text)`, async ({ page }) => {
      test.setTimeout(400_000);
      const next: Key = tag === 'ar' ? 'LEFT' : 'RIGHT';
      const back: Key = tag === 'ar' ? 'RIGHT' : 'LEFT';
      const remote = new RemoteDriver(page);
      const found: Record<string, Misfit[]> = {};
      const look = async (name: string): Promise<void> => {
        // Past the focus ring's and the rows' short transitions.
        await page.waitForTimeout(300);
        const list = await misfits(page);
        if (list.length > 0) found[name] = list;
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${size}-${name}.png`), animations: 'disabled' });
      };
      /**
       * The info bar's buttons that reach into its padding, or an icon button squeezed out of its square (step 66e: with
       * "Picture: Stretch" and Larger text the row was full, and flex narrowed the pencil).
       */
      const inBar = async (name: string): Promise<void> => {
        const out = await page.evaluate(() => {
          const bar = document.querySelector('[data-testid=player-bar]');
          if (bar === null) return [{ text: 'no info bar', box: 'player-bar', by: 0, how: 'spills' as const }];
          const style = getComputedStyle(bar);
          const r = bar.getBoundingClientRect();
          const left = r.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
          const right = r.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
          const found: Array<{ text: string; box: string; by: number; how: 'spills' | 'clipped' }> = [];
          for (const button of bar.querySelectorAll('.z-button')) {
            const b = button.getBoundingClientRect();
            const id = button.getAttribute('data-testid') ?? button.textContent ?? '';
            const by = Math.max(left - b.left, b.right - right);
            if (by > 1) found.push({ text: id, box: 'player-bar padding', by: Math.ceil(by), how: 'spills' });
            if (button.classList.contains('z-button--icon') && Math.abs(b.width - b.height) > 1) found.push({ text: id, box: 'its square', by: Math.ceil(Math.abs(b.width - b.height)), how: 'clipped' });
          }
          return found;
        });
        if (out.length > 0) found[`${name}-padding`] = out;
      };
      /**
       * The live header's meta line keeps HEADER_ROOM spare with Larger text (step 84f): room for a longer clock than
       * the walk's ("12:58 p.m."). French's shorter title alone left 2 px and Spanish's spacing alone 0; the
       * seven-button header's spacing gives the rest.
       */
      const headerRoom = async (): Promise<void> => {
        if (size !== 'large') return;
        const room = await page.evaluate(() => {
          const meta = document.querySelector('[data-testid=live-meta]');
          const words = meta?.firstElementChild;
          return meta && words ? meta.getBoundingClientRect().width - words.getBoundingClientRect().width : null;
        });
        if (room === null || room < HEADER_ROOM) {
          found['live-room'] = [{ text: 'live-meta', box: `${HEADER_ROOM} px spare`, by: room === null ? HEADER_ROOM : Math.ceil(HEADER_ROOM - room), how: 'cut' }];
        }
      };
      const moved = async (key: Key, prefix: RegExp): Promise<void> => {
        await remote.press(key);
        await expect.poll(() => focus(page), { timeout: 10_000 }).toMatch(prefix);
      };
      /** A start on the live screen (`query` added), the profile's text size on. */
      const fresh = async (query = ''): Promise<void> => {
        await page.goto(`/?locale=${locale}${query}`);
        await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
        if (size === 'large') await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
        await settled(page.getByTestId('live'));
      };
      /** A start on the config server (`?api=`), the licence's trial known (step 72b: the chip, Settings' "Licence" row). */
      const licensed = async (): Promise<void> => {
        await fresh(`&api=${encodeURIComponent(config.origin)}`);
        await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.licence()?.state ?? null), { timeout: 20_000 }).toMatch(/^(trial|licensed)$/);
      };
      /** From the live list to the header's button `index`. */
      const header = async (index: number): Promise<void> => {
        await moved('UP', /^live\/header\//);
        for (let i = Number((await focus(page)).split('/')[2]); i < index; i += 1) await remote.go(next, `live/header/${i + 1}`);
        for (let i = Number((await focus(page)).split('/')[2]); i > index; i -= 1) await remote.go(back, `live/header/${i - 1}`);
      };

      await test.step('onboarding', async () => {
        // "Your choices" first, with no trial at stake; the trial's question is in the test of a TV with none, below.
        const onboarding = await toSourceTypes(remote, `locale=${locale}`, 'allow', size === 'normal' ? (screen) => look(`onboarding-${screen}`) : undefined);
        if (size === 'normal') {
          await look('onboarding-types');
          // The M3U form too (step 96f2: since the Xtream form lost them, the guide link and the
          // name show only here at first start, the guide's label the longest of the forms').
          await toSourceRow(remote, 'm3u');
          await remote.go('OK', 'form/fields/0');
          await look('onboarding-form-m3u');
          await remote.go('BACK', 'source/types/2');
          await remote.go('UP', 'source/types/1');
        } else await toSourceRow(remote, 'xtream');
        await remote.go('OK', 'form/fields/0');
        if (size === 'normal') await look('onboarding-form');
        await typeInto(remote, onboarding, 'server', host);
        await typeInto(remote, onboarding, 'username', U);
        await typeInto(remote, onboarding, 'password', P);
        await remote.expectFocus('form/actions/0');
        // The done screen with "Good to know" under the counts and the PIN's note (step 96j1: the mock's locked group).
        await settled(await startWatching(remote, onboarding, 20_000, size === 'normal' ? () => look('onboarding-done') : undefined));
      });

      if (size === 'large') {
        await test.step('"Larger text" on (Settings › Appearance, its one place since step 96d), kept from here on', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'appearance');
          await remote.go('OK', 'appearance/rows/0');
          await remote.go('DOWN', 'appearance/rows/1');
          await remote.press('OK');
          await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
        });
      }

      await test.step('live, its header and the guide', async () => {
        await fresh();
        await look('live');
        await headerRoom();
        // An alert's card with three buttons and a two-line message (step 62a).
        await pushAlert(page, REMINDER);
        await expectShown(page, 'reminder');
        await look('alert');
        await remote.press('OK');
        await expectAnswer(page, 'reminder', 'watch');
        await header(0);
        await look('live-header');
        await moved('OK', /^guide\//);
        await look('guide');
        // The cell on air of a channel with catch-up: "Watch live" or "Start over" (step 66c).
        await moved('OK', /^guide-now\//);
        await look('guide-now-menu');
        // The next programme's details: "Remind me" first (step 68b1), then "Remove reminder" under
        // the "Reminder set" line (step 96c) with the cap's line as the dialog draws it (100 reminders are too many keys), then taken out
        // again: no reminder may alert in a later step's clock jump. (The one after when the next
        // starts within 3 minutes: at XX:59 its alert took the OK, step 90c0.)
        await moved('BACK', /^guide\//);
        await toRemindable(page, remote, next);
        await moved('OK', /^programme\//);
        await expect(page.getByTestId('programme-remind')).toBeVisible();
        await expect(page.getByTestId('programme-body')).toHaveAttribute('data-status', 'read', { timeout: 10_000 });
        await look('guide-details-coming');
        await remote.press('OK');
        await expect(page.getByTestId('programme-body')).toHaveAttribute('data-reminded', 'true');
        await expect(page.getByTestId('programme-reminded')).toBeVisible();
        // Its five buttons on one line (step 96q2), the first one at its longest, with 24 px or more to spare: letters are a few
        // pixels wider on another system (French had 1 px left here and wrapped on CI, PR #51).
        expect(await page.getByTestId('programme').locator('.z-dialog__actions .z-button').evaluateAll((all) => [all.length, new Set(all.map((b) => Math.round(b.getBoundingClientRect().top))).size])).toEqual([5, 1]);
        const spare = await page.getByTestId('programme').locator('.z-dialog__actions').evaluate((row) => {
          let used = 0;
          for (const button of row.querySelectorAll('.z-button')) {
            const style = getComputedStyle(button);
            used += button.getBoundingClientRect().width + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
          }
          return row.clientWidth - used;
        });
        expect(spare).toBeGreaterThanOrEqual(24);
        await page.evaluate((text) => {
          const line = document.createElement('p');
          line.className = 'details__note details__full';
          line.setAttribute('data-testid', 'programme-full-copy');
          line.textContent = text;
          document.querySelector('[data-testid=programme-when]')!.after(line);
        }, FULL[tag]);
        await look('guide-details-reminded');
        await page.evaluate(() => document.querySelector('[data-testid=programme-full-copy]')?.remove());
        await remote.press('OK');
        await expect(page.getByTestId('programme-body')).toHaveAttribute('data-reminded', 'false');
        // The dialog closed after the start's first reminder: "My teams"' tip (step 96i2); BACK answers "Not now".
        await moved('BACK', /^guide\//);
        await expectShown(page, 'tip-follow-after-reminder');
        await look('tip-follow');
        await remote.press('BACK');
        await expectShown(page, '');
      });

      await test.step("the live list's preview: the column under the box, and the box's failure line (step 67b)", async () => {
        await fresh();
        for (let i = 1; i <= 5; i += 1) await remote.go('DOWN', `live/channels/${i}`);
        await expect(page.getByTestId('live-preview-failed')).toBeVisible({ timeout: 20_000 });
        await look('live-preview');
      });

      /** Settings › Player's ninth row, OK (On and Off go round), then back on the list's first channel. */
      const toggle = async (value: 'on' | 'off'): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'player');
        await remote.go('OK', 'player-settings/rows/0');
        for (let i = 1; i <= 8; i += 1) await remote.go('DOWN', `player-settings/rows/${i}`);
        await remote.press('OK');
        await expect(page.getByTestId('player-settings-preview')).toHaveAttribute('data-value', value);
        await remote.go('BACK', settingsRow('player'));
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
      };
      /** Settings › Appearance's third row, "List density" (step 82c2), OK (Normal and Compact go round), then back on the list's first channel. */
      const density = async (value: 'normal' | 'compact'): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'appearance');
        await remote.go('OK', 'appearance/rows/0');
        await remote.go('DOWN', 'appearance/rows/1');
        await remote.go('DOWN', 'appearance/rows/2');
        await remote.press('OK');
        await expect(page.getByTestId('player-settings-density')).toHaveAttribute('data-value', value);
        await remote.go('BACK', settingsRow('appearance'));
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
      };
      /** Settings › Appearance's fourth row, "Channel logos" (step 82c3), OK `presses` times (Off, Small, Large go round), then back on the list's first channel. */
      const logos = async (presses: number, value: 'off' | 'small' | 'large'): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'appearance');
        await remote.go('OK', 'appearance/rows/0');
        for (let i = 1; i <= 3; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
        for (let i = 0; i < presses; i += 1) await remote.press('OK');
        await expect(page.getByTestId('player-settings-logos')).toHaveAttribute('data-value', value);
        await remote.go('BACK', settingsRow('appearance'));
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
      };
      /** Settings › Appearance's fifth row, "Channel view" (step 82d), OK (List and Grid go round), then back on the first channel. */
      const view = async (value: 'list' | 'grid'): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'appearance');
        await remote.go('OK', 'appearance/rows/0');
        for (let i = 1; i <= 4; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
        await remote.press('OK');
        await expect(page.getByTestId('player-settings-view')).toHaveAttribute('data-value', value);
        await remote.go('BACK', settingsRow('appearance'));
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
      };
      /** Settings › Appearance's sixth row, "Guide density" (step 82e), OK (Normal and Compact go round), then back on the first channel. */
      const guideDensity = async (value: 'normal' | 'compact'): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'appearance');
        await remote.go('OK', 'appearance/rows/0');
        for (let i = 1; i <= 5; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
        await remote.press('OK');
        await expect(page.getByTestId('player-settings-guideDensity')).toHaveAttribute('data-value', value);
        await remote.go('BACK', settingsRow('appearance'));
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
      };

      await test.step('"Preview while browsing" off: the list at its full width with its next column (step 67c2)', async () => {
        await fresh();
        await toggle('off');
        await expect(page.getByTestId('live-preview')).toHaveCount(0);
        await expect(page.locator('[data-testid=channels] .z-row__next').first()).toBeVisible({ timeout: 10_000 });
        await look('live-no-preview');
        await toggle('on');
        await expect(page.getByTestId('live-preview')).toHaveCount(1);
      });

      await test.step('"List density: Compact" (step 82c2): one-line rows beside the preview (no programme), then at full width (the programme on now)', async () => {
        await fresh();
        await density('compact');
        const list = page.getByTestId('channels');
        await expect(list).toHaveClass(/live__channels--compact/);
        await expect(page.getByTestId('live-preview')).toHaveCount(1);
        await expect(list.locator('.z-row__now')).toHaveCount(0);
        await look('live-compact');
        // The tightest rows (step 82c3): Compact with Large logos beside the preview.
        await logos(2, 'large');
        await expect(list.locator('.z-row__logo--large').first()).toBeVisible();
        await look('live-compact-logos');
        // And the two-line rows with them, beside the preview too.
        await density('normal');
        await expect(list.locator('.z-row__logo--large').first()).toBeVisible();
        await look('live-logos');
        await logos(1, 'off');
        await expect(list.locator('.z-row__logo')).toHaveCount(0);
        await density('compact');
        await toggle('off');
        await expect(list.locator('.z-row__now').first()).toBeVisible({ timeout: 10_000 });
        await expect(list.locator('.z-row__next')).toHaveCount(0);
        await look('live-compact-wide');
        await toggle('on');
        await density('normal');
        await expect(list).not.toHaveClass(/live__channels--compact/);
      });

      await test.step('"Channel view: Grid" (step 82d): the tiles beside the preview (2 columns), then at full width (4)', async () => {
        await fresh();
        await view('grid');
        const list = page.getByTestId('channels');
        await expect(list).toHaveClass(/live__grid/);
        await expect(page.getByTestId('live-preview')).toHaveCount(1);
        await expect(list).toHaveAttribute('data-columns', '2');
        await expect(list.locator('.z-tile__subtitle').first()).toBeVisible({ timeout: 10_000 });
        // With the logos above the captions (the grid shows them whatever "Channel logos" says).
        await expect(list.locator('.z-tile__image').first()).toBeVisible({ timeout: 10_000 });
        await look('live-grid');
        await toggle('off');
        await expect(list).toHaveAttribute('data-columns', '4');
        await expect(list.locator('.z-tile__subtitle').first()).toBeVisible({ timeout: 10_000 });
        await expect(list.locator('.z-tile__image').nth(8)).toBeVisible({ timeout: 10_000 });
        await look('live-grid-wide');
        await toggle('on');
        await view('list');
        await expect(list).not.toHaveClass(/live__grid/);
      });

      await test.step('"Guide density: Compact" (step 82e): the guide\'s 14 rows and three hours', async () => {
        await fresh();
        await guideDensity('compact');
        await header(0);
        await moved('OK', /^guide\//);
        await expect(page.getByTestId('guide')).toHaveAttribute('data-span', '180');
        await look('guide-compact');
        await moved('BACK', /^live\/channels\//);
        await guideDensity('normal');
      });

      await test.step('movies and a film, series and a show, home', async () => {
        // "Watched" on both rails (step 92c): a film and a show played. A stream here never plays (the
        // mock's placeholder bytes), so the profile says so itself, in one transaction as the worker's.
        await page.evaluate(
          (watched) =>
            new Promise<void>((resolve, reject) => {
              const open = indexedDB.open('lablo');
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result;
                const tx = db.transaction('profile', 'readwrite');
                const store = tx.objectStore('profile');
                const req = store.get('current');
                req.onsuccess = () => {
                  const record = req.result as { doc: Record<string, unknown> };
                  store.put({ ...record, doc: { ...record.doc, watched } });
                };
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onerror = () => reject(tx.error);
              };
            }),
          [
            { key: 'x:s1:movie:201', kind: 'movie', updated: 2 },
            { key: 'x:s1:series:301', kind: 'series', updated: 1 },
          ],
        );
        await fresh();
        await header(1);
        await moved('OK', /^movies\//);
        await look('movies');
        await moved('OK', /^movie\//);
        await look('movie-details');
        // "Play": the film's info bar with the time left under its seek bar (step 92a). Its stream is held, so the
        // player stays "Connecting…" and the bar stays up.
        await page.route('**/movie/**', async (route) => {
          await route.fetch().catch(() => undefined);
        });
        await moved('OK', /^player\/seek\//);
        await expect(page.getByTestId('player-left')).toBeVisible();
        // Its four buttons, "Sleep timer" last (step 96n3, W5).
        await expect(page.locator('[data-testid=player-bar] .player__actions .z-button')).toHaveCount(4);
        await expect(page.getByTestId('player-sleep-button')).toBeVisible();
        await look('player-movie');
        await inBar('player-movie');
        // OK on it: 30 minutes, and the head says when playback stops, beside the time left.
        await remote.go('DOWN', 'player/actions/0');
        for (let i = 1; i <= 3; i += 1) await remote.go(next, `player/actions/${i}`);
        await remote.go('OK', 'player/actions/3');
        await expect(page.getByTestId('player-sleep')).toBeVisible();
        await look('player-movie-sleep');
        await inBar('player-movie-sleep');
        await page.unroute('**/movie/**');
        await fresh();
        await header(2);
        await moved('OK', /^series\//);
        await look('series');
        await moved('OK', /^show\//);
        await look('show-details');
        await fresh();
        await header(3);
        await moved('OK', /^home\//);
        await look('home');
        // "Get more from Lablo", Home's last shelf (step 96q1): on a Gulf TV, so prayer times is among its
        // tiles in every language; then "profiles", which waits its turn behind it, with My teams followed.
        for (const [name, fields] of [
          ['home-more', {}],
          ['home-more-viewers', { follows: [{ text: 'clock' }] }],
        ] as const) {
          await restartWith(page, fields, `/?locale=${locale}&country=SA`);
          await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
          await settled(page.getByTestId('live'));
          await header(3);
          await moved('OK', /^home\//);
          await settled(page.getByTestId('home-screen'));
          for (let i = 0; i < 6 && !/^home\/more\//.test(await focus(page)); i += 1) await remote.press('DOWN');
          await remote.expectFocus('home/more/0');
          await expect(page.getByTestId('home-more-prayer')).toBeVisible();
          await expect(page.getByTestId(name === 'home-more' ? 'home-more-follow' : 'home-more-viewers')).toBeVisible();
          await look(name);
        }
        // (Nothing followed again: "My teams" is looked at empty.)
        await restartWith(page, { follows: [] }, `/?locale=${locale}`);
        await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
      });

      await test.step('home: "Coming up for you" and a programme\'s details over it (step 68e2)', async () => {
        // 101 later today (or past midnight, a weekday), 108 (no logo: its name) a day on, 103 two days on.
        const now = Date.now();
        const at = (ms: number): number => Math.floor(ms / 60_000);
        const reminders = [
          { key: xtreamKey('s1', 'live', 101), start: at(now + 90 * 60_000), end: at(now + 150 * 60_000), title: 'Clock and Tone' },
          { key: xtreamKey('s1', 'live', 108), start: at(now + 26 * 3_600_000), end: at(now + 27 * 3_600_000), title: 'نشرة الاختبار المسائية' },
          { key: xtreamKey('s1', 'live', 103), start: at(now + 50 * 3_600_000), end: at(now + 51 * 3_600_000), title: 'Clock and Tone, the evening test card in full' },
        ];
        await restartWith(page, { reminders }, `/?locale=${locale}`);
        await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
        if (size === 'large') await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
        await settled(page.getByTestId('live'));
        await header(3);
        await moved('OK', /^home\/coming\//);
        const home = page.getByTestId('home-screen');
        await settled(home);
        await expect(page.getByTestId('home-coming-1').locator('.home__programme-channel')).toHaveText('Lablo Radio Test');
        // The channel's name on one line, as wide as the caption's text.
        const name = await page.getByTestId('home-coming-1').evaluate((tile) => {
          const own = tile.querySelector('.home__programme-channel')!;
          const box = own.getBoundingClientRect();
          const title = tile.querySelector('.z-tile__title')!.getBoundingClientRect();
          return { left: Math.round(box.left - title.left), right: Math.round(box.right - title.right), lines: Math.round(box.height / parseFloat(getComputedStyle(own).lineHeight)) };
        });
        expect(name).toEqual({ left: 0, right: 0, lines: 1 });
        await look('home-coming');
        await moved('OK', /^home-programme\//);
        await expect(page.getByTestId('programme-remind')).toBeVisible();
        await look('home-coming-details');
        await moved('BACK', /^home\/coming\//);
        await moved('BACK', /^live\/header\//);
        // (Taken out again: no alert comes over a later look, nor a row on the Reminders page.)
        await restartWith(page, { reminders: [] }, `/?locale=${locale}`);
        await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
      });

      await test.step('search: empty, with results, and the own keyboard', async () => {
        // Five recent searches of the longest (step 96p3), on show while nothing is typed.
        await restartWith(page, { searches: recentSearches(tag === 'ar') }, '/?screen=gallery');
        await fresh();
        await header(4);
        await moved('OK', /^search\//);
        // Opened from Live on "Live" (step 92e); "All" for the rows' look.
        await chooseAll(remote, tag === 'ar');
        const root = page.getByTestId('search-screen');
        await expect(root).toHaveAttribute('data-recent', '5');
        await look('search-empty');
        /** How far the recent searches' last row ("Clear recent searches") ends above the screen's safe margin (negative: past it). */
        const recentRoom = (): Promise<number> =>
          page.evaluate(() => {
            const screen = document.querySelector('[data-testid=search-screen]')!;
            const foot = screen.getBoundingClientRect().bottom - parseFloat(getComputedStyle(screen).paddingBottom);
            return Math.floor(foot - document.querySelector('[data-testid=search-recent-clear]')!.getBoundingClientRect().bottom);
          });
        expect(await recentRoom()).toBeGreaterThanOrEqual(0);
        await remote.press('OK');
        await expect(root).toHaveAttribute('data-editing', 'search-field');
        await page.keyboard.type(tag === 'ar' ? 'اختبار' : 'test');
        await expect(root).toHaveAttribute('data-answered', /.+/);
        await settled(root);
        await remote.press('OK');
        await look('search-results');
        // The filter buttons level with the field's box at both text sizes (Larger text's label line is 40 px, not 32).
        const level = await page.evaluate(() => {
          const box = document.querySelector('[data-testid=search-field] .z-field__box')!.getBoundingClientRect();
          return Array.from(document.querySelectorAll('.search__filters .z-chip')).map((chip) => {
            const r = chip.getBoundingClientRect();
            return Math.round(r.top + r.height / 2 - (box.top + box.height / 2));
          });
        });
        expect(level).toEqual([0, 0, 0, 0]);
        // Each kind's grid (step 92d): the filter buttons at the field's end, OK on one, the focus staying on it.
        await moved('UP', /^search\/field\//);
        await remote.go(next, 'search/filters/0');
        for (const [at, kind] of [
          [1, 'live'],
          [2, 'movie'],
          [3, 'series'],
        ] as const) {
          await remote.go(next, `search/filters/${at}`);
          await remote.go('OK', `search/filters/${at}`);
          await expect(root).toHaveAttribute('data-layout', kind);
          await settled(root);
          await look(`search-${kind}`);
          // The grid 16 px or more under the field's note (Larger text pushes the note to 299 px down).
          const gap = await page.evaluate(
            () => document.querySelector('[data-testid=search-results]')!.getBoundingClientRect().top - document.querySelector('[data-testid=search-field] .z-field__note')!.getBoundingClientRect().bottom,
          );
          expect(gap).toBeGreaterThanOrEqual(16);
        }
        // Opened from Movies on its longest category (step 92e): the category's line between the field and the grid,
        // 16 px under the field's note and 16 px over the grid at both text sizes, its name and button whole.
        await fresh();
        await header(1);
        await moved('OK', /^movies\/grid\//);
        await settled(page.getByTestId('movies-screen'));
        await moved(back, /^movies\/rail\//);
        const labels = await page.locator('[data-testid^=movies-chip-] .z-chip__label').allTextContents();
        const longest = labels.findIndex((label) => label.indexOf('Open Movies') !== -1);
        expect(longest).toBeGreaterThan(0);
        for (let i = Number((await focus(page)).split('/')[2]); i < longest; i += 1) await remote.go('DOWN', `movies/rail/${i + 1}`);
        await moved('OK', /^movies\/grid\//);
        await moved('BLUE', /^search\/field\//);
        await expect(root).toHaveAttribute('data-scoped', 'true');
        // The five recent searches under the category's line too, "Clear recent searches" inside the safe margin.
        await expect(root).toHaveAttribute('data-recent', '5');
        await look('search-scoped-recent');
        expect(await recentRoom()).toBeGreaterThanOrEqual(0);
        const overRecent = await page.evaluate(
          () => document.querySelector('[data-testid=search-recent]')!.getBoundingClientRect().top - document.querySelector('[data-testid=search-scope]')!.getBoundingClientRect().bottom,
        );
        expect(Math.round(overRecent)).toBe(16);
        await remote.press('OK');
        await expect(root).toHaveAttribute('data-editing', 'search-field');
        await page.keyboard.type('tears');
        await expect(root).toHaveAttribute('data-answered', 'tears');
        await expect(root).toHaveAttribute('data-count', '1');
        await settled(root);
        // (The keyboard's Done goes DOWN: to "Search everything", drawn focused in the look.)
        await remote.press('OK');
        await expect.poll(() => focus(page)).toBe('search/scope/0');
        await look('search-scoped');
        const gaps = await page.evaluate(() => {
          const top = (selector: string): number => document.querySelector(selector)!.getBoundingClientRect().top;
          const bottom = (selector: string): number => document.querySelector(selector)!.getBoundingClientRect().bottom;
          return {
            underNote: Math.round(top('[data-testid=search-scope]') - bottom('[data-testid=search-field] .z-field__note')),
            overGrid: Math.round(top('[data-testid=search-results]') - bottom('[data-testid=search-scope]')),
          };
        });
        expect(gaps).toEqual({ underNote: 16, overGrid: 16 });
        await fresh('&keyboard=own');
        await header(4);
        await moved('OK', /^search\//);
        await remote.press('OK');
        await expect(page.locator('.z-kbd')).toBeVisible();
        await look('keyboard');
        // Its second opening in the start, closed again: "Phone remote"'s tip (step 96i3), the longest of the cards.
        await remote.press('BACK');
        await expect(page.locator('.z-kbd')).toHaveCount(0);
        await remote.press('OK');
        await expect(page.locator('.z-kbd')).toBeVisible();
        await remote.press('BACK');
        await expectShown(page, 'tip-keyboard-phone');
        await look('tip-keyboard');
        await remote.press('BACK');
        await expectShown(page, '');
      });

      await test.step('the city picker (step 69c2): empty, the longest rows, a state, and the own keyboard', async () => {
        await fresh();
        await page.evaluate(() => void window.__LABLO_TEST__!.openCityPicker());
        await expect.poll(() => focus(page), { timeout: 10_000 }).toMatch(/^city-picker\//);
        await look('city-picker-empty');
        const root = page.getByTestId('city-picker');
        // The longest rows in each language («مدينة الملك فيصل العسكرية، السعودية»; a Montreal borough's long English name in Arabic too), and US rows with their states.
        const texts = tag === 'ar' ? ['الملك فيصل', 'riviere des prairies', 'springfield'] : ['mohammed bin zayed', 'riviere des prairies', 'springfield'];
        for (const [n, text] of texts.entries()) {
          await remote.press('OK');
          await expect(root).toHaveAttribute('data-editing', 'city-field');
          await page.keyboard.press('Control+A');
          await page.keyboard.press('Backspace');
          await page.keyboard.type(text);
          await expect(root).toHaveAttribute('data-query', text);
          await expect(root).not.toHaveAttribute('data-count', '0');
          await remote.press('OK');
          await expect.poll(() => focus(page)).toBe('city-picker/results/0');
          await look(`city-picker-${n}`);
          await moved('BACK', /^city-picker\/field\//);
        }
        await fresh('&keyboard=own');
        await page.evaluate(() => void window.__LABLO_TEST__!.openCityPicker());
        await expect.poll(() => focus(page), { timeout: 10_000 }).toMatch(/^city-picker\//);
        await remote.press('OK');
        await expect(page.locator('.z-kbd')).toBeVisible();
        await look('city-picker-keyboard');
      });

      await test.step('every Settings row, Player and Accessibility, Sources\' row menu and add form', async () => {
        // The licence's chip in the header's meta slot (step 72b), and "Licence" in "This TV" (bought, step 96d). At 7 days
        // (step 96h1, ux-pass T1): "Free trial: 7 days" in the accent colour, the last week's chip. The TV keeps the token,
        // and the check fails again from here ("Licence" below starts on a failed check).
        config.licence.next = { state: 'trial', trialEnds: Date.now() + 7 * 86_400_000 - 3_600_000 };
        // (Setup had no config, so it asked about no trial; the question itself is in the walk below and in setup-questions.spec.ts.)
        await answerOnTv(page, ['trialId'], true);
        await licensed();
        await expect(page.getByTestId('live-licence')).toHaveAttribute('data-urgent', 'true');
        await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '7');
        // The trial's warning (step 96h2, ux-pass T2): the app shown again in the last week (this start's first view was the
        // token kept before, at more days); BACK answers Later.
        await setHidden(page, true);
        await setHidden(page, false);
        await expectShown(page, 'trial-ends');
        await look('trial-warn');
        await remote.press('BACK');
        await expectShown(page, '');
        await look('live-licence');
        config.licence.next = null;
        await openSettings(remote, next);
        await look('settings-top');
        await toSettingsRow(remote, SETTINGS_ROWS[SETTINGS_ROWS.length - 1]!);
        await look('settings-bottom');
        // (One viewer: no "Who's watching?", step 81c3; who-switch.spec.ts fits that row.)
        for (const item of SETTINGS_ROWS) {
          // "Send a report to support" sends one: nothing to see past its row.
          if (item === 'report') continue;
          if (item === 'licence') await licensed();
          else await fresh(item === 'connection' || item === 'sources' ? `&api=${encodeURIComponent(config.origin)}` : '');
          if (item === 'connection') await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.config()?.status ?? null)).toBe('fresh');
          // "Reminders" (step 68b2): one made in the guide first (the first channel's next programme), so the page has a row.
          if (item === 'reminders') {
            await header(0);
            await moved('OK', /^guide\//);
            await settled(page.getByTestId('guide-screen'));
            await toRemindable(page, remote, next);
            await moved('OK', /^programme\//);
            await expect(page.getByTestId('programme-remind')).toBeVisible();
            await remote.press('OK');
            await expect(page.getByTestId('programme-body')).toHaveAttribute('data-reminded', 'true');
            await moved('BACK', /^guide\//);
            await moved('BACK', /^live\/channels\//);
          }
          await openSettings(remote, next);
          await toSettingsRow(remote, item);
          const before = await focus(page);
          await remote.press('OK');
          // A switch row ("Usage and crash reports") stays on its row.
          await expect
            .poll(() => focus(page), { timeout: 3_000 })
            .not.toBe(before)
            .catch(() => undefined);
          // The speed measured (a missing line fails too).
          if (item === 'connection') await expect(page.getByTestId('connection-speed')).toHaveAttribute('data-tone', /^(ok|warn|info)$/, { timeout: 30_000 });
          // (The channel's name read: the row drawn.)
          if (item === 'reminders') await expect(page.getByTestId('reminders')).toHaveAttribute('data-count', '1', { timeout: 10_000 });
          if (item === 'follows') await expect(page.getByTestId('follows')).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
          // (licence.js loaded, its page on "Check now".)
          if (item === 'licence') await expect.poll(() => focus(page), { timeout: 10_000 }).toBe('licence/actions/0');
          await look(`settings-${item}`);
          // Its logins left out: the row's other line.
          if (item === 'backup') {
            const logins = page.getByTestId('backup');
            await expect(logins).toHaveAttribute('data-logins', 'true');
            await remote.go('DOWN', 'backup/switch/1');
            await remote.press('OK');
            await expect(logins).toHaveAttribute('data-logins', 'false', { timeout: 20_000 });
            await expect(logins).toHaveAttribute('data-busy', '', { timeout: 30_000 });
            await look('settings-backup-logins-out');
          }
          // Its dialog, then "Remove reminder": the page empty (and no reminder left for a later clock jump).
          if (item === 'reminders') {
            await remote.go('OK', 'reminder-menu/actions/0');
            await look('settings-reminders-menu');
            await remote.go('OK', 'reminders/actions/0');
            await expect(page.getByTestId('reminders')).toHaveAttribute('data-count', '0');
            await look('settings-reminders-none');
          }
          // "My teams" (step 68d1): the add dialog's empty line, a long text with its line, its
          // programmes by day, then a text with none and its "Remind me of all" on (step 68e1); each
          // taken out again.
          if (item === 'follows') {
            const root = page.getByTestId('settings-screen');
            const add = async (text: string): Promise<void> => {
              await remote.go('OK', 'follow-add/field/0');
              await remote.press('OK');
              await expect(root).toHaveAttribute('data-editing', 'follow-text-input');
              await page.keyboard.type(text);
              await remote.press('OK');
              await remote.expectFocus('follow-add/actions/0');
              await remote.go('OK', 'follows/rows/1');
              await expect(page.getByTestId('follows-row-1')).toHaveAttribute('data-scan', 'done', { timeout: 10_000 });
              await settled(root);
            };
            await remote.go('OK', 'follow-add/field/0');
            await remote.go('DOWN', 'follow-add/actions/0');
            await remote.press('OK');
            await expect(page.locator('[data-testid=follow-add] [data-problem=empty]')).toHaveCount(1);
            await look('settings-follows-add');
            await remote.go('BACK', 'follows/rows/0');
            await add(tag === 'ar' ? 'نشرة الاختبار المسائية' : 'Clock and Tone');
            await look('settings-follows-text');
            await remote.go('OK', 'follow/rows/2');
            await expect(page.getByTestId('follow')).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
            await look('settings-follows-matches');
            // A match's details (step 68d2): the guide's dialog over the page (on air or to come, by the clock).
            await remote.go('OK', 'follow-programme/actions/0');
            await expect(page.getByTestId('programme-body')).toHaveAttribute('data-status', /^(read|failed)$/, { timeout: 10_000 });
            await look('settings-follows-details');
            await remote.go('BACK', 'follow/rows/2');
            await remote.go('UP', 'follow/rows/1');
            await remote.go('OK', 'follows/rows/0');
            await add('zzzz');
            await remote.go('OK', 'follow/rows/0');
            await expect(page.getByTestId('follow')).toHaveAttribute('data-status', 'ready', { timeout: 10_000 });
            await look('settings-follows-nothing');
            // (No programme: turning it on adds no reminder for a later clock jump.)
            await remote.press('OK');
            await expect(page.getByTestId('follow-row-0')).toHaveAttribute('data-value', 'on');
            await settled(root);
            await look('settings-follows-remind-on');
            await remote.press('OK');
            await expect(page.getByTestId('follow-row-0')).toHaveAttribute('data-value', 'off');
            await settled(root);
            await remote.go('DOWN', 'follow/rows/1');
            await remote.go('OK', 'follows/rows/0');
          }
          // "Prayer times" (step 69e1): the city picked by the picker (the longest row, a Montreal
          // borough), the page's top and bottom, and a prayer's page with its time moved.
          if (item === 'prayer') {
            const prayer = page.getByTestId('prayer-times');
            // (No city yet: the switch, the city's row and the Hijri date's two, steps 69f2 and 69h.)
            if ((await prayer.getAttribute('data-count')) === '4') {
              const choose = async (text: string): Promise<void> => {
                await remote.press('OK');
                await expect.poll(() => focus(page), { timeout: 10_000 }).toBe('city-picker/field/0');
                const picker = page.getByTestId('city-picker');
                await remote.press('OK');
                await expect(picker).toHaveAttribute('data-editing', 'city-field');
                await page.keyboard.type(text);
                await expect(picker).toHaveAttribute('data-query', text);
                await expect(picker).not.toHaveAttribute('data-count', '0');
                await remote.press('OK');
                await expect.poll(() => focus(page)).toBe('city-picker/results/0');
                await remote.go('OK', 'prayer-times/rows/1');
              };
              // (The far-north rule's row shows for a city that far, and then while one is stored, step 96t: a
              // seventh of the night, its longest value, chosen in Oslo and kept for the looks below.)
              await choose('oslo');
              for (let i = 2; i <= 9; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
              await remote.go('OK', 'prayer-calc/rows/0');
              await remote.go('DOWN', 'prayer-calc/rows/1');
              await remote.go('DOWN', 'prayer-calc/rows/2');
              await remote.press(next);
              await expect(page.getByTestId('prayer-far')).toHaveAttribute('data-value', 'seventh');
              await remote.go('BACK', 'prayer-times/rows/9');
              for (let i = 8; i >= 1; i -= 1) await remote.go('UP', `prayer-times/rows/${i}`);
              await choose('riviere des prairies');
            }
            await expect(prayer).toHaveAttribute('data-count', '14');
            // (The city's label, for the card below: its row is drawn only at the page's top.)
            const city = (await page.getByTestId('prayer-city').locator('.settings__name').textContent()) ?? '';
            await look('settings-prayer-city');
            // The prayer feature switched off (step 69h): the switch alone, its line; then on again.
            await remote.go('UP', 'prayer-times/rows/0');
            await remote.press('OK');
            await expect(prayer).toHaveAttribute('data-count', '1');
            await expect(page.getByTestId('prayer-enabled')).toHaveAttribute('data-value', 'off');
            await look('settings-prayer-off');
            await remote.press('OK');
            await expect(prayer).toHaveAttribute('data-count', '14');
            await remote.go('DOWN', 'prayer-times/rows/1');
            for (let i = 2; i <= 8; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
            await look('settings-prayer-bottom');
            // "Calculation" (step 96t) with the longest method: its page, with the far-north rule chosen above, and its line.
            await remote.go('DOWN', 'prayer-times/rows/9');
            await remote.go('OK', 'prayer-calc/rows/0');
            await expect(page.getByTestId('prayer-calc-page')).toHaveAttribute('data-count', '3');
            await expect(page.getByTestId('prayer-far')).toHaveAttribute('data-value', 'seventh');
            const was = (await page.getByTestId('prayer-method').getAttribute('data-value'))!;
            for (let i = 0; i < 12 && (await page.getByTestId('prayer-method').getAttribute('data-value')) !== LONGEST_METHOD; i += 1) await remote.press('OK');
            await expect(page.getByTestId('prayer-method')).toHaveAttribute('data-value', LONGEST_METHOD);
            await look('settings-prayer-calc');
            await remote.go('BACK', 'prayer-times/rows/9');
            await look('settings-prayer-calc-line');
            await remote.go('OK', 'prayer-calc/rows/0');
            for (let i = 0; i < 12 && (await page.getByTestId('prayer-method').getAttribute('data-value')) !== was; i += 1) await remote.press('OK');
            await remote.go('BACK', 'prayer-times/rows/9');
            // The Hijri date's rows (step 69f2): on, a day ahead (today's date on the line), then as they were.
            await remote.go('DOWN', 'prayer-times/rows/10');
            await remote.press('OK');
            await expect(page.getByTestId('prayer-hijri')).toHaveAttribute('data-value', 'on');
            await remote.go('DOWN', 'prayer-times/rows/11');
            await remote.press(next);
            await expect(page.getByTestId('prayer-hijriAdjust')).toHaveAttribute('data-value', '1');
            await look('settings-prayer-hijri');
            await remote.press(back);
            await expect(page.getByTestId('prayer-hijriAdjust')).toHaveAttribute('data-value', '0');
            // The countdown's row and "Remove the city" end the page (step 69h); the removal's question, then Back.
            await remote.go('DOWN', 'prayer-times/rows/12');
            await remote.go('DOWN', 'prayer-times/rows/13');
            await look('settings-prayer-end');
            await remote.go('OK', 'prayer-remove/actions/1');
            await look('settings-prayer-remove');
            await remote.go('BACK', 'prayer-times/rows/13');
            await remote.go('UP', 'prayer-times/rows/12');
            await remote.go('UP', 'prayer-times/rows/11');
            await remote.go('UP', 'prayer-times/rows/10');
            await remote.press('OK');
            await expect(page.getByTestId('prayer-hijri')).toHaveAttribute('data-value', 'off');
            // (A prayer whose alert can't come due in these steps: Isha unless the clock is near it.)
            const alerted = await upToPrayerClearOfNow(page, remote, 10);
            await remote.go('OK', 'prayer-time/rows/0');
            await remote.press(next);
            await expect(page.getByTestId('prayer-move')).not.toHaveAttribute('data-value', '0');
            await look('settings-prayer-time');
            // Its "Alert" on Pause and "For" (step 69e2a), then Off again: no card in a later look.
            await remote.go('DOWN', 'prayer-time/rows/1');
            await remote.press(next, next);
            await expect(page.getByTestId('prayer-alert')).toHaveAttribute('data-value', 'pause');
            await remote.go('DOWN', 'prayer-time/rows/2');
            await look('settings-prayer-alert');
            // (Its row's line at its longest, step 96t: how far it is moved, then the pause and its length.)
            await remote.go('BACK', `prayer-times/rows/${alerted}`);
            await look('settings-prayer-line');
            await remote.go('OK', 'prayer-time/rows/0');
            await remote.go('DOWN', 'prayer-time/rows/1');
            await remote.press(back, back);
            await expect(page.getByTestId('prayer-alert')).toHaveAttribute('data-value', 'off');
            await expect(page.getByTestId('prayer-for')).toHaveCount(0);
            // A prayer's card with the city picked (the longest label) as main's catalog words it, over the page.
            await remote.go('BACK', `prayer-times/rows/${alerted}`);
            await pushAlert(page, prayerCard(city));
            await expectShown(page, 'prayer');
            await look('settings-prayer-card');
            await remote.press('OK');
            await expectAnswer(page, 'prayer', 'resume');
            // The prayer offer's "Prayer times are on" (step 96j3) for the same city, pushed: the walk said "Not now" to the offer.
            await pushAlert(page, prayerDoneCard(city));
            await expectShown(page, 'prayer-done');
            await look('settings-prayer-done');
            await remote.press('OK');
            await expectAnswer(page, 'prayer-done', 'ok');
            // Its Ramadan card (step 96j4), pushed: the walk runs on the real clock, so no start of it is in Ramadan.
            await pushAlert(page, prayerRamadanCard());
            await expectShown(page, 'prayer-ramadan');
            await look('settings-prayer-ramadan');
            await remote.press('OK');
            await expectAnswer(page, 'prayer-ramadan', 'other');
            // The welcome tour's cards (step 96j5), pushed: one with three buttons and the last with two.
            for (const last of [false, true]) {
              await pushAlert(page, welcomeCard(last));
              await expectShown(page, 'welcome');
              await look(last ? 'settings-welcome-last' : 'settings-welcome-next');
              await remote.press('OK');
              await expectAnswer(page, 'welcome', 'show');
            }
          }
          // "Licence" (step 72b): "Check now" failing (the stand-in answers 503), then a pass with two TVs.
          if (item === 'licence') {
            const shown = page.getByTestId('licence');
            // It opens on "Buy a licence" (step 96k2, T3); "Check now" is the fourth: the focus stays on it as the buttons change.
            for (let i = 1; i <= 3; i++) await remote.go(next, `licence/actions/${i}`);
            await remote.press('OK');
            await expect(shown).toHaveAttribute('data-check', 'failed', { timeout: 15_000 });
            await look('settings-licence-failed');
            config.licence.next = { state: 'licensed', licence: { kind: 'pass', until: Date.now() + 3 * 86_400_000 }, seats: 2 };
            // (Its days count on the time it paints: a pass ending 3 days from the answer reads 3, step 72b.)
            await remote.press('OK');
            await expect(shown).toHaveAttribute('data-check', 'checked', { timeout: 15_000 });
            await expect(page.getByTestId('licence-seats')).toBeVisible();
            // (Two TVs and no code kept here: the line that the code is on the other TVs, step 73a.)
            await expect(page.getByTestId('licence-household-line')).toBeVisible();
            await look('settings-licence-pass');
            // The Lablo code (step 73a): back to a trial with no seat, "Make a Lablo code" failing (503), then made:
            // the code screen; "Done" back to the page.
            config.licence.next = { state: 'trial', trialEnds: Date.now() + 42 * 86_400_000 };
            await remote.press('OK');
            await expect(shown).toHaveAttribute('data-state', 'trial', { timeout: 15_000 });
            await expect(page.getByTestId('licence-make')).toBeVisible();
            // "Type a Lablo code" (step 73b1): a code too short (the field's problem), then a full code's notice with
            // "See the TVs" (the widest: the notice and two buttons). The stand-in's household of five, from a known code.
            config.licence.households.clear();
            const full = householdKeys(await deriveHouseholdKey(FULL_CODE));
            for (let i = 0; i < 5; i += 1) config.licence.seat(full.householdId, full.auth, sealSeatLabel(LONG_LABEL[tag], full.labelKey));
            const join = page.getByTestId('licence-join-screen');
            const typeCode = async (typed: string): Promise<void> => {
              await remote.go('UP', 'licence-join/field/0');
              await remote.press('OK');
              await expect(join).toHaveAttribute('data-editing', 'licence-join-code');
              await page.keyboard.press('Control+A');
              await page.keyboard.press('Backspace');
              await page.keyboard.type(typed);
              await remote.press('OK');
              await expect(join).toHaveAttribute('data-editing', '');
              await remote.expectFocus('licence-join/actions/0');
            };
            await remote.go(back, 'licence/actions/2');
            // The link screen (step 73b2a): the code, its QR code and the phone's steps; a phone's full code then.
            await remote.go('OK', 'licence-link/actions/0');
            const linkScreen = page.getByTestId('licence-link');
            await expect(linkScreen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
            await look('licence-link');
            config.licence.join = { state: 'trial', trialEnds: Date.now() + 42 * 86_400_000 };
            await phoneLinks(config.origin, (await linkScreen.getAttribute('data-code')) ?? '', FULL_CODE);
            await expect(linkScreen).toHaveAttribute('data-notice', 'full', { timeout: 30_000 });
            await look('licence-link-full');
            config.licence.join = null;
            await remote.go(next, 'licence-link/actions/1');
            await remote.go('OK', 'licence-link/actions/0');
            await expect(linkScreen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
            await remote.go('OK', 'licence-join/field/0');
            await typeCode('7ABC');
            await remote.press('OK');
            await expect(page.getByTestId('licence-join')).toHaveAttribute('data-problem', 'length');
            await look('licence-join-problem');
            config.licence.join = { state: 'trial', trialEnds: Date.now() + 42 * 86_400_000 };
            await typeCode(FULL_CODE);
            await remote.press('OK');
            await expect(page.getByTestId('licence-join')).toHaveAttribute('data-notice', 'full', { timeout: 30_000 });
            await look('licence-join-full');
            config.licence.join = null;
            await remote.go('BACK', 'licence/actions/2');
            await remote.go(back, 'licence/actions/1');
            await remote.press('OK');
            await expect(page.getByTestId('licence-household-line')).toHaveAttribute('data-tone', 'warn', { timeout: 30_000 });
            await look('settings-licence-make-failed');
            config.licence.household = { state: 'trial', trialEnds: Date.now() + 42 * 86_400_000 };
            await remote.press('OK');
            // The failed make kept its code, so the question before the sync comes first, then the code.
            await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-share/actions/0');
            await look('licence-share');
            await answerShare(remote, false, next);
            await remote.expectFocus('licence-code/actions/0');
            await look('licence-code');
            // Your TVs (step 73b1): this TV and four with the longest labels a TV makes (40 characters), sealed under its code.
            const made = householdKeys(await deriveHouseholdKey((await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? ''));
            for (let i = 0; i < 4; i += 1) config.licence.seat(made.householdId, made.auth, sealSeatLabel(LONG_LABEL[tag], made.labelKey));
            // A Home on the code (step 96m2, T8): every row "Covered", this TV's beside "This TV"; taken away after the sync's looks.
            config.licence.licensed(made.householdId, { kind: 'home' });
            await remote.go('OK', 'licence/actions/1');
            await expect(page.getByTestId('licence-show')).toBeVisible();
            await remote.go(next, 'licence/actions/2');
            await remote.go('OK', 'licence-tvs/rows/0');
            await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '5', { timeout: 30_000 });
            await expect(page.getByTestId('licence-tv-covered')).toHaveCount(5);
            await look('licence-tvs');
            // "Keep this TV in sync" (step 80f3) under the five, with its longest line: off until this TV says yes,
            // then on, whose run's pull the server refuses ("Lablo couldn't sync just now…"); then off's line.
            await page.route('**/v1/sync/pull', (route) => route.fulfill({ status: 503, body: '' }));
            for (let i = 1; i < 5; i += 1) await remote.go('DOWN', `licence-tvs/rows/${i}`);
            await remote.go('DOWN', 'licence-tvs/sync/0');
            const syncRow = page.getByTestId('licence-sync');
            await expect(syncRow).toHaveAttribute('data-line', 'off', { timeout: 15_000 });
            await remote.press('OK');
            await expect(syncRow).toHaveAttribute('data-line', 'failed', { timeout: 30_000 });
            await look('licence-tvs-sync-failed');
            await remote.press('OK');
            await expect(syncRow).toHaveAttribute('data-line', 'off', { timeout: 15_000 });
            await look('licence-tvs-sync-off');
            await remote.press('OK');
            await expect(syncRow).toHaveAttribute('data-line', 'failed', { timeout: 30_000 });
            await page.unroute('**/v1/sync/pull');
            config.licence.licensed(made.householdId, null);
            for (let i = 4; i >= 0; i -= 1) await remote.go('UP', `licence-tvs/rows/${i}`);
            // "Remove …?" with the longest label in its title (row 0 is this TV, "Remove this TV?").
            await remote.go('DOWN', 'licence-tvs/rows/1');
            await remote.go('OK', 'licence-remove/buttons/0');
            await look('licence-remove');
            // Past the household's cap (step 78x4): five removals in 30 days, so Remove says when one is allowed again.
            const removals = config.licence.households.get(made.householdId)!.removals;
            removals.push(...[20, 15, 10, 5, 1].map((days) => Date.now() - days * 86_400_000));
            await remote.go(next, 'licence-remove/buttons/1');
            await remote.press('OK');
            await expect(page.getByTestId('licence-remove-close')).toBeVisible({ timeout: 30_000 });
            await look('licence-remove-capped');
            removals.splice(0);
            await remote.go('OK', 'licence-tvs/rows/1');
            await remote.go('UP', 'licence-tvs/rows/0');
            // Your TVs › "Add a TV" (step 73b2b2), its views: a field problem, waiting with the new TV's
            // read, the longest notice (`join_failed`'s in both languages), then "TV added".
            for (let i = 1; i < 5; i += 1) await remote.go('DOWN', `licence-tvs/rows/${i}`);
            await remote.go('DOWN', 'licence-tvs/sync/0');
            await remote.go('DOWN', 'licence-tvs/actions/0');
            await remote.go('OK', 'licence-add-tv/field/0');
            const addTv = page.getByTestId('licence-add-tv');
            const typeLink = async (typed: string): Promise<void> => {
              await remote.go('UP', 'licence-add-tv/field/0');
              await remote.press('OK');
              await expect(page.getByTestId('licence-add-tv-screen')).toHaveAttribute('data-editing', 'licence-add-tv-code');
              await page.keyboard.press('Control+A');
              await page.keyboard.press('Backspace');
              await page.keyboard.type(typed);
              await remote.press('OK');
              await expect(page.getByTestId('licence-add-tv-screen')).toHaveAttribute('data-editing', '');
              await remote.expectFocus('licence-add-tv/actions/0');
            };
            await typeLink('7AB');
            await remote.press('OK');
            await expect(addTv).toHaveAttribute('data-problem', 'length');
            await look('licence-add-tv-problem');
            for (const [status, shown] of [
              ['join_failed', 'licence-add-tv-notice'],
              ['joined', 'licence-add-tv-added'],
            ] as const) {
              const tv = await newTv(config.origin);
              await typeLink(tv.code);
              await remote.press('OK');
              await expect(addTv).toHaveAttribute('data-phase', 'waiting', { timeout: 30_000 });
              await newTvReads(tv);
              await expect(addTv).toHaveAttribute('data-progress', 'received', { timeout: 15_000 });
              if (status === 'join_failed') await look('licence-add-tv-waiting');
              await newTvSays(tv, status);
              await expect(addTv).toHaveAttribute('data-phase', status === 'joined' ? 'added' : 'typing', { timeout: 15_000 });
              await look(shown);
            }
            await remote.press('OK');
            await expect.poll(() => focus(page)).toMatch(/^licence-tvs\//);
            await remote.go('BACK', 'licence/actions/2');
            config.licence.household = null;
            // "Check now", just before "Close" (step 96k2), past "Make a new code".
            await remote.go(next, 'licence/actions/3');
            await remote.go(next, 'licence/actions/4');
            // The lock card (step 72c): the server says locked; Back out of Settings meets the card. Then "Check now"
            // failing, "Exit Lablo?" over it, and the longer line of a TV not checked for too long; a trial lifts it again.
            // First a TV its code's One covers (step 90c2): the page's Buy button says "Upgrade to Home".
            // Bought on it a short while ago: "Ask for your money back" too, so every button the page can have at once.
            const covered = { state: 'licensed', licence: { kind: 'one' }, seats: 2, codeLicence: { kind: 'one', ones: 1 } } as const;
            config.licence.next = { ...covered, refund: { state: 'open', until: Date.now() + 10 * 86_400_000 } };
            // The page is licensed already, so its state can't tell this check's answer from the last one: wait for the
            // stand-in to take the check and the page to finish it, or the next OK joins it under load (step 95c).
            const checks = (): number => config.licence.requests.filter((request) => request.path === LICENCE_CHECK_PATH).length;
            const checksBefore = checks();
            await remote.press('OK');
            await expect.poll(checks, { timeout: 15_000 }).toBeGreaterThan(checksBefore);
            await expect(shown).toHaveAttribute('data-check', 'checked', { timeout: 15_000 });
            await expect(shown).toHaveAttribute('data-state', 'licensed', { timeout: 15_000 });
            await expect(page.locator('.licence__buttons [data-testid=licence-buy]')).toContainText(CATALOG[tag]['licence.upgrade']);
            await expect(page.locator('.licence__buttons [data-testid]')).toHaveCount(7);
            await look('settings-licence-upgrade');
            // Still on "Check now" (step 96k2); "Upgrade to Home" first.
            await remote.expectFocus('licence/actions/5');
            // The questions before the money is asked back and before a new code, each with its lines: no answer, the
            // days over; the code's five removals used up.
            const sure = page.getByTestId('licence-sure');
            await remote.go(back, 'licence/actions/4');
            await remote.go('OK', 'licence-sure/actions/0');
            await expect(page.getByTestId('licence-sure-note')).toBeVisible();
            await remote.press('OK');
            await expect(sure).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
            await look('licence-refund-failed');
            config.licence.refund = { status: 409 };
            await remote.press('OK');
            await expect(sure).toHaveAttribute('data-state', 'late', { timeout: 30_000 });
            await look('licence-refund-late');
            config.licence.refund = null;
            await remote.go('OK', 'licence/actions/4');
            await remote.go(back, 'licence/actions/3');
            await remote.go('OK', 'licence-sure/actions/0');
            await look('licence-renew');
            removals.push(...[20, 15, 10, 5, 1].map((days) => Date.now() - days * 86_400_000));
            await remote.press('OK');
            await expect(sure).toHaveAttribute('data-state', 'capped', { timeout: 30_000 });
            await look('licence-renew-capped');
            removals.splice(0);
            await remote.go('OK', 'licence/actions/3');
            // Asked: its line on the page, the button gone.
            config.licence.next = { ...covered, refund: { state: 'asked' } };
            await remote.go(next, 'licence/actions/4');
            await remote.go(next, 'licence/actions/5');
            await remote.press('OK');
            await expect(page.getByTestId('licence-refund-line')).toBeVisible({ timeout: 15_000 });
            await look('settings-licence-refund-asked');
            await remote.expectFocus('licence/actions/4');
            // From here the code holds a One that covers another TV (step 90b3): the page, the card and the Buy screen add
            // its line, the longer of the language's two (one One, or several).
            const ones = CATALOG[tag]['licence.onesElsewhere'].length > CATALOG[tag]['licence.oneElsewhere'].length ? 2 : 1;
            config.licence.next = { state: 'locked', codeLicence: { kind: 'one', ones } };
            await remote.press('OK');
            await expect(shown).toHaveAttribute('data-state', 'locked', { timeout: 15_000 });
            await expect(page.getByTestId('licence-elsewhere')).toBeVisible();
            await look('settings-licence-elsewhere');
            await goSettingsRow(remote, 'BACK', 'licence');
            await remote.press('BACK');
            await expect.poll(() => focus(page), { timeout: 10_000 }).toBe('licence-lock/actions/0');
            await look('licence-lock');
            // The Buy screen from the card's Buy (step 74a3): its offers; "I have a voucher" with a problem, then a
            // voucher no one has; a refused create's lines under the offers (step 96k1's two causes); "Buy on your
            // phone"'s QR screen (step 78w4b2b); a purchase not confirmed. The stand-in answers `locked` throughout, so
            // the card stays under it.
            await remote.go('OK', 'licence-buy/offers/0');
            await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-count', '2');
            // The code holds a One: the upgrade in Home's place (step 90c2), then One.
            await expect(page.getByTestId('licence-buy-offer-0')).toContainText(CATALOG[tag]['licence.buyUpgradeLine']);
            await look('licence-buy');
            // Home's row, where a code with no One has it: its words drawn over the upgrade's, then undone.
            const swapRow = (from: readonly string[], to: readonly string[]): Promise<void> =>
              page.evaluate(
                ([was, now]) => {
                  const row = document.querySelector('[data-testid=licence-buy-offer-0]')!;
                  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
                  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
                    let words = node.textContent ?? '';
                    for (let i = 0; i < was!.length; i++) words = words.split(was![i]!).join(now![i]!);
                    node.textContent = words;
                  }
                },
                [from, to] as const,
              );
            const upgradeWords = [CATALOG[tag]['licence.buyUpgradeLine'], CATALOG[tag]['licence.upgrade'], '12.00'];
            const homeWords = [CATALOG[tag]['licence.buyHomeLine'], CATALOG[tag]['licence.home'], '24.99'];
            await swapRow(upgradeWords, homeWords);
            await expect(page.getByTestId('licence-buy-offer-0')).toContainText(CATALOG[tag]['licence.buyHomeLine']);
            await look('licence-buy-home');
            await swapRow(homeWords, upgradeWords);
            // A Samsung account that holds a One for the code already (step 90b3b): One off the shelf, and a line under
            // the elsewhere one. Drawn in (the fake store's `?store-owned=one` would take One off every Buy screen of this
            // walk), then undone.
            await page.evaluate((line) => {
              const elsewhere = document.querySelector('[data-testid=licence-buy-elsewhere]')!;
              elsewhere.insertAdjacentHTML('afterend', elsewhere.outerHTML.replace('licence-buy-elsewhere', 'licence-buy-owned'));
              document.querySelector('[data-testid=licence-buy-owned]')!.textContent = line;
              (document.querySelector('[data-testid=licence-buy-offer-1]') as HTMLElement).style.display = 'none';
            }, CATALOG[tag]['licence.oneOwned']);
            await look('licence-buy-owned');
            await page.evaluate(() => {
              document.querySelector('[data-testid=licence-buy-owned]')!.remove();
              (document.querySelector('[data-testid=licence-buy-offer-1]') as HTMLElement).style.display = '';
            });
            await remote.go('DOWN', 'licence-buy/offers/1');
            await remote.go('DOWN', 'licence-buy/actions/0');
            await remote.go(next, 'licence-buy/actions/1');
            await remote.go('OK', 'licence-voucher/field/0');
            const voucherScreen = page.getByTestId('licence-voucher-screen');
            const typeVoucher = async (typed: string): Promise<void> => {
              await remote.go('UP', 'licence-voucher/field/0');
              await remote.press('OK');
              await expect(voucherScreen).toHaveAttribute('data-editing', 'licence-voucher-code');
              await page.keyboard.press('Control+A');
              await page.keyboard.press('Backspace');
              await page.keyboard.type(typed);
              await remote.press('OK');
              await expect(voucherScreen).toHaveAttribute('data-editing', '');
              await remote.expectFocus('licence-voucher/actions/0');
            };
            await typeVoucher('K7Q2');
            await remote.press('OK');
            await expect(page.getByTestId('licence-voucher')).toHaveAttribute('data-problem', 'length');
            await look('licence-voucher-problem');
            config.licence.redeem = { state: 'locked' };
            await typeVoucher('AAAA BBBB CCCC');
            await remote.press('OK');
            await expect(page.getByTestId('licence-voucher')).toHaveAttribute('data-notice', 'unknown', { timeout: 30_000 });
            await look('licence-voucher-unknown');
            config.licence.redeem = null;
            await remote.go('BACK', 'licence-buy/actions/1');
            await remote.go('UP', 'licence-buy/offers/1');
            config.licence.household = { status: 409 };
            await remote.press('OK');
            // The box beside the pay button (legal Task 10), for One: its lines and "I agree and pay", then the pay.
            await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'agree');
            await look('licence-buy-box');
            await agreeAndPay(remote);
            // A seated TV: this TV is on another code (step 96k1, T10). Then a full code's line and its "See the TVs"
            // before the voucher, drawn in, then the button taken out again.
            await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-notice', 'elsewhere', { timeout: 30_000 });
            await remote.expectFocus('licence-buy/offers/1');
            await look('licence-buy-elsewhere');
            await page.evaluate(
              ([line, see]) => {
                document.querySelector('[data-testid=licence-buy-notice]')!.textContent = line!;
                const voucher = document.querySelector('[data-testid=licence-buy-voucher]')!;
                voucher.insertAdjacentHTML('beforebegin', voucher.outerHTML.replace('licence-buy-voucher', 'licence-buy-see'));
                document.querySelector('[data-testid=licence-buy-see] .z-button__label')!.textContent = see!;
              },
              [CATALOG[tag]['licence.buyFull'], CATALOG[tag]['licence.seeTvs']] as const,
            );
            await look('licence-buy-full');
            await page.evaluate(() => document.querySelector('[data-testid=licence-buy-see]')!.remove());
            // The upgrade refused at its start (step 90c2): its line in the notice's place, drawn in.
            await page.evaluate((line) => {
              document.querySelector('[data-testid=licence-buy-notice]')!.textContent = line;
            }, CATALOG[tag]['licence.upgradeChanged']);
            await look('licence-buy-changed');
            // "Buy on your phone" (step 78w4b2b): the QR screen over Buy, waiting; then its late line and "Check again"
            // written in (its 60 checks take 10 minutes). Close goes back to Buy; its checks go on, answered `locked`.
            config.licence.household = { state: 'locked' };
            await remote.go('DOWN', 'licence-buy/actions/0');
            await remote.press('OK');
            // Its box first (Task 10), "I agree and pay on my phone".
            await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'agree');
            await look('licence-buy-box-phone');
            await agreeAndPay(remote, CATALOG[tag]['licence.agreePhone']);
            await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-phone/actions/0');
            await look('licence-phone');
            await page.evaluate(
              ([line, again]) => {
                document.querySelector('[data-testid=licence-phone-state]')!.textContent = line!;
                const close = document.querySelector('[data-testid=licence-phone-close]')!;
                close.insertAdjacentHTML('beforebegin', close.outerHTML.replace('licence-phone-close', 'licence-phone-again'));
                document.querySelector('[data-testid=licence-phone-again] .z-button__label')!.textContent = again!;
              },
              [CATALOG[tag]['licence.late'], CATALOG[tag]['licence.checkAgain']],
            );
            await look('licence-phone-late');
            await remote.go('OK', 'licence-buy/actions/0');
            // (The create run redrew the zones: UP meets the first offer.)
            await remote.go('UP', 'licence-buy/offers/0');
            await remote.go('DOWN', 'licence-buy/offers/1');
            config.licence.household = { state: 'locked' };
            config.licence.purchase = { status: 503 };
            await remote.press('OK');
            await agreeAndPay(remote);
            await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'unconfirmed', { timeout: 30_000 });
            await look('licence-buy-unconfirmed');
            config.licence.household = null;
            config.licence.purchase = null;
            await remote.go(next, 'licence-buy/actions/1');
            await remote.go('OK', 'licence-lock/actions/0');
            config.licence.next = null;
            await remote.go(next, 'licence-lock/actions/1');
            await remote.go(next, 'licence-lock/actions/2');
            await remote.press('OK');
            await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-check', 'failed', { timeout: 15_000 });
            await page.evaluate((line) => {
              document.querySelector('[data-testid=licence-lock-line]')!.textContent = line;
            }, CATALOG[tag]['licence.unchecked']);
            // The offline card (step 96k3, T4), drawn in over this one: its title, its failed check's line and its
            // five buttons ("Check now" first and teal, "Check the connection", Buy last and plain). The stand-in can't
            // make this TV `unchecked` here (licence-lock and licence-never-online walk the real card). Then the card's
            // own title, line and buttons put back (Preact keeps its nodes: only their text and the row's display change).
            await page.evaluate(
              ([title, still, connection]) => {
                const text = (id: string): Text => document.querySelector(`[data-testid=${id}]`)!.firstChild as Text;
                const row = document.querySelector<HTMLElement>('[data-testid=licence-lock] .licence__buttons')!;
                row.setAttribute('data-saved', JSON.stringify([text('licence-lock-title').data, text('licence-lock-check-line').data]));
                text('licence-lock-title').data = title!;
                text('licence-lock-check-line').data = still!;
                const copy = row.cloneNode(true) as HTMLElement;
                const by = (id: string): HTMLElement => copy.querySelector<HTMLElement>(`[data-testid=${id}]`)!;
                const [check, have, settings, buy] = [by('lock-check'), by('lock-have'), by('lock-settings'), by('lock-buy')];
                const added = have.cloneNode(true) as HTMLElement;
                added.setAttribute('data-testid', 'lock-connection');
                added.querySelector('.z-button__label')!.textContent = connection!;
                copy.append(check, added, have, settings, buy);
                buy.classList.remove('z-button--primary');
                check.classList.add('z-button--primary');
                copy.setAttribute('data-drawn', 'offline');
                row.style.display = 'none';
                row.after(copy);
              },
              [CATALOG[tag]['lock.offlineTitle'], CATALOG[tag]['lock.stillOffline'], CATALOG[tag]['lock.connection']] as const,
            );
            expect(await page.locator('[data-drawn=offline] [data-testid]').evaluateAll((all) => all.map((one) => one.getAttribute('data-testid')))).toEqual(['lock-check', 'lock-connection', 'lock-have', 'lock-settings', 'lock-buy']);
            await look('licence-lock-unchecked');
            await page.evaluate(() => {
              const text = (id: string): Text => document.querySelector(`[data-testid=${id}]`)!.firstChild as Text;
              const row = document.querySelector<HTMLElement>('[data-testid=licence-lock] .licence__buttons:not([data-drawn])')!;
              const [title, line] = JSON.parse(row.getAttribute('data-saved')!) as [string, string];
              text('licence-lock-title').data = title;
              text('licence-lock-check-line').data = line;
              document.querySelector('[data-drawn=offline]')!.remove();
              row.style.display = '';
              row.removeAttribute('data-saved');
            });
            await remote.go('BACK', 'licence-exit/buttons/0');
            await look('licence-lock-exit');
            await remote.go('OK', 'licence-lock/actions/2');
            // A blocked TV (step 94c4): its card ("This TV is blocked", why: `notice`, the longest
            // reason (legal Task 13), where to write, the TV ID; "Check now" and Settings), Settings ›
            // Licence (why and where to write, the ID, "Check now" and Close) and About's page with the
            // ID; then back on the card's "Check now".
            config.licence.next = { state: 'locked', blocked: true, why: 'notice' };
            await remote.press('OK');
            await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'blocked', { timeout: 15_000 });
            await expect.poll(() => focus(page), { timeout: 10_000 }).toBe('licence-lock/actions/0');
            await expect(page.getByTestId('licence-lock-tv-id')).toBeVisible();
            await expect(page.getByTestId('licence-lock-write')).toBeVisible();
            // (The walk wrote over the line's text above, so Preact no longer updates that box: its line written in.)
            await page.evaluate((line) => {
              document.querySelector('[data-testid=licence-lock-line]')!.textContent = line;
            }, CATALOG[tag]['licence.blockedNotice']);
            await look('licence-lock-blocked');
            await remote.go(next, 'licence-lock/actions/1');
            await remote.go('OK', SETTINGS_FIRST);
            await toSettingsRow(remote, 'licence');
            await remote.go('OK', 'licence/actions/0');
            await expect(page.getByTestId('licence')).toHaveAttribute('data-reason', 'blocked');
            await expect(page.getByTestId('licence-tv-id')).toBeVisible();
            await look('settings-licence-blocked');
            await goSettingsRow(remote, 'BACK', 'licence');
            await fromSettingsRow(remote, 'licence', 'about');
            await remote.go('OK', 'about/rows/0');
            await remote.go('OK', 'about-info/actions/0');
            await expect(page.getByTestId('about-tv-id')).toBeVisible();
            await look('settings-about-info');
            await remote.go('BACK', 'about/rows/0');
            await goSettingsRow(remote, 'BACK', 'about');
            await remote.go('BACK', 'licence-lock/actions/1');
            await remote.go(tag === 'ar' ? 'RIGHT' : 'LEFT', 'licence-lock/actions/0');
            config.licence.next = { state: 'trial', trialEnds: Date.now() + 42 * 86_400_000 };
            await remote.press('OK');
            await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
            config.licence.next = null;
          }
          if (item === 'player') {
            // Step 96n1: "Info bar stays" at 9, "Accessibility" last at 10.
            for (let i = 1; i <= 10; i += 1) await remote.go('DOWN', `player-settings/rows/${i}`);
            await look('settings-player-bottom');
            await remote.go('OK', 'player-access/rows/0');
            await look('settings-player-access');
          }
          // "Appearance" (step 82b): the theme's longest value, "High contrast", then round to Dark again.
          if (item === 'appearance') {
            const theme = page.getByTestId('player-settings-theme');
            await remote.press('OK', 'OK');
            await expect(theme).toHaveAttribute('data-value', 'contrast');
            await look('settings-appearance-contrast');
            await remote.press('OK', 'OK');
            await expect(theme).toHaveAttribute('data-value', 'dark');
          }
          if (item === 'sources') {
            await moved('OK', /^(?!sources\/sources\/0$)/);
            await look('settings-sources-menu');
            // "Rename" (step 96f3): the form with its hint, which names the server.
            await remote.go('DOWN', 'source-menu/actions/1');
            await remote.go('OK', 'source-rename/field/0');
            await look('settings-sources-rename');
            await remote.go('BACK', 'sources/sources/0');
            await remote.go('UP', 'sources/header/0');
            await remote.go(next, 'sources/header/1');
            await remote.go('OK', 'source-add/fields/0');
            await look('settings-sources-add');
            // A phone's source waits for "Add": a long server and a long name, the question's most words.
            await remote.go('BACK', 'sources/header/1');
            await remote.go(back, 'sources/header/0');
            await remote.go('OK', 'pair/actions/0');
            const pair = page.getByTestId('pair');
            await expect(pair).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
            await phoneSends(config.origin, (await pair.getAttribute('data-code')) ?? '', { v: 1, source: { type: 'm3u', url: 'http://playlists-for-the-living-room.eu-west-3.example.com/a.m3u' }, name: LONG_LABEL[tag] });
            await expect(pair).toHaveAttribute('data-view', 'confirm', { timeout: 15_000 });
            await look('settings-sources-pair-confirm');
          }
        }
      });

      await test.step('Back on the live screen, then the player (a start after it plays reopens it: last)', async () => {
        await fresh();
        await remote.press('BACK');
        await look('live-back');
        await fresh();
        await moved('OK', /^player\//);
        // The first channel has catch-up: "Start over" at the end of the programme's line (step 66c).
        await expect(page.getByTestId('player-start-over')).toBeVisible();
        await look('player');
        await inBar('player');
        // "Picture" twice: fit, zoom, stretch, the row's longest words (step 66e).
        await remote.go(next, 'player/actions/2');
        await remote.press('OK', 'OK');
        await expect(page.getByTestId('player-picture')).toContainText({ en: 'Stretch', ar: 'تمديد', fr: 'Étirer', es: 'Estirar' }[tag]);
        await look('player-stretch');
        await inBar('player-stretch');
        // "Edit": "Sleep timer" under "Stream info", stepped to its longest, 120 minutes (step 96n3, W5).
        for (let i = 3; i <= 4; i += 1) await remote.go(next, `player/actions/${i}`);
        await remote.go('OK', 'channel-edit/actions/0');
        await expect(page.getByTestId('channel-edit')).toHaveAttribute('data-pending', '0');
        await remote.go('DOWN', 'channel-edit/actions/1');
        await remote.press('OK', 'OK', 'OK', 'OK');
        await expect(page.getByTestId('channel-edit-sleep')).toHaveAttribute('data-minutes', '120');
        await look('player-edit-sleep');
        // Back: the bar's head with "Stops in 2 h 0 min" before the clock, and the programme's "Start over".
        await remote.go('BACK', 'player/actions/4');
        await expect(page.getByTestId('player-sleep')).toBeVisible();
        await look('player-sleep');
        await inBar('player-sleep');
        // "Start over" plays the programme on air from the archive: its seek bar ends with the time behind live (step 66d) and "Go live" (step 66e).
        await remote.go(next, 'player/actions/5');
        await remote.go('OK', 'player/seek/0');
        await expect(page.getByTestId('player-seek')).toHaveAttribute('data-behind', /^[1-9]\d*$/);
        await expect(page.getByTestId('player-go-live')).toBeVisible();
        await look('player-behind');
        await inBar('player-behind');
      });

      await test.step("the live list's preview ended by itself: the box's line (step 67d2; after the player, since a start now reopens it, on a clock the test moves)", async () => {
        await page.clock.install();
        // A Gulf TV (any language): the walk's one start after a play, so the prayer offer's (step 96j3).
        // The offer is for a TV with no city: the prayer walk's city cleared first.
        await restartWith(page, { prayer: null }, `/?locale=${locale}&country=SA`);
        // The player drawn with its focus, as live.spec.ts waits after a relaunch: a Back pressed when
        // only the engine's focus was there was lost twice at 4 workers (leg 372; CI once, leg 248).
        await remote.expectFocus('player/actions/1', 20_000);
        // Back: the stream goes on in the box, and four hours with no key end it. (The longer of its two lines: no key.)
        await moved('BACK', /^live\/channels\//);
        // The player closed: the prayer offer, the city's name first; "Not now" (BACK) ends it.
        await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-offer');
        await look('tip-prayer');
        await remote.press('BACK');
        await expectShown(page, '');
        await expect(page.getByTestId('live-preview')).toHaveAttribute('data-on', 'true', { timeout: 10_000 });
        await page.clock.fastForward('04:00:05');
        await expect(page.getByTestId('live-preview-rested')).toHaveAttribute('data-reason', 'idle');
        await look('live-preview-rested');
        // "Recently watched" (step 92b): the rail's first entry since the player played a channel, focused.
        await moved('BACK', /^live\/rail\//);
        await remote.go('UP', 'live/rail/0');
        await expect(page.getByTestId('chip-0').locator('.z-chip__label')).toHaveText({ en: ENGLISH, ar: AR, fr: FR, es: ES }[tag]['live.recent']);
        await look('live-recent');
      });

      expect(found).toEqual({});
    });
  }
}

/**
 * A TV that said "Not now" to its ID where the config locks it (step 96y): the trial's question with "Not now (no free
 * trial)" (at the normal size: a first start is never large), the lock card with its five buttons, both
 * its lines and a failed "Check now", "Allow this TV's ID" (with no ID to give, then with the server down), and the
 * Licence page with "Allow this TV's ID". No text is written in: every screen is the app's own.
 */
for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'fr-CA', tag: 'fr' },
  { locale: 'es-US', tag: 'es' },
] as const) {
  for (const size of ['normal', 'large'] as const) {
    test(`a TV with no free trial: every text fits its box (${locale}, ${size} text)`, async ({ page }) => {
      test.setTimeout(120_000);
      const next: Key = tag === 'ar' ? 'LEFT' : 'RIGHT';
      const remote = new RemoteDriver(page);
      const query = `locale=${locale}&api=${encodeURIComponent(config.origin)}`;
      const found: Record<string, Misfit[]> = {};
      const look = async (name: string): Promise<void> => {
        await page.waitForTimeout(300);
        const list = await misfits(page);
        if (list.length > 0) found[name] = list;
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${size}-${name}.png`), animations: 'disabled' });
      };
      const locked = (): Promise<void> => expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      /** The space between the buttons' lines where they wrap (Spanish and French with Larger text), in px; `null`: one line. */
      const lineGap = (): Promise<number | null> =>
        page.evaluate(() => {
          const boxes = [...document.querySelectorAll('.licence__buttons .z-button')].map((button) => button.getBoundingClientRect());
          const below = boxes.filter((box) => box.top > boxes[0]!.top + 1);
          return below.length === 0 ? null : Math.min(...below.map((box) => box.top)) - boxes[0]!.bottom;
        });
      const apart = async (): Promise<void> => {
        const gap = await lineGap();
        if (gap !== null) expect(gap).toBeGreaterThanOrEqual(12);
      };

      config.licence.next = null;
      const onboarding = await fillXtream(remote, { host, username: U, password: P }, query, 'not-now', async (screen) => {
        if (screen !== 'trial') return;
        await expect(page.getByTestId('action-1')).toHaveText(CATALOG[tag]['trial.no']);
        if (size === 'normal') await look('onboarding-trial');
      });
      await remote.press('OK');
      await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
      await remote.press('OK');
      await locked();
      if (size === 'large') {
        await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?${query}`);
        await locked();
        await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      }

      // The card: "Check now" fails (the stand-in answers 503), so its line is there too.
      for (let i = 1; i <= 3; i += 1) await remote.go(next, `licence-lock/actions/${i}`);
      await remote.press('OK');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-check', 'failed', { timeout: 15_000 });
      await expect(page.locator('[data-testid=licence-lock] .licence__buttons .z-button')).toHaveCount(5);
      await look('licence-lock-no-trial');
      await apart();

      // "Allow this TV's ID": this browser has none to give.
      await remote.go(tag === 'ar' ? 'RIGHT' : 'LEFT', 'licence-lock/actions/2');
      await remote.go(tag === 'ar' ? 'RIGHT' : 'LEFT', 'licence-lock/actions/1');
      await remote.go('OK', 'licence-allow/actions/0');
      await look('licence-allow');
      await remote.press('OK');
      await expect(page.getByTestId('licence-allow')).toHaveAttribute('data-state', 'no-id', { timeout: 15_000 });
      await look('licence-allow-no-id');
      await remote.go('BACK', 'licence-lock/actions/1');

      // Settings › Licence.
      for (let i = 2; i <= 4; i += 1) await remote.go(next, `licence-lock/actions/${i}`);
      await remote.go('OK', 'settings/items/0');
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      await expect(page.getByTestId('licence-allow-open')).toBeVisible();
      await look('settings-licence-no-trial');
      await apart();

      // With an ID, the server still down.
      await page.goto(`/?${query}&device=text-fit-96y`);
      await locked();
      await remote.go(next, 'licence-lock/actions/1');
      await remote.go('OK', 'licence-allow/actions/0');
      await remote.press('OK');
      await expect(page.getByTestId('licence-allow')).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
      await look('licence-allow-failed');

      expect(found).toEqual({});
    });
  }
}

/** Home with nothing but "Get more from Lablo" (step 96q1): a source of live channels only, so the empty screen's line above the shelf. */
for (const [locale, next, words] of [
  ['en-US', 'RIGHT', ENGLISH],
  ['ar-SA', 'LEFT', AR],
  ['fr-CA', 'RIGHT', FR],
  ['es-US', 'RIGHT', ES],
] as const) {
  test(`"Get more from Lablo" alone on Home fits its box, with Larger text (${locale})`, async ({ page }) => {
    test.setTimeout(60_000);
    for (const action of ['get_vod_streams', 'get_series']) {
      await page.route(new RegExp(`/player_api\\.php\\?.*action=${action}(&|$)`), (route) => route.fulfill({ contentType: 'application/json', body: '[]' }));
    }
    const remote = new RemoteDriver(page);
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?locale=${locale}`);
    await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
    await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
    await settled(page.getByTestId('live'));
    await remote.go('UP', 'live/header/0');
    for (let i = 1; i <= 3; i += 1) await remote.go(next, `live/header/${i}`);
    await remote.go('OK', 'home/more/0');
    const home = page.getByTestId('home-screen');
    await settled(home);
    await expect(home).toHaveAttribute('data-shelves', 'more');
    await expect(page.getByTestId('home-empty')).toHaveText(words['home.empty']);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, `${locale.slice(0, 2)}-large-home-more-alone.png`), animations: 'disabled' });
    expect(await misfits(page)).toEqual([]);
  });
}
