import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, pinHash, toBase64Url } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { E2E_DATABASE, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { catalog, ordered, rows } from './live-rows';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, fillXtream, settled } from './onboard';
import { answerTip } from './alerts';
import { chips, pad, toLastEntry, typePin } from './parental-steps';
import { restartWith } from './profile-edit';
import { openSettings, toSettingsRow } from './settings-rows';
import type { Tv } from './two-tvs';
import { checkNow, focus, licence, makeCode, moveTo, openTvs, removeRow, secondContext, sendTo, shownLinkCode, text, tvOn, tvRows } from './two-tvs';
import { everyRow } from './web-rows';
import { answersOnTv, answerShare } from './tv-answers';

/**
 * RELAY step 80h (ADR-018): sync across real TVs. Each TV is the dev app in a browser context of
 * its own (its own IndexedDB, so its own TV key and sync state), on the real API (`next start` and
 * `lablo_e2e`, as `pnpm e2e:web` starts them) through a test front of its own, so each TV's
 * requests are told apart. A makes the Lablo code (its first sync at once, step 80g); B shows a
 * link code and A sends it from Your TVs › "Add a TV": B's join is its first sync. Both onboard the
 * same Xtream login, so their sources share one household id.
 *
 * **Each TV said yes to the sync** (`start` writes its answer): without one a TV on a code sends and
 * takes nothing. licence-seats-api.spec.ts gives it by keys.
 *
 * **A sync now**, without a byte in main.js: an edit's own push (the schedule's `SYNC_EDIT_MS`
 * after it, at least `SYNC_GAP_MS` after the last run began), or "Keep this TV in sync" Off then
 * On on Your TVs, whose On run pulls and pushes at once (step 80f3). Edits go through the screens,
 * so each profile write stamps its change; the checks read the stored profile and the screen.
 *
 * **A licensed household:** the real server's bundled config has no licence rule, so the token a
 * make or a join answers says `exempt`, and an exempt TV's Settings list no Licence row. Support's
 * Home voucher, redeemed with A's id after the make (as `licence-two-tvs-api.spec.ts` does),
 * licenses the household (a Home covers every TV on it), so each TV finds Settings › Licence ›
 * Your TVs again.
 *
 * - **80h1:** A stars a channel; its push reaches B's On run: B's profile has it and B's player
 *   shows the star. A unstars it and pushes; B, which never pulled that, stars another channel:
 *   B's own run takes A's removal with it (the channel stays unstarred on B) and sends B's star,
 *   which A's On run brings, the removed one still gone.
 * - **80h2:** both TVs offline for sync (each page aborts its `/v1/sync/` requests; the streams,
 *   the licence and the backup stay online). B renames a channel; A stars a channel and renames
 *   two (one of them B's, later); B, after its failed run (which times no push for the edits after
 *   it), makes a named list and renames A's other channel, later. Your TVs says each run failed.
 *   Online again, A runs, B runs, A runs: both end with the same profile, both stars, B's list, and
 *   each channel renamed on both under its later name: one whose later edit ran first, one whose
 *   later edit ran last. No list name, channel name, rename, Xtream login, password or server,
 *   Lablo code or key is in any row or any request either front received.
 * - **80h3:** A sets a parental PIN from the rail ("Set a PIN", the panel's login, the PIN twice)
 *   and stars a channel; its push reaches B's On run, then B stars into that list and pushes. C
 *   onboards with a PIN of its own (onboarding's done screen) and a star of its own, then joins by
 *   A's "Add a TV": C's first sync is a union (its "Favourites" joins the household's, all three
 *   stars in one list; A's and B's On runs bring C's), and the household's PIN stands on every TV
 *   (C's own no longer opens C's locked groups, and A's does; Your TVs asks it on C too). A
 *   removes C from Your TVs: C's On run is refused (401) and its line says `gone`; C keeps its
 *   profile, and A's next star reaches B but never C, whose next run is refused again.
 * - **81g4 (the `viewers` section):** A, before the household, has three viewers besides the
 *   main one: Zed, an adult with a favourite in a list of its own; a kids viewer whose allow-list
 *   holds its own list and a group; one with nothing set (no `data`). A's make sends them; B's
 *   join brings them: B's profile has each with its name, colour and kind, Zed's list and the kids
 *   allow-list in B's own list ids, and Settings › Viewers lists them (Back starts B again: one
 *   viewer at its start, four now), the picker asks, and Zed picked sees its favourite. A removes
 *   Zed from Settings › Viewers and pushes; B, watching as Zed, syncs from Your TVs: Zed is gone
 *   with its data, its items in the household's document are tombstones (B's stored base, live at
 *   the join), and Settings › Viewers says the main viewer is watching. B started again as the
 *   kids viewer sees its group alone, and its list. No viewer's name crosses the server.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
/** The dev app's version (`__APP_VERSION__`: apps/tv/package.json's). */
const APP_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string }).version;
const DAY = 86_400_000;
const CHECK = '**/v1/licence/check';
/** Every sync request (`pull`, `push`): a TV offline for sync has its page abort them. */
const SYNC = '**/v1/sync/**';
/** The rail's groups by default: every one with channels but the adult one (the mock's 18+ group, locked with no PIN). */
const GROUPS = catalog.liveCategories.filter((c) => catalog.live.some((ch) => ch.categoryId === c.id && !ch.adult)).map((c) => c.name);
const ADULT_GROUP = catalog.liveCategories.find((c) => c.id === catalog.live.find((ch) => ch.adult)?.categoryId)!.name;

/** The config each front serves: a licence rule that locks after a 42-day trial (Settings list Licence). */
const lockingConfig = (): ReturnType<typeof devSignedAnswer> => devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) }));

/** 81g4's viewers' names (long enough that no sealed byte run reads as one by chance). */
const ZED = 'Zephyrine';
const KID = 'نجمة الصغيرة';
/** Its line on Profiles (step 96v): one list and one group allowed, on A (ar-SA) and on B (en-US). */
const KIDS_LINE = { a: 'أطفال · مجموعتان مسموحتان', b: 'Kids · 2 groups allowed' } as const;
const IVY = 'Ivy Larkspur';
/** Zed's favourite; the kids viewer's group ("Kids Test") and its channel; the channel in the kids viewer's list, from another group. */
const ZED_CHANNEL = ordered[0]!;
const ZED_KEY = `x:s1:live:${ZED_CHANNEL.id}`;
const KIDS_GROUP = catalog.liveCategories[2]!;
const KIDS_CHANNEL = catalog.live.find((ch) => ch.categoryId === KIDS_GROUP.id)!;
const LISTED = catalog.live.find((ch) => ch.categoryId !== KIDS_GROUP.id && !ch.adult && ch !== ZED_CHANNEL)!;
const LISTED_KEY = `x:s1:live:${LISTED.id}`;
const favouriteOf = (channel: { name: string }, key: string) => ({ key, src: 's1', kind: 'live', normName: channel.name.toLowerCase(), added: 1, missingSince: null });
/** A's viewers before the household: the main one, Zed, the kids viewer, and Ivy with nothing set. */
const VIEWERS = [
  { id: 'main', name: null, colour: 0, avatar: 7, kind: 'adult' },
  {
    id: 'zed',
    name: ZED,
    colour: 4,
    avatar: 0,
    kind: 'adult',
    data: { favourites: [favouriteOf(ZED_CHANNEL, ZED_KEY)], favouriteLists: [{ id: 'z1', name: null, keys: [ZED_KEY] }], progress: {}, shows: {}, channels: [] },
  },
  {
    id: 'kid',
    name: KID,
    colour: 5,
    kind: 'kids',
    kids: { lists: ['k1'], groups: [{ src: 's1', kind: 'live', name: KIDS_GROUP.name }] },
    data: { favourites: [favouriteOf(LISTED, LISTED_KEY)], favouriteLists: [{ id: 'k1', name: null, keys: [LISTED_KEY] }], progress: {}, shows: {}, channels: [] },
  },
  { id: 'ivy', name: IVY, colour: 2, avatar: 31, kind: 'adult' },
];

/** One Home voucher, made as support makes one: `pnpm licence voucher --kind home --yes` on `lablo_e2e`. */
function makeVoucher(): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const result = spawnSync(process.execPath, [tsx, 'apps/web/admin/licence.ts', 'voucher', '--kind', 'home', '--yes'], {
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

/** The household licensed: a Home voucher redeemed with `device`'s TV id (through `front`), then that TV's check let through. */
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

/**
 * Onboarding on `front` with `device`, its checks held back: the TV counts its own trial. With
 * `pin`, the done screen's "Set a PIN" keeps it (typed twice), and the live screen starts locked;
 * without, "Later".
 */
/** The dev app's query for `tv` on `front` with `device`. */
const queryOf = (tv: Tv, front: ApiFront, device: string): string => `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${tv.locale}`;

async function start(tv: Tv, front: ApiFront, device: string, pin?: string): Promise<void> {
  await tv.page.route(CHECK, (route) => route.abort());
  const login = { host, username: U, password: P };
  const query = queryOf(tv, front, device);
  let live = tv.page.getByTestId('live');
  if (pin === undefined) live = await addXtreamAndWatch(tv.remote, login, query);
  else {
    const onboarding = await fillXtream(tv.remote, login, query);
    await tv.remote.press('OK');
    await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
    await tv.remote.expectFocus('done/actions/0');
    // "Set a PIN now" is second (step 96g1, U2).
    expect(await text(tv.page, 'action-1')).toBe(tv.words['done.setPin']);
    await tv.remote.go((await onboarding.getAttribute('data-dir')) === 'rtl' ? 'LEFT' : 'RIGHT', 'done/actions/1');
    await tv.remote.go('OK', 'pin/pad/0');
    await typePin(tv.remote, pin);
    await expect(tv.page.getByTestId('pin')).toHaveAttribute('data-purpose', 'again');
    await typePin(tv.remote, pin);
    await expect(live).toHaveAttribute('data-status', 'ready');
    await tv.remote.expectFocus('live/channels/0');
  }
  await settled(live);
  await expect.poll(() => licence(tv.page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
}

/** No worker writing the database: the backup's, telemetry's, the licence's and sync's (main.tsx's `idle`). */
async function idle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.backupIdle() ?? false), { timeout: 30_000 }).toBe(true);
}

/** The stored profile's document (`{}` before the first write). */
function profileDoc(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction('profile', 'readonly').objectStore('profile').get('current');
          request.onsuccess = () => {
            db.close();
            const record = request.result as { doc: Record<string, unknown> } | undefined;
            resolve(record?.doc ?? {});
          };
          request.onerror = () => {
            db.close();
            reject(request.error);
          };
        };
      }),
  );
}

/** The stored profile's favourites (the pool): their content keys, sorted. */
async function favourites(page: Page): Promise<string[]> {
  const doc = (await profileDoc(page)) as { favourites?: { key: string }[] };
  return (doc.favourites ?? []).map((f) => f.key).sort();
}

/** What 80h2 compares across TVs (each TV has its own list ids): the pool, each list's name (`null`: "Favourites") and keys in order, each renamed channel's name. */
interface Edits {
  readonly favourites: string[];
  readonly lists: [string | null, string[]][];
  readonly names: [string, string][];
}

async function edits(page: Page): Promise<Edits> {
  const doc = (await profileDoc(page)) as { favouriteLists?: { name: string | null; keys: string[] }[]; channelEdits?: { key: string; name?: string }[] };
  return {
    favourites: await favourites(page),
    lists: (doc.favouriteLists ?? []).map((list): [string | null, string[]] => [list.name, list.keys]),
    names: (doc.channelEdits ?? []).flatMap((edit): [string, string][] => (edit.name === undefined ? [] : [[edit.key, edit.name]])).sort((x, y) => (x[0] < y[0] ? -1 : 1)),
  };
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

/** From the live list's first channel: Settings › Licence › Your TVs, its list of `count` TVs; with a PIN set, after the pad's check of `pin` (step 78y1). */
async function liveToTvs(tv: Tv, count: number, pin?: string): Promise<void> {
  await tv.remote.expectFocus('live/channels/0');
  await openSettings(tv.remote, tv.next);
  await toSettingsRow(tv.remote, 'licence');
  // The page opens on "Show the Lablo code"; "Your TVs" is next ("Check now" after them: step 96k2).
  await tv.remote.go('OK', 'licence/actions/0');
  await tv.remote.go(tv.next, 'licence/actions/1');
  if (pin === undefined) {
    await openTvs(tv, count);
    return;
  }
  await tv.remote.go('OK', 'pin/pad/0');
  expect(await pad(tv.page)).toEqual({ purpose: 'check', typed: '0', problem: '' });
  await typePin(tv.remote, pin);
  await tv.remote.expectFocus('licence-tvs/rows/0');
  await expect(tv.page.locator('[data-testid="licence-tvs"][data-count]')).toHaveAttribute('data-count', String(count), { timeout: 30_000 });
}

/** From a row of the live list: row `row` played, its info bar on its first button that does something. */
async function play(tv: Tv, row: number): Promise<void> {
  const at = Number(/^live\/channels\/(\d+)$/.exec(await focus(tv.page))?.[1] ?? Number.NaN);
  expect(Number.isNaN(at), `${tv.name}'s focus isn't on the live list`).toBe(false);
  for (let i = at; i < row; i += 1) await tv.remote.go('DOWN', `live/channels/${i + 1}`);
  for (let i = at; i > row; i -= 1) await tv.remote.go('UP', `live/channels/${i - 1}`);
  await tv.remote.press('OK');
  // "Previous channel" once this TV watched one before, else the next button (step 96b: never the dim one).
  await expect.poll(() => focus(tv.page)).toMatch(/^player\/actions\/[01]$/);
  const dim = (await tv.page.getByTestId('player-previous').getAttribute('aria-disabled')) === 'true';
  await tv.remote.expectFocus(`player/actions/${dim ? 1 : 0}`);
}

/** From the info bar's focused button (0 or 1 after `play`, step 96b) on to button `to`. */
async function barTo(tv: Tv, to: number): Promise<void> {
  const from = Number(/^player\/actions\/(\d+)$/.exec(await focus(tv.page))?.[1] ?? Number.NaN);
  expect(Number.isNaN(from), `${tv.name}'s focus isn't on the info bar`).toBe(false);
  for (let i = from + 1; i <= to; i += 1) await tv.remote.go(tv.next, `player/actions/${i}`);
}

/** From the info bar's first button that does something: the star (its fourth), then the panel's "Favourites" turned `on`; back on the star. */
async function star(tv: Tv, on: boolean): Promise<void> {
  const player = tv.page.getByTestId('player');
  await barTo(tv, 3);
  expect(await text(tv.page, 'player-favourite')).toBe(tv.words['player.favourites']);
  await expect(player).toHaveAttribute('data-favourite', String(!on));
  await tv.remote.go('OK', 'favourites/lists/0');
  expect(await text(tv.page, 'favourites-list-0')).toBe(tv.words['category.favourites']);
  await tv.remote.press('OK');
  await expect(tv.page.getByTestId('favourites-list-0')).toHaveAttribute('data-checked', String(on));
  await tv.remote.go('BACK', 'player/actions/3');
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

/** From the info bar's first button that does something: "Edit" (its fifth), Rename (under "Stream info" and "Sleep timer"), `name` typed over the channel's own; back on "Edit". */
async function rename(tv: Tv, name: string): Promise<void> {
  await barTo(tv, 4);
  expect(await text(tv.page, 'player-edit')).toBe(tv.words['player.edit']);
  await tv.remote.go('OK', 'channel-edit/actions/0');
  await expect(tv.page.getByTestId('channel-edit')).toHaveAttribute('data-pending', '0');
  expect(await text(tv.page, 'channel-edit-rename')).toBe(tv.words['groups.rename']);
  // Under "Stream info" and "Sleep timer" (steps 96n2, 96n3).
  await tv.remote.go('DOWN', 'channel-edit/actions/1');
  await tv.remote.go('DOWN', 'channel-edit/actions/2');
  await tv.remote.go('OK', 'channel-rename/field/0');
  await tv.remote.press('OK');
  const over = tv.page.getByTestId('channel-edit-over');
  await expect(over).toHaveAttribute('data-editing', 'channel-name');
  await tv.page.keyboard.press('Control+A');
  await tv.page.keyboard.type(name);
  await tv.remote.press('OK');
  await expect(over).toHaveAttribute('data-editing', '');
  await tv.remote.expectFocus('channel-rename/actions/0');
  await tv.remote.go('OK', 'player/actions/4');
  await expect.poll(() => text(tv.page, 'player-name')).toBe(name);
}

/** From the info bar's first button that does something: the star, then the panel's "New list" named `name`, the channel in it; back on the star. */
async function newList(tv: Tv, name: string): Promise<void> {
  const player = tv.page.getByTestId('player');
  await barTo(tv, 3);
  await expect(player).toHaveAttribute('data-favourite', 'false');
  await tv.remote.go('OK', 'favourites/lists/0');
  expect(await text(tv.page, 'favourites-new')).toBe(tv.words['favourites.new']);
  await tv.remote.go('DOWN', 'favourites/lists/1');
  await tv.remote.go('OK', 'favourite-new/field/0');
  await tv.remote.press('OK');
  await expect(player).toHaveAttribute('data-editing', 'favourite-name');
  await tv.page.keyboard.type(name);
  await tv.remote.press('OK');
  await expect(player).toHaveAttribute('data-editing', '');
  await tv.remote.expectFocus('favourite-new/actions/0');
  await tv.remote.go('OK', 'favourites/lists/0');
  await expect(tv.page.getByTestId('favourites')).toHaveAttribute('data-pending', '0');
  expect(await text(tv.page, 'favourites-list-0')).toBe(name);
  await expect(tv.page.getByTestId('favourites-list-0')).toHaveAttribute('data-checked', 'true');
  await tv.remote.go('BACK', 'player/actions/3');
  await expect(player).toHaveAttribute('data-favourite', 'true');
}

/** The stored PIN, its salt and hash (`null`: none). */
async function storedPin(page: Page): Promise<{ salt: string; hash: string } | null> {
  const { salt, hash } = ((await profileDoc(page)) as { parental?: { salt?: string; hash?: string } }).parental ?? {};
  return salt === undefined || hash === undefined ? null : { salt, hash };
}

/** Whether the stored PIN is `pin` (the app's own hash; `false` for another PIN, or none). */
async function pinIs(page: Page, pin: string): Promise<boolean> {
  const kept = await storedPin(page);
  return kept !== null && pinHash(kept.salt, pin) === kept.hash;
}

/** On the PIN check's form: OK on the focused field, `value` typed over what it held, OK again. */
async function typeLogin(tv: Tv, field: 'username' | 'password', value: string): Promise<void> {
  const screen = tv.page.getByTestId('settings-screen');
  await tv.remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', `source-login-${field}`);
  await tv.page.keyboard.press('Control+A');
  await tv.page.keyboard.type(value);
  await tv.remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', '');
}

/**
 * The session just unlocked (the adult group back in the rail after `lists`' chips and the groups, and focused): "Lock again", then the live list's first channel.
 * `recent`: the TV played channels, so "Recently watched" is the rail's first entry (step 92b).
 */
async function lockAgain(tv: Tv, lists: readonly string[] = [], recent = false): Promise<void> {
  const { page, remote, words } = tv;
  const first = recent ? [words['live.recent'], words['category.all']] : [words['category.all']];
  const adult = first.length + lists.length + GROUPS.length;
  await expect.poll(() => chips(page)).toEqual([...first, ...lists, ...GROUPS, `open ${ADULT_GROUP}`, `locked ${words['parental.lockAgain']}`]);
  await remote.expectFocus(`live/rail/${adult}`);
  await remote.go('DOWN', `live/rail/${adult + 1}`);
  await remote.go('OK', `live/rail/${adult}`);
  await expect.poll(() => chips(page)).toEqual([...first, ...lists, ...GROUPS, `locked ${words['parental.lockedGroups']}`]);
  await settled(page.getByTestId('live'));
  await remote.go(tv.next, 'live/channels/0');
}

/**
 * From the live list's first channel, with no PIN: the rail's "Locked groups", its dialog's "Set a
 * PIN", the panel's login typed again, `pin` typed twice: the session unlocks with it. Then "Lock
 * again", back on the first channel.
 */
async function setPinFromRail(tv: Tv, pin: string): Promise<void> {
  const { page, remote, words } = tv;
  await toLastEntry(remote, tv.tag === 'ar', GROUPS.length + 2);
  await remote.go('OK', 'no-pin/buttons/0');
  expect(await text(page, 'no-pin-set')).toBe(words['parental.set']);
  await remote.press('OK');
  // The app can pair here: the check opens on "Use your phone" (step 96e); typed, Down goes to "Check".
  await remote.expectFocus('pin-check/actions/0');
  await remote.go('UP', 'pin-check/fields/1');
  await typeLogin(tv, 'username', U);
  await remote.expectFocus('pin-check/fields/2');
  await typeLogin(tv, 'password', P);
  await remote.expectFocus('pin-check/actions/1');
  await remote.go('OK', 'pin/pad/0');
  expect(await pad(page)).toEqual({ purpose: 'set', typed: '0', problem: '' });
  await typePin(remote, pin);
  await expect(page.getByTestId('pin')).toHaveAttribute('data-purpose', 'again');
  await typePin(remote, pin);
  // The TV's first PIN: "Profiles"' tip once the pad closed (step 96i3); Back = "Not now".
  await answerTip(page, 'kids-after-pin', () => remote.press('BACK'));
  await lockAgain(tv);
}

/** On Your TVs, for a TV removed from the household: "Keep this TV in sync" Off, then On: the On run's pull is refused (401), and the line says `gone`. */
async function goneNow(tv: Tv, front: ApiFront): Promise<void> {
  const row = tv.page.getByTestId('licence-sync');
  await moveTo(tv.remote, 'licence-tvs/sync/0');
  await expect(row).toHaveAttribute('aria-checked', 'true');
  await tv.remote.press('OK');
  await expect(row).toHaveAttribute('data-line', 'off', { timeout: 30_000 });
  // (Off, no run is due: the count is the On run's to raise.)
  const pulls = syncs(front, 'pull').length;
  await tv.remote.press('OK');
  await expect.poll(() => syncs(front, 'pull').length, { timeout: 30_000 }).toBe(pulls + 1);
  expect(syncs(front, 'pull')[pulls]).toBe(401);
  await expect(row).toHaveAttribute('data-line', 'gone', { timeout: 30_000 });
  expect(await text(tv.page, 'licence-sync-line')).toBe(tv.words['licence.syncGone']);
  await idle(tv.page);
}

/** From the live list's first channel: Settings › Licence › "I have a Lablo code", and the link code `tv` shows. */
async function showLinkCode(tv: Tv): Promise<string> {
  await openSettings(tv.remote, tv.next);
  await toSettingsRow(tv.remote, 'licence');
  await tv.remote.go('OK', 'licence/actions/0');
  await tv.remote.go(tv.next, 'licence/actions/1');
  await tv.remote.go(tv.next, 'licence/actions/2');
  expect(await text(tv.page, 'licence-join')).toBe(tv.words['lock.have']);
  await tv.remote.go('OK', 'licence-link/actions/0');
  return shownLinkCode(tv);
}

/** `by`, on Your TVs, sends `tv`'s link code from "Add a TV": `tv` joins (back on its Licence page, which says so), and `by` lists `count` TVs. */
async function joins(tv: Tv, front: ApiFront, by: Tv, linkCode: string, count: number): Promise<void> {
  await sendTo(by, linkCode);
  // Seated, and asked: nothing is synced before its yes, not even by a run the sync schedule makes on its own.
  await tv.remote.expectFocus('licence-share/actions/0', 60_000);
  expect((await answersOnTv(tv.page)).sync).toBeUndefined();
  await tv.page.waitForTimeout(2_000);
  expect([syncs(front, 'pull'), syncs(front, 'push')]).toEqual([[], []]);
  await answerShare(tv.remote, true);
  await expect.poll(() => focus(tv.page)).toMatch(/^licence\/actions\//);
  expect(await text(tv.page, 'licence-household-line')).toBe(tv.words['licence.joined']);
  await expect(by.page.getByTestId('licence-add-tv')).toHaveAttribute('data-phase', 'added', { timeout: 30_000 });
  await by.remote.press('OK');
  await expect(by.page.locator('[data-testid="licence-tvs"][data-count]')).toHaveAttribute('data-count', String(count), { timeout: 15_000 });
}

/**
 * The household: A makes it ("Share": its first sync at once) and is licensed by a voucher; B shows a link
 * code and A sends it from "Add a TV" (B's join is its own first sync). Each front serves a locking
 * config. A ends on Your TVs, B on its Licence page, both idle with no favourite. A's code. With
 * `seed`, A's profile gets it after A's onboarding, before the make (A starts again on the picker
 * when it holds several viewers, and the main one is picked).
 */
async function household(a: Tv, b: Tv, fa: ApiFront, fb: ApiFront, devices: readonly [string, string], seed?: Record<string, unknown>): Promise<string> {
  const config = lockingConfig();
  fa.serve(config);
  fb.serve(config);
  await start(a, fa, devices[0]);
  if (seed !== undefined) {
    await restartWith(a.page, seed, `/?${queryOf(a, fa, devices[0])}`);
    await a.remote.expectFocus('who/viewers/0', 20_000);
    await a.remote.press('OK');
    await expect.poll(() => focus(a.page), { timeout: 20_000 }).toBe('live/channels/0');
    await settled(a.page.getByTestId('live'));
  }
  const code = await makeCode(a, true);
  await expect.poll(() => syncs(fa, 'pull').length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await license(a, fa, devices[0]);
  await start(b, fb, devices[1]);
  const linkCode = await showLinkCode(b);
  await openTvs(a, 1);
  await joins(b, fb, a, linkCode, 2);
  // B's "Share" synced at once.
  await expect.poll(() => syncs(fb, 'pull').length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await idle(a.page);
  await idle(b.page);
  expect([await favourites(a.page), await favourites(b.page)]).toEqual([[], []]);
  return code;
}

/** A viewer as 81g4 compares it across TVs: its fields, its favourites' keys, its lists as `[name, keys]`, and their ids (each TV's own). */
interface ViewerSeen {
  readonly id: string;
  readonly name: string | null;
  readonly colour: number;
  /** Its picture (step 96w); none: the letter. */
  readonly avatar?: number;
  readonly kind: string;
  readonly kids?: { lists: string[]; groups: unknown[] };
  readonly favourites: string[];
  readonly lists: [string | null, string[]][];
  readonly listIds: string[];
}

/** The stored profile's viewers (none: `[]`). */
async function viewersSeen(page: Page): Promise<ViewerSeen[]> {
  type Stored = {
    id: string;
    name: string | null;
    colour: number;
    avatar?: number;
    kind: string;
    kids?: { lists: string[]; groups: unknown[] };
    data?: { favourites?: { key: string }[]; favouriteLists?: { id: string; name: string | null; keys: string[] }[] };
  };
  const doc = (await profileDoc(page)) as { viewers?: Stored[] };
  return (doc.viewers ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    colour: v.colour,
    ...(v.avatar === undefined ? {} : { avatar: v.avatar }),
    kind: v.kind,
    ...(v.kids === undefined ? {} : { kids: v.kids }),
    favourites: (v.data?.favourites ?? []).map((f) => f.key).sort(),
    lists: (v.data?.favouriteLists ?? []).map((list): [string | null, string[]] => [list.name, list.keys]),
    listIds: (v.data?.favouriteLists ?? []).map((list) => list.id),
  }));
}

/**
 * The items of `section` in viewer `vid`'s scope in the household's document as this TV last
 * pulled it (its stored base, kv `sync.<section>`): `[id, tombstone]`, sorted by id.
 */
function scopedItems(page: Page, section: string, vid: string): Promise<[string, boolean][]> {
  return page.evaluate(
    ({ section, vid }) =>
      new Promise<[string, boolean][]>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction('kv', 'readonly').objectStore('kv').get(`sync.${section}`);
          request.onsuccess = () => {
            db.close();
            const state = request.result as { base: { items: Record<string, { gone?: boolean }> } | null } | undefined;
            const items = state?.base?.items ?? {};
            const ids = Object.keys(items).filter((id) => id.indexOf(`:${vid}/`) !== -1);
            ids.sort();
            resolve(ids.map((id): [string, boolean] => [id, items[id]!.gone === true]));
          };
          request.onerror = () => {
            db.close();
            reject(request.error);
          };
        };
      }),
    { section, vid },
  );
}

/** `VIEWERS` as each TV of the household holds them (list ids aside). */
const SEEN = [
  { id: 'main', name: null, colour: 0, avatar: 7, kind: 'adult', favourites: [], lists: [], listIds: [] },
  { id: 'zed', name: ZED, colour: 4, avatar: 0, kind: 'adult', favourites: [ZED_KEY], lists: [[null, [ZED_KEY]]], listIds: [expect.any(String)] },
  {
    id: 'kid',
    name: KID,
    colour: 5,
    kind: 'kids',
    kids: { lists: [expect.any(String)], groups: [{ src: 's1', kind: 'live', name: KIDS_GROUP.name }] },
    favourites: [LISTED_KEY],
    lists: [[null, [LISTED_KEY]]],
    listIds: [expect.any(String)],
  },
  { id: 'ivy', name: IVY, colour: 2, avatar: 31, kind: 'adult', favourites: [], lists: [], listIds: [] },
];

/** Settings › Viewers settled: read, nothing out, `count` viewers. */
async function viewersSettled(page: Page, count: number): Promise<void> {
  const root = page.getByTestId('viewers');
  await expect(root).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  await expect(root).toHaveAttribute('data-pending', '0');
  await expect(root).toHaveAttribute('data-count', String(count));
}

/** From the live list's first channel: Settings › Viewers, on its first row, `count` viewers. */
async function openViewers(tv: Tv, count: number): Promise<void> {
  await tv.remote.expectFocus('live/channels/0');
  await openSettings(tv.remote, tv.next);
  await toSettingsRow(tv.remote, 'viewerList');
  await tv.remote.go('OK', 'viewer-list/rows/0');
  await viewersSettled(tv.page, count);
}

/** Settings › Viewers' rows `indexes` as drawn: `name colour line`. */
async function viewerRows(tv: Tv, indexes: readonly number[]): Promise<string[]> {
  const out: string[] = [];
  for (const i of indexes) {
    const colour = (await tv.page.getByTestId(`viewers-row-${i}`).getAttribute('data-colour')) ?? '';
    out.push(`${await text(tv.page, `viewers-row-${i}-name`)} ${colour} ${await text(tv.page, `viewers-row-${i}-line`)}`);
  }
  return out;
}

/** From the live list's first channel, chip `from` open: Back to the rail, chip `to` opened (`1`: a viewer's "Favourites"), then the list's first channel. */
async function openChip(tv: Tv, from: number, to: number): Promise<void> {
  const live = tv.page.getByTestId('live');
  await tv.remote.expectFocus('live/channels/0');
  await tv.remote.go('BACK', `live/rail/${from}`);
  for (let i = from + 1; i <= to; i += 1) await tv.remote.go('DOWN', `live/rail/${i}`);
  for (let i = from - 1; i >= to; i -= 1) await tv.remote.go('UP', `live/rail/${i}`);
  if (to === 1) expect(await text(tv.page, 'chip-1')).toContain(tv.words['category.favourites']);
  await tv.remote.press('OK');
  await expect(live).toHaveAttribute('data-category', String(to));
  await settled(live);
  // (OK on a chip takes the focus to the list.)
  await expect.poll(() => focus(tv.page)).toMatch(/^live\/(rail\/\d+|channels\/0)$/);
  if ((await focus(tv.page)) !== 'live/channels/0') await tv.remote.go(tv.next, 'live/channels/0');
}

/** The live list's channel names, as drawn. */
const listed = async (tv: Tv): Promise<string[]> => (await rows(tv.page)).map((r) => r.name);

/** `key` pressed on a screen that starts the app again (main's `startAgain`): the new page's picker, its focus on the first viewer. */
async function startsAgain(tv: Tv, key: 'BACK' | 'OK'): Promise<void> {
  await tv.page.evaluate(() => {
    (window as { marked?: boolean }).marked = true;
  });
  await tv.remote.press(key);
  // (`true` while the page navigates away.)
  await expect.poll(() => tv.page.evaluate(() => (window as { marked?: boolean }).marked === true).catch(() => true), { timeout: 20_000 }).toBe(false);
  await tv.remote.expectFocus('who/viewers/0', 20_000);
}

test('80h1: an edit on one TV shows on the other, and a removal stays removed (A ar-SA, B en-US)', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const a = tvOn('A', page, 'ar-SA');
  const context = await secondContext(browser);
  try {
    const b = tvOn('B', await context.newPage(), 'en-US');
    const stamp = Date.now();
    await withFronts(2, async ([fa, fb]) => {
      // The channels' content keys: the live list's rows 1 and 2, the same on both TVs (one source, `s1` on each).
      let first = '';
      let second = '';

      await test.step('A makes the household (its first sync at once), licensed by a voucher; B joins by A’s "Add a TV" (its own first sync)', async () => {
        await household(a, b, fa!, fb!, [`e2e-api-80h-a-${stamp}`, `e2e-api-80h-b-${stamp}`]);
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
        // B is still on its Licence page from the join: "Your TVs" is its second button, after "Show the Lablo code" (step 96k2: "Check now" after them).
        expect(await b.page.locator('.licence__buttons [data-testid]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')))).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
        const at = Number(/^licence\/actions\/(\d+)$/.exec(await focus(b.page))?.[1] ?? Number.NaN);
        for (let i = at; i < 1; i += 1) await b.remote.go(b.next, `licence/actions/${i + 1}`);
        for (let i = at; i > 1; i -= 1) await b.remote.go(b.next === 'LEFT' ? 'RIGHT' : 'LEFT', `licence/actions/${i - 1}`);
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
        await b.remote.go('BACK', 'live/channels/1');
        await play(b, 2);
        await star(b, true);
        await b.remote.go('BACK', 'live/channels/2');
        // B's star is the key that isn't `first`. Under load B's own run can have pulled A's
        // removal already (step 95c), so `first` may be gone by now: its staying until the run
        // is checked above.
        await expect.poll(async () => (await favourites(b.page)).filter((key) => key !== first)).toHaveLength(1);
        second = (await favourites(b.page)).find((key) => key !== first)!;
        // B's run: a pull (A's removal, which B hadn't changed: gone) and its push (its star). Run
        // from "Your TVs" (step 95c): B's own timer can fire first for its plays, and the star's
        // push then waits out SYNC_GAP_MS, past A's pull below (4 of 20 under load).
        await b.remote.go('UP', 'live/channels/1');
        await b.remote.go('UP', 'live/channels/0');
        await liveToTvs(b, 2);
        await syncNow(b, fb!);
        expect(await favourites(b.page)).toEqual([second]);
        await toLive(b);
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

test('80h2: edits made offline on both TVs merge, the later of two wins on both, and no plaintext crosses the server (A ar-SA, B en-US)', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const a = tvOn('A', page, 'ar-SA');
  const context = await secondContext(browser);
  try {
    const b = tvOn('B', await context.newPage(), 'en-US');
    const stamp = Date.now();
    await withFronts(2, async ([fa, fb]) => {
      // Two channels renamed on both TVs, each by the later edit on both: row 0 A first, then B
      // (B's run comes after A's: the remote's earlier edit loses); row 3 B first, then A (A's run
      // comes first: its own later edit stays, and the TV that ran first takes it).
      const rename0 = { a: 'قناة الواحة', b: 'Falcon Evenings' };
      const rename3 = { b: 'Lumen Mornings', a: 'سهرة الأرز' };
      const listName = 'Cedar Nights';
      let code = '';
      /** The channels' own names: the live list's rows 0 to 3. */
      const names: string[] = [];
      /** Content keys, the same on both TVs: rows 0 and 3 (renamed on both), row 1 (A's star), row 2 (B's list). */
      let row0 = '';
      let row3 = '';
      let starred = '';
      let listed = '';
      const byKey = (pairs: [string, string][]): [string, string][] => [...pairs].sort((x, y) => (x[0] < y[0] ? -1 : 1));
      /** Each TV's sync requests its page aborted (the TV offline for sync). */
      const cut = { A: 0, B: 0 };
      const offline = async (tv: Tv): Promise<void> => {
        await tv.page.route(SYNC, (route) => {
          cut[tv.name as 'A' | 'B'] += 1;
          return route.abort();
        });
      };

      await test.step('the household: A makes it, licensed by a voucher; B joins by A’s "Add a TV"', async () => {
        code = await household(a, b, fa!, fb!, [`e2e-api-80h2-a-${stamp}`, `e2e-api-80h2-b-${stamp}`]);
      });

      await test.step('both offline: B renames row 3 first, and its run fails', async () => {
        await offline(a);
        await offline(b);
        await toLive(b);
        await play(b, 3);
        names[3] = await text(b.page, 'player-name');
        await rename(b, rename3.b);
        await b.remote.go('BACK', 'live/channels/3');
        // The edit's push comes, and is cut: the run fails.
        await expect.poll(() => cut.B, { timeout: 120_000, intervals: [1_000] }).toBeGreaterThanOrEqual(1);
        await idle(b.page);
        row3 = (await edits(b.page)).names[0]?.[0] ?? '';
        expect(await edits(b.page)).toEqual({ favourites: [], lists: [], names: [[row3, rename3.b]] });
      });

      await test.step('A, offline: stars row 1, renames row 0, then row 3 (after B did); its run fails, and Your TVs says so', async () => {
        await toLive(a);
        await play(a, 1);
        names[1] = await text(a.page, 'player-name');
        await star(a, true);
        await a.remote.go('BACK', 'live/channels/1');
        await play(a, 0);
        names[0] = await text(a.page, 'player-name');
        await rename(a, rename0.a);
        await a.remote.go('BACK', 'live/channels/0');
        await play(a, 3);
        expect(await text(a.page, 'player-name')).toBe(names[3]);
        await rename(a, rename3.a);
        await a.remote.go('BACK', 'live/channels/3');
        for (let i = 3; i > 0; i -= 1) await a.remote.go('UP', `live/channels/${i - 1}`);
        await expect.poll(() => cut.A, { timeout: 120_000, intervals: [1_000] }).toBeGreaterThanOrEqual(1);
        await idle(a.page);
        const own = await edits(a.page);
        starred = own.favourites[0] ?? '';
        row0 = own.names.find(([key]) => key !== row3)?.[0] ?? '';
        expect(own).toEqual({
          favourites: [starred],
          lists: [[null, [starred]]],
          names: byKey([
            [row0, rename0.a],
            [row3, rename3.a],
          ]),
        });
        await liveToTvs(a, 2);
        await expect(a.page.getByTestId('licence-sync')).toHaveAttribute('data-line', 'failed');
      });

      await test.step('B, still offline after its failed run: a new list with row 2, then renames row 0 (after A did)', async () => {
        await play(b, 2);
        names[2] = await text(b.page, 'player-name');
        await newList(b, listName);
        await b.remote.go('BACK', 'live/channels/2');
        await play(b, 0);
        expect(await text(b.page, 'player-name')).toBe(names[0]);
        await rename(b, rename0.b);
        await b.remote.go('BACK', 'live/channels/0');
        await idle(b.page);
        const own = await edits(b.page);
        listed = own.favourites[0] ?? '';
        expect(own).toEqual({
          favourites: [listed],
          lists: [[listName, [listed]]],
          names: byKey([
            [row0, rename0.b],
            [row3, rename3.b],
          ]),
        });
        expect([row0, starred, listed, row3].filter((key, i, all) => key !== '' && all.indexOf(key) === i)).toHaveLength(4);
      });

      await test.step('online again: A runs, B runs, A runs; both end the same: both stars, B’s list, the later rename of each channel', async () => {
        await a.page.unroute(SYNC);
        await syncNow(a, fa!);
        // Nothing from B yet: A's own edits, now the household's.
        expect((await edits(a.page)).names).toEqual(
          byKey([
            [row0, rename0.a],
            [row3, rename3.a],
          ]),
        );
        await liveToTvs(b, 2);
        await expect(b.page.getByTestId('licence-sync')).toHaveAttribute('data-line', 'failed');
        await b.page.unroute(SYNC);
        await syncNow(b, fb!);
        await syncNow(a, fa!);
        const onA = await edits(a.page);
        expect(onA.favourites).toEqual([starred, listed].sort());
        expect([...onA.lists].sort((x, y) => (x[0] === null ? -1 : y[0] === null ? 1 : 0))).toEqual([
          [null, [starred]],
          [listName, [listed]],
        ]);
        expect(onA.names).toEqual(
          byKey([
            [row0, rename0.b],
            [row3, rename3.a],
          ]),
        );
        expect(await edits(b.page)).toEqual(onA);
      });

      await test.step('the screens: on A, B’s name for row 0 and B’s list’s channel starred; on B, A’s star and A’s name for row 3', async () => {
        await toLive(a);
        await play(a, 0);
        await expect.poll(() => text(a.page, 'player-name')).toBe(rename0.b);
        await a.remote.go('BACK', 'live/channels/0');
        await play(a, 2);
        await expect(a.page.getByTestId('player')).toHaveAttribute('data-favourite', 'true');
        await toLive(b);
        await play(b, 1);
        await expect(b.page.getByTestId('player')).toHaveAttribute('data-favourite', 'true');
        await b.remote.go('BACK', 'live/channels/1');
        await play(b, 3);
        await expect.poll(() => text(b.page, 'player-name')).toBe(rename3.a);
      });

      await test.step('no plaintext: no name, rename, list, login, server, code or key in any row or any request either front received', async () => {
        const key = await deriveHouseholdKey(code);
        const groups = code.replace(/(.{4})(?=.)/g, '$1 ');
        const renames = [rename0.a, rename0.b, rename3.b, rename3.a];
        const needles = [listName, ...renames, ...names, host, U, P, code, code.toLowerCase(), groups, toBase64Url(key), toBase64Url(householdKeys(key).labelKey)];
        expect(names.filter((name) => name !== '')).toHaveLength(4);
        // The control: a TV keeps them in the clear, and the search finds them there.
        expect(leaks(JSON.stringify(await profileDoc(a.page)), [listName, rename0.b, rename3.a])).toEqual([listName, rename0.b, rename3.a]);
        for (const [front, tv] of [
          [fa!, a],
          [fb!, b],
        ] as const) {
          // The search sees each TV's sealed sections: its pushes are there.
          expect(front.received.filter((r) => r.method === 'POST' && r.path === '/v1/sync/push').length, `${tv.name}’s pushes`).toBeGreaterThanOrEqual(1);
          for (const request of front.received) {
            expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, needles), `${tv.name}: ${request.method} ${request.path}`).toEqual([]);
            expect(leaks(request.body, needles), `${tv.name}: ${request.method} ${request.path}: its body`).toEqual([]);
          }
        }
        expect(leaks(await everyRow(), needles), 'the rows').toEqual([]);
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

test('80h3: a third TV joins with a union and takes the household’s PIN; removed, it stops syncing (A ar-SA, B en-US, C ar-SA)', async ({ page, browser }) => {
  test.setTimeout(900_000);
  const a = tvOn('A', page, 'ar-SA');
  const contextB = await secondContext(browser);
  const contextC = await secondContext(browser);
  try {
    const b = tvOn('B', await contextB.newPage(), 'en-US');
    const c = tvOn('C', await contextC.newPage(), 'ar-SA');
    const stamp = Date.now();
    await withFronts(3, async ([fa, fb, fc]) => {
      const pinA = '2468';
      const pinC = '1357';
      /** Content keys, the same on every TV: row 1 (A's star), row 2 (B's), row 3 (C's), row 0 (A's after C's removal). */
      let starA = '';
      let starB = '';
      let starC = '';
      let later = '';
      const union = (): string[] => [starA, starB, starC].sort();
      /** A TV's lists, each one's members sorted (the order register may differ while TVs come to rest). */
      const listsOf = async (tv: Tv): Promise<[string | null, string[]][]> => (await edits(tv.page)).lists.map(([name, keys]): [string | null, string[]] => [name, [...keys].sort()]);
      /** C's stored profile, and its pushes, when A removes it. */
      let kept: Record<string, unknown> = {};
      let pushesC = 0;

      await test.step('the household: A makes it, licensed by a voucher; B joins by A’s "Add a TV"', async () => {
        await household(a, b, fa!, fb!, [`e2e-api-80h3-a-${stamp}`, `e2e-api-80h3-b-${stamp}`]);
      });

      await test.step('A sets a PIN from the rail and stars row 1, then pushes; B, before any run brought A’s, stars row 2 into a "Favourites" of its own; B’s run joins the two into one list and brings A’s PIN (step 80h4)', async () => {
        const pushesA = syncs(fa!, 'push').length;
        await toLive(a);
        await setPinFromRail(a, pinA);
        await idle(a.page);
        expect(await pinIs(a.page, pinA)).toBe(true);
        await play(a, 1);
        await star(a, true);
        await a.remote.go('BACK', 'live/channels/1');
        await expect.poll(() => favourites(a.page)).toHaveLength(1);
        starA = (await favourites(a.page))[0]!;
        await pushedAfter(a, fa!, pushesA);
        expect(await storedPin(b.page)).toBeNull();
        expect(await listsOf(b)).toEqual([]);
        // B's first star makes a "Favourites" of its own: no run has brought A's yet. Its run after
        // the star joins the two (they once stayed two lists on every TV, step 80h4).
        const pushesB = syncs(fb!, 'push').length;
        await toLive(b);
        await play(b, 2);
        await star(b, true);
        await b.remote.go('BACK', 'live/channels/2');
        await pushedAfter(b, fb!, pushesB);
        await expect.poll(() => favourites(b.page)).toHaveLength(2);
        starB = (await favourites(b.page)).find((key) => key !== starA) ?? '';
        await expect.poll(() => listsOf(b)).toEqual([[null, [starA, starB].sort()]]);
        expect(await storedPin(b.page)).toEqual(await storedPin(a.page));
      });

      await test.step('C, on its own: onboarding sets a PIN of its own, and C stars row 3', async () => {
        fc!.serve(lockingConfig());
        await start(c, fc!, `e2e-api-80h3-c-${stamp}`, pinC);
        await play(c, 3);
        await star(c, true);
        await c.remote.go('BACK', 'live/channels/3');
        await expect.poll(() => favourites(c.page)).toHaveLength(1);
        starC = (await favourites(c.page))[0]!;
        expect([starA, starB, starC].filter((key, i, all) => key !== '' && all.indexOf(key) === i)).toHaveLength(3);
        await idle(c.page);
        expect(await pinIs(c.page, pinC)).toBe(true);
        // No household yet: C sends no sync request.
        expect(fc!.forwarded.filter((f) => f.path.startsWith('/v1/sync/'))).toEqual([]);
        for (let i = 3; i > 0; i -= 1) await c.remote.go('UP', `live/channels/${i - 1}`);
      });

      await test.step('C joins by A’s "Add a TV": its first sync is a union, the household’s PIN stands on C, and A’s and B’s On runs bring C’s star', async () => {
        const linkCode = await showLinkCode(c);
        await a.remote.go('UP', 'live/channels/0');
        await liveToTvs(a, 2, pinA);
        await joins(c, fc!, a, linkCode, 3);
        expect((await tvRows(a.page)).map(([, self]) => self)).toEqual([true, false, false]);
        // C's "Share" synced at once; its first sync sends C's star.
        await expect.poll(() => syncs(fc!, 'push').length, { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
        await idle(c.page);
        // A first sync's lists of one name become one: C's "Favourites" joined the household's.
        expect(await favourites(c.page)).toEqual(union());
        expect(await listsOf(c)).toEqual([[null, union()]]);
        expect(await storedPin(c.page)).toEqual(await storedPin(a.page));
        expect(await pinIs(c.page, pinA)).toBe(true);
        await syncNow(a, fa!);
        expect(await listsOf(a)).toEqual([[null, union()]]);
        expect(await pinIs(a.page, pinA)).toBe(true);
        await b.remote.go('UP', 'live/channels/1');
        await b.remote.go('UP', 'live/channels/0');
        await liveToTvs(b, 3, pinA);
        await syncNow(b, fb!);
        expect(await listsOf(b)).toEqual([[null, union()]]);
        expect(await pinIs(b.page, pinA)).toBe(true);
      });

      await test.step('on C’s screen: A’s star, and the locked groups open with A’s PIN, no longer with C’s own', async () => {
        await toLive(c);
        await play(c, 1);
        await expect(c.page.getByTestId('player')).toHaveAttribute('data-favourite', 'true');
        await c.remote.go('BACK', 'live/channels/1');
        await c.remote.go('UP', 'live/channels/0');
        // The rail: "Recently watched" (C played rows 3 and 1, step 92b), one "Favourites" (the joined list), the groups, "Locked groups".
        const lists = [c.words['category.favourites']!];
        expect(await chips(c.page)).toEqual([c.words['live.recent'], c.words['category.all'], ...lists, ...GROUPS, `locked ${c.words['parental.lockedGroups']}`]);
        await toLastEntry(c.remote, true, 2 + lists.length + GROUPS.length + 1);
        await c.remote.go('OK', 'pin/pad/0');
        expect(await pad(c.page)).toEqual({ purpose: 'rail', typed: '0', problem: '' });
        await typePin(c.remote, pinC);
        await expect.poll(() => pad(c.page)).toEqual({ purpose: 'rail', typed: '0', problem: 'wrong' });
        await typePin(c.remote, pinA);
        await expect(c.page.getByTestId('pin')).toHaveCount(0);
        await lockAgain(c, lists, true);
      });

      await test.step('A removes C from Your TVs: C’s On run is refused (401) and its line says `gone`; C keeps its profile', async () => {
        // Your TVs asks the household's PIN on C too.
        await liveToTvs(c, 3, pinA);
        await expect(c.page.getByTestId('licence-sync')).toHaveAttribute('data-line', 'synced');
        await idle(c.page);
        kept = await profileDoc(c.page);
        pushesC = syncs(fc!, 'push').length;
        await removeRow(a, 2, 2);
        await goneNow(c, fc!);
        expect(await profileDoc(c.page)).toEqual(kept);
        expect(await favourites(c.page)).toEqual(union());
        expect(await pinIs(c.page, pinA)).toBe(true);
      });

      await test.step('A’s next star reaches B and never C: C’s next run is refused again, and its profile stays as it was', async () => {
        const pushesA = syncs(fa!, 'push').length;
        await toLive(a);
        await play(a, 0);
        await star(a, true);
        await a.remote.go('BACK', 'live/channels/0');
        await expect.poll(() => favourites(a.page)).toHaveLength(4);
        later = (await favourites(a.page)).find((key) => !union().includes(key)) ?? '';
        await pushedAfter(a, fa!, pushesA);
        await syncNow(b, fb!);
        expect(await favourites(b.page)).toEqual([...union(), later].sort());
        await goneNow(c, fc!);
        expect(await favourites(c.page)).toEqual(union());
        expect(await profileDoc(c.page)).toEqual(kept);
        expect(syncs(fc!, 'push'), 'C’s pushes since its removal').toHaveLength(pushesC);
      });

      expect(refused(fa!), 'A’s sync requests').toEqual([]);
      expect(refused(fb!), 'B’s sync requests').toEqual([]);
      // C's: pulls since its removal, each refused 401.
      expect(refused(fc!).length).toBeGreaterThanOrEqual(2);
      expect(
        refused(fc!).filter(([path, status]) => path !== '/v1/sync/pull' || status !== 401),
        'C’s sync requests',
      ).toEqual([]);
    });
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
    expect(c.errors).toEqual([]);
  } finally {
    await contextB.close();
    await contextC.close();
  }
});

test('81g4: viewers made on one TV appear on the other with their favourites and kids allow-list, and a removal goes across (A ar-SA, B en-US)', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const a = tvOn('A', page, 'ar-SA');
  const context = await secondContext(browser);
  try {
    const b = tvOn('B', await context.newPage(), 'en-US');
    const stamp = Date.now();
    const devices = [`e2e-api-81g4-a-${stamp}`, `e2e-api-81g4-b-${stamp}`] as const;
    const others = SEEN.filter((v) => v.id !== 'zed');
    await withFronts(2, async ([fa, fb]) => {
      await test.step('A, with three viewers besides the main one, makes the household; B’s join brings them, the lists in B’s own ids', async () => {
        await household(a, b, fa!, fb!, devices, { viewers: VIEWERS });
        expect(await viewersSeen(a.page)).toEqual(SEEN);
        await expect.poll(() => viewersSeen(b.page), { timeout: 30_000 }).toEqual(SEEN);
        // The kids viewer's allow-list holds its own list, by B's id for it.
        const kid = (await viewersSeen(b.page))[2]!;
        expect(kid.kids!.lists).toEqual(kid.listIds);
        // The household's document as B pulled it: Zed's favourite (and its list), live.
        const zed = await scopedItems(b.page, 'fav', 'zed');
        expect(zed.length).toBeGreaterThanOrEqual(1);
        expect(zed.filter(([, gone]) => gone)).toEqual([]);
      });

      await test.step('B’s Settings › Viewers lists them; Back starts B again (one viewer at its start, four now), the picker asks, and Zed sees its favourite', async () => {
        await toLive(b);
        await openViewers(b, 4);
        expect(await text(b.page, 'viewers-row-0-line')).toBe(`${b.words['viewers.main']} · ${b.words['viewers.watching']}`);
        expect(await viewerRows(b, [1, 2, 3])).toEqual([`${ZED} 4 ${b.words['viewers.adult']}`, `${KID} 5 ${KIDS_LINE.b}`, `${IVY} 2 ${b.words['viewers.adult']}`]);
        // Their pictures came too, the main one's as well (step 96w); the kids viewer has none.
        const pictures = (id: string): Promise<(string | null)[]> =>
          Promise.all([0, 1, 2, 3].map(async (i) => ((await b.page.locator(`[data-testid=${id}-${i}] [data-avatar]`).count()) === 0 ? null : b.page.locator(`[data-testid=${id}-${i}] [data-avatar]`).getAttribute('data-avatar'))));
        expect(await pictures('viewers-row')).toEqual(['7', '0', null, '31']);
        await startsAgain(b, 'BACK');
        expect(await pictures('who')).toEqual(['7', '0', null, '31']);
        for (const [i, name] of [
          [1, ZED],
          [2, KID],
          [3, IVY],
        ] as const)
          expect(await text(b.page, `who-${i}`)).toContain(name);
        await b.remote.go(b.next, 'who/viewers/1');
        await b.remote.press('OK');
        await expect.poll(() => focus(b.page), { timeout: 20_000 }).toBe('live/channels/0');
        await settled(b.page.getByTestId('live'));
        await openChip(b, 0, 1);
        await expect.poll(() => listed(b)).toEqual([ZED_CHANNEL.name]);
        await expect(b.page.locator('[data-testid=live-who] [data-testid=header-viewer]')).toHaveAttribute('data-viewer-colour', '4');
        // Back on "All", so the list has channels whoever watches.
        await openChip(b, 1, 0);
      });

      await test.step('A removes Zed from Settings › Viewers and pushes: Zed goes with its data', async () => {
        const pushes = syncs(fa!, 'push').length;
        await toLive(a);
        await openViewers(a, 4);
        await a.remote.go('DOWN', 'viewer-list/rows/1');
        expect(await text(a.page, 'viewers-row-1-name')).toBe(ZED);
        await a.remote.go('OK', 'viewer-menu/actions/0');
        for (let i = 1; i <= 4; i += 1) await a.remote.go('DOWN', `viewer-menu/actions/${i}`);
        await expect(a.page.getByTestId('viewer-menu-remove')).toContainText(a.words['viewers.remove']!);
        await a.remote.go('OK', 'viewer-remove/actions/0');
        await a.remote.go('OK', 'viewer-list/rows/1');
        await viewersSettled(a.page, 3);
        expect(await viewerRows(a, [1, 2])).toEqual([`${KID} 5 ${KIDS_LINE.a}`, `${IVY} 2 ${a.words['viewers.adult']}`]);
        expect(await viewersSeen(a.page)).toEqual(others);
        await pushedAfter(a, fa!, pushes);
      });

      await test.step('B, watching as Zed, syncs from Your TVs: Zed is gone with its data, and the main viewer is watching', async () => {
        await liveToTvs(b, 2);
        await syncNow(b, fb!);
        expect(await viewersSeen(b.page)).toEqual(others);
        // A's removal took Zed's items in the household's document with it: none live there.
        expect((await scopedItems(b.page, 'fav', 'zed')).filter(([, gone]) => !gone)).toEqual([]);
        expect(leaks(JSON.stringify(await profileDoc(b.page)), [ZED, KID])).toEqual([KID]);
        expect(await favourites(b.page)).toEqual([]);
        await toLive(b);
        // The header's circle follows the sync with no start again: Zed's, then the main viewer's (step 96u2).
        await expect(b.page.locator('[data-testid=live-who] [data-testid=header-viewer]')).toHaveAttribute('data-viewer-colour', '0');
        await openViewers(b, 3);
        expect(await text(b.page, 'viewers-row-0-line')).toBe(`${b.words['viewers.main']} · ${b.words['viewers.watching']}`);
        expect(await viewerRows(b, [1, 2])).toEqual([`${KID} 5 ${KIDS_LINE.b}`, `${IVY} 2 ${b.words['viewers.adult']}`]);
      });

      await test.step('B started again as the kids viewer sees its group alone, and its list’s channel from another group', async () => {
        await idle(b.page);
        await b.page.goto(`/?${queryOf(b, fb!, devices[1])}`);
        await b.remote.expectFocus('who/viewers/0', 20_000);
        expect(await text(b.page, 'who-1')).toContain(KID);
        await b.remote.go(b.next, 'who/viewers/1');
        await b.remote.press('OK');
        await expect.poll(() => focus(b.page), { timeout: 20_000 }).toBe('live/channels/0');
        await settled(b.page.getByTestId('live'));
        const shown = await chips(b.page);
        expect(shown).toContain(KIDS_GROUP.name);
        for (const other of GROUPS.filter((g) => g !== KIDS_GROUP.name)) expect(shown).not.toContain(other);
        await expect.poll(() => listed(b)).toEqual([KIDS_CHANNEL.name]);
        await openChip(b, 0, 1);
        await expect.poll(() => listed(b)).toEqual([LISTED.name]);
      });

      await test.step('no viewer’s name in any request either front received, nor in any row', async () => {
        const needles = [ZED, KID, IVY];
        // The control: a TV keeps them in the clear, and the search finds them there.
        expect(leaks(JSON.stringify(await profileDoc(a.page)), needles)).toEqual([KID, IVY]);
        // The search sees A's sealed sections: its pushes are there.
        expect(syncs(fa!, 'push').length, 'A’s pushes').toBeGreaterThanOrEqual(1);
        for (const [front, tv] of [
          [fa!, a],
          [fb!, b],
        ] as const) {
          for (const request of front.received) {
            expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, needles), `${tv.name}: ${request.method} ${request.path}`).toEqual([]);
            expect(leaks(request.body, needles), `${tv.name}: ${request.method} ${request.path}: its body`).toEqual([]);
          }
        }
        expect(leaks(await everyRow(), needles), 'the rows').toEqual([]);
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
