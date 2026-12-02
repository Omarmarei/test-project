import type { Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { ByteTransport, RelayAnswer, RelayEvents, RelayRequest, RelaySocket, RelayTimers } from '@lablo/data';
import { RELAY_RETRY_MS, RelayService, fetchTransport } from '@lablo/data';
import { newBoxKeyPair, randomBytes, toBase64Url } from '@lablo/crypto';
import { RELAY_PING, remoteCodeResponseSchema } from '@lablo/protocol/relay';
import type { RelayAckReason, RelayRow } from '@lablo/protocol/relay-frames';
import { relayCsp } from '../apps/web/next.config';
import { AR, EN } from '../apps/web/src/phone/catalog';
import { SEATS_KEY } from '../apps/web/src/remote/seats';
import { REMOTE_RELAY_ORIGIN, REMOTE_RELAY_TTL_MS } from './remote-relay';
import { misfits } from './text-fit';

/**
 * The remote page `/r` (RELAY step 77d2, ADR-017) against `next start` and the relay under
 * `wrangler dev` (playwright.web.config.ts's fourth server), the TV played from Node by data's
 * `RelayService`, the TV's own client, on Node's WebSocket: the TV away before the phone comes and
 * after it took the session, the six digits on both, the take, the TV's refusal and bye, a reload
 * keeping the seat, another phone turned away, a second tab, an old QR, broken links and the room's
 * end, in English and Arabic. Each test checks that the page asked only its own origin over HTTP,
 * opened sockets only to this room's phone seat on the relay, and sent only binary frames and the
 * heartbeat's pings (step 78b2: at least one on any socket that opened).
 *
 * The pad (step 78b1): once the TV takes the phone, its keys reach the TV (which acks them, or
 * refuses them on demand: the page's line says so until a key is taken); it waits while the TV is
 * away; its text fits at both widths, in both languages, left to right in Arabic too.
 *
 * The box (step 78c): the TV's field (data's `field`) shows over the pad with its label, its text
 * and its kind; what the phone types reaches the TV as `text` bodies for that field, Enter as `done`
 * (`null` on a password's box not typed in); a refused text's line; the field gone disables the box;
 * its text fits at both widths, in both languages. Its rooms open from `2001:db8:78c:<seed>::/64`.
 *
 * The search (step 78d): the second tab's field sends `search` bodies as typed (the TV here answers
 * pages of a made-up list), the line says what was found, "Show more" asks for the next page, a tap
 * sends `play` with the hit's key, and the TV's refusals show a line; its text and layout fit at both
 * widths, in both languages. Its rooms open from `2001:db8:78d:<seed>::/64`.
 *
 * The typed code (step 78a2a): `/r` with no link asks for the code; the test registers one for
 * the TV's room at `POST /v1/remote`, as the TV will (step 78a2b, with its second key), and the
 * phone types it. Its errors, a broken link's way to the field, and the field's text at a Pixel
 * 7's width and a 320 px phone's.
 *
 * The relay allows 10 room opens a minute from an address: these tests open 4 from 127.0.0.1, and
 * the typed code's two go out with a TEST-NET `cf-connecting-ip` of their own (a run's own pair).
 */

/** The typed code's tests' own addresses, for their room opens and their codes: a pair per run, apart from phone-remote-api's 192.0.2.x. */
const SEED = Math.floor(Date.now() / 1000) % 120;
const typedAddress = (n: 0 | 1): string => `198.51.100.${SEED * 2 + n}`;
/** The box's tests' room opens (step 78c): a /64 of their own per run (the three TEST-NET blocks are taken, 2001:db8:78b2:: is the latency test's). */
const BOX_ADDRESS = `2001:db8:78c:${SEED}::1`;
/** The search's tests' room opens (step 78d): a /64 of their own per run. */
const SEARCH_ADDRESS = `2001:db8:78d:${SEED}::1`;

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
  /** The pad's keys the TV heard (step 78b1), and whether it refuses them now. */
  readonly keys: string[] = [];
  /** The box's texts the TV heard (step 78c), answered as the keys are. */
  readonly texts: Array<{ f: number; text: string | null; done: boolean }> = [];
  /** The search's requests the TV heard (step 78d), answered by `searching` and `playing` when set. */
  readonly searches: Array<Extract<RelayRequest, { k: 'search' }>> = [];
  readonly plays: string[] = [];
  searching: ((body: Extract<RelayRequest, { k: 'search' }>) => RelayAnswer) | null = null;
  playing: ((key: string) => RelayAckReason | null) | null = null;
  refusing = false;
  room = '';
  key = '';
  exp = 0;
  private holding = false;
  private held: (() => void)[] = [];

  /** `address`: the room opens' `cf-connecting-ip` (the relay keys its limits on it), else this machine's. */
  constructor(address?: string) {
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
    const fetched = fetchTransport();
    const transport: ByteTransport =
      address === undefined ? fetched : { get: (url, request = {}) => fetched.get(url, { ...request, headers: { ...request.headers, 'cf-connecting-ip': address } }) };
    this.service = new RelayService({
      transport,
      socket: (url) => {
        const ws = new WebSocket(url);
        this.sockets.push(ws);
        return ws as unknown as RelaySocket;
      },
      emit: (name, value) => {
        this.events.push({ name, value } as TvEvent);
        // A key gets its one answer, as the TV's companion gives it (step 78b1): taken, or refused.
        const body = name === 'request' ? (value as RelayEvents['request']).body : null;
        if (body?.k === 'key' || body?.k === 'text') {
          if (body.k === 'key') this.keys.push(body.key);
          else this.texts.push({ f: body.f, text: body.text, done: body.done });
          this.service.answer(this.refusing ? { k: 'ack', re: body.n, why: 'refused' } : { k: 'ack', re: body.n });
        } else if (body?.k === 'search') {
          this.searches.push(body);
          if (this.searching !== null) this.service.answer(this.searching(body));
        } else if (body?.k === 'play') {
          this.plays.push(body.key);
          const why = this.playing === null ? undefined : this.playing(body.key);
          if (why !== undefined) this.service.answer(why === null ? { k: 'ack', re: body.n } : { k: 'ack', re: body.n, why });
        }
      },
      timers,
    });
  }

  static async open(lang: string, address?: string): Promise<Tv> {
    const tv = new Tv(address);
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

  /** A typed code for this room and its key, from our server, as the TV asks for one (step 78a2b). */
  async code(baseURL: string, address: string): Promise<string> {
    const answer = await fetch(`${baseURL}/v1/remote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': address },
      body: JSON.stringify({ room: this.room, tvPk: this.key }),
    });
    expect(answer.status).toBe(201);
    return remoteCodeResponseSchema.parse(await answer.json()).code;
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
    requests,
    /** Only the page's own origin over HTTP; sockets only to `room`'s phone seat with `seat`; binary frames and the heartbeat's pings only, a ping at least once a socket opened. */
    async check(room: string, seat: string | null): Promise<void> {
      const origin = new URL(page.url()).origin;
      expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
      expect(requests.filter((url) => url.includes(room))).toEqual([]);
      const seatUrl = `ws${REMOTE_RELAY_ORIGIN.slice(4)}/v1/rooms/${room}/phone?key=${seat}`;
      expect(sockets.filter((url) => url !== seatUrl)).toEqual([]);
      const texts = frames.filter((frame): frame is string => typeof frame === 'string');
      expect(texts.filter((text) => text !== RELAY_PING)).toEqual([]);
      if (sockets.length > 0) expect(texts.length).toBeGreaterThan(0);
    },
    sockets,
    frames,
  };
}

const remote = (page: Page) => page.getByTestId('remote');
const status = (page: Page) => page.getByTestId('status');
const pad = (page: Page) => page.getByTestId('pad');
const padKey = (page: Page, key: string) => pad(page).locator(`[data-key="${key}"]`);
const keyNote = (page: Page) => page.getByTestId('key-note');
const typeInput = (page: Page) => page.getByTestId('type-input');
const typeLabel = (page: Page) => page.getByTestId('type-label');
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

/** The phone widths the typed code's field is checked at: a Pixel 7's, and a small phone's. */
const WIDTHS = [412, 320] as const;

/** No text out of its box on the page as it shows, at each of `WIDTHS` (then back to the Pixel 7's), with a shot of each. */
async function fits(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page);
    if (list.length > 0) found[`${name}-${width}`] = list;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

const code = (page: Page) => page.getByTestId('code');
const codeError = (page: Page) => page.getByTestId('code-error');

/** Types `text` in the code's field and sends it. */
async function typeCode(page: Page, text: string): Promise<void> {
  await code(page).fill(text);
  await page.getByTestId('code-submit').click();
}

/** The box (step 78c) on a taken phone, in `lang`: no field, the TV's search, a password, a refusal, the field gone. */
async function boxFlow(page: Page, lang: 'en' | 'ar'): Promise<void> {
  const words = lang === 'en' ? EN : AR;
  const tv = await Tv.open(lang, BOX_ADDRESS);
  const net = watch(page);
  await page.goto(tv.qrPath);
  const hello = await tv.hello(1);
  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  // No field on the TV: the box waits, saying where to go.
  await expect(typeInput(page)).toBeDisabled();
  await expect(page.getByTestId('type-hint')).toHaveText(words['remote.typeNone'] as string);
  await expect(typeInput(page)).toHaveAttribute('aria-describedby', 'type-hint');
  const padY = (await page.getByTestId('pad').boundingBox())!.y;
  await expect(typeLabel(page)).toHaveText(words['remote.type'] as string);
  await expect(page.getByTestId('type-done')).toHaveText(words['remote.typeDone'] as string);
  await fits(page, `remote-type-none-${lang}`);

  // The TV's search field: its label, its text; what is typed goes to the TV, Enter as done.
  const label = lang === 'en' ? 'Search' : 'بحث';
  const typed = lang === 'en' ? 'news' : 'أخبار';
  expect(tv.service.field({ f: 1, input: 'text', label, value: typed.slice(0, 2), max: 100 })).toBe(true);
  await expect(typeInput(page)).toBeEnabled();
  await expect(typeInput(page)).toHaveValue(typed.slice(0, 2));
  await expect(typeLabel(page)).toHaveText(label);
  await expect(page.getByTestId('type-hint')).toHaveText('');
  await expect(typeInput(page)).not.toHaveAttribute('aria-describedby');
  // The pad stays where it was when the field came.
  expect((await page.getByTestId('pad').boundingBox())!.y).toBe(padY);
  await expect(typeInput(page)).toHaveAttribute('dir', 'auto');
  await expect(typeInput(page)).toHaveAttribute('type', 'text');
  if (lang === 'en') {
    // A focus by script leaves the caret at the start (a tap puts it where it lands): to the end first.
    await typeInput(page).press('End');
    await typeInput(page).pressSequentially(typed.slice(2), { delay: 30 });
  } else {
    // Playwright types Arabic letters with CDP's insertText, which lands at the start once the box is
    // updated; a phone's keyboard composes. A letter at a time, as the box's whole text.
    for (let i = 3; i <= typed.length; i++) await typeInput(page).fill(typed.slice(0, i));
  }
  await expect.poll(() => tv.texts.at(-1)).toEqual({ f: 1, text: typed, done: false });
  // One text at a time, each the whole text so far, ending with what is in the box.
  for (const text of tv.texts) expect(typed.startsWith(text.text ?? '-')).toBe(true);
  await typeInput(page).press('Enter');
  await expect.poll(() => tv.texts.at(-1)).toEqual({ f: 1, text: typed, done: true });
  await expect(keyNote(page)).toHaveCount(0);
  // The input and "Done" side by side inside the box's form, the input the wider, at both widths.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    const [form, input, done] = await Promise.all([page.getByTestId('type'), typeInput(page), page.getByTestId('type-done')].map((l) => l.boundingBox()));
    for (const part of [input!, done!]) {
      expect(part.x).toBeGreaterThanOrEqual(form!.x - 0.5);
      expect(part.x + part.width).toBeLessThanOrEqual(form!.x + form!.width + 0.5);
    }
    expect(Math.abs(input!.y - done!.y)).toBeLessThan(input!.height);
    expect(input!.width).toBeGreaterThan(done!.width);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `remote-type-${lang}`);

  // A password: the box starts empty, says typing replaces it; Done with nothing typed keeps it.
  expect(tv.service.field({ f: 2, input: 'password', label: lang === 'en' ? 'Password' : 'كلمة المرور', value: '', max: 64 })).toBe(true);
  await expect(typeInput(page)).toHaveAttribute('type', 'password');
  await expect(typeInput(page)).toHaveAttribute('dir', 'ltr');
  await expect(typeInput(page)).toHaveValue('');
  await expect(page.getByTestId('type-hint')).toHaveText(words['remote.typePassword'] as string);
  await page.getByTestId('type-done').click();
  await expect.poll(() => tv.texts.at(-1)).toEqual({ f: 2, text: null, done: true });
  await fits(page, `remote-type-password-${lang}`);

  // A text the TV refuses: the line says so until the TV takes one.
  tv.refusing = true;
  await typeInput(page).fill('x');
  await expect(keyNote(page)).toHaveText(words['remote.typeRefused'] as string);
  await expect(keyNote(page)).toHaveAttribute('data-refused', 'text');
  await fits(page, `remote-type-refused-${lang}`);
  tv.refusing = false;
  await typeInput(page).fill('xy');
  await expect(keyNote(page)).toHaveCount(0);
  expect(tv.texts.at(-1)).toEqual({ f: 2, text: 'xy', done: false });

  // The field gone: the box empties and waits.
  expect(tv.service.field({ f: 3, input: 'none', label: '', value: '', max: 0 })).toBe(true);
  await expect(typeInput(page)).toBeDisabled();
  await expect(typeInput(page)).toHaveValue('');
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

test('the box: the TV’s field, the text typed into it, a password, a refusal (step 78c)', async ({ page }) => {
  await boxFlow(page, 'en');
});

type ItemRow = Extract<RelayRow, { t: 'item' }>;

/** A made-up list the TV's search answers with (step 78d): 120 hits of every kind, the second one's name long, every other one in a group. */
function hitRows(lang: 'en' | 'ar'): ItemRow[] {
  const kinds = ['live', 'movie', 'series'] as const;
  return Array.from({ length: 120 }, (_, i) => {
    const kind = kinds[i % 3]!;
    const name = i === 1 ? (lang === 'en' ? 'Lablo Test with a very long name that wraps over lines '.repeat(4) : 'قناة لابلو التجريبية ذات الاسم الطويل جدًا الذي يلتف على عدة أسطر '.repeat(3)).trim() : lang === 'en' ? `Lablo Test ${i}` : `لابلو تجربة ${i}`;
    const row: ItemRow = { t: 'item', key: `x:src1:${kind}:${i}`, kind, name };
    if (i % 2 === 0) row.group = lang === 'en' ? `News ${i}` : `أخبار ${i}`;
    return row;
  });
}

const tab = (page: Page, id: 'pad' | 'search') => page.getByTestId(`tab-${id}`);
const searchInput = (page: Page) => page.getByTestId('search-input');
const searchLine = (page: Page) => page.getByTestId('search-line');
const searchNote = (page: Page) => page.getByTestId('search-note');
const hits = (page: Page) => page.getByTestId('hit');

/** The search tab (step 78d) on a taken phone, in `lang`: the field, two pages and the last, a tap, the TV's refusals, the layout. */
async function searchFlow(page: Page, lang: 'en' | 'ar'): Promise<void> {
  const words = lang === 'en' ? EN : AR;
  const tv = await Tv.open(lang, SEARCH_ADDRESS);
  const rows = hitRows(lang);
  tv.searching = (body) => ({ k: 'results', re: body.n, total: body.query.trim().length === 1 ? 1234 : rows.length, from: body.from, rows: rows.slice(body.from, body.from + 50) });
  tv.playing = () => null;
  const net = watch(page);
  await page.goto(tv.qrPath);
  const hello = await tv.hello(1);
  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');

  // The pad's tab first; the search's tab shows its field, the hint under it.
  await expect(tab(page, 'pad')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'pad')).toHaveText(words['remote.tabPad'] as string);
  await expect(page.getByTestId('panel-pad')).toBeVisible();
  await tab(page, 'search').click();
  await expect(tab(page, 'search')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'pad')).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByTestId('panel-search')).toHaveAttribute('aria-labelledby', 'tab-search');
  await expect(pad(page)).toHaveCount(0);
  await expect(searchInput(page)).toBeEnabled();
  await expect(searchInput(page)).toHaveAttribute('dir', 'auto');
  await expect(searchLine(page)).toHaveText(words['remote.searchHint'] as string);
  await fits(page, `remote-search-empty-${lang}`);

  // Typed: a search per change, each from the top; the rows of the last, with the count.
  const query = lang === 'en' ? 'lablo' : 'لابلو';
  for (let i = 1; i <= query.length; i++) await searchInput(page).fill(query.slice(0, i));
  await expect.poll(() => tv.searches.at(-1)?.query).toBe(query);
  for (const asked of tv.searches) {
    expect(query.startsWith(asked.query)).toBe(true);
    expect([asked.from, asked.kinds]).toEqual([0, undefined]);
  }
  await expect(searchLine(page)).toHaveAttribute('data-state', 'count');
  await expect(hits(page)).toHaveCount(50);
  await expect(searchLine(page)).toContainText('120');
  const first = hits(page).first();
  await expect(first).toHaveAttribute('data-key', 'x:src1:live:0');
  await expect(first.locator('.phone__hit-name')).toHaveText(rows[0]!.name);
  await expect(first.locator('.phone__hit-meta')).toHaveText(`${words['remote.kind.live'] as string} · ${lang === 'en' ? 'News 0' : 'أخبار 0'}`);
  await expect(hits(page).nth(1).locator('.phone__hit-meta')).toHaveText(words['remote.kind.movie'] as string);

  // The tabs side by side in the card, the field and the hits inside the panel, at both widths.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    const [tabs, padTab, searchTab, panel, input, hit] = await Promise.all(
      [page.getByTestId('tabs'), tab(page, 'pad'), tab(page, 'search'), page.getByTestId('panel-search'), searchInput(page), hits(page).nth(1)].map((l) => l.boundingBox()),
    );
    expect(Math.abs(padTab!.y - searchTab!.y)).toBeLessThan(1);
    for (const part of [padTab!, searchTab!]) {
      expect(part.x).toBeGreaterThanOrEqual(tabs!.x - 0.5);
      expect(part.x + part.width).toBeLessThanOrEqual(tabs!.x + tabs!.width + 0.5);
      expect(part.height).toBeGreaterThanOrEqual(44);
      // Each tab half the row, whatever its words.
      expect(Math.abs(part.width - tabs!.width / 2)).toBeLessThan(2);
    }
    for (const part of [input!, hit!]) {
      expect(part.x).toBeGreaterThanOrEqual(panel!.x - 0.5);
      expect(part.x + part.width).toBeLessThanOrEqual(panel!.x + panel!.width + 0.5);
    }
    // The long name wraps inside its button.
    expect(hit!.height).toBeGreaterThan(60);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `remote-search-${lang}`);

  // "Show more": the next page from the rows on show, twice; then no more.
  await page.getByTestId('search-more').click();
  await expect(hits(page)).toHaveCount(100);
  await page.getByTestId('search-more').click();
  await expect(hits(page)).toHaveCount(120);
  await expect(page.getByTestId('search-more')).toHaveCount(0);
  expect(tv.searches.slice(-2).map((asked) => [asked.query, asked.from])).toEqual([
    [query, 50],
    [query, 100],
  ]);

  // A tap opens the hit on the TV: its key; the TV's refusals say why.
  await hits(page).nth(4).click();
  await expect.poll(() => tv.plays.at(-1)).toBe('x:src1:movie:4');
  await expect(searchNote(page)).toHaveCount(0);
  tv.playing = () => 'locked';
  await hits(page).nth(5).click();
  await expect(searchNote(page)).toHaveText(words['remote.searchLocked'] as string);
  tv.playing = () => 'missing';
  await hits(page).nth(6).click();
  await expect(searchNote(page)).toHaveAttribute('data-note', 'missing');
  await expect(searchNote(page)).toHaveText(words['remote.searchMissing'] as string);
  await fits(page, `remote-search-note-${lang}`);
  tv.playing = () => null;
  await hits(page).nth(7).click();
  await expect(searchNote(page)).toHaveCount(0);

  // More than the TV lists: the best 200 of them all.
  await searchInput(page).fill(lang === 'en' ? 'a' : 'ل');
  await expect(searchLine(page)).toHaveAttribute('data-state', 'best');
  await expect(searchLine(page)).toContainText('200');
  await expect(searchLine(page)).toContainText('1234');
  // A search the TV refuses: the line says so, the rows before stay.
  tv.searching = (body) => ({ k: 'ack', re: body.n, why: 'refused' });
  await searchInput(page).fill(lang === 'en' ? 'ab' : 'لا');
  await expect(searchNote(page)).toHaveText(words['remote.searchRefused'] as string);
  await expect(hits(page)).toHaveCount(50);
  // Blank: no rows, the hint again.
  await searchInput(page).fill(' ');
  await expect(hits(page)).toHaveCount(0);
  await expect(searchLine(page)).toHaveText(words['remote.searchHint'] as string);

  // The TV away: the search waits; the pad's tab is as it was.
  tv.away();
  await expect(searchInput(page)).toBeDisabled();
  tv.back();
  await expect(searchInput(page)).toBeEnabled();
  await tab(page, 'pad').click();
  await expect(pad(page)).toBeVisible();
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

test('the search: typed, paged, a tap, the TV’s refusals (step 78d)', async ({ page }) => {
  await searchFlow(page, 'en');
});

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

  // The pad (step 78b1): its keys reach the TV in order, each named for a screen reader.
  await expect(pad(page)).toHaveAttribute('dir', 'ltr');
  await expect(pad(page)).toHaveAttribute('aria-label', EN['remote.pad']);
  await expect(padKey(page, 'UP')).toHaveAttribute('aria-label', EN['remote.key.UP']);
  await expect(padKey(page, 'CH_UP')).toHaveText(EN['remote.chUp']);
  await expect(padKey(page, 'DIGIT_7')).toHaveText('7');
  for (const key of ['UP', 'OK', 'BACK', 'CH_UP', 'DIGIT_7', 'DIGIT_0', 'RED', 'PLAY_PAUSE']) await padKey(page, key).click();
  await expect.poll(() => tv.keys).toEqual(['UP', 'OK', 'BACK', 'CH_UP', 'DIGIT_7', 'DIGIT_0', 'RED', 'PLAY_PAUSE']);
  await expect(keyNote(page)).toHaveCount(0);
  await fits(page, 'remote-pad-en');
  // A key the TV refuses: the line says so until the TV takes one.
  tv.refusing = true;
  await padKey(page, 'DOWN').click();
  await expect(keyNote(page)).toHaveText(EN['remote.keyRefused']);
  await fits(page, 'remote-pad-refused-en');
  tv.refusing = false;
  await padKey(page, 'DOWN').click();
  await expect(keyNote(page)).toHaveCount(0);
  expect(tv.keys.slice(-2)).toEqual(['DOWN', 'DOWN']);

  // The TV away and back: the session goes on, no new handshake; the pad waits meanwhile.
  tv.away();
  await expect(status(page)).toHaveAttribute('data-link', 'away');
  await expect(status(page)).toHaveText(EN['remote.away']);
  await expect(padKey(page, 'OK')).toBeDisabled();
  await shot(page, 'remote-away-en');
  tv.back();
  await expect(status(page)).toHaveAttribute('data-link', 'up');
  await expect(padKey(page, 'OK')).toBeEnabled();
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

  // A malformed link, a key no session can use: nothing opens (no link at all is the typed code's field, step 78a2a).
  for (const link of ['/r#r=abc&k=def', `/r#r=${room}&k=${'A'.repeat(43)}`, `/r#c=7K3MQ9XD&k=${key}`]) {
    await page.goto('about:blank');
    await page.goto(link);
    await expect(remote(page)).toHaveAttribute('data-view', 'bad');
    await expect(page.locator('h1')).toHaveText(EN['remote.badTitle']);
  }
  await shot(page, 'remote-bad-en');
  expect(net.sockets).toHaveLength(1);
});

test('the typed code: the field, its errors, a broken link’s way to it, and a code that opens the room', async ({ page, baseURL }) => {
  const address = typedAddress(0);
  const tv = await Tv.open('en', address);
  const typed = await tv.code(baseURL!, address);
  // A code no TV shows (a code is 40 random bits).
  const unknown = typed === 'ZZZZZZZZ' ? 'YYYYYYYY' : 'ZZZZZZZZ';
  const net = watch(page);
  const answer = await page.goto('/r');
  expect(answer?.headers()['content-security-policy']).toBe(BUILT_RELAY_CSP);
  await expect(remote(page)).toHaveAttribute('data-view', 'code');
  await expect(page.locator('h1')).toHaveText(EN['remote.codeTitle']);
  await expect(page.getByTestId('code-submit')).toHaveText(EN['remote.codeContinue']);
  await fits(page, 'remote-code-en');

  // What can't be a code is refused on the phone; no request goes.
  await typeCode(page, '7K3M');
  await expect(codeError(page)).toHaveAttribute('data-error', 'format');
  await expect(codeError(page)).toContainText('7K3M Q9XD');
  await expect(code(page)).toHaveAttribute('aria-invalid', 'true');
  expect(net.requests.filter((url) => url.includes('/v1/remote/'))).toEqual([]);
  await typeCode(page, `${unknown.slice(0, 4).toLowerCase()}-${unknown.slice(4).toLowerCase()}`);
  await expect(codeError(page)).toHaveAttribute('data-error', 'unknown');
  await expect(codeError(page)).toHaveText(EN['code.unknown']);
  await fits(page, 'remote-code-unknown-en');
  // Too many tries (the server's 429, routed here: the limit itself is the server's tests').
  await page.route('**/v1/remote/*', (route) => route.fulfill({ status: 429, headers: { 'retry-after': '120' }, json: { error: 'rate_limited' } }), { times: 1 });
  await typeCode(page, typed);
  await expect(codeError(page)).toHaveAttribute('data-error', 'limited');
  await expect(codeError(page)).toHaveText('Too many tries. Try again in 2 minutes.');
  // Typing again clears the error.
  await code(page).fill('');
  await expect(codeError(page)).toHaveCount(0);

  // The TV's code, typed in lower case with a space: the room opens as a QR's link would.
  await typeCode(page, `${typed.slice(0, 4).toLowerCase()} ${typed.slice(4).toLowerCase()}`);
  await expect(remote(page)).toHaveAttribute('data-view', 'pairing');
  expect(new URL(page.url()).hash).toBe(`#r=${tv.room}&k=${tv.key}`);
  const hello = await tv.hello(1);
  await expect(page.getByTestId('sas')).toHaveText(grouped(hello.sas));
  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  const seat = await seatOf(page, tv.room);
  expect(seat).not.toBeNull();
  // The code went to our server as a path (the routed 429 too, as the page sent it); the room came back in the answer only.
  expect(net.requests.filter((url) => url.includes('/v1/remote/')).map((url) => new URL(url).pathname)).toEqual([`/v1/remote/${unknown}`, `/v1/remote/${typed}`, `/v1/remote/${typed}`]);
  expect(net.sockets).toHaveLength(1);
  await net.check(tv.room, seat);
  tv.close();
  await expect(status(page)).toHaveAttribute('data-why', 'bye');

  // A broken link offers the field, and takes the fragment out of the address bar.
  await page.goto('about:blank');
  await page.goto('/r#r=abc&k=def');
  await expect(remote(page)).toHaveAttribute('data-view', 'bad');
  await expect(page.getByTestId('action')).toHaveText(EN['remote.badAction']);
  await page.getByTestId('action').click();
  await expect(remote(page)).toHaveAttribute('data-view', 'code');
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.locator('h1')).toBeFocused();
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

  test('the search, in Arabic (step 78d)', async ({ page }) => {
    await searchFlow(page, 'ar');
  });

  test('the box, in Arabic (step 78c)', async ({ page }) => {
    await boxFlow(page, 'ar');
  });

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
    // The pad in Arabic (step 78b1): laid out left to right, as the remote; its words in Arabic; its arrows physical.
    await expect(pad(page)).toHaveAttribute('dir', 'ltr');
    await expect(padKey(page, 'BACK')).toHaveText(AR['remote.key.BACK'] as string);
    await expect(padKey(page, 'LEFT')).toHaveAttribute('aria-label', AR['remote.key.LEFT'] as string);
    await expect(padKey(page, 'CH_DOWN')).toHaveText(AR['remote.chDown'] as string);
    const left = await padKey(page, 'LEFT').boundingBox();
    const right = await padKey(page, 'RIGHT').boundingBox();
    expect(left!.x).toBeLessThan(right!.x);
    await padKey(page, 'RIGHT').click();
    await expect.poll(() => tv.keys).toEqual(['RIGHT']);
    await fits(page, 'remote-pad-ar');
    tv.refusing = true;
    await padKey(page, 'OK').click();
    await expect(keyNote(page)).toHaveText(AR['remote.keyRefused'] as string);
    await fits(page, 'remote-pad-refused-ar');
    tv.refusing = false;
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

  test('the typed code in Arabic: the field and its error, then the room', async ({ page, baseURL }) => {
    const address = typedAddress(1);
    const tv = await Tv.open('ar', address);
    const typed = await tv.code(baseURL!, address);
    await page.goto('/r');
    await expect(remote(page)).toHaveAttribute('data-view', 'code');
    await expect(remote(page)).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('h1')).toHaveText(AR['remote.codeTitle'] as string);
    await expect(code(page)).toHaveAttribute('dir', 'ltr');
    await fits(page, 'remote-code-ar');
    await typeCode(page, '7K3');
    await expect(codeError(page)).toHaveAttribute('data-error', 'format');
    await fits(page, 'remote-code-format-ar');

    await typeCode(page, typed);
    const hello = await tv.hello(1);
    expect(hello.lang).toBe('ar');
    await expect(page.getByTestId('sas')).toHaveText(grouped(hello.sas));
    await expect(page.locator('h1')).toHaveText(AR['remote.pairingTitle'] as string);
    expect(tv.service.take(hello.session)).toBe(true);
    await expect(status(page)).toHaveText(AR['remote.up'] as string);
    tv.close();
    await expect(status(page)).toHaveAttribute('data-why', 'bye');
  });
});
