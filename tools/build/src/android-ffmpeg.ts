/**
 * The Android app's FFmpeg libraries (RELAY step 101g, docs/PLAN-3.md §2 "Sound"): what the committed
 * build must be. `platforms/android/ffmpeg/native/Dockerfile` builds them (`pnpm android:ffmpeg`);
 * `pnpm test` reads the committed files here, and CI's `ffmpeg` job builds them again and compares.
 *
 * - **Four ABIs, four libraries each:** FFmpeg's `libavutil`, `libswresample` and `libavcodec` as
 *   shared libraries (LGPL 2.1: loaded beside the wrapper, so a build of the same version can take
 *   their place) and Media3's wrapper `libffmpegJNI`.
 * - **The right machine** for each ABI's folder, each library named by its own file name (`SONAME`),
 *   and nothing needed but each other and Android's own C, maths, loader and log libraries (no C++
 *   runtime beside them: the wrapper links its own in).
 * - **16 KB pages:** every loadable segment is aligned to 16 KB or more (Android 15+ devices with 16 KB
 *   pages; Google Play's rule for 64-bit libraries).
 * - **LGPL, not GPL:** libavcodec's licence string says "LGPL version 2.1 or later", and its build line
 *   turns every component off before the three audio decoders.
 * - **The hashes** in `libs.sha256` name exactly the files there, each with its SHA-256.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The module's folder in the Gradle project. */
export const FFMPEG_MODULE = 'platforms/android/ffmpeg';
/** Where Gradle packs the libraries from. */
export const FFMPEG_LIBS = `${FFMPEG_MODULE}/src/main/jniLibs`;
/** Their hashes, one `sha256sum` line each (`<hex>  <abi>/<file>`). */
export const FFMPEG_SUMS = `${FFMPEG_MODULE}/libs.sha256`;

/** Each ABI's ELF class and machine (`e_machine`). */
export const FFMPEG_ABIS = {
  'armeabi-v7a': { bits: 32, machine: 40 },
  'arm64-v8a': { bits: 64, machine: 183 },
  x86: { bits: 32, machine: 3 },
  'x86_64': { bits: 64, machine: 62 },
} as const;
export type FfmpegAbi = keyof typeof FFMPEG_ABIS;

/** The libraries in every ABI's folder. */
export const FFMPEG_FILES = ['libavcodec.so', 'libavutil.so', 'libffmpegJNI.so', 'libswresample.so'] as const;

/** What a library may need: each other, and Android's stable C, maths, loader and log libraries. */
export const FFMPEG_NEEDED_ALLOWED: ReadonlySet<string> = new Set([
  'libavcodec.so',
  'libavutil.so',
  'libswresample.so',
  'libc.so',
  'libm.so',
  'libdl.so',
  'liblog.so',
]);

/** 16 KB, the largest page size Android runs on. */
export const PAGE_16K = 16384;

/** What the checks read from one ELF file. */
export interface ElfFacts {
  readonly bits: 32 | 64;
  readonly machine: number;
  readonly soname: string | undefined;
  readonly needed: readonly string[];
  /** Each `PT_LOAD` segment's `p_align`. */
  readonly loadAligns: readonly number[];
}

const PT_LOAD = 1;
const PT_DYNAMIC = 2;
const DT_NULL = 0;
const DT_NEEDED = 1;
const DT_STRTAB = 5;
const DT_SONAME = 14;

interface Segment {
  readonly type: number;
  readonly offset: number;
  readonly vaddr: number;
  readonly filesz: number;
  readonly align: number;
}

/** Reads a little-endian ELF shared library's class, machine, `SONAME`, `NEEDED` list and load alignments. Throws on anything else. */
export function readElf(bytes: Uint8Array): ElfFacts {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 52 || bytes[0] !== 0x7f || bytes[1] !== 0x45 || bytes[2] !== 0x4c || bytes[3] !== 0x46) {
    throw new Error('not an ELF file');
  }
  const klass = bytes[4];
  if (klass !== 1 && klass !== 2) throw new Error(`unknown ELF class ${String(klass)}`);
  if (bytes[5] !== 1) throw new Error('not little-endian');
  const wide = klass === 2;
  const word = (at: number): number => (wide ? Number(view.getBigUint64(at, true)) : view.getUint32(at, true));
  const machine = view.getUint16(18, true);
  const phoff = word(wide ? 32 : 28);
  const phentsize = view.getUint16(wide ? 54 : 42, true);
  const phnum = view.getUint16(wide ? 56 : 44, true);
  const segments: Segment[] = [];
  for (let i = 0; i < phnum; i++) {
    const at = phoff + i * phentsize;
    if (at + phentsize > bytes.length) throw new Error('program headers past the end of the file');
    segments.push(
      wide
        ? { type: view.getUint32(at, true), offset: word(at + 8), vaddr: word(at + 16), filesz: word(at + 32), align: word(at + 48) }
        : { type: view.getUint32(at, true), offset: word(at + 4), vaddr: word(at + 8), filesz: word(at + 16), align: word(at + 28) },
    );
  }
  const loads = segments.filter((s) => s.type === PT_LOAD);
  const dynamic = segments.find((s) => s.type === PT_DYNAMIC);
  const neededAt: number[] = [];
  let sonameAt: number | undefined;
  let strtab: number | undefined;
  if (dynamic) {
    const size = wide ? 16 : 8;
    for (let at = dynamic.offset; at + size <= dynamic.offset + dynamic.filesz; at += size) {
      const tag = word(at);
      const value = word(at + (wide ? 8 : 4));
      if (tag === DT_NULL) break;
      if (tag === DT_NEEDED) neededAt.push(value);
      else if (tag === DT_SONAME) sonameAt = value;
      else if (tag === DT_STRTAB) strtab = value;
    }
  }
  const text = (offset: number): string => {
    if (strtab === undefined) throw new Error('no string table');
    const table = strtab;
    const load = loads.find((s) => table >= s.vaddr && table < s.vaddr + s.filesz);
    if (!load) throw new Error('string table outside the loaded segments');
    const start = table - load.vaddr + load.offset + offset;
    let end = start;
    while (end < bytes.length && bytes[end] !== 0) end++;
    return String.fromCharCode(...bytes.subarray(start, end));
  };
  return {
    bits: wide ? 64 : 32,
    machine,
    soname: sonameAt === undefined ? undefined : text(sonameAt),
    needed: neededAt.map(text),
    loadAligns: loads.map((s) => s.align),
  };
}

/** What is wrong with one library in an ABI's folder ([] when nothing). */
export function elfProblems(abi: FfmpegAbi, file: string, elf: ElfFacts): string[] {
  const want = FFMPEG_ABIS[abi];
  const problems: string[] = [];
  if (elf.bits !== want.bits || elf.machine !== want.machine) {
    problems.push(`${abi}/${file}: a ${String(elf.bits)}-bit library for machine ${String(elf.machine)}, not ${String(want.bits)}-bit machine ${String(want.machine)}`);
  }
  if (elf.soname !== file) problems.push(`${abi}/${file}: named ${elf.soname ?? 'nothing'} inside (SONAME)`);
  for (const lib of elf.needed) {
    if (!FFMPEG_NEEDED_ALLOWED.has(lib)) problems.push(`${abi}/${file}: needs ${lib}`);
  }
  if (elf.loadAligns.length === 0) problems.push(`${abi}/${file}: no loadable segment`);
  for (const align of elf.loadAligns) {
    if (align < PAGE_16K) problems.push(`${abi}/${file}: a segment aligned to ${String(align)} bytes, under 16 KB`);
  }
  return problems;
}

/**
 * libavcodec's licence string for an LGPL build, as the library stores it (`avcodec_license()` returns
 * what follows the prefix); a `--enable-gpl` build stores "libavcodec license: GPL version 2 or later".
 */
export const LGPL_LICENSE = 'libavcodec license: LGPL version 2.1 or later';

/** What is wrong with libavcodec's licence and build line ([] when nothing). */
export function licenceProblems(abi: FfmpegAbi, avcodec: Uint8Array): string[] {
  const text = Buffer.from(avcodec.buffer, avcodec.byteOffset, avcodec.byteLength).toString('latin1');
  const problems: string[] = [];
  if (!text.includes(`${LGPL_LICENSE}\0`)) problems.push(`${abi}/libavcodec.so: no "${LGPL_LICENSE}" licence string`);
  if (text.includes('--enable-gpl') || text.includes('--enable-nonfree')) problems.push(`${abi}/libavcodec.so: built with GPL or nonfree parts`);
  if (!text.includes('--disable-everything')) problems.push(`${abi}/libavcodec.so: its build line does not turn every component off`);
  return problems;
}

/** `sha256sum`'s lines as path → hash; a malformed line throws. */
export function parseSums(text: string): Map<string, string> {
  const sums = new Map<string, string>();
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    const match = /^([0-9a-f]{64}) [ *](\S+)$/.exec(line.replace(/\r$/, ''));
    if (!match?.[1] || !match[2]) throw new Error(`not a sha256sum line: ${line}`);
    sums.set(match[2], match[1]);
  }
  return sums;
}

/** Everything wrong with a folder of built libraries (`<abi>/<lib>.so`) and its hashes ([] when nothing). */
export function ffmpegLibProblems(libsDir: string, sumsText: string): string[] {
  const problems: string[] = [];
  let sums: Map<string, string>;
  try {
    sums = parseSums(sumsText);
  } catch (error) {
    return [String((error as Error).message)];
  }
  const seen = new Set<string>();
  const abis = existsSync(libsDir) ? readdirSync(libsDir).sort() : [];
  for (const abi of abis) {
    if (!(abi in FFMPEG_ABIS)) problems.push(`${abi}: not one of the four ABIs`);
  }
  for (const abi of Object.keys(FFMPEG_ABIS) as FfmpegAbi[]) {
    const dir = path.join(libsDir, abi);
    const files = existsSync(dir) ? readdirSync(dir).sort() : [];
    for (const file of files) {
      if (!(FFMPEG_FILES as readonly string[]).includes(file)) problems.push(`${abi}/${file}: not one of the four libraries`);
    }
    for (const file of FFMPEG_FILES) {
      if (!files.includes(file)) {
        problems.push(`${abi}/${file}: missing`);
        continue;
      }
      const bytes = readFileSync(path.join(dir, file));
      const name = `${abi}/${file}`;
      seen.add(name);
      const hash = createHash('sha256').update(bytes).digest('hex');
      const pinned = sums.get(name);
      if (pinned === undefined) problems.push(`${name}: not in libs.sha256`);
      else if (pinned !== hash) problems.push(`${name}: SHA-256 ${hash}, libs.sha256 says ${pinned}`);
      try {
        problems.push(...elfProblems(abi, file, readElf(bytes)));
      } catch (error) {
        problems.push(`${name}: ${(error as Error).message}`);
      }
      if (file === 'libavcodec.so') problems.push(...licenceProblems(abi, bytes));
    }
  }
  for (const name of sums.keys()) {
    if (!seen.has(name)) problems.push(`${name}: in libs.sha256, not in the folder`);
  }
  return problems;
}
