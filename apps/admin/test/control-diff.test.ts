import { describe, expect, it } from 'vitest';
import { expiryWarning, uploadAlert } from '../src/server/control';
import type { DiffLine } from '../src/server/control-diff';
import { canonical, configDiff, DIFF_LIST_MAX, DIFF_VALUE_MAX, sameConfig } from '../src/server/control-diff';
import type { Draft } from '../src/server/control-draft';
import { draftOf } from '../src/server/control-draft';
import { committedDoc, DAY } from './config-files';

/**
 * The draft's diff against the live config (RELAY step 94g3): rules matched by id, string lists as
 * sets, everything else as one changed value; key order is no change. And the page's expiry
 * warning, the home countdown's way.
 */

const live = draftOf(committedDoc as never);
const draft = (changes: Record<string, unknown>): Draft => ({ ...structuredClone(live), ...changes }) as Draft;
const kill = (id: string, extra: Record<string, unknown> = {}) => ({ id, match: {}, mode: 'notice', message: { en: `Hello ${id}`, ar: 'مرحبا' }, ...extra });
const licence = (changes: Record<string, unknown>) => ({ ...(live.licence as object), ...changes });

describe('configDiff', () => {
  it('is empty for the same config, whatever the key order', () => {
    expect(configDiff(live, structuredClone(live))).toStrictEqual([]);
    const reordered = Object.fromEntries(Object.entries(live).reverse()) as Draft;
    expect(configDiff(live, reordered)).toStrictEqual([]);
    expect(sameConfig(live, reordered)).toBe(true);
    expect(canonical({ b: 1, a: [{ d: 2, c: 'x' }], u: undefined })).toBe('{"a":[{"c":"x","d":2}],"b":1}');
  });

  it('matches rules by id: one added, one removed, one changed field by field', () => {
    const before = draft({ kill: [kill('a'), kill('b'), kill('c')] });
    const after = draft({ kill: [kill('a'), kill('c', { mode: 'block-sources', message: undefined }), kill('d')] });
    expect(configDiff(before, after)).toStrictEqual<DiffLine[]>([
      { path: 'kill[c].message', change: 'removed', before: '{"ar":"مرحبا","en":"Hello c"}' },
      { path: 'kill[c].mode', change: 'changed', before: '"notice"', after: '"block-sources"' },
      { path: 'kill[d]', change: 'added', after: canonical(kill('d')) },
      { path: 'kill[b]', change: 'removed', before: canonical(kill('b')) },
    ]);
  });

  it('says when the rules both keep are in another order (the first match decides), and only then', () => {
    const rule = (id: string) => ({ id, match: { countries: ['AQ'] }, lock: true, from: Date.UTC(2027, 0, 1) });
    const before = draft({ licence: licence({ rules: [rule('x'), rule('y'), rule('z')] }) });
    expect(configDiff(before, draft({ licence: licence({ rules: [rule('y'), rule('x'), rule('z')] }) }))).toStrictEqual([{ path: 'licence.rules', change: 'order', before: 'x y z', after: 'y x z' }]);
    // A rule removed and one added leave the others in their order: no order line.
    expect(configDiff(before, draft({ licence: licence({ rules: [rule('x'), rule('w'), rule('z')] }) })).map((line) => `${line.path} ${line.change}`)).toStrictEqual(['licence.rules[w] added', 'licence.rules[y] removed']);
  });

  it('takes a list of strings as a set: added and removed, counted, the first few shown', () => {
    const hashes = Array.from({ length: DIFF_LIST_MAX + 2 }, (_, i) => `h${String(i).padStart(2, '0')}`);
    const before = draft({ blocklist: { ...live.blocklist, hashes: ['old1', 'keep', 'old2'] } });
    const after = draft({ blocklist: { ...live.blocklist, hashes: ['keep', ...hashes] } });
    expect(configDiff(before, after)).toStrictEqual([
      { path: 'blocklist.hashes', change: 'added', after: `${hashes.slice(0, DIFF_LIST_MAX).join(' ')} …`, count: DIFF_LIST_MAX + 2 },
      { path: 'blocklist.hashes', change: 'removed', before: 'old1 old2', count: 2 },
    ]);
    // Exactly the cap: no ellipsis.
    expect(configDiff(before, draft({ blocklist: { ...live.blocklist, hashes: ['old1', 'keep', 'old2', ...hashes.slice(0, DIFF_LIST_MAX)] } }))).toStrictEqual([{ path: 'blocklist.hashes', change: 'added', after: hashes.slice(0, DIFF_LIST_MAX).join(' '), count: DIFF_LIST_MAX }]);
    // The same strings in another order.
    expect(configDiff(before, draft({ blocklist: { ...live.blocklist, hashes: ['keep', 'old1', 'old2'] } }))).toStrictEqual([{ path: 'blocklist.hashes', change: 'order', before: '["old1","keep","old2"]', after: '["keep","old1","old2"]' }]);
    // A rule's countries, from none to two.
    const countries = configDiff(draft({ kill: [kill('a', { match: { countries: [] } })] }), draft({ kill: [kill('a', { match: { countries: ['AQ', 'BV'] } })] }));
    expect(countries).toStrictEqual([{ path: 'kill[a].match.countries', change: 'added', after: 'AQ BV', count: 2 }]);
  });

  it('gives a field added, removed or changed, and a list of neither kind, as values', () => {
    expect(configDiff(live, draft({ minVersion: { tizen: '1.2.0' } }))).toStrictEqual([{ path: 'minVersion.tizen', change: 'added', after: '"1.2.0"' }]);
    expect(configDiff(draft({ minVersion: { webos: '1.0.0' } }), draft({ minVersion: {} }))).toStrictEqual([{ path: 'minVersion.webos', change: 'removed', before: '"1.0.0"' }]);
    expect(configDiff(live, draft({ licence: licence({ graceDays: 3 }) }))).toStrictEqual([{ path: 'licence.graceDays', change: 'changed', before: '7', after: '3' }]);
    expect(configDiff(draft({ x: [1, 2] }), draft({ x: [1, 3] }))).toStrictEqual([{ path: 'x', change: 'changed', before: '[1,2]', after: '[1,3]' }]);
    // A rule list against strings: neither kind on both sides.
    expect(configDiff(draft({ x: [kill('a')] }), draft({ x: ['a'] }))).toStrictEqual([{ path: 'x', change: 'changed', before: `[${canonical(kill('a'))}]`, after: '["a"]' }]);
    expect(configDiff(draft({ x: { a: 1 } }), draft({ x: 'flat' }))).toStrictEqual([{ path: 'x', change: 'changed', before: '{"a":1}', after: '"flat"' }]);
    expect(configDiff(draft({}), draft({ licence: undefined }))).toStrictEqual([{ path: 'licence', change: 'removed', before: canonical(live.licence) }]);
  });

  it('cuts a long value at DIFF_VALUE_MAX characters', () => {
    const long = 'x'.repeat(DIFF_VALUE_MAX * 2);
    const [line] = configDiff(live, draft({ kill: [kill('a', { message: { en: long, ar: long } })] }));
    expect(line?.after).toHaveLength(DIFF_VALUE_MAX);
    expect(line?.after?.endsWith('…')).toBe(true);
    const fits = 'y'.repeat(DIFF_VALUE_MAX - 2);
    expect(configDiff(live, draft({ note: fits }))).toStrictEqual([{ path: 'note', change: 'added', after: `"${fits}"` }]);
  });
});

describe('expiryWarning', () => {
  const expires = Date.UTC(2027, 5, 7, 19, 45);
  it('warns under 30 whole days left, and says when it has expired', () => {
    expect(expiryWarning(expires, expires - 31 * DAY)).toBeNull();
    expect(expiryWarning(expires, expires - 30 * DAY)).toBeNull();
    expect(expiryWarning(expires, expires - 30 * DAY + 1)).toStrictEqual({ daysLeft: 29, expired: false });
    expect(expiryWarning(expires, expires - 1)).toStrictEqual({ daysLeft: 0, expired: false });
    expect(expiryWarning(expires, expires)).toStrictEqual({ daysLeft: 0, expired: true });
    expect(expiryWarning(expires, expires + 2 * DAY)).toStrictEqual({ daysLeft: -2, expired: true });
  });

  it('the upload’s push names the time it was signed, in UTC', () => {
    expect(uploadAlert(Date.UTC(2026, 11, 13, 9, 5, 30))).toBe("Lablo admin: a new config was uploaded (signed 2026-12-13 09:05 UTC). If that wasn't you, sign out everywhere now.");
  });
});
