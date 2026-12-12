/**
 * `pnpm ranges` (RELAY step 94c1): writes apps/web/src/server/ranges-data.ts, the VPN and
 * data-centre range list the licence check reads (`isListedAddress`, apps/web/src/server/ranges.ts).
 *
 * The source is rezmoss/cloud-provider-ip-addresses' merged lists of every provider it follows
 * (cloud and hosting providers' own published ranges, plus a few VPN and relay exits). Its
 * LICENSE is CC0 1.0 (https://github.com/rezmoss/cloud-provider-ip-addresses/blob/main/LICENSE):
 * "(iv) for any purpose whatsoever, including without limitation commercial, advertising or
 * promotional purposes", no attribution required. It flags some company networks and services
 * too, which is fine: the check keeps only a date and never refuses on it.
 *
 * Run by hand, never in CI (a few months apart is enough); commit the data file it writes. It
 * refuses a file over 300 KB (the server bundle's cap) or a list that shrank to under half the
 * last one's ranges (a broken upstream).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dataModule, encodeRanges, mergeRanges, parseList } from './src/encode';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'apps/web/src/server/ranges-data.ts');
const REPO = 'rezmoss/cloud-provider-ip-addresses';
const BASE = `https://raw.githubusercontent.com/${REPO}/main/all_providers/`;
const FILES = { 4: 'all_providers_merged_v4.txt', 6: 'all_providers_merged_v6.txt' } as const;
const MAX_BYTES = 300 * 1024;

async function list(family: 4 | 6): Promise<string> {
  const url = BASE + FILES[family];
  console.log(`  downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

function lastCount(): number | null {
  if (!existsSync(OUT)) return null;
  const match = /(\d+) IPv4 and (\d+) IPv6 ranges/.exec(readFileSync(OUT, 'utf8'));
  return match === null ? null : Number(match[1]) + Number(match[2]);
}

const v4 = mergeRanges(parseList(await list(4), 4));
const v6 = mergeRanges(parseList(await list(6), 6));
const previous = lastCount();
if (previous !== null && (v4.length + v6.length) * 2 < previous) {
  throw new Error(`ranges: ${v4.length + v6.length} ranges, under half of the last list's ${previous}; check the source before writing`);
}
const text = dataModule({
  v4: encodeRanges(v4),
  v6: encodeRanges(v6),
  v4Count: v4.length,
  v6Count: v6.length,
  source: `https://github.com/${REPO} (all_providers merged lists)`,
  licence: 'CC0 1.0',
  fetched: new Date().toISOString().slice(0, 10),
});
const bytes = Buffer.byteLength(text);
if (bytes > MAX_BYTES) throw new Error(`ranges: ${bytes} bytes, over the ${MAX_BYTES}-byte cap`);
writeFileSync(OUT, text);
console.log(`wrote ${path.relative(ROOT, OUT)}: ${v4.length} IPv4 and ${v6.length} IPv6 ranges, ${(bytes / 1024).toFixed(1)} KB`);
