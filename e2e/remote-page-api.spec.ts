import type { Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { ByteTransport, RelayAnswer, RelayEvents, RelayRequest, RelaySocket, RelayTimers, RelayTrustRequest } from '@lablo/data';
import { RELAY_RETRY_MS, RelayService, fetchTransport, openDatabase } from '@lablo/data';
import { freshFactory } from '../packages/data/src/test-support';
import { newBoxKeyPair, randomBytes, relayDoorKey, relayDoorName, toBase64Url } from '@lablo/crypto';
import { RELAY_PING, remoteCodeResponseSchema } from '@lablo/protocol/relay';
import type { RelayAckReason, RelayEdit, RelayRow } from '@lablo/protocol/relay-frames';
import { relayCsp } from '../apps/web/next.config';
import type { MessageKey } from '../apps/web/src/phone/catalog';
import { AR, CATALOGS, EN, t as translate } from '../apps/web/src/phone/catalog';
import type { Lang } from '../apps/web/src/phone/lang';
import { LANG_NAMES, otherLangs } from '../apps/web/src/phone/lang';
import { SEATS_KEY } from '../apps/web/src/remote/seats';
import { socketAt } from './helper-phone';
import { keptTvs } from './phone-helpers';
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
 * away; its text fits at both widths, in both languages, left to right in Arabic too. A held arrow
 * repeats (step 78h2): DOWN held 1.2 s reaches the TV several times, never faster than 400 ms then
 * one per 150 ms, and not after the release; a held OK once; a long press opens no menu; the link
 * down, the page hidden, the pointer off the key or the browser's cancel ends a hold, though the
 * pointer stays down; a keyboard's Enter after a hold with no click is one key.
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
 * The lineup (step 78e2): the third tab reads home (the TV here answers made-up lists and sources),
 * a source's groups with their counts and marks, a group's channels with their numbers and marks in
 * pages of 100 ("Show more" until a page is empty), a list's channels and an empty list; a channel's
 * tap sends `play`, the TV's refusals show a line, a refused read offers "Try again", Back goes up a
 * view, and the tab keeps its view across tabs; its text and layout fit at both widths, in both
 * languages. Its rooms open from `2001:db8:78e:<seed>::/64`.
 *
 * The edits (step 78f2a, from `2001:db8:78f:<seed>::/64`): a source's groups and a group's channels
 * changed from their Edit. The favourites lists' (step 78f2b, from `2001:db8:78f:<0x100 + seed>::/64`):
 * home's lists renamed, moved, deleted after a question and made new; a list's channels moved and
 * taken out; a group's channel added to a list from the picker, or to a new one. The TV here makes
 * each edit on its made-up lineup as data would.
 *
 * "Keep this phone as a helper" (step 79a3, from `2001:db8:79a3:<seed>::/64` in English and
 * `2001:db8:79a3:<0x80 + seed>::/64` in Arabic): the button under the tabs opens the form with the
 * phone's kind as its name; a blank name says so and sends nothing; Cancel goes back. Asked, the page
 * shows the six digits while the TV (here with a database of its own, fake-indexeddb) asks; the TV's
 * `refused`, `busy`, `locked` and `full` each show a line with "Try again"; Allow keeps the TV's helper key in
 * the page's IndexedDB `lablo-helper`, and the TV lists the phone by its name. A browser that won't
 * open IndexedDB sends nothing and says so. Each step fits at both widths, in both languages.
 *
 * The typed code (step 78a2a): `/r` with no link asks for the code; the test registers one for
 * the TV's room at `POST /v1/remote`, as the TV will (step 78a2b, with its second key), and the
 * phone types it. Its errors, a broken link's way to the field, and the field's text at a Pixel
 * 7's width and a 320 px phone's.
 *
 * The finish (step 78h1): every button and field on show at least 48 px tall and wide, wherever the
 * text-fit runs; the focus back on a row's Edit once its actions close (Cancel, an edit made, a row
 * gone), on the action a form or question opened from after its Cancel, on "New list" after its form,
 * on the first row "Show more" brought, on the view's heading after "Try again"; "Saved on your TV."
 * read after each edit made; the box's label marked with the TV's language (the TV here speaks the
 * other one).
 *
 * French and Spanish (step 84f2): the tabs' flows (the box, the search, the lineup, the edits), the
 * helper and the typed code's field run in fr-CA and es-US too, at both widths, with the TV's
 * made-up names in the page's language (`NAMES`); the box's TV speaks the other of the two.
 *
 * The relay allows 10 room opens a minute from an address: these tests open 4 from 127.0.0.1, and
 * the typed code's two go out with a TEST-NET `cf-connecting-ip` of their own (a run's own pair).
 */

/** The typed code's tests' own addresses, for their room opens and their codes: a pair per run, apart from phone-remote-api's 192.0.2.x. */
const SEED = Math.floor(Date.now() / 1000) % 120;
const typedAddress = (n: 0 | 1): string => `198.51.100.${SEED * 2 + n}`;
/**
 * A flow's room opens: a /64 of their own per run (the three TEST-NET blocks are taken,
 * 2001:db8:78b2:: is the latency test's), `block` naming the flow's: the box's `78c` (step 78c),
 * the search's `78d` (step 78d), the lineup's `78e` (step 78e2), the edits' `78f` (step 78f2a) and
 * the favourites lists' edits' `78f` 0x100 above them (step 78f2b), the helper's `79a3` (step
 * 79a3, Arabic's 0x80 above English's). French's and Spanish's runs (step 84f2) open 0x1000 and
 * 0x2000 above, apart from English's and Arabic's and from e2e/phone-remote-api.spec.ts's, so no
 * two languages' runs share an address's 10 opens a minute.
 */
function flowAddress(block: string, lang: Lang, offset = 0): string {
  const above = { en: 0, ar: 0, fr: 0x1000, es: 0x2000 }[lang];
  return `2001:db8:${block}:${(above + offset + SEED).toString(16)}::1`;
}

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
  /** The lineup's reads the TV heard (step 78e2), answered by `lining` when set. */
  readonly lineups: Array<Extract<RelayRequest, { k: 'lineup' }>> = [];
  lining: ((body: Extract<RelayRequest, { k: 'lineup' }>) => RelayAnswer) | null = null;
  /** The lineup's edits the TV heard (step 78f2a), answered by `editing` when set (null: made). */
  readonly edits: Array<Extract<RelayRequest, { k: 'edit' }>> = [];
  editing: ((edit: RelayEdit) => RelayAckReason | null) | null = null;
  searching: ((body: Extract<RelayRequest, { k: 'search' }>) => RelayAnswer) | null = null;
  playing: ((key: string) => RelayAckReason | null) | null = null;
  /** The helper asks the TV heard (step 79a3; the service keeps their keys), each left for the test to answer. */
  readonly trusts: RelayTrustRequest[] = [];
  /** The TV's helper key pair (79b's room key), made known so the phone's record can be checked. */
  readonly helperPair = newBoxKeyPair();
  refusing = false;
  room = '';
  key = '';
  exp = 0;
  private holding = false;
  private held: (() => void)[] = [];

  /**
   * `address`: the room opens' and the socket's `cf-connecting-ip` (the relay keys its limits on
   * it), else this machine's. With one, the TV's joins stay off the 60 a minute that 127.0.0.1's
   * browsers share (leg 301: e2e/phone-remote-api.spec.ts's header).
   */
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
    const factory = freshFactory();
    const transport: ByteTransport =
      address === undefined ? fetched : { get: (url, request = {}) => fetched.get(url, { ...request, headers: { ...request.headers, 'cf-connecting-ip': address } }) };
    this.service = new RelayService({
      transport,
      socket: (url) => {
        const ws = address === undefined ? new WebSocket(url) : socketAt(url, address);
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
        } else if (body?.k === 'lineup') {
          this.lineups.push(body);
          if (this.lining !== null) this.service.answer(this.lining(body));
        } else if (body?.k === 'edit') {
          this.edits.push(body);
          const why = this.editing === null ? undefined : this.editing(body.edit);
          if (why !== undefined) this.service.answer(why === null ? { k: 'ack', re: body.n } : { k: 'ack', re: body.n, why });
        } else if (body?.k === 'play') {
          this.plays.push(body.key);
          const why = this.playing === null ? undefined : this.playing(body.key);
          if (why !== undefined) this.service.answer(why === null ? { k: 'ack', re: body.n } : { k: 'ack', re: body.n, why });
        } else if (body?.k === 'trust') this.trusts.push(body);
      },
      timers,
      // The helpers record (step 79a3): a database of this TV's own.
      openDb: () => openDatabase(factory),
      helperKeyPair: () => this.helperPair,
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

/**
 * The remote's controls in the site's look (step 89g2, the artboard `A-Remote.dc.html`), at 412 and
 * 320 px: the tabs one pill track, the chosen tab a light pill; "Done" in the soft accent; the keys
 * pills; the arrows 64 px round keys on a 248 px round disc, OK 84 px in the accent with its glow,
 * in the disc's middle; the colour keys in the remote's colours; the glow behind the pad, never
 * wider than the page.
 */
async function padLooks(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: size.height });
    const look = await page.evaluate(() => {
      const of = (selector: string): HTMLElement => document.querySelector<HTMLElement>(selector)!;
      const style = (selector: string) => getComputedStyle(of(selector));
      const box = (selector: string) => of(selector).getBoundingClientRect();
      const glow = getComputedStyle(of('[data-testid="pad"]'), '::before');
      const centre = (r: DOMRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
      return {
        track: style('[data-testid="tabs"]').borderRadius,
        chosen: [style('[role="tab"][aria-selected="true"]').backgroundColor, style('[role="tab"][aria-selected="true"]').color],
        other: style('[role="tab"][aria-selected="false"]').backgroundColor,
        done: [style('[data-testid="type-done"]').backgroundColor, style('[data-testid="type-done"]').color],
        keys: ['BACK', 'PLAY_PAUSE', 'CH_UP', 'RED'].map((key) => style(`[data-key="${key}"]`).borderRadius),
        colours: ['RED', 'GREEN', 'YELLOW', 'BLUE'].map((key) => style(`[data-key="${key}"]`).backgroundColor),
        disc: { w: box('.phone__dpad').width, h: box('.phone__dpad').height, radius: style('.phone__dpad').borderRadius, centre: centre(box('.phone__dpad')) },
        arrows: ['UP', 'LEFT', 'RIGHT', 'DOWN'].map((key) => [box(`[data-key="${key}"]`).width, box(`[data-key="${key}"]`).height, style(`[data-key="${key}"]`).borderRadius]),
        ok: { w: box('[data-key="OK"]').width, h: box('[data-key="OK"]').height, bg: style('[data-key="OK"]').backgroundColor, shadow: style('[data-key="OK"]').boxShadow, centre: centre(box('[data-key="OK"]')) },
        glow: { z: glow.zIndex, filter: glow.filter, width: parseFloat(glow.width) },
        scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(look.track).toBe('999px');
    // The chosen tab #EEF2F7 with #07090D words; the others on the track's own fill.
    expect(look.chosen).toEqual(['rgb(238, 242, 247)', 'rgb(7, 9, 13)']);
    expect(look.other).toBe('rgba(0, 0, 0, 0)');
    expect(look.done).toEqual(['rgba(63, 208, 194, 0.14)', 'rgb(63, 208, 194)']);
    expect(look.keys).toEqual(['999px', '999px', '999px', '999px']);
    expect(look.colours).toEqual(['rgb(210, 63, 63)', 'rgb(47, 158, 87)', 'rgb(216, 176, 44)', 'rgb(52, 112, 212)']);
    expect([look.disc.w, look.disc.h, look.disc.radius]).toEqual([248, 248, '50%']);
    for (const arrow of look.arrows) expect(arrow).toEqual([64, 64, '50%']);
    expect([look.ok.w, look.ok.h, look.ok.bg]).toEqual([84, 84, 'rgb(63, 208, 194)']);
    expect(look.ok.shadow).toContain('rgba(63, 208, 194, 0.5)');
    expect(Math.abs(look.ok.centre.x - look.disc.centre.x)).toBeLessThan(0.5);
    expect(Math.abs(look.ok.centre.y - look.disc.centre.y)).toBeLessThan(0.5);
    expect([look.glow.z, look.glow.filter]).toEqual(['-1', 'blur(30px)']);
    expect(look.glow.width).toBeLessThanOrEqual(width);
    expect(look.scroll).toBe(0);
  }
  await page.setViewportSize(size);
}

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

/** The buttons and fields on show smaller than a phone's 48 px tap target either way (step 78h1), each as `testid-or-class w×h`. */
function smallTaps(page: Page): Promise<string[]> {
  return remote(page)
    .locator('button, input')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        if (box.width >= 47.5 && box.height >= 47.5) return [];
        return [`${element.getAttribute('data-testid') ?? element.className} ${Math.round(box.width)}x${Math.round(box.height)}`];
      }),
    );
}

/** No text out of its box on the page as it shows, and no tap target under 48 px (step 78h1), at each of `WIDTHS` (then back to the Pixel 7's), with a shot of each. */
async function fits(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page);
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await smallTaps(page);
    if (small.length > 0) found[`${name}-${width}-taps`] = small;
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

/** Where the pad starts at each width (step 98f2): the same whatever the line under the box says. */
async function padTops(page: Page): Promise<number[]> {
  const tops: number[] = [];
  for (const width of [412, 390, 320]) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    tops.push((await page.getByTestId('pad').boundingBox())!.y);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  return tops;
}

/** The box (step 78c) on a taken phone, in `lang`: no field, the TV's search, a password, a refusal, the field gone. */
async function boxFlow(page: Page, lang: Lang): Promise<void> {
  const words = CATALOGS[lang];
  // The TV speaks another language (step 78h1; French's TV Spanish and Spanish's French, step 84f2): its field's label is in its words, marked with its language.
  const tvLang = ({ en: 'ar', ar: 'en', fr: 'es', es: 'fr' } as const)[lang];
  const tv = await Tv.open(tvLang, flowAddress('78c', lang));
  const net = watch(page);
  await page.goto(tv.qrPath);
  const hello = await tv.hello(1);
  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  // No field on the TV: the box waits, saying where to go.
  await expect(typeInput(page)).toBeDisabled();
  await expect(page.getByTestId('type-hint')).toHaveText(words['remote.typeNone'] as string);
  await expect(typeInput(page)).toHaveAttribute('aria-describedby', 'type-hint');
  const pads = await padTops(page);
  await expect(typeLabel(page)).toHaveText(words['remote.type'] as string);
  // The page's own word: the page's language.
  await expect(typeLabel(page)).not.toHaveAttribute('lang');
  await expect(page.getByTestId('type-done')).toHaveText(words['remote.typeDone'] as string);
  await fits(page, `remote-type-none-${lang}`);

  // The TV's search field: its label, its text; what is typed goes to the TV, Enter as done.
  const label = { en: 'Search', ar: 'بحث', fr: 'Rechercher', es: 'Buscar' }[tvLang];
  const typed = { en: 'news', ar: 'أخبار', fr: 'nouvelles', es: 'noticias' }[lang];
  expect(tv.service.field({ f: 1, input: 'text', label, value: typed.slice(0, 2), max: 100 })).toBe(true);
  await expect(typeInput(page)).toBeEnabled();
  await expect(typeInput(page)).toHaveValue(typed.slice(0, 2));
  await expect(typeLabel(page)).toHaveText(label);
  await expect(typeLabel(page)).toHaveAttribute('lang', tvLang);
  await expect(page.getByTestId('type-hint')).toHaveText(words['remote.typeOn'] as string);
  await expect(typeInput(page)).toHaveAttribute('aria-describedby', 'type-hint');
  // The pad stays where it was when the field came.
  expect(await padTops(page)).toEqual(pads);
  await expect(typeInput(page)).toHaveAttribute('dir', 'auto');
  await expect(typeInput(page)).toHaveAttribute('type', 'text');
  if (lang !== 'ar') {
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

  // A password: the box starts empty, says to type all of it; Done with nothing typed keeps it.
  expect(tv.service.field({ f: 2, input: 'password', label: { en: 'Password', ar: 'كلمة المرور', fr: 'Mot de passe', es: 'Contraseña' }[tvLang], value: '', max: 64 })).toBe(true);
  await expect(typeInput(page)).toHaveAttribute('type', 'password');
  await expect(typeInput(page)).toHaveAttribute('dir', 'ltr');
  await expect(typeInput(page)).toHaveValue('');
  await expect(page.getByTestId('type-hint')).toHaveText(words['remote.typePassword'] as string);
  expect(await padTops(page)).toEqual(pads);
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

/**
 * The made-up names the TV's search and lineup answer with (steps 78d, 78e2), in the phone's
 * language, as a household's own lists and channels would be (French and Spanish since step 84f2).
 * The long ones repeat to wrap over lines.
 */
const NAMES = {
  news: { en: 'News', ar: 'أخبار', fr: 'Nouvelles', es: 'Noticias' },
  provider: { en: 'My provider', ar: 'مزوّدي', fr: 'Mon fournisseur', es: 'Mi proveedor' },
  second: { en: 'Second', ar: 'الثاني', fr: 'Deuxième', es: 'Segundo' },
  late: { en: 'Late', ar: 'متأخر', fr: 'Tard', es: 'Tarde' },
  weekend: { en: 'Weekend', ar: 'نهاية الأسبوع', fr: 'Fin de semaine', es: 'Fin de semana' },
  empty: { en: 'Empty', ar: 'فارغة', fr: 'Vide', es: 'Vacía' },
  otherSource: { en: 'Other source', ar: 'مصدر آخر', fr: 'Autre source', es: 'Otra fuente' },
  sport: { en: 'Sport', ar: 'رياضة', fr: 'Sports', es: 'Deportes' },
  lateNight: { en: 'Late night', ar: 'آخر الليل', fr: 'Fin de soirée', es: 'Trasnoche' },
  kids: { en: 'For the kids', ar: 'للأطفال', fr: 'Pour les enfants', es: 'Para los niños' },
  zero: { en: 'Lablo Zero', ar: 'لابلو صفر', fr: 'Lablo Zéro', es: 'Lablo Cero' },
  hit: { en: 'Lablo Test', ar: 'لابلو تجربة', fr: 'Lablo Essai', es: 'Lablo Prueba' },
  channel: { en: 'Lablo News', ar: 'لابلو أخبار', fr: 'Lablo Nouvelles', es: 'Lablo Noticias' },
  longHit: {
    en: 'Lablo Test with a very long name that wraps over lines ',
    ar: 'قناة لابلو التجريبية ذات الاسم الطويل جدًا الذي يلتف على عدة أسطر ',
    fr: 'Lablo Essai au nom très long qui passe sur plusieurs lignes ',
    es: 'Lablo Prueba con un nombre muy largo que ocupa varias líneas ',
  },
  longChannel: {
    en: 'Lablo Test with a very long name that wraps over lines ',
    ar: 'قناة لابلو التجريبية ذات الاسم الطويل جدًا ',
    fr: 'Lablo Essai au nom très long qui passe sur plusieurs lignes ',
    es: 'Lablo Prueba con un nombre muy largo que ocupa varias líneas ',
  },
  longGroup: {
    en: 'A group with a very long name that wraps over lines ',
    ar: 'مجموعة ذات اسم طويل جدًا يلتف على عدة أسطر ',
    fr: 'Un groupe au nom très long qui passe sur plusieurs lignes ',
    es: 'Un grupo con un nombre muy largo que ocupa varias líneas ',
  },
} as const satisfies Readonly<Record<string, Readonly<Record<Lang, string>>>>;

/** A made-up list the TV's search answers with (step 78d): 120 hits of every kind, the second one's name long, every other one in a group. */
function hitRows(lang: Lang): ItemRow[] {
  const kinds = ['live', 'movie', 'series'] as const;
  return Array.from({ length: 120 }, (_, i) => {
    const kind = kinds[i % 3]!;
    const name = i === 1 ? NAMES.longHit[lang].repeat(lang === 'ar' ? 3 : 4).trim() : `${NAMES.hit[lang]} ${i}`;
    const row: ItemRow = { t: 'item', key: `x:src1:${kind}:${i}`, kind, name };
    if (i % 2 === 0) row.group = `${NAMES.news[lang]} ${i}`;
    return row;
  });
}

const tab = (page: Page, id: 'pad' | 'search' | 'lineup') => page.getByTestId(`tab-${id}`);
const searchInput = (page: Page) => page.getByTestId('search-input');
const searchLine = (page: Page) => page.getByTestId('search-line');
const searchNote = (page: Page) => page.getByTestId('search-note');
const hits = (page: Page) => page.getByTestId('hit');

/**
 * The three tabs side by side filling the card's row (steps 78d, 78e2), at the page's width now: a
 * third each, but a label a third can't hold (a phone's own font) takes its own width and the others
 * share the rest alike; each label on one line, each tab at least 44 px high. Where no label takes
 * more than a third by itself, checked again with the lineup tab's letters spaced out, so a 320 px
 * English page takes the wide label's path whatever the machine's font (CI's Linux font takes it on
 * its own, as French's words do there: step 84f2).
 */
async function tabsFit(page: Page): Promise<void> {
  if (await tabsShare(page, false)) return;
  const wide = await page.addStyleTag({ content: '[data-testid="tab-lineup"] { letter-spacing: 0.125em; }' });
  await tabsShare(page, page.viewportSize()!.width === 320 && (await page.getByTestId('remote').getAttribute('lang')) === 'en');
  await wide.evaluate((style) => (style as HTMLStyleElement).remove());
}

/** `tabsFit`'s checks; `wider`: a tab must be wider than a third. Whether one is. */
async function tabsShare(page: Page, wider: boolean): Promise<boolean> {
  // The row inside its track's hairline and padding (step 89g2: one pill track round the tabs).
  const row = await page.getByTestId('tabs').evaluate((track) => {
    const box = track.getBoundingClientRect();
    const style = getComputedStyle(track);
    const start = parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const end = parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight);
    return { x: box.x + start, width: box.width - start - end };
  });
  const tabs = await page
    .getByTestId('tabs')
    .locator('[role="tab"]')
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        const range = document.createRange();
        range.selectNodeContents(button);
        // Its words' own width with the tab's sides, and the lines they take.
        const own = range.getBoundingClientRect().width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        return { x: box.x, y: box.y, width: box.width, height: box.height, own, lines: range.getClientRects().length };
      }),
    );
  expect(tabs).toHaveLength(3);
  const placed = [...tabs].sort((a, b) => a.x - b.x);
  expect(Math.abs(placed[0]!.x - row.x)).toBeLessThan(1);
  for (let i = 1; i < placed.length; i += 1) expect(Math.abs(placed[i]!.x - (placed[i - 1]!.x + placed[i - 1]!.width))).toBeLessThan(1);
  expect(Math.abs(placed[2]!.x + placed[2]!.width - (row.x + row.width))).toBeLessThan(1);
  const third = row.width / 3;
  for (const t of tabs) {
    expect(Math.abs(t.y - tabs[0]!.y)).toBeLessThan(1);
    expect(t.height).toBeGreaterThanOrEqual(44);
    expect(t.lines).toBe(1);
    // Wider than a third only by its own words.
    if (t.width > third + 1) expect(Math.abs(t.width - t.own)).toBeLessThan(1.5);
  }
  if (wider) expect(tabs.some((t) => t.width > third + 1)).toBe(true);
  // The tabs wider than their words share alike (all three, a third each, when every label fits one).
  const sharing = tabs.filter((t) => t.width > t.own + 1.5);
  for (const t of sharing) expect(Math.abs(t.width - sharing[0]!.width)).toBeLessThan(1);
  return tabs.some((t) => t.width > third + 1);
}

/** The search tab (step 78d) on a taken phone, in `lang`: the field, two pages and the last, a tap, the TV's refusals, the layout. */
async function searchFlow(page: Page, lang: Lang): Promise<void> {
  const words = CATALOGS[lang];
  const tv = await Tv.open(lang, flowAddress('78d', lang));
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
  const query = lang === 'ar' ? 'لابلو' : 'lablo';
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
  await expect(first.locator('.phone__hit-meta')).toHaveText(`${words['remote.kind.live'] as string} · ${NAMES.news[lang]} 0`);
  await expect(hits(page).nth(1).locator('.phone__hit-meta')).toHaveText(words['remote.kind.movie'] as string);

  // The tabs side by side in the card, the field and the hits inside the panel, at both widths.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await tabsFit(page);
    const [panel, input, hit] = await Promise.all([page.getByTestId('panel-search'), searchInput(page), hits(page).nth(1)].map((l) => l.boundingBox()));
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
  // Its button went: the first hit it brought has the focus (step 78h1).
  await expect(hits(page).nth(100)).toBeFocused();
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
  await searchInput(page).fill(lang === 'ar' ? 'ل' : 'a');
  await expect(searchLine(page)).toHaveAttribute('data-state', 'best');
  await expect(searchLine(page)).toContainText('200');
  await expect(searchLine(page)).toContainText('1234');
  // A search the TV refuses: the line says so, the rows before stay.
  tv.searching = (body) => ({ k: 'ack', re: body.n, why: 'refused' });
  await searchInput(page).fill(lang === 'ar' ? 'لا' : 'ab');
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

type LineupBody = Extract<RelayRequest, { k: 'lineup' }>;

/** A favourites list as data keeps it (step 78f2b): its keys in order. */
interface FakeList {
  readonly id: string;
  name: string | null;
  keys: string[];
}

/**
 * A made-up lineup the TV answers with (step 78e2), in `lang`: three lists (one empty), two sources,
 * four groups, a group of 160 places with 150 channels. The lists' rows come from `favs` (step 78f2b):
 * a list's channels number their place in its keys, one no source has now left out (the first list's
 * rows are 78e2's own: one of them from a source the TV doesn't have, with no number).
 */
function lineupOf(lang: Lang) {
  const long = NAMES.longGroup[lang].repeat(3).trim();
  const favs: FakeList[] = [
    { id: 'l1', name: null, keys: ['x:src1:live:0', 'x:src2:live:9'] },
    { id: 'l2', name: NAMES.weekend[lang], keys: ['x:src1:live:3', 'x:src1:live:5', 'x:src9:live:1', 'x:src1:live:8'] },
    { id: 'l3', name: NAMES.empty[lang], keys: [] },
  ];
  const lists = (): RelayRow[] => favs.map((list) => ({ t: 'list', id: list.id, name: list.name, count: list.keys.length }));
  const sources: RelayRow[] = [
    { t: 'source', src: 'src1', name: NAMES.provider[lang] },
    { t: 'source', src: 'src2', name: NAMES.second[lang] },
  ];
  const groups: RelayRow[] = [
    { t: 'group', src: 'src1', name: NAMES.news[lang], count: 150 },
    { t: 'group', src: 'src1', name: 'Kids | أطفال', count: 12, hidden: true },
    { t: 'group', src: 'src1', name: NAMES.late[lang], count: 3, locked: true },
    { t: 'group', src: 'src1', name: long, count: 1, hidden: true, locked: true },
  ];
  const channels: RelayRow[] = Array.from({ length: 150 }, (_, i) => {
    const name = i === 1 ? NAMES.longChannel[lang].repeat(3).trim() : `${NAMES.channel[lang]} ${i}`;
    const row: ItemRow = { t: 'item', key: `x:src1:live:${i}`, kind: 'live', name, num: 1001 + i };
    if (i % 3 === 1) row.hidden = true;
    if (i % 5 === 1) row.fav = true;
    if (i % 7 === 1) row.edited = true;
    if (i === 1) row.locked = true;
    return row;
  });
  const favourites: RelayRow[] = [channels[0]!, { t: 'item', key: 'x:src2:live:9', kind: 'live', name: NAMES.otherSource[lang] }];
  /** A list's channels: their place in its keys + 1 (step 78f2b). */
  const listRows = (list: FakeList): RelayRow[] =>
    list.id === 'l1'
      ? favourites
      : list.keys.flatMap((key, place) => {
          const row = channels.find((r) => r.t === 'item' && r.key === key);
          return row === undefined ? [] : [{ ...row, num: place + 1 } as ItemRow];
        });
  /** The rows of each scope; a group's `total` counts its 160 places (10 locked ones left out). */
  const answer = (body: LineupBody): RelayAnswer => {
    const of = body.of;
    const list = of.t === 'list' ? favs.find((l) => l.id === of.id) : undefined;
    const [rows, total] =
      of.t === 'lists'
        ? [lists(), favs.length]
        : of.t === 'sources'
          ? [sources, 2]
          : of.t === 'groups'
            ? [of.src === 'src1' ? groups : [], of.src === 'src1' ? 4 : 0]
            : of.t === 'group'
              ? [channels, 160]
              : list === undefined
                ? [[], 0]
                : [listRows(list), list.keys.length];
    return { k: 'lineup', re: body.n, total, from: body.from, rows: rows.slice(body.from, body.from + 100) };
  };
  /** The channels as the provider has them, for an edit undone (step 78f2a). */
  const originals = channels.map((row) => ({ ...row }) as ItemRow);
  return { favs, sources, groups, channels, originals, answer };
}

const lineupRows = (page: Page) => page.getByTestId('lineup-row');
const shelfOf = (page: Page, scope: string) => page.locator(`[data-testid="lineup-shelf"][data-scope="${scope}"]`);
const lineupNote = (page: Page) => page.getByTestId('lineup-note');
const lineupTitle = (page: Page) => page.getByTestId('lineup-title');
const lineupBack = (page: Page) => page.getByTestId('lineup-back');
/** The reads the TV heard from `since`, as `[scope, from]`. */
const readsOf = (tv: Tv, since: number): Array<[LineupBody['of'], number]> => tv.lineups.slice(since).map((body) => [body.of, body.from]);

/** Each row's parts inside its button, and the number at the row's start, the way in at its end (step 78e2), at the page's width now. */
async function rowFits(row: ReturnType<Page['locator']>, lang: Lang): Promise<void> {
  const button = (await row.boundingBox())!;
  const name = (await row.locator('.phone__hit-name').boundingBox())!;
  const ends = await Promise.all(['.phone__hit-num', '.phone__hit-go'].map(async (part) => ((await row.locator(part).count()) > 0 ? row.locator(part).boundingBox() : null)));
  for (const part of [name, ...ends]) {
    if (part === null) continue;
    expect(part.x).toBeGreaterThanOrEqual(button.x - 0.5);
    expect(part.x + part.width).toBeLessThanOrEqual(button.x + button.width + 0.5);
  }
  const num = ends[0] ?? null;
  const go = ends[1] ?? null;
  // In Arabic the start is the right; a gap of at least 6 px between the parts, in either language.
  const before = (a: { x: number; width: number }, b: { x: number; width: number }): boolean => (lang === 'ar' ? b.x + b.width + 6 <= a.x : a.x + a.width + 6 <= b.x);
  if (num !== null) expect(before(num, name)).toBe(true);
  if (go !== null) expect(before(name, go)).toBe(true);
  // A number's digits keep to its column's start edge (the right in Arabic), in line with the rows above and below.
  const digits = await row.locator('.phone__hit-num').evaluateAll((spans) => {
    const span = spans[0];
    if (span === undefined || span.textContent === '') return null;
    const range = document.createRange();
    range.selectNodeContents(span);
    const box = range.getBoundingClientRect();
    return { x: box.x, width: box.width };
  });
  if (num !== null && digits !== null) {
    if (lang === 'ar') expect(Math.abs(digits.x + digits.width - (num.x + num.width))).toBeLessThanOrEqual(1);
    else expect(Math.abs(digits.x - num.x)).toBeLessThanOrEqual(1);
  }
}

/** A taken phone in `lang` whose TV answers the made-up lineup (step 78e2); a room's 30 s fit one of these flows. */
async function lineupStart(page: Page, lang: Lang, address = flowAddress('78e', lang)) {
  const tv = await Tv.open(lang, address);
  const lineup = lineupOf(lang);
  tv.lining = lineup.answer;
  tv.playing = () => null;
  const net = watch(page);
  await page.goto(tv.qrPath);
  const hello = await tv.hello(1);
  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  const say = (key: MessageKey, n?: number): string => translate(lang, key, n === undefined ? {} : { n });
  return { tv, lineup, net, say, words: CATALOGS[lang] };
}

/** The lineup tab (step 78e2) on a taken phone, in `lang`: home, a source's groups, a group's pages, a tap and the notes, the layout. */
async function lineupBrowse(page: Page, lang: Lang): Promise<void> {
  const { tv, net, say, words } = await lineupStart(page, lang);

  // Three tabs, each a third of the row; the lineup's reads home the first time.
  await expect(tab(page, 'lineup')).toHaveText(words['remote.tabLineup'] as string);
  expect(tv.lineups).toEqual([]);
  await tab(page, 'lineup').click();
  await expect(tab(page, 'lineup')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('panel-lineup')).toHaveAttribute('aria-labelledby', 'tab-lineup');
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-view', 'home');
  await expect(lineupRows(page)).toHaveCount(5);
  expect(readsOf(tv, 0)).toEqual([
    [{ t: 'lists' }, 0],
    [{ t: 'sources' }, 0],
  ]);
  await expect(shelfOf(page, 'lists').locator('h2')).toHaveText(words['remote.lineupLists'] as string);
  await expect(shelfOf(page, 'sources').locator('h2')).toHaveText(words['remote.lineupSources'] as string);
  await expect(lineupBack(page)).toHaveCount(0);
  const lists = shelfOf(page, 'lists').getByTestId('lineup-row');
  await expect(lists.nth(0).locator('.phone__hit-name')).toHaveText(words['remote.lineupFavourites'] as string);
  await expect(lists.nth(0).locator('.phone__hit-meta')).toHaveText(say('remote.lineupCount', 2));
  await expect(lists.nth(2).locator('.phone__hit-meta')).toHaveText(say('remote.lineupCount', 0));
  await expect(shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).locator('.phone__hit-meta')).toHaveCount(0);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await tabsFit(page);
    await rowFits(lists.nth(1), lang);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `remote-lineup-home-${lang}`);

  // A source's groups: its name, Back, each group's count and marks.
  let since = tv.lineups.length;
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-view', 'groups');
  await expect(lineupTitle(page)).toHaveText(NAMES.provider[lang]);
  await expect(lineupTitle(page)).toBeFocused();
  await expect(lineupRows(page)).toHaveCount(4);
  expect(readsOf(tv, since)).toEqual([[{ t: 'groups', src: 'src1' }, 0]]);
  const metas = await lineupRows(page).locator('.phone__hit-meta').allTextContents();
  expect(metas).toEqual([
    say('remote.lineupCount', 150),
    `${say('remote.lineupCount', 12)} · ${say('remote.mark.hidden')}`,
    `${say('remote.lineupCount', 3)} · ${say('remote.mark.locked')}`,
    `${say('remote.lineupCount', 1)} · ${say('remote.mark.hidden')} · ${say('remote.mark.locked')}`,
  ]);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await rowFits(lineupRows(page).nth(3), lang);
    // The long name wraps inside its button.
    expect((await lineupRows(page).nth(3).boundingBox())!.height).toBeGreaterThan(60);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `remote-lineup-groups-${lang}`);

  // A group's channels: their numbers left to right, names and marks; pages of 100 until one is empty.
  since = tv.lineups.length;
  await lineupRows(page).nth(0).click();
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-view', 'group');
  await expect(lineupTitle(page)).toHaveText(NAMES.news[lang]);
  await expect(lineupRows(page)).toHaveCount(100);
  const first = lineupRows(page).nth(0);
  await expect(first).toHaveAttribute('data-key', 'x:src1:live:0');
  await expect(first.getByTestId('lineup-num')).toHaveText('1001');
  await expect(first.getByTestId('lineup-num')).toHaveAttribute('dir', 'ltr');
  await expect(first.locator('.phone__hit-meta')).toHaveCount(0);
  await expect(lineupRows(page).nth(1).locator('.phone__hit-meta')).toHaveText(
    [say('remote.mark.hidden'), say('remote.mark.locked'), say('remote.mark.fav'), say('remote.mark.edited')].join(' · '),
  );
  // Each mark alone: hidden (row 4), a favourite (row 6), edited (row 8).
  for (const [i, mark] of [[4, 'hidden'], [6, 'fav'], [8, 'edited']] as const) {
    await expect(lineupRows(page).nth(i).locator('.phone__hit-meta')).toHaveText(say(`remote.mark.${mark}`));
  }
  await expect(lineupRows(page).nth(1).locator('.phone__hit-go')).toHaveCount(0);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await rowFits(lineupRows(page).nth(1), lang);
    const [panel, row] = await Promise.all([page.getByTestId('panel-lineup'), lineupRows(page).nth(1)].map((l) => l.boundingBox()));
    expect(row!.x).toBeGreaterThanOrEqual(panel!.x - 0.5);
    expect(row!.x + row!.width).toBeLessThanOrEqual(panel!.x + panel!.width + 0.5);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `remote-lineup-group-${lang}`);
  await page.getByTestId('lineup-more').click();
  await expect(lineupRows(page)).toHaveCount(150);
  // 150 of 160 places: more until the TV's page is empty.
  await page.getByTestId('lineup-more').click();
  await expect(page.getByTestId('lineup-more')).toHaveCount(0);
  await expect(lineupRows(page)).toHaveCount(150);
  // Its button went with nothing new: the last row has the focus (step 78h1).
  await expect(lineupRows(page).nth(149)).toBeFocused();
  const news = { t: 'group', src: 'src1', name: NAMES.news[lang] };
  expect(readsOf(tv, since)).toEqual([
    [news, 0],
    [news, 100],
    [news, 150],
  ]);

  // A channel's tap plays it on the TV; the TV's refusals say why.
  await lineupRows(page).nth(4).click();
  await expect.poll(() => tv.plays.at(-1)).toBe('x:src1:live:4');
  await expect(lineupNote(page)).toHaveCount(0);
  tv.playing = () => 'locked';
  await lineupRows(page).nth(5).click();
  await expect(lineupNote(page)).toHaveText(words['remote.searchLocked'] as string);
  tv.playing = () => 'missing';
  await lineupRows(page).nth(6).click();
  await expect(lineupNote(page)).toHaveAttribute('data-note', 'missing');
  await expect(lineupNote(page)).toHaveText(words['remote.lineupMissing'] as string);
  await fits(page, `remote-lineup-note-${lang}`);
  tv.playing = () => null;
  await lineupRows(page).nth(7).click();
  await expect(lineupNote(page)).toHaveCount(0);
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

/** The lineup tab (step 78e2) on a taken phone, in `lang`: its view kept across tabs, Back, a list and an empty one, Try again, the TV away. */
async function lineupMoves(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, words } = await lineupStart(page, lang);
  await tab(page, 'lineup').click();
  const lists = shelfOf(page, 'lists').getByTestId('lineup-row');
  await expect(lists).toHaveCount(3);
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await lineupRows(page).nth(0).click();
  await expect(lineupRows(page)).toHaveCount(100);

  // The tab keeps its view across tabs, with nothing read again.
  const since = tv.lineups.length;
  await tab(page, 'search').click();
  await tab(page, 'lineup').click();
  await expect(lineupRows(page)).toHaveCount(100);
  expect(tv.lineups.length).toBe(since);

  // Back: the source's groups, read again; then home.
  await lineupBack(page).click();
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-view', 'groups');
  await expect(lineupTitle(page)).toHaveText(NAMES.provider[lang]);
  await expect(lineupRows(page)).toHaveCount(4);
  expect(readsOf(tv, since)).toEqual([[{ t: 'groups', src: 'src1' }, 0]]);
  await lineupBack(page).click();
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-view', 'home');
  await expect(shelfOf(page, 'lists').locator('h2')).toBeFocused();
  // Home read again, both shelves, before the TV refuses.
  await expect(lists).toHaveCount(3);
  await expect(shelfOf(page, 'sources').getByTestId('lineup-row')).toHaveCount(2);

  // A read the TV refuses: the line says so, and "Try again" reads it again.
  tv.lining = (body) => ({ k: 'ack', re: body.n, why: 'refused' });
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(1).click();
  await expect(lineupNote(page)).toHaveText(words['remote.searchRefused'] as string);
  await expect(page.getByTestId('lineup-retry')).toHaveText(words['remote.lineupRetry'] as string);
  await fits(page, `remote-lineup-refused-${lang}`);
  tv.lining = lineup.answer;
  await page.getByTestId('lineup-retry').click();
  await expect(lineupNote(page)).toHaveCount(0);
  await expect(page.getByTestId('lineup-retry')).toHaveCount(0);
  await expect(lineupTitle(page)).toBeFocused();
  await expect(page.getByTestId('lineup-line')).toHaveText(words['remote.lineupNoGroups'] as string);

  // The TV away: the tab waits.
  tv.away();
  await expect(lineupBack(page)).toBeDisabled();
  tv.back();
  await expect(lineupBack(page)).toBeEnabled();
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

/** The lineup tab's lists (step 78e2) on a taken phone, in `lang`: a read on its way, the default list's channels by their place, an empty list, Back home. */
async function lineupLists(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, words } = await lineupStart(page, lang);
  await tab(page, 'lineup').click();
  const lists = shelfOf(page, 'lists').getByTestId('lineup-row');
  await expect(lists).toHaveCount(3);
  // Home reads its shelves one at a time (lists, then sources): hold the TV only once both are
  // answered, or the held read is the sources' and the list's waits behind it (PR #100's CI).
  await expect(shelfOf(page, 'sources').getByTestId('lineup-row')).toHaveCount(2);
  // The list's read held on the TV: the line says the phone is reading it until the page comes.
  tv.lining = null;
  await lists.nth(0).click();
  await expect(lineupTitle(page)).toHaveText(words['remote.lineupFavourites'] as string);
  await expect(page.getByTestId('lineup-line')).toHaveText(words['remote.lineupReading'] as string);
  await expect.poll(() => tv.lineups.at(-1)?.of).toEqual({ t: 'list', id: 'l1' });
  tv.lining = lineup.answer;
  tv.service.answer(lineup.answer(tv.lineups.at(-1)!));
  await expect(lineupRows(page)).toHaveCount(2);
  await expect(page.getByTestId('lineup-line')).toHaveCount(0);
  await expect(lineupRows(page).nth(1).getByTestId('lineup-num')).toHaveText('');
  expect(tv.lineups.at(-1)).toMatchObject({ of: { t: 'list', id: 'l1' }, from: 0 });
  await lineupBack(page).click();
  await lists.nth(2).click();
  await expect(lineupTitle(page)).toHaveText(NAMES.empty[lang]);
  await expect(page.getByTestId('lineup-line')).toHaveText(words['remote.lineupNoChannels'] as string);
  await fits(page, `remote-lineup-empty-${lang}`);
  await lineupBack(page).click();
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-view', 'home');
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

test('the lineup: home, a source’s groups, a group’s pages, a tap and its notes (step 78e2)', async ({ page }) => {
  await lineupBrowse(page, 'en');
});

test('the lineup: its view kept across tabs, Back, Try again, the TV away (step 78e2)', async ({ page }) => {
  await lineupMoves(page, 'en');
});

test('the lineup: a list’s channels and an empty list (step 78e2)', async ({ page }) => {
  await lineupLists(page, 'en');
});

type Lineup = ReturnType<typeof lineupOf>;
type GroupRow = Extract<RelayRow, { t: 'group' }>;

/** `to` kept to the places of a list of `count` (data's `moved`). */
const clampTo = (to: number, count: number): number => Math.min(Math.max(to, 0), count);

/**
 * The TV makes a favourites edit on its made-up lists (step 78f2b), as data would: null once made,
 * `missing` for a list that isn't there, `refused` for a change data refuses (a key in the list
 * already, a full list, a taken id, a 21st list, a name or a place that changes nothing).
 */
function applyFavourite(lineup: Lineup, change: Extract<RelayEdit, { kind: 'favourite' }>['change']): RelayAckReason | null {
  const favs = lineup.favs;
  if (change.op === 'newList') {
    if (favs.length >= 20 || favs.some((l) => l.id === change.id)) return 'refused';
    favs.push({ id: change.id, name: change.name, keys: change.key === undefined ? [] : [change.key] });
    const row = lineup.channels.find((r) => r.t === 'item' && r.key === change.key) as ItemRow | undefined;
    if (row !== undefined) row.fav = true;
    return null;
  }
  const at = favs.findIndex((l) => l.id === change.list);
  if (at === -1) return 'missing';
  const list = favs[at]!;
  if (change.op === 'rename') {
    if (change.name === list.name) return 'refused';
    list.name = change.name;
  } else if (change.op === 'removeList') favs.splice(at, 1);
  else if (change.op === 'moveList') {
    if (clampTo(change.to, favs.length - 1) === at) return 'refused';
    favs.splice(at, 1);
    favs.splice(clampTo(change.to, favs.length), 0, list);
  } else if (change.op === 'add') {
    if (list.keys.includes(change.key) || list.keys.length >= 300) return 'refused';
    list.keys.push(change.key);
  } else {
    const from = list.keys.indexOf(change.key);
    if (from === -1) return 'refused';
    list.keys.splice(from, 1);
    if (change.op === 'move') list.keys.splice(clampTo(change.to, list.keys.length), 0, change.key);
  }
  // A channel in a list is a favourite, as the TV marks it.
  if (change.op === 'add') {
    const row = lineup.channels.find((r) => r.t === 'item' && r.key === change.key) as ItemRow | undefined;
    if (row !== undefined) row.fav = true;
  }
  return null;
}

/** The TV makes `edit` on its made-up lineup (step 78f2a), as data would: null once made, `missing` when it names nothing there. */
function applyEdit(lineup: Lineup, edit: RelayEdit): RelayAckReason | null {
  if (edit.kind === 'favourite') return applyFavourite(lineup, edit.change);
  if (edit.kind === 'group') {
    const change = edit.change;
    const at = lineup.groups.findIndex((row) => row.t === 'group' && row.src === change.group.src && row.name === change.group.name);
    if (at === -1) return 'missing';
    const row = lineup.groups[at] as GroupRow;
    if (change.op === 'hide') row.hidden = true;
    else if (change.op === 'show') delete row.hidden;
    else {
      lineup.groups.splice(at, 1);
      lineup.groups.splice(change.to, 0, row);
    }
    return null;
  }
  const change = edit.change;
  const at = lineup.channels.findIndex((row) => row.t === 'item' && row.key === change.key);
  if (at === -1) return 'missing';
  const row = lineup.channels[at] as ItemRow;
  const own = lineup.originals[at]!;
  if (change.op === 'hide') row.hidden = true;
  else if (change.op === 'show') delete row.hidden;
  else if (change.op === 'reset') {
    Object.assign(row, { name: own.name, num: own.num });
    delete row.hidden;
    delete row.edited;
  } else {
    if (change.op === 'rename') row.name = change.name ?? own.name;
    else row.num = change.number ?? own.num;
    if (row.name !== own.name || row.num !== own.num) row.edited = true;
    else delete row.edited;
  }
  return null;
}

const editButtons = (page: Page) => page.getByTestId('lineup-edit');
const actions = (page: Page) => page.getByTestId('lineup-acts');
const actButton = (page: Page, act: string) => actions(page).locator(`[data-act="${act}"]`);
const editNote = (page: Page) => page.getByTestId('lineup-edit-note');

/**
 * Row `i`'s Edit and its actions (step 78f2a), at the page's width now: the Edit a 48 px square at
 * the row's end (the left in Arabic), both inside the panel; the actions (or the form) under the
 * row, inside the panel, each action the box's whole width.
 */
async function editFits(page: Page, i: number, lang: Lang): Promise<void> {
  const [panel, row, edit, box] = await Promise.all([page.getByTestId('panel-lineup'), lineupRows(page).nth(i), editButtons(page).nth(i), actions(page)].map((l) => l.boundingBox()));
  for (const part of [row!, edit!, box!]) {
    expect(part.x).toBeGreaterThanOrEqual(panel!.x - 0.5);
    expect(part.x + part.width).toBeLessThanOrEqual(panel!.x + panel!.width + 0.5);
  }
  expect(edit!.width).toBeGreaterThanOrEqual(47.5);
  expect(edit!.height).toBeGreaterThanOrEqual(47.5);
  expect(Math.abs(edit!.y - row!.y)).toBeLessThanOrEqual(0.5);
  if (lang === 'ar') expect(edit!.x + edit!.width + 6).toBeLessThanOrEqual(row!.x);
  else expect(row!.x + row!.width + 6).toBeLessThanOrEqual(edit!.x);
  expect(box!.y).toBeGreaterThanOrEqual(Math.max(row!.y + row!.height, edit!.y + edit!.height));
  await actsFit(page, box!);
}

/**
 * The actions' box `box` (step 78f2a): each action the box's whole width (the picker's lists too,
 * step 78f2b); or a form's Save and Cancel, or Delete's question's two answers, inside it: side by
 * side when their words and the gap between share its line, else Cancel under the other, each the
 * whole line (French and Spanish in a wide font, step 84f2).
 */
async function actsFit(page: Page, box: { x: number; y: number; width: number; height: number }): Promise<void> {
  const acts = await actions(page).locator('.phone__act').evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().width));
  const pair = (await actions(page).getByTestId('lineup-form').count()) > 0 ? 'lineup-save' : (await actions(page).getByTestId('lineup-question').count()) > 0 ? 'lineup-delete' : null;
  if (pair === null) for (const width of acts) expect(Math.abs(width - acts[0]!)).toBeLessThanOrEqual(0.5);
  else {
    const [first, cancel] = await Promise.all([page.getByTestId(pair), page.getByTestId('lineup-form-cancel')].map((l) => l.boundingBox()));
    // The line's room, the gap, and each button's words on one line (wrapped words measure narrower) with its own sides and borders.
    const line = await page.getByTestId(pair).evaluate((button) => {
      const row = button.parentElement!;
      const style = getComputedStyle(row);
      const room = row.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const own = [...row.children].map((child) => {
        const element = child as HTMLElement;
        const wrap = element.style.whiteSpace;
        element.style.whiteSpace = 'nowrap';
        const sides = getComputedStyle(element);
        const range = document.createRange();
        range.selectNodeContents(element);
        const edges = ['padding-left', 'padding-right', 'border-left-width', 'border-right-width'];
        const width = range.getBoundingClientRect().width + edges.reduce((sum, edge) => sum + parseFloat(sides.getPropertyValue(edge)), 0);
        element.style.whiteSpace = wrap;
        return width;
      });
      return { room, gap: parseFloat(style.columnGap), own, count: row.children.length };
    });
    expect(line.count).toBe(2);
    const need = line.own[0]! + line.gap + line.own[1]!;
    if (need <= line.room - 0.5) expect(Math.abs(first!.y - cancel!.y)).toBeLessThanOrEqual(0.5);
    else if (need > line.room + 0.5) {
      expect(cancel!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
      for (const part of [first!, cancel!]) expect(Math.abs(part.width - line.room)).toBeLessThanOrEqual(0.5);
    }
    for (const part of [first!, cancel!]) {
      expect(part.x).toBeGreaterThanOrEqual(box.x - 0.5);
      expect(part.x + part.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
    }
  }
}

/** `editFits` at both widths, then text-fit with shots; then again with the actions' and the form's labels letter-spaced (a wider font's path). */
async function editsFit(page: Page, i: number, lang: Lang, name: string): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await editFits(page, i, lang);
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, name);
  const wide = await page.addStyleTag({ content: WIDE_ACTS });
  await page.setViewportSize({ width: 320, height: page.viewportSize()!.height });
  await editFits(page, i, lang);
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `${name}-wide`);
  await wide.evaluate((style) => (style as HTMLStyleElement).remove());
}

/** The actions' and the forms' words letter-spaced: a wider font's path. */
const WIDE_ACTS = '.phone__act, .phone__pair .phone__button, .phone__acts .phone__label, .phone__acts .phone__hint { letter-spacing: 0.125em; }';

/** Home's "New list" and its form (step 78f2b), at both widths, then text-fit with shots, then letter-spaced: inside the panel, the form under the button. */
async function newListFits(page: Page, name: string): Promise<void> {
  const check = async (): Promise<void> => {
    const [panel, button, box] = await Promise.all([page.getByTestId('panel-lineup'), page.getByTestId('lineup-new'), actions(page)].map((l) => l.boundingBox()));
    for (const part of [button!, box!]) {
      expect(part.x).toBeGreaterThanOrEqual(panel!.x - 0.5);
      expect(part.x + part.width).toBeLessThanOrEqual(panel!.x + panel!.width + 0.5);
    }
    expect(box!.y).toBeGreaterThanOrEqual(button!.y + button!.height);
    await actsFit(page, box!);
  };
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await check();
  }
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, name);
  const wide = await page.addStyleTag({ content: WIDE_ACTS });
  await page.setViewportSize({ width: 320, height: page.viewportSize()!.height });
  await check();
  await page.setViewportSize({ width: WIDTHS[0], height: page.viewportSize()!.height });
  await fits(page, `${name}-wide`);
  await wide.evaluate((style) => (style as HTMLStyleElement).remove());
}

/** A source's groups edited from the phone (step 78f2a), in `lang`: each Edit, a group shown, moved down and up again, the last row's actions, a refusal, Cancel. */
async function editGroups(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, words } = await lineupStart(page, lang, flowAddress('78f', lang));
  tv.editing = (edit) => applyEdit(lineup, edit);
  const news = NAMES.news[lang];
  await tab(page, 'lineup').click();
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await expect(lineupRows(page)).toHaveCount(4);
  await expect(editButtons(page)).toHaveCount(4);
  await expect(editButtons(page).nth(0)).toHaveAttribute('aria-label', translate(lang, 'remote.edit', { name: news }));
  await expect(editButtons(page).nth(0)).toHaveAttribute('aria-expanded', 'false');
  await expect(actions(page)).toHaveCount(0);

  // A hidden group's actions: Show, up, down, then Cancel.
  await editButtons(page).nth(1).click();
  await expect(editButtons(page).nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(editButtons(page).nth(1)).toHaveAttribute('aria-controls', 'lineup-edit-1');
  await expect(actions(page)).toHaveAttribute('id', 'lineup-edit-1');
  await expect(actions(page).getByTestId('lineup-act')).toHaveText([words['remote.groupShow'] as string, words['remote.moveUp'] as string, words['remote.moveDown'] as string]);
  await expect(page.getByTestId('lineup-cancel')).toHaveText(words['remote.editCancel'] as string);
  await editsFit(page, 1, lang, `remote-edit-group-${lang}`);

  // Shown: the TV hears it, the view is read again, the mark goes and the actions close.
  let since = tv.lineups.length;
  await actButton(page, 'show').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'group', change: { op: 'show', group: { src: 'src1', name: 'Kids | أطفال' } } });
  await expect(actions(page)).toHaveCount(0);
  await expect(lineupRows(page).nth(1).locator('.phone__hit-meta')).toHaveText(translate(lang, 'remote.lineupCount', { n: 12 }));
  // The focus back on the row's Edit once the view is read again; the screen reader hears it went (step 78h1).
  await expect(editButtons(page).nth(1)).toBeFocused();
  await expect(page.getByTestId('lineup-saved')).toHaveText(words['remote.editSaved'] as string);
  await expect(page.getByTestId('lineup-saved')).toHaveAttribute('role', 'status');
  expect(readsOf(tv, since)).toEqual([[{ t: 'groups', src: 'src1' }, 0]]);

  // The first row has no "Move up"; moved down, its actions stay on it where it lands, the focus on "Move down".
  await editButtons(page).nth(0).click();
  await expect(actions(page).getByTestId('lineup-act')).toHaveText([words['remote.groupHide'] as string, words['remote.moveDown'] as string]);
  since = tv.lineups.length;
  await actButton(page, 'down').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'group', change: { op: 'move', group: { src: 'src1', name: news }, to: 1 } });
  await expect(lineupRows(page).nth(1).locator('.phone__hit-name')).toHaveText(news);
  await expect(actions(page)).toHaveAttribute('id', 'lineup-edit-1');
  await expect(editButtons(page).nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(actButton(page, 'down')).toBeFocused();
  expect(readsOf(tv, since)).toEqual([[{ t: 'groups', src: 'src1' }, 0]]);
  // Up again to the top: no "Move up" there, so the focus takes the first action.
  await actButton(page, 'up').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'group', change: { op: 'move', group: { src: 'src1', name: news }, to: 0 } });
  await expect(actions(page)).toHaveAttribute('id', 'lineup-edit-0');
  await expect(lineupRows(page).nth(0).locator('.phone__hit-name')).toHaveText(news);
  await expect(actButton(page, 'hide')).toBeFocused();

  // The last row has no "Move down"; another row's Edit moves the actions there.
  await editButtons(page).nth(3).click();
  await expect(editButtons(page).nth(0)).toHaveAttribute('aria-expanded', 'false');
  await expect(actions(page).getByTestId('lineup-act')).toHaveText([words['remote.groupShow'] as string, words['remote.moveUp'] as string]);

  // Refused: the note under the actions, which stay; Cancel closes them, and so does Edit again.
  tv.editing = () => 'refused';
  const edits = tv.edits.length;
  await actButton(page, 'show').click();
  await expect(editNote(page)).toHaveText(words['remote.editRefused'] as string);
  await expect(editNote(page)).toHaveAttribute('data-note', 'refused');
  expect(tv.edits.length).toBe(edits + 1);
  await expect(actions(page).getByTestId('lineup-act')).toHaveCount(2);
  await expect(page.getByTestId('lineup-saved')).toHaveText('');
  await fits(page, `remote-edit-refused-${lang}`);
  await page.getByTestId('lineup-cancel').click();
  await expect(actions(page)).toHaveCount(0);
  await expect(editButtons(page).nth(3)).toBeFocused();
  await editButtons(page).nth(2).click();
  await editButtons(page).nth(2).click();
  await expect(actions(page)).toHaveCount(0);
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

/** A group's channels edited from the phone (step 78f2a), in `lang`: each row's actions, a rename, a number (a wrong one first), the same number, an undo, a hide. */
async function editChannels(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, say, words } = await lineupStart(page, lang, flowAddress('78f', lang));
  tv.editing = (edit) => applyEdit(lineup, edit);
  const newsScope = { t: 'group', src: 'src1', name: NAMES.news[lang] };
  await tab(page, 'lineup').click();
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await lineupRows(page).nth(0).click();
  await expect(lineupRows(page)).toHaveCount(100);
  await expect(editButtons(page)).toHaveCount(100);
  const acts = actions(page).getByTestId('lineup-act');
  const channel = [words['remote.addToList'], words['remote.channelRename'], words['remote.channelNumber']] as string[];
  // A locked channel (hidden, edited): no undo, its PIN on the TV; a hidden one: Show and undo.
  await editButtons(page).nth(1).click();
  await expect(acts).toHaveText([...channel, words['remote.channelShow'] as string]);
  await editButtons(page).nth(4).click();
  await expect(acts).toHaveText([...channel, words['remote.channelShow'] as string, words['remote.channelReset'] as string]);
  await editButtons(page).nth(0).click();
  await expect(acts).toHaveText([...channel, words['remote.channelHide'] as string]);
  await editsFit(page, 0, lang, `remote-edit-channel-${lang}`);

  // Rename: the form starts with the name on show and takes the focus; the new name goes; the view read again shows it, marked edited.
  await actButton(page, 'rename').click();
  const input = page.getByTestId('lineup-input');
  await expect(input).toHaveValue(`${NAMES.channel[lang]} 0`);
  await expect(input).toBeFocused();
  await expect(actions(page).locator('label')).toHaveText(words['remote.channelName'] as string);
  await expect(actions(page).locator('.phone__hint')).toHaveText(words['remote.channelNameHint'] as string);
  await editsFit(page, 0, lang, `remote-edit-rename-${lang}`);
  const name = NAMES.zero[lang];
  await input.fill(` ${name} `);
  let since = tv.lineups.length;
  await page.getByTestId('lineup-save').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'channel', change: { op: 'rename', key: 'x:src1:live:0', name } });
  await expect(actions(page)).toHaveCount(0);
  await expect(lineupRows(page).nth(0).locator('.phone__hit-name')).toHaveText(name);
  await expect(lineupRows(page).nth(0).locator('.phone__hit-meta')).toHaveText(say('remote.mark.edited'));
  await expect(editButtons(page).nth(0)).toBeFocused();
  await expect(page.getByTestId('lineup-saved')).toHaveText(words['remote.editSaved'] as string);
  expect(readsOf(tv, since)).toEqual([[newsScope, 0]]);

  // Channel number: it starts with the number on show; a wrong one says so and sends nothing; then a number (Arabic digits in Arabic).
  await editButtons(page).nth(0).click();
  await actButton(page, 'number').click();
  await expect(input).toHaveValue('1001');
  await expect(input).toHaveAttribute('inputmode', 'numeric');
  await expect(input).toHaveAttribute('dir', 'ltr');
  const edits = tv.edits.length;
  await input.fill('0');
  await page.getByTestId('lineup-save').click();
  await expect(page.getByTestId('lineup-form-error')).toHaveText(translate(lang, 'remote.channelNumberError', { min: 1, max: 9999 }));
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(tv.edits.length).toBe(edits);
  await editsFit(page, 0, lang, `remote-edit-number-${lang}`);
  await input.fill(lang === 'ar' ? '٧' : '7');
  await expect(page.getByTestId('lineup-form-error')).toHaveCount(0);
  await page.getByTestId('lineup-save').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'channel', change: { op: 'number', key: 'x:src1:live:0', number: 7 } });
  await expect(lineupRows(page).nth(0).getByTestId('lineup-num')).toHaveText('7');
  // The form's Cancel: back to "Channel number", not the first action (step 78h1).
  await editButtons(page).nth(0).click();
  await actButton(page, 'number').click();
  await page.getByTestId('lineup-form-cancel').click();
  await expect(actButton(page, 'number')).toBeFocused();
  // The number on show: nothing goes, the actions close, the focus on the row's Edit.
  await actButton(page, 'number').click();
  await page.getByTestId('lineup-save').click();
  await expect(actions(page)).toHaveCount(0);
  await expect(editButtons(page).nth(0)).toBeFocused();
  expect(tv.edits.length).toBe(edits + 1);

  // Undo my changes, now the channel is edited: its own name and number again.
  await editButtons(page).nth(0).click();
  await actButton(page, 'reset').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'channel', change: { op: 'reset', key: 'x:src1:live:0' } });
  await expect(lineupRows(page).nth(0).getByTestId('lineup-num')).toHaveText('1001');
  await expect(lineupRows(page).nth(0).locator('.phone__hit-meta')).toHaveCount(0);
  // Hidden.
  await editButtons(page).nth(0).click();
  since = tv.lineups.length;
  await actButton(page, 'hide').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'channel', change: { op: 'hide', key: 'x:src1:live:0' } });
  await expect(lineupRows(page).nth(0).locator('.phone__hit-meta')).toHaveText(say('remote.mark.hidden'));
  expect(readsOf(tv, since)).toEqual([[newsScope, 0]]);
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

/** The edits' waits and notes (step 78f2a), in `lang`: an edit on its way, the TV's locked and missing answers, a view of two pages read again. */
async function editNotes(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, say, words } = await lineupStart(page, lang, flowAddress('78f', lang));
  const newsScope = { t: 'group', src: 'src1', name: NAMES.news[lang] };
  await tab(page, 'lineup').click();
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await lineupRows(page).nth(0).click();
  await expect(lineupRows(page)).toHaveCount(100);

  // An edit on its way: every edit control waits, and a line says so, until the TV answers.
  tv.editing = null;
  await editButtons(page).nth(4).click();
  await actButton(page, 'reset').click();
  await expect(page.getByTestId('lineup-saving')).toHaveText(words['remote.editSaving'] as string);
  await expect(actButton(page, 'show')).toBeDisabled();
  await expect(page.getByTestId('lineup-cancel')).toBeDisabled();
  await expect(editButtons(page).nth(0)).toBeDisabled();
  await expect(page.getByTestId('lineup-more')).toBeDisabled();
  await fits(page, `remote-edit-saving-${lang}`);
  // Locked: the TV's PIN guards the channel; the actions stay with the note.
  tv.service.answer({ k: 'ack', re: tv.edits.at(-1)!.n, why: 'locked' });
  await expect(editNote(page)).toHaveText(words['remote.editLocked'] as string);
  await expect(page.getByTestId('lineup-saving')).toHaveCount(0);
  await expect(actButton(page, 'reset')).toBeEnabled();
  await fits(page, `remote-edit-locked-${lang}`);
  // Missing: the lineup's words.
  tv.editing = () => 'missing';
  await actButton(page, 'show').click();
  await expect(editNote(page)).toHaveText(words['remote.lineupMissing'] as string);
  await page.getByTestId('lineup-cancel').click();

  // Two pages on show: an edit on the 121st row reads both again, and the rows stay where they were.
  tv.editing = (edit) => applyEdit(lineup, edit);
  await page.getByTestId('lineup-more').click();
  await expect(lineupRows(page)).toHaveCount(150);
  const since = tv.lineups.length;
  await editButtons(page).nth(120).click();
  await actButton(page, 'hide').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'channel', change: { op: 'hide', key: 'x:src1:live:120' } });
  await expect(lineupRows(page).nth(120).locator('.phone__hit-meta')).toHaveText(`${say('remote.mark.hidden')} · ${say('remote.mark.edited')}`);
  await expect.poll(() => readsOf(tv, since)).toEqual([
    [newsScope, 0],
    [newsScope, 100],
  ]);
  await expect(lineupRows(page)).toHaveCount(150);
  await expect(page.getByTestId('lineup-more')).toBeEnabled();
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

const newList = (page: Page) => page.getByTestId('lineup-new');
const picks = (page: Page) => page.getByTestId('lineup-pick');
const LIST_ID = /^l[0-9a-z]+(-[0-9]+)?$/;

/** Home's lists edited from the phone (step 78f2b), in `lang`: each Edit, moves, renames (the default list's empty name), Delete's question, New list and its refusal, no New list at 20. */
async function editHomeLists(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, say, words } = await lineupStart(page, lang, flowAddress('78f', lang, 0x100));
  tv.editing = (edit) => applyEdit(lineup, edit);
  const favourites = words['remote.lineupFavourites'] as string;
  const weekend = NAMES.weekend[lang];
  const lists = shelfOf(page, 'lists').getByTestId('lineup-row');
  const names = shelfOf(page, 'lists').locator('[data-testid="lineup-row"] .phone__hit-name');
  const home = [
    [{ t: 'lists' }, 0],
    [{ t: 'sources' }, 0],
  ];
  await tab(page, 'lineup').click();
  await expect(lists).toHaveCount(3);
  // The lists have an Edit, the sources none; "New list" under the lists.
  await expect(editButtons(page)).toHaveCount(3);
  await expect(editButtons(page).nth(0)).toHaveAttribute('aria-label', translate(lang, 'remote.edit', { name: favourites }));
  await expect(editButtons(page).nth(1)).toHaveAttribute('aria-label', translate(lang, 'remote.edit', { name: weekend }));
  await expect(newList(page)).toHaveText(words['remote.listNew'] as string);
  await expect(newList(page)).toHaveAttribute('aria-expanded', 'false');
  expect(await shelfOf(page, 'lists').getByTestId('lineup-new').count()).toBe(1);

  // A list's actions: Rename, up but on the first, down but on the last, Delete, then Cancel.
  await editButtons(page).nth(1).click();
  const acts = actions(page).getByTestId('lineup-act');
  await expect(acts).toHaveText([words['remote.channelRename'], words['remote.moveUp'], words['remote.moveDown'], words['remote.listDelete']] as string[]);
  await editsFit(page, 1, lang, `remote-edit-list-${lang}`);
  await editButtons(page).nth(0).click();
  await expect(acts).toHaveText([words['remote.channelRename'], words['remote.moveDown'], words['remote.listDelete']] as string[]);
  await editButtons(page).nth(2).click();
  await expect(acts).toHaveText([words['remote.channelRename'], words['remote.moveUp'], words['remote.listDelete']] as string[]);

  // Moved up: the TV hears it, home is read again, the actions stay on the list where it lands.
  await editButtons(page).nth(1).click();
  let since = tv.lineups.length;
  await actButton(page, 'up').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'moveList', list: 'l2', to: 0 } });
  await expect(names).toHaveText([weekend, favourites, NAMES.empty[lang]]);
  await expect(actions(page)).toHaveAttribute('id', 'lineup-edit-0');
  await expect(actButton(page, 'rename')).toBeFocused();
  await expect.poll(() => readsOf(tv, since)).toEqual(home);
  await actButton(page, 'down').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'moveList', list: 'l2', to: 1 } });
  await expect(names).toHaveText([favourites, weekend, NAMES.empty[lang]]);
  await expect(actButton(page, 'down')).toBeFocused();

  // Rename: the form starts with the name, its hint names the default list; the name trimmed goes.
  await actButton(page, 'rename').click();
  const input = page.getByTestId('lineup-input');
  await expect(input).toHaveValue(weekend);
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('maxlength', '40');
  await expect(actions(page).locator('label')).toHaveText(words['remote.channelName'] as string);
  await expect(actions(page).locator('.phone__hint')).toHaveText(translate(lang, 'remote.listNameHint', { name: favourites }));
  await editsFit(page, 1, lang, `remote-edit-list-name-${lang}`);
  const sport = NAMES.sport[lang];
  await input.fill(`  ${sport} `);
  await page.getByTestId('lineup-save').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'rename', list: 'l2', name: sport } });
  await expect(actions(page)).toHaveCount(0);
  await expect(names.nth(1)).toHaveText(sport);
  // The default list's form starts empty; empty is its name, so nothing goes and the actions close.
  const edits = tv.edits.length;
  await editButtons(page).nth(0).click();
  await actButton(page, 'rename').click();
  await expect(input).toHaveValue('');
  await page.getByTestId('lineup-save').click();
  await expect(actions(page)).toHaveCount(0);
  expect(tv.edits.length).toBe(edits);

  // Delete asks first: its title and body, Delete and Cancel side by side, the focus on Cancel; Cancel goes back.
  await editButtons(page).nth(2).click();
  await actButton(page, 'delete').click();
  const question = page.getByTestId('lineup-question');
  await expect(question.locator('.phone__label')).toHaveText(words['remote.listDeleteTitle'] as string);
  await expect(question.locator('.phone__hint')).toHaveText(translate(lang, 'remote.listDeleteBody', { name: NAMES.empty[lang] }));
  await expect(page.getByTestId('lineup-delete')).toHaveText(words['remote.listDelete'] as string);
  // Delete in the page's danger colour (#ff6b63), not Save's accent.
  await expect(page.getByTestId('lineup-delete')).toHaveCSS('background-color', 'rgb(255, 107, 99)');
  await expect(page.getByTestId('lineup-form-cancel')).toBeFocused();
  await editsFit(page, 2, lang, `remote-edit-list-delete-${lang}`);
  await page.getByTestId('lineup-form-cancel').click();
  await expect(acts).toHaveCount(3);
  await expect(actButton(page, 'delete')).toBeFocused();
  expect(tv.edits.length).toBe(edits);
  await actButton(page, 'delete').click();
  since = tv.lineups.length;
  await page.getByTestId('lineup-delete').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'removeList', list: 'l3' } });
  await expect(lists).toHaveCount(2);
  await expect(actions(page)).toHaveCount(0);
  // The last list went: the focus on the Edit of the list now last.
  await expect(editButtons(page).nth(1)).toBeFocused();
  await expect.poll(() => readsOf(tv, since)).toEqual(home);
  // The default list's question names it.
  await editButtons(page).nth(0).click();
  await actButton(page, 'delete').click();
  await expect(question.locator('.phone__hint')).toHaveText(translate(lang, 'remote.listDeleteBody', { name: favourites }));
  await page.getByTestId('lineup-form-cancel').click();
  await page.getByTestId('lineup-cancel').click();
  await expect(editButtons(page).nth(0)).toBeFocused();

  // New list: its form opens under it, the focus in the field; Cancel closes it.
  await newList(page).click();
  await expect(newList(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(newList(page)).toHaveAttribute('aria-controls', 'lineup-edit-new');
  await expect(actions(page)).toHaveAttribute('id', 'lineup-edit-new');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await expect(actions(page).locator('.phone__hint')).toHaveText(translate(lang, 'remote.listNameHint', { name: favourites }));
  await expect(page.getByTestId('lineup-save')).toHaveText(words['remote.listCreate'] as string);
  await newListFits(page, `remote-edit-list-new-${lang}`);
  await page.getByTestId('lineup-form-cancel').click();
  await expect(actions(page)).toHaveCount(0);
  await expect(newList(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(newList(page)).toBeFocused();
  // Again: New list closes it too.
  await newList(page).click();
  await newList(page).click();
  await expect(actions(page)).toHaveCount(0);

  // Refused (a taken id, as data says): its own words under the form, which stays with the name typed.
  tv.editing = () => 'refused';
  await newList(page).click();
  const late = NAMES.lateNight[lang];
  await input.fill(late);
  await page.getByTestId('lineup-save').click();
  await expect(editNote(page)).toHaveText(words['remote.listRefused'] as string);
  await expect(input).toHaveValue(late);
  await fits(page, `remote-edit-list-refused-${lang}`);
  // Made: the actions close, home is read again with the list at the end.
  tv.editing = (edit) => applyEdit(lineup, edit);
  since = tv.lineups.length;
  await page.getByTestId('lineup-save').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toMatchObject({ kind: 'favourite', change: { op: 'newList', name: late } });
  const made = tv.edits.at(-1)!.edit;
  expect(made.kind === 'favourite' && made.change.op === 'newList' ? [made.change.id, 'key' in made.change] : null).toEqual([expect.stringMatching(LIST_ID), false]);
  await expect(names).toHaveText([favourites, sport, late]);
  await expect(lists.nth(2).locator('.phone__hit-meta')).toHaveText(say('remote.lineupCount', 0));
  await expect(actions(page)).toHaveCount(0);
  await expect(newList(page)).toBeFocused();
  await expect(page.getByTestId('lineup-saved')).toHaveText(words['remote.editSaved'] as string);
  await expect.poll(() => readsOf(tv, since)).toEqual(home);
  // An empty name: the default list's.
  await newList(page).click();
  await page.getByTestId('lineup-save').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toMatchObject({ kind: 'favourite', change: { op: 'newList', name: null } });
  await expect(lists).toHaveCount(4);

  // At 20 lists, no New list (home read again: Back from a source).
  while (lineup.favs.length < 20) lineup.favs.push({ id: `z${lineup.favs.length}`, name: `L ${lineup.favs.length}`, keys: [] });
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await lineupBack(page).click();
  await expect(lists).toHaveCount(20);
  await expect(newList(page)).toHaveCount(0);
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

/** A list's channels edited from the phone (step 78f2b), in `lang`: each row's actions, moves to the neighbour's place in the list's keys, Remove, a refusal. */
async function editListChannels(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, say, words } = await lineupStart(page, lang, flowAddress('78f', lang, 0x100));
  tv.editing = (edit) => applyEdit(lineup, edit);
  const weekend = { t: 'list', id: 'l2' };
  const nameOf = (i: number): string => `${NAMES.channel[lang]} ${i}`;
  const names = page.locator('[data-testid="lineup-row"] .phone__hit-name');
  const nums = page.getByTestId('lineup-num');
  await tab(page, 'lineup').click();
  await shelfOf(page, 'lists').getByTestId('lineup-row').nth(1).click();
  // Its keys: 3, 5, one no source has, 8: three rows numbered by place.
  await expect(names).toHaveText([nameOf(3), nameOf(5), nameOf(8)]);
  await expect(nums).toHaveText(['1', '2', '4']);
  await expect(editButtons(page)).toHaveCount(3);
  const acts = actions(page).getByTestId('lineup-act');
  await editButtons(page).nth(0).click();
  await expect(acts).toHaveText([words['remote.moveDown'], words['remote.listRemove']] as string[]);
  await editButtons(page).nth(2).click();
  await expect(acts).toHaveText([words['remote.moveUp'], words['remote.listRemove']] as string[]);
  await editButtons(page).nth(1).click();
  await expect(acts).toHaveText([words['remote.moveUp'], words['remote.moveDown'], words['remote.listRemove']] as string[]);
  await editsFit(page, 1, lang, `remote-edit-list-channel-${lang}`);

  // Down: to the next row's place (4th), past the key no source has; the actions stay on it, now the last.
  let since = tv.lineups.length;
  await actButton(page, 'down').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'move', list: 'l2', key: 'x:src1:live:5', to: 3 } });
  await expect(names).toHaveText([nameOf(3), nameOf(8), nameOf(5)]);
  await expect(nums).toHaveText(['1', '3', '4']);
  await expect(actions(page)).toHaveAttribute('id', 'lineup-edit-2');
  await expect(actButton(page, 'up')).toBeFocused();
  expect(readsOf(tv, since)).toEqual([[weekend, 0]]);
  // Up: to the row above's place (3rd).
  await actButton(page, 'up').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'move', list: 'l2', key: 'x:src1:live:5', to: 2 } });
  await expect(names).toHaveText([nameOf(3), nameOf(5), nameOf(8)]);
  await expect(nums).toHaveText(['1', '3', '4']);
  await expect(actButton(page, 'up')).toBeFocused();

  // Remove: gone from the list, the actions closed.
  await editButtons(page).nth(0).click();
  since = tv.lineups.length;
  await actButton(page, 'remove').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'remove', list: 'l2', key: 'x:src1:live:3' } });
  await expect(names).toHaveText([nameOf(5), nameOf(8)]);
  await expect(nums).toHaveText(['2', '3']);
  await expect(actions(page)).toHaveCount(0);
  await expect(editButtons(page).nth(0)).toBeFocused();
  // The list's total counts its keys (3), the key no source has among them: the re-read asks past the two rows, and that page is empty.
  await expect.poll(() => readsOf(tv, since)).toEqual([
    [weekend, 0],
    [weekend, 2],
  ]);

  // Refused: the TV's words, the actions kept.
  tv.editing = () => 'refused';
  await editButtons(page).nth(1).click();
  await actButton(page, 'remove').click();
  await expect(editNote(page)).toHaveText(words['remote.editRefused'] as string);
  await expect(acts).toHaveCount(2);
  await page.getByTestId('lineup-cancel').click();
  // The last rows removed (step 78h1): the list's heading takes the focus, no pencil left.
  tv.editing = (edit) => applyEdit(lineup, edit);
  for (const left of [1, 0]) {
    await editButtons(page).nth(0).click();
    await actButton(page, 'remove').click();
    await expect(names).toHaveCount(left);
  }
  await expect(lineupTitle(page)).toBeFocused();
  // Home counts the list's keys: the one no source has.
  await lineupBack(page).click();
  await expect(shelfOf(page, 'lists').getByTestId('lineup-row').nth(1).locator('.phone__hit-meta')).toHaveText(say('remote.lineupCount', 1));
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

/** A group's channel added to a list from the phone (step 78f2b), in `lang`: the picker read when it opens, a refusal, an add, a new list with the channel, Cancel, a failed read, no New list at 20. */
async function editPicker(page: Page, lang: Lang): Promise<void> {
  const { tv, lineup, net, say, words } = await lineupStart(page, lang, flowAddress('78f', lang, 0x100));
  tv.editing = (edit) => applyEdit(lineup, edit);
  const newsScope = { t: 'group', src: 'src1', name: NAMES.news[lang] };
  const favourites = words['remote.lineupFavourites'] as string;
  await tab(page, 'lineup').click();
  await shelfOf(page, 'sources').getByTestId('lineup-row').nth(0).click();
  await lineupRows(page).nth(0).click();
  await expect(lineupRows(page)).toHaveCount(100);

  // "Add to a list" first: the picker in place of the actions, its title focused, a line until the lists come.
  await editButtons(page).nth(0).click();
  await expect(actButton(page, 'pick')).toHaveText(words['remote.addToList'] as string);
  tv.lining = null;
  const since = tv.lineups.length;
  await actButton(page, 'pick').click();
  const picker = page.getByTestId('lineup-picker');
  await expect(picker.locator('.phone__pick-title')).toHaveText(words['remote.addToList'] as string);
  await expect(picker.locator('.phone__pick-title')).toBeFocused();
  await expect(page.getByTestId('lineup-pick-line')).toHaveText(words['remote.lineupReading'] as string);
  await expect.poll(() => readsOf(tv, since)).toEqual([[{ t: 'lists' }, 0]]);
  tv.lining = lineup.answer;
  tv.service.answer(lineup.answer(tv.lineups.at(-1)!));
  await expect(picks(page)).toHaveCount(3);
  await expect(page.getByTestId('lineup-pick-line')).toHaveCount(0);
  await expect(picks(page).locator('.phone__hit-name')).toHaveText([favourites, NAMES.weekend[lang], NAMES.empty[lang]]);
  await expect(picks(page).locator('.phone__hit-meta')).toHaveText([say('remote.lineupCount', 2), say('remote.lineupCount', 4), say('remote.lineupCount', 0)]);
  await expect(page.getByTestId('lineup-pick-new')).toHaveText(words['remote.listNew'] as string);
  await expect(page.getByTestId('lineup-form-cancel')).toHaveText(words['remote.editCancel'] as string);
  // The view's rows stay as they are: the lists' read is the picker's alone.
  await expect(lineupRows(page)).toHaveCount(100);
  await editsFit(page, 0, lang, `remote-edit-picker-${lang}`);

  // The channel is in the first list already: refused, in its own words, the picker kept.
  await picks(page).nth(0).click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'add', list: 'l1', key: 'x:src1:live:0' } });
  await expect(editNote(page)).toHaveText(words['remote.addRefused'] as string);
  await expect(picks(page)).toHaveCount(3);
  await fits(page, `remote-edit-picker-refused-${lang}`);
  // Added to the empty list: the actions close, the view is read again, the row a favourite now.
  let reads = tv.lineups.length;
  await picks(page).nth(2).click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toEqual({ kind: 'favourite', change: { op: 'add', list: 'l3', key: 'x:src1:live:0' } });
  await expect(actions(page)).toHaveCount(0);
  await expect(lineupRows(page).nth(0).locator('.phone__hit-meta')).toHaveText(say('remote.mark.fav'));
  await expect(editButtons(page).nth(0)).toBeFocused();
  expect(readsOf(tv, reads)).toEqual([[newsScope, 0]]);

  // Cancel goes back to the actions, the focus on "Add to a list".
  await editButtons(page).nth(2).click();
  await actButton(page, 'pick').click();
  await expect(picks(page)).toHaveCount(3);
  await page.getByTestId('lineup-form-cancel').click();
  await expect(actButton(page, 'pick')).toBeFocused();
  // A new list with the channel in it: the name form, "Create list".
  await actButton(page, 'pick').click();
  await expect(picks(page).nth(2).locator('.phone__hit-meta')).toHaveText(say('remote.lineupCount', 1));
  // The picker's New list: its Cancel goes back to the actions, the focus on "Add to a list" (step 78h1).
  await page.getByTestId('lineup-pick-new').click();
  await page.getByTestId('lineup-form-cancel').click();
  await expect(actButton(page, 'pick')).toBeFocused();
  await actButton(page, 'pick').click();
  await expect(picks(page)).toHaveCount(3);
  await page.getByTestId('lineup-pick-new').click();
  const input = page.getByTestId('lineup-input');
  await expect(input).toBeFocused();
  await expect(page.getByTestId('lineup-save')).toHaveText(words['remote.listCreate'] as string);
  await editsFit(page, 2, lang, `remote-edit-picker-new-${lang}`);
  const kids = NAMES.kids[lang];
  await input.fill(kids);
  reads = tv.lineups.length;
  await page.getByTestId('lineup-save').click();
  await expect.poll(() => tv.edits.at(-1)?.edit).toMatchObject({ kind: 'favourite', change: { op: 'newList', name: kids, key: 'x:src1:live:2' } });
  const made = tv.edits.at(-1)!.edit;
  expect(made.kind === 'favourite' && made.change.op === 'newList' ? made.change.id : null).toMatch(LIST_ID);
  await expect(actions(page)).toHaveCount(0);
  await expect(lineupRows(page).nth(2).locator('.phone__hit-meta')).toHaveText(say('remote.mark.fav'));
  await expect(editButtons(page).nth(2)).toBeFocused();
  expect(readsOf(tv, reads)).toEqual([[newsScope, 0]]);
  expect(lineup.favs.map((l) => l.name)).toEqual([null, NAMES.weekend[lang], NAMES.empty[lang], kids]);

  // The lists not read: the lineup's words under the picker, no line, no lists.
  tv.lining = (body) => (body.of.t === 'lists' ? { k: 'ack', re: body.n, why: 'refused' } : lineup.answer(body));
  await editButtons(page).nth(3).click();
  await actButton(page, 'pick').click();
  await expect(editNote(page)).toHaveText(words['remote.searchRefused'] as string);
  await expect(picks(page)).toHaveCount(0);
  await expect(page.getByTestId('lineup-pick-line')).toHaveCount(0);
  await expect(page.getByTestId('lineup-pick-new')).toHaveCount(0);
  await page.getByTestId('lineup-form-cancel').click();
  // At 20 lists, no New list in the picker.
  tv.lining = lineup.answer;
  while (lineup.favs.length < 20) lineup.favs.push({ id: `z${lineup.favs.length}`, name: `L ${lineup.favs.length}`, keys: [] });
  await actButton(page, 'pick').click();
  await expect(picks(page)).toHaveCount(20);
  await expect(page.getByTestId('lineup-pick-new')).toHaveCount(0);
  await net.check(tv.room, await seatOf(page, tv.room));
  tv.close();
}

test('the edits of lists: moved, renamed, deleted after a question, a new one, none past 20 (step 78f2b)', async ({ page }) => {
  await editHomeLists(page, 'en');
});

test('the edits of a list’s channels: moved by their places, removed (step 78f2b)', async ({ page }) => {
  await editListChannels(page, 'en');
});

test('the edits: a channel added to a list from the picker, or to a new one (step 78f2b)', async ({ page }) => {
  await editPicker(page, 'en');
});

test('the edits: a source’s groups shown and moved, a refusal (step 78f2a)', async ({ page }) => {
  await editGroups(page, 'en');
});

test('the edits: a group’s channels renamed, numbered, undone and hidden (step 78f2a)', async ({ page }) => {
  await editChannels(page, 'en');
});

test('the edits: an edit on its way, the TV’s notes, two pages read again (step 78f2a)', async ({ page }) => {
  await editNotes(page, 'en');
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
  await padLooks(page);
  // A key the TV refuses: the line says so until the TV takes one.
  tv.refusing = true;
  await padKey(page, 'DOWN').click();
  await expect(keyNote(page)).toHaveText(EN['remote.keyRefused']);
  await fits(page, 'remote-pad-refused-en');
  tv.refusing = false;
  await padKey(page, 'DOWN').click();
  await expect(keyNote(page)).toHaveCount(0);
  expect(tv.keys.slice(-2)).toEqual(['DOWN', 'DOWN']);

  // A held key (step 78h2): the keys it sent, and the hold's length as the page timed it.
  const held = async (key: string, ms: number): Promise<{ keys: string[]; most: number }> => {
    const before = tv.keys.length;
    await page.evaluate(() => {
      const w = window as unknown as { holdAt: number[] };
      w.holdAt = [];
      for (const type of ['pointerdown', 'pointerup']) document.addEventListener(type, () => w.holdAt.push(performance.now()), { capture: true, once: true });
    });
    const box = (await padKey(page, key).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(ms);
    await page.mouse.up();
    // Time for any key on its way to arrive, then none after it.
    await page.waitForTimeout(500);
    const keys = tv.keys.slice(before);
    await page.waitForTimeout(1_000);
    expect(tv.keys.slice(before)).toEqual(keys);
    const [down, up] = await page.evaluate(() => (window as unknown as { holdAt: number[] }).holdAt);
    // The first at 400 ms, then one per 150 ms at most.
    return { keys, most: 1 + Math.floor((up! - down! - 400) / 150) };
  };
  const downs = await held('DOWN', 1_200);
  expect(downs.keys.length).toBeGreaterThanOrEqual(3);
  expect(downs.keys.length).toBeLessThanOrEqual(downs.most);
  expect(new Set(downs.keys)).toEqual(new Set(['DOWN']));
  expect((await held('OK', 1_200)).keys).toEqual(['OK']);
  expect((await held('CH_UP', 200)).keys).toEqual(['CH_UP']);
  // A long press opens no menu.
  expect(await padKey(page, 'DOWN').evaluate((el) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))).toBe(false);
  /** Holds `key` until it reached the TV twice, then `end`s the hold some other way than the pointer's up. */
  const endedBy = async (key: string, end: () => Promise<void>): Promise<void> => {
    const before = tv.keys.length;
    const box = (await padKey(page, key).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(() => tv.keys.length - before).toBeGreaterThanOrEqual(2);
    await end();
    // At most the one key on its way when the hold ended.
    const sent = tv.keys.length;
    await page.waitForTimeout(1_000);
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(tv.keys.length - sent).toBeLessThanOrEqual(1);
    expect(new Set(tv.keys.slice(before))).toEqual(new Set([key]));
  };
  // The link down: no key once it's back, the pointer still down.
  await endedBy('UP', async () => {
    tv.away();
    await expect(padKey(page, 'UP')).toBeDisabled();
    tv.back();
    await expect(padKey(page, 'UP')).toBeEnabled();
  });
  // The page hidden.
  await endedBy('LEFT', async () => {
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  });
  await page.evaluate(() => {
    delete (document as unknown as { visibilityState?: string }).visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
  // The pointer off the key (its up elsewhere: no click comes).
  await endedBy('RIGHT', () => page.mouse.move(5, 5));
  // A keyboard's Enter after it is one key.
  const typed = tv.keys.length;
  await padKey(page, 'RIGHT').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => tv.keys.slice(typed)).toEqual(['RIGHT']);
  // The browser's own cancel (a scroll that took the pointer).
  await endedBy('CH_DOWN', () => padKey(page, 'CH_DOWN').dispatchEvent('pointercancel'));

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

  // The language switches in place and keeps the fragment (a reload must find the room): the other three, each a button in its own name.
  await expect(page.getByTestId('lang').locator('button')).toHaveText(otherLangs('en').map((other) => LANG_NAMES[other]));
  await page.getByTestId('lang-ar').click();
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

for (const [lang, locale] of [
  ['fr', 'fr-CA'],
  ['es', 'es-US'],
] as const) {
  test.describe(`in ${lang === 'fr' ? 'French' : 'Spanish'} (step 84e2)`, () => {
    test.use({ locale });

    test('the pad: the page’s words, the other three languages, fitting at 412 and 320; the switch keeps the room', async ({ page }) => {
      const tv = await Tv.open('en');
      await page.goto(tv.qrPath);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(tv.service.take((await tv.hello(1)).session)).toBe(true);
      await expect(remote(page)).toHaveAttribute('data-view', 'connected');
      await expect(remote(page)).toHaveAttribute('dir', 'ltr');
      await expect(status(page)).toHaveText(translate(lang, 'remote.up'));
      await expect(pad(page)).toHaveAttribute('aria-label', translate(lang, 'remote.pad'));
      await expect(padKey(page, 'UP')).toHaveAttribute('aria-label', translate(lang, 'remote.key.UP'));
      await expect(padKey(page, 'CH_UP')).toHaveText(translate(lang, 'remote.chUp'));
      await expect(page.getByTestId('lang').locator('button')).toHaveText(otherLangs(lang).map((other) => LANG_NAMES[other]));
      await fits(page, `remote-pad-${lang}`);
      // To the fourth language in place: the room and its seat stay.
      const next = lang === 'fr' ? 'es' : 'fr';
      await page.getByTestId(`lang-${next}`).click();
      await expect(page.locator('html')).toHaveAttribute('lang', next);
      await expect(status(page)).toHaveText(translate(next, 'remote.up'));
      expect(new URL(page.url()).search).toBe(`?lang=${next}`);
      expect(new URL(page.url()).hash).toBe(`#r=${tv.room}&k=${tv.key}`);
      await padKey(page, 'OK').click();
      await expect.poll(() => tv.keys).toEqual(['OK']);
      tv.close();
    });
  });
}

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
  await expect(page.getByTestId('code-how')).toHaveText(EN['remote.codeBody']);
  // A browser has its own Back (step 96x).
  await expect(page.getByTestId('code-tvs')).toHaveCount(0);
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

/** The helper's rooms (step 79a3): a /64 per language, so the runs' opens don't share a limit. */
const helperAddress = (lang: Lang): string => flowAddress('79a3', lang, lang === 'ar' ? 0x80 : 0);
const helper = (page: Page) => page.getByTestId('helper');
const helperStatus = (page: Page) => page.getByTestId('helper-status');
const helperName = (page: Page) => page.getByTestId('helper-name');
/** Names of the most characters a `trust` carries (`RELAY_HELPER_NAME_MAX`, 30). */
const HELPER_NAMES = {
  en: "Noor's phone in the kitchen 22",
  ar: 'هاتف نور في مطبخ البيت الكبير1',
  fr: 'Téléphone de Noor à la cuisine',
  es: 'Teléfono de Noor en la cocina2',
} as const;
const HELPER_NOTES: ReadonlyArray<readonly [RelayAckReason, MessageKey]> = [
  ['refused', 'remote.helperRefused'],
  ['busy', 'remote.helperBusy'],
  ['locked', 'remote.searchLocked'],
  ['full', 'remote.helperFull'],
];

/** The browser's event that the page can be installed, as Chrome on Android fires it (Playwright's never does): its ask only counts. */
async function offerInstall(page: Page): Promise<void> {
  await page.evaluate(() => {
    const counted = window as Window & { installAsks?: number };
    counted.installAsks = 0;
    const prompt = (): Promise<void> => {
      counted.installAsks = (counted.installAsks ?? 0) + 1;
      return Promise.resolve();
    };
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt }));
  });
}
const installAsks = (page: Page): Promise<number | undefined> => page.evaluate(() => (window as Window & { installAsks?: number }).installAsks);

/** A phone taken by a new TV room of the helper's /64, in `lang`. */
async function helperStart(page: Page, lang: Lang): Promise<{ tv: Tv; sas: string }> {
  const tv = await Tv.open(lang, helperAddress(lang));
  await page.goto(tv.qrPath);
  const hello = await tv.hello(1);
  expect(tv.service.take(hello.session)).toBe(true);
  await expect(remote(page)).toHaveAttribute('data-view', 'connected');
  return { tv, sas: hello.sas };
}

/**
 * "Keep this phone as a helper" (step 79a3) against the scripted TV, in `lang`. Each room lives 30 s
 * on the e2e relay: the form and the TV's notes in one, Allow in a second, refused storage in a third.
 */
async function helperFlow(page: Page, lang: Lang): Promise<void> {
  const say = (key: MessageKey): string => translate(lang, key);
  const name = HELPER_NAMES[lang];
  expect(name).toHaveLength(30);
  const open = page.getByTestId('helper-open');

  const first = await helperStart(page, lang);
  try {
    await expect(open).toHaveText(say('remote.helper'));
    await fits(page, `remote-helper-button-${lang}`);
    await open.click();
    await expect(helper(page)).toHaveAttribute('data-step', 'form');
    await expect(page.getByTestId('helper-title')).toBeFocused();
    await expect(page.getByTestId('panel-pad')).toHaveCount(0);
    // A Pixel 7's browser says Android.
    await expect(helperName(page)).toHaveValue(say('remote.helperName.android'));
    await expect(page.getByTestId('helper-hint')).toHaveText(say('remote.helperNameHint'));
    await fits(page, `remote-helper-form-${lang}`);
    // A blank name: its error, and nothing goes.
    await helperName(page).fill('   ');
    await page.getByTestId('helper-ask').click();
    await expect(page.getByTestId('helper-hint')).toHaveText(say('remote.helperNameError'));
    await expect(helperName(page)).toHaveAttribute('aria-invalid', 'true');
    await fits(page, `remote-helper-blank-${lang}`);
    // Cancel: the tabs again, the focus on the button.
    await page.getByTestId('helper-cancel').click();
    await expect(page.getByTestId('panel-pad')).toBeVisible();
    await expect(open).toBeFocused();
    expect(first.tv.trusts).toEqual([]);

    // Asked with the longest name: the six digits while the TV asks, then each of its notes, and "Try again".
    await open.click();
    await helperName(page).fill(name);
    await page.getByTestId('helper-ask').click();
    for (const [i, [why, key]] of HELPER_NOTES.entries()) {
      await expect(helper(page)).toHaveAttribute('data-step', 'asking');
      await expect.poll(() => first.tv.trusts.length).toBe(i + 1);
      expect(first.tv.trusts[i]).toEqual({ k: 'trust', n: expect.any(Number), name });
      if (i === 0) {
        await expect(helper(page).getByTestId('sas')).toHaveText(grouped(first.sas));
        await expect(helperStatus(page)).toHaveText(say('remote.helperWaiting'));
        await fits(page, `remote-helper-asking-${lang}`);
      }
      first.tv.service.answer({ k: 'ack', re: first.tv.trusts[i]!.n, why });
      await expect(helper(page)).toHaveAttribute('data-note', why);
      await expect(helperStatus(page)).toHaveText(say(key));
      if (why === 'full') await fits(page, `remote-helper-full-${lang}`);
      if (why !== 'full') await page.getByTestId('helper-again').click();
    }
    // Back: the tabs, the focus on the button; nothing kept.
    await page.getByTestId('helper-back').click();
    await expect(open).toBeFocused();
    expect(await keptTvs(page)).toEqual([]);
  } finally {
    first.tv.close();
  }

  // A second room: Allow keeps the TV's helper key on the phone, and the TV lists the phone.
  const second = await helperStart(page, lang);
  try {
    await open.click();
    await helperName(page).fill(name);
    await page.getByTestId('helper-ask').click();
    await expect.poll(() => second.tv.trusts.length).toBe(1);
    expect(await second.tv.service.trust(second.tv.trusts[0]!.n, 'webos')).toBe('trusted');
    await expect(helper(page)).toHaveAttribute('data-step', 'done');
    await expect(helperStatus(page)).toHaveText(say('remote.helperDone'));
    await fits(page, `remote-helper-done-${lang}`);
    const kept = await keptTvs(page);
    expect(kept).toEqual([
      {
        id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
        sk: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
        pk: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
        tvKey: toBase64Url(second.tv.helperPair.publicKey),
        tv: 'webos',
        // The door's name from the TV's helper secret (step 79b2a).
        door: toBase64Url(relayDoorName(relayDoorKey(second.tv.helperPair.secretKey))),
        added: expect.any(Number),
      },
    ]);
    expect((await second.tv.service.helpers()).map((phone) => phone.name)).toEqual([name]);
    // The browser says the page can go on the home screen (step 96x): the button, one ask, then gone with the focus kept.
    await expect(page.getByTestId('install')).toHaveCount(0);
    await offerInstall(page);
    await expect(page.getByTestId('install')).toHaveText(say('install.add'));
    await fits(page, `remote-helper-install-${lang}`);
    await page.getByTestId('install').click();
    await expect(page.getByTestId('install')).toHaveCount(0);
    expect(await installAsks(page)).toBe(1);
    await expect(page.getByTestId('helper-title')).toBeFocused();
    await page.getByTestId('helper-finish').click();
    await expect(open).toBeFocused();
  } finally {
    second.tv.close();
  }

  // A third, in a browser that won't open IndexedDB: nothing goes, and the page says so.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('Refused', 'SecurityError');
      },
    });
  });
  const third = await helperStart(page, lang);
  try {
    await open.click();
    await page.getByTestId('helper-ask').click();
    await expect(helper(page)).toHaveAttribute('data-note', 'storage');
    await expect(helperStatus(page)).toHaveText(say('remote.helperStorage'));
    await expect(page.getByTestId('helper-again')).toHaveCount(0);
    await fits(page, `remote-helper-storage-${lang}`);
    expect(third.tv.trusts).toEqual([]);
  } finally {
    third.tv.close();
  }
}

test('the remote on the home screen: Chromium finds nothing missing on /h and /r, and /p has no app (step 96x)', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  for (const path of ['/h?lang=ar', '/r?lang=ar']) {
    await page.goto(path);
    const { url, errors, data } = await cdp.send('Page.getAppManifest');
    expect(new URL(url).pathname + new URL(url).search, path).toBe('/remote.webmanifest?lang=ar');
    expect(errors, path).toEqual([]);
    expect(JSON.parse(data!), path).toMatchObject({ start_url: '/h?lang=ar', display: 'standalone', name: translate('ar', 'install.name') });
    // The icons are read and measured too. A test's own context counts as a private window.
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    expect(installabilityErrors.map((error) => error.errorId).filter((id) => id !== 'in-incognito'), path).toEqual([]);
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Lablo');
    // Another language on the page: the app a phone installs now speaks it.
    await page.getByTestId('lang-en').click();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/remote.webmanifest?lang=en');
  }
  for (const size of [192, 512]) {
    const icon = await page.request.get(`/remote-icon/${size}`);
    expect([icon.status(), icon.headers()['content-type']]).toEqual([200, 'image/png']);
    const png = await icon.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
  await page.goto('/p');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 14'].userAgent });

  test('Safari says how to add it, before the TV is asked and on /h; the app there takes the typed code (step 96x)', async ({ page }) => {
    const { tv } = await helperStart(page, 'en');
    try {
      await page.getByTestId('helper-open').click();
      await expect(helperName(page)).toHaveValue(EN['remote.helperName.iphone']);
      await expect(page.getByTestId('install-ios')).toHaveText(EN['install.ios']);
      await fits(page, 'remote-helper-form-iphone-en');
    } finally {
      tv.close();
    }
    for (const lang of ['en', 'ar', 'fr', 'es'] as const) {
      await page.goto(`/h?lang=${lang}`);
      await expect(page.getByTestId('tvs-empty')).toHaveText(translate(lang, 'helper.tvs.empty'));
      await expect(page.getByTestId('tvs-how')).toHaveText(translate(lang, 'helper.tvs.emptyHow'));
      await expect(page.getByTestId('install-ios')).toHaveText(translate(lang, 'install.ios'));
      await fits(page, `helper-page-iphone-${lang}`);
    }

    // Opened from the Home Screen: only the typed code, and the way back to the list.
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    for (const lang of ['en', 'ar', 'fr', 'es'] as const) {
      await page.goto(`/h?lang=${lang}`);
      await expect(page.getByTestId('tvs-how')).toHaveText(translate(lang, 'helper.tvs.emptyApp'));
      await expect(page.getByTestId('install-ios')).toHaveCount(0);
      await expect(page.getByTestId('tvs-code')).toHaveText(translate(lang, 'helper.tvs.typeCode'));
      await fits(page, `helper-page-app-${lang}`);
      await page.getByTestId('tvs-code').click();
      await expect(page).toHaveURL(new RegExp(`/r\\?lang=${lang}$`));
      await expect(remote(page)).toHaveAttribute('data-view', 'code');
      await expect(page.getByTestId('code-how')).toHaveText(translate(lang, 'helper.tvs.emptyApp'));
      await expect(page.getByTestId('code-tvs')).toHaveText(translate(lang, 'helper.tvs.back'));
      const [connect, back] = await Promise.all(['code-submit', 'code-tvs'].map((id) => page.getByTestId(id).boundingBox()));
      expect(back!.y - (connect!.y + connect!.height), 'the two buttons apart').toBeGreaterThanOrEqual(8);
      await fits(page, `remote-code-app-${lang}`);
      await page.getByTestId('code-tvs').click();
      await expect(page).toHaveURL(new RegExp(`/h\\?lang=${lang}$`));
    }
  });
});

test('keep this phone as a helper: the form, the digits while the TV asks, its notes, Allow kept on the phone, refused storage (step 79a3)', async ({ page }) => {
  test.setTimeout(120_000);
  await helperFlow(page, 'en');
});

test.describe('in Arabic', () => {
  test.use({ locale: 'ar-SA' });

  test('keep this phone as a helper, in Arabic (step 79a3)', async ({ page }) => {
    test.setTimeout(120_000);
    await helperFlow(page, 'ar');
  });

  test('the search, in Arabic (step 78d)', async ({ page }) => {
    await searchFlow(page, 'ar');
  });

  test('the lineup, in Arabic (step 78e2)', async ({ page }) => {
    await lineupBrowse(page, 'ar');
  });

  test('the lineup’s moves, in Arabic (step 78e2)', async ({ page }) => {
    await lineupMoves(page, 'ar');
  });

  test('the lineup’s lists, in Arabic (step 78e2)', async ({ page }) => {
    await lineupLists(page, 'ar');
  });

  test('the edits of groups, in Arabic (step 78f2a)', async ({ page }) => {
    await editGroups(page, 'ar');
  });

  test('the edits of channels, in Arabic (step 78f2a)', async ({ page }) => {
    await editChannels(page, 'ar');
  });

  test('the edits of lists, in Arabic (step 78f2b)', async ({ page }) => {
    await editHomeLists(page, 'ar');
  });

  test('the edits of a list’s channels, in Arabic (step 78f2b)', async ({ page }) => {
    await editListChannels(page, 'ar');
  });

  test('the picker, in Arabic (step 78f2b)', async ({ page }) => {
    await editPicker(page, 'ar');
  });

  test('the edits’ waits and notes, in Arabic (step 78f2a)', async ({ page }) => {
    await editNotes(page, 'ar');
  });

  test('the box, in Arabic (step 78c)', async ({ page }) => {
    await boxFlow(page, 'ar');
  });

  test('the TV declines, “Try again”, the TV takes; a reload keeps the seat; another phone is turned away', async ({ page, browser, baseURL }) => {
    // A /64 of its own (step 95c): from 127.0.0.1 it shared that address's 10 opens a minute with
    // every other test's default address ("no room: rate"); a repeat (`--repeat-each`) moves up one.
    const tv = await Tv.open('ar', flowAddress('78a1', 'ar', test.info().repeatEachIndex));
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
    await padLooks(page);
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

for (const [lang, locale] of [
  ['fr', 'fr-CA'],
  ['es', 'es-US'],
] as const) {
  const language = lang === 'fr' ? 'French' : 'Spanish';
  test.describe(`in ${language}, the tabs (step 84f2)`, () => {
    test.use({ locale });

    test(`keep this phone as a helper, in ${language} (step 79a3)`, async ({ page }) => {
      test.setTimeout(120_000);
      await helperFlow(page, lang);
    });

    test(`the box, in ${language} (step 78c)`, async ({ page }) => {
      await boxFlow(page, lang);
    });

    test(`the search, in ${language} (step 78d)`, async ({ page }) => {
      await searchFlow(page, lang);
    });

    test(`the lineup, in ${language} (step 78e2)`, async ({ page }) => {
      await lineupBrowse(page, lang);
    });

    test(`the lineup’s moves, in ${language} (step 78e2)`, async ({ page }) => {
      await lineupMoves(page, lang);
    });

    test(`the lineup’s lists, in ${language} (step 78e2)`, async ({ page }) => {
      await lineupLists(page, lang);
    });

    test(`the edits of groups, in ${language} (step 78f2a)`, async ({ page }) => {
      await editGroups(page, lang);
    });

    test(`the edits of channels, in ${language} (step 78f2a)`, async ({ page }) => {
      await editChannels(page, lang);
    });

    test(`the edits’ waits and notes, in ${language} (step 78f2a)`, async ({ page }) => {
      await editNotes(page, lang);
    });

    test(`the edits of lists, in ${language} (step 78f2b)`, async ({ page }) => {
      await editHomeLists(page, lang);
    });

    test(`the edits of a list’s channels, in ${language} (step 78f2b)`, async ({ page }) => {
      await editListChannels(page, lang);
    });

    test(`the picker, in ${language} (step 78f2b)`, async ({ page }) => {
      await editPicker(page, lang);
    });

    test(`the typed code’s field and its errors, in ${language} (step 78a2a)`, async ({ page }) => {
      await page.goto('/r');
      await expect(remote(page)).toHaveAttribute('data-view', 'code');
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(remote(page)).toHaveAttribute('dir', 'ltr');
      await expect(page.locator('h1')).toHaveText(translate(lang, 'remote.codeTitle'));
      await expect(page.getByTestId('code-submit')).toHaveText(translate(lang, 'remote.codeContinue'));
      await fits(page, `remote-code-${lang}`);
      await typeCode(page, '7K3M');
      await expect(codeError(page)).toHaveAttribute('data-error', 'format');
      await fits(page, `remote-code-format-${lang}`);
      // The server's answers, routed here (the English test asks the server itself): no TV shows the code, too many tries, no network.
      await page.route('**/v1/remote/*', (route) => route.fulfill({ status: 404, json: { error: 'gone' } }), { times: 1 });
      await typeCode(page, 'ZZZZZZZZ');
      await expect(codeError(page)).toHaveAttribute('data-error', 'unknown');
      await expect(codeError(page)).toHaveText(translate(lang, 'code.unknown'));
      await fits(page, `remote-code-unknown-${lang}`);
      await page.route('**/v1/remote/*', (route) => route.fulfill({ status: 429, headers: { 'retry-after': '120' }, json: { error: 'rate_limited' } }), { times: 1 });
      await typeCode(page, 'YYYYYYYY');
      await expect(codeError(page)).toHaveAttribute('data-error', 'limited');
      await expect(codeError(page)).toHaveText(translate(lang, 'error.limited', { n: 2 }));
      await fits(page, `remote-code-limited-${lang}`);
      await page.route('**/v1/remote/*', (route) => route.abort(), { times: 1 });
      await typeCode(page, 'XXXXXXXX');
      await expect(codeError(page)).toHaveAttribute('data-error', 'network');
      await expect(codeError(page)).toHaveText(translate(lang, 'error.network'));
      await fits(page, `remote-code-network-${lang}`);
    });
  });
}
