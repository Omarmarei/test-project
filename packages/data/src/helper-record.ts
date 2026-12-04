/**
 * The TV's family helpers as `kv` keeps them (RELAY step 79a1, ADR-017 "The family helper"): the
 * TV's own helper key pair (79b's room key, made with the first phone allowed) and the phones it
 * trusts, each by the long-term public key the phone made for this TV. The companion worker writes
 * it (relay-service.ts: "Allow" on the TV, and Settings › Trusted phones' remove); the backup
 * worker seals it in the backup and keeps a restored one where the TV keeps none
 * (backup-service.ts). A module of its own with no schema, so the backup worker doesn't load the
 * relay's bodies.
 *
 * Main and settings see only ids, names and dates (`helperList`), never a key.
 *
 * TV code (worker bundles): no `split`, array destructuring or object spread.
 */
import { fromBase64Url } from '@lablo/crypto';

/** `kv`'s key for the helpers (`HelperRecord`). */
export const HELPERS_KEY = 'relay.helpers';

/** The backup document's field for the whole record, beside the profile's own fields and `household`. */
export const HELPERS_FIELD = 'helpers';

/** The most phones one TV trusts: past it the TV doesn't ask (`full`). */
export const HELPERS_MAX = 8;

/** A phone's name: `@lablo/protocol/relay-frames`' `RELAY_HELPER_NAME_MAX` (a test holds them together). */
export const HELPER_NAME_MAX = 30;

/** A phone's id: 8 random bytes, base64url. */
const ID = /^[A-Za-z0-9_-]{11}$/;
/** Some character that isn't a space (regex `exec`: `test` brings a core-js module). */
const NON_BLANK = /\S/;
/** 2^53 - 1. */
const MAX_SAFE = 9007199254740991;

export interface HelperPhone {
  /** The phone's id on this TV (what settings removes it by). */
  id: string;
  /** The phone's long-term X25519 public key for this TV, 32 bytes base64url. */
  key: string;
  /** The name its user typed on the phone. */
  name: string;
  /** When it was allowed, on the TV's clock (ms). */
  added: number;
}

export interface HelperRecord {
  /** The TV's helper key pair (X25519), 32 bytes each, base64url. */
  tv: { pk: string; sk: string };
  /** The trusted phones, in the order they were added. */
  phones: HelperPhone[];
}

/** A trusted phone as main and settings see it. */
export interface HelperListItem {
  readonly id: string;
  readonly name: string;
  readonly added: number;
}

/** What `addHelper` makes when it needs them: the time, a new id, the TV's key pair. */
export interface HelperMakers {
  now(): number;
  id(): string;
  tv(): { pk: string; sk: string };
}

function isKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const bytes = fromBase64Url(value);
  return bytes !== null && bytes.length === 32;
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= HELPER_NAME_MAX && NON_BLANK.exec(value) !== null;
}

function readPhone(value: unknown): HelperPhone | null {
  if (typeof value !== 'object' || value === null) return null;
  const phone = value as Partial<Record<keyof HelperPhone, unknown>>;
  const { id, key, name, added } = phone;
  if (typeof id !== 'string' || ID.exec(id) === null || !isKey(key) || !isName(name)) return null;
  // A whole number of ms from 0 (no `Number.isInteger`: core-js would bring its own).
  if (typeof added !== 'number' || !(added >= 0 && added <= MAX_SAFE) || Math.floor(added) !== added) return null;
  return { id, key, name, added };
}

/** The kept record with only the fields it knows, or `null` when it isn't one (none kept, or a record that doesn't read). */
export function readHelpers(record: unknown): HelperRecord | null {
  if (typeof record !== 'object' || record === null) return null;
  const { tv, phones } = record as Partial<Record<keyof HelperRecord, unknown>>;
  if (typeof tv !== 'object' || tv === null) return null;
  const { pk, sk } = tv as { pk?: unknown; sk?: unknown };
  if (!isKey(pk) || !isKey(sk) || !Array.isArray(phones) || phones.length > HELPERS_MAX) return null;
  const read: HelperPhone[] = [];
  for (let i = 0; i < phones.length; i++) {
    const phone = readPhone(phones[i]);
    if (phone === null) return null;
    for (let j = 0; j < read.length; j++) if (read[j]!.id === phone.id || read[j]!.key === phone.key) return null;
    read.push(phone);
  }
  return { tv: { pk, sk }, phones: read };
}

/** Whether the TV already trusts `HELPERS_MAX` phones other than the one with `key` (the TV doesn't ask then). */
export function helpersFull(record: HelperRecord | null, key: string): boolean {
  if (record === null || record.phones.length < HELPERS_MAX) return false;
  for (let i = 0; i < record.phones.length; i++) if (record.phones[i]!.key === key) return false;
  return true;
}

/** The trusted phones' ids, names and dates, the last added first. */
export function helperList(record: HelperRecord | null): HelperListItem[] {
  const out: HelperListItem[] = [];
  if (record === null) return out;
  for (let i = record.phones.length - 1; i >= 0; i--) {
    const phone = record.phones[i]!;
    out.push({ id: phone.id, name: phone.name, added: phone.added });
  }
  return out;
}

/**
 * The record with the phone added (the TV's key pair made when there is no record), or `null` when
 * the TV already trusts `HELPERS_MAX` others. A key already on the list keeps its place, id and
 * date, and takes the new name. `record` is left as it was.
 */
export function addHelper(record: HelperRecord | null, phone: { readonly key: string; readonly name: string }, make: HelperMakers): HelperRecord | null {
  const tv = record === null ? make.tv() : record.tv;
  const phones = record === null ? [] : record.phones.slice();
  for (let i = 0; i < phones.length; i++) {
    const kept = phones[i]!;
    if (kept.key === phone.key) {
      phones[i] = { id: kept.id, key: kept.key, name: phone.name, added: kept.added };
      return { tv, phones };
    }
  }
  if (phones.length >= HELPERS_MAX) return null;
  phones.push({ id: make.id(), key: phone.key, name: phone.name, added: make.now() });
  return { tv, phones };
}

/** The record without the phone `id` (the TV's key pair kept), or `null` when it has no such phone. */
export function removeHelper(record: HelperRecord | null, id: string): HelperRecord | null {
  if (record === null) return null;
  const phones: HelperPhone[] = [];
  for (let i = 0; i < record.phones.length; i++) if (record.phones[i]!.id !== id) phones.push(record.phones[i]!);
  return phones.length === record.phones.length ? null : { tv: record.tv, phones };
}
