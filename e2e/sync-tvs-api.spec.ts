import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, licenceKeys } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { E2E_DATABASE, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { addXtreamAndWatch, settled } from './onboard';
import { openSettings, toSettingsRow } from './settings-rows';
import type { Tv } from './two-tvs';
import { checkNow, focus, licence, makeCode, moveTo, openTvs, secondContext, sendTo, shownLinkCode, text, tvOn } from './two-tvs';

/**
 * RELAY step 80h (ADR-018): sync across real TVs. Each TV is the dev app in a browser context of
 * its own (its own IndexedDB, so its own TV key and sync state), on the real API (`next start` and
 * `lablo_e2e`, as `pnpm e2e:web` starts them) through a test front of its own, so each TV's
 * requests are told apart. A makes the Lablo code (its first sync at once, step 80g); B shows a
 * link code and A sends it from Your TVs › "Add a TV": B's join is its first sync. Both onboard the
 * same Xtream login, so their sources share one household id.
 *
 * **A sync now**, without a byte in main.js: an edit's own push (the schedule's `SYNC_EDIT_MS`
 * after it, at least `SYNC_GAP_MS` after the last run began), or "Keep this TV in sync" Off then
 * On on Your TVs, whose On run pulls and pushes at once (step 80f3). Edits go through the screens,
 * so each profile write stamps its change; the checks read the stored profile and the screen.
 *
 * **A licensed household:** the real server's bundled config has no licence rule, so the token a
 * make or a join answers says `exempt`, and an exempt TV's Settings list no Licence row. Support's
 * lifetime voucher, redeemed with A's id after the make (as `licence-two-tvs-api.spec.ts` does),
 * licenses the household, so each TV finds Settings › Licence › Your TVs again.
 *
 * - **80h1:** A stars a channel; its push reaches B's On run: B's profile has it and B's player
 *   shows the star. A unstars it and pushes; B, which never pulled that, stars another channel:
 *   B's own run takes A's removal with it (the channel stays unstarred on B) and sends B's star,
 *   which A's On run brings, the removed one still gone.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
/** The dev app's version (`__APP_VERSION__`: apps/tv/package.json's). */
const APP_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string }).version;
const DAY = 86_400_000;
const CHECK = '**/v1/licence/check';

/** One lifetime voucher, made as support makes one: `pnpm licence voucher --kind lifetime --yes` on `lablo_e2e`. */
function makeVoucher(): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const result = spawnSync(process.execPath, [tsx, 'apps/web/admin/licence.ts', 'voucher', '--kind', 'lifetime', '--yes'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE) },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const output = `${result.stdout}${result.stderr}`;
  expect(result.status, output).toBe(0);
  const code = /^\s+([0-9A-HJKMNP-TV-Z]{12})\s*$/m.exec(result.stdout)?.[1];
  expect(code, output).toBeDefined();
  return code!;
}

/** The household licensed: a lifetime voucher redeemed with `device`'s TV id (through `front`), then that TV's check let through. */
async function license(tv: Tv, front: ApiFront, device: string): Promise<void> {
  const ids = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));
  const answer = await fetch(`${front.origin}/v1/licence/redeem`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tvId: ids.tvId, secret: ids.secret, platform: BUILD.platform, appVersion: APP_VERSION, code: makeVoucher() }),
  });
  expect(answer.status).toBe(200);
  await tv.page.unroute(CHECK);
  expect(await checkNow(tv.page)).toMatchObject({ state: 'licensed', household: true });
}

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

let fronts = 0;

/** A front for each TV: its own address in block 10.238 (sync counts 60 pulls and 60 pushes a 10 minutes per address). */
async function withFronts(count: number, run: (fronts: ApiFront[]) => Promise<void>): Promise<void> {
  const api = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
  const started: ApiFront[] = [];
  try {
    for (let i = 0; i < count; i += 1) {
      fronts += 1;
      started.push(await startApiFront({ upstream: api, address: `10.238.${test.info().workerIndex % 250}.${fronts % 250}` }));
    }
    await run(started);
  } finally {
    for (const front of started) await front.close();
  }
}

/** A front's sync requests (`pull` or `push`) as they were answered: their statuses. */
const syncs = (front: ApiFront, route: 'pull' | 'push'): number[] => front.forwarded.filter((f) => f.method === 'POST' && f.path === `/v1/sync/${route}`).map((f) => f.status);

/** Every sync POST a front passed on that wasn't answered 200 (each preflight's `OPTIONS` answers 204): `[path, status]`. */
const refused = (front: ApiFront): [string, number][] => front.forwarded.filter((f) => f.method === 'POST' && f.path.startsWith('/v1/sync/') && f.status !== 200).map((f) => [f.path, f.status]);

/** Onboarding on `front` with `device`, its checks held back: the TV counts its own trial. */
async function start(tv: Tv, front: ApiFront, device: string): Promise<void> {
  await tv.page.route(CHECK, (route) => route.abort());
  const live = await addXtreamAndWatch(tv.remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${tv.locale}`);
  await settled(live);
  await expect.poll(() => licence(tv.page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
}

/** No worker writing the database: the backup's, telemetry's, the licence's and sync's (main.tsx's `idle`). */
async function idle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.backupIdle() ?? false), { timeout: 30_000 }).toBe(true);
}

/** The stored profile's favourites (the pool): their content keys, sorted. */
function favourites(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction('profile', 'readonly').objectStore('profile').get('current');
          request.onsuccess = () => {
            db.close();
            const record = request.result as { doc: { favourites: { key: string }[] } } | undefined;
            resolve((record?.doc.favourites ?? []).map((f) => f.key).sort());
          };
          request.onerror = () => {
            db.close();
            reject(request.error);
          };
        };
      }),
  );
}

/** Back out to the live list's first channel (from Settings or a screen pushed over it). */
async function toLive(tv: Tv): Promise<void> {
  for (let i = 0; i < 6 && !/^live\/header\//.test(await focus(tv.page)); i += 1) {
    const at = await focus(tv.page);
    await tv.remote.press('BACK');
    await expect.poll(() => focus(tv.page)).not.toBe(at);
  }
  await expect.poll(() => focus(tv.page)).toMatch(/^live\/header\//);
  await tv.remote.go('DOWN', 'live/channels/0');
}

/** From the live list's first channel: Settings › Licence › Your TVs, its list of `count` TVs. */
async function liveToTvs(tv: Tv, count: number): Promise<void> {
  await tv.remote.expectFocus('live/channels/0');
  await openSettings(tv.remote, tv.next);
  await toSettingsRow(tv.remote, 'licence');
  await tv.remote.go('OK', 'licence/actions/0');
  await tv.remote.go(tv.next, 'licence/actions/1');
  await openTvs(tv, count);
}

/** From a row of the live list: row `row` played, its info bar on its first button. */
async function play(tv: Tv, row: number): Promise<void> {
  const at = Number(/^live\/channels\/(\d+)$/.exec(await focus(tv.page))?.[1] ?? Number.NaN);
  expect(Number.isNaN(at), `${tv.name}'s focus isn't on the live list`).toBe(false);
  for (let i = at; i < row; i += 1) await tv.remote.go('DOWN', `live/channels/${i + 1}`);
  for (let i = at; i > row; i -= 1) await tv.remote.go('UP', `live/channels/${i - 1}`);
  await tv.remote.press('OK');
  await tv.remote.expectFocus('player/actions/0');
}

/** From the info bar's first button: the star (its last), then the panel's "Favourites" turned `on`; back on the star. */
async function star(tv: Tv, on: boolean): Promise<void> {
  const player = tv.page.getByTestId('player');
  for (let i = 1; i <= 4; i += 1) await tv.remote.go(tv.next, `player/actions/${i}`);
  expect(await text(tv.page, 'player-favourite')).toBe(tv.words['player.favourites']);
  await expect(player).toHaveAttribute('data-favourite', String(!on));
  await tv.remote.go('OK', 'favourites/lists/0');
  expect(await text(tv.page, 'favourites-list-0')).toBe(tv.words['category.favourites']);
  await tv.remote.press('OK');
  await expect(tv.page.getByTestId('favourites-list-0')).toHaveAttribute('data-checked', String(on));
  await tv.remote.go('BACK', 'player/actions/4');
  await expect(player).toHaveAttribute('data-favourite', String(on));
}

/** On Your TVs: "Keep this TV in sync" Off, then On: the On run pulls (and pushes) at once, each request taken. */
async function syncNow(tv: Tv, front: ApiFront): Promise<void> {
  const row = tv.page.getByTestId('licence-sync');
  await moveTo(tv.remote, 'licence-tvs/sync/0');
  await expect(row).toHaveAttribute('aria-checked', 'true');
  const pulls = syncs(front, 'pull').length;
  await tv.remote.press('OK');
  await expect(row).toHaveAttribute('data-line', 'off', { timeout: 30_000 });
  await tv.remote.press('OK');
  await expect.poll(() => syncs(front, 'pull').length, { timeout: 30_000 }).toBe(pulls + 1);
  await expect(row).toHaveAttribute('data-line', 'synced', { timeout: 30_000 });
  expect(await row.getAttribute('aria-checked')).toBe('true');
  await idle(tv.page);
}

/** The push an edit asks for, on the schedule (`SYNC_EDIT_MS` after it, at least `SYNC_GAP_MS` after the last run began): one more, taken. */
async function pushedAfter(tv: Tv, front: ApiFront, pushes: number): Promise<void> {
  await expect.poll(() => syncs(front, 'push').length, { timeout: 120_000, intervals: [1_000] }).toBe(pushes + 1);
  await idle(tv.page);
}

test('80h1: an edit on one TV shows on the other, and a removal stays removed (A ar-SA, B en-US)', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const a = tvOn('A', page, 'ar-SA');
  const context = await secondContext(browser);
  try {
    const b = tvOn('B', await context.newPage(), 'en-US');
    const stamp = Date.now();
    await withFronts(2, async ([fa, fb]) => {
      const config = devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) }));
      fa!.serve(config);
      fb!.serve(config);
      // The channels' content keys: the live list's rows 1 and 2, the same on both TVs (one source, `s1` on each).
      let first = '';
      let second = '';

      await test.step('A makes the household (its first sync at once), licensed by a voucher; B joins by A’s "Add a TV" (its own first sync)', async () => {
        await start(a, fa!, `e2e-api-80h-a-${stamp}`);
        await makeCode(a);
        await expect.poll(() => syncs(fa!, 'pull').length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
        await license(a, fa!, `e2e-api-80h-a-${stamp}`);
        await start(b, fb!, `e2e-api-80h-b-${stamp}`);
        await openSettings(b.remote, b.next);
        await toSettingsRow(b.remote, 'licence');
        await b.remote.go('OK', 'licence/actions/0');
        await b.remote.go(b.next, 'licence/actions/1');
        await b.remote.go(b.next, 'licence/actions/2');
        expect(await text(b.page, 'licence-join')).toBe(b.words['licence.have']);
        await b.remote.go('OK', 'licence-link/actions/0');
        const linkCode = await shownLinkCode(b);
        await openTvs(a, 1);
        await sendTo(a, linkCode);
        await expect.poll(() => focus(b.page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
        expect(await text(b.page, 'licence-household-line')).toBe(b.words['licence.joined']);
        await expect(a.page.getByTestId('licence-add-tv')).toHaveAttribute('data-phase', 'added', { timeout: 30_000 });
        await a.remote.press('OK');
        await expect(a.page.locator('[data-testid="licence-tvs"][data-count]')).toHaveAttribute('data-count', '2', { timeout: 15_000 });
        // B's join asked for a pull at once (step 80g).
        await expect.poll(() => syncs(fb!, 'pull').length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
        await idle(a.page);
        await idle(b.page);
        expect([await favourites(a.page), await favourites(b.page)]).toEqual([[], []]);
      });

      await test.step('A stars a channel; A pushes by itself; B’s On run brings it: B’s profile has it, and its player shows the star', async () => {
        const pushes = syncs(fa!, 'push').length;
        await toLive(a);
        await play(a, 1);
        await star(a, true);
        await a.remote.go('BACK', 'live/channels/1');
        await expect.poll(() => favourites(a.page)).toHaveLength(1);
        first = (await favourites(a.page))[0]!;
        await pushedAfter(a, fa!, pushes);
        // B is still on its Licence page from the join: "Your TVs" is its third button, as on A's.
        const at = Number(/^licence\/actions\/(\d+)$/.exec(await focus(b.page))?.[1] ?? Number.NaN);
        for (let i = at; i < 2; i += 1) await b.remote.go(b.next, `licence/actions/${i + 1}`);
        for (let i = at; i > 2; i -= 1) await b.remote.go(b.next === 'LEFT' ? 'RIGHT' : 'LEFT', `licence/actions/${i - 1}`);
        await b.remote.go('OK', 'licence-tvs/rows/0');
        await expect(b.page.locator('[data-testid="licence-tvs"][data-count]')).toHaveAttribute('data-count', '2', { timeout: 30_000 });
        await syncNow(b, fb!);
        expect(await favourites(b.page)).toEqual([first]);
        await toLive(b);
        await play(b, 1);
        await expect(b.page.getByTestId('player')).toHaveAttribute('data-favourite', 'true');
      });

      await test.step('A unstars it and pushes; B, which never pulled that, stars the next channel: B’s run takes the removal and sends its star', async () => {
        const pushesA = syncs(fa!, 'push').length;
        await play(a, 1);
        await star(a, false);
        await a.remote.go('BACK', 'live/channels/1');
        await expect.poll(() => favourites(a.page)).toEqual([]);
        await pushedAfter(a, fa!, pushesA);
        // B hasn't pulled since: its star still shows.
        expect(await favourites(b.page)).toEqual([first]);
        await expect(b.page.getByTestId('player')).toHaveAttribute('data-favourite', 'true');
        const pushesB = syncs(fb!, 'push').length;
        await b.remote.go('BACK', 'live/channels/1');
        await play(b, 2);
        await star(b, true);
        await b.remote.go('BACK', 'live/channels/2');
        await expect.poll(() => favourites(b.page)).toHaveLength(2);
        second = (await favourites(b.page)).find((key) => key !== first)!;
        // B's own run: a pull (A's removal, which B hadn't changed: gone) and its push (its star).
        await pushedAfter(b, fb!, pushesB);
        expect(await favourites(b.page)).toEqual([second]);
        await play(b, 1);
        await expect(b.page.getByTestId('player')).toHaveAttribute('data-favourite', 'false');
        await b.remote.go('BACK', 'live/channels/1');
      });

      await test.step('A’s On run brings B’s star, and the removed channel stays removed on both', async () => {
        await a.remote.go('UP', 'live/channels/0');
        await liveToTvs(a, 2);
        await syncNow(a, fa!);
        expect(await favourites(a.page)).toEqual([second]);
        expect(await favourites(b.page)).toEqual([second]);
        await toLive(a);
        await play(a, 2);
        await expect(a.page.getByTestId('player')).toHaveAttribute('data-favourite', 'true');
        await a.remote.go('BACK', 'live/channels/2');
        await play(a, 1);
        await expect(a.page.getByTestId('player')).toHaveAttribute('data-favourite', 'false');
      });

      expect(refused(fa!), 'A’s sync requests').toEqual([]);
      expect(refused(fb!), 'B’s sync requests').toEqual([]);
    });
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
  } finally {
    await context.close();
  }
});
