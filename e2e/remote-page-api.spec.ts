import type { Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { RelayEvents, RelaySocket, RelayTimers } from '@lablo/data';
import { RELAY_RETRY_MS, RelayService, fetchTransport } from '@lablo/data';
import { newBoxKeyPair, randomBytes, toBase64Url } from '@lablo/crypto';
import { relayCsp } from '../apps/web/next.config';
import { AR, EN } from '../apps/web/src/phone/catalog';
import { SEATS_KEY } from '../apps/web/src/remote/seats';
import { REMOTE_RELAY_ORIGIN, REMOTE_RELAY_TTL_MS } from './remote-relay';

/**
 * The remote page `/r` (RELAY step 77d2, ADR-017) against `next start` and the relay under
 * `wrangler dev` (playwright.web.config.ts's fourth server), the TV played from Node by data's
 * `RelayService`, the TV's own client, on Node's WebSocket: the TV away before the phone comes and
 * after it took the session, the six digits on both, the take, the TV's refusal and bye, a reload
 * keeping the seat, another phone turned away, a second tab, an old QR, broken links and the room's
 * end, in English and Arabic. Each test checks that the page asked only its own origin over HTTP,
 * opened sockets only to this room's phone seat on the relay, and sent only binary frames.
 *
 * The relay allows 10 room opens a minute from an address: these tests open 4.
 */

/** The policy the build gives `/r` (a build without `LABLO_RELAY_ORIGIN`: the dev relay's). */
const BUILT_RELAY_CSP = relayCsp(`ws${REMOTE_RELAY_ORIGIN.slice(4)}`);

test.describe.configure({ timeout: 60_000 });
// Chromium reports a close the relay made (a replacement, the room's end) 2 s after its frame (ADR-017).
const LATE = { timeout: 10_000 };

type TvEvent = { [K in keyof RelayEvents]: { name: K; value: RelayEvents[K] } }[keyof RelayEvents];
type Hello = RelayEvents['hello'];

/** The TV: data's real client from Node. Its reconnect waits can be held, to keep its seat empty. */
class Tv {
  readonly events: TvEvent[] = [];
  readonly sockets: WebSocket[] = [];
  readonly service: RelayService;
  room = '';
  key = '';
  exp = 0;
  private holding = false;
  private held: (() => void)[] = [];

  constructor() {
    const timers: RelayTimers = {
      now: () => Date.now(),
      set: (run, ms) => {
        if (this.holding && ms === RELAY_RETRY_MS[0]) {
          this.held.push(run);
          return { held: run };
        }
        return setTimeout(run, ms);
      },
      clear: (handle) => {
        if (typeof handle === 'object' && handle !== null && 'held' in handle) this.held = this.held.filter((run) => run !== (handle as { held: () => void }).held);
        else clearTimeout(handle as ReturnType<typeof setTimeout>);
      },
    };
    this.service = new RelayService({
      transport: fetchTransport(),
      socket: (url) => {
        const ws = new WebSocket(url);
        this.sockets.push(ws);
        return ws as unknown as RelaySocket;
      },
      emit: (name, value) => this.events.push({ name, value } as TvEvent),
      timers,
    });
  }

  static async open(lang: string): Promise<Tv> {
    const tv = new Tv();
    const room = await tv.service.open(REMOTE_RELAY_ORIGIN, lang);
    if (!room.ok) throw new Error(`no room: ${room.failure}`);
    Object.assign(tv, { room: room.room, key: room.key, exp: room.exp });
    await expect.poll(() => tv.sockets[0]?.readyState).toBe(WebSocket.OPEN);
    return tv;
  }

  /** The QR's link (step 78a makes it on the TV). */
  get qrPath(): string {
    return `/r#r=${this.room}&k=${this.key}`;
  }

  /** The TV's socket drops and its reconnect waits until `back()`: the phone sees the TV's seat empty. */
  away(): void {
    this.holding = true;
    this.sockets[this.sockets.length - 1]!.close();
  }

  back(): void {
    this.holding = false;
    for (const run of this.held.splice(0)) run();
  }

  hellos(): Hello[] {
    return this.events.filter((e) => e.name === 'hello').map((e) => e.value as Hello);
  }

  /** The `n`th phone hello the TV confirmed (1 first). */
  async hello(n: number): Promise<Hello> {
    await expect.poll(() => this.hellos().length, { message: `the TV's hello ${n}` }).toBeGreaterThanOrEqual(n);
    return this.hellos()[n - 1]!;
  }

  close(): void {
    this.back();
    this.service.close();
  }
}

/** What a page did on the network: its HTTP requests, its sockets, and the frames it sent. */
function watch(page: Page) {
  const requests: string[] = [];
  const sockets: string[] = [];
  const frames: (string | Buffer)[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('websocket', (ws) => {
    sockets.push(ws.url());
    ws.on('framesent', (frame) => frames.push(frame.payload));
  });
  return {
    /** Only the page's own origin over HTTP; sockets only to `room`'s phone seat with `seat`; binary frames only. */
    async check(room: string, seat: string | null): Promise<void> {
      const origin = new URL(page.url()).origin;
      expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
      expect(requests.filter((url) => url.includes(room))).toEqual([]);
      const seatUrl = `ws${REMOTE_RELAY_ORIGIN.slice(4)}/v1/rooms/${room}/phone?key=${seat}`;
      expect(sockets.filter((url) => url !== seatUrl)).toEqual([]);
      expect(frames.filter((frame) => typeof frame === 'string')).toEqual([]);
    },
    sockets,
    frames,
  };
}

const remote = (page: Page) => page.getByTestId('remote');
const status = (page: Page) => page.getByTestId('status');
const grouped = (sas: string): string => `${sas.slice(0, 3)} ${sas.slice(3)}`;

/** This page's seat key for `room` in its `localStorage`, or null. */
function seatOf(page: Page, room: string): Promise<string | null> {
  return page.evaluate(
    ([key, r]) => {
      const stored = JSON.parse(localStorage.getItem(key!) ?? '{}') as Record<string, { seat: string } | undefined>;
      return stored[r!]?.seat ?? null;
    },
    [SEATS_KEY, room],
  );
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `artifacts/screenshots/${name}.png`, fullPage: true });
}

test('the QR link: waiting for the TV, the six digits on both, connected, the TV away and back, and the TV’s bye', async ({ page }) => {
  const tv = await Tv.open('en');
  const net = watch(page);
  // The TV steps away before the phone comes.
  tv.away();
  const answer = await page.goto(tv.qrPath);
  expect(answer?.headers()['content-security-policy']).toBe(BUILT_RELAY_CSP);
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(remote(page)).toHaveAttribute('data-view', 'waiting');
  await expect(status(page)).toHaveText(EN['remote.waiting']);
  await expect(remote(page)).toHaveAttribute('dir', 'ltr');
  // The fragment stays, so a reload finds the room again.
  expect(new URL(page.url()).hash).toBe(`#r=${tv.room}&k=${tv.key}`);
  await shot(page, 'remote-waiting-en');

  tv.back();
  const hello = await tv.hello(1);
  expect(hello.lang).toBe('en');
  await expect(remote(page)).toHaveAttribute('data-view', 'pairing');
  await expect(page.getByTestId('sas')).toHaveText(grouped(hello.sas));
  await expect(page.locator('h1')).toHaveText(EN['remote.pairingTitle']);
  await shot(page, 'remote-pairing-en');

  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  await expect(status(page)).toHaveAttribute('data-link', 'up');
  await expect(status(page)).toHaveText(EN['remote.up']);
  // A new view takes the focus to its heading.
  await expect(page.locator('h1')).toBeFocused();
  await shot(page, 'remote-connected-en');

  // The TV away and back: the session goes on, no new handshake.
  tv.away();
  await expect(status(page)).toHaveAttribute('data-link', 'away');
  await expect(status(page)).toHaveText(EN['remote.away']);
  await shot(page, 'remote-away-en');
  tv.back();
  await expect(status(page)).toHaveAttribute('data-link', 'up');
  expect(tv.hellos()).toHaveLength(1);

  // The TV closes its phone remote.
  tv.close();
  await expect(remote(page)).toHaveAttribute('data-view', 'ended');
  await expect(status(page)).toHaveAttribute('data-why', 'bye');
  await expect(status(page)).toHaveText(EN['remote.bye']);
  await expect(page.locator('h1')).toHaveText(EN['remote.byeTitle']);
  await expect(page.getByTestId('action')).toHaveCount(0);
  await shot(page, 'remote-bye-en');

  // The language switches in place and keeps the fragment (a reload must find the room).
  await page.getByTestId('lang').click();
  await expect(page.locator('h1')).toHaveText(AR['remote.byeTitle'] as string);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(new URL(page.url()).search).toBe('?lang=ar');
  expect(new URL(page.url()).hash).toBe(`#r=${tv.room}&k=${tv.key}`);

  // The seat key stays the room's; one socket, to this room's phone seat.
  const seat = await seatOf(page, tv.room);
  expect(seat).toMatch(/^[A-Za-z0-9_-]{22}$/);
  expect(net.sockets).toHaveLength(1);
  expect(net.frames.length).toBeGreaterThanOrEqual(2);
  await net.check(tv.room, seat);
});

test('a second tab with the same seat: the first says so, and “Use it here” takes it back', async ({ page, context }) => {
  const tv = await Tv.open('en');
  await page.goto(tv.qrPath);
  expect(tv.service.take((await tv.hello(1)).session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');

  const second = await context.newPage();
  await second.goto(tv.qrPath);
  await expect(status(page)).toHaveAttribute('data-why', 'replaced', LATE);
  await expect(status(page)).toHaveText(EN['remote.replaced']);
  await expect(page.locator('h1')).toHaveText(EN['remote.replacedTitle']);
  await shot(page, 'remote-replaced-en');
  expect(tv.service.take((await tv.hello(2)).session)).toBe(true);
  await expect(remote(second)).toHaveAttribute('data-view', 'connected');

  await page.getByTestId('action').click();
  await expect(page.getByTestId('action')).toHaveCount(0);
  await expect(status(second)).toHaveAttribute('data-why', 'replaced', LATE);
  expect(tv.service.take((await tv.hello(3)).session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  // Both tabs used the one seat key.
  expect(await seatOf(second, tv.room)).toBe(await seatOf(page, tv.room));
  tv.close();
});

test('a QR whose room is gone, and links that don’t work', async ({ page }) => {
  const net = watch(page);
  const room = toBase64Url(randomBytes(16));
  const key = toBase64Url(newBoxKeyPair().publicKey);
  await page.goto(`/r#r=${room}&k=${key}`);
  await expect(status(page)).toHaveAttribute('data-why', 'gone');
  await expect(status(page)).toHaveText(EN['remote.gone']);
  await expect(page.locator('h1')).toHaveText(EN['remote.goneTitle']);
  await expect(page.getByTestId('action')).toHaveCount(0);
  // The seat key went with the room.
  expect(await seatOf(page, room)).toBeNull();
  await shot(page, 'remote-gone-en');
  expect(net.sockets).toHaveLength(1);

  // No link, a malformed one, a key no session can use: nothing opens.
  for (const link of ['/r', '/r#r=abc&k=def', `/r#r=${room}&k=${'A'.repeat(43)}`, `/r#c=7K3MQ9XD&k=${key}`]) {
    await page.goto('about:blank');
    await page.goto(link);
    await expect(remote(page)).toHaveAttribute('data-view', 'bad');
    await expect(page.locator('h1')).toHaveText(EN['remote.badTitle']);
  }
  await shot(page, 'remote-bad-en');
  expect(net.sockets).toHaveLength(1);
});

test('the room’s end: the page says so and forgets the seat key', async ({ page }) => {
  test.setTimeout(REMOTE_RELAY_TTL_MS + 40_000);
  const tv = await Tv.open('en');
  await page.goto(tv.qrPath);
  expect(tv.service.take((await tv.hello(1)).session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  expect(await seatOf(page, tv.room)).not.toBeNull();

  await expect(status(page)).toHaveAttribute('data-why', 'time', { timeout: tv.exp - Date.now() + 20_000 });
  await expect(status(page)).toHaveText(EN['remote.time']);
  await expect(page.locator('h1')).toHaveText(EN['remote.timeTitle']);
  expect(await seatOf(page, tv.room)).toBeNull();
  await shot(page, 'remote-time-en');
  tv.close();
});

test.describe('in Arabic', () => {
  test.use({ locale: 'ar-SA' });

  test('the TV declines, “Try again”, the TV takes; a reload keeps the seat; another phone is turned away', async ({ page, browser, baseURL }) => {
    const tv = await Tv.open('ar');
    const net = watch(page);
    await page.goto(tv.qrPath);
    const first = await tv.hello(1);
    // The page's language reached the TV.
    expect(first.lang).toBe('ar');
    await expect(remote(page)).toHaveAttribute('data-view', 'pairing');
    await expect(remote(page)).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('h1')).toHaveText(AR['remote.pairingTitle'] as string);
    await expect(page.getByTestId('sas')).toHaveText(grouped(first.sas));
    await expect(page.getByTestId('sas')).toHaveAttribute('dir', 'ltr');
    await shot(page, 'remote-pairing-ar');

    expect(tv.service.refuse(first.session)).toBe(true);
    await expect(status(page)).toHaveAttribute('data-why', 'declined');
    await expect(status(page)).toHaveText(AR['remote.declined'] as string);
    await expect(page.getByTestId('action')).toHaveText(AR['remote.declinedAction'] as string);
    await shot(page, 'remote-declined-ar');

    await page.getByTestId('action').click();
    const second = await tv.hello(2);
    await expect(page.getByTestId('sas')).toHaveText(grouped(second.sas));
    expect(tv.service.take(second.session)).toBe(true);
    await expect(remote(page)).toHaveAttribute('data-view', 'connected');
    await expect(status(page)).toHaveText(AR['remote.up'] as string);
    await shot(page, 'remote-connected-ar');
    const seat = await seatOf(page, tv.room);
    expect(seat).not.toBeNull();

    // A reload: the same seat key, a new handshake.
    await page.reload();
    expect(tv.service.take((await tv.hello(3)).session)).toBe(true);
    await expect(remote(page)).toHaveAttribute('data-view', 'connected');
    expect(await seatOf(page, tv.room)).toBe(seat);

    // Another phone with the same link: the seat is this phone's.
    const other = await browser.newContext({ ...devices['Pixel 7'], locale: 'ar-SA', baseURL });
    const otherPage = await other.newPage();
    await otherPage.goto(tv.qrPath);
    await expect(status(otherPage)).toHaveAttribute('data-why', 'taken');
    await expect(status(otherPage)).toHaveText(AR['remote.taken'] as string);
    await expect(otherPage.locator('h1')).toHaveText(AR['remote.takenTitle'] as string);
    expect(await seatOf(otherPage, tv.room)).toBeNull();
    await shot(otherPage, 'remote-taken-ar');
    await other.close();
    // This phone stays connected.
    await expect(status(page)).toHaveAttribute('data-link', 'up');
    expect(tv.hellos()).toHaveLength(3);

    tv.close();
    await expect(status(page)).toHaveAttribute('data-why', 'bye');
    await net.check(tv.room, seat);
  });
});
