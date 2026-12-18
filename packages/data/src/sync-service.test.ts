// The sync service (RELAY step 80e1b, ADR-018 §C and §G): TVs on fake-indexeddb run against a fake
// household that keeps its slots as the server does (a push stored on its base, else a conflict
// with the slot's revision; a 401 for a TV without a seat). Two TVs' first syncs make a union, an
// edit reaches the other TV, an edit made during a run is kept, conflicts are retried, a swept
// slot is pushed on base 0, a slot that doesn't open is written over, a newer section is left as
// it is, and a 401 forgets the state. Step 80f1: an apply that removes a source or more than 20
// items keeps a `sync` snapshot, and "Keep this TV in sync" off answers `off` with nothing sent.

import type { SyncEnvelope } from '@lablo/crypto';
import { householdKeys, licenceKeys, newHouseholdCode, sealSection, syncKeys, toBase64Url } from '@lablo/crypto';
import type { SyncDoc } from '@lablo/core/sync-merge';
import { gzipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import type { ByteRequest, ByteResponse, ByteTransport } from './bytes';
import { NetworkError } from './bytes';
import { LICENCE_HOUSEHOLD_KEY } from './household-record';
import { getValue, openDatabase, transact } from './idb';
import { LICENCE_MASTER_KEY } from './licence-master';
import type { ProfileDoc, ProfileSnapshot, StoredSource } from './profile';
import { listSnapshots, loadProfile, putProfileFromCode, saveProfile, updateProfile } from './profile';
import { STORE } from './schema';
import { SYNC_SNAPSHOT_ITEMS, openSlot, sealDoc } from './sync-run';
import type { SectionName } from './sync-sections';
import type { SyncRunDone, SyncRunResult } from './sync-service';
import { SyncService, syncHandlers } from './sync-service';
import type { SectionState, SyncIdsRecord } from './sync-state';
import { SYNC_IDS_KEY, syncSectionKey } from './sync-state';
import { SECTIONS, edit as channelEdit, fav, profile } from './sync-test-support';
// (`edit` below is this file's profile edit.)
import { freshFactory, giveAnswers } from './test-support';
import type { TvAnswers } from './tv-answers';
import { TV_ANSWERS_KEY, readTvAnswers, saidYes } from './tv-answers';
import type { Clock } from './throttle';

const BASE = 'http://api.test:8091';
const HK = new Uint8Array(32).fill(9);
const CODE = newHouseholdCode();
const KEYS = syncKeys(HK, SECTIONS);
const HOUSEHOLD = householdKeys(HK);
const slotOf = (section: SectionName): string => KEYS.slots[section] as string;
const keyOf = (section: SectionName): Uint8Array => KEYS.keys[section] as Uint8Array;

const S1: StoredSource = { id: 's1', type: 'xtream', name: 'Cedar', account: { base: 'http://panel.test:8080', username: 'u1', password: 'p1' }, added: 1 };
const S2: StoredSource = { id: 's2', type: 'm3u', name: 'Falcon', url: 'http://p.test/a.m3u', added: 1 };
const K1 = 'x:s1:live:1';
const K2 = 'x:s1:live:2';
const K3 = 'x:s1:live:3';
const K4 = 'x:s1:live:4';

const opened: IDBDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

async function open(factory: IDBFactory): Promise<IDBDatabase> {
  const db = await openDatabase(factory);
  opened.push(db);
  return db;
}

/** The shared clock: household time; each TV adds its own skew. */
const time = { t: 1_800_000_000_000 };

interface Row {
  rev: number;
  at: number;
  envelope: SyncEnvelope;
}

type Kind = 'pull' | 'push';

interface Call {
  readonly kind: Kind;
  readonly tvId: string;
  readonly body: Record<string, unknown>;
}

function respond(status: number, text: string): ByteResponse {
  let done = false;
  return {
    status,
    header: () => null,
    read: () => {
      if (done) return Promise.resolve(null);
      done = true;
      return Promise.resolve(new TextEncoder().encode(text));
    },
    cancel: () => undefined,
  };
}

/** The household's slots as the server keeps them (ADR-018 §D). */
class House {
  rows: Record<string, Row> = {};
  /** The highest revision the latest sweep deleted (ADR-018 §D, step 80e3): a slot it doesn't have is at it. */
  floor = 0;
  readonly seats: string[] = [];
  readonly calls: Call[] = [];
  /** Runs before a call is answered (another TV's push, an edit on this TV, the clock moving on). */
  before: ((kind: Kind, tvId: string) => Promise<void> | void) | null = null;
  /** The status every call of that kind gets instead of its answer. */
  refuse: { kind: Kind; status: number } | null = null;
  offline = false;
  /** A slot the next push's answer leaves out (it is stored all the same). */
  omit: string | null = null;

  readonly transport: ByteTransport = { get: (url, request) => this.answer(url, request ?? {}) };

  seat(master: Uint8Array): void {
    const keys = licenceKeys(master);
    this.seats.push(keys.tvId + ' ' + keys.secret);
  }

  unseat(master: Uint8Array): void {
    const keys = licenceKeys(master);
    this.seats.splice(this.seats.indexOf(keys.tvId + ' ' + keys.secret), 1);
  }

  /** The household's document of `section` (`null`: none, or one that doesn't open). */
  doc(section: SectionName): SyncDoc | null {
    const row = this.rows[slotOf(section)];
    if (row === undefined) return null;
    const opened = openSlot(row.envelope, keyOf(section), section, row.rev);
    return typeof opened === 'string' ? null : opened;
  }

  /** Another TV's push of `section`: `change` over the household's document, on its revision. */
  pushOver(section: SectionName, change: (doc: SyncDoc) => SyncDoc): void {
    const doc = this.doc(section) as SyncDoc;
    const next = { ...change(doc), rev: doc.rev + 1 };
    this.rows[slotOf(section)] = { rev: next.rev, at: time.t, envelope: sealDoc(next, keyOf(section)) as SyncEnvelope };
  }

  /** The 180-day sweep: every slot goes, and the floor rises to the highest revision. */
  sweep(): void {
    for (const slot of Object.keys(this.rows)) this.floor = Math.max(this.floor, (this.rows[slot] as Row).rev);
    this.rows = {};
  }

  pushes(tvId: string): Call[] {
    return this.calls.filter((call) => call.kind === 'push' && call.tvId === tvId);
  }

  private async answer(url: string, request: ByteRequest): Promise<ByteResponse> {
    if (this.offline) throw new NetworkError();
    const kind: Kind = url === BASE + '/v1/sync/pull' ? 'pull' : 'push';
    expect(url).toBe(BASE + '/v1/sync/' + kind);
    expect(request.method).toBe('POST');
    const body = JSON.parse(request.body ?? '') as Record<string, unknown>;
    this.calls.push({ kind, tvId: body.tvId as string, body });
    if (this.before !== null) await this.before(kind, body.tvId as string);
    if (this.refuse !== null && this.refuse.kind === kind) return respond(this.refuse.status, '');
    if (body.householdId !== HOUSEHOLD.householdId) return respond(404, '');
    if (body.auth !== HOUSEHOLD.auth || this.seats.indexOf(String(body.tvId) + ' ' + String(body.secret)) === -1) return respond(401, '');
    if (kind === 'pull') {
      const have = body.have as Record<string, number>;
      const slots: Record<string, unknown> = {};
      for (const slot of Object.keys(this.rows)) {
        const row = this.rows[slot] as Row;
        slots[slot] = have[slot] === row.rev ? { rev: row.rev, at: row.at } : { rev: row.rev, at: row.at, envelope: row.envelope };
      }
      return respond(200, JSON.stringify({ now: time.t, floor: this.floor, slots }));
    }
    const pushed = body.slots as Record<string, { base: number; envelope: SyncEnvelope }>;
    const slots: Record<string, unknown> = {};
    for (const slot of Object.keys(pushed)) {
      const { base, envelope } = pushed[slot] as { base: number; envelope: SyncEnvelope };
      const rev = this.rows[slot] === undefined ? this.floor : (this.rows[slot] as Row).rev;
      if (rev !== base) {
        slots[slot] = { state: 'conflict', rev };
        continue;
      }
      this.rows[slot] = { rev: base + 1, at: time.t, envelope };
      if (slot === this.omit) this.omit = null;
      else slots[slot] = { state: 'stored', rev: base + 1 };
    }
    return respond(200, JSON.stringify({ now: time.t, slots }));
  }
}

interface Tv {
  readonly factory: IDBFactory;
  readonly master: Uint8Array;
  readonly tvId: string;
  readonly service: SyncService;
  readonly clock: Clock;
}

async function putKv(factory: IDBFactory, key: string, value: unknown): Promise<void> {
  const db = await open(factory);
  await transact(db, STORE.kv, 'readwrite', (tx) => {
    tx.objectStore(STORE.kv).put(value, key);
  });
}

async function kv(tv: Tv, key: string): Promise<unknown> {
  return getValue(await open(tv.factory), STORE.kv, key);
}

interface TvOptions {
  /** This TV's clock less household time. */
  skew?: number;
  household?: boolean;
  master?: boolean;
  seated?: boolean;
  /** This TV hasn't said yes to the sync (the others have). */
  unanswered?: boolean;
  /** Wraps each opened database. */
  wrap?: (db: IDBDatabase) => IDBDatabase;
  /** This master, already seated (a wiped TV: its master comes back from the device, its seat stays). */
  seed?: Uint8Array;
}

let tvs = 0;
/** A seated TV of the household with `doc` as its profile (`null`: none). */
async function makeTv(house: House, doc: ProfileDoc | null, options: TvOptions = {}): Promise<Tv> {
  tvs += 1;
  const factory = freshFactory();
  const master = options.seed ?? new Uint8Array(32).fill(tvs);
  if (options.master !== false) await putKv(factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(master) });
  if (options.household !== false) await putKv(factory, LICENCE_HOUSEHOLD_KEY, { code: CODE, key: toBase64Url(HK) });
  if (options.unanswered !== true) await giveAnswers(factory, { sync: true });
  if (doc !== null) await saveProfile(await open(factory), doc, { now: 1 });
  if (options.seated !== false && options.seed === undefined) house.seat(master);
  const skew = options.skew ?? 0;
  const clock: Clock = { now: () => time.t + skew, sleep: () => new Promise<void>(() => undefined) };
  const service = new SyncService({
    openDb: async () => {
      const db = await openDatabase(factory);
      opened.push(db);
      return options.wrap === undefined ? db : options.wrap(db);
    },
    transport: house.transport,
    clock,
  });
  return { factory, master, tvId: licenceKeys(master).tvId, service, clock };
}

const run = (tv: Tv): Promise<SyncRunResult> => tv.service.run({ base: BASE });

async function profileOf(tv: Tv): Promise<ProfileDoc> {
  const loaded = await loadProfile(await open(tv.factory), { now: tv.clock.now() });
  return loaded?.doc as ProfileDoc;
}

async function edit(tv: Tv, change: (p: ProfileDoc) => ProfileDoc): Promise<void> {
  expect(await updateProfile(await open(tv.factory), change, { now: tv.clock.now() })).toBe(true);
}

async function stateOf(tv: Tv, section: SectionName): Promise<SectionState | undefined> {
  return (await kv(tv, syncSectionKey(section))) as SectionState | undefined;
}

/** `p` with `key` a favourite in its list "Kids" (made when there is none). */
const withFav = (key: string) => (p: ProfileDoc): ProfileDoc => {
  const lists = p.favouriteLists ?? [];
  const kids = lists.find((l) => l.name === 'Kids');
  return {
    ...p,
    favourites: [...p.favourites, fav(key)],
    favouriteLists: kids === undefined ? [...lists, { id: 'l' + String(lists.length + 1), name: 'Kids', keys: [key] }] : lists.map((l) => (l === kids ? { ...l, keys: [...l.keys, key] } : l)),
  };
};

const withoutFav = (key: string) => (p: ProfileDoc): ProfileDoc => ({
  ...p,
  favourites: p.favourites.filter((f) => f.key !== key),
  favouriteLists: (p.favouriteLists ?? []).map((l) => ({ ...l, keys: l.keys.filter((k) => k !== key) })),
});

const favKeys = (p: ProfileDoc): string[] => p.favourites.map((f) => f.key).sort();

const synced = (result: SyncRunResult): SyncRunDone => {
  expect(result.state).toBe('synced');
  return result as SyncRunDone;
};

describe('the sync service: what it reads', () => {
  it('answers none, sending nothing, with no seat keys, no household key or no profile', async () => {
    const house = new House();
    const tvs = [
      await makeTv(house, profile({ sources: [S1] }), { master: false }),
      await makeTv(house, profile({ sources: [S1] }), { household: false }),
      await makeTv(house, null),
    ];
    for (const tv of tvs) expect(await run(tv)).toEqual({ state: 'none' });
    // A restore that brought only the code: no key yet.
    const codeOnly = await makeTv(house, profile({ sources: [S1] }));
    await putKv(codeOnly.factory, LICENCE_HOUSEHOLD_KEY, { code: CODE });
    expect(await run(codeOnly)).toEqual({ state: 'none' });
    // A newer app's profile.
    const newer = await makeTv(house, null);
    const db = await open(newer.factory);
    await transact(db, STORE.profile, 'readwrite', (tx) => {
      tx.objectStore(STORE.profile).put({ id: 'current', savedAt: 1, doc: { ...profile(), v: 99 } });
    });
    expect(await run(newer)).toEqual({ state: 'none' });
    expect(house.calls).toEqual([]);
  });

  it("refuses a base that isn't the API's http(s) origin", async () => {
    const house = new House();
    const tv = await makeTv(house, profile({ sources: [S1] }));
    for (const base of ['api.test', 'http://api.test/v1', 'ftp://api.test', '']) await expect(tv.service.run({ base })).rejects.toThrow(TypeError);
    await expect(tv.service.run(null as unknown as { base: string })).rejects.toThrow(TypeError);
    expect(house.calls).toEqual([]);
  });

  it("sends the seat's proof, and the revisions it has once it has synced", async () => {
    const house = new House();
    const tv = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(tv));
    synced(await run(tv));
    const seat = licenceKeys(tv.master);
    const pulls = house.calls.filter((call) => call.kind === 'pull');
    expect(pulls.map((call) => ({ ...call.body, have: undefined }))).toEqual([
      { tvId: seat.tvId, secret: seat.secret, householdId: HOUSEHOLD.householdId, auth: HOUSEHOLD.auth, have: undefined },
      { tvId: seat.tvId, secret: seat.secret, householdId: HOUSEHOLD.householdId, auth: HOUSEHOLD.auth, have: undefined },
    ]);
    expect((pulls[0] as Call).body.have).toEqual({});
    const have: Record<string, number> = {};
    for (const section of SECTIONS) have[slotOf(section)] = 1;
    expect((pulls[1] as Call).body.have).toEqual(have);
  });

  it("makes a first sync when sync.ids can't be read: the states are ignored", async () => {
    const house = new House();
    const tv = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    synced(await run(tv));
    await putKv(tv.factory, SYNC_IDS_KEY, { ids: 'broken', offset: 0 });
    synced(await run(tv));
    const pulls = house.calls.filter((call) => call.kind === 'pull');
    expect((pulls[1] as Call).body.have).toEqual({});
    expect(favKeys(await profileOf(tv))).toEqual([K1]);
    expect(((await kv(tv, SYNC_IDS_KEY)) as SyncIdsRecord).ids.sources).toEqual({ s1: expect.any(String) as unknown });
  });
});

describe('the sync service: two TVs', () => {
  /** TV A with S1 and K1 in "Kids", then TV B with S1 and S2 and K2 in its own "Kids": each syncs once, then A again. */
  async function union() {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    const b = await makeTv(house, withFav(K2)(profile({ sources: [S1, S2] })), { skew: -3_600_000 });
    const first = synced(await run(a));
    const second = synced(await run(b));
    const third = synced(await run(a));
    return { house, a, b, first, second, third };
  }

  it("makes a union of two TVs' first syncs: the favourites, one list joined by name, both sources in the household's document", async () => {
    const { house, a, b, first, second, third } = await union();
    // A's first sync wrote every slot (eight since step 81g4), from nothing; its second had nothing the household lacked.
    expect(first.changed).toEqual({ sections: [], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } });
    expect(house.pushes(a.tvId)).toHaveLength(1);
    expect(Object.keys((house.pushes(a.tvId)[0] as Call).body.slots as object)).toHaveLength(SECTIONS.length);
    // B took A's favourite into its list; A took B's.
    expect(second.changed.sections).toEqual(['fav']);
    expect(third.changed.sections).toEqual(['fav']);
    for (const tv of [a, b]) {
      const p = await profileOf(tv);
      expect(favKeys(p)).toEqual([K1, K2]);
      expect(p.favouriteLists).toEqual([{ id: 'l1', name: 'Kids', keys: expect.arrayContaining([K1, K2]) as unknown }]);
    }
    // Both sources are the household's; adding S2 to A is step 80f's.
    const sources = house.doc('sources') as SyncDoc;
    expect(Object.keys(sources.items).filter((id) => id.startsWith('s:'))).toHaveLength(2);
    expect((await profileOf(a)).sources.map((s) => s.id)).toEqual(['s1']);
    // They come to rest: a list joined at a first sync takes a round more (ADR-018 §G), then runs push nothing.
    const sectionsPushed = (from: number): string[] =>
      house.calls
        .slice(from)
        .filter((call) => call.kind === 'push')
        .flatMap((call) => Object.keys(call.body.slots as object).map((slot) => SECTIONS.find((s) => slotOf(s) === slot) as string));
    let from = house.calls.length;
    synced(await run(b));
    synced(await run(a));
    expect(sectionsPushed(from)).toEqual(['fav']);
    from = house.calls.length;
    synced(await run(b));
    synced(await run(a));
    expect(sectionsPushed(from)).toEqual([]);
  });

  it("joins a list to the household's with nothing to push, and takes the household's other lists", async () => {
    const house = new House();
    const a = await makeTv(house, { ...profile({ sources: [S1] }), favourites: [fav(K1), fav(K2)], favouriteLists: [{ id: 'l1', name: 'Kids', keys: [K1] }, { id: 'l2', name: 'News', keys: [K2] }] });
    const b = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    synced(await run(a));
    synced(await run(b));
    expect(house.pushes(b.tvId)).toHaveLength(0);
    const lists = (await profileOf(b)).favouriteLists ?? [];
    expect(lists.map((l) => [l.name, l.keys]).sort()).toEqual([
      ['Kids', [K1]],
      ['News', [K2]],
    ]);
    // B's own list is joined, not replaced by a copy under the household's id.
    expect(lists.find((l) => l.name === 'Kids')?.id).toBe('l1');
    synced(await run(b));
    synced(await run(a));
    expect(house.calls.filter((call) => call.kind === 'push')).toHaveLength(1);
  });

  it("joins two TVs' default lists made apart (step 80h4): each first star came before a run brought the other's", async () => {
    // The app's first star makes the unnamed "Favourites" (`name: null`).
    const star = (key: string) => (p: ProfileDoc): ProfileDoc => ({ ...p, favourites: [...p.favourites, fav(key)], favouriteLists: [{ id: 'fav', name: null, keys: [key] }] });
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }));
    const b = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    synced(await run(b));
    await edit(a, star(K1));
    await edit(b, star(K2));
    synced(await run(a));
    expect(synced(await run(b)).changed.sections).toEqual(['fav']);
    synced(await run(a));
    const fav0 = house.doc('fav') as SyncDoc;
    expect(Object.keys(fav0.items).filter((id) => id.startsWith('l:'))).toHaveLength(1);
    for (const tv of [a, b]) {
      const p = await profileOf(tv);
      expect(favKeys(p)).toEqual([K1, K2]);
      expect(p.favouriteLists).toEqual([{ id: 'fav', name: null, keys: [K1, K2] }]);
    }
    // They come to rest: as at a first sync, a joined list takes a round more, then runs push nothing.
    const pushes = (): Call[] => house.calls.filter((call) => call.kind === 'push');
    let before = pushes().length;
    synced(await run(b));
    synced(await run(a));
    expect(pushes().slice(before).map((call) => Object.keys(call.body.slots as object))).toEqual([[slotOf('fav')]]);
    before = pushes().length;
    synced(await run(b));
    synced(await run(a));
    expect(pushes()).toHaveLength(before);
    expect((await profileOf(b)).favouriteLists).toEqual([{ id: 'fav', name: null, keys: [K1, K2] }]);
  });

  it("takes an edit from one TV to the other's profile: an added favourite, then a removed one", async () => {
    const { a, b } = await union();
    await edit(a, withFav(K3));
    synced(await run(a));
    expect(synced(await run(b)).changed.sections).toEqual(['fav']);
    expect(favKeys(await profileOf(b))).toEqual([K1, K2, K3]);
    await edit(b, withoutFav(K1));
    synced(await run(b));
    synced(await run(a));
    expect(favKeys(await profileOf(a))).toEqual([K2, K3]);
  });

  it('removes a source the household removed, and says so', async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1, S2] }));
    const b = await makeTv(house, profile({ sources: [S1, S2] }));
    synced(await run(a));
    synced(await run(b));
    await edit(b, (p) => ({ ...p, sources: p.sources.filter((s) => s.id !== 's2') }));
    synced(await run(b));
    const result = synced(await run(a));
    expect((await profileOf(a)).sources.map((s) => s.id)).toEqual(['s1']);
    expect(result.changed.sources).toEqual({ added: [], removed: ['s2'] });
    expect(result.changed.guides).toEqual({ added: [], removed: [] });
    expect(result.changed.sections).toEqual(['sources']);
  });

  it('keeps household time: the offset from the answer at the request\'s midpoint, each change stamped after the entry it replaces', async () => {
    const { a, b, house } = await union();
    expect(((await kv(a, SYNC_IDS_KEY)) as SyncIdsRecord).offset).toBe(0);
    expect(((await kv(b, SYNC_IDS_KEY)) as SyncIdsRecord).offset).toBe(3_600_000);
    // A pull takes a second and a push three: the push's answer counts, its `now` 1.5 s past the midpoint.
    house.before = (kind) => {
      time.t += kind === 'pull' ? 1000 : 3000;
    };
    await edit(b, withFav(K3));
    synced(await run(b));
    expect(((await kv(b, SYNC_IDS_KEY)) as SyncIdsRecord).offset).toBe(3_601_500);
    // With nothing to push, the pull's.
    synced(await run(b));
    expect(((await kv(b, SYNC_IDS_KEY)) as SyncIdsRecord).offset).toBe(3_600_500);
    // B's clock is an hour behind, yet its edit after A's beats it.
    house.before = null;
    await edit(a, withoutFav(K3));
    synced(await run(a));
    await edit(b, withFav(K3));
    const state = (await stateOf(b, 'fav')) as SectionState;
    for (const [id, change] of Object.entries(state.changes.items)) {
      const was = (state.base as SyncDoc).items[id];
      if (was !== undefined) expect(change.t, id).toBeGreaterThan(was.t);
    }
    synced(await run(b));
    synced(await run(a));
    expect(favKeys(await profileOf(a))).toEqual([K1, K2, K3]);
  });

  // ADR-018 §G "Settled in step 80e3": after a sweep, a TV at the household's latest revision and
  // one behind it each merge as a first sync, so neither loses what the other has.
  for (const order of ['behind', 'latest'] as const) {
    it(`keeps both TVs' edits across a sweep, nothing lost, the TV ${order === 'behind' ? 'behind the latest revision' : 'at the latest revision'} first`, async () => {
      const { house, a, b } = await union();
      // A adds K3 and pushes it; B doesn't pull before the household's slots are swept.
      await edit(a, withFav(K3));
      synced(await run(a));
      house.sweep();
      const fav = (await stateOf(a, 'fav')) as SectionState;
      expect(fav.base?.rev).toBe(house.floor);
      expect(((await stateOf(b, 'fav')) as SectionState).base?.rev).toBeLessThan(house.floor);
      // Then each edits: A removes K1, B removes K2 and adds K4.
      await edit(a, withoutFav(K1));
      await edit(b, withoutFav(K2));
      await edit(b, withFav(K4));
      for (const tv of order === 'behind' ? [b, a, b, a] : [a, b, a, b]) synced(await run(tv));
      for (const tv of [a, b]) {
        const p = await profileOf(tv);
        expect(favKeys(p)).toEqual([K3, K4]);
        expect(p.favouriteLists?.map((l) => [l.name, [...l.keys].sort()])).toEqual([['Kids', [K3, K4]]]);
      }
      // The revisions kept rising past the floor.
      expect(house.rows[slotOf('fav')]?.rev).toBeGreaterThan(house.floor);
    });
  }
});

describe('the sync service: a wiped TV restores, then pulls (step 80g, ADR-018 §H)', () => {
  it("restores with nothing stamped, sends nothing until the key is derived again, then its first sync takes the household's removals and additions since the backup and sends what only the backup had", async () => {
    const house = new House();
    const a = await makeTv(house, withFav(K2)(withFav(K1)(profile({ sources: [S1] }))));
    const b = await makeTv(house, withFav(K2)(withFav(K1)(profile({ sources: [S1] }))));
    synced(await run(a));
    synced(await run(b));
    // A's backup holds K4, added after its last sync.
    time.t += 60_000;
    await edit(a, withFav(K4));
    const backup = await profileOf(a);
    // Since the backup, B removed K1 and added K3.
    time.t += 60_000;
    await edit(b, withoutFav(K1));
    await edit(b, withFav(K3));
    synced(await run(b));
    time.t += 60_000;
    // A wiped: its master comes back from the device (the same seat); the backup brought the code alone.
    const wiped = await makeTv(house, null, { seed: a.master, household: false });
    await putKv(wiped.factory, LICENCE_HOUSEHOLD_KEY, { code: CODE });
    // The restore at the first start (over no profile): with no sync.ids, it stamps nothing.
    const put = await transact<boolean>(await open(wiped.factory), [STORE.profile, STORE.kv], 'readwrite', (tx, done) => {
      putProfileFromCode(tx.objectStore(STORE.profile), backup, wiped.clock.now(), done);
    });
    expect(put).toBe(true);
    expect(await kv(wiped, SYNC_IDS_KEY)).toBeUndefined();
    for (const section of SECTIONS) expect(await stateOf(wiped, section)).toBeUndefined();
    // No household key yet (the licence worker derives it from the code): nothing sent.
    const calls = house.calls.length;
    expect((await run(wiped)).state).toBe('none');
    expect(house.calls).toHaveLength(calls);
    expect(favKeys(await profileOf(wiped))).toEqual([K1, K2, K4]);
    // The key again: a first sync (a union), where the household's tombstone beats K1 from the backup.
    await putKv(wiped.factory, LICENCE_HOUSEHOLD_KEY, { code: CODE, key: toBase64Url(HK) });
    const pushed = house.pushes(a.tvId).length;
    const first = synced(await run(wiped));
    expect(first.changed.sections).toContain('fav');
    const restored = await profileOf(wiped);
    expect(favKeys(restored)).toEqual([K2, K3, K4]);
    expect(restored.favouriteLists?.find((l) => l.name === 'Kids')?.keys.slice().sort()).toEqual([K2, K3, K4]);
    // K4 went to the household (pushed under the same seat).
    expect(house.pushes(a.tvId).length).toBeGreaterThan(pushed);
    // B takes K4, and K1 stays removed.
    synced(await run(b));
    expect(favKeys(await profileOf(b))).toEqual([K2, K3, K4]);
  });
});

describe('the sync service: during a run', () => {
  it('keeps an edit made during a run: it ends in the profile, stays a change and goes at the next run', async () => {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    let once = true;
    house.before = async (kind) => {
      if (kind !== 'push' || !once) return;
      once = false;
      await edit(a, withFav(K2));
    };
    synced(await run(a));
    expect(favKeys(await profileOf(a))).toEqual([K1, K2]);
    const fresh = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(fresh));
    expect(favKeys(await profileOf(fresh))).toEqual([K1]);
    expect(Object.keys(((await stateOf(a, 'fav')) as SectionState).changes.items).length).toBeGreaterThan(0);
    synced(await run(a));
    synced(await run(fresh));
    expect(favKeys(await profileOf(fresh))).toEqual([K1, K2]);
  });

  it('puts nothing when the profile is gone by the commit', async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }));
    house.before = async (kind) => {
      if (kind !== 'push') return;
      await transact(await open(a.factory), STORE.profile, 'readwrite', (tx) => {
        tx.objectStore(STORE.profile).delete('current');
      });
    };
    synced(await run(a));
    expect(await loadProfile(await open(a.factory))).toBeNull();
    expect(await kv(a, SYNC_IDS_KEY)).toBeUndefined();
  });

  it("retries a conflict: pulls again, merges another TV's push and pushes", async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }));
    const b = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    synced(await run(b));
    await edit(a, withFav(K1));
    await edit(b, withFav(K2));
    let once = true;
    house.before = async (kind, tvId) => {
      if (kind !== 'push' || tvId !== a.tvId || !once) return;
      once = false;
      synced(await run(b));
    };
    synced(await run(a));
    expect(house.calls.filter((call) => call.tvId === a.tvId).slice(-4).map((call) => call.kind)).toEqual(['pull', 'push', 'pull', 'push']);
    expect(favKeys(await profileOf(a))).toEqual([K1, K2]);
    house.before = null;
    synced(await run(b));
    expect(favKeys(await profileOf(b))).toEqual([K1, K2]);
  });

  it('counts a slot the push answer leaves out as a conflict: it pulls again', async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    await edit(a, withFav(K1));
    await edit(a, (p) => ({ ...p, prayerOff: true }));
    house.omit = slotOf('fav');
    synced(await run(a));
    expect(house.calls.slice(-3).map((call) => call.kind)).toEqual(['pull', 'push', 'pull']);
    expect(((await stateOf(a, 'fav')) as SectionState).base?.rev).toBe(2);
    expect(((await stateOf(a, 'settings')) as SectionState).base?.rev).toBe(2);
  });

  it('ends the run after three conflicts, keeping what it settled', async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    await edit(a, withFav(K1));
    await edit(a, (p) => ({ ...p, prayerOff: true }));
    house.before = (kind, tvId) => {
      if (kind === 'push' && tvId === a.tvId) house.pushOver('fav', (doc) => ({ ...doc, items: { ...doc.items, ['g:' + String(time.t)]: { t: 1 } } }));
    };
    const result = await run(a);
    expect(result).toMatchObject({ state: 'failed', failure: 'conflict' });
    expect(house.pushes(a.tvId)).toHaveLength(4);
    // The fav change stays to send; settings went.
    expect(Object.keys(((await stateOf(a, 'fav')) as SectionState).changes.items).length).toBeGreaterThan(0);
    expect(((await stateOf(a, 'settings')) as SectionState).changes).toEqual({ items: {}, registers: {} });
  });
});

describe('the sync service: the household slots', () => {
  it('pushes every section on the floor when the household slots were swept (step 80e3)', async () => {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    synced(await run(a));
    await edit(a, withFav(K2));
    house.sweep();
    expect(house.floor).toBe(1);
    synced(await run(a));
    const last = house.pushes(a.tvId).slice(-1)[0] as Call;
    const slots = last.body.slots as Record<string, { base: number }>;
    expect(Object.keys(slots)).toHaveLength(SECTIONS.length);
    for (const slot of Object.keys(slots)) expect(slots[slot]?.base).toBe(1);
    for (const section of SECTIONS) expect(house.rows[slotOf(section)]?.rev).toBe(2);
    const fresh = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(fresh));
    expect(favKeys(await profileOf(fresh))).toEqual([K1, K2]);
  });

  it('meets a sweep between its pull and its push: a push on the latest revision is stored above the floor, the rest go at the next run', async () => {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    synced(await run(a));
    await edit(a, withFav(K2));
    let once = true;
    house.before = (kind) => {
      if (kind !== 'push' || !once) return;
      once = false;
      house.sweep();
    };
    synced(await run(a));
    expect(Object.keys(house.rows)).toEqual([slotOf('fav')]);
    expect(house.rows[slotOf('fav')]?.rev).toBe(2);
    synced(await run(a));
    const last = house.pushes(a.tvId).slice(-1)[0] as Call;
    const slots = last.body.slots as Record<string, { base: number }>;
    expect(Object.keys(slots)).toHaveLength(SECTIONS.length - 1);
    for (const slot of Object.keys(slots)) expect(slots[slot]?.base).toBe(1);
    for (const section of SECTIONS) expect(house.rows[slotOf(section)]?.rev).toBe(2);
  });

  it('merges a revision lower than its base (a server sending an old copy) as a first sync: its edits go (step 80e3)', async () => {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    synced(await run(a));
    const old = { ...house.rows };
    await edit(a, withFav(K2));
    synced(await run(a));
    expect(house.rows[slotOf('fav')]?.rev).toBe(2);
    house.rows = old;
    await edit(a, withFav(K3));
    synced(await run(a));
    expect(house.rows[slotOf('fav')]?.rev).toBe(2);
    const fresh = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(fresh));
    expect(favKeys(await profileOf(fresh))).toEqual([K1, K2, K3]);
  });

  it("writes over a slot that doesn't open, on its revision", async () => {
    const house = new House();
    house.rows[slotOf('watch')] = { rev: 4, at: 1, envelope: sealSection(gzipSync(new TextEncoder().encode('{}')), new Uint8Array(32).fill(1)) };
    const a = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    const watch = (house.pushes(a.tvId)[0] as Call).body.slots as Record<string, { base: number }>;
    expect(watch[slotOf('watch')]?.base).toBe(4);
    expect(house.rows[slotOf('watch')]?.rev).toBe(5);
    expect(house.doc('watch')?.rev).toBe(5);
  });

  it('neither applies nor pushes a section of a higher format', async () => {
    const house = new House();
    const doc = { v: 2, section: 'settings', rev: 3, pruned: 0, items: {}, registers: { hijri: { t: 9, value: 1 } } };
    const envelope = sealSection(gzipSync(new TextEncoder().encode(JSON.stringify(doc))), keyOf('settings'));
    house.rows[slotOf('settings')] = { rev: 3, at: 1, envelope };
    const a = await makeTv(house, profile({ sources: [S1] }));
    const result = synced(await run(a));
    expect(result.newer).toEqual(['settings']);
    expect(house.rows[slotOf('settings')]).toEqual({ rev: 3, at: 1, envelope });
    expect(Object.keys((house.pushes(a.tvId)[0] as Call).body.slots as object)).toHaveLength(SECTIONS.length - 1);
    expect(await stateOf(a, 'settings')).toBeUndefined();
    expect(await stateOf(a, 'fav')).toBeDefined();
  });
});

describe('the sync service: snapshots and "Keep this TV in sync" (step 80f1)', () => {
  /** `n` live keys of s1 from `x:s1:live:<100 + from>`. */
  const keysFrom = (from: number, n: number): string[] => Array.from({ length: n }, (_, i) => `x:s1:live:${String(100 + from + i)}`);
  /** Hidden channels: one lineup item each. */
  const edits = (keys: readonly string[]) => keys.map((key) => channelEdit(key, { hidden: true }));
  const withoutEdits = (keys: readonly string[]) => (p: ProfileDoc): ProfileDoc => ({ ...p, channelEdits: (p.channelEdits ?? []).filter((e) => !keys.includes(e.key)) });
  const callsOf = (house: House, tv: Tv): number => house.calls.filter((call) => call.tvId === tv.tvId).length;

  async function syncSnapshots(tv: Tv): Promise<ProfileSnapshot[]> {
    return (await listSnapshots(await open(tv.factory))).filter((snap) => snap.reason === 'sync');
  }

  it('keeps the profile an apply replaces as a sync snapshot when it removes more than 20 items: not for 20, nor for items added', async () => {
    expect(SYNC_SNAPSHOT_ITEMS).toBe(20);
    const house = new House();
    const all = keysFrom(0, 41);
    const a = await makeTv(house, profile({ sources: [S1], channelEdits: edits(all) }));
    const b = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    synced(await run(b));
    expect((await profileOf(b)).channelEdits).toHaveLength(41);
    expect(await syncSnapshots(b)).toEqual([]);
    await edit(a, withoutEdits(all.slice(0, 20)));
    synced(await run(a));
    synced(await run(b));
    expect((await profileOf(b)).channelEdits).toHaveLength(21);
    expect(await syncSnapshots(b)).toEqual([]);
    await edit(a, withoutEdits(all.slice(20)));
    synced(await run(a));
    const before = await profileOf(b);
    synced(await run(b));
    expect((await profileOf(b)).channelEdits ?? []).toEqual([]);
    const snaps = await syncSnapshots(b);
    expect(snaps).toHaveLength(1);
    expect(snaps[0]?.doc).toEqual(before);
    expect(snaps[0]?.savedAt).toBe(b.clock.now());
  });

  it('keeps one when the apply removes a source with none of its items, in a slot of its own', async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1, S2] }));
    const b = await makeTv(house, profile({ sources: [S1, S2] }));
    synced(await run(a));
    synced(await run(b));
    // An edit on b: its daily snapshot takes a slot.
    await edit(b, (p) => ({ ...p, prayerOff: true }));
    synced(await run(b));
    await edit(a, (p) => ({ ...p, sources: p.sources.filter((s) => s.id !== 's2') }));
    synced(await run(a));
    const before = await profileOf(b);
    synced(await run(b));
    expect((await profileOf(b)).sources.map((s) => s.id)).toEqual(['s1']);
    const snaps = await listSnapshots(await open(b.factory));
    expect(snaps.map((snap) => snap.reason).sort()).toEqual(['daily', 'sync']);
    expect(snaps.find((snap) => snap.reason === 'sync')?.doc).toEqual(before);
  });

  it('counts the items of every section the apply changed: 5 favourites in a list (10 items) and 11 channel edits make one', async () => {
    const house = new House();
    const favs = keysFrom(0, 5);
    let start = profile({ sources: [S1], channelEdits: edits(keysFrom(20, 11)) });
    for (const key of favs) start = withFav(key)(start);
    const a = await makeTv(house, start);
    const b = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    synced(await run(b));
    expect(favKeys(await profileOf(b))).toEqual(favs);
    expect((await profileOf(b)).channelEdits).toHaveLength(11);
    await edit(a, (p) => {
      let next: ProfileDoc = { ...p, channelEdits: [] };
      for (const key of favs) next = withoutFav(key)(next);
      return next;
    });
    synced(await run(a));
    expect(synced(await run(b)).changed.sections).toEqual(['fav', 'lineup']);
    expect(await syncSnapshots(b)).toHaveLength(1);
  });

  it('answers off without a yes: nothing sent or taken, and the edits made meanwhile go once it is on again', async () => {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    const b = await makeTv(house, profile({ sources: [S1] }));
    synced(await run(a));
    const calls = callsOf(house, a);
    expect(await a.service.run({ base: BASE, on: false, lang: 'ar' })).toEqual({ state: 'off' });
    expect((await kv(a, TV_ANSWERS_KEY)) as TvAnswers).toEqual({ v: 1, sync: { yes: false, at: a.clock.now(), lang: 'ar' } });
    await edit(a, withFav(K2));
    expect(await run(a)).toEqual({ state: 'off' });
    synced(await run(b));
    expect(favKeys(await profileOf(b))).toEqual([K1]);
    await edit(b, withFav(K3));
    synced(await run(b));
    expect(await run(a)).toEqual({ state: 'off' });
    expect(callsOf(house, a)).toBe(calls);
    expect(favKeys(await profileOf(a))).toEqual([K1, K2]);
    synced(await a.service.run({ base: BASE, on: true, lang: 'en' }));
    expect(saidYes(readTvAnswers(await kv(a, TV_ANSWERS_KEY)), 'sync')).toBe(true);
    expect(favKeys(await profileOf(a))).toEqual([K1, K2, K3]);
    synced(await run(b));
    expect(favKeys(await profileOf(b))).toEqual([K1, K2, K3]);
  });

  it("counts no answer, or one it can't read, as off, and refuses a switch that isn't on or off or has no language", async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }), { unanswered: true });
    expect(await run(a)).toEqual({ state: 'off' });
    await putKv(a.factory, TV_ANSWERS_KEY, { v: 1, sync: 'yes' });
    expect(await run(a)).toEqual({ state: 'off' });
    expect(house.calls).toEqual([]);
    await expect(a.service.run({ base: BASE, on: 'no' as unknown as boolean, lang: 'en' })).rejects.toThrow(TypeError);
    await expect(a.service.run({ base: BASE, on: true })).rejects.toThrow(TypeError);
    expect(await run(a)).toEqual({ state: 'off' });
  });
});

describe('the sync service: refusals', () => {
  async function syncedTv() {
    const house = new House();
    const a = await makeTv(house, withFav(K1)(profile({ sources: [S1] })));
    synced(await run(a));
    return { house, a };
  }

  async function syncRecords(tv: Tv): Promise<unknown[]> {
    const out: unknown[] = [await kv(tv, SYNC_IDS_KEY)];
    for (const section of SECTIONS) out.push(await kv(tv, syncSectionKey(section)));
    return out;
  }

  it('forgets every sync record at a 401 or a 404, keeping the profile', async () => {
    for (const how of ['unseat', 'pull 404', 'push 401'] as const) {
      const { house, a } = await syncedTv();
      if (how === 'unseat') house.unseat(a.master);
      else if (how === 'pull 404') house.refuse = { kind: 'pull', status: 404 };
      else {
        // Another TV's favourite waits at the household: a TV whose push (of settings) is refused doesn't take it.
        const b = await makeTv(house, withFav(K3)(profile({ sources: [S1] })));
        synced(await run(b));
        await edit(a, (p) => ({ ...p, prayerOff: true }));
        house.refuse = { kind: 'push', status: 401 };
      }
      const before = await profileOf(a);
      expect(await run(a), how).toEqual({ state: 'gone' });
      expect(await syncRecords(a), how).toEqual(new Array(1 + SECTIONS.length).fill(undefined));
      expect(await profileOf(a), how).toEqual(before);
    }
  });

  it("answers too-large when the household's caps refuse the push: nothing pushed is committed", async () => {
    const { house, a } = await syncedTv();
    await edit(a, withFav(K2));
    const fav = await stateOf(a, 'fav');
    house.refuse = { kind: 'push', status: 413 };
    expect(await run(a)).toMatchObject({ state: 'too-large', failure: null });
    expect(await stateOf(a, 'fav')).toEqual(fav);
  });

  it('answers failed, writing nothing, with no connection, a status or an answer that is not the wire', async () => {
    const { house, a } = await syncedTv();
    const records = await syncRecords(a);
    house.offline = true;
    expect(await run(a)).toMatchObject({ state: 'failed', failure: 'network' });
    house.offline = false;
    house.refuse = { kind: 'pull', status: 503 };
    expect(await run(a)).toMatchObject({ state: 'failed', failure: 'status' });
    expect(await syncRecords(a)).toEqual(records);
    // A first sync in an empty household whose push fails keeps nothing: every section had something to push.
    const empty = new House();
    empty.refuse = { kind: 'push', status: 503 };
    const fresh = await makeTv(empty, profile({ sources: [S1] }));
    expect(await run(fresh)).toMatchObject({ state: 'failed', failure: 'status' });
    expect(await syncRecords(fresh)).toEqual(new Array(1 + SECTIONS.length).fill(undefined));
  });

  it('neither pushes nor commits a section too large to seal: too-large, the rest synced', async () => {
    const house = new House();
    // About 600 KB of random letters: past an envelope's ciphertext once gzipped.
    let big = '';
    for (let i = 0; i < 600_000; i++) big += String.fromCharCode(97 + Math.floor(Math.random() * 26));
    const a = await makeTv(house, { ...profile({ sources: [S1] }), favourites: [fav(K1, { normName: big })], favouriteLists: [{ id: 'l1', name: 'Kids', keys: [K1] }] });
    expect(await run(a)).toMatchObject({ state: 'too-large', failure: null });
    expect(Object.keys((house.pushes(a.tvId)[0] as Call).body.slots as object)).toHaveLength(SECTIONS.length - 1);
    expect(house.rows[slotOf('fav')]).toBeUndefined();
    expect(await stateOf(a, 'fav')).toBeUndefined();
    expect(await stateOf(a, 'sources')).toBeDefined();
  });

  it('answers failed (storage) when the commit finds storage full', async () => {
    const house = new House();
    const full = (db: IDBDatabase): IDBDatabase => {
      const transaction = db.transaction.bind(db);
      db.transaction = ((stores: string | string[], mode?: IDBTransactionMode) => {
        if (mode === 'readwrite') throw new DOMException('Quota', 'QuotaExceededError');
        return transaction(stores, mode);
      }) as IDBDatabase['transaction'];
      return db;
    };
    const a = await makeTv(house, profile({ sources: [S1] }), { wrap: full });
    expect(await run(a)).toMatchObject({ state: 'failed', failure: 'storage' });
    expect(await kv(a, SYNC_IDS_KEY)).toBeUndefined();
  });

  it('serves run as the worker does', async () => {
    const house = new House();
    const a = await makeTv(house, profile({ sources: [S1] }));
    const handlers = syncHandlers({ openDb: () => open(a.factory), transport: house.transport, clock: a.clock });
    expect((await handlers.run({ base: BASE })).state).toBe('synced');
  });
});
