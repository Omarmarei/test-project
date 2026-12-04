/**
 * The TV's helper listener (RELAY step 79b2b) against the relay under a real `wrangler dev`
 * (apps/relay/test/global-setup.relay.ts), with Node's WebSocket and fetch, the helpers record in
 * fake-indexeddb, and helper phones made from `@lablo/crypto`'s session: each opens a room, takes
 * its phone seat and knocks on the TV's door, as step 79c's page will. The listener sits at the
 * door, joins the room and checks the phone's proof against the record. Rooms live
 * `TEST_TTL_MS` here, so each test stays well inside it. src/helper-listener.test.ts covers the
 * listener in detail over fakes.
 *
 * TEST-NET addresses of its own (192.0.2.120-127), apart from the door tests' (.97, .98) and
 * 127.0.0.1, whose opens relay.relay.test.ts's last test uses up.
 */
import { newBoxKeyPair, relayDoorKey, relayDoorName, toBase64Url } from '@lablo/crypto';
import type { HelperListenerEvents, RelaySocket } from '@lablo/data';
import { HelperListener, STORE, fetchTransport, openDatabase, transact } from '@lablo/data';
import { RELAY_PONG } from '@lablo/protocol/relay';
import { afterEach, describe, expect, inject, it } from 'vitest';
import type { Trusted } from '../e2e/helper-phone';
import { HelperPhone as Phone, sleep, socketAt, until } from '../e2e/helper-phone';
import { HELPERS_KEY } from '../packages/data/src/helper-record';
import { freshFactory } from '../packages/data/src/test-support';

const base = inject('relayUrl');

type Event = { [K in keyof HelperListenerEvents]: { name: K; value: HelperListenerEvents[K] } }[keyof HelperListenerEvents];

/** A TV: its helper key pair, a record trusting `phones`, and the listener with Node's fetch and WebSocket at `address`. */
async function tv(address: string, phones: readonly Trusted[]) {
  const factory = freshFactory();
  const keys = newBoxKeyPair();
  const keep = async (list: readonly Trusted[]): Promise<void> => {
    const record = {
      tv: { pk: toBase64Url(keys.publicKey), sk: toBase64Url(keys.secretKey) },
      phones: list.map((p, i) => ({ id: p.id, key: toBase64Url(p.keys.publicKey), name: p.name, added: 1000 + i })),
    };
    const db = await openDatabase(factory);
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        tx.objectStore(STORE.kv).put(record, HELPERS_KEY);
      });
    } finally {
      db.close();
    }
  };
  await keep(phones);
  const events: Event[] = [];
  /** The door's notices, as the relay sent them. */
  const notices: unknown[] = [];
  const listener = new HelperListener({
    transport: fetchTransport(),
    socket: (url) => {
      const ws = socketAt(url, address);
      if (url.indexOf('/v1/doors/') >= 0) {
        ws.addEventListener('message', (event: MessageEvent) => {
          if (typeof event.data === 'string' && event.data !== RELAY_PONG) notices.push(JSON.parse(event.data) as unknown);
        });
      }
      return ws as unknown as RelaySocket;
    },
    emit: (name, value) => events.push({ name, value } as Event),
    openDb: () => openDatabase(factory),
  });
  open.push({ close: () => listener.stop() });
  const named = <K extends keyof HelperListenerEvents>(name: K): HelperListenerEvents[K][] => events.filter((e) => e.name === name).map((e) => e.value as HelperListenerEvents[K]);
  const door = toBase64Url(relayDoorName(relayDoorKey(keys.secretKey)));
  /** Listening, and seated at the door. */
  const listen = async (): Promise<void> => {
    expect(await listener.listen(base, 'en')).toBe('listening');
    await until('the door', () => notices.length > 0);
    expect(notices).toEqual([{ t: 'door' }]);
  };
  return { listener, keys, keep, events, named, door, listen };
}

const open: { close(): void }[] = [];

/** A helper phone (e2e/helper-phone.ts) on this relay, closed after the test. */
class HelperPhone extends Phone {
  constructor(tvKey: Uint8Array, phone: Trusted, address: string) {
    super(base, tvKey, phone, address);
    open.push(this);
  }

  /** As the phone's, and the TV's hello from its accept is the TV's English one. */
  override async hello(): Promise<number> {
    const n = await super.hello();
    expect(this.tvHello).toEqual({ k: 'hello', v: 1, lang: 'en' });
    return n;
  }
}

afterEach(() => {
  for (const one of open.splice(0)) one.close();
});

const trusted = (id: string, name: string): Trusted => ({ keys: newBoxKeyPair(), id, name });

describe('the helper listener against the relay under wrangler dev (step 79b2b)', () => {
  it("joins a knocking helper's room and takes it; a request and its answer cross; the phone's bye ends it", async () => {
    const mum = trusted('phone-mum-0', 'Mum');
    const t = await tv('192.0.2.120', [mum]);
    await t.listen();
    const phone = new HelperPhone(t.keys.publicKey, mum, '192.0.2.121');
    expect(await phone.knock(t.door)).toBe(202);
    const hello = await phone.hello();
    expect(await phone.next()).toEqual({ k: 'ack', re: hello });
    await until('the helper', () => t.named('helper').length > 0);
    expect(t.named('helper')).toEqual([{ id: 1, phone: 'phone-mum-0', name: 'Mum', lang: 'ar' }]);
    const n = phone.send({ k: 'key', key: 'OK' });
    await until('the request', () => t.named('helperRequest').length > 0);
    expect(t.named('helperRequest')).toEqual([{ id: 1, body: { k: 'key', n, key: 'OK' } }]);
    expect(t.listener.answer(1, { k: 'ack', re: n })).toBe(true);
    expect(await phone.next()).toEqual({ k: 'ack', re: n });
    phone.bye();
    await until('the helper gone', () => t.named('helperLeft').length > 0);
    expect(t.named('helperLeft')).toEqual([{ id: 1 }]);
    await until('the TV out of the room', () => !phone.tvThere);
  });

  it("refuses a phone the record doesn't keep, and leaves its room", async () => {
    const t = await tv('192.0.2.122', [trusted('phone-mum-0', 'Mum')]);
    await t.listen();
    const stranger = new HelperPhone(t.keys.publicKey, trusted('phone-who-0', 'Who'), '192.0.2.123');
    expect(await stranger.knock(t.door)).toBe(202);
    const hello = await stranger.hello();
    expect(await stranger.next()).toEqual({ k: 'ack', re: hello, why: 'refused' });
    await until('the TV out of the room', () => !stranger.tvThere);
    expect(t.events).toEqual([]);
  });

  it("ends a removed phone's session with a bye (`helpersChanged`); the other helper stays", async () => {
    const mum = trusted('phone-mum-0', 'Mum');
    const dad = trusted('phone-dad-0', 'Dad');
    const t = await tv('192.0.2.124', [mum, dad]);
    await t.listen();
    const phones = [new HelperPhone(t.keys.publicKey, mum, '192.0.2.125'), new HelperPhone(t.keys.publicKey, dad, '192.0.2.125')];
    for (const p of phones) {
      expect(await p.knock(t.door)).toBe(202);
      const hello = await p.hello();
      expect(await p.next()).toEqual({ k: 'ack', re: hello });
    }
    await until('both helpers', () => t.named('helper').length === 2);
    await t.keep([dad]);
    expect(await t.listener.helpersChanged()).toBe(true);
    expect(await phones[0]!.next()).toEqual({ k: 'bye' });
    expect(t.named('helperLeft')).toEqual([{ id: t.named('helper').find((h) => h.name === 'Mum')!.id }]);
    await until('the TV out of the removed room', () => !phones[0]!.tvThere);
    expect(phones[1]!.tvThere).toBe(true);
  });

  it('joins at most 3 helpers at once: a fourth knock is passed on, and ignored', async () => {
    const mum = trusted('phone-mum-0', 'Mum');
    const t = await tv('192.0.2.126', [mum]);
    await t.listen();
    const phones = [0, 1, 2, 3].map(() => new HelperPhone(t.keys.publicKey, mum, '192.0.2.127'));
    for (const p of phones.slice(0, 3)) {
      expect(await p.knock(t.door)).toBe(202);
      await p.hello();
    }
    await until('three helpers', () => t.named('helper').length === 3);
    expect(await phones[3]!.knock(t.door)).toBe(202);
    await sleep(1500);
    expect(phones[3]!.tvThere).toBe(false);
    expect(t.named('helper')).toHaveLength(3);
  });
});
