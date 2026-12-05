import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { HouseholdKeys, LicenceKeys, SyncEnvelope, SyncKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, openSection, sealSeatLabel, sealSection, syncKeys, tokenHash, utf8 } from '@lablo/crypto';
import type { SyncSection } from '@lablo/protocol/sync';
import { SYNC_SECTIONS, syncPullResponseSchema, syncPushResponseSchema } from '@lablo/protocol/sync';
import { leaks } from './no-plaintext';
import { everyRow, withClient } from './web-rows';

/**
 * Sync's server over HTTP (RELAY step 80b2, ADR-018 §C and §D): `next start` and `lablo_e2e`, as
 * `pnpm e2e:web` starts them, with two TVs played here by `@lablo/crypto` as the sync worker will
 * (step 80e). The TVs take their seats through the real licence routes, then:
 * 1. the first pushes a sources section (a source's server, login and name) and a favourites
 *    section (a list's name and a channel's name), each sealed under its own key with 80b1's
 *    `sealSection`;
 * 2. the second pulls them and opens them; a push of its own on the same base is a conflict;
 * 3. "no plaintext": none of the markers is in what the server received, what it answered, any
 *    row of `lablo_e2e` or the blobs (as the pull answers them, byte for byte as the push stored
 *    them). The server's log is `sync.web.test.ts`'s (`next start` writes it to the runner).
 * A TV outside the household is refused, and the preflight answers any origin.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const APP = { platform: 'webos', appVersion: '1.1.0' };

interface Home extends HouseholdKeys {
  readonly sync: SyncKeys;
}

function newHome(): Home {
  const hk = new Uint8Array(randomBytes(32));
  return { ...householdKeys(hk), sync: syncKeys(hk, SYNC_SECTIONS) };
}

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));

/** What crossed the wire: each request's body and each answer's. */
interface Exchange {
  readonly path: string;
  readonly sent: string;
  readonly status: number;
  readonly answered: string;
  readonly cors: string | null;
}

test.describe('sync across TVs against the real API (step 80b2)', () => {
  test('two seated TVs push and pull sealed sections; the server keeps no plaintext', async () => {
    const exchanges: Exchange[] = [];
    // This test's own caller address (front block 10.239.x.y), so the per-address limits never meet another test's.
    const address = `10.239.${test.info().workerIndex % 250}.${test.info().repeatEachIndex + 1}`;

    async function post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
      const sent = JSON.stringify(body);
      const response = await fetch(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': address }, body: sent });
      const answered = await response.text();
      exchanges.push({ path, sent, status: response.status, answered, cors: response.headers.get('access-control-allow-origin') });
      return { status: response.status, body: JSON.parse(answered) as unknown };
    }

    const home = newHome();
    const [first, second, stranger] = [newTv(), newTv(), newTv()];
    const seatBody = (tv: LicenceKeys, label: string) => ({ tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel(label, home.labelKey) });
    expect((await post('/v1/licence/household', seatBody(first, 'Living room'))).status).toBe(200);
    expect((await post('/v1/licence/seat', seatBody(second, 'Bedroom'))).status).toBe(200);
    // The stranger is known to the server (its own check) but has no seat.
    expect((await post('/v1/licence/check', { tvId: stranger.tvId, secret: stranger.secret, ...APP })).status).toBe(200);

    const proof = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth });
    const slot = (section: SyncSection): string => home.sync.slots[section]!;
    const seal = (section: SyncSection, doc: unknown): SyncEnvelope => sealSection(utf8(JSON.stringify(doc)), home.sync.keys[section]!);
    const open = (section: SyncSection, envelope: SyncEnvelope): unknown => JSON.parse(new TextDecoder().decode(openSection(envelope, home.sync.keys[section]!)!));

    const markers = { server: 'sync-panel.example', user: 'sync-marker-user', password: 'sync-marker-pass', source: 'Sync Marker Source', list: 'Sync Marker List', channel: 'Sync Marker Channel' };
    const t = Date.UTC(2026, 11, 5, 9, 0, 0);
    const sources = { v: 1, section: 'sources', rev: 1, pruned: 0, items: { s1: { t, type: 'xtream', server: `http://${markers.server}:8080`, username: markers.user, password: markers.password, name: markers.source } }, registers: {} };
    const fav = { v: 1, section: 'fav', rev: 1, pruned: 0, items: { l1: { t, name: markers.list, channels: [markers.channel] } }, registers: {} };
    const needles = Object.values(markers);

    // 1. The first TV pushes both sections on base 0.
    const pushed = await post('/v1/sync/push', { ...proof(first), slots: { [slot('sources')]: { base: 0, envelope: seal('sources', sources) }, [slot('fav')]: { base: 0, envelope: seal('fav', fav) } } });
    expect(pushed.status).toBe(200);
    expect(syncPushResponseSchema.parse(pushed.body).slots).toStrictEqual({ [slot('sources')]: { state: 'stored', rev: 1 }, [slot('fav')]: { state: 'stored', rev: 1 } });

    // 2. The second pulls and opens both; its own push on base 0 is a conflict at revision 1.
    const got = await post('/v1/sync/pull', { ...proof(second), have: {} });
    expect(got.status).toBe(200);
    const slots = syncPullResponseSchema.parse(got.body).slots;
    expect(Object.keys(slots).sort()).toStrictEqual([slot('sources'), slot('fav')].sort());
    expect(open('sources', slots[slot('sources')]!.envelope!)).toStrictEqual(sources);
    expect(open('fav', slots[slot('fav')]!.envelope!)).toStrictEqual(fav);
    const again = await post('/v1/sync/pull', { ...proof(second), have: { [slot('sources')]: 1, [slot('fav')]: 1 } });
    expect(Object.values(syncPullResponseSchema.parse(again.body).slots).map((pulled) => pulled.envelope)).toStrictEqual([undefined, undefined]);
    const late = await post('/v1/sync/push', { ...proof(second), slots: { [slot('fav')]: { base: 0, envelope: seal('fav', { ...fav, rev: 2 }) } } });
    expect(syncPushResponseSchema.parse(late.body).slots).toStrictEqual({ [slot('fav')]: { state: 'conflict', rev: 1 } });

    // A TV with no seat in the household is refused.
    expect(await post('/v1/sync/pull', { ...proof(stranger), have: {} })).toStrictEqual({ status: 401, body: { error: 'unauthorized' } });

    // Every answer the TVs read carries the CORS header.
    for (const exchange of exchanges.filter((e) => e.path.startsWith('/v1/sync/'))) expect(exchange.cors, exchange.path).toBe('*');

    // 3. No plaintext: the documents carry every marker (the control), the wire, the rows and the blobs none.
    expect(leaks(JSON.stringify([sources, fav]), needles)).toStrictEqual(needles);
    for (const exchange of exchanges) {
      expect(leaks(exchange.sent, needles), `${exchange.path}: sent`).toStrictEqual([]);
      expect(leaks(exchange.answered, needles), `${exchange.path}: answered`).toStrictEqual([]);
    }
    const rows = await everyRow();
    // The search sees the household's slots: it finds what they hold.
    expect(rows).toContain(slot('fav'));
    expect(rows).toContain(tokenHash(home.auth)!);
    expect(leaks(rows, needles)).toStrictEqual([]);
    expect(rows).not.toContain(home.auth);
    // The rows keep no TV: the slots' rows name the household and the slot, never a TV.
    const slotRows = await withClient((client) => client.query<{ row: string }>('SELECT row_to_json(t)::text AS "row" FROM "SyncSlot" t WHERE "householdId" = $1', [home.householdId]));
    expect(slotRows.rows).toHaveLength(2);
    for (const { row } of slotRows.rows) for (const value of [first.tvId, first.tvIdHash, second.tvId, second.tvIdHash]) expect(row).not.toContain(value);
  });

  test('the preflight allows any origin to POST JSON', async () => {
    for (const path of ['/v1/sync/pull', '/v1/sync/push']) {
      const response = await fetch(`${API}${path}`, { method: 'OPTIONS', headers: { origin: 'null', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
      expect([response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods'), response.headers.get('access-control-allow-headers')], path).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
    }
  });
});
