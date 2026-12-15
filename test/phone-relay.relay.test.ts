/**
 * The phone's relay client (RELAY step 77d1, ADR-017 "The phone's client") against the relay under a
 * real `wrangler dev` (apps/relay/test/global-setup.relay.ts), with the TV's real client on the other
 * end, both on Node's WebSocket: the handshake with the same six digits, take, a key, a page the TV
 * cut, a burst of keys past the relay's 100-frame bucket (only the phone's pacing keeps it from a
 * 4008), the phone's own reconnect with the session going on, and the room's end reaching both.
 * apps/web/test/phone-relay.test.ts covers the client in detail over fakes, and
 * test/phone-relay-tv.test.ts beside the TV's client over an in-memory relay. Both clients' sockets
 * ping as they open and get the runtime's pong (step 78b2), so the room's end reaches them at once.
 *
 * One open (the address has 10 a minute: 2 + 1 + 1 + 6 before the relay file's last test, which
 * vitest.relay.config.ts runs last). The room lives `TEST_TTL_MS`, so the steps before its end are quick.
 */
import type { RelayEvents, RelaySocket } from '@lablo/data';
import { RelayService, fetchTransport } from '@lablo/data';
import type { RelayRow } from '@lablo/protocol/relay-frames';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { TEST_TTL_MS } from '../apps/relay/test/global-setup.relay';
import type { PhoneOutcome, PhoneRelayEvents, PhoneSocket } from '../apps/web/src/remote/phone-relay';
import { PhoneRelay, newPhoneSeatKey } from '../apps/web/src/remote/phone-relay';
import type { Beats } from './relay-heartbeat';
import { countBeats } from './relay-heartbeat';

const base = inject('relayUrl');

type TvEvent = { [K in keyof RelayEvents]: { name: K; value: RelayEvents[K] } }[keyof RelayEvents];
type PhoneEvent = { [K in keyof PhoneRelayEvents]: { name: K; value: PhoneRelayEvents[K] } }[keyof PhoneRelayEvents];

/** Keys sent in a row: with the frames before them, past the relay's bucket of 100. */
const BURST = 120;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function until(what: string, check: () => boolean, timeoutMs = 5000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

const opened: { close(): void }[] = [];
afterEach(() => {
  for (const client of opened.splice(0)) client.close();
});

describe("the phone's client under wrangler dev", () => {
  it("joins the TV's room, shares its six digits, carries a key, a page and a paced burst, keeps its session across its reconnect, and ends at the room's time", async () => {
    const tvEvents: TvEvent[] = [];
    let manual = false;
    const tvBeats: Beats[] = [];
    const tv: RelayService = new RelayService({
      transport: fetchTransport(),
      socket: (url) => {
        const ws = new WebSocket(url);
        tvBeats.push(countBeats(ws));
        return ws as unknown as RelaySocket;
      },
      emit: (name, value) => {
        tvEvents.push({ name, value } as TvEvent);
        if (name === 'request' && !manual) tv.answer({ k: 'ack', re: (value as RelayEvents['request']).body.n });
      },
    });
    opened.push(tv);
    const tvNamed = <K extends keyof RelayEvents>(name: K): RelayEvents[K][] => tvEvents.filter((e) => e.name === name).map((e) => e.value as RelayEvents[K]);

    const phoneEvents: PhoneEvent[] = [];
    const sockets: WebSocket[] = [];
    const beats: Beats[] = [];
    const phone = new PhoneRelay({
      socket: (url) => {
        const ws = new WebSocket(url);
        sockets.push(ws);
        beats.push(countBeats(ws));
        return ws as unknown as PhoneSocket;
      },
      emit: (name, value) => phoneEvents.push({ name, value } as PhoneEvent),
    });
    opened.push(phone);
    const phoneNamed = <K extends keyof PhoneRelayEvents>(name: K): PhoneRelayEvents[K][] => phoneEvents.filter((e) => e.name === name).map((e) => e.value as PhoneRelayEvents[K]);

    const room = await tv.open(base, 'en', ['mute']);
    if (!room.ok) throw new Error(`no room: ${room.failure}`);
    phone.join({ base, room: room.room, key: room.key, seat: newPhoneSeatKey(), lang: 'ar' });

    // The handshake: the same digits on both, each side's language at the other.
    await until("the phone's hello at the TV", () => tvNamed('hello').length > 0);
    const [phoneHello] = phoneNamed('hello');
    expect(phoneHello).toEqual({ sas: expect.stringMatching(/^\d{6}$/), lang: 'en', sound: ['mute'] });
    expect(tvNamed('hello')).toEqual([{ session: 1, sas: phoneHello!.sas, lang: 'ar', via: 'qr' }]);
    expect(tv.take(1)).toBe(true);
    await until('taken', () => phoneNamed('taken').length > 0);

    // A key, then a page the TV cuts to one body.
    expect(await phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
    // The heartbeat: each side pinged as its socket opened, and the runtime answered.
    await until('the pongs', () => beats[0]!.pongs === 1 && tvBeats[0]!.pongs === 1);
    expect([beats[0], tvBeats[0]]).toEqual([
      { pings: 1, pongs: 1 },
      { pings: 1, pongs: 1 },
    ]);
    manual = true;
    const page = phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    await until('the page request', () => tvNamed('request').length === 2);
    const rows: RelayRow[] = Array.from({ length: 200 }, (_, i) => ({ t: 'item', key: `x:s1:live:${i}`, kind: 'live', name: 'ق'.repeat(256) }));
    expect(tv.answer({ k: 'lineup', re: 3, total: 200, from: 0, rows })).toBe(true);
    const cut = (await page) as Extract<PhoneOutcome, { ok: true }>;
    expect(cut.ok).toBe(true);
    const cutRows = (cut.answer as { rows: RelayRow[] }).rows.length;
    expect(cutRows).toBeGreaterThan(50);
    expect(cutRows).toBeLessThan(200);
    manual = false;

    // A burst past the relay's bucket: paced, so no 4008 (the phone's socket stays the one).
    const burst: PhoneOutcome[] = [];
    for (let i = 0; i < BURST; i++) burst.push(await phone.request({ k: 'key', key: i % 2 === 0 ? 'LEFT' : 'RIGHT' }));
    expect(burst.filter((o) => !o.ok)).toEqual([]);
    expect(sockets).toHaveLength(1);

    // The phone's own reconnect: the session goes on, no new handshake.
    sockets[0]!.close();
    await until('the phone back', () => sockets.length === 2 && phoneNamed('link').at(-1)?.tv === true, 8000);
    expect(await phone.request({ k: 'key', key: 'BACK' })).toEqual({ ok: true, answer: { k: 'ack', re: 4 + BURST } });
    expect(tvNamed('hello')).toHaveLength(1);
    expect(phoneNamed('hello')).toHaveLength(1);
    await until("the new socket's pong", () => beats[1]!.pongs === 1);

    // The room's end (its close event comes at the room's next hibernation: ADR-017).
    await until("the room's end at the phone", () => phoneNamed('ended').length > 0, room.exp - Date.now() + 25000);
    expect(phoneNamed('ended')).toEqual([{ why: 'time' }]);
    // Pinged sockets: the end at once, not at the room's next hibernation.
    expect(Date.now() - room.exp).toBeLessThan(3000);
    await until("the room's end at the TV", () => tvNamed('ended').length > 0, 15000);
    expect(tvNamed('ended')).toEqual([{ why: 'time' }]);
    expect(sockets).toHaveLength(2);
  }, TEST_TTL_MS + 45000);
});
