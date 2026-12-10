import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HOME_PICTURE_BYTES, HOME_TV_HEIGHT, HOME_TV_WIDTH, homeTv } from '../src/home/home-pictures';
import { HomeTv } from '../src/home/HomeTv';
import { LANGS } from '../src/phone/lang';
import { parse, tag } from './markup';

/**
 * The hero's pictures (RELAY step 89c): each language's capture in AVIF and WebP, within its
 * budget, in the format its name says, at the size home-pictures.ts gives (16:9), and drawn with
 * those dimensions. The sizes are read from the files' own headers.
 */
const PUBLIC = path.join(import.meta.dirname, '..', 'public');

const read = (address: string): Buffer => readFileSync(path.join(PUBLIC, address));
const ascii = (bytes: Buffer, at: number, length: number): string => bytes.toString('latin1', at, at + length);

/** An AVIF's brand and its image's size (the `ispe` property: version and flags, then width and height). */
function avifInfo(bytes: Buffer): { brand: string; width: number; height: number } {
  if (ascii(bytes, 4, 4) !== 'ftyp') throw new Error('no ftyp box');
  const ispe = bytes.indexOf('ispe', 0, 'latin1');
  if (ispe < 0) throw new Error('no ispe property');
  return { brand: ascii(bytes, 8, 4), width: bytes.readUInt32BE(ispe + 8), height: bytes.readUInt32BE(ispe + 12) };
}

/** A WebP's first chunk and its canvas size, from whichever of VP8, VP8L or VP8X it starts with. */
function webpInfo(bytes: Buffer): { chunk: string; width: number; height: number } {
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') throw new Error('not RIFF/WEBP');
  const chunk = ascii(bytes, 12, 4);
  if (chunk === 'VP8 ') return { chunk, width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { chunk, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { chunk, width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  throw new Error(`unknown WebP chunk ${chunk}`);
}

const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

describe('the hero pictures (apps/web/public/home)', () => {
  it('is 16:9, the TV canvas', () => {
    expect([HOME_TV_WIDTH, HOME_TV_HEIGHT]).toEqual([1920, 1080]);
    expect(HOME_TV_WIDTH * 9).toBe(HOME_TV_HEIGHT * 16);
    expect(HOME_PICTURE_BYTES).toBe(300_000);
  });

  it('holds an AVIF and a WebP for each language, and nothing else', () => {
    const want = LANGS.flatMap((lang) => [homeTv(lang).avif, homeTv(lang).webp].map((address) => path.basename(address))).sort();
    expect(readdirSync(path.join(PUBLIC, 'home')).sort()).toEqual(want);
  });

  for (const lang of LANGS) {
    it(`gives ${lang}'s capture in AVIF and WebP, each within the budget, at the size it states`, () => {
      const picture = homeTv(lang);
      expect(picture.avif).toBe(`/home/tv-${lang}.avif`);
      expect(picture.webp).toBe(`/home/tv-${lang}.webp`);
      const avif = read(picture.avif);
      const webp = read(picture.webp);
      for (const [name, bytes] of [['avif', avif], ['webp', webp]] as const) {
        expect(bytes.length, name).toBeLessThan(HOME_PICTURE_BYTES);
        // A real capture, not a placeholder: a dark screen of text and rows still weighs tens of KB.
        expect(bytes.length, name).toBeGreaterThan(20_000);
      }
      const a = avifInfo(avif);
      expect(a).toEqual({ brand: 'avif', width: picture.width, height: picture.height });
      const w = webpInfo(webp);
      expect({ width: w.width, height: w.height }).toEqual({ width: picture.width, height: picture.height });
    });
  }

  it("gives each language its own capture (one language's file copied into another fails)", () => {
    for (const ext of ['avif', 'webp'] as const) {
      const hashes = LANGS.map((lang) => sha(read(homeTv(lang)[ext])));
      expect(new Set(hashes).size, ext).toBe(LANGS.length);
    }
  });

  it('draws the AVIF first, the WebP as the image, with its dimensions, loaded at once and early', () => {
    for (const lang of LANGS) {
      const root = parse(renderToStaticMarkup(createElement(HomeTv, { lang, alt: `alt ${lang}`, className: 'hero__tv' })));
      const picture = root.querySelector(tag('picture'));
      expect(picture).not.toBeNull();
      const sources = picture!.querySelectorAll(tag('source'));
      // React's static markup keeps the props' case (`srcSet`, `fetchPriority`); HTML reads attributes without it.
      expect(sources.map((s) => [s.getAttribute('type'), s.getAttribute('srcSet')])).toEqual([['image/avif', homeTv(lang).avif]]);
      const img = picture!.querySelector(tag('img'))!;
      expect(img.attrs).toEqual({
        class: 'hero__tv',
        src: homeTv(lang).webp,
        width: '1920',
        height: '1080',
        alt: `alt ${lang}`,
        loading: 'eager',
        fetchPriority: 'high',
        decoding: 'async',
      });
    }
  });
});
