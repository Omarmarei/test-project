/**
 * `pnpm cities` (RELAY step 69c1): writes apps/tv/src/cities/cities-data.ts, the TV app's city
 * list for prayer times, from GeoNames' daily dumps (CC BY 4.0: apps/tv/src/cities/README.md).
 *
 * Downloads cities15000.zip (about 3 MB) and alternateNamesV2.zip (about 205 MB) into
 * .cache/geonames once (`--fresh` downloads them again), selects the cities and their names
 * (src/select.ts) with the hand list's Arabic names and corrections (src/hand.ts), and writes the
 * data with the dumps' date. It refuses while an Arab-country town of 50,000 or more has no Arabic
 * name, or a hand-list entry no longer applies (a name or exclusion for no candidate, an addition
 * whose row is gone, already listed, or no candidate under its new country): add, change or remove
 * the entry, then run it again. Run by hand, never in CI; commit the data file it writes.
 *
 * `--review N`: also prints the N largest Arab-country cities with the name chosen and GeoNames'
 * Arabic names, for checking them one by one.
 */
import { createWriteStream, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { parseArgs } from 'node:util';
import { HAND } from './src/hand';
import type { AltName, GeoRow } from './src/select';
import { dataModule, displayArabic, encodeCities, isArabicLanguage, isCandidate, parseAltName, parseGeoRow, regionOf, selectCities } from './src/select';
import { zipEntries, zipLines } from './src/zip';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CACHE = path.join(ROOT, '.cache/geonames');
const OUT = path.join(ROOT, 'apps/tv/src/cities/cities-data.ts');
const DUMPS = 'https://download.geonames.org/export/dump/';

async function dump(file: string, fresh: boolean): Promise<string> {
  const target = path.join(CACHE, file);
  if (existsSync(target) && !fresh) return target;
  console.log(`  downloading ${DUMPS}${file}`);
  const response = await fetch(DUMPS + file);
  if (!response.ok || response.body === null) throw new Error(`${DUMPS}${file}: HTTP ${response.status}`);
  mkdirSync(CACHE, { recursive: true });
  await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), createWriteStream(`${target}.part`));
  renameSync(`${target}.part`, target);
  return target;
}

function entryDate(file: string, name: string): string {
  const entry = zipEntries(file).find((e) => e.name === name);
  if (entry === undefined) throw new Error(`${file} has no ${name}`);
  return entry.date;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { fresh: { type: 'boolean', default: false }, review: { type: 'string' } } });
  const citiesZip = await dump('cities15000.zip', values.fresh);
  const altZip = await dump('alternateNamesV2.zip', values.fresh);
  const date = entryDate(citiesZip, 'cities15000.txt');
  const altDate = entryDate(altZip, 'alternateNamesV2.txt');
  if (date !== altDate) throw new Error(`the dumps are of different days (cities15000 ${date}, alternateNamesV2 ${altDate}): run with --fresh`);

  const rows: GeoRow[] = [];
  for await (const line of zipLines(citiesZip, 'cities15000.txt')) if (line !== '') rows.push(parseGeoRow(line));
  const wanted = new Set(rows.filter(isCandidate).map((row) => row.id));
  console.log(`  cities15000 of ${date}: ${rows.length} rows, ${wanted.size} candidates`);

  const arabic = new Map<number, AltName[]>();
  let read = 0;
  for await (const line of zipLines(altZip, 'alternateNamesV2.txt')) {
    read += 1;
    // The language before the whole split: 18 million lines, a few thousand wanted.
    const a = line.indexOf('\t');
    const b = line.indexOf('\t', a + 1);
    const c = line.indexOf('\t', b + 1);
    if (c < 0 || !isArabicLanguage(line.slice(b + 1, c)) || !wanted.has(Number(line.slice(a + 1, b)))) continue;
    const alt = parseAltName(line);
    if (alt === null) continue;
    const list = arabic.get(alt.geonameId);
    if (list === undefined) arabic.set(alt.geonameId, [alt]);
    else list.push(alt);
  }
  console.log(`  alternateNamesV2: ${read} lines, Arabic names for ${arabic.size} candidates`);

  const selection = selectCities(rows, arabic, HAND);
  if (values.review !== undefined) review(selection.cities, arabic, Number(values.review));
  const problems: string[] = [];
  if (selection.unused.length > 0) problems.push(`hand.ts has entries that no longer apply (change or remove them): ${selection.unused.join(', ')}`);
  if (selection.missing.length > 0) {
    problems.push(
      `${selection.missing.length} Arab-country towns of 50,000 or more have no Arabic name (add them to hand.ts):`,
      ...selection.missing.map((row) => `  ${row.id}\t${row.country}\t${row.admin1}\t${row.population}\t${row.name}\t(${row.ascii})`),
    );
  }
  if (problems.length > 0) throw new Error(problems.join('\n'));

  const text = dataModule(encodeCities(selection.cities), date);
  writeFileSync(OUT, text);
  const regions = { arab: 0, na: 0, eu: 0 };
  for (const city of selection.cities) regions[regionOf(city.country)!] += 1;
  const withoutArabic = selection.cities.filter((city) => city.ar === null).length;
  console.log(`  wrote ${path.relative(ROOT, OUT)}: ${selection.cities.length} cities (Arab countries ${regions.arab}, North America ${regions.na}, Europe ${regions.eu}; ${withoutArabic} without an Arabic name), ${(Buffer.byteLength(text) / 1024).toFixed(1)} KB`);
}

function review(cities: ReturnType<typeof selectCities>['cities'], arabic: ReadonlyMap<number, readonly AltName[]>, count: number): void {
  const arab = cities.filter((city) => regionOf(city.country) === 'arab').slice(0, count);
  for (const city of arab) {
    const theirs = (arabic.get(city.id) ?? []).map((alt) => displayArabic(alt.name) + (alt.preferred ? '*' : '') + (alt.short ? 's' : '') + (alt.historic ? 'h' : '') + (alt.colloquial ? 'c' : '') + (alt.language === 'ar' ? '' : `[${alt.language}]`));
    console.log(`${city.id}\t${city.country}\t${city.population}\t${city.en}\t${city.ar ?? '-'}\t${theirs.join(' ; ')}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
