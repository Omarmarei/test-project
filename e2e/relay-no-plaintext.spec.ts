import { existsSync, readFileSync, statSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { t as phoneSay } from '../apps/web/src/phone/catalog';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { leaks } from './no-plaintext';
import { settled, startWatching, toSourceTypes, trackErrors, typeInto } from './onboard';
import { RemoteDriver } from './remote-driver';
import { REMOTE_RELAY_LOG, REMOTE_RELAY_ORIGIN } from './remote-relay';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { everyRow } from './web-rows';

/**
 * RELAY step 78i, "no plaintext" for the phone remote (ADR-017, "What the relay never sees"): the TV's
 * dev app with a named Xtream source, the real relay (`wrangler dev`, rooms of 30 s), the real phone
 * page `/r` (`next start`, through the test front) and the mock provider. One whole session per
 * language: the phone pairs (English by the QR; Arabic by the typed code, with "Allow" on the TV),
 * its pad takes the TV to its search field and its box types a text there, its search finds the
 * TV's channels and a hit's tap plays one, its Channels tab reads the TV's source, makes a
 * favourites list and renames a channel; then the phone leaves (its bye).
 *
 * The secrets the session carries (the source's server, login, links and name, the typed text, the
 * query, the channels' and groups' names, the list's name, the new channel name) are searched
 * (`leaks`: as text, JSON-escaped, percent-encoded, inside base64 runs) in:
 * - every frame through the relay, both ways, as each socket sent and got it: the phone page's and
 *   the TV's companion worker's (a dedicated worker's socket, which Playwright reports on its page),
 *   and each socket's address. The relay forwards a frame as it came, so each frame one side got is
 *   one the other sent: the test checks that too, so the two recordings are the relay's own view;
 * - the relay's logs: its own record in `wrangler dev`'s local observability (each request's line,
 *   each socket event and anything the worker logs, and its traces), and what wrangler wrote to its
 *   log file during the test;
 * - every row the web app keeps (`RemoteCode`'s typed codes among them) and every request it got
 *   (the TV's and the phone page's, through the front);
 * - the phone page's own requests (only to the front).
 * None may appear. The controls: the phone page shows the TV's names, the TV's field shows the
 * typed text, and the TV's profile keeps the source, the list and the new name in the clear, so the
 * search would find them; the relay's logs hold the phone's join of this session's room.
 *
 * The TV's room opens go out with a `cf-connecting-ip` of their own, a /64 of 2001:db8:78a9::/48 per
 * run (the other specs' are taken), and the front's address is 10.244.x.
 */

/** A run's own /64s for the relay's open limit. */
const SEED = Math.floor(Date.now() / 1000) % 120;
/** The relay's sockets, as both pages open them. */
const RELAY_WS = REMOTE_RELAY_ORIGIN.replace(/^http/, 'ws');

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

async function withFront(run: (front: ApiFront) => Promise<void>): Promise<void> {
  fronts += 1;
  const front = await startApiFront({ upstream: `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`, address: `10.244.${test.info().workerIndex % 250}.${fronts % 250}` });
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

type Side = 'tv' | 'phone';
interface Frame {
  readonly side: Side;
  readonly sent: boolean;
  readonly data: string | Buffer;
}
/** What the relay saw: each socket's address and every frame, from both ends. */
interface Wire {
  readonly urls: { side: Side; url: string }[];
  readonly frames: Frame[];
}

/** Records `page`'s relay sockets (a dedicated worker's included) and their frames both ways. */
function record(page: Page, side: Side, wire: Wire): void {
  page.on('websocket', (ws) => {
    if (!ws.url().startsWith(`${RELAY_WS}/`)) return;
    wire.urls.push({ side, url: ws.url() });
    ws.on('framesent', (frame) => wire.frames.push({ side, sent: true, data: frame.payload }));
    ws.on('framereceived', (frame) => wire.frames.push({ side, sent: false, data: frame.payload }));
  });
}

/** The binary frames `side` sent or got, as base64 (each a sealed frame or a handshake's). */
function binary(wire: Wire, side: Side, sent: boolean): string[] {
  return wire.frames.filter((f) => f.side === side && f.sent === sent && typeof f.data !== 'string').map((f) => (f.data as Buffer).toString('base64'));
}

/**
 * The relay's own record in `wrangler dev`'s local observability (on by default in wrangler 4): its
 * logs (each request's line, each socket event, anything the worker writes to the console) and its
 * traces' spans since `since`, as JSON (the store outlives a run). Cloudflare keeps none in production
 * (observability off in wrangler.json).
 */
async function relayRecord(since: number): Promise<string> {
  const query = async (sql: string): Promise<string> => {
    const answer = await fetch(`${REMOTE_RELAY_ORIGIN}/cdn-cgi/local/explorer/api/local/observability/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sql }),
    });
    expect(answer.status).toBe(200);
    return answer.text();
  };
  return `${await query(`SELECT * FROM logs WHERE ts_ms >= ${since} ORDER BY ts_ms`)}
${await query(`SELECT * FROM spans WHERE start_ms >= ${since} ORDER BY start_ms`)}`;
}

/** The TV's whole profile, as IndexedDB keeps it. */
function storedDoc(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            resolve(JSON.stringify((req.result as { doc?: unknown } | undefined)?.doc ?? null));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** "Test News"'s channels as the TV's list numbers them, and the mock's live groups. */
const NEWS = ['Lablo Test 1 SMPTE', 'Lablo Test 2 Clock', 'Lablo Test FR - Mire', 'Lablo Prueba ES - Carta de ajuste'] as const;
const GROUPS = ['Test News', 'اختبار - أخبار', 'Kids Test | أطفال', 'Sports Test', 'Radio Test'] as const;
const QUERY = 'lablo test';

for (const { locale, tag, via } of [
  { locale: 'en-US', tag: 'en', via: 'qr' },
  { locale: 'ar-SA', tag: 'ar', via: 'code' },
] as const) {
  test(`a whole phone session (${via === 'qr' ? 'by the QR' : 'by the typed code'}): pad, typing, search, a tap, the lineup and two edits; nothing of it in the relay's frames or logs, or the web app's rows and requests, in the clear (${locale})`, async ({ page, browser }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const opened = await routeRooms(page, `2001:db8:78a9:${((tag === 'ar' ? 0x100 : 0) + SEED).toString(16)}::1`);
    const wire: Wire = { urls: [], frames: [] };
    record(page, 'tv', wire);
    const secret =
      tag === 'ar'
        ? { source: 'خادم السطح الخفي', typed: 'كلمات الهاتف الخفية', list: 'قائمة الليل الخفية', renamed: 'قناة الهاتف الخفية' }
        : { source: 'Attic hidden server', typed: 'Hidden phone words', list: 'Night hidden list', renamed: 'Hidden Phone Channel' };
    const needles = [host, `http://${host}`, P, `username=${U}&password=${P}`, secret.source, secret.typed, secret.list, secret.renamed, QUERY, ...NEWS, ...GROUPS];
    const logFrom = existsSync(REMOTE_RELAY_LOG) ? statSync(REMOTE_RELAY_LOG).size : 0;
    const began = Date.now() - 5_000;

    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await test.step('the TV onboarded with a named Xtream source, then Settings › "Phone remote"', async () => {
        const onboarding = await toSourceTypes(remote, query);
        await remote.go('OK', 'form/fields/0');
        await typeInto(remote, onboarding, 'server', host);
        await typeInto(remote, onboarding, 'username', U);
        await typeInto(remote, onboarding, 'password', P);
        await remote.go('DOWN', 'form/fields/4');
        await typeInto(remote, onboarding, 'name', secret.source);
        await remote.expectFocus('form/actions/0');
        await settled(await startWatching(remote, onboarding, 20_000));
        await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
      });
      const screen = page.getByTestId('remote');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
      await expect(screen).toHaveAttribute('data-code', /^[0-9A-HJKMNP-TV-Z]{8}$/, { timeout: 10_000 });
      const link = (await screen.getAttribute('data-link'))!;
      const room = new URLSearchParams(new URL(link).hash.slice(1)).get('r')!;
      expect(opened()).toBe(1);
      const start = Date.now();

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      const asked: { url: string; body: string }[] = [];
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        record(phone, 'phone', wire);
        phone.on('request', (request) => asked.push({ url: request.url(), body: request.postData() ?? '' }));
        const view = phone.getByTestId('remote');
        const tap = (key: string): Promise<void> => phone.getByTestId('pad').locator(`[data-key="${key}"]`).click();
        const tab = (id: 'pad' | 'search' | 'lineup'): Promise<void> => phone.getByTestId(`tab-${id}`).click();
        const rows = phone.getByTestId('lineup-row');
        const shelf = (scope: string): Locator => phone.locator(`[data-testid="lineup-shelf"][data-scope="${scope}"]`);
        const names = (): Promise<string[]> => rows.evaluateAll((buttons) => buttons.map((button) => button.querySelector('.phone__hit-name')!.textContent ?? ''));

        await test.step(via === 'qr' ? 'the phone opens the QR and is let in' : 'the phone types the code, and "Allow" on the TV lets it in', async () => {
          if (via === 'qr') {
            await phone.goto(link);
          } else {
            const code = (await screen.getAttribute('data-code'))!;
            await phone.goto(`${front.origin}/r`);
            await expect(view).toHaveAttribute('data-view', 'code');
            await phone.getByTestId('code').fill(`${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`);
            await phone.getByTestId('code-submit').click();
            await expect(view).toHaveAttribute('data-view', 'pairing', { timeout: 15_000 });
            await expect(screen).toHaveAttribute('data-view', 'allow', { timeout: 10_000 });
            await expect(page.getByTestId('remote-sas')).toHaveText((await phone.getByTestId('sas').textContent())!);
            await remote.expectFocus('phone-remote/actions/0');
            await remote.press('OK');
          }
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        });

        await test.step("the pad takes the TV to its search field; the phone's box types there", async () => {
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tap('BACK');
          await remote.expectFocus('live/header/5');
          await tap(tag === 'ar' ? 'RIGHT' : 'LEFT');
          await remote.expectFocus('live/header/4');
          await tap('OK');
          await remote.expectFocus('search/field/0');
          const box = phone.getByTestId('type-input');
          await expect(box).toBeEnabled();
          await box.fill(secret.typed);
          await expect(page.getByTestId('search-field').locator('input')).toHaveValue(secret.typed);
        });

        await test.step("the phone's search lists the TV's channels; a hit's tap plays it on the TV", async () => {
          await tab('search');
          await phone.getByTestId('search-input').fill(QUERY);
          const hits = phone.getByTestId('hit');
          await expect(hits).toHaveCount(10);
          await expect(hits.nth(2).locator('.phone__hit-name')).toHaveText(NEWS[2]);
          await hits.nth(2).click();
          await expect(page.getByTestId('player-name')).toHaveText(NEWS[2]);
        });

        await test.step('the Channels tab: the source by its name, a new list, the groups, a channel renamed', async () => {
          await tab('lineup');
          await expect(shelf('sources').getByTestId('lineup-row')).toHaveCount(1);
          await expect(shelf('sources').locator('.phone__hit-name')).toHaveText(secret.source);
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
          // The session went on inside the room's 30 s: the phone is still connected.
          await expect(view).toHaveAttribute('data-view', 'connected');
          console.log(`[78i ${tag}] the session took ${Date.now() - start} ms of the room's 30 s`);
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        // The phone leaves: its bye.
        await context.close();
      }

      await test.step('the controls: the TV keeps the secrets in the clear, and the relay carried the session', async () => {
        await expect.poll(() => storedDoc(page).then((doc) => leaks(doc, [secret.source, P, secret.list, secret.renamed]))).toEqual([secret.source, P, secret.list, secret.renamed]);
        expect(wire.urls.map((u) => u.side).sort()).toEqual(['phone', 'tv']);
        expect(wire.urls.find((u) => u.side === 'tv')!.url).toMatch(new RegExp(`^${RELAY_WS}/v1/rooms/${room}/tv\\?key=[A-Za-z0-9_-]{22}$`));
        expect(wire.urls.find((u) => u.side === 'phone')!.url).toMatch(new RegExp(`^${RELAY_WS}/v1/rooms/${room}/phone\\?key=[A-Za-z0-9_-]{22}$`));
        // The open, the hello, the keys, the text, the search's page, the play, the lineup's reads and the edits; the answers back. The TV
        // got each frame the phone sent (its bye too, if it went before the page closed).
        await expect.poll(() => binary(wire, 'tv', false).length).toBe(binary(wire, 'phone', true).length);
        const [tvSent, tvGot, phoneSent, phoneGot] = [binary(wire, 'tv', true), binary(wire, 'tv', false), binary(wire, 'phone', true), binary(wire, 'phone', false)];
        expect(phoneSent.length).toBeGreaterThan(15);
        expect(phoneGot.length).toBeGreaterThan(15);
        // The relay forwards each frame as it came: what one side got, the other sent.
        expect(phoneGot.filter((frame) => !tvSent.includes(frame))).toEqual([]);
        expect(tvGot.filter((frame) => !phoneSent.includes(frame))).toEqual([]);
      });

      await test.step('nothing in the clear: the frames, the relay log, the rows, the requests', async () => {
        for (const { side, url } of wire.urls) expect(leaks(url, needles), `the ${side}'s socket`).toEqual([]);
        for (const { side, sent, data } of wire.frames) expect(leaks(data, needles), `a frame the ${side} ${sent ? 'sent' : 'got'}`).toEqual([]);

        // A socket's line is logged when it ends: the phone's has (its page closed), the TV's is still open.
        await expect.poll(() => relayRecord(began)).toContain(`/v1/rooms/${room}/phone?key=`);
        const record = await relayRecord(began);
        expect(leaks(record, needles), "the relay's logs and traces").toEqual([]);
        const log = existsSync(REMOTE_RELAY_LOG) ? readFileSync(REMOTE_RELAY_LOG).subarray(logFrom).toString('utf8') : '';
        expect(leaks(log, needles), "wrangler's log file").toEqual([]);

        const kept = await everyRow();
        expect(kept).toMatch(/^RemoteCode /m);
        expect(leaks(kept, needles), 'the rows').toEqual([]);
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, needles), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, needles), `${request.method} ${request.path}: its body`).toEqual([]);
        }
        expect(front.received.some((r) => r.method === 'POST' && r.path === '/v1/remote')).toBe(true);

        expect(asked.length).toBeGreaterThan(0);
        expect(asked.filter(({ url }) => new URL(url).origin !== front.origin).map(({ url }) => url)).toEqual([]);
        for (const { url, body } of asked) expect(leaks(`${url}\n${body}`, needles), url).toEqual([]);
      });
    });
    expect(errors).toEqual([]);
  });
}
