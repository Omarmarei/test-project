/**
 * Just enough of a zip reader for GeoNames' dumps (RELAY step 69c1), with no dependency: the
 * central directory for the entries and their dates, then one entry streamed line by line
 * through zlib (alternateNamesV2.txt is about 790 MB unzipped). Deflated or stored entries; the
 * sizes come from the central directory, since GeoNames' local headers leave them to a data
 * descriptor. No zip64 (GeoNames' entries are under 4 GB).
 */
import { closeSync, createReadStream, fstatSync, openSync, readSync } from 'node:fs';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';

export interface ZipEntry {
  readonly name: string;
  /** The entry's DOS date, YYYY-MM-DD (GeoNames': the day of the dump). */
  readonly date: string;
  /** 8 deflate, 0 stored. */
  readonly method: number;
  readonly compressedSize: number;
  readonly size: number;
  readonly localOffset: number;
}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
/** The end record's own bytes; a comment of up to 65,535 bytes may follow it. */
const END_LENGTH = 22;

function readAt(fd: number, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  const read = readSync(fd, buffer, 0, length, position);
  return buffer.subarray(0, read);
}

const two = (n: number): string => String(n).padStart(2, '0');

/** The entries of the zip `file`, from its central directory. */
export function zipEntries(file: string): ZipEntry[] {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tailLength = Math.min(size, END_LENGTH + 0xffff);
    const tail = readAt(fd, size - tailLength, tailLength);
    let end = -1;
    for (let at = tail.length - END_LENGTH; at >= 0; at -= 1) {
      if (tail.readUInt32LE(at) === END_OF_DIRECTORY) {
        end = at;
        break;
      }
    }
    if (end < 0) throw new Error(`${file} is not a zip (no end of central directory)`);
    const count = tail.readUInt16LE(end + 10);
    const directoryLength = tail.readUInt32LE(end + 12);
    const directoryOffset = tail.readUInt32LE(end + 16);
    if (count === 0xffff || directoryOffset === 0xffffffff) throw new Error(`${file} is a zip64 archive, which this reader doesn't read`);
    const directory = readAt(fd, directoryOffset, directoryLength);
    const entries: ZipEntry[] = [];
    let at = 0;
    for (let n = 0; n < count; n += 1) {
      if (at + 46 > directory.length || directory.readUInt32LE(at) !== DIRECTORY_ENTRY) throw new Error(`${file}: the zip's central directory is broken at entry ${n + 1}`);
      const date = directory.readUInt16LE(at + 14);
      const nameLength = directory.readUInt16LE(at + 28);
      entries.push({
        name: directory.toString('utf8', at + 46, at + 46 + nameLength),
        date: `${1980 + (date >> 9)}-${two((date >> 5) & 15)}-${two(date & 31)}`,
        method: directory.readUInt16LE(at + 10),
        compressedSize: directory.readUInt32LE(at + 20),
        size: directory.readUInt32LE(at + 24),
        localOffset: directory.readUInt32LE(at + 42),
      });
      at += 46 + nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32);
    }
    return entries;
  } finally {
    closeSync(fd);
  }
}

/** The lines of the entry `name` of the zip `file` (LF or CRLF; the last line may have no break). */
export async function* zipLines(file: string, name: string): AsyncGenerator<string> {
  const entry = zipEntries(file).find((e) => e.name === name);
  if (entry === undefined) throw new Error(`${file} has no entry ${name}`);
  const fd = openSync(file, 'r');
  let header: Buffer;
  try {
    header = readAt(fd, entry.localOffset, 30);
  } finally {
    closeSync(fd);
  }
  if (header.length < 30 || header.readUInt32LE(0) !== LOCAL_HEADER) throw new Error(`${file}: no local header for ${name}`);
  if (entry.compressedSize === 0) return;
  const start = entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  const raw = createReadStream(file, { start, end: start + entry.compressedSize - 1 });
  let input: Readable;
  if (entry.method === 8) {
    const inflate = createInflateRaw();
    raw.on('error', (error) => inflate.destroy(error));
    input = raw.pipe(inflate);
  } else if (entry.method === 0) {
    input = raw;
  } else {
    raw.destroy();
    throw new Error(`${file}: ${name} is compressed by method ${entry.method}, not deflate`);
  }
  yield* createInterface({ input, crlfDelay: Infinity });
}
