// One sync run's pure parts (RELAY step 80e1a, ADR-018 §E and §G): a slot opened and sealed, the
// household's side of each section, this TV's side, the merge and what it pushes, and the commit
// (`settle`): edits made during a run stay changes, and a stamp right after a commit records
// nothing. TVs and the household are simulated here; the service (80e1b) does the I/O.

import type { SyncEnvelope } from '@lablo/crypto';
import { guideSid, sealSection, sourceSid, syncKeys, utf8 } from '@lablo/crypto';
import type { SyncDoc } from '@lablo/core/sync-merge';
import { canonicalJson } from '@lablo/core/sync-merge';
import { SYNC_CT_MAX_BYTES } from '@lablo/protocol/sync-limits';
import fc from 'fast-check';
import { gzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { ProfileDoc, StoredSource } from './profile';
import type { SectionName, SyncIds } from './sync-sections';
import { householdKey, sectionValues } from './sync-sections';
import type { SyncIdMakers } from './sync-sources';
import type { SectionStates } from './sync-state';
import { NO_CHANGES, firstSyncDoc, stampSections } from './sync-state';
import type { Remote, SectionRun } from './sync-run';
import { SYNC_KEEP_MS, SYNC_PLAIN_MAX_BYTES, haveOf, localOf, mergeOne, openSlot, planRun, remoteOf, sealDoc, settle } from './sync-run';
import { SECTIONS, docOf, fav, profile, profileArb, sent } from './sync-test-support';

const HK = new Uint8Array(32).fill(7);
const KEYS = syncKeys(HK, SECTIONS);
const KEY = (s: SectionName): Uint8Array => KEYS.keys[s] as Uint8Array;
let lists = 0;
const MAKE: SyncIdMakers = {
  sourceSid: (identity) => sourceSid(KEYS.idKey, identity),
  guideSid: (link) => guideSid(KEYS.idKey, link),
  listId: () => 'L' + String((lists += 1)).padStart(21, '_'),
};
const NO_IDS: SyncIds = { sources: {}, lists: {}, guides: {} };
const NOW = 1_000_000;
const S1: StoredSource = { id: 's1', type: 'xtream', name: 'Cedar', account: { base: 'http://panel.test:8080', username: 'u1', password: 'p1' }, added: 1 };
const S2: StoredSource = { id: 's2', type: 'm3u', name: 'Falcon', url: 'http://p.test/a.m3u', added: 1 };
const SID1 = MAKE.sourceSid('http://panel.test:8080\nu1');

/** A TV: its profile, its sync state and its ids. */
interface Tv {
  readonly profile: ProfileDoc;
  readonly states: SectionStates;
  readonly ids: SyncIds;
}
/** The household's documents as the server keeps them. */
type House = { [S in SectionName]?: SyncDoc };

const fresh = (p: ProfileDoc): Tv => ({ profile: p, states: {}, ids: NO_IDS });

/** One run of `tv` against `house` (pull, merge, push, commit), `during` an edit made while it ran. */
function run(tv: Tv, house: House, now: number, during?: (p: ProfileDoc) => ProfileDoc): { tv: Tv; house: House; pushed: SectionName[] } {
  const remotes: { [S in SectionName]?: Remote } = {};
  for (const s of SECTIONS) {
    const doc = house[s];
    remotes[s] = doc === undefined ? { doc: null, rev: 0 } : { doc, rev: doc.rev };
  }
  const plan = planRun(tv.profile, tv.states, tv.ids, remotes, MAKE, now);
  const runs: { [S in SectionName]?: SectionRun } = {};
  const next: House = { ...house };
  for (const s of SECTIONS) {
    const one = plan.sections[s];
    if (one === undefined) continue;
    const doc = one.merged.push ?? one.merged.doc;
    if (one.merged.push !== null) next[s] = one.merged.push;
    runs[s] = { local: one.local, doc, joined: one.merged.joined };
  }
  const settled = settle(during === undefined ? tv.profile : during(tv.profile), runs, plan.ids, MAKE, now);
  const pushed = SECTIONS.filter((s) => next[s] !== house[s]);
  return { tv: { profile: settled.profile, states: { ...tv.states, ...settled.states }, ids: settled.ids }, house: next, pushed };
}

/** Every section stamped again records nothing. */
function expectSettled(tv: Tv, now: number): void {
  const again = stampSections(tv.states, tv.profile, tv.ids, now);
  for (const s of SECTIONS) expect(again[s], s).toBe(tv.states[s]);
}

/** Each change is stamped after the base entry it replaces (ADR-018 §G), so it wins a later merge. */
function expectAfterBase(tv: Tv): void {
  for (const s of SECTIONS) {
    const state = tv.states[s];
    if (state === undefined || state.base === null) continue;
    for (const [id, change] of Object.entries(state.changes.items)) {
      const was = state.base.items[id];
      if (was !== undefined) expect(change.t, `${s} ${id}`).toBeGreaterThan(was.t);
    }
    for (const [name, change] of Object.entries(state.changes.registers)) {
      const was = state.base.registers[name];
      if (was !== undefined) expect(change.t, `${s} ${name}`).toBeGreaterThan(was.t);
    }
  }
}

const values = (p: ProfileDoc, s: SectionName, ids: SyncIds): string => canonicalJson(sectionValues(p, s, ids));

const K1 = 'x:s1:live:1';
/** TV A with S1, a favourite in list "Kids", synced; then TV B with S1, synced after it. */
function twoSynced(): { a: Tv; b: Tv; house: House } {
  const first = run(fresh(profile({ sources: [S1], favourites: [fav(K1)], favouriteLists: [{ id: 'l1', name: 'Kids', keys: [K1] }] })), {}, NOW);
  const second = run(fresh(profile({ sources: [S1] })), first.house, NOW + 1);
  return { a: first.tv, b: second.tv, house: second.house };
}

/** `tv` after an edit its writer stamps at `now`. */
function afterEdit(tv: Tv, change: (p: ProfileDoc) => ProfileDoc, now: number): Tv {
  const p = change(tv.profile);
  return { ...tv, profile: p, states: stampSections(tv.states, p, tv.ids, now) };
}

/** The profile's one list renamed, and its favourite's group set. */
const renamed = (name: string, group: string) => (p: ProfileDoc): ProfileDoc => ({
  ...p,
  favourites: p.favourites.map((f) => ({ ...f, group })),
  favouriteLists: (p.favouriteLists ?? []).map((l) => ({ ...l, name })),
});

describe('openSlot and sealDoc', () => {
  const doc = (rev: number): SyncDoc => ({ ...docOf('fav', { items: { 'f:k': { a: 1 } }, registers: { lists: [] } }), rev });

  it('opens what it sealed: the same document (a property, over every section of any profile)', () => {
    fc.assert(
      fc.property(profileArb, fc.integer({ min: 1, max: 99 }), (p, rev) => {
        for (const s of SECTIONS) {
          const sealed = { ...firstSyncDoc(s, sectionValues(p, s, NO_IDS)), rev };
          const envelope = sealDoc(sealed, KEY(s)) as SyncEnvelope;
          expect(openSlot(envelope, KEY(s), s, rev)).toEqual(sealed);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("is `unreadable` under another section's key, at another revision, or naming another section", () => {
    const envelope = sealDoc(doc(3), KEY('fav')) as SyncEnvelope;
    expect(openSlot(envelope, KEY('lineup'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(envelope, KEY('fav'), 'fav', 4)).toBe('unreadable');
    expect(openSlot(sealDoc({ ...doc(3), section: 'watch' }, KEY('fav')) as SyncEnvelope, KEY('fav'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(envelope, KEY('fav'), 'fav', 3)).toEqual(doc(3));
  });

  it('is `unreadable` when the plaintext is not gzip, not UTF-8 JSON, not a document, or an older format', () => {
    const sealed = (bytes: Uint8Array): SyncEnvelope => sealSection(bytes, KEY('fav'));
    expect(openSlot(sealed(utf8('{}')), KEY('fav'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(sealed(gzipSync(utf8('{'))), KEY('fav'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(sealed(gzipSync(new Uint8Array([0xff]))), KEY('fav'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(sealed(gzipSync(utf8('[1]'))), KEY('fav'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(sealed(gzipSync(utf8('null'))), KEY('fav'), 'fav', 3)).toBe('unreadable');
    expect(openSlot(sealed(gzipSync(utf8(JSON.stringify({ ...doc(3), v: 0 })))), KEY('fav'), 'fav', 3)).toBe('unreadable');
    // A byte that isn't UTF-8 inside a string of an otherwise good document.
    const good = utf8(JSON.stringify({ ...doc(3), items: { 'f:k': { t: 1, a: '#' } } }));
    const bad = good.slice();
    bad[good.indexOf(0x23)] = 0xff;
    expect(openSlot(sealed(gzipSync(good)), KEY('fav'), 'fav', 3)).not.toBe('unreadable');
    expect(openSlot(sealed(gzipSync(bad)), KEY('fav'), 'fav', 3)).toBe('unreadable');
  });

  it('is `newer` for a higher format, whatever else it holds', () => {
    const sealed = sealSection(gzipSync(utf8(JSON.stringify({ v: 2, anything: true }))), KEY('fav'));
    expect(openSlot(sealed, KEY('fav'), 'fav', 3)).toBe('newer');
  });

  it('opens and seals a document up to SYNC_PLAIN_MAX_BYTES of JSON, and none past it', () => {
    const filled = (bytes: number): SyncDoc => {
      const base = { ...doc(3), items: { 'f:k': { t: 1, a: '' } } } as SyncDoc;
      return { ...base, items: { 'f:k': { t: 1, a: 'x'.repeat(bytes - utf8(JSON.stringify(base)).length) } } } as SyncDoc;
    };
    const most = filled(SYNC_PLAIN_MAX_BYTES);
    expect(openSlot(sealDoc(most, KEY('fav')) as SyncEnvelope, KEY('fav'), 'fav', 3)).toEqual(most);
    const past = filled(SYNC_PLAIN_MAX_BYTES + 1);
    expect(sealDoc(past, KEY('fav'))).toBeNull();
    expect(openSlot(sealSection(gzipSync(utf8(JSON.stringify(past))), KEY('fav')), KEY('fav'), 'fav', 3)).toBe('unreadable');
  });

  it('seals nothing past the envelope cap', () => {
    // Random base64url text: gzip can't shrink it below its 6 bits a character.
    const noise = (chars: number): string => {
      let seed = 12345;
      const out: string[] = [];
      for (let i = 0; i < chars; i++) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        out.push('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.charAt(seed >>> 26));
      }
      return out.join('');
    };
    const big = (chars: number): SyncDoc => ({ ...doc(1), items: { 'f:k': { t: 1, text: noise(chars) } } });
    const over = Math.ceil((SYNC_CT_MAX_BYTES * 8) / 6) + 1000;
    expect(sealDoc(big(over), KEY('fav'))).toBeNull();
    expect(sealDoc(big(Math.floor(over / 2)), KEY('fav'))).not.toBeNull();
    // At the edge: the first size whose gzip and 16-byte tag pass the cap, though its gzip alone doesn't.
    const zipped = (chars: number): number => gzipSync(utf8(JSON.stringify(big(chars)))).length;
    let lo = Math.floor(over / 2);
    let hi = over;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (zipped(mid) + 16 > SYNC_CT_MAX_BYTES) hi = mid;
      else lo = mid;
    }
    expect(zipped(hi)).toBeLessThanOrEqual(SYNC_CT_MAX_BYTES);
    expect(sealDoc(big(hi), KEY('fav'))).toBeNull();
    const fits = sealDoc(big(lo), KEY('fav')) as SyncEnvelope;
    expect(fits.ct.length).toBe(Math.ceil(((zipped(lo) + 16) * 4) / 3));
  });
});

describe('remoteOf and haveOf', () => {
  const base: SyncDoc = { ...docOf('fav', { items: {}, registers: {} }), rev: 5 };

  const envelope = (rev: number) => sealDoc({ ...base, rev }, KEY('fav')) as SyncEnvelope;

  it('reads each slot against the base', () => {
    expect(remoteOf('fav', base, undefined, KEY('fav'), 0)).toEqual({ doc: null, rev: 0 });
    expect(remoteOf('fav', base, { rev: 5, at: 1 }, KEY('fav'), 0)).toEqual({ doc: base, rev: 5, first: false });
    expect(remoteOf('fav', base, { rev: 6, at: 1 }, KEY('fav'), 0)).toBe('skip');
    expect(remoteOf('fav', null, { rev: 1, at: 1 }, KEY('fav'), 0)).toBe('skip');
    expect(remoteOf('fav', base, { rev: 6, at: 1, envelope: envelope(6) }, KEY('fav'), 0)).toEqual({ doc: { ...base, rev: 6 }, rev: 6, first: false });
    expect(remoteOf('fav', null, { rev: 6, at: 1, envelope: envelope(6) }, KEY('watch'), 0)).toEqual({ doc: null, rev: 6, first: false });
    const newer = sealSection(gzipSync(utf8('{"v":2}')), KEY('fav'));
    expect(remoteOf('fav', base, { rev: 6, at: 1, envelope: newer }, KEY('fav'), 0)).toBe('newer');
  });

  it('reads a slot the pull leaves out at the floor, a base at or below the floor as a first sync, and so a lower revision (step 80e3)', () => {
    // A slot the household doesn't have: its floor, no document (this TV's section is kept whole).
    expect(remoteOf('fav', base, undefined, KEY('fav'), 9)).toEqual({ doc: null, rev: 9 });
    expect(remoteOf('fav', null, undefined, KEY('fav'), 9)).toEqual({ doc: null, rev: 9 });
    // The base predates a sweep: its revision is at most the floor.
    expect(remoteOf('fav', base, { rev: 6, at: 1, envelope: envelope(6) }, KEY('fav'), 5)).toEqual({ doc: { ...base, rev: 6 }, rev: 6, first: true });
    expect(remoteOf('fav', base, { rev: 6, at: 1, envelope: envelope(6) }, KEY('fav'), 4)).toEqual({ doc: { ...base, rev: 6 }, rev: 6, first: false });
    expect(remoteOf('fav', base, { rev: 5, at: 1 }, KEY('fav'), 5)).toEqual({ doc: base, rev: 5, first: true });
    // A lower revision than the base's (a server sending an old copy): a first sync, not skipped.
    expect(remoteOf('fav', base, { rev: 4, at: 1, envelope: envelope(4) }, KEY('fav'), 0)).toEqual({ doc: { ...base, rev: 4 }, rev: 4, first: true });
    // Without a base it is a first sync anyway.
    expect(remoteOf('fav', null, { rev: 6, at: 1, envelope: envelope(6) }, KEY('fav'), 9)).toEqual({ doc: { ...base, rev: 6 }, rev: 6, first: false });
  });

  it("asks for the revision of each section with a base, by its slot", () => {
    const states: SectionStates = { fav: { base, changes: NO_CHANGES }, watch: { base: null, changes: NO_CHANGES } };
    expect(haveOf(states, KEYS.slots)).toEqual({ [KEYS.slots.fav as string]: 5 });
    expect(haveOf({}, KEYS.slots)).toEqual({});
    // The wire's `have` holds revisions from 1; a section without a slot here isn't asked for.
    expect(haveOf({ fav: { base: { ...base, rev: 0 }, changes: NO_CHANGES } }, KEYS.slots)).toEqual({});
    expect(haveOf(states, {})).toEqual({});
  });
});

describe('localOf and mergeOne', () => {
  const ids: SyncIds = { sources: { s1: SID1 }, lists: {}, guides: {} };
  const k1 = 'x:s1:live:1';
  const f1 = 'f:' + (householdKey(k1, ids) as string);

  it('is a first sync without a base: the profile with its own times', () => {
    const p = profile({ sources: [S1], favourites: [fav(k1)] });
    const want = firstSyncDoc('fav', sectionValues(p, 'fav', ids));
    expect(localOf('fav', null, p, ids, NOW)).toEqual(want);
    expect(localOf('fav', { base: null, changes: NO_CHANGES }, p, ids, NOW)).toEqual(want);
  });

  it("stamps what only the run's ids can name, and clamps a change ahead of household time", () => {
    const p = profile({ sources: [S1], favourites: [fav(k1)] });
    const base: SyncDoc = { ...docOf('fav', { items: {}, registers: {} }), rev: 2 };
    const local = localOf('fav', { base, changes: NO_CHANGES }, p, ids, NOW);
    expect(local.items[f1]?.t).toBe(NOW);
    const fields = sectionValues(p, 'fav', ids).items[f1];
    const ahead = localOf('fav', { base, changes: { items: { [f1]: { ...fields, t: NOW + 99 } }, registers: {} } }, p, ids, NOW);
    expect(ahead.items[f1]?.t).toBe(NOW);
  });

  it('pushes into an empty slot at revision 1, and on the revision of one that did not open', () => {
    const local = localOf('fav', null, profile(), NO_IDS, NOW);
    expect(mergeOne('fav', null, local, null, 0, NOW).push?.rev).toBe(1);
    const over = mergeOne('fav', null, local, null, 6, NOW);
    expect([over.doc.rev, over.push?.rev]).toEqual([6, 7]);
  });

  it('pushes nothing when the household has the merged document', () => {
    const remote: SyncDoc = { ...docOf('fav', { items: { [f1]: { a: 1 } }, registers: {} }), rev: 3 };
    const merged = mergeOne('fav', remote, remote, remote, 3, NOW);
    expect(merged.push).toBeNull();
    expect(merged.doc).toEqual(remote);
  });

  it(`prunes tombstones ${SYNC_KEEP_MS} ms old, and pushes the pruned document`, () => {
    const remote: SyncDoc = { ...docOf('fav', { items: {}, registers: {} }), rev: 3, items: { old: { t: 10, gone: true }, young: { t: NOW - 5, gone: true } } };
    const merged = mergeOne('fav', remote, remote, remote, 3, SYNC_KEEP_MS + 10);
    expect(merged.push).toEqual({ ...remote, rev: 4, pruned: 10, items: { young: remote.items.young } });
  });
});

describe('planRun', () => {
  it('lists a newer section and merges none of it; skips a skipped one', () => {
    const plan = planRun(profile(), {}, NO_IDS, { fav: 'newer', watch: 'skip', recent: { doc: null, rev: 0 } }, MAKE, NOW);
    expect(plan.newer).toEqual(['fav']);
    expect(Object.keys(plan.sections)).toEqual(['recent']);
  });

  it("matches a source without its login to the household's entry before its items are sent", () => {
    const withLogin = run(fresh(profile({ sources: [S1], favourites: [fav('x:s1:live:1')] })), {}, NOW).house;
    const bare: StoredSource = { ...S1, account: null, base: 'http://panel.test:8080', id: 's3' } as StoredSource;
    const plan = planRun(profile({ sources: [bare] }), {}, NO_IDS, { sources: { doc: withLogin.sources as SyncDoc, rev: 1 } }, MAKE, NOW);
    expect(plan.ids.sources).toEqual({ s3: SID1 });
    // A pull that brings no new `sources` document: the household's as last seen.
    const seen: SectionStates = { sources: { base: withLogin.sources as SyncDoc, changes: NO_CHANGES } };
    for (const sources of ['skip', 'newer', { doc: null, rev: 1 }] as const) {
      expect(planRun(profile({ sources: [bare] }), seen, NO_IDS, { sources }, MAKE, NOW).ids.sources, JSON.stringify(sources)).toEqual({ s3: SID1 });
    }
  });

  it('merges a first remote as a union, this TV still its base with its changes (step 80e3)', () => {
    const { a, house } = twoSynced();
    const K2 = 'x:s1:live:2';
    const edited = afterEdit(a, (p) => ({ ...p, favourites: [...p.favourites, fav(K2)] }), NOW + 5);
    const known = house.fav as SyncDoc;
    // The household's document as a TV that never had K1 pushed it after a sweep.
    const lacking: SyncDoc = { ...known, rev: known.rev + 1, items: {} };
    const merged = (first: boolean): SyncDoc => (planRun(edited.profile, edited.states, edited.ids, { fav: { doc: lacking, rev: lacking.rev, first } }, MAKE, NOW + 6).sections.fav as { merged: { doc: SyncDoc } }).merged.doc;
    const k2 = 'f:' + (householdKey(K2, edited.ids) as string);
    // Three-way, what this TV didn't change and the household lacks is gone: only K2 stays.
    expect(Object.keys(merged(false).items)).toEqual([k2]);
    // A union keeps this TV's base with its change.
    expect(Object.keys(merged(true).items).sort()).toEqual([...Object.keys(known.items), k2].sort());
  });
});

describe('settle', () => {
  it('carries an edit from one TV to the other', () => {
    let a = fresh(profile({ sources: [S1] }));
    let b = fresh(profile({ sources: [S1] }));
    let house: House = {};
    ({ tv: a, house } = run(a, house, NOW));
    ({ tv: b, house } = run(b, house, NOW + 1));
    // An edit on A, stamped by its writer.
    // (A favourite is kept while a list holds it: the profile's rule.)
    const edited = profile({ ...a.profile, favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1'] }] });
    a = { ...a, profile: edited, states: stampSections(a.states, edited, a.ids, NOW + 2) };
    ({ tv: a, house } = run(a, house, NOW + 3));
    ({ tv: b, house } = run(b, house, NOW + 4));
    expect(b.profile.favourites.map((f) => f.key)).toEqual(['x:s1:live:1']);
    expectSettled(a, NOW + 5);
    expectSettled(b, NOW + 5);
  });

  it('sends the tombstones of a source removed during the run', () => {
    let a = fresh(profile({ sources: [S1, S2], favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1'] }] }));
    let house: House = {};
    ({ tv: a, house } = run(a, house, NOW));
    ({ tv: a, house } = run(a, house, NOW + 1, (p) => ({ ...p, sources: [S2], favourites: [], favouriteLists: [{ id: 'l1', name: null, keys: [] }] })));
    expect(a.states.sources?.changes.items['s:' + SID1]).toMatchObject({ gone: true });
    expect(a.states.fav?.changes.items['f:x:' + SID1 + ':live:1']).toMatchObject({ gone: true });
    expect(a.profile.sources.map((s) => s.id)).toEqual(['s2']);
    expectSettled(a, NOW + 5);
  });

  it('keeps a source and a list added during the run, and sends them at the next', () => {
    let a = fresh(profile({ sources: [S1] }));
    let house: House = {};
    ({ tv: a, house } = run(a, house, NOW));
    const added = (p: ProfileDoc): ProfileDoc => ({ ...p, sources: [S1, S2], favouriteLists: [{ id: 'l1', name: 'Kids', keys: [] }] });
    ({ tv: a, house } = run(a, house, NOW + 1, added));
    expect(a.profile.sources.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(a.profile.favouriteLists?.map((l) => l.id)).toEqual(['l1']);
    // Their ids are stored at this commit, as the next writer would give them.
    expect(Object.keys(a.ids.sources).sort()).toEqual(['s1', 's2']);
    expect(Object.keys(a.ids.lists)).toEqual(['l1']);
    expectSettled(a, NOW + 2);
    const next = run(a, house, NOW + 3);
    expect(next.pushed).toEqual(['sources', 'fav']);
    expect(Object.keys(next.house.sources?.items ?? {})).toHaveLength(2);
  });

  it('stamps an edit made during a run after the entry it replaces, on a TV whose clock is behind', () => {
    const { a, b: b0, house: h0 } = twoSynced();
    // B, its clock ahead, renames the list and regroups the favourite.
    const b = run(afterEdit(b0, renamed('Films', 'News'), NOW + 50), h0, NOW + 51);
    // A runs at NOW + 2 while its user makes the same two edits differently.
    const after = run(a, b.house, NOW + 2, renamed('Cartoons', 'Sport')).tv;
    expect(after.profile.favouriteLists?.map((l) => l.name)).toEqual(['Cartoons']);
    expect(after.profile.favourites.map((f) => f.group)).toEqual(['Sport']);
    expect(Object.keys(after.states.fav?.changes.items ?? {})).toHaveLength(1);
    expect(Object.keys(after.states.fav?.changes.registers ?? {})).toHaveLength(1);
    expectAfterBase(after);
    expectSettled(after, NOW + 3);
    // So A's edits win at B, whose clock is ahead.
    const next = run(after, b.house, NOW + 3);
    const bAfter = run(b.tv, next.house, NOW + 52).tv;
    expect(bAfter.profile.favouriteLists?.map((l) => l.name)).toEqual(['Cartoons']);
    expect(bAfter.profile.favourites.map((f) => f.group)).toEqual(['Sport']);
  });

  it('keeps no change for an edit made during a run that the household already holds, so nothing is pushed after', () => {
    const { a, b: b0, house: h0 } = twoSynced();
    const b = run(afterEdit(b0, renamed('Films', 'News'), NOW + 50), h0, NOW + 51);
    const after = run(a, b.house, NOW + 2, renamed('Films', 'News')).tv;
    expect(after.states.fav?.changes).toEqual(NO_CHANGES);
    expect(run(after, b.house, NOW + 3).pushed).toEqual([]);
  });

  it('merges each section against its base: a register edit reaches the household, and an item the household pruned stays removed', () => {
    const { a: a0, b: b0, house: h0 } = twoSynced();
    const a = run(afterEdit(a0, renamed('Films', 'News'), NOW + 2), h0, NOW + 3);
    const b = run(b0, a.house, NOW + 4);
    expect(b.tv.profile.favouriteLists?.map((l) => l.name)).toEqual(['Films']);
    // B removes the favourite; its tombstone is pruned 180 days on, before A syncs again.
    const gone = (p: ProfileDoc): ProfileDoc => ({ ...p, favourites: [], favouriteLists: (p.favouriteLists ?? []).map((l) => ({ ...l, keys: [] })) });
    const removed = run(afterEdit(b.tv, gone, NOW + 5), b.house, NOW + 6);
    const later = NOW + 6 + SYNC_KEEP_MS + 10;
    const pruned = run(removed.tv, removed.house, later);
    expect(pruned.pushed).toContain('fav');
    expect(Object.keys(pruned.house.fav?.items ?? {}).filter((id) => id.startsWith('f:'))).toEqual([]);
    const aAfter = run(a.tv, pruned.house, later + 1);
    expect(aAfter.tv.profile.favourites).toEqual([]);
    expect(Object.keys(aAfter.house.fav?.items ?? {}).filter((id) => id.startsWith('f:'))).toEqual([]);
  });

  it("carries a viewer's favourites, lists, places and channels to the TV that has that viewer, never its player choices, and brings the viewer to one without it (steps 81g3 and 81g4)", () => {
    const blank = { favourites: [], progress: {}, shows: {}, channels: [] };
    const own = { favourites: [fav(K1)], favouriteLists: [{ id: 'l1', name: 'Sara', keys: [K1] }], progress: { 'x:s1:movie:2': { positionMs: 5, lengthMs: 9, updated: 4 } }, shows: {}, channels: [], prefs: { audioLang: 'fr' } };
    const viewers = (data: object): ProfileDoc['viewers'] => [{ id: 'main', name: null, colour: 0, kind: 'adult' }, { id: 'v2', name: 'Sara', colour: 1, kind: 'adult', data: data as never }];
    let a = fresh(profile({ sources: [S1], viewers: viewers(own) }));
    let b = fresh(profile({ sources: [S1], viewers: viewers({ ...blank, prefs: { audioLang: 'ar' } }) }));
    let c = fresh(profile({ sources: [S1] }));
    let house: House = {};
    ({ tv: a, house } = run(a, house, NOW));
    ({ tv: c, house } = run(c, house, NOW + 1));
    ({ tv: b, house } = run(b, house, NOW + 2));
    const data = b.profile.viewers?.[1]?.data;
    const lid = b.ids.lists['v2/' + (data?.favouriteLists?.[0]?.id ?? '')];
    expect(data).toEqual({ ...own, favouriteLists: [{ id: lid, name: 'Sara', keys: [K1] }], prefs: { audioLang: 'ar' } });
    expect(lid).toBe(a.ids.lists['v2/l1']);
    expect(b.profile.favourites).toEqual([]);
    // C had no v2: the `viewers` section brings it (step 81g4) with its items, on the defaults.
    const cv = c.profile.viewers?.[1];
    const clid = cv?.data?.favouriteLists?.[0]?.id ?? '';
    expect(cv).toEqual({ id: 'v2', name: 'Sara', colour: 1, kind: 'adult', data: { ...blank, favourites: own.favourites, favouriteLists: [{ id: clid, name: 'Sara', keys: [K1] }], progress: own.progress } });
    expect(c.ids.lists['v2/' + clid]).toBe(a.ids.lists['v2/l1']);
    expect({ ...c.profile, viewers: undefined }).toEqual({ ...profile({ sources: [S1] }), viewers: undefined });
    ({ tv: c, house } = run(c, house, NOW + 3));
    expect(Object.keys(house.fav?.items ?? {}).filter((id) => id.indexOf(':v2/') > 0 && house.fav?.items[id]?.gone !== true)).toHaveLength(3);
    for (const tv of [a, b, c]) expectSettled(tv, NOW + 5);
  });

  it("brings a viewer made on one TV to another with its lists and a kids viewer's allow-list, and takes a removed one away with its items (step 81g4)", () => {
    const K2 = 'x:s1:live:2';
    const sara = { favourites: [fav(K1)], favouriteLists: [{ id: 'l1', name: 'Sara', keys: [K1] }], progress: {}, shows: {}, channels: [] };
    const kid = { favourites: [fav(K2)], favouriteLists: [{ id: 'l1', name: 'Cartoons', keys: [K2] }, { id: 'l2', name: 'Other', keys: [] }], progress: {}, shows: {}, channels: [] };
    const viewers: ProfileDoc['viewers'] = [
      { id: 'main', name: 'Dad', colour: 3, kind: 'adult' },
      { id: 'v2', name: 'Sara', colour: 2, kind: 'adult', data: sara },
      { id: 'v3', name: 'Kid', colour: 1, kind: 'kids', data: kid, kids: { lists: ['l1'], groups: [{ src: 's1', kind: 'live', name: 'Kids' }] } },
    ];
    let a = fresh(profile({ sources: [S1], viewers }));
    let b = fresh(profile({ sources: [{ ...S1, id: 's7' }] }));
    let house: House = {};
    ({ tv: a, house } = run(a, house, NOW));
    ({ tv: b, house } = run(b, house, NOW + 1));
    const got = b.profile.viewers ?? [];
    expect(got.map((v) => [v.id, v.name, v.colour, v.kind])).toEqual([
      ['main', 'Dad', 3, 'adult'],
      ['v2', 'Sara', 2, 'adult'],
      ['v3', 'Kid', 1, 'kids'],
    ]);
    expect(got[1]?.data?.favourites.map((f) => [f.key, f.src])).toEqual([['x:s7:live:1', 's7']]);
    // The kids viewer's allow-list names its own list as B keeps it (fav brought it), and B's source.
    const cartoons = got[2]?.data?.favouriteLists?.find((l) => l.name === 'Cartoons')?.id ?? '';
    expect(b.ids.lists['v3/' + cartoons]).toBe(a.ids.lists['v3/l1']);
    expect(got[2]?.kids).toEqual({ lists: [cartoons], groups: [{ src: 's7', kind: 'live', name: 'Kids' }] });
    for (const tv of [a, b]) expectSettled(tv, NOW + 2);
    // A removes Sara: she goes from B with her data, and her entries go from the household.
    a = afterEdit(a, (p) => ({ ...p, viewers: (p.viewers ?? []).filter((v) => v.id !== 'v2') }), NOW + 3);
    ({ tv: a, house } = run(a, house, NOW + 4));
    ({ tv: b, house } = run(b, house, NOW + 5));
    expect((b.profile.viewers ?? []).map((v) => v.id)).toEqual(['main', 'v3']);
    expect(house.viewers?.items['v:v2']).toMatchObject({ gone: true });
    for (const s of ['fav', 'watch', 'recent'] as const) {
      const live = Object.keys(house[s]?.items ?? {}).filter((id) => id.indexOf(':v2/') > 0 && house[s]?.items[id]?.gone !== true);
      expect(live, s).toEqual([]);
    }
    expect(Object.keys(house.fav?.items ?? {}).filter((id) => id.indexOf(':v3/') > 0 && house.fav?.items[id]?.gone !== true).length).toBeGreaterThan(0);
    for (const tv of [a, b]) expectSettled(tv, NOW + 6);
  });

  it("keeps this TV's own list id when a first sync joins its list to the household's", () => {
    const b = run(fresh(profile({ favouriteLists: [{ id: 'l1', name: 'Kids', keys: [] }] })), {}, NOW);
    const a = run(fresh(profile({ favouriteLists: [{ id: 'l7', name: 'Kids', keys: [] }] })), b.house, NOW + 1).tv;
    expect(a.profile.favouriteLists?.map((l) => l.id)).toEqual(['l7']);
    expect(a.ids.lists.l7).toBe(b.tv.ids.lists.l1);
  });

  it('keeps one source when a source without its login matches the household\'s at the run', () => {
    const withLogin = run(fresh(profile({ sources: [S1] })), {}, NOW).house;
    const bare: StoredSource = { ...S1, account: null, base: 'http://panel.test:8080', id: 's3' } as StoredSource;
    const tv = run(fresh(profile({ sources: [bare] })), withLogin, NOW + 1).tv;
    expect(tv.profile.sources.map((s) => s.id)).toEqual(['s3']);
    expect(tv.ids.sources).toEqual({ s3: SID1 });
  });

  it('maps each household id once when this TV and the household add the same source in one run', () => {
    const { a, b: b0, house: h0 } = twoSynced();
    const b = run(afterEdit(b0, (p) => ({ ...p, sources: [...p.sources, S2] }), NOW + 2), h0, NOW + 3);
    const after = run(a, b.house, NOW + 4, (p) => ({ ...p, sources: [...p.sources, { ...S2, id: 's9' }] })).tv;
    const sids = Object.values(after.ids.sources);
    expect(new Set(sids).size).toBe(sids.length);
    expectSettled(after, NOW + 5);
  });

  it('records nothing when stamped right after a run: two TVs, any profiles (a property)', () => {
    fc.assert(
      fc.property(profileArb, profileArb, (p, q) => {
        let { tv: b, house } = run(fresh(q), {}, NOW);
        const second = run(fresh(p), house, NOW + 1);
        const a = second.tv;
        house = second.house;
        expectSettled(a, NOW + 2);
        ({ tv: b, house } = run(b, house, NOW + 3));
        expectSettled(b, NOW + 4);
      }),
      { numRuns: 300 },
    );
  });

  it('comes to rest: two TVs with any profiles, synced in turn, stop pushing and hold the same documents (a property)', () => {
    fc.assert(
      fc.property(profileArb, profileArb, (p, q) => {
        let house: House = {};
        let a = fresh(p);
        let b = fresh(q);
        // A commit may stamp what the household's document leaves open (a list's order that names
        // no members, after a first sync's join, is stamped as the profile shows it), so a few
        // rounds pass before nothing is pushed; never an endless back and forth.
        let rounds = 0;
        for (let quiet = false; !quiet; rounds++) {
          expect(rounds, 'rounds').toBeLessThan(6);
          let pushedB: SectionName[];
          let pushedA: SectionName[];
          ({ tv: b, house, pushed: pushedB } = run(b, house, NOW + rounds * 10));
          ({ tv: a, house, pushed: pushedA } = run(a, house, NOW + rounds * 10 + 1));
          quiet = rounds > 0 && pushedA.length === 0 && pushedB.length === 0;
        }
        for (const s of SECTIONS) {
          expect(a.states[s]?.base, s).toEqual(house[s]);
          expect(b.states[s]?.base, s).toEqual(house[s]);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('keeps the edits made during a run: the profile ends with their values, and they stay changes (a property)', () => {
    fc.assert(
      fc.property(profileArb, profileArb, fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }), (p, q, pick) => {
        const { tv: a, house } = run(fresh(p), {}, NOW);
        // `a`'s profile with some fields taken from `q` (its sources kept), while the next run runs.
        // The favourites, their lists and the channels played from them go together: a list holds
        // only favourites (the profile's rule), a channel names only a list there is.
        const LINKED = ['favourites', 'favouriteLists', 'channels'];
        const during = (was: ProfileDoc): ProfileDoc => {
          const from = was as unknown as Record<string, unknown>;
          const other = q as unknown as Record<string, unknown>;
          const next: Record<string, unknown> = { ...from };
          Object.keys({ ...from, ...other })
            .filter((field) => !LINKED.includes(field))
            .concat(['favourites'])
            .sort()
            .forEach((field, i) => {
              if (!pick[i % pick.length] || ['sources', 'guides', 'epgOffsets', 'backupLogins'].includes(field)) return;
              for (const one of field === 'favourites' ? LINKED : [field]) {
                if (one in other) next[one] = other[one];
                else delete next[one];
              }
            });
          const edited = sent(next as unknown as ProfileDoc);
          const held = (edited.favouriteLists ?? []).flatMap((l) => l.keys);
          return { ...edited, favourites: edited.favourites.filter((f) => held.includes(f.key)) };
        };
        const edited = during(a.profile);
        const after = run(a, house, NOW + 1, during).tv;
        for (const s of SECTIONS) expect(values(after.profile, s, after.ids), s).toBe(values(edited, s, after.ids));
        expectSettled(after, NOW + 2);
        expectAfterBase(after);
      }),
      { numRuns: 300 },
    );
  });
});
