import { backupCodeText } from '@lablo/crypto';
import { describe, expect, it } from 'vitest';
import { DESK_QUERY_MAX, sortDeskQuery } from '../admin/desk';
import type { CoverRow } from '../src/server/licence';
import { codeCover, voucherHash } from '../src/server/licence';
import { storeRefHash } from '../src/server/stores/products';

/** The admin desk's query sorter (RELAY step 94b1; docs/design/admin-panel.md "### 2. Find and support desk"). */

const ref = (text: string) => ({ kind: 'ref', refHash: storeRefHash(text) }) as const;

describe('sortDeskQuery', () => {
  it('refuses nothing typed and an over-long text', () => {
    expect(sortDeskQuery('')).toStrictEqual({ ok: false, reason: 'empty' });
    expect(sortDeskQuery('  \t ')).toStrictEqual({ ok: false, reason: 'empty' });
    expect(sortDeskQuery('x'.repeat(DESK_QUERY_MAX + 1))).toStrictEqual({ ok: false, reason: 'too-long' });
    expect(sortDeskQuery('x'.repeat(DESK_QUERY_MAX))).toStrictEqual({ ok: true, queries: [ref('x'.repeat(DESK_QUERY_MAX))] });
  });

  it('refuses a Lablo code however it is typed, and searches none of it', () => {
    const code = backupCodeText(new Uint8Array(16).map((_, i) => i * 13 + 7));
    const dashed = `${code.slice(0, 6)}-${code.slice(6, 13)}-${code.slice(13)}`.toLowerCase();
    for (const typed of [code, dashed, ` ${code} `, code.replace(/1/g, 'l').replace(/0/g, 'o')]) {
      expect(sortDeskQuery(typed), typed).toStrictEqual({ ok: false, reason: 'lablo-code' });
    }
    // One character short is no code: searched as a reference only.
    expect(sortDeskQuery(code.slice(1))).toStrictEqual({ ok: true, queries: [ref(code.slice(1))] });
  });

  it('reads an order id in any case', () => {
    const id = `o${'0123456789abcdef'.repeat(2)}`;
    expect(sortDeskQuery(` ${id.toUpperCase()} `)).toStrictEqual({ ok: true, queries: [{ kind: 'order', id }, ref(id.toUpperCase())] });
  });

  it('reads a support code with Crockford confusables', () => {
    expect(sortDeskQuery('ab1cdo')).toStrictEqual({ ok: true, queries: [{ kind: 'support', code: 'AB1CD0' }, ref('ab1cdo')] });
    expect(sortDeskQuery('il-o2zx')).toStrictEqual({ ok: true, queries: [{ kind: 'support', code: '1102ZX' }, ref('il-o2zx')] });
    // U is no Crockford character: a reference only.
    expect(sortDeskQuery('ab1cdu')).toStrictEqual({ ok: true, queries: [ref('ab1cdu')] });
  });

  it('hashes a voucher or website code as the redeem does', () => {
    expect(sortDeskQuery('k7m3-9qzt-2w4x')).toStrictEqual({ ok: true, queries: [{ kind: 'code', codeHash: voucherHash('K7M39QZT2W4X') }, ref('k7m3-9qzt-2w4x')] });
  });

  it('reads an email as the tables keep it, and searches it as nothing else', () => {
    expect(sortDeskQuery(' Buyer@Example.COM ')).toStrictEqual({ ok: true, queries: [{ kind: 'email', email: 'buyer@example.com' }] });
    expect(sortDeskQuery('not@an-address')).toStrictEqual({ ok: true, queries: [] });
  });

  it('reads a TV ID, which is also searched as a reference', () => {
    expect(sortDeskQuery('9s6 mq4 vyr')).toStrictEqual({ ok: true, queries: [{ kind: 'tv-id', tvId: '9S6-MQ4-VYR' }, ref('9s6 mq4 vyr')] });
  });

  it('reads a full tvIdHash or householdId as typed (base64url is case-sensitive)', () => {
    const hash = 'Abc_-0123456789abcdefghijklmnopqrstuvwxyzAB';
    expect(hash).toHaveLength(43);
    expect(sortDeskQuery(hash)).toStrictEqual({ ok: true, queries: [{ kind: 'hash', value: hash }, ref(hash)] });
  });

  it('searches anything else as a store reference, trimmed', () => {
    expect(sortDeskQuery('  INV-2026-0042 ')).toStrictEqual({ ok: true, queries: [ref('INV-2026-0042')] });
  });
});

describe('codeCover: which TV each One went to (step 94b1)', () => {
  const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n));
  const one = (id: bigint, covered: string | null, minute: number): CoverRow => ({
    id,
    householdId: 'house',
    tvIdHash: 'buyer-tv',
    kind: 'one',
    until: null,
    coveredTvIdHash: covered,
    createdAt: at(minute),
  });

  it('gives a named One its TV, then the rest the earliest-added TVs, and leaves a One with no TV out', () => {
    const { ones, covers } = codeCover(['tv-a', 'tv-b'], 'house', [one(3n, null, 1), one(1n, 'tv-b', 2), one(7n, null, 3)], Date.UTC(2026, 11, 2), new Set());
    expect([...ones.entries()]).toStrictEqual([
      [1n, 'tv-b'],
      [3n, 'tv-a'],
    ]);
    expect(covers.get('tv-a')).toStrictEqual({ kind: 'one' });
    expect(covers.get('tv-b')).toStrictEqual({ kind: 'one' });
  });

  it('gives a blocked TV none of the code’s Ones: the One naming it, and the next one, go to the TVs after it (step 94c3a)', () => {
    const rows = [one(1n, 'tv-b', 1), one(3n, null, 2)];
    const { ones, covers } = codeCover(['tv-a', 'tv-b', 'tv-c'], 'house', rows, Date.UTC(2026, 11, 2), new Set(['tv-a', 'tv-b']));
    expect([...ones.entries()]).toStrictEqual([[1n, 'tv-c']]);
    expect(covers.get('tv-c')).toStrictEqual({ kind: 'one' });
    expect(covers.has('tv-a')).toBe(false);
    expect(covers.has('tv-b')).toBe(false);
    // The same code with no TV blocked: the named One stays with its TV, the other takes the first.
    expect([...codeCover(['tv-a', 'tv-b', 'tv-c'], 'house', rows, Date.UTC(2026, 11, 2), new Set()).ones.entries()]).toStrictEqual([
      [1n, 'tv-b'],
      [3n, 'tv-a'],
    ]);
  });
});
