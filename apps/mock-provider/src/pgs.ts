// Picture subtitles for the mock's films (RELAY step 101f part 2): a PGS stream (`.sup`, as Blu-ray
// discs carry them) that we write ourselves, since ffmpeg can't draw text into a picture subtitle.
// media-gen.ts muxes it into an MKV as is (PGS) and through ffmpeg's `dvbsub` encoder (DVB), so a
// player meets both kinds of picture track. Like the SRT files (`srtText`), a cue every 5 s lasting
// 4 s says where it is ("00:05"), here in a 5 × 7 pixel font, yellow on a dark box.
//
// A `.sup` file is a run of segments, each `PG`, its PTS and DTS (90 kHz), its type and its size. A
// display set is a presentation (PCS), a window (WDS), a palette (PDS), an object (ODS: the
// run-length coded bitmap) and an end; one with no object clears the screen.
//
// Neither the files' cache hash nor CI's media cache key reads this file: a change to what it
// writes needs MEDIA_GENERATOR_VERSION (media-plan.ts) bumped, or the old pictures stay.

/** Segment types. */
const PDS = 0x14;
const ODS = 0x15;
const PCS = 0x16;
const WDS = 0x17;
const END = 0x80;

/** Palette entries: 0 is clear (the run-length code's own colour), then the box and the text. */
export const PGS_CLEAR = 0;
export const PGS_BOX = 1;
export const PGS_TEXT = 2;
// Y, Cr, Cb, alpha (full range, as Media3 reads them back).
const PALETTE: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [PGS_CLEAR, 16, 128, 128, 0],
  [PGS_BOX, 16, 128, 128, 0xc0],
  [PGS_TEXT, 226, 149, 1, 0xff],
];

const GLYPHS: Readonly<Record<string, readonly number[]>> = {
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
  '3': [0b11111, 0b00010, 0b00100, 0b00010, 0b00001, 0b10001, 0b01110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  ':': [0b00000, 0b01100, 0b01100, 0b00000, 0b01100, 0b01100, 0b00000],
};
const SCALE = 4;
const PAD = 8;

export interface PgsBitmap {
  width: number;
  height: number;
  /** One palette index per pixel, row by row. */
  pixels: Uint8Array;
}

/** `text` (digits and colons) in the 5 × 7 font, [SCALE] times, on a box [PAD] pixels wider all round. */
export function pgsBitmap(text: string): PgsBitmap {
  const glyphs = Array.from(text, (ch) => {
    const glyph = GLYPHS[ch];
    if (glyph === undefined) throw new Error(`pgsBitmap: no glyph for ${JSON.stringify(ch)}`);
    return glyph;
  });
  const step = 6 * SCALE;
  const width = 2 * PAD + glyphs.length * step - SCALE;
  const height = 2 * PAD + 7 * SCALE;
  const pixels = new Uint8Array(width * height).fill(PGS_BOX);
  glyphs.forEach((glyph, g) => {
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if ((glyph[row]! & (1 << (4 - col))) === 0) continue;
        for (let dy = 0; dy < SCALE; dy++) {
          const y = PAD + row * SCALE + dy;
          const x = PAD + g * step + col * SCALE;
          pixels.fill(PGS_TEXT, y * width + x, y * width + x + SCALE);
        }
      }
    }
  });
  return { width, height, pixels };
}

/** One row of palette indexes in PGS's run-length code, ending with its end-of-line mark. */
export function pgsRunLength(row: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < row.length; ) {
    const colour = row[i]!;
    let run = 1;
    while (i + run < row.length && row[i + run] === colour && run < 0x3fff) run++;
    if (colour === 0) {
      if (run < 64) out.push(0, run);
      else out.push(0, 0x40 | (run >> 8), run & 0xff);
    } else if (run < 3) {
      for (let k = 0; k < run; k++) out.push(colour);
    } else if (run < 64) {
      out.push(0, 0x80 | run, colour);
    } else {
      out.push(0, 0xc0 | (run >> 8), run & 0xff, colour);
    }
    i += run;
  }
  out.push(0, 0);
  return out;
}

function segment(type: number, ptsSecs: number, body: number[]): Buffer {
  const head = Buffer.alloc(13);
  head.write('PG', 0, 'latin1');
  head.writeUInt32BE(Math.round(ptsSecs * 90_000) >>> 0, 2);
  head.writeUInt32BE(0, 6);
  head.writeUInt8(type, 10);
  head.writeUInt16BE(body.length, 11);
  return Buffer.concat([head, Buffer.from(body)]);
}

const u16 = (n: number): number[] => [(n >> 8) & 0xff, n & 0xff];

interface Plane {
  width: number;
  height: number;
}

/**
 * A display set at `at` seconds in the window `place` (x, y, width, height on the plane): `bitmap`
 * there, or (null) a clear of it.
 */
function displaySet(plane: Plane, at: number, composition: number, place: readonly number[], bitmap: PgsBitmap | null): Buffer[] {
  const shown = bitmap !== null;
  const pcs = [...u16(plane.width), ...u16(plane.height), 0x10, ...u16(composition & 0xffff), shown ? 0x80 : 0x00, 0x00, 0x00, shown ? 1 : 0];
  if (shown) pcs.push(...u16(0), 0x00, 0x00, ...u16(place[0]!), ...u16(place[1]!));
  const out = [segment(PCS, at, pcs), segment(WDS, at, [1, 0, ...place.flatMap(u16)])];
  if (bitmap !== null) {
    out.push(segment(PDS, at, [0, 0, ...PALETTE.flatMap((entry) => [...entry])]));
    const code: number[] = [];
    for (let y = 0; y < bitmap.height; y++) code.push(...pgsRunLength(bitmap.pixels.subarray(y * bitmap.width, (y + 1) * bitmap.width)));
    const length = 4 + code.length;
    out.push(segment(ODS, at, [...u16(0), 0, 0xc0, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff, ...u16(bitmap.width), ...u16(bitmap.height), ...code]));
  }
  out.push(segment(END, at, []));
  return out;
}

/** "mm:ss" of a cue's start. */
export const cueClock = (start: number): string => `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`;

/**
 * The film's `.sup`: for a plane of the video's size, a cue every 5 s from 0 lasting 4 s (the last
 * one ends with the film), at the bottom in the middle as a disc's would be.
 */
export function pgsSup(plane: Plane, durationSecs: number): Buffer {
  const sets: Buffer[] = [];
  let composition = 0;
  for (let start = 0; start < durationSecs; start += 5) {
    const bitmap = pgsBitmap(cueClock(start));
    const x = Math.max(0, Math.floor((plane.width - bitmap.width) / 2));
    const y = Math.max(0, plane.height - bitmap.height - Math.round(plane.height / 20));
    const place = [x, y, bitmap.width, bitmap.height];
    sets.push(...displaySet(plane, start, composition++, place, bitmap));
    sets.push(...displaySet(plane, Math.min(start + 4, durationSecs), composition++, place, null));
  }
  return Buffer.concat(sets);
}
