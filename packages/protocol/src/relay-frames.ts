/**
 * The relay's bodies (ADR-017 "The bodies", RELAY step 77b2): what a phone and a TV say inside the
 * frames `@lablo/crypto`'s relay session seals. A body is a JSON object, as UTF-8; the relay sees
 * only the sealed bytes.
 *
 *   phone → TV   hello key sound text search play lineup edit trust prefs add bye (each but bye with `n`)
 *   TV → phone   hello ack results lineup field trusted prefs added bye           (answers carry `re: n`)
 *
 * Every phone body but `bye` gets exactly one answer: `results` for `search`, `lineup` for
 * `lineup`, `trusted` for a `trust` the TV allowed (step 79a1), `prefs` for a helper's `prefs`
 * (step 79d2), `added` for a helper's `add` the TV loaded (step 79d3), `ack` for the rest (`why`
 * when the TV refused it). The TV's hello rides in the accept;
 * the phone's reveals the bytes it committed to (`np`), and the TV acks it once it takes the session.
 * A phone keeps one page request (`search`, `lineup`) in flight; a page holds at most
 * `RELAY_PAGE_ROWS_MAX` rows and fits one body (`relayPageRows`). The senders pace themselves under
 * the relay's buckets (`RELAY_SOCKET_FRAMES`, `RELAY_SOCKET_BYTES` in `@lablo/protocol/relay`).
 *
 * The values copy their owners' (protocol imports nothing internal), and test/relay-bodies.test.ts
 * holds them together: the Intents (platform-api), content keys, source ids and `MAX_TEXT` (core),
 * the edit ops and caps (data). An edit carries keys where data's changes take catalog items: the
 * TV makes the item from its catalog (step 78f).
 *
 * Its own entry point (`@lablo/protocol/relay-frames`), outside the index: the pair and config
 * workers import the index, and protocol isn't `sideEffects: false`, so these schemas would ride
 * into them. The readers run in the TV's companion worker and the phone page, never main.js.
 */
import * as z from 'zod/mini';
import { bytes16, bytes32, link, text } from './wire';

/** The bodies' version: both hellos carry it; the phone page speaks the TV's. */
export const RELAY_BODY_VERSION = 1;
/** The largest body a sealed frame carries (`@lablo/crypto`'s `RELAY_BODY_MAX_BYTES`). */
export const RELAY_BODY_MAX_BYTES = 65496;
/** The largest body the accept carries: the TV's hello (`@lablo/crypto`'s `RELAY_ACCEPT_BODY_MAX_BYTES`). */
export const RELAY_ACCEPT_BODY_MAX_BYTES = 65463;
/** The highest request number: a uint32, like the session's counters. */
export const RELAY_REQUEST_MAX = 4294967295;
/** Typed text and a field's value: at most `link`'s 2,048 UTF-16 code units. */
export const RELAY_TEXT_MAX_CHARS = 2048;
/** A search's query. */
export const RELAY_QUERY_MAX_CHARS = 100;
/** A provider's name (an item, a group) or a source's: core's `MAX_TEXT`. */
export const RELAY_NAME_MAX_CHARS = 256;
/** data's `LIST_NAME_MAX`, `LIST_ID_MAX`, `CHANNEL_NAME_MAX` and `CHANNEL_NUMBER_MAX`. */
export const RELAY_LIST_NAME_MAX = 40;
export const RELAY_LIST_ID_MAX = 32;
export const RELAY_CHANNEL_NAME_MAX = 60;
export const RELAY_CHANNEL_NUMBER_MAX = 9999;
/** data's `MAX_FAVOURITE_LISTS`: the most favourites lists a profile keeps (the phone offers no "New list" past it, step 78f2b). */
export const RELAY_LISTS_MAX = 20;
/** The most rows one page holds; fewer when the body would go past `RELAY_BODY_MAX_BYTES`. */
export const RELAY_PAGE_ROWS_MAX = 200;
/** The most hits a search lists, the best first (core's `SEARCH_LIMIT`): a phone pages through at most these (step 78d). */
export const RELAY_SEARCH_ROWS_MAX = 200;
/** A helper phone's name, as its user typed it (step 79a1; data's `HELPER_NAME_MAX`). */
export const RELAY_HELPER_NAME_MAX = 30;
/**
 * How long the TV's question about a helper waits for its answer (step 79a2's `REMOTE_TRUST_MS`,
 * pinned to this by companion.test.ts: a value import here would bring zod into remote.js). The
 * phone waits longer for a `trust`'s answer (step 79a3).
 */
export const RELAY_TRUST_ASK_MS = 120000;
/**
 * How long the TV's question about a helper's source waits for its answer (apps/tv's
 * `HELPER_ADD_ASK_MS`, pinned to this by helper-add.test.ts, for the same reason). The helper is
 * somewhere else and may have to call the person at the TV. The phone's wait for an `add` starts
 * with it.
 */
export const RELAY_ADD_ASK_MS = 300000;
/** The TV's platform in its `trusted` answer: the phone names the TV by it (step 79a1). */
export const RELAY_TV_PLATFORMS = ['tizen', 'webos', 'android'] as const;
export type RelayTvPlatform = (typeof RELAY_TV_PLATFORMS)[number];

/** The remote's keys: platform-api's `INTENTS`, in their order. */
export const RELAY_KEYS = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'OK',
  'BACK',
  'CH_UP',
  'CH_DOWN',
  'DIGIT_0',
  'DIGIT_1',
  'DIGIT_2',
  'DIGIT_3',
  'DIGIT_4',
  'DIGIT_5',
  'DIGIT_6',
  'DIGIT_7',
  'DIGIT_8',
  'DIGIT_9',
  'PLAY_PAUSE',
  'STOP',
  'FF',
  'RW',
  'INFO',
  'GUIDE',
  'RED',
  'GREEN',
  'YELLOW',
  'BLUE',
  'PREV_CH',
  'AUDIO',
  'SUBTITLES',
] as const;
export type RelayKey = (typeof RELAY_KEYS)[number];

/**
 * The phone's sound buttons (step 96x, ux-pass P4): the TV's volume a step up or down, and its mute
 * on or off. The TV's hello lists the ones it can do; keys of their own, as no Intent stands for
 * them (on both TVs they are the system's).
 */
export const RELAY_SOUND_OPS = ['up', 'down', 'mute'] as const;
export type RelaySoundOp = (typeof RELAY_SOUND_OPS)[number];

/** core's `CONTENT_KINDS`. */
export const RELAY_CONTENT_KINDS = ['live', 'movie', 'series'] as const;
/**
 * Why the TV refused a request: it changed nothing or wasn't allowed, the PIN or the lock is in the
 * way, the key is gone, a page (or a question, step 79a1) is in flight, it didn't read, the TV
 * already trusts as many helper phones as it may (step 79a1).
 */
export const RELAY_ACK_REASONS = ['refused', 'locked', 'missing', 'busy', 'bad', 'full'] as const;
export type RelayAckReason = (typeof RELAY_ACK_REASONS)[number];
/** The TV's focused field: none, or ui's `TextFieldKind` (apps/tv's phone-text.test.ts pins it). */
export const RELAY_FIELD_INPUTS = ['none', 'text', 'url', 'password', 'tel'] as const;
export type RelayFieldInput = (typeof RELAY_FIELD_INPUTS)[number];
/** data's `FavouriteChange` ops. */
export const RELAY_FAVOURITE_OPS = ['add', 'remove', 'move', 'newList', 'rename', 'removeList', 'moveList'] as const;
/** data's `GroupChange` ops, with `move` for `order` (the TV makes the order). */
export const RELAY_GROUP_OPS = ['hide', 'show', 'move'] as const;
/** data's `ChannelChange` ops but `lock` and `unlock`: the PIN stays on the TV. */
export const RELAY_CHANNEL_OPS = ['hide', 'show', 'rename', 'number', 'reset'] as const;
/**
 * A helper's settings (step 79d2), each the TV's own list, pinned by apps/tv's helper-prefs.test.ts:
 * the app's languages (onboarding's `LANGUAGES`), the subtitles' languages (`TRACK_LANGS`; none is
 * null), their sizes (`SUBTITLE_SIZES`), the captions' box (`CAPTION_BACKGROUNDS`) and colour
 * (`CAPTION_COLORS`).
 */
export const RELAY_APP_LANGS = ['en', 'ar', 'fr', 'es'] as const;
export const RELAY_SUBTITLE_LANGS = ['ar', 'en', 'fr', 'es'] as const;
export const RELAY_SUBTITLE_SIZES = ['s', 'm', 'l'] as const;
export const RELAY_CAPTION_BACKGROUNDS = ['dark', 'none', 'solid'] as const;
export const RELAY_CAPTION_COLORS = ['white', 'yellow', 'cyan', 'green'] as const;
/**
 * What became of a helper's added source (step 79d3): the pairing's add statuses (`PAIR_STATUSES`,
 * `pairStatusFits`). `declined`: nobody at the TV said yes to it.
 */
export const RELAY_ADD_STATUSES = ['ok', 'auth_failed', 'expired', 'unreachable', 'blocked', 'declined'] as const;
export type RelayAddStatus = (typeof RELAY_ADD_STATUSES)[number];
/** The guide links an added source may bring: the pairing's `PAIR_EPG_MAX`. */
export const RELAY_ADD_GUIDES_MAX = 4;

const requestNumber = z.int().check(z.gte(1), z.lte(RELAY_REQUEST_MAX));
/** The TV's count of the `field` bodies it sent: 1, 2, … (step 78c). */
const fieldNumber = requestNumber;
const version = z.int().check(z.gte(1));
const count = z.int().check(z.gte(0));
/** A place in a list or among rows: data clamps it. */
const position = z.int().check(z.gte(0));
/** A UI language: two lower-case letters. */
const lang = z.string().check(z.regex(/^[a-z]{2}$/));
const name = z.string().check(z.maxLength(RELAY_NAME_MAX_CHARS));
const kind = z.enum(RELAY_CONTENT_KINDS);
const flag = z.optional(z.literal(true));

/** A source id as core's `isSourceId` reads it. */
export const relaySourceId = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,32}$/));
/**
 * A ContentKey as core's `parseContentKey` reads it: `x:<src>:<live|movie|series|episode>:<id>` or
 * `m:<src>:<hash>:<dup>`.
 */
export const relayContentKey = z.string().check(
  z.regex(/^(?:x:[A-Za-z0-9_-]{1,32}:(?:live|movie|series|episode):[^\s:]{1,64}|m:[A-Za-z0-9_-]{1,32}:[0-9a-z]{1,11}:(?:0|[1-9][0-9]{0,8}))$/),
);
const listId = z.string().check(z.minLength(1), z.maxLength(RELAY_LIST_ID_MAX));
const listName = z.nullable(text(RELAY_LIST_NAME_MAX));
const group = z.object({ src: relaySourceId, name });

/** What a `lineup` request asks for: the sources, the lists, a source's groups, a group's channels, a list's items. */
const scope = z.discriminatedUnion('t', [
  z.object({ t: z.literal('sources') }),
  z.object({ t: z.literal('lists') }),
  z.object({ t: z.literal('groups'), src: relaySourceId }),
  z.object({ t: z.literal('group'), src: relaySourceId, name }),
  z.object({ t: z.literal('list'), id: listId }),
]);

const favouriteChange = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), list: listId, key: relayContentKey }),
  z.object({ op: z.literal('remove'), list: listId, key: relayContentKey }),
  z.object({ op: z.literal('move'), list: listId, key: relayContentKey, to: position }),
  z.object({ op: z.literal('newList'), id: listId, name: listName, key: z.optional(relayContentKey) }),
  z.object({ op: z.literal('rename'), list: listId, name: listName }),
  z.object({ op: z.literal('removeList'), list: listId }),
  z.object({ op: z.literal('moveList'), list: listId, to: position }),
]);
const groupChange = z.discriminatedUnion('op', [
  z.object({ op: z.literal('hide'), group }),
  z.object({ op: z.literal('show'), group }),
  z.object({ op: z.literal('move'), group, to: position }),
]);
const channelChange = z.discriminatedUnion('op', [
  z.object({ op: z.literal('hide'), key: relayContentKey }),
  z.object({ op: z.literal('show'), key: relayContentKey }),
  z.object({ op: z.literal('rename'), key: relayContentKey, name: z.nullable(text(RELAY_CHANNEL_NAME_MAX)) }),
  z.object({ op: z.literal('number'), key: relayContentKey, number: z.nullable(z.int().check(z.gte(1), z.lte(RELAY_CHANNEL_NUMBER_MAX))) }),
  z.object({ op: z.literal('reset'), key: relayContentKey }),
]);
/** A lineup edit: data's `ProfileEdit` kinds `favourite`, `group` and `channel`, with keys for items. */
const edit = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('favourite'), change: favouriteChange }),
  z.object({ kind: z.literal('group'), change: groupChange }),
  z.object({ kind: z.literal('channel'), change: channelChange }),
]);
export type RelayEdit = z.infer<typeof edit>;

/** A helper's settings (step 79d2): the app's language, "Larger text", and the subtitles' language (null: none), size, box and colour. */
const prefs = {
  lang: z.enum(RELAY_APP_LANGS),
  large: z.boolean(),
  subs: z.nullable(z.enum(RELAY_SUBTITLE_LANGS)),
  size: z.enum(RELAY_SUBTITLE_SIZES),
  bg: z.enum(RELAY_CAPTION_BACKGROUNDS),
  color: z.enum(RELAY_CAPTION_COLORS),
};
/** What a `prefs` changes: any of the six. */
const prefsSet = z.partial(z.object(prefs));
export type RelayPrefsSet = z.infer<typeof prefsSet>;

/**
 * A helper's source (step 79d3): the pairing's payload (`pairPayloadSchema` v1) without its M3U
 * file, which goes up only through the pairing (its code on the TV's screen). The session's sealed
 * frame carries it, as the pairing's box does.
 */
const addPayload = z.object({
  v: z.literal(1),
  source: z.discriminatedUnion('type', [
    z.object({ type: z.literal('xtream'), server: link, username: text(256), password: text(256) }),
    z.object({ type: z.literal('m3u'), url: link }),
  ]),
  name: z.optional(text(80)),
  epg: z.optional(z.array(link).check(z.maxLength(RELAY_ADD_GUIDES_MAX))),
});
export type RelayAddPayload = z.infer<typeof addPayload>;

/** A phone's body. */
export const relayPhoneBodySchema = z.discriminatedUnion('k', [
  /**
   * The phone's first sealed frame: the bytes it committed to in its open. A helper's (step 79b2a)
   * adds its helper public key for this TV and its proof over this session (crypto's `helperProof`).
   */
  z.object({ k: z.literal('hello'), n: requestNumber, v: version, lang, np: bytes32, helper: z.optional(z.object({ key: bytes32, proof: bytes32 })) }),
  z.object({ k: z.literal('key'), n: requestNumber, key: z.enum(RELAY_KEYS) }),
  z.object({ k: z.literal('sound'), n: requestNumber, op: z.enum(RELAY_SOUND_OPS) }),
  /**
   * The focused field's whole text, or null to keep it (Enter on a box not typed in: a password's
   * starts empty); `done` is the phone's Enter. `f` is the `field` it was typed for (step 78c).
   */
  z.object({ k: z.literal('text'), n: requestNumber, f: fieldNumber, text: z.nullable(z.string().check(z.maxLength(RELAY_TEXT_MAX_CHARS))), done: z.boolean() }),
  z.object({
    k: z.literal('search'),
    n: requestNumber,
    query: text(RELAY_QUERY_MAX_CHARS),
    kinds: z.optional(z.array(kind).check(z.minLength(1), z.maxLength(RELAY_CONTENT_KINDS.length))),
    from: position,
  }),
  z.object({ k: z.literal('play'), n: requestNumber, key: relayContentKey }),
  z.object({ k: z.literal('lineup'), n: requestNumber, of: scope, from: position }),
  z.object({ k: z.literal('edit'), n: requestNumber, edit }),
  /** "Keep this phone as a helper" (step 79a1): the long-term key the phone made for this TV, and its name. */
  z.object({ k: z.literal('trust'), n: requestNumber, key: bytes32, name: text(RELAY_HELPER_NAME_MAX) }),
  /** A helper's settings (step 79d2): read them, changing `set`'s first. */
  z.object({ k: z.literal('prefs'), n: requestNumber, set: z.optional(prefsSet) }),
  /** A helper's source to add (step 79d3). */
  z.object({ k: z.literal('add'), n: requestNumber, payload: addPayload }),
  z.object({ k: z.literal('bye') }),
]);
export type RelayPhoneBody = z.infer<typeof relayPhoneBodySchema>;

/**
 * A channel, a movie or a series: search's hits and a group's or a list's rows. Flags are `true` or
 * absent. `group` is the item's group, on search's hits only (step 78d: the phone shows it under the
 * name, as the TV's search does); left out when the provider gives none.
 */
const itemRow = z.object({
  t: z.literal('item'),
  key: relayContentKey,
  kind,
  name,
  group: z.optional(name),
  num: z.optional(z.int().check(z.gte(1))),
  hidden: flag,
  locked: flag,
  fav: flag,
  edited: flag,
});
const row = z.discriminatedUnion('t', [
  z.object({ t: z.literal('source'), src: relaySourceId, name }),
  z.object({ t: z.literal('group'), src: relaySourceId, name, count, hidden: flag, locked: flag }),
  z.object({ t: z.literal('list'), id: listId, name: listName, count }),
  itemRow,
]);
export type RelayRow = z.infer<typeof row>;

/** A TV's body. */
export const relayTvBodySchema = z.discriminatedUnion('k', [
  /**
   * The accept's body. `sound` (step 96x): the sound buttons this TV takes; none on a helper's room
   * and from an older TV. Any short names, so a later TV's new one doesn't end an older phone's
   * session: the phone shows those it knows.
   */
  z.object({ k: z.literal('hello'), v: version, lang, sound: z.optional(z.array(z.string().check(z.maxLength(16))).check(z.maxLength(8))) }),
  z.object({ k: z.literal('ack'), re: requestNumber, why: z.optional(z.enum(RELAY_ACK_REASONS)) }),
  z.object({ k: z.literal('results'), re: requestNumber, total: count, from: position, rows: z.array(itemRow).check(z.maxLength(RELAY_PAGE_ROWS_MAX)) }),
  z.object({ k: z.literal('lineup'), re: requestNumber, total: count, from: position, rows: z.array(row).check(z.maxLength(RELAY_PAGE_ROWS_MAX)) }),
  /**
   * The focused field, sent unasked when it changes (step 78c): `f` numbers it (a `text` for an
   * older one is acked `missing`), `label` is its label; a password's `value` is always empty.
   */
  z.object({
    k: z.literal('field'),
    f: fieldNumber,
    input: z.enum(RELAY_FIELD_INPUTS),
    label: name,
    value: z.string().check(z.maxLength(RELAY_TEXT_MAX_CHARS)),
    max: z.int().check(z.gte(0), z.lte(RELAY_TEXT_MAX_CHARS)),
  }),
  /**
   * A `trust` allowed on the TV (step 79a1): the TV's helper public key (79b's room key), its
   * platform, and its door's name (step 79b2a: where the phone knocks; crypto's `relayDoorName`).
   */
  z.object({ k: z.literal('trusted'), re: requestNumber, key: bytes32, tv: z.enum(RELAY_TV_PLATFORMS), door: bytes16 }),
  /** A `prefs`'s answer (step 79d2): the six as they are after its change. */
  z.object({ k: z.literal('prefs'), re: requestNumber, ...prefs }),
  /** An `add`'s answer, once the TV's question or the load ends (step 79d3): its status, and `pin` when locked groups came in and no PIN is set. */
  z.object({ k: z.literal('added'), re: requestNumber, status: z.enum(RELAY_ADD_STATUSES), pin: flag }),
  z.object({ k: z.literal('bye') }),
]);
export type RelayTvBody = z.infer<typeof relayTvBodySchema>;
/** The six settings, as a `prefs` answer carries them. */
export type RelayPrefs = Omit<Extract<RelayTvBody, { k: 'prefs' }>, 'k' | 're'>;

const requestHead = z.object({ n: requestNumber });

/** JSON text as a value, or undefined when it isn't JSON. */
function json(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** A phone's body from a sealed frame's text, or null: not JSON, or not a phone's body. */
export function readPhoneBody(text: string): RelayPhoneBody | null {
  const parsed = relayPhoneBodySchema.safeParse(json(text));
  return parsed.success ? parsed.data : null;
}

/** A TV's body from a sealed frame's text, or null: not JSON, or not a TV's body. */
export function readTvBody(text: string): RelayTvBody | null {
  const parsed = relayTvBodySchema.safeParse(json(text));
  return parsed.success ? parsed.data : null;
}

/** A phone body's request number when the rest of it doesn't read, so the TV can answer it `bad`; null when it has none. */
export function relayRequestNumber(text: string): number | null {
  const parsed = requestHead.safeParse(json(text));
  return parsed.success ? parsed.data.n : null;
}

/** The UTF-8 bytes of `text`, as `TextEncoder` makes them: a lone surrogate becomes U+FFFD's 3. */
export function relayUtf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * How many rows, from the first, one page carries: at most `RELAY_PAGE_ROWS_MAX`, and the body
 * within `RELAY_BODY_MAX_BYTES`. `rowBytes` are the rows' JSON in UTF-8 bytes, `headBytes` the
 * answer's with no rows (`"rows":[]`); rows after the first add a comma. A row that doesn't fit
 * ends the page.
 */
export function relayPageRows(rowBytes: readonly number[], headBytes: number): number {
  let used = headBytes;
  let rows = 0;
  while (rows < rowBytes.length && rows < RELAY_PAGE_ROWS_MAX) {
    const next = used + rowBytes[rows]! + (rows === 0 ? 0 : 1);
    if (next > RELAY_BODY_MAX_BYTES) break;
    used = next;
    rows++;
  }
  return rows;
}
