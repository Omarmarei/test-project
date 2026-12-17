import { existsSync, readFileSync, statSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { Catalog } from '../apps/mock-provider/src/config';
import { loadCatalog, loadServerFixture } from '../apps/mock-provider/src/config';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { t as phoneSay } from '../apps/web/src/phone/catalog';
import { stripIsolates } from '../packages/core/src/bidi';
import { expectShown, shownAlert } from './alerts';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { leaks } from './no-plaintext';
import { settled, startWatching, toSourceRow, toSourceTypes, trackErrors, typeInto } from './onboard';
import { storedProfile } from './pairing-steps';
import { chips } from './parental-steps';
import { playlistOnly } from './playlist-only';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { REMOTE_RELAY_LOG, REMOTE_RELAY_ORIGIN } from './remote-relay';
import type { Frame, Wire } from './relay-wire';
import { RELAY_WS, binary, record, relayRecord, storedDoc } from './relay-wire';
import { openSettings, toSettingsRow } from './settings-rows';
import { everyRow } from './web-rows';

/**
 * RELAY step 79e2, "no plaintext" for a helper (ADR-017, "What the relay never sees"; step 78i's
 * run was a companion's): the TV's dev app with a named Xtream source, the real relay (`wrangler
 * dev`, rooms of 30 s), the real phone pages `/r` and `/h` (`next start`, through the test front)
 * and three mock panels. One whole helper's life per language: the phone pairs on `/r` (English by
 * the QR; Arabic by the typed code, with "Allow" on the TV) and asks to stay with a name of its own,
 * which "Allow" on the TV keeps; the app starts again. On `/h` the phone connects three times, a
 * room each, since a room lives 30 s here: first its Channels tab reads the TV's source by its name,
 * makes a list and renames a channel, and its Settings tab switches "Larger text" on; then its "Add
 * a source" tab adds an Xtream login (a second panel, the fixture's account with a `+`, an `@`, a
 * space and an "é") and an M3U link (a third panel's `get.php`, kept a playlist), each under a name;
 * each add ends `pin`, not `ok`: the first panel's 18+ group is locked and the TV has no PIN. Last,
 * with the TV on Settings › "Family helpers", the phone connects and the TV removes it: its session
 * ends.
 *
 * The secrets the helper's life carries (the helper's name; the three sources' servers, logins,
 * passwords, links and names; the list's name and the new channel name; "Test News"'s channels and
 * the live groups the lineup reads) are searched (`leaks`: as text, JSON-escaped, percent-encoded,
 * inside base64 runs) in:
 * - every frame through the relay, both ways, as each socket sent and got it: the phone page's
 *   (`/r`'s and `/h`'s) and the TV's (its companion worker's rooms and door, which Playwright
 *   reports on its page), and each socket's address. Each frame one side got is one the other sent,
 *   and the two sides joined the same rooms;
 * - the relay's logs: its own record in `wrangler dev`'s local observability and what wrangler wrote
 *   to its log file during the test;
 * - every row the web app keeps (`RemoteCode`'s typed codes among them) and every request it got;
 * - the phone page's own requests (the front's pages, the relay's room opens and knocks) and the
 *   TV's requests to the relay.
 * None may appear. The controls: the TV asked about the helper by its name, marked it connected and
 * listed it under "Family helpers" by it; its profile keeps the sources, the list and the new name in
 * the clear, so the search would find them; the relay's logs hold the phone's joins of each room and
 * its knocks on the TV's door.
 *
 * The TV's room opens go out with a `cf-connecting-ip` of their own, a /64 of 2001:db8:79e2::/48 per
 * run and locale (::1), and the phone page's opens and knocks from ::3; the front's address is
 * 10.240.x. Its title has "(step 79": it runs in playwright.web.config.ts's `tv-helpers` project.
 */

/** A run's own /64s for the relay's open limit. */
const SEED = Math.floor(Date.now() / 1000) % 120;

/** The mock fixture's accounts the phone's adds use (CLAUDE.md: test credentials live in the fixture only). */
function account(username: string): { username: string; password: string } {
  const found = loadServerFixture().accounts.find((a) => a.username === username);
  if (found === undefined) throw new Error(`the mock fixture has no account ${username}`);
  return { username: found.username, password: found.password };
}
/** The Xtream add's login: a `+`, an `@`, a `/`, a `&`, a `?`, a `#`, a space and an "é" to write down. */
const SPECIAL = account('special+user@lablo.test');
/** The M3U link's login. */
const FOREVER = account('forever');

/** The M3U panel's catalog: one group of its own, "Music Test", one channel (step 79d3's). */
function addedCatalog(): Catalog {
  const base = loadCatalog();
  const news = base.liveCategories.find((c) => c.id === 1)!;
  const clock = base.live.find((c) => c.id === 102)!;
  return { ...base, liveCategories: [{ ...news, id: 7, name: 'Music Test' }], live: [{ ...clock, id: 113, num: 13, name: 'Lablo Music Test', categoryId: 7 }], vodCategories: [], movies: [], seriesCategories: [], series: [] };
}

/** "Test News"'s channels as the TV's list numbers them, and the mock's live groups a helper reads (the locked 18+ one out). */
const NEWS = ['Lablo Test 1 SMPTE', 'Lablo Test 2 Clock', 'Lablo Test FR - Mire', 'Lablo Prueba ES - Carta de ajuste'] as const;
const GROUPS = ['Test News', 'اختبار - أخبار', 'Kids Test | أطفال', 'Sports Test', 'Radio Test'] as const;

let app: MockServer;
let panel: MockServer;
let playlist: MockServer;
/** The TV's own panel, the Xtream add's and the M3U link's, as `127.0.0.1:port`. */
let host: string;
let panelHost: string;
let playlistHost: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  panel = await mock({ now: () => Date.now() });
  panelHost = (await listen(panel)).replace(/^http:\/\//, '');
  playlist = await mock({ now: () => Date.now(), catalog: addedCatalog(), scenario: playlistOnly() });
  playlistHost = (await listen(playlist)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await Promise.all([app.close(), panel.close(), playlist.close()]);
});

let fronts = 0;

async function withFront(run: (front: ApiFront) => Promise<void>): Promise<void> {
  fronts += 1;
  const front = await startApiFront({ upstream: `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`, address: `10.240.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

/** The TV's room opens go to the relay with `address` as Cloudflare's caller. */
async function routeRooms(page: Page, address: string): Promise<() => number> {
  let opened = 0;
  await page.route(`${REMOTE_RELAY_ORIGIN}/v1/rooms`, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    opened += 1;
    return route.continue({ headers: { ...request.headers(), 'cf-connecting-ip': address } });
  });
  return () => opened;
}

/** The phone page's room opens and knocks (`/h`'s) go to the relay with `address` as Cloudflare's caller; counts the knocks. */
async function routeHelperPage(phone: Page, address: string): Promise<() => number> {
  let knocked = 0;
  await phone.route(`${REMOTE_RELAY_ORIGIN}/v1/**`, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    if (/^\/v1\/doors\/[A-Za-z0-9_-]+\/knock$/.test(new URL(request.url()).pathname)) knocked += 1;
    return route.continue({ headers: { ...request.headers(), 'cf-connecting-ip': address } });
  });
  return () => knocked;
}

/** The room in a relay socket's address (`/v1/rooms/<room>/<seat>?key=`), or null for a door's. */
function roomOf(url: string): string | null {
  return /^wss?:\/\/[^/]+\/v1\/rooms\/([A-Za-z0-9_-]+)\/(tv|phone)\?key=[A-Za-z0-9_-]{22}$/.exec(url)?.[1] ?? null;
}

for (const { locale, tag, via, n } of [
  { locale: 'en-US', tag: 'en', via: 'qr', n: 1 },
  { locale: 'ar-SA', tag: 'ar', via: 'code', n: 2 },
] as const) {
  test(`a helper's whole life (step 79e2): kept from /r, then /h's lineup edits, Larger text, an Xtream and an M3U add, and its removal; nothing of it in the relay's frames or logs, or the web app's rows and requests, in the clear (${locale})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const block = (0x100 * n + SEED).toString(16);
    const opened = await routeRooms(page, `2001:db8:79e2:${block}::1`);
    const wire: Wire = { urls: [], frames: [] };
    record(page, 'tv', wire);
    const tvAsked: { method: string; url: string; body: string; headers: string }[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(`${REMOTE_RELAY_ORIGIN}/`)) tvAsked.push({ method: request.method(), url: request.url(), body: request.postData() ?? '', headers: JSON.stringify(request.headers()) });
    });
    const secret =
      tag === 'ar'
        ? { name: 'هاتف سلمى الخفي', source: 'خادم السطح الخفي', xtream: 'لوحة القبو الخفية', m3u: 'قائمة المخزن الخفية', list: 'قائمة الليل الخفية', renamed: 'قناة الهاتف الخفية' }
        : { name: "Salma's hidden phone", source: 'Attic hidden server', xtream: 'Cellar hidden panel', m3u: 'Pantry hidden playlist', list: 'Night hidden list', renamed: 'Hidden Phone Channel' };
    const link = `http://${playlistHost}/get.php?username=${FOREVER.username}&password=${FOREVER.password}&type=m3u_plus`;
    const needles = [
      secret.name,
      host,
      `http://${host}`,
      P,
      `username=${U}&password=${P}`,
      secret.source,
      panelHost,
      `http://${panelHost}`,
      SPECIAL.username,
      SPECIAL.password,
      secret.xtream,
      playlistHost,
      link,
      FOREVER.username,
      FOREVER.password,
      secret.m3u,
      secret.list,
      secret.renamed,
      ...NEWS,
      ...GROUPS,
    ];
    const logFrom = existsSync(REMOTE_RELAY_LOG) ? statSync(REMOTE_RELAY_LOG).size : 0;
    const began = Date.now() - 5_000;
    const marked = [(tag === 'ar' ? AR : ENGLISH)['remote.helperConnected'].replace('{name}', secret.name)];
    const markLines = (): Promise<string[]> => page.getByTestId('helper-mark-line').allTextContents().then((all) => all.map(stripIsolates));

    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await test.step('the TV onboarded with a named source (the panel as an M3U link), then Settings › "Phone remote"', async () => {
        const onboarding = await toSourceTypes(remote, query);
        // A named source: since step 96f2 only the M3U form has a name at first start, so the
        // panel's own M3U link, its login in it.
        await toSourceRow(remote, 'm3u');
        await remote.go('OK', 'form/fields/0');
        await typeInto(remote, onboarding, 'playlist', `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`);
        await remote.go('DOWN', 'form/fields/2');
        await typeInto(remote, onboarding, 'name', secret.source);
        await remote.expectFocus('form/actions/0');
        await settled(await startWatching(remote, onboarding, 20_000));
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
      });
      const screen = page.getByTestId('remote');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
      await expect(screen).toHaveAttribute('data-code', /^[0-9A-HJKMNP-TV-Z]{8}$/, { timeout: 10_000 });
      const qr = (await screen.getAttribute('data-link'))!;
      const first = new URLSearchParams(new URL(qr).hash.slice(1)).get('r')!;
      expect(opened()).toBe(1);

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      const asked: { url: string; body: string }[] = [];
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        record(phone, 'phone', wire);
        phone.on('request', (request) => asked.push({ url: request.url(), body: request.postData() ?? '' }));
        const knocked = await routeHelperPage(phone, `2001:db8:79e2:${block}::3`);
        const view = phone.getByTestId('remote');
        const rows = phone.getByTestId('lineup-row');
        const shelf = (scope: string): Locator => phone.locator(`[data-testid="lineup-shelf"][data-scope="${scope}"]`);
        const names = (): Promise<string[]> => rows.evaluateAll((all) => all.map((row) => row.querySelector('.phone__hit-name')!.textContent ?? ''));
        const status = phone.getByTestId('add-status');
        const send = phone.getByTestId('add-send');
        /** Connect on `/h`: a room of its own, the TV's mark naming this phone. */
        const connect = async (): Promise<number> => {
          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 20_000 });
          await expect.poll(markLines, { timeout: 10_000 }).toEqual(marked);
          return Date.now();
        };
        /** Disconnect, inside the room's 30 s: the list, the mark gone. */
        const disconnect = async (since: number, what: string): Promise<void> => {
          await expect(view).toHaveAttribute('data-view', 'connected');
          console.log(`[79e2 ${tag}] ${what} took ${Date.now() - since} ms of the room's 30 s`);
          await phone.getByTestId('tv-disconnect').click();
          await expect(view).toHaveAttribute('data-view', 'tvs');
          await expect(page.getByTestId('helper-mark')).toHaveCount(0, { timeout: 10_000 });
        };

        await test.step(via === 'qr' ? 'the phone opens the QR; asked with its name, "Allow" on the TV keeps it; the app starts again' : 'the phone types the code and "Allow" lets it in; asked with its name, "Allow" keeps it; the app starts again', async () => {
          if (via === 'qr') {
            await phone.goto(qr);
          } else {
            const code = (await screen.getAttribute('data-code'))!;
            await phone.goto(`${front.origin}/r`);
            await expect(view).toHaveAttribute('data-view', 'code');
            await phone.getByTestId('code').fill(`${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`);
            await phone.getByTestId('code-submit').click();
            await expect(view).toHaveAttribute('data-view', 'pairing', { timeout: 15_000 });
            await expect(screen).toHaveAttribute('data-view', 'allow', { timeout: 10_000 });
            await remote.expectFocus('phone-remote/actions/0');
            await remote.press('OK');
          }
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await phone.getByTestId('helper-open').click();
          await phone.getByTestId('helper-name').fill(secret.name);
          await phone.getByTestId('helper-ask').click();
          await expectShown(page, 'phone-trust');
          // The TV asks by the name the phone typed.
          expect(stripIsolates((await shownAlert(page)).title)).toContain(secret.name);
          await remote.press('OK');
          await expect(phone.getByTestId('helper')).toHaveAttribute('data-step', 'done');
          await expectShown(page, '');
          await phone.getByTestId('helper-tvs').click();
          await expect(view).toHaveAttribute('data-view', 'tvs', { timeout: 10_000 });
          await restartWith(page, {}, `/?${query}`);
          await settled(page.getByTestId('live'));
          await remote.expectFocus('live/channels/0');
        });

        await test.step('/h, a first connect: the Channels tab reads the source by its name, a new list, a channel renamed; Settings, "Larger text" on', async () => {
          const since = await connect();
          await expect(phone.getByTestId('tab-lineup')).toHaveAttribute('aria-selected', 'true');
          await expect(phone.getByTestId('lineup')).toHaveAttribute('data-view', 'home');
          await expect(shelf('sources').locator('.phone__hit-name')).toHaveText([secret.source]);
          await phone.getByTestId('lineup-new').click();
          await phone.getByTestId('lineup-input').fill(secret.list);
          await phone.getByTestId('lineup-save').click();
          await expect(shelf('lists').locator('.phone__hit-name')).toHaveText([secret.list]);
          await shelf('sources').getByTestId('lineup-row').click();
          await expect(phone.getByTestId('lineup')).toHaveAttribute('data-view', 'groups');
          await expect.poll(names).toEqual([...GROUPS]);
          await rows.filter({ hasText: 'Test News' }).click();
          await expect(phone.getByTestId('lineup')).toHaveAttribute('data-view', 'group');
          await expect.poll(names).toEqual([...NEWS]);
          await phone.getByTestId('lineup-edit').nth(1).click();
          await phone.getByTestId('lineup-acts').locator('[data-act="rename"]').click();
          await phone.getByTestId('lineup-input').fill(secret.renamed);
          await phone.getByTestId('lineup-save').click();
          await expect.poll(async () => (await names())[1]).toBe(secret.renamed);
          await expect(phone.getByTestId('lineup-saved')).toHaveText(phoneSay(tag, 'remote.editSaved'));

          await phone.getByTestId('tab-settings').click();
          await expect(page.locator('html')).not.toHaveAttribute('data-large-text', 'on');
          await phone.getByTestId('pref-large-on').click();
          await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
          await expect(phone.getByTestId('pref-large-on')).toHaveAttribute('aria-pressed', 'true');
          await expect(phone.getByTestId('panel-settings')).toHaveAttribute('aria-busy', 'false');
          await expect.poll(() => chips(page), { timeout: 15_000 }).toContain(secret.list);
          await remote.expectFocus('live/channels/0');
          await disconnect(since, 'the lineup and the setting');
        });

        await test.step('a second connect: "Add a source" adds an Xtream login and an M3U link, each under its name; each ends where the PIN is set', async () => {
          const since = await connect();
          await phone.getByTestId('tab-add').click();
          await expect(phone.getByTestId('add-type-xtream')).toHaveAttribute('aria-pressed', 'true');
          await phone.getByTestId('add-server').fill(`http://${panelHost}`);
          await phone.getByTestId('add-username').fill(SPECIAL.username);
          await phone.getByTestId('add-password').fill(SPECIAL.password);
          await phone.getByTestId('add-name').fill(secret.xtream);
          await send.click();
          await expectShown(page, 'helper-add');
          await remote.press('OK');
          // In, with where the PIN is set: the first panel's 18+ group is locked and the TV has no PIN.
          await expect(status).toHaveAttribute('data-end', 'pin', { timeout: 25_000 });
          await expect(status).toHaveText(`${phoneSay(tag, 'helper.add.ok')} ${phoneSay(tag, 'helper.add.pin')}`);
          await phone.getByTestId('add-type-m3u').click();
          await phone.getByTestId('add-playlist').fill(link);
          await phone.getByTestId('add-name').fill(secret.m3u);
          await send.click();
          await expectShown(page, 'helper-add');
          await remote.press('OK');
          await expect(status).toHaveAttribute('data-end', 'adding');
          await expect(status).toHaveAttribute('data-end', 'pin', { timeout: 25_000 });
          // (The rail draws only the chips that fit: with the larger text and the second panel's groups, the link's own is past them.)
          await remote.expectFocus('live/channels/0');
          const kept = await storedProfile(page);
          expect(kept?.sources.map((s) => [s.type, s.name])).toEqual([
            ['xtream', secret.source],
            ['xtream', secret.xtream],
            ['m3u', secret.m3u],
          ]);
          await disconnect(since, 'the two adds');
        });

        await test.step('Settings › "Family helpers" lists the helper by its name; a third connect, and the TV removes it: its session ends', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'helpers');
          await remote.go('OK', 'helpers/rows/0');
          await expect(page.getByTestId('helpers')).toHaveAttribute('data-count', '1');
          await expect(page.getByTestId('helpers-row-0-name')).toHaveText(secret.name);
          await connect();
          await expect(page.getByTestId('helpers-row-0')).toHaveAttribute('data-connected', 'true');
          await remote.go('OK', 'helper-remove/actions/0');
          await remote.press('OK');
          await expect(page.getByTestId('helpers-list')).toHaveCount(0);
          await expect(view).toHaveAttribute('data-view', 'helperEnded', { timeout: 10_000 });
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'over');
          await expect(page.getByTestId('helper-mark')).toHaveCount(0, { timeout: 10_000 });
          expect(knocked()).toBe(3);
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }

      await test.step('the controls: the TV keeps the secrets in the clear; the two sides joined the same rooms; the relay carried each frame as it came', async () => {
        const kept = [secret.source, P, `http://${panelHost}`, SPECIAL.password, secret.xtream, link, secret.m3u, secret.list, secret.renamed];
        await expect.poll(() => storedDoc(page).then((doc) => leaks(doc, kept))).toEqual(kept);
        const rooms = (side: 'tv' | 'phone'): string[] =>
          wire.urls
            .filter((u) => u.side === side)
            .flatMap((u) => roomOf(u.url) ?? [])
            .sort();
        // The QR's room (by the code too: the code names it), then a room for each of the three connects.
        expect(rooms('phone')).toHaveLength(4);
        expect(rooms('phone')).toContain(first);
        expect(rooms('tv')).toEqual(rooms('phone'));
        const others = wire.urls.filter((u) => roomOf(u.url) === null);
        expect(others.length).toBeGreaterThan(0);
        // The TV's other sockets are its door's.
        expect(others.map((u) => u.side)).toEqual(others.map(() => 'tv'));
        for (const { url } of others) expect(url).toMatch(new RegExp(`^${RELAY_WS}/v1/doors/[A-Za-z0-9_-]+\\?key=[A-Za-z0-9_-]+$`));
        // What the TV got, the phone sent, but for one frame: Playwright drops a frame a page sends as it leaves, so `/r`'s
        // bye, as the phone went on to `/h`, may be on the TV's record alone (the search below finds it there). The TV's last
        // frame in the QR's room, then, and no other.
        const tvGotFrames = (): Frame[] => wire.frames.filter((f) => f.side === 'tv' && !f.sent && typeof f.data !== 'string');
        const unrecorded = (): Frame[] => {
          const sent = binary(wire, 'phone', true);
          return tvGotFrames().filter((f) => !sent.includes((f.data as Buffer).toString('base64')));
        };
        await expect.poll(() => tvGotFrames().length - unrecorded().length).toBe(binary(wire, 'phone', true).length);
        const lastInFirst = tvGotFrames()
          .filter((f) => roomOf(f.url) === first)
          .at(-1);
        expect(unrecorded().length).toBeLessThanOrEqual(1);
        expect(unrecorded().filter((f) => f !== lastInFirst)).toEqual([]);
        const [tvSent, phoneSent, phoneGot] = [binary(wire, 'tv', true), binary(wire, 'phone', true), binary(wire, 'phone', false)];
        expect(phoneSent.length).toBeGreaterThan(15);
        expect(phoneGot.length).toBeGreaterThan(15);
        // What the phone got, the TV sent.
        expect(phoneGot.filter((frame) => !tvSent.includes(frame))).toEqual([]);
      });

      await test.step('nothing in the clear: the frames, the relay log, the rows, the requests', async () => {
        for (const { side, url } of wire.urls) expect(leaks(url, needles), `the ${side}'s socket`).toEqual([]);
        for (const { side, sent, data } of wire.frames) expect(leaks(data, needles), `a frame the ${side} ${sent ? 'sent' : 'got'}`).toEqual([]);

        // A socket's line is logged when it ends: the phone's have (its page closed). (The local store can be seconds behind with many rooms open.)
        const phoneRooms = wire.urls.filter((u) => u.side === 'phone').flatMap((u) => roomOf(u.url) ?? []);
        await expect.poll(async () => {
          const now = await relayRecord(began);
          return phoneRooms.filter((room) => !now.includes(`/v1/rooms/${room}/phone?key=`));
        }, { timeout: 30_000 }).toEqual([]);
        const log = await relayRecord(began);
        expect(log).toMatch(/\/v1\/doors\/[A-Za-z0-9_-]+\/knock/);
        expect(leaks(log, needles), "the relay's logs and traces").toEqual([]);
        const file = existsSync(REMOTE_RELAY_LOG) ? readFileSync(REMOTE_RELAY_LOG).subarray(logFrom).toString('utf8') : '';
        expect(leaks(file, needles), "wrangler's log file").toEqual([]);

        const rowsKept = await everyRow();
        expect(rowsKept).toMatch(/^RemoteCode /m);
        expect(leaks(rowsKept, needles), 'the rows').toEqual([]);
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, needles), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, needles), `${request.method} ${request.path}: its body`).toEqual([]);
        }
        expect(front.received.some((r) => r.method === 'POST' && r.path === '/v1/remote')).toBe(true);

        // The phone page asks the front (its pages) and the relay (`/h`'s room opens and knocks), nothing else.
        expect(asked.filter(({ url }) => ![front.origin, REMOTE_RELAY_ORIGIN].includes(new URL(url).origin)).map(({ url }) => url)).toEqual([]);
        expect(asked.filter(({ url }) => url.startsWith(`${REMOTE_RELAY_ORIGIN}/v1/doors/`)).length).toBe(3);
        for (const { url, body } of asked) expect(leaks(`${url}\n${body}`, needles), url).toEqual([]);
        expect(tvAsked.some((r) => r.method === 'POST' && r.url === `${REMOTE_RELAY_ORIGIN}/v1/rooms`)).toBe(true);
        for (const { method, url, body, headers } of tvAsked) expect(leaks(`${method} ${url}\n${headers}\n${body}`, needles), `the TV's ${method} ${url}`).toEqual([]);
      });
    });
    expect(errors).toEqual([]);
  });
}
