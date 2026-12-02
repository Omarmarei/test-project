// The relay's bodies (ADR-017, RELAY step 77b2) against the app's own vocabulary. Protocol imports
// nothing internal, so it copies what it carries: the remote's Intents, the content keys and
// source ids core makes, core's and data's caps, data's edit ops. This root test holds the copies
// to their owners, at run time where a list exists and through tsc where only a type does; and it
// turns every wire edit into data's change and has data apply it, so the field names agree too.
import type { ContentKind } from '@lablo/core';
import { CONTENT_KINDS, M3uKeyAllocator, MAX_TEXT, SEARCH_LIMIT, isSourceId, parseContentKey, xtreamKey } from '@lablo/core';
import { utf8 } from '@lablo/crypto';
import type { ChannelChange, FavouriteChange, FavouriteItem, GroupChange } from '@lablo/data';
import { CHANNEL_NAME_MAX, CHANNEL_NUMBER_MAX, LIST_ID_MAX, LIST_NAME_MAX, MAX_FAVOURITE_LISTS, applyChannelChange, applyFavouriteChange, applyGroupChange } from '@lablo/data';
import type { RelayEdit } from '@lablo/protocol/relay-frames';
import {
  RELAY_CHANNEL_NAME_MAX,
  RELAY_CHANNEL_NUMBER_MAX,
  RELAY_CHANNEL_OPS,
  RELAY_CONTENT_KINDS,
  RELAY_FAVOURITE_OPS,
  RELAY_GROUP_OPS,
  RELAY_KEYS,
  RELAY_LIST_ID_MAX,
  RELAY_LIST_NAME_MAX,
  RELAY_LISTS_MAX,
  RELAY_NAME_MAX_CHARS,
  RELAY_SEARCH_ROWS_MAX,
  relayContentKey,
  relayPhoneBodySchema,
  relaySourceId,
  relayUtf8Bytes,
} from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { Intent } from '../packages/platform-api/src/index';
import { INTENTS } from '../packages/platform-api/src/index';

/** True only when A and B are the same set of values. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type WireChange<K extends RelayEdit['kind']> = Extract<RelayEdit, { kind: K }>['change'];

/** A small deterministic generator: the cases are the same on every run. */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const KEY = 'x:src1:live:12345';
const KEY_2 = 'x:src1:live:678';
const NEW_KEY = 'm:src1:k3j9a2:0';
const GROUP = { src: 'src1', name: 'News' };

/** The item the TV makes from its catalog for a key the phone sent. */
const itemOf = (key: string): FavouriteItem => ({ key, src: 'src1', kind: 'live', normName: 'news', added: 5 });
const refOf = (key: string): FavouriteItem & { missingSince: null } => ({ ...itemOf(key), missingSince: null });

/** The TV's side of 78f, as small as it can be: keys become items; a group's move becomes an order. */
function favouriteChange(change: WireChange<'favourite'>): FavouriteChange {
  if (change.op === 'add') return { op: 'add', list: change.list, item: itemOf(change.key) };
  if (change.op === 'newList') return change.key === undefined ? { op: 'newList', id: change.id, name: change.name } : { op: 'newList', id: change.id, name: change.name, item: itemOf(change.key) };
  return change;
}
function groupChange(change: WireChange<'group'>): GroupChange {
  return change.op === 'move' ? { op: 'order', groups: [change.group] } : change;
}
function channelChange(change: WireChange<'channel'>): ChannelChange {
  if (change.op === 'hide') return { op: 'hide', item: itemOf(change.key) };
  if (change.op === 'rename') return { op: 'rename', item: itemOf(change.key), name: change.name };
  if (change.op === 'number') return { op: 'number', item: itemOf(change.key), number: change.number };
  return change;
}

describe("the remote's keys", () => {
  it("are platform-api's Intents, in their order", () => {
    expect([...RELAY_KEYS]).toEqual([...INTENTS]);
    const same: Same<(typeof RELAY_KEYS)[number], Intent> = true;
    expect(same).toBe(true);
  });
});

describe('content keys and source ids', () => {
  it("parse exactly when core's parseContentKey reads them: 20,000 strings near the format", () => {
    const parts = ['x', 'm', 'src1', 'A_b-9', 's'.repeat(32), 's'.repeat(33), '', 'live', 'movie', 'series', 'episode', 'radio', '0', '01', '123456789', '1234567890', 'k3j9a2', 'ABC', 'abcdefghijk', 'abcdefghijkl', '9'.repeat(64), '9'.repeat(65), 'a b', 'a\tb', String.fromCharCode(0x627), 'x.y'];
    const random = generator(77);
    let accepted = 0;
    for (let i = 0; i < 20000; i++) {
      // Mostly four parts, as a key has.
      const count = random() < 0.7 ? 4 : 3 + Math.floor(random() * 3);
      const pieces: string[] = [];
      for (let j = 0; j < count; j++) pieces.push(parts[Math.floor(random() * parts.length)]!);
      // Mostly the two real prefixes, so both verdicts come up often.
      if (random() < 0.8) pieces[0] = random() < 0.5 ? 'x' : 'm';
      const key = pieces.join(':');
      const core = parseContentKey(key) !== null;
      expect([key, relayContentKey.safeParse(key).success]).toEqual([key, core]);
      if (core) accepted++;
    }
    expect(accepted).toBeGreaterThan(500);
    expect(accepted).toBeLessThan(19500);
  });

  it('take every shape of key core makes, the longest included', () => {
    const keys = [xtreamKey('s'.repeat(32), 'episode', '9'.repeat(64)), xtreamKey('a', 'live', 0), xtreamKey('A_b-9', 'movie', 'abc-1'), xtreamKey('src1', 'series', 42)];
    const m3u = new M3uKeyAllocator('src1');
    const fields = { tvgId: 'orb.one', normName: 'orb one', normGroup: 'news' };
    keys.push(m3u.next(fields), m3u.next(fields), new M3uKeyAllocator('z').next({ tvgId: null, normName: '', normGroup: '' }));
    for (const key of keys) expect([key, relayContentKey.safeParse(key).success]).toEqual([key, true]);
  });

  it("read a source id exactly as core's isSourceId does", () => {
    for (const src of ['a', 'src1', 'A_b-9', 's'.repeat(32), 's'.repeat(33), '', 'a b', 'a:b', 'a.b', String.fromCharCode(0x627), '-', '_'])
      expect([src, relaySourceId.safeParse(src).success]).toEqual([src, isSourceId(src)]);
  });

  it("are core's content kinds", () => {
    expect([...RELAY_CONTENT_KINDS]).toEqual([...CONTENT_KINDS]);
    const same: Same<(typeof RELAY_CONTENT_KINDS)[number], ContentKind> = true;
    expect(same).toBe(true);
  });
});

describe("the caps are their owners'", () => {
  it("names are core's MAX_TEXT; list names and ids, channel names and numbers data's", () => {
    expect(RELAY_NAME_MAX_CHARS).toBe(MAX_TEXT);
    expect(RELAY_LIST_NAME_MAX).toBe(LIST_NAME_MAX);
    expect(RELAY_LIST_ID_MAX).toBe(LIST_ID_MAX);
    expect(RELAY_CHANNEL_NAME_MAX).toBe(CHANNEL_NAME_MAX);
    expect(RELAY_CHANNEL_NUMBER_MAX).toBe(CHANNEL_NUMBER_MAX);
  });

  it("the lists the phone offers a new one under are data's (step 78f2b)", () => {
    expect(RELAY_LISTS_MAX).toBe(MAX_FAVOURITE_LISTS);
  });

  it("a search lists core's SEARCH_LIMIT hits at most (step 78d)", () => {
    expect(RELAY_SEARCH_ROWS_MAX).toBe(SEARCH_LIMIT);
  });
});

describe("the edits are data's", () => {
  it("the ops are data's: favourites all, groups with move for order, channels without the PIN's", () => {
    const same: [
      Same<(typeof RELAY_FAVOURITE_OPS)[number], FavouriteChange['op']>,
      Same<Exclude<(typeof RELAY_GROUP_OPS)[number], 'move'>, Exclude<GroupChange['op'], 'order'>>,
      Same<(typeof RELAY_CHANNEL_OPS)[number], Exclude<ChannelChange['op'], 'lock' | 'unlock'>>,
      Same<WireChange<'favourite'>['op'], (typeof RELAY_FAVOURITE_OPS)[number]>,
      Same<WireChange<'group'>['op'], (typeof RELAY_GROUP_OPS)[number]>,
      Same<WireChange<'channel'>['op'], (typeof RELAY_CHANNEL_OPS)[number]>,
    ] = [true, true, true, true, true, true];
    expect(same).toEqual([true, true, true, true, true, true]);
  });

  it('every wire edit, made into data\'s change, is one data applies', () => {
    const favourites = { favourites: [refOf(KEY), refOf(KEY_2)], favouriteLists: [{ id: 'fav', name: null, keys: [KEY, KEY_2] }, { id: 'b', name: 'B', keys: [KEY] }] };
    const groups = { hiddenGroups: [{ src: 'src1', name: 'Kids' }] };
    const channels = { channelEdits: [{ ...refOf(KEY_2), hidden: true }] };
    const wire: Array<[string, Record<string, unknown>]> = [
      ['favourite', { op: 'add', list: 'fav', key: NEW_KEY }],
      ['favourite', { op: 'remove', list: 'fav', key: KEY }],
      ['favourite', { op: 'move', list: 'fav', key: KEY, to: 1 }],
      ['favourite', { op: 'newList', id: 'l2', name: 'Sport', key: NEW_KEY }],
      ['favourite', { op: 'newList', id: 'l3', name: null }],
      ['favourite', { op: 'rename', list: 'fav', name: 'Sport' }],
      ['favourite', { op: 'removeList', list: 'b' }],
      ['favourite', { op: 'moveList', list: 'b', to: 0 }],
      ['group', { op: 'hide', group: GROUP }],
      ['group', { op: 'show', group: { src: 'src1', name: 'Kids' } }],
      ['group', { op: 'move', group: GROUP, to: 0 }],
      ['channel', { op: 'hide', key: KEY }],
      ['channel', { op: 'show', key: KEY_2 }],
      ['channel', { op: 'rename', key: KEY, name: 'News 24' }],
      ['channel', { op: 'number', key: KEY, number: 9999 }],
      ['channel', { op: 'reset', key: KEY_2 }],
    ];
    const ops = new Set<string>();
    for (const [kind, change] of wire) {
      const body = relayPhoneBodySchema.parse({ k: 'edit', n: 1, edit: { kind, change } });
      if (body.k !== 'edit') throw new Error('not an edit');
      const edit = body.edit;
      const applied =
        edit.kind === 'favourite'
          ? applyFavouriteChange(favourites, favourites.favourites, favouriteChange(edit.change))
          : edit.kind === 'group'
            ? applyGroupChange(groups, groupChange(edit.change))
            : applyChannelChange(channels, channelChange(edit.change));
      expect([kind, change.op, applied === null]).toEqual([kind, change.op, false]);
      ops.add(`${kind}.${String(change.op)}`);
    }
    // Every op of every kind was tried.
    expect(ops.size).toBe(RELAY_FAVOURITE_OPS.length + RELAY_GROUP_OPS.length + RELAY_CHANNEL_OPS.length);
  });
});

describe('the UTF-8 count is crypto\'s', () => {
  it('agrees with crypto.utf8 on names in Arabic, emoji, escapes and lone surrogates', () => {
    const random = generator(31);
    const picks = [0x41, 0x22, 0x5c, 0x1, 0x627, 0x645, 0x20ac, 0xd83d, 0xde00, 0xd800, 0xdfff, 0xfeff, 0x200f];
    for (let i = 0; i < 3000; i++) {
      let text = '';
      const length = Math.floor(random() * 10);
      for (let j = 0; j < length; j++) text += String.fromCharCode(picks[Math.floor(random() * picks.length)]!);
      expect([text, relayUtf8Bytes(text)]).toEqual([text, utf8(text).length]);
    }
  });
});
