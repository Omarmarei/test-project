import { describe, expect, it } from 'vitest';
import * as index from './index';
import { RELAY_SOCKET_BYTES, RELAY_SOCKET_FRAMES } from './relay';
import type { RelayRow } from './relay-frames';
import {
  RELAY_ACCEPT_BODY_MAX_BYTES,
  RELAY_ACK_REASONS,
  RELAY_ADD_GUIDES_MAX,
  RELAY_ADD_STATUSES,
  RELAY_APP_LANGS,
  RELAY_BODY_MAX_BYTES,
  RELAY_BODY_VERSION,
  RELAY_CAPTION_BACKGROUNDS,
  RELAY_CAPTION_COLORS,
  RELAY_CHANNEL_NAME_MAX,
  RELAY_CHANNEL_NUMBER_MAX,
  RELAY_CHANNEL_OPS,
  RELAY_CONTENT_KINDS,
  RELAY_FAVOURITE_OPS,
  RELAY_FIELD_INPUTS,
  RELAY_GROUP_OPS,
  RELAY_HELPER_NAME_MAX,
  RELAY_KEYS,
  RELAY_SOUND_OPS,
  RELAY_LIST_ID_MAX,
  RELAY_LIST_NAME_MAX,
  RELAY_NAME_MAX_CHARS,
  RELAY_PAGE_ROWS_MAX,
  RELAY_QUERY_MAX_CHARS,
  RELAY_REQUEST_MAX,
  RELAY_SUBTITLE_LANGS,
  RELAY_SUBTITLE_SIZES,
  RELAY_TEXT_MAX_CHARS,
  RELAY_TV_PLATFORMS,
  readPhoneBody,
  readTvBody,
  relayContentKey,
  relayPageRows,
  relayPhoneBodySchema,
  relayRequestNumber,
  relaySourceId,
  relayTvBodySchema,
  relayUtf8Bytes,
} from './relay-frames';
import { PAIR_EPG_MAX, PAIR_STATUSES, pairPayloadSchema, pairStatusFits } from './pairing';

const KEY = 'x:src1:live:12345';
const M3U_KEY = 'm:src1:k3j9a2:0';
const GROUP = { src: 'src1', name: 'News' };
/** "Al Waha", an invented channel name in Arabic letters: two UTF-8 bytes each. */
const ARABIC = String.fromCharCode(0x0627, 0x0644, 0x0648, 0x0627, 0x062d, 0x0629);

const phone = (body: unknown): boolean => relayPhoneBodySchema.safeParse(body).success;
const tv = (body: unknown): boolean => relayTvBodySchema.safeParse(body).success;
const edit = (kind: string, change: Record<string, unknown>): Record<string, unknown> => ({ k: 'edit', n: 7, edit: { kind, change } });

/** A valid change for each op of each kind. */
const CHANGES: Record<string, Record<string, Record<string, unknown>>> = {
  favourite: {
    add: { op: 'add', list: 'fav', key: KEY },
    remove: { op: 'remove', list: 'fav', key: KEY },
    move: { op: 'move', list: 'fav', key: KEY, to: 3 },
    newList: { op: 'newList', id: 'l2', name: 'Sport', key: M3U_KEY },
    rename: { op: 'rename', list: 'fav', name: null },
    removeList: { op: 'removeList', list: 'fav' },
    moveList: { op: 'moveList', list: 'fav', to: 0 },
  },
  group: {
    hide: { op: 'hide', group: GROUP },
    show: { op: 'show', group: GROUP },
    move: { op: 'move', group: GROUP, to: 12 },
  },
  channel: {
    hide: { op: 'hide', key: KEY },
    show: { op: 'show', key: KEY },
    rename: { op: 'rename', key: KEY, name: 'News 24' },
    number: { op: 'number', key: KEY, number: 9999 },
    reset: { op: 'reset', key: KEY },
  },
};

describe('the relay bodies (ADR-017, step 77b2)', () => {
  it('pins the version, sizes, caps and lists by value', () => {
    expect(RELAY_BODY_VERSION).toBe(1);
    expect(RELAY_BODY_MAX_BYTES).toBe(65496);
    expect(RELAY_ACCEPT_BODY_MAX_BYTES).toBe(65463);
    expect(RELAY_REQUEST_MAX).toBe(4294967295);
    expect(RELAY_TEXT_MAX_CHARS).toBe(2048);
    expect(RELAY_QUERY_MAX_CHARS).toBe(100);
    expect(RELAY_NAME_MAX_CHARS).toBe(256);
    expect(RELAY_LIST_NAME_MAX).toBe(40);
    expect(RELAY_LIST_ID_MAX).toBe(32);
    expect(RELAY_CHANNEL_NAME_MAX).toBe(60);
    expect(RELAY_CHANNEL_NUMBER_MAX).toBe(9999);
    expect(RELAY_PAGE_ROWS_MAX).toBe(200);
    expect(RELAY_ACK_REASONS).toEqual(['refused', 'locked', 'missing', 'busy', 'bad', 'full']);
    expect(RELAY_HELPER_NAME_MAX).toBe(30);
    expect(RELAY_TV_PLATFORMS).toEqual(['tizen', 'webos']);
    expect(RELAY_FIELD_INPUTS).toEqual(['none', 'text', 'url', 'password', 'tel']);
    expect(RELAY_CONTENT_KINDS).toEqual(['live', 'movie', 'series']);
    expect(RELAY_FAVOURITE_OPS).toEqual(['add', 'remove', 'move', 'newList', 'rename', 'removeList', 'moveList']);
    expect(RELAY_GROUP_OPS).toEqual(['hide', 'show', 'move']);
    expect(RELAY_CHANNEL_OPS).toEqual(['hide', 'show', 'rename', 'number', 'reset']);
    expect(RELAY_SOUND_OPS).toEqual(['up', 'down', 'mute']);
    expect(RELAY_KEYS).toHaveLength(31);
    expect(RELAY_KEYS.slice(0, 8)).toEqual(['UP', 'DOWN', 'LEFT', 'RIGHT', 'OK', 'BACK', 'CH_UP', 'CH_DOWN']);
  });

  it('pins the relay buckets the clients pace their sends under', () => {
    expect(RELAY_SOCKET_FRAMES).toEqual({ capacity: 100, perSecond: 20 });
    expect(RELAY_SOCKET_BYTES).toEqual({ capacity: 1048576, perSecond: 262144 });
  });

  it("is its own entry: protocol's index doesn't carry it (the pair and config workers import the index)", () => {
    for (const name of ['relayPhoneBodySchema', 'relayTvBodySchema', 'readPhoneBody', 'RELAY_KEYS', 'relayPageRows']) expect([name, name in index]).toEqual([name, false]);
    expect('RELAY_SOCKET_FRAMES' in index).toBe(true);
  });

  it('takes each op of each kind, and its list says exactly which', () => {
    const lists: Record<string, readonly string[]> = { favourite: RELAY_FAVOURITE_OPS, group: RELAY_GROUP_OPS, channel: RELAY_CHANNEL_OPS };
    for (const kind of Object.keys(CHANGES)) {
      expect([kind, Object.keys(CHANGES[kind]!)]).toEqual([kind, [...lists[kind]!]]);
      for (const op of lists[kind]!) expect([kind, op, phone(edit(kind, CHANGES[kind]![op]!))]).toEqual([kind, op, true]);
    }
    // data's ops the wire leaves out: the PIN's on the TV, and a whole order wouldn't fit a frame.
    expect(phone(edit('channel', { op: 'lock', key: KEY }))).toBe(false);
    expect(phone(edit('channel', { op: 'unlock', key: KEY }))).toBe(false);
    expect(phone(edit('group', { op: 'order', groups: [GROUP] }))).toBe(false);
    expect(phone(edit('parental', { op: 'pin' }))).toBe(false);
    // An op of another kind.
    expect(phone(edit('group', CHANGES['favourite']!['add']!))).toBe(false);
    expect(phone(edit('favourite', CHANGES['channel']!['reset']!))).toBe(false);
  });

  it('carries keys, not the items data takes: a key and a list, never a catalog item', () => {
    const item = { key: KEY, src: 'src1', kind: 'live', normName: 'news', added: 5 };
    expect(relayPhoneBodySchema.parse(edit('favourite', { op: 'add', list: 'fav', key: KEY, item }))).toEqual(edit('favourite', { op: 'add', list: 'fav', key: KEY }));
    expect(phone(edit('favourite', { op: 'add', list: 'fav', item }))).toBe(false);
  });

  it('takes every Intent as a key, and nothing else', () => {
    for (const key of RELAY_KEYS) expect([key, phone({ k: 'key', n: 1, key })]).toEqual([key, true]);
    for (const key of ['POWER', 'up', '', 'DIGIT_10']) expect([key, phone({ k: 'key', n: 1, key })]).toEqual([key, false]);
  });

  it('numbers requests from 1 to 2^32 - 1, whole', () => {
    for (const n of [1, 2, RELAY_REQUEST_MAX]) expect([n, phone({ k: 'key', n, key: 'OK' })]).toEqual([n, true]);
    for (const n of [0, -1, RELAY_REQUEST_MAX + 1, 1.5, '1', null]) expect([n, phone({ k: 'key', n, key: 'OK' })]).toEqual([n, false]);
    expect(phone({ k: 'key', key: 'OK' })).toBe(false);
    for (const re of [1, RELAY_REQUEST_MAX]) expect([re, tv({ k: 'ack', re })]).toEqual([re, true]);
    for (const re of [0, RELAY_REQUEST_MAX + 1, 2.5]) expect([re, tv({ k: 'ack', re })]).toEqual([re, false]);
  });

  it("reads a ContentKey the way core's keys are made: Xtream and M3U, nothing else", () => {
    for (const key of [KEY, M3U_KEY, 'x:a:episode:abc-1', 'x:A_b-9:movie:7', 'm:s:0:123456789', `x:${'s'.repeat(32)}:series:${'9'.repeat(64)}`]) expect([key, relayContentKey.safeParse(key).success]).toEqual([key, true]);
    for (const key of ['', 'x:src1:live:', 'x:src1:radio:1', 'x:src1:live:1:2', 'x:src 1:live:1', 'x:src1:live:a b', 'm:src1:ABC:0', 'm:src1:abc:01', 'm:src1:abc:1234567890', 'y:src1:live:1', `x:${'s'.repeat(33)}:live:1`, `x:s:live:${'9'.repeat(65)}`, 'm:src1:abcdefghijkl:0', 'm::abc:0'])
      expect([key, relayContentKey.safeParse(key).success]).toEqual([key, false]);
  });

  it('reads a source id as 1 to 32 of A-Z a-z 0-9 _ -', () => {
    for (const src of ['a', 'src1', 'A_b-9', 's'.repeat(32)]) expect([src, relaySourceId.safeParse(src).success]).toEqual([src, true]);
    for (const src of ['', 's'.repeat(33), 'a b', 'a:b', 'a.b']) expect([src, relaySourceId.safeParse(src).success]).toEqual([src, false]);
  });

  it('bounds the texts: typed text, the query, names', () => {
    expect(phone({ k: 'text', n: 1, f: 1, text: '', done: false })).toBe(true);
    expect(phone({ k: 'text', n: 1, f: 1, text: 'a'.repeat(RELAY_TEXT_MAX_CHARS), done: true })).toBe(true);
    expect(phone({ k: 'text', n: 1, f: 1, text: 'a'.repeat(RELAY_TEXT_MAX_CHARS + 1), done: true })).toBe(false);
    expect(phone({ k: 'search', n: 1, query: 'q'.repeat(RELAY_QUERY_MAX_CHARS), from: 0 })).toBe(true);
    expect(phone({ k: 'search', n: 1, query: 'q'.repeat(RELAY_QUERY_MAX_CHARS + 1), from: 0 })).toBe(false);
    expect(phone({ k: 'search', n: 1, query: '   ', from: 0 })).toBe(false);
    const name = (length: number): unknown => ({ k: 'lineup', re: 1, total: 1, from: 0, rows: [{ t: 'source', src: 'src1', name: 'n'.repeat(length) }] });
    expect(tv(name(RELAY_NAME_MAX_CHARS))).toBe(true);
    expect(tv(name(RELAY_NAME_MAX_CHARS + 1))).toBe(false);
    expect(tv(name(0))).toBe(true);
  });

  it("numbers each field and the text typed for it (step 78c): null keeps the field's text", () => {
    expect(phone({ k: 'text', n: 1, f: 1, text: null, done: true })).toBe(true);
    expect(phone({ k: 'text', n: 1, f: RELAY_REQUEST_MAX, text: 'a', done: false })).toBe(true);
    for (const f of [0, RELAY_REQUEST_MAX + 1, 1.5, '1', undefined]) expect([f, phone({ k: 'text', n: 1, f, text: 'a', done: false })]).toEqual([f, false]);
    const field = { k: 'field', f: 1, input: 'url', label: 'Server address', value: 'http://', max: RELAY_TEXT_MAX_CHARS };
    expect(tv(field)).toBe(true);
    expect(tv({ ...field, label: '' })).toBe(true);
    expect(tv({ ...field, label: 'l'.repeat(RELAY_NAME_MAX_CHARS) })).toBe(true);
    expect(tv({ ...field, label: 'l'.repeat(RELAY_NAME_MAX_CHARS + 1) })).toBe(false);
    for (const f of [0, RELAY_REQUEST_MAX + 1, undefined]) expect([f, tv({ ...field, f })]).toEqual([f, false]);
    expect(tv({ ...field, label: undefined })).toBe(false);
  });

  it("carries a helper's request and the TV's answer (step 79a1): a 32-byte key each way, the phone's name, the TV's platform", () => {
    /** 32 bytes in base64url: 43 characters, the last one's low bits zero. */
    const KEY32 = 'A'.repeat(42) + 'E';
    const trust = { k: 'trust', n: 3, key: KEY32, name: 'iPhone' };
    expect(phone(trust)).toBe(true);
    expect(phone({ ...trust, name: ARABIC })).toBe(true);
    expect(phone({ ...trust, name: 'n'.repeat(RELAY_HELPER_NAME_MAX) })).toBe(true);
    expect(phone({ ...trust, name: 'n'.repeat(RELAY_HELPER_NAME_MAX + 1) })).toBe(false);
    for (const name of ['', '   ', undefined, 7]) expect([name, phone({ ...trust, name })]).toEqual([name, false]);
    for (const key of ['A'.repeat(42) + 'B', 'A'.repeat(43) + 'E', 'A'.repeat(41) + 'E', undefined]) expect([key, phone({ ...trust, key })]).toEqual([key, false]);
    expect(phone({ ...trust, n: 0 })).toBe(false);
    // Only the phone sends it.
    expect(tv(trust)).toBe(false);
    const trusted = { k: 'trusted', re: 3, key: KEY32, tv: 'tizen', door: 'A'.repeat(21) + 'Q' };
    for (const platform of RELAY_TV_PLATFORMS) expect([platform, tv({ ...trusted, tv: platform })]).toEqual([platform, true]);
    for (const platform of ['tv', 'android', '', undefined]) expect([platform, tv({ ...trusted, tv: platform })]).toEqual([platform, false]);
    for (const key of ['A'.repeat(42) + 'B', undefined]) expect([key, tv({ ...trusted, key })]).toEqual([key, false]);
    expect(tv({ ...trusted, re: 0 })).toBe(false);
    expect(phone(trusted)).toBe(false);
    expect(tv({ k: 'ack', re: 3, why: 'full' })).toBe(true);
  });

  it("carries a helper's key and proof in its hello, and the door's name in `trusted` (step 79b2a)", () => {
    const KEY32 = 'A'.repeat(42) + 'E';
    const PROOF = 'B'.repeat(42) + 'A';
    const DOOR = 'C'.repeat(21) + 'g';
    const hello = { k: 'hello', n: 1, v: 1, lang: 'en', np: KEY32 };
    // A hello without it is the QR's and the typed code's, as before.
    expect(readPhoneBody(JSON.stringify(hello))).toEqual(hello);
    const helped = { ...hello, helper: { key: KEY32, proof: PROOF } };
    expect(readPhoneBody(JSON.stringify(helped))).toEqual(helped);
    // Both parts, each 32 bytes; nothing else rides along.
    for (const helper of [{ key: KEY32 }, { proof: PROOF }, {}, null, 'x', { key: KEY32, proof: 'A'.repeat(42) + 'B' }, { key: 'A'.repeat(43) + 'E', proof: PROOF }, { key: KEY32, proof: 'A'.repeat(21) + 'Q' }]) {
      expect([helper, phone({ ...hello, helper })]).toEqual([helper, false]);
    }
    expect(readPhoneBody(JSON.stringify({ ...hello, helper: { key: KEY32, proof: PROOF, name: 'x' } }))).toEqual(helped);
    // The door's name is 16 bytes, and `trusted` needs it.
    const trusted = { k: 'trusted', re: 3, key: KEY32, tv: 'webos', door: DOOR };
    expect(readTvBody(JSON.stringify(trusted))).toEqual(trusted);
    for (const door of ['C'.repeat(21) + 'B', 'C'.repeat(22) + 'g', 'C'.repeat(20) + 'g', KEY32, 7, undefined]) expect([door, tv({ ...trusted, door })]).toEqual([door, false]);
  });

  it("reads and changes a helper's settings (step 79d2): `prefs` asks with what to change, and the answer carries all six after it", () => {
    expect(RELAY_APP_LANGS).toEqual(['en', 'ar', 'fr', 'es']);
    expect(RELAY_SUBTITLE_LANGS).toEqual(['ar', 'en', 'fr', 'es']);
    expect(RELAY_SUBTITLE_SIZES).toEqual(['s', 'm', 'l']);
    expect(RELAY_CAPTION_BACKGROUNDS).toEqual(['dark', 'none', 'solid']);
    expect(RELAY_CAPTION_COLORS).toEqual(['white', 'yellow', 'cyan', 'green']);
    const ask = { k: 'prefs', n: 4 };
    expect(readPhoneBody(JSON.stringify(ask))).toEqual(ask);
    const set = { k: 'prefs', n: 5, set: { lang: 'ar', large: true, subs: null, size: 'l', bg: 'solid', color: 'yellow' } };
    expect(readPhoneBody(JSON.stringify(set))).toEqual(set);
    // Any of the six alone; an empty set changes nothing and reads. `subs: null` turns them off.
    for (const one of [{ lang: 'en' }, { lang: 'fr' }, { lang: 'es' }, { large: false }, { subs: 'ar' }, { subs: 'fr' }, { subs: 'es' }, { subs: null }, { size: 's' }, { bg: 'none' }, { color: 'green' }, {}]) expect([one, phone({ ...ask, set: one })]).toEqual([one, true]);
    // Only the lists' values.
    for (const bad of [{ lang: 'de' }, { lang: 'es-US' }, { lang: 'fr-CA' }, { lang: null }, { large: 'on' }, { large: null }, { subs: 'de' }, { subs: 'fr-CA' }, { size: 'xl' }, { size: null }, { bg: 'clear' }, { color: 'red' }, { color: null }]) {
      expect([bad, phone({ ...ask, set: bad })]).toEqual([bad, false]);
    }
    for (const bad of [null, 'ar', 7]) expect([bad, phone({ ...ask, set: bad })]).toEqual([bad, false]);
    expect(phone({ ...ask, n: 0 })).toBe(false);
    const prefs = { k: 'prefs', re: 5, lang: 'ar', large: true, subs: null, size: 'l', bg: 'solid', color: 'yellow' };
    expect(readTvBody(JSON.stringify(prefs))).toEqual(prefs);
    expect(readTvBody(JSON.stringify({ ...prefs, subs: 'en' }))).toEqual({ ...prefs, subs: 'en' });
    expect(readTvBody(JSON.stringify({ ...prefs, subs: 'es' }))).toEqual({ ...prefs, subs: 'es' });
    // Every one of the six, each from its list.
    for (const key of ['lang', 'large', 'subs', 'size', 'bg', 'color']) {
      const without: Record<string, unknown> = { ...prefs };
      delete without[key];
      expect([key, tv(without)]).toEqual([key, false]);
    }
    expect(readTvBody(JSON.stringify({ ...prefs, lang: 'fr' }))).toEqual({ ...prefs, lang: 'fr' });
    expect(readTvBody(JSON.stringify({ ...prefs, lang: 'es' }))).toEqual({ ...prefs, lang: 'es' });
    for (const bad of [{ lang: 'de' }, { large: 1 }, { subs: 'de' }, { size: 'xl' }, { bg: 'clear' }, { color: 'red' }, { re: 0 }]) expect([bad, tv({ ...prefs, ...bad })]).toEqual([bad, false]);
    // Each direction its own.
    expect(tv(set)).toBe(false);
    expect(phone(prefs)).toBe(false);
  });

  it("adds a helper's source (step 79d3): the pairing's own payload, no file; the answer is an add's status and, when asked, the PIN", () => {
    // An add's statuses are the pairing's (`pairStatusFits`), in its order; its guide links its cap.
    expect(RELAY_ADD_STATUSES).toEqual(PAIR_STATUSES.filter((status) => status !== 'declined').filter((status) => pairStatusFits('add', status)));
    expect(RELAY_ADD_GUIDES_MAX).toBe(PAIR_EPG_MAX);
    const xtream = { v: 1, source: { type: 'xtream', server: 'http://panel.example:8080', username: 'ali', password: 'secret' }, name: 'Home', epg: ['http://guide.example/a.xml'] };
    const m3u = { v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' } };
    for (const payload of [xtream, m3u]) {
      const add = { k: 'add', n: 6, payload };
      expect(readPhoneBody(JSON.stringify(add))).toEqual(add);
      // Every add carries a payload the pairing would take.
      expect(pairPayloadSchema.safeParse(payload).success).toBe(true);
    }
    const file = { v: 1, source: { type: 'm3u-file', file: { key: 'AAAAAAAAAAAAAAAAAAAAAA', fileKey: 'A'.repeat(43), base: 'A'.repeat(32), size: 10 } } };
    expect(pairPayloadSchema.safeParse(file).success).toBe(true);
    // A file goes up through the pairing (its code on the TV's screen), never in an add.
    const bads: unknown[] = [
      file,
      { ...m3u, v: 2 },
      { ...m3u, source: { type: 'm3u', url: 'ftp://lists.example/tv.m3u' } },
      { ...m3u, source: { type: 'm3u', url: 'https://' + 'a'.repeat(2041) } },
      { ...xtream, source: { ...xtream.source, server: 'panel.example:8080' } },
      { ...xtream, source: { ...xtream.source, username: ' ' } },
      { ...xtream, source: { ...xtream.source, password: 'p'.repeat(257) } },
      { ...xtream, name: 'n'.repeat(81) },
      { ...xtream, epg: ['http://guide.example/1', 'http://guide.example/2', 'http://guide.example/3', 'http://guide.example/4', 'http://guide.example/5'] },
      { ...xtream, epg: ['guide.example/a.xml'] },
      null,
    ];
    for (const bad of bads) expect([bad, phone({ k: 'add', n: 6, payload: bad })]).toEqual([bad, false]);
    expect(phone({ k: 'add', n: 0, payload: m3u })).toBe(false);
    for (const status of RELAY_ADD_STATUSES) expect(readTvBody(JSON.stringify({ k: 'added', re: 6, status }))).toEqual({ k: 'added', re: 6, status });
    expect(readTvBody(JSON.stringify({ k: 'added', re: 6, status: 'ok', pin: true }))).toEqual({ k: 'added', re: 6, status: 'ok', pin: true });
    for (const bad of [{ status: 'match' }, { status: 'joined' }, { status: undefined }, { pin: false }, { re: 0 }]) expect([bad, tv({ k: 'added', re: 6, status: 'ok', ...bad })]).toEqual([bad, false]);
    // Each direction its own.
    expect(tv({ k: 'add', n: 6, payload: m3u })).toBe(false);
    expect(phone({ k: 'added', re: 6, status: 'ok' })).toBe(false);
  });

  it('fits the largest add in one body: every text at its cap, in characters JSON writes longest', () => {
    // A control character is `\u00XX` in JSON, 6 bytes: the most any character of a link or a login costs.
    const worst = (chars: number, head = ''): string => head + String.fromCharCode(1).repeat(chars - head.length);
    const payload = {
      v: 1,
      source: { type: 'xtream', server: worst(2048, 'http://'), username: worst(256), password: worst(256) },
      name: worst(80),
      epg: [0, 1, 2, 3].map(() => worst(2048, 'http://')),
    };
    const add = { k: 'add', n: RELAY_REQUEST_MAX, payload };
    expect(phone(add)).toBe(true);
    expect(relayUtf8Bytes(JSON.stringify(add))).toBeLessThanOrEqual(RELAY_BODY_MAX_BYTES);
  });

  it('pages at most 200 rows', () => {
    const row = { t: 'item', key: KEY, kind: 'live', name: ARABIC };
    const page = (count: number, k: string): unknown => ({ k, re: 1, total: 500, from: 0, rows: new Array(count).fill(row) });
    for (const k of ['results', 'lineup']) {
      expect([k, tv(page(RELAY_PAGE_ROWS_MAX, k))]).toEqual([k, true]);
      expect([k, tv(page(RELAY_PAGE_ROWS_MAX + 1, k))]).toEqual([k, false]);
      expect([k, tv(page(0, k))]).toEqual([k, true]);
    }
    // Search's hits are item rows only.
    expect(tv({ k: 'results', re: 1, total: 1, from: 0, rows: [{ t: 'source', src: 'src1', name: 'A' }] })).toBe(false);
  });
});

describe('reading a body', () => {
  it('reads a body of its own direction, dropping fields it does not know', () => {
    expect(readPhoneBody(JSON.stringify({ k: 'key', n: 4, key: 'OK', later: 1 }))).toEqual({ k: 'key', n: 4, key: 'OK' });
    expect(readTvBody(JSON.stringify({ k: 'ack', re: 4, later: [] }))).toEqual({ k: 'ack', re: 4 });
    expect(readPhoneBody('{"k":"bye"}')).toEqual({ k: 'bye' });
    expect(readTvBody('{"k":"bye"}')).toEqual({ k: 'bye' });
  });

  it("gives null for text that isn't JSON, isn't an object, or is the other direction's", () => {
    for (const text of ['', '{', 'key', '{"k":"key","n":4,"key":"OK"', 'null', '5', '"key"', '[]', '[{"k":"bye"}]']) {
      expect([text, readPhoneBody(text)]).toEqual([text, null]);
      expect([text, readTvBody(text)]).toEqual([text, null]);
    }
    expect(readPhoneBody(JSON.stringify({ k: 'ack', re: 4 }))).toBeNull();
    expect(readTvBody(JSON.stringify({ k: 'key', n: 4, key: 'OK' }))).toBeNull();
  });

  it('keeps an inherited name out of the body: __proto__ is just a field it drops', () => {
    const body = readPhoneBody('{"k":"bye","__proto__":{"polluted":true}}') as Record<string, unknown>;
    expect(body).toEqual({ k: 'bye' });
    expect(Object.getPrototypeOf(body)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it("gives a body's request number when the rest doesn't read, so the TV can answer it `bad`", () => {
    expect(relayRequestNumber(JSON.stringify({ k: 'later', n: 9 }))).toBe(9);
    expect(relayRequestNumber(JSON.stringify({ k: 'key', n: 9, key: 'POWER' }))).toBe(9);
    expect(relayRequestNumber(JSON.stringify({ n: RELAY_REQUEST_MAX }))).toBe(RELAY_REQUEST_MAX);
    for (const text of ['', 'x', 'null', '9', '[9]', '{"k":"bye"}', '{"n":0}', '{"n":-1}', '{"n":1.5}', '{"n":"9"}', `{"n":${RELAY_REQUEST_MAX + 1}}`])
      expect([text, relayRequestNumber(text)]).toEqual([text, null]);
  });
});

describe('the UTF-8 count', () => {
  it('counts 1, 2, 3 and 4 bytes per character, and 3 for a lone surrogate (its replacement)', () => {
    expect(relayUtf8Bytes('')).toBe(0);
    expect(relayUtf8Bytes('abc')).toBe(3);
    expect(relayUtf8Bytes(String.fromCharCode(0x7f))).toBe(1);
    expect(relayUtf8Bytes(String.fromCharCode(0x80))).toBe(2);
    expect(relayUtf8Bytes(ARABIC)).toBe(12);
    expect(relayUtf8Bytes(String.fromCharCode(0x7ff))).toBe(2);
    expect(relayUtf8Bytes(String.fromCharCode(0x800))).toBe(3);
    expect(relayUtf8Bytes(String.fromCharCode(0xffff))).toBe(3);
    // A pair: one character of four bytes.
    expect(relayUtf8Bytes(String.fromCharCode(0xd83d, 0xde00))).toBe(4);
    expect(relayUtf8Bytes(String.fromCharCode(0xdbff, 0xdfff))).toBe(4);
    // Lone halves, a high one at the end, a low one first, a high one before a letter.
    expect(relayUtf8Bytes(String.fromCharCode(0xd800))).toBe(3);
    expect(relayUtf8Bytes(String.fromCharCode(0xdc00))).toBe(3);
    expect(relayUtf8Bytes(String.fromCharCode(0xdc00, 0xd800))).toBe(6);
    expect(relayUtf8Bytes(`${String.fromCharCode(0xd800)}a`)).toBe(4);
    expect(relayUtf8Bytes(String.fromCharCode(0xd800, 0xd800, 0xdc00))).toBe(7);
  });

  it("agrees with TextEncoder on 5,000 strings of every kind of character", () => {
    const encoder = new TextEncoder();
    const picks = [0x41, 0x7f, 0x80, 0x627, 0x7ff, 0x800, 0x20ac, 0xd7ff, 0xd800, 0xdbff, 0xdc00, 0xdfff, 0xe000, 0xffff, 0x22];
    let state = 77;
    const next = (): number => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return Math.floor((state / 2147483648) * 65536);
    };
    for (let i = 0; i < 5000; i++) {
      let text = '';
      const length = next() % 12;
      for (let j = 0; j < length; j++) text += String.fromCharCode(next() % 2 === 0 ? picks[next() % picks.length]! : next());
      expect([text, relayUtf8Bytes(text)]).toEqual([text, encoder.encode(text).length]);
    }
  });
});

describe('paging', () => {
  const head = (total: number): string => JSON.stringify({ k: 'lineup', re: 12, total, from: 0, rows: [] });
  const bytes = (rows: readonly RelayRow[]): number[] => rows.map((row) => relayUtf8Bytes(JSON.stringify(row)));
  const channel = (i: number, name: string): Extract<RelayRow, { t: 'item' }> => ({ t: 'item', key: `x:src1:live:${100000 + i}`, kind: 'live', name, num: i + 1 });

  it("counts a page's body as the head, each row and a comma between rows: JSON.stringify's own bytes", () => {
    const rows = [channel(0, ARABIC), channel(1, 'ORB One'), channel(2, `${ARABIC} HD`)];
    const page = { k: 'lineup', re: 12, total: 3, from: 0, rows };
    const sizes = bytes(rows);
    expect(relayUtf8Bytes(JSON.stringify(page))).toBe(relayUtf8Bytes(head(3)) + sizes[0]! + sizes[1]! + sizes[2]! + 2);
  });

  it('takes rows while the body fits, up to the last byte, and no further', () => {
    const headBytes = 100;
    // Three rows that fill the body exactly: head + rows + two commas.
    const exact = [30000, 30000, RELAY_BODY_MAX_BYTES - headBytes - 60000 - 2];
    expect(relayPageRows(exact, headBytes)).toBe(3);
    expect(relayPageRows([30000, 30000, exact[2]! + 1], headBytes)).toBe(2);
    // The first row has no comma before it.
    expect(relayPageRows([RELAY_BODY_MAX_BYTES - headBytes], headBytes)).toBe(1);
    expect(relayPageRows([RELAY_BODY_MAX_BYTES - headBytes + 1], headBytes)).toBe(0);
    // Rows after one that doesn't fit wait for the next page, even small ones.
    expect(relayPageRows([10, 70000, 10], headBytes)).toBe(1);
    expect(relayPageRows([], headBytes)).toBe(0);
  });

  it('takes at most 200 rows, however small', () => {
    expect(relayPageRows(new Array(500).fill(10), 50)).toBe(RELAY_PAGE_ROWS_MAX);
    expect(relayPageRows(new Array(RELAY_PAGE_ROWS_MAX - 1).fill(10), 50)).toBe(RELAY_PAGE_ROWS_MAX - 1);
  });

  it('a page cut by relayPageRows always fits a sealed body, and parses', () => {
    // The worst names: 256 characters that JSON escapes to six bytes each.
    const worst = String.fromCharCode(1).repeat(RELAY_NAME_MAX_CHARS);
    const rows: RelayRow[] = [];
    for (let i = 0; i < 300; i++) rows.push({ ...channel(i, worst), hidden: true, locked: true, fav: true, edited: true });
    const one = relayUtf8Bytes(JSON.stringify(rows[0]));
    expect(one).toBeGreaterThan(1600);
    expect(one).toBeLessThan(2500);
    const count = relayPageRows(bytes(rows), relayUtf8Bytes(head(300)));
    expect(count).toBeGreaterThan(20);
    expect(count).toBeLessThan(RELAY_PAGE_ROWS_MAX);
    const page = { k: 'lineup', re: 12, total: 300, from: 0, rows: rows.slice(0, count) };
    expect(relayUtf8Bytes(JSON.stringify(page))).toBeLessThanOrEqual(RELAY_BODY_MAX_BYTES);
    expect(relayUtf8Bytes(JSON.stringify({ ...page, rows: rows.slice(0, count + 1) }))).toBeGreaterThan(RELAY_BODY_MAX_BYTES);
    expect(readTvBody(JSON.stringify(page))).not.toBeNull();
  });

  it("2,000 channels with typical names page in at most 20 frames, well inside the relay's bursts", () => {
    const names = ['ORB One HD', `${ARABIC} HD`, 'Sport 1 FHD (backup)', `${ARABIC} ${ARABIC} 4K`, 'Kids'];
    const rows: RelayRow[] = [];
    for (let i = 0; i < 2000; i++) rows.push(channel(i, `${names[i % names.length]!} ${i}`));
    const sizes = bytes(rows);
    let from = 0;
    let frames = 0;
    let total = 0;
    while (from < rows.length) {
      const count = relayPageRows(sizes.slice(from), relayUtf8Bytes(head(rows.length)));
      expect(count).toBeGreaterThan(0);
      total += relayUtf8Bytes(JSON.stringify({ k: 'lineup', re: 12, total: rows.length, from, rows: rows.slice(from, from + count) }));
      from += count;
      frames += 1;
    }
    expect(frames).toBeLessThanOrEqual(20);
    // Each answer is one frame from the TV and one request from the phone.
    expect(frames).toBeLessThan(RELAY_SOCKET_FRAMES.capacity / 4);
    expect(total).toBeLessThan(RELAY_SOCKET_BYTES.capacity / 4);
  });
});
