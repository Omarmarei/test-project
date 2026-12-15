import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { answerTip } from './alerts';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { untranslated } from './parental-steps';
import { appIdle } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * Settings › "Player" (RELAY step 38d3) on the mock's panel, in English, Arabic and the
 * pseudo-locale: the row and its page (the values the start has: the app's language, no
 * subtitles, Medium, Fit; the modes of the desktop's `<video>`); each row changed in place, by OK
 * round its values and by the arrows towards the reading end, stopping at the end; the profile's
 * four fields; then the player: the picture in the chosen mode (`data-picture`, the info bar's
 * "Picture: …", the `<video>`'s fit) and the subtitles' size (`data-subtitle-size`: the overlay
 * draws only cues the app has, and the desktop gives it none); a restart keeping all of it. The
 * languages are applied on real tracks in `player-media.spec.ts`.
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

async function text(page: Page, selector: string): Promise<string> {
  return stripIsolates((await page.locator(selector).first().textContent()) ?? '');
}

/** The profile's player fields this page sets (absent: `null`), read from IndexedDB. */
function storedPlayer(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const player = ((req.result as { doc?: { player?: Record<string, unknown> } } | undefined)?.doc?.player ?? {}) as Record<string, unknown>;
            resolve({ audioLang: player['audioLang'] ?? null, subtitleLang: player['subtitleLang'] ?? null, subtitleSize: player['subtitleSize'] ?? null, picture: player['picture'] ?? null });
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** The `<video>`'s fit and box on the stage (`null`: no video yet). */
function picture(page: Page) {
  return page.evaluate(() => {
    const video = document.querySelector('#stage video');
    if (video === null) return null;
    const r = video.getBoundingClientRect();
    return { fit: getComputedStyle(video).objectFit, left: r.left, top: r.top, width: r.width, height: r.height };
  });
}

const ROWS = ['audio', 'subtitles', 'size', 'picture'] as const;

/** A row's chevrons as drawn (step 96s): each one's opacity (`null`: not drawn) and the side of the value it is on, the value between them. */
function chevrons(page: Page, row: string) {
  return page.evaluate((id) => {
    const box = (suffix: string) => document.querySelector(`[data-testid="player-settings-${id}-value${suffix}"]`);
    const value = box('')!.getBoundingClientRect();
    const side = (suffix: string) => {
      const el = box(suffix);
      if (el === null) return null;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return { opacity: style.visibility === 'hidden' ? 'hidden' : style.opacity, side: r.right <= value.left ? 'left' : r.left >= value.right ? 'right' : 'over', edge: style.borderTopWidth };
    };
    return { back: side('-back'), on: side('-on'), left: Math.round(value.left), width: Math.round(value.width) };
  }, row);
}

/** Each row's value as stored (`data-value`). */
function values(page: Page): Promise<(string | null)[]> {
  return Promise.all(ROWS.map((row) => page.getByTestId(`player-settings-${row}`).getAttribute('data-value')));
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'en-XA', tag: 'en-XA' },
] as const) {
  const words = tag === 'ar' ? AR : tag === 'en' ? ENGLISH : null;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';

  test(`Settings › "Player": each row changed in place, kept in the profile, and the picture and the subtitles' size applied in the player, through a restart (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    await test.step('the row, first in "Watching" above "Appearance" (steps 82b, 96d)', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'player');
      if (words !== null) {
        expect(await text(page, '[data-testid=settings-player] .settings__name')).toBe(words['settings.player']);
        expect(await text(page, '[data-testid=settings-player] .settings__hint')).toBe(words['settings.playerHint']);
      }
      await remote.go('DOWN', settingsRow('appearance'));
      await remote.go('UP', settingsRow('player'));
    });

    await test.step("its page on the start's values and the desktop's modes", async () => {
      await remote.go('OK', 'player-settings/rows/0');
      const shown = page.getByTestId('player-settings');
      await expect(shown).toHaveAttribute('data-modes', 'fit zoom stretch 4:3');
      expect(await values(page)).toEqual(['app', 'off', 'm', 'fit']);
      // The settings' list isn't painted under it.
      await expect(page.getByTestId('settings')).toHaveCount(0);
      if (words !== null) {
        expect(await text(page, '[data-testid=player-settings] .settings__title')).toBe(words['settings.player']);
        const names = await Promise.all(ROWS.map((row) => text(page, `[data-testid=player-settings-${row}] .settings__name`)));
        expect(names).toEqual([words['playerSettings.audio'], words['tracks.subtitles'], words['playerSettings.size'], words['playerSettings.picture']]);
        const shownValues = await Promise.all(ROWS.map((row) => text(page, `[data-testid=player-settings-${row}-value]`)));
        expect(shownValues).toEqual([words['playerSettings.app'], words['tracks.off'], words['tracks.size.m'], words['player.picture.fit']]);
      } else {
        expect(await untranslated(page, '[data-testid=settings-screen]')).toEqual([]);
      }
    });

    await test.step('each row changed: OK round the values, the arrows towards the reading end and no further', async () => {
      // Audio: OK, from the app's language to Arabic.
      await remote.press('OK');
      await expect(page.getByTestId('player-settings-audio')).toHaveAttribute('data-value', 'ar');
      // Subtitles: towards the reading end, Arabic, English, French then Spanish (step 84b), and no
      // further; then back to Arabic.
      await remote.go('DOWN', 'player-settings/rows/1');
      for (const lang of ['ar', 'en', 'fr', 'es']) {
        await remote.press(next);
        await expect(page.getByTestId('player-settings-subtitles')).toHaveAttribute('data-value', lang);
      }
      if (words !== null) await expect(page.getByTestId('player-settings-subtitles')).toContainText(words['lang.es']);
      await remote.press(next);
      await remote.expectFocus('player-settings/rows/1');
      await expect(page.getByTestId('player-settings-subtitles')).toHaveAttribute('data-value', 'es');
      // Its chevrons (step 96s, G3): the reading end's on the next key's side, dimmed here at the end.
      const [start, end] = tag === 'ar' ? ['right', 'left'] : ['left', 'right'];
      const atEnd = await chevrons(page, 'subtitles');
      expect(atEnd).toMatchObject({ back: { opacity: '1', side: start }, on: { opacity: '0.4', side: end } });
      expect(await chevrons(page, 'audio')).toMatchObject({ back: null, on: null });
      await page.screenshot({ path: path.join(SHOTS, `settings-player-chevrons-${tag}.png`), animations: 'disabled' });
      // With the pointer a click is OK, round the list: the way back hides, the other never dims.
      const row = (await page.getByTestId('player-settings-subtitles').boundingBox())!;
      await page.mouse.move(row.x + 200, row.y + 20);
      await page.mouse.move(row.x + 220, row.y + 24);
      await expect.poll(async () => (await chevrons(page, 'subtitles')).back?.opacity).toBe('hidden');
      expect((await chevrons(page, 'subtitles')).on?.opacity).toBe('1');
      await remote.press(next);
      await expect.poll(async () => (await chevrons(page, 'subtitles')).back?.opacity).toBe('1');
      await remote.expectFocus('player-settings/rows/1');
      await expect(page.getByTestId('player-settings-subtitles')).toHaveAttribute('data-value', 'es');
      for (const lang of ['fr', 'en', 'ar']) {
        await remote.press(back);
        await expect(page.getByTestId('player-settings-subtitles')).toHaveAttribute('data-value', lang);
      }
      // Between the ends neither dims; off the row they go and the value stays where it was.
      const middle = await chevrons(page, 'subtitles');
      expect(middle).toMatchObject({ back: { opacity: '1' }, on: { opacity: '1' } });
      // Size: one step larger.
      await remote.go('DOWN', 'player-settings/rows/2');
      expect(await chevrons(page, 'subtitles')).toEqual({ ...middle, back: null, on: null });
      await remote.press(next);
      await expect(page.getByTestId('player-settings-size')).toHaveAttribute('data-value', 'l');
      // Picture: OK twice, Zoom then Stretch.
      await remote.go('DOWN', 'player-settings/rows/3');
      await remote.press('OK');
      await expect(page.getByTestId('player-settings-picture')).toHaveAttribute('data-value', 'zoom');
      await remote.press('OK');
      await expect(page.getByTestId('player-settings-picture')).toHaveAttribute('data-value', 'stretch');
      if (words !== null) {
        const shownValues = await Promise.all(ROWS.map((row) => text(page, `[data-testid=player-settings-${row}-value]`)));
        expect(shownValues).toEqual([words['lang.ar'], words['lang.ar'], words['tracks.size.l'], words['player.picture.stretch']]);
      } else {
        expect(await untranslated(page, '[data-testid=settings-screen]')).toEqual([]);
      }
      await page.screenshot({ path: path.join(SHOTS, `settings-player-${tag}.png`), animations: 'disabled' });
      await expect.poll(() => storedPlayer(page)).toEqual({ audioLang: 'ar', subtitleLang: 'ar', subtitleSize: 'l', picture: 'stretch' });
    });

    const player = page.getByTestId('player');
    const expectApplied = async (): Promise<void> => {
      await expect(player).toHaveAttribute('data-picture', 'stretch');
      await expect(player).toHaveAttribute('data-subtitle-size', 'l');
      expect(await picture(page)).toEqual({ fit: 'fill', left: 0, top: 0, width: 1920, height: 1080 });
    };

    await test.step('the player: Stretch on the stage and on the info bar, the large size', async () => {
      await remote.go('BACK', settingsRow('player'));
      await remote.go('BACK', 'live/header/5');
      await remote.go('DOWN', 'live/channels/0');
      await remote.press('OK');
      // With no channel before, the bar opens on its second button (step 96b).
      await remote.expectFocus('player/actions/1');
      await expectApplied();
      await remote.go(next, 'player/actions/2');
      if (words !== null) expect(await text(page, '[data-testid=player-picture]')).toBe(words['player.picture'].replace('{mode}', words['player.picture.stretch']));
      // The info bar's button goes on from the mode chosen in Settings.
      await remote.press('OK');
      await expect(player).toHaveAttribute('data-picture', '4:3');
      await remote.press('OK', 'OK', 'OK');
      await expect(player).toHaveAttribute('data-picture', 'stretch');
      await remote.go('BACK', 'live/channels/0');
    });

    await test.step('a restart: the last channel plays as chosen, and the page shows the same values', async () => {
      await appIdle(page);
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('player/actions/1');
      await expectApplied();
      await remote.go('BACK', 'live/channels/0');
      // An Arabic TV's first start after a play: the prayer offer (step 96j3) once the player closed; "Not now".
      if (tag === 'ar') await answerTip(page, 'prayer-offer', () => remote.press('BACK'));
      await openSettings(remote, next);
      await toSettingsRow(remote, 'player');
      await remote.go('OK', 'player-settings/rows/0');
      expect(await values(page)).toEqual(['ar', 'ar', 'l', 'stretch']);
      // Back to the app's language: OK four times more round Arabic, English, French, Spanish, the app's.
      for (let i = 0; i < 4; i += 1) await remote.press('OK');
      await expect(page.getByTestId('player-settings-audio')).toHaveAttribute('data-value', 'app');
      await expect.poll(() => storedPlayer(page)).toEqual({ audioLang: null, subtitleLang: 'ar', subtitleSize: 'l', picture: 'stretch' });
    });

    expect(errors).toEqual([]);
  });
}
