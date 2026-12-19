import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FFMPEG_ABIS,
  FFMPEG_FILES,
  FFMPEG_LIBS,
  FFMPEG_SUMS,
  elfProblems,
  ffmpegLibProblems,
  licenceProblems,
  parseSums,
  readElf,
  type ElfFacts,
} from './android-ffmpeg';

const ROOT = path.resolve(import.meta.dirname, '../../..');

interface FakeElf {
  bits: 32 | 64;
  machine: number;
  soname?: string;
  needed?: string[];
  aligns?: number[];
}

/** A minimal little-endian ELF: the header, one PT_LOAD per alignment (the first covers the file), PT_DYNAMIC, its entries, the strings. */
function makeElf(spec: FakeElf): Uint8Array {
  const wide = spec.bits === 64;
  const ehsize = wide ? 64 : 52;
  const phentsize = wide ? 56 : 32;
  const aligns = spec.aligns ?? [16384];
  const phnum = aligns.length + 1;
  const strings = ['', spec.soname ?? '', ...(spec.needed ?? [])];
  const offsets: number[] = [];
  let strtabSize = 0;
  for (const s of strings) {
    offsets.push(strtabSize);
    strtabSize += s.length + 1;
  }
  const entries: [number, number][] = [];
  for (let i = 0; i < (spec.needed ?? []).length; i++) entries.push([1, offsets[i + 2] ?? 0]);
  if (spec.soname !== undefined) entries.push([14, offsets[1] ?? 0]);
  const dynOffset = ehsize + phentsize * phnum;
  const dynSize = (entries.length + 2) * (wide ? 16 : 8);
  const strtab = dynOffset + dynSize;
  entries.push([5, strtab], [0, 0]);
  const total = strtab + strtabSize;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, wide ? 2 : 1, 1, 1]);
  const put = (at: number, value: number): void => {
    if (wide) view.setBigUint64(at, BigInt(value), true);
    else view.setUint32(at, value, true);
  };
  view.setUint16(16, 3, true);
  view.setUint16(18, spec.machine, true);
  put(wide ? 32 : 28, ehsize);
  view.setUint16(wide ? 54 : 42, phentsize, true);
  view.setUint16(wide ? 56 : 44, phnum, true);
  const header = (i: number, type: number, offset: number, size: number, align: number): void => {
    const at = ehsize + i * phentsize;
    view.setUint32(at, type, true);
    if (wide) {
      put(at + 8, offset);
      put(at + 16, offset);
      put(at + 32, size);
      put(at + 40, size);
      put(at + 48, align);
    } else {
      put(at + 4, offset);
      put(at + 8, offset);
      put(at + 16, size);
      put(at + 20, size);
      put(at + 28, align);
    }
  };
  aligns.forEach((align, i) => header(i, 1, i === 0 ? 0 : total, i === 0 ? total : 0, align));
  header(aligns.length, 2, dynOffset, dynSize, wide ? 8 : 4);
  entries.forEach(([tag, value], i) => {
    const at = dynOffset + i * (wide ? 16 : 8);
    put(at, tag);
    put(at + (wide ? 8 : 4), value);
  });
  strings.forEach((s, i) => bytes.set(Buffer.from(s, 'latin1'), strtab + (offsets[i] ?? 0)));
  return bytes;
}

const GOOD: ElfFacts = { bits: 64, machine: 183, soname: 'libavcodec.so', needed: ['libavutil.so', 'libswresample.so', 'libm.so', 'libc.so', 'libdl.so'], loadAligns: [16384, 16384] };

describe('the Android app’s FFmpeg libraries (step 101g)', () => {
  const temps: string[] = [];
  afterEach(() => {
    for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('the committed build: four ABIs, 16 KB pages, LGPL, only each other and Android’s libraries, hashes that match', () => {
    const sums = readFileSync(path.join(ROOT, FFMPEG_SUMS), 'utf8');
    expect(ffmpegLibProblems(path.join(ROOT, FFMPEG_LIBS), sums)).toEqual([]);
    expect(parseSums(sums).size).toBe(Object.keys(FFMPEG_ABIS).length * FFMPEG_FILES.length);
  });

  it('readElf reads a 32-bit and a 64-bit library’s machine, name, needs and alignments', () => {
    expect(readElf(makeElf({ bits: 64, machine: 183, soname: 'libavutil.so', needed: ['libm.so', 'libc.so'], aligns: [16384, 65536] }))).toEqual({
      bits: 64,
      machine: 183,
      soname: 'libavutil.so',
      needed: ['libm.so', 'libc.so'],
      loadAligns: [16384, 65536],
    });
    expect(readElf(makeElf({ bits: 32, machine: 40, soname: 'libffmpegJNI.so', needed: ['liblog.so'], aligns: [4096] }))).toEqual({
      bits: 32,
      machine: 40,
      soname: 'libffmpegJNI.so',
      needed: ['liblog.so'],
      loadAligns: [4096],
    });
    expect(readElf(makeElf({ bits: 64, machine: 62 })).soname).toBeUndefined();
    expect(() => readElf(new Uint8Array(64))).toThrow('not an ELF file');
  });

  it('elfProblems: the wrong machine, a versioned or wrong name, a C++ runtime or other library needed, a 4 KB segment', () => {
    expect(elfProblems('arm64-v8a', 'libavcodec.so', GOOD)).toEqual([]);
    expect(elfProblems('x86_64', 'libavcodec.so', GOOD)).toEqual(['x86_64/libavcodec.so: a 64-bit library for machine 183, not 64-bit machine 62']);
    expect(elfProblems('armeabi-v7a', 'libavcodec.so', { ...GOOD, bits: 32, machine: 40 })).toEqual([]);
    expect(elfProblems('arm64-v8a', 'libavcodec.so', { ...GOOD, soname: 'libavcodec.so.61' })).toEqual(['arm64-v8a/libavcodec.so: named libavcodec.so.61 inside (SONAME)']);
    expect(elfProblems('arm64-v8a', 'libavcodec.so', { ...GOOD, soname: undefined })).toEqual(['arm64-v8a/libavcodec.so: named nothing inside (SONAME)']);
    expect(elfProblems('arm64-v8a', 'libavcodec.so', { ...GOOD, needed: [...GOOD.needed, 'libc++_shared.so', 'libz.so'] })).toEqual([
      'arm64-v8a/libavcodec.so: needs libc++_shared.so',
      'arm64-v8a/libavcodec.so: needs libz.so',
    ]);
    expect(elfProblems('arm64-v8a', 'libavcodec.so', { ...GOOD, loadAligns: [16384, 4096] })).toEqual(['arm64-v8a/libavcodec.so: a segment aligned to 4096 bytes, under 16 KB']);
    expect(elfProblems('arm64-v8a', 'libavcodec.so', { ...GOOD, loadAligns: [] })).toEqual(['arm64-v8a/libavcodec.so: no loadable segment']);
  });

  it('licenceProblems: an LGPL build passes; a GPL licence string, a GPL or nonfree build line, or a build that kept every component fails', () => {
    const lib = (text: string): Uint8Array => Buffer.from(`\0\x7fELF\0${text}\0`, 'latin1');
    const line = '--target-os=android --enable-shared --disable-everything --enable-decoder=ac3';
    const lgpl = 'libavcodec license: LGPL version 2.1 or later';
    const missing = 'x86/libavcodec.so: no "libavcodec license: LGPL version 2.1 or later" licence string';
    expect(licenceProblems('x86', lib(`${line}\0${lgpl}`))).toEqual([]);
    expect(licenceProblems('x86', lib(`${line}\0libavcodec license: GPL version 2 or later`))).toEqual([missing]);
    expect(licenceProblems('x86', lib(`${line}\0${lgpl} plus`))).toEqual([missing]);
    expect(licenceProblems('x86', lib(`${line} --enable-gpl\0${lgpl}`))).toEqual(['x86/libavcodec.so: built with GPL or nonfree parts']);
    expect(licenceProblems('x86', lib(`${line} --enable-nonfree\0${lgpl}`))).toEqual(['x86/libavcodec.so: built with GPL or nonfree parts']);
    expect(licenceProblems('x86', lib(`--target-os=android --enable-shared\0${lgpl}`))).toEqual([
      'x86/libavcodec.so: its build line does not turn every component off',
    ]);
  });

  it('ffmpegLibProblems: a changed byte, a missing, extra or unlisted file, a stray ABI', () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), 'ffmpeg-libs-'));
    temps.push(copy);
    cpSync(path.join(ROOT, FFMPEG_LIBS), copy, { recursive: true });
    const sums = readFileSync(path.join(ROOT, FFMPEG_SUMS), 'utf8');
    expect(ffmpegLibProblems(copy, sums)).toEqual([]);

    const jni = path.join(copy, 'x86', 'libffmpegJNI.so');
    const bytes = readFileSync(jni);
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
    writeFileSync(jni, bytes);
    const hash = createHash('sha256').update(bytes).digest('hex');
    expect(ffmpegLibProblems(copy, sums)).toEqual([`x86/libffmpegJNI.so: SHA-256 ${hash}, libs.sha256 says ${parseSums(sums).get('x86/libffmpegJNI.so') ?? ''}`]);

    rmSync(jni);
    writeFileSync(path.join(copy, 'x86', 'libc++_shared.so'), 'x');
    writeFileSync(path.join(copy, 'mips'), 'x');
    expect(ffmpegLibProblems(copy, sums)).toEqual([
      'mips: not one of the four ABIs',
      'x86/libc++_shared.so: not one of the four libraries',
      'x86/libffmpegJNI.so: missing',
      'x86/libffmpegJNI.so: in libs.sha256, not in the folder',
    ]);
    const unlisted = sums
      .split('\n')
      .filter((l) => !l.endsWith('arm64-v8a/libavutil.so'))
      .join('\n');
    expect(ffmpegLibProblems(path.join(ROOT, FFMPEG_LIBS), unlisted)).toEqual(['arm64-v8a/libavutil.so: not in libs.sha256']);
    expect(ffmpegLibProblems(path.join(ROOT, FFMPEG_LIBS), 'not a sum\n')).toEqual(['not a sha256sum line: not a sum']);
  });

  it('parseSums reads sha256sum’s text and binary marks and Windows line ends', () => {
    const a = 'a'.repeat(64);
    const b = 'b'.repeat(64);
    expect([...parseSums(`${a}  x86/libavutil.so\r\n${b} *x86_64/libavutil.so\n\n`)]).toEqual([
      ['x86/libavutil.so', a],
      ['x86_64/libavutil.so', b],
    ]);
  });
});
