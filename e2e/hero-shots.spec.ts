import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import type { HeroLang } from './hero-catalog';
import { HERO_LANGS, HERO_LOCALES, heroCatalog, heroGroups, heroRows, heroTime, heroXmltv } from './hero-catalog';
import { rows } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * The website hero's pictures (RELAY step 89c): the live screen of the dev app at 1920x1080, in
 * each of the site's languages, from hero-catalog.ts' demo panel at 8:47 PM, with "Preview while
 * browsing" off, so the list has its full width and its next column (the design board's TV).
 *
 * Every run checks the screen (the demo's names, now and next, nothing cut, no request off this
 * machine) and writes `artifacts/hero/tv-<lang>.png`. `pnpm hero:pictures` (or
 * `LABLO_HERO_PICTURES=1`) also encodes each into `apps/web/public/home/tv-<lang>.avif` and
 * `.webp` with ffmpeg, the files the home page draws; apps/web/test/home-pictures.test.ts pins
 * their size, format and dimensions.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'artifacts/hero');
const PICTURES = path.join(ROOT, 'apps/web/public/home');
const ENCODE = process.env.npm_lifecycle_event === 'hero:pictures' || process.env.LABLO_HERO_PICTURES === '1';
/** Rows the list shows at 1920x1080. */
const VISIBLE = 9;
const LOOPBACK = /^(?:127\.0\.0\.1|localhost|\[::1\])$/;
/** The header's clock at 8:47 PM, its spaces made plain. */
const CLOCKS: Readonly<Record<HeroLang, string>> = { en: '8:47 PM', ar: '8:47 م', fr: '20 h 47', es: '8:47 p.m.' };

/** ffmpeg's arguments for each format: AVIF (AV1 still, 4:4:4 keeps the text's coloured edges) and lossy WebP. */
const ENCODINGS = {
  avif: ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '24', '-cpu-used', '3', '-pix_fmt', 'yuv444p', '-color_range', 'pc', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1'],
  webp: ['-c:v', 'libwebp', '-quality', '90', '-preset', 'text', '-compression_level', '6'],
} as const;

function encode(png: string, lang: string): void {
  mkdirSync(PICTURES, { recursive: true });
  for (const [ext, args] of Object.entries(ENCODINGS)) {
    const out = path.join(PICTURES, `tv-${lang}.${ext}`);
    const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', png, ...args, '-frames:v', '1', out], { encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`ffmpeg ${ext}: ${run.error?.message ?? run.stderr}`);
  }
}

test.describe('the website hero pictures: the live screen on the demo panel (pnpm dev)', () => {
  test.use({ timezoneId: 'UTC' });
  test.beforeAll(() => {
    mkdirSync(SHOTS, { recursive: true });
  });

  for (const lang of HERO_LANGS) {
    test(`draws the demo channels with now and next at 8:47 PM, preview off (${lang}, ${HERO_LOCALES[lang]})`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const at = heroTime(Date.now());
      const guide = path.join(info.outputDir, `hero-${lang}.xml`);
      mkdirSync(info.outputDir, { recursive: true });
      writeFileSync(guide, heroXmltv(lang, at));
      const app = await mock({ now: () => Date.now(), catalog: heroCatalog(lang), xmltvFile: guide });
      try {
        const host = (await listen(app)).replace(/^http:\/\//, '');
        // Nothing leaves this machine: the dev app's API is 127.0.0.1:3100, and a capture must never reach production.
        const outside: string[] = [];
        await page.context().route(
          (url) => !LOOPBACK.test(url.hostname),
          (route) => {
            outside.push(route.request().url());
            return route.abort();
          },
        );
        const errors = trackErrors(page);
        // The screen's clock and now/next read main's time: fixed at 8:47 PM, its timers running.
        await page.clock.setFixedTime(at);
        const ar = lang === 'ar';
        const next = ar ? 'LEFT' : 'RIGHT';
        const back = ar ? 'RIGHT' : 'LEFT';
        const remote = new RemoteDriver(page);
        const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${HERO_LOCALES[lang]}`);
        await remote.expectFocus('live/channels/0');
        await settled(root);

        // Settings › Player › "Preview while browsing": off (live-preview.spec.ts' walk).
        await openSettings(remote, next);
        await toSettingsRow(remote, 'player');
        await remote.go('OK', 'player-settings/rows/0');
        for (let i = 1; i <= 8; i += 1) await remote.go('DOWN', `player-settings/rows/${i}`);
        const preview = page.getByTestId('player-settings-preview');
        await expect(preview).toHaveAttribute('data-value', 'on');
        await remote.press(back);
        await expect(preview).toHaveAttribute('data-value', 'off');
        await remote.go('BACK', settingsRow('player'));
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
        await expect(page.getByTestId('live-preview')).toHaveCount(0);
        await settled(root);

        // The rail: "All channels" and the demo's five groups, nothing locked.
        const rail = page.getByTestId('rail');
        await expect(rail.locator('.z-chip')).toHaveCount(1 + heroGroups(lang).length);
        for (const group of heroGroups(lang)) await expect(rail).toContainText(group);
        // The rows: the demo's channels in the panel's order, with the guide's now and next.
        const want = heroRows(lang).slice(0, VISIBLE);
        await expect.poll(async () => (await rows(page)).filter((r) => r.next !== null).length, { timeout: 15_000 }).toBe(VISIBLE);
        const drawn = (await rows(page)).map((r) => ({
          num: Number(r.number),
          name: stripIsolates(r.name),
          now: stripIsolates(r.nowTitle ?? ''),
          next: stripIsolates(r.next ?? ''),
          state: r.state,
        }));
        expect(drawn.map(({ state: _s, ...row }) => row)).toEqual(want.map(({ catchup: _c, ...row }) => row));
        expect(drawn[0]!.state).toBe('focused');
        const chips = await page.locator('[data-testid=channels] .z-vlist__item').evaluateAll((items) => items.map((item) => item.querySelector('.z-chip, .z-row__badges .z-badge') !== null));
        expect(chips).toEqual(want.map((row) => row.catchup));
        // The clock reads 8:47 PM in the locale's form, Western digits in Arabic (ADR-011).
        const clock = stripIsolates((await page.locator('.live__clock').textContent()) ?? '').replace(/\s/g, ' ');
        expect(clock).toBe(CLOCKS[lang]);
        // No name or title is cut.
        const cut = await page.evaluate(() =>
          Array.from(document.querySelectorAll('[data-testid=live] .z-row__name, [data-testid=live] .z-row__title, [data-testid=live] .z-chip__label, .live__title, .live__meta'))
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.textContent ?? ''),
        );
        expect(cut).toEqual([]);

        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const png = path.join(SHOTS, `tv-${lang}.png`);
        await page.screenshot({ path: png, animations: 'disabled', caret: 'hide' });
        expect(outside).toEqual([]);
        expect(errors).toEqual([]);
        if (ENCODE) encode(png, lang);
      } finally {
        await app.close();
      }
    });
  }
});
