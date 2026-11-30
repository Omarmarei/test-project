// RELAY step 69c1: the GeoNames dumps' zip reader, on zips this test writes (deflated with a data
// descriptor, as GeoNames' are, and stored).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { zipEntries, zipLines } from './zip';

interface Part {
  readonly name: string;
  readonly data: Buffer;
  /** 8 deflate, 0 stored. */
  readonly method: 0 | 8;
  /** DOS date and time fields. */
  readonly when: { year: number; month: number; day: number; hour: number; minute: number };
}

/** A zip of `parts`: local headers with the sizes in a data descriptor (bit 3), as GeoNames' zips have, then the central directory. */
function zip(parts: readonly Part[], comment = ''): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const part of parts) {
    const body = part.method === 8 ? deflateRawSync(part.data) : part.data;
    const name = Buffer.from(part.name, 'utf8');
    const crc = crc32(part.data);
    const time = (part.when.hour << 11) | (part.when.minute << 5);
    const date = ((part.when.year - 1980) << 9) | (part.when.month << 5) | part.when.day;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0808, 6);
    local.writeUInt16LE(part.method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    // crc and sizes 0 here: they follow the data (the descriptor).
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc, 4);
    descriptor.writeUInt32LE(body.length, 8);
    descriptor.writeUInt32LE(part.data.length, 12);
    locals.push(local, name, body, descriptor);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0808, 8);
    central.writeUInt16LE(part.method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(part.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + body.length + 16;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  const tail = Buffer.from(comment, 'utf8');
  end.writeUInt16LE(tail.length, 20);
  return Buffer.concat([...locals, directory, end, tail]);
}

const dir = mkdtempSync(path.join(tmpdir(), 'lablo-zip-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const write = (name: string, data: Buffer): string => {
  const file = path.join(dir, name);
  writeFileSync(file, data);
  return file;
};

/** 60,000 lines (about 2 MB) with Arabic in them, so lines cross the stream's chunks. */
const MANY = Array.from({ length: 60_000 }, (_, i) => `${i}\tالرياض ${i}\tRiyadh`);

const geo = write(
  'geo.zip',
  zip(
    [
      { name: 'iso-languagecodes.txt', data: Buffer.from('ISO 639-3\tName\nara\tArabic\n'), method: 8, when: { year: 2026, month: 11, day: 29, hour: 4, minute: 45 } },
      { name: 'alternateNamesV2.txt', data: Buffer.from(`${MANY.join('\n')}\n`), method: 8, when: { year: 2026, month: 11, day: 29, hour: 4, minute: 45 } },
      { name: 'stored.txt', data: Buffer.from('one\ntwo\r\nthree'), method: 0, when: { year: 2025, month: 1, day: 2, hour: 0, minute: 0 } },
    ],
    'a comment after the directory',
  ),
);

async function lines(file: string, name: string): Promise<string[]> {
  const out: string[] = [];
  for await (const line of zipLines(file, name)) out.push(line);
  return out;
}

describe('zipEntries', () => {
  it("lists the entries with their dates, from the central directory (past a comment)", () => {
    expect(zipEntries(geo).map((e) => [e.name, e.date, e.method, e.size])).toEqual([
      ['iso-languagecodes.txt', '2026-11-29', 8, 26],
      ['alternateNamesV2.txt', '2026-11-29', 8, Buffer.byteLength(`${MANY.join('\n')}\n`)],
      ['stored.txt', '2025-01-02', 0, 14],
    ]);
  });

  it('refuses a file that is not a zip', () => {
    expect(() => zipEntries(write('not.zip', Buffer.from('PK nothing here, just text long enough to search')))).toThrow(/zip/);
    expect(() => zipEntries(write('short.zip', Buffer.from('PK')))).toThrow(/zip/);
  });
});

describe('zipLines', () => {
  it('reads a deflated entry line by line, across chunks', async () => {
    expect(await lines(geo, 'iso-languagecodes.txt')).toEqual(['ISO 639-3\tName', 'ara\tArabic']);
    const all = await lines(geo, 'alternateNamesV2.txt');
    expect(all).toHaveLength(MANY.length);
    expect(all).toEqual(MANY);
  });

  it('reads a stored entry, its CRLF and its last line without a break', async () => {
    expect(await lines(geo, 'stored.txt')).toEqual(['one', 'two', 'three']);
  });

  it('refuses an entry that is not there', async () => {
    await expect(lines(geo, 'cities15000.txt')).rejects.toThrow(/cities15000\.txt/);
  });
});
