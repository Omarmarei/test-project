import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { loadServerFixture } from '../apps/mock-provider/src/config';
import { PlaceholderMedia } from '../apps/mock-provider/src/media';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { bigCatalog, writeBigGuide } from './big-catalog';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The live list's preview at scale (RELAY step 67d1), as the provider sees it: a large catalog,
 * an account that allows one connection (`max_connections: 1`; the mock refuses a second live
 * `.ts` with 403 while the first is open) and endless live streams. Bursts of DOWN and CH−
 * (landing on rows not read yet), DOWNs paced inside the list's 600 ms wait, OK (the player
 * takes the preview's stream over), Back (the stream goes on in the box), one more rest, and the
 * rail at once while that stream still opens (it ends).
 *
 * The provider sees only the rested rows' streams, one after the other: no request for a channel
 * passed, none for an old stream once the next one is asked, none refused over the limit, and
 * the connection free once the preview ends; nothing plays behind the rail. In English and Arabic.
 * (On the desktop Chromium holds a live `.ts` for about 250 ms, as it can't play TS, then the
 * ladder goes to HLS.)
 */
const CHANNELS = 5_000;
const CATEGORIES = 50;
/** The rows the list shows (`CHANNELS_VISIBLE`): CH+/CH− move by a window. */
const VISIBLE = 9;

const catalog = bigCatalog({ channels: CHANNELS, categories: CATEGORIES });
let app: MockServer;
let host: string;
let guideDir: string;
/** Every stream request (live URLs and HLS segments), by the stream's id, in order. */
const asks: number[] = [];
/** Live requests the mock refused (over the connection limit, or any other status). */
const refused: string[] = [];
/** Each live `.ts` connection (the one the mock counts against the limit): its stream, from when to when (ms). */
const held: { readonly stream: number; readonly from: number; until: number }[] = [];

/** The stream id of a live or HLS segment request (`null`: another request). */
function streamOf(url: string): number | null {
  const m = /^\/(?:live|hls)\/[^/]+\/[^/]+\/(\d+)/.exec(url);
  return m === null ? null : Number(m[1]);
}

test.beforeAll(async () => {
  guideDir = mkdtempSync(path.join(tmpdir(), 'lablo-e2e-guide-'));
  const guide = path.join(guideDir, 'guide.xml');
  writeBigGuide(catalog, Date.now(), guide);
  // The test account allows one connection; live streams never end.
  const fixture = loadServerFixture();
  const accounts = fixture.accounts.map((a) => (a.username === U ? { ...a, maxConnections: 1 } : a));
  app = await mock({ catalog, xmltvFile: guide, now: () => Date.now(), fixture: { ...fixture, accounts }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) });
  app.addHook('onRequest', async (request, reply) => {
    const stream = streamOf(request.url);
    if (stream === null) return;
    asks.push(stream);
    if (!/^\/live\/[^?]+\.ts(\?|$)/.test(request.url)) return;
    const span = { stream, from: Date.now(), until: Number.POSITIVE_INFINITY };
    held.push(span);
    reply.raw.once('close', () => {
      span.until = Date.now();
    });
  });
  app.addHook('onResponse', async (request, reply) => {
    if (request.url.indexOf('/live/') === 0 && reply.statusCode !== 200) refused.push(`${reply.statusCode} ${request.url}`);
  });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
  rmSync(guideDir, { recursive: true, force: true });
});

/** The stream the stage's `<video>` asks for (`null`: none, or between two opens). */
async function videoStream(page: Page): Promise<number | null> {
  const src = await page.evaluate(() => document.querySelector('#stage video')?.getAttribute('src') ?? null);
  return src === null ? null : streamOf(new URL(src).pathname);
}

/** The streams asked, one entry per run of requests for the same stream. */
function runs(list: readonly number[]): number[] {
  return list.filter((stream, i) => i === 0 || list[i - 1] !== stream);
}

for (const [locale, lang] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
] as const) {
  test(`asks the provider only for the rested rows' streams, one at a time, through bursts, pages and paced moves on ${CHANNELS} channels, in ${lang}`, async ({ page }) => {
    test.setTimeout(240_000);
    // From the start: the first rest's preview can begin before the list has settled.
    const from = asks.length;
    const started = Date.now();
    const errors = trackErrors(page);
    const ar = lang === 'ar';
    const remote = new RemoteDriver(page);
    const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`, 120_000);
    await settled(root, 30_000);
    await expect(page.getByTestId('live-meta').locator('[data-n]')).toHaveAttribute('data-n', String(CHANNELS));
    await remote.expectFocus('live/channels/0');
    const column = page.getByTestId('live-preview');
    /** The rested row's stream: the preview's `<video>` asks for it (after the wait, once its row is read). */
    const rested: number[] = [];
    const rest = async (previews: number): Promise<void> => {
      await expect(column).toHaveAttribute('data-previews', String(previews), { timeout: 15_000 });
      let stream: number | null = null;
      await expect
        .poll(async () => {
          stream = await videoStream(page);
          return stream !== null && stream !== rested[rested.length - 1];
        })
        .toBe(true);
      rested.push(stream!);
    };

    // The first rest: row 0.
    await rest(1);
    // A burst of 20 DOWNs (a key held down): only the row it stops on.
    await remote.press(...Array<'DOWN'>(20).fill('DOWN'));
    await remote.expectFocus('live/channels/20');
    await rest(2);
    // A burst of 12 pages: rows not read yet as the focus lands; only the last one, once read.
    await remote.press(...Array<'CH_DOWN'>(12).fill('CH_DOWN'));
    const paged = 20 + 12 * VISIBLE;
    await remote.expectFocus(`live/channels/${paged}`, 15_000);
    await rest(3);
    // Eight DOWNs 300 ms apart, inside the wait: nothing until the focus rests.
    for (let i = 0; i < 8; i += 1) {
      await remote.press('DOWN');
      await page.waitForTimeout(300);
    }
    await remote.expectFocus(`live/channels/${paged + 8}`);
    await rest(4);

    // OK: the player takes the preview's stream over (no new stream); Back: it goes on in the box.
    await remote.press('OK');
    // The session's first play: no previous channel, so the bar opens on its first working button (step 96b).
    await expect.poll(() => remote.focusPath()).toBe('player/actions/1');
    await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1');
    await page.waitForTimeout(1_500);
    await remote.press('BACK');
    await remote.expectFocus(`live/channels/${paged + 8}`);
    await expect(column).toHaveAttribute('data-on', 'true');
    await page.waitForTimeout(1_500);
    await expect(column).toHaveAttribute('data-previews', '4');

    // One more rest, then the rail at once while its stream still opens: the stream stops with the
    // preview (nothing goes on playing behind the rail), the connection is free, nothing more is asked.
    await remote.go('DOWN', `live/channels/${paged + 9}`);
    await rest(5);
    // To "All channels", the list's own entry: after the play, "Recently watched" is first (step 92b).
    await remote.go(ar ? 'RIGHT' : 'LEFT', 'live/rail/1');
    await expect(column).toHaveAttribute('data-on', 'false');
    const behind: (number | null)[] = [];
    for (let i = 0; i < 20; i += 1) {
      behind.push(await videoStream(page));
      await page.waitForTimeout(100);
    }
    expect(behind.filter((stream) => stream !== null)).toEqual([]);
    await expect.poll(() => app.mockState.connections.count(U), { timeout: 10_000 }).toBe(0);
    const ended = asks.length;
    await page.waitForTimeout(2_000);
    expect(asks.length).toBe(ended);

    // The provider's view: the rested rows' streams, each run after the one before, never back to an old one.
    expect(rested).toHaveLength(5);
    expect(new Set(rested).size).toBe(5);
    expect(runs(asks.slice(from))).toEqual(rested);
    expect(refused).toEqual([]);
    // The connections it counts (live `.ts`, tried first): the rested rows' only, each closed before the next opened, none left open.
    const spans = held.filter((h) => h.from >= started);
    expect(runs(spans.map((h) => h.stream))).toEqual(rested);
    for (let i = 1; i < spans.length; i += 1) expect(spans[i]!.from).toBeGreaterThanOrEqual(spans[i - 1]!.until);
    expect(spans.every((h) => Number.isFinite(h.until))).toBe(true);
    expect(errors).toEqual([]);
  });
}
