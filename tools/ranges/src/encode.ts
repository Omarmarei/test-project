/**
 * The VPN and data-centre range list's encoder (RELAY step 94c1): CIDR lines in, the compact
 * strings of apps/web/src/server/ranges-data.ts out. apps/web/src/server/ranges.ts decodes them;
 * the format is described there, and both sides' tests pin the same small example.
 *
 * Every number is kept as a bigint here: an IPv4 range as 32-bit numbers, an IPv6 range in the
 * address's first 64 bits (a block narrower than a /64 widens to its /64).
 */

export interface Range {
  start: bigint;
  end: bigint;
}

function ipv4Value(text: string): bigint | null {
  const parts = text.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return null;
  return parts.reduce((value, part) => value * 256n + BigInt(part), 0n);
}

function ipv6Value(text: string): bigint | null {
  if (!/^[0-9a-fA-F:]+$/.test(text)) return null;
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const groups = (half: string | undefined): string[] => (half === undefined || half === '' ? [] : half.split(':'));
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const all = [...head, ...Array<string>(missing).fill('0'), ...tail];
  if (!all.every((group) => /^[0-9a-fA-F]{1,4}$/.test(group))) return null;
  return all.reduce((value, group) => (value << 16n) | BigInt(parseInt(group, 16)), 0n);
}

/** One CIDR line as a range, or null when it isn't one of its family. IPv6 is cut to its first 64 bits. */
export function parseCidr(line: string, family: 4 | 6): Range | null {
  const [address, bits, extra] = line.trim().split('/');
  if (address === undefined || bits === undefined || extra !== undefined || !/^\d{1,3}$/.test(bits)) return null;
  const prefix = Number(bits);
  if (family === 4) {
    const value = ipv4Value(address);
    if (value === null || prefix > 32) return null;
    const span = 1n << BigInt(32 - prefix);
    const start = value - (value % span);
    return { start, end: start + span - 1n };
  }
  const full = ipv6Value(address);
  if (full === null || prefix > 128) return null;
  const top = full >> 64n;
  const width = BigInt(64 - Math.min(prefix, 64));
  const span = 1n << width;
  const start = top - (top % span);
  return { start, end: start + span - 1n };
}

/** Sorts the ranges and merges every overlapping or touching pair. */
export function mergeRanges(ranges: readonly Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const merged: Range[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range.start <= last.end + 1n) {
      if (range.end > last.end) last.end = range.end;
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/** Merged ranges as `<gap>.<size>` in base 36, joined by `,`: start = previous end + gap (0 before the first), end = start + size. */
export function encodeRanges(merged: readonly Range[]): string {
  let previous = 0n;
  const out: string[] = [];
  for (const { start, end } of merged) {
    out.push(`${(start - previous).toString(36)}.${(end - start).toString(36)}`);
    previous = end;
  }
  return out.join(',');
}

/** Parses a whole list file (one CIDR per line; blank lines and `#` comments skipped). Throws on any other line: a changed format must stop the refresh. */
export function parseList(text: string, family: 4 | 6): Range[] {
  const ranges: Range[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const range = parseCidr(line, family);
    if (range === null) throw new Error(`ranges: not an IPv${family} CIDR line (line ${ranges.length + 1})`);
    ranges.push(range);
  }
  return ranges;
}

/** The data module apps/web imports. */
export function dataModule(fields: { v4: string; v6: string; v4Count: number; v6Count: number; source: string; licence: string; fetched: string }): string {
  return [
    '/**',
    ' * The VPN and data-centre range list (RELAY step 94c1), written by `pnpm ranges` (tools/ranges).',
    ' * Do not edit: run it again. The format is in ./ranges.ts; numbers only, no dotted addresses.',
    ` * Source: ${fields.source} (${fields.licence}), fetched ${fields.fetched}.`,
    ` * ${fields.v4Count} IPv4 and ${fields.v6Count} IPv6 ranges after merging (IPv6 by its first 64 bits).`,
    ' */',
    `export const RANGES_FETCHED = '${fields.fetched}';`,
    `export const V4_RANGES = '${fields.v4}';`,
    `export const V6_RANGES = '${fields.v6}';`,
    '',
  ].join('\n');
}
