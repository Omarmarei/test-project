import { toBase64Url } from '@lablo/crypto';
import { RELAY_HELPER_NAME_MAX } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { HelperRecord } from './helper-record';
import { HELPERS_FIELD, HELPERS_KEY, HELPERS_MAX, HELPER_NAME_MAX, addHelper, helperList, helpersFull, readHelpers, removeHelper } from './helper-record';

const key = (fill: number): string => toBase64Url(new Uint8Array(32).fill(fill));
const TV = { pk: key(1), sk: key(2) };
const ARABIC = String.fromCharCode(0x0647, 0x0627, 0x062a, 0x0641);
/** A record with `count` phones, ids `id000000000` up, keys 10 up, added 1000 up. */
const withPhones = (count: number): HelperRecord => ({
  tv: TV,
  phones: Array.from({ length: count }, (_, i) => ({ id: 'id' + String(i).padStart(9, '0'), key: key(10 + i), name: 'Phone ' + i, added: 1000 + i })),
});
const made = (ids: string[] = ['newid000001', 'newid000002']) => {
  let tvs = 0;
  return {
    now: () => 5000,
    id: () => ids.shift()!,
    tv: () => {
      tvs++;
      return { pk: key(3), sk: key(4) };
    },
    tvs: () => tvs,
  };
};

describe("the TV's helpers record (step 79a1)", () => {
  it('pins its kv key, its backup field, the cap and the name length (a backup written by one version is read by the next)', () => {
    expect([HELPERS_KEY, HELPERS_FIELD, HELPERS_MAX, HELPER_NAME_MAX]).toEqual(['relay.helpers', 'helpers', 8, 30]);
    expect(HELPER_NAME_MAX).toBe(RELAY_HELPER_NAME_MAX);
  });

  it('reads a record as the worker writes it, from none to the cap', () => {
    for (const count of [0, 1, HELPERS_MAX]) expect([count, readHelpers(withPhones(count))]).toEqual([count, withPhones(count)]);
    const arabic = { tv: TV, phones: [{ id: 'abcdefghijk', key: key(9), name: ARABIC, added: 0 }] };
    expect(readHelpers(arabic)).toEqual(arabic);
  });

  it("reads anything else as none: a TV's key that isn't 32 bytes, a phone that doesn't read, past the cap, a key or id twice", () => {
    const one = withPhones(1);
    const phone = one.phones[0]!;
    const bad: unknown[] = [
      undefined,
      null,
      'text',
      [],
      {},
      { tv: TV },
      { phones: [] },
      { tv: null, phones: [] },
      { tv: { pk: TV.pk }, phones: [] },
      { tv: { pk: TV.pk, sk: 'short' }, phones: [] },
      { tv: { pk: toBase64Url(new Uint8Array(31)), sk: TV.sk }, phones: [] },
      { tv: TV, phones: {} },
      { tv: TV, phones: [null] },
      withPhones(HELPERS_MAX + 1),
      { tv: TV, phones: [{ ...phone, id: 'short' }] },
      { tv: TV, phones: [{ ...phone, id: 'abc def ghi' }] },
      { tv: TV, phones: [{ ...phone, id: 7 }] },
      { tv: TV, phones: [{ ...phone, key: toBase64Url(new Uint8Array(33)) }] },
      { tv: TV, phones: [{ ...phone, key: undefined }] },
      { tv: TV, phones: [{ ...phone, name: '' }] },
      { tv: TV, phones: [{ ...phone, name: '   ' }] },
      { tv: TV, phones: [{ ...phone, name: 'n'.repeat(HELPER_NAME_MAX + 1) }] },
      { tv: TV, phones: [{ ...phone, name: 5 }] },
      { tv: TV, phones: [{ ...phone, added: -1 }] },
      { tv: TV, phones: [{ ...phone, added: 1.5 }] },
      { tv: TV, phones: [{ ...phone, added: '1000' }] },
      { tv: TV, phones: [{ ...phone, added: Number.POSITIVE_INFINITY }] },
      { tv: TV, phones: [phone, { ...phone, id: 'otherid0000' }] },
      { tv: TV, phones: [phone, { ...phone, key: key(99) }] },
    ];
    for (const record of bad) expect([JSON.stringify(record), readHelpers(record)]).toEqual([JSON.stringify(record), null]);
    // The longest name reads.
    expect(readHelpers({ tv: TV, phones: [{ ...phone, name: 'n'.repeat(HELPER_NAME_MAX) }] })).not.toBeNull();
  });

  it('keeps only the fields it knows', () => {
    const record = withPhones(1);
    expect(readHelpers({ ...record, later: 1, tv: { ...TV, later: 2 }, phones: [{ ...record.phones[0], later: 3 }] })).toEqual(record);
  });

  it('lists ids, names and dates (never a key), the last added first', () => {
    expect(helperList(null)).toEqual([]);
    expect(helperList(withPhones(3))).toEqual([
      { id: 'id000000002', name: 'Phone 2', added: 1002 },
      { id: 'id000000001', name: 'Phone 1', added: 1001 },
      { id: 'id000000000', name: 'Phone 0', added: 1000 },
    ]);
    expect(JSON.stringify(helperList(withPhones(3)))).not.toContain(key(10));
  });

  it("adds a phone: the TV's key pair made with the first, kept after", () => {
    const first = made();
    const one = addHelper(null, { key: key(20), name: 'iPhone' }, first);
    expect(one).toEqual({ tv: { pk: key(3), sk: key(4) }, phones: [{ id: 'newid000001', key: key(20), name: 'iPhone', added: 5000 }] });
    expect(first.tvs()).toBe(1);
    const second = made(['newid000009']);
    const two = addHelper(one, { key: key(21), name: 'Android phone' }, second);
    expect(two).toEqual({ tv: { pk: key(3), sk: key(4) }, phones: [...one!.phones, { id: 'newid000009', key: key(21), name: 'Android phone', added: 5000 }] });
    expect(second.tvs()).toBe(0);
    // The record it was given is left as it was.
    expect(one!.phones).toHaveLength(1);
  });

  it('a key already on the list keeps its place, id and date, and takes the new name', () => {
    const record = withPhones(3);
    const again = addHelper(record, { key: key(11), name: 'Sara' }, made());
    expect(again).toEqual({ tv: TV, phones: [record.phones[0], { ...record.phones[1], name: 'Sara' }, record.phones[2]] });
    // Even at the cap.
    const full = withPhones(HELPERS_MAX);
    expect(addHelper(full, { key: key(10), name: 'Sara' }, made())!.phones[0]).toEqual({ ...full.phones[0], name: 'Sara' });
  });

  it('is full at the cap for a key it doesn’t keep', () => {
    expect(helpersFull(null, key(90))).toBe(false);
    expect(helpersFull(withPhones(HELPERS_MAX - 1), key(90))).toBe(false);
    expect(helpersFull(withPhones(HELPERS_MAX), key(90))).toBe(true);
    expect(helpersFull(withPhones(HELPERS_MAX), key(10))).toBe(false);
    expect(helpersFull(withPhones(HELPERS_MAX), key(10 + HELPERS_MAX - 1))).toBe(false);
  });

  it('adds nothing past the cap (null)', () => {
    expect(addHelper(withPhones(HELPERS_MAX - 1), { key: key(90), name: 'n' }, made())!.phones).toHaveLength(HELPERS_MAX);
    expect(addHelper(withPhones(HELPERS_MAX), { key: key(90), name: 'n' }, made())).toBeNull();
  });

  it('removes a phone by its id, the others kept in order; an unknown id is null', () => {
    const record = withPhones(3);
    expect(removeHelper(record, 'id000000001')).toEqual({ tv: TV, phones: [record.phones[0], record.phones[2]] });
    // The TV's key pair stays with the last phone gone.
    expect(removeHelper(withPhones(1), 'id000000000')).toEqual({ tv: TV, phones: [] });
    expect(removeHelper(record, 'id000000009')).toBeNull();
    expect(removeHelper(null, 'id000000000')).toBeNull();
    expect(record.phones).toHaveLength(3);
  });
});
