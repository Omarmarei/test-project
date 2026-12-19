import { describe, expect, it } from 'vitest';
import { PGS_BOX, PGS_CLEAR, PGS_TEXT, cueClock, pgsBitmap, pgsRunLength, pgsSup } from '../src/pgs';

/** PGS's run-length code back to palette indexes, one row per end-of-line mark. */
function decodeRuns(code: number[] | Uint8Array): number[][] {
  const rows: number[][] = [];
  let row: number[] = [];
  for (let i = 0; i < code.length; ) {
    const first = code[i++]!;
    if (first !== 0) {
      row.push(first);
      continue;
    }
    const flags = code[i++]!;
    if (flags === 0) {
      rows.push(row);
      row = [];
      continue;
    }
    const run = (flags & 0x40) === 0 ? flags & 0x3f : ((flags & 0x3f) << 8) | code[i++]!;
    const colour = (flags & 0x80) === 0 ? 0 : code[i++]!;
    for (let k = 0; k < run; k++) row.push(colour);
  }
  expect(row).toEqual([]);
  return rows;
}

interface Segment {
  pts: number;
  type: number;
  body: Buffer;
}

/** A `.sup` file's segments. */
function segments(sup: Buffer): Segment[] {
  const out: Segment[] = [];
  for (let o = 0; o < sup.length; ) {
    expect(sup.toString('latin1', o, o + 2)).toBe('PG');
    const size = sup.readUInt16BE(o + 11);
    out.push({ pts: sup.readUInt32BE(o + 2) / 90_000, type: sup.readUInt8(o + 10), body: sup.subarray(o + 13, o + 13 + size) });
    o += 13 + size;
  }
  return out;
}

describe('the mock films’ picture subtitles (PGS, RELAY step 101f part 2)', () => {
  it('codes runs of every length and colour back to the same row', () => {
    const rows: number[][] = [
      [0],
      [1, 2, 1],
      [2, 2],
      [1, 1, 1],
      Array(63).fill(0),
      Array(64).fill(0),
      Array(300).fill(2),
      [...Array(70).fill(1), 0, ...Array(5).fill(0), 2, ...Array(1000).fill(0)],
    ];
    // A pseudo-random row with runs of all sizes (no Math.random: the same row on every run).
    let seed = 7;
    const random: number[] = [];
    while (random.length < 5000) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const run = 1 + (seed % (seed % 3 === 0 ? 400 : 5));
      for (let k = 0; k < run; k++) random.push(seed % 3);
    }
    rows.push(random);
    for (const row of rows) expect(decodeRuns(pgsRunLength(Uint8Array.from(row)))).toEqual([row]);
  });

  it('draws the time in a 5 × 7 font, yellow on a dark box', () => {
    const bitmap = pgsBitmap('00:05');
    // 5 glyphs of 20 px with 4 px between them, and 8 px of box all round.
    expect([bitmap.width, bitmap.height]).toEqual([132, 44]);
    expect(bitmap.pixels.length).toBe(132 * 44);
    const at = (x: number, y: number): number => bitmap.pixels[y * bitmap.width + x]!;
    expect(at(0, 0)).toBe(PGS_BOX);
    // The first "0"'s top row is 01110: its second column is text, its first is box.
    expect(at(8, 8)).toBe(PGS_BOX);
    expect(at(8 + 4, 8)).toBe(PGS_TEXT);
    // The colon's middle row is empty, its second row is text.
    expect(at(8 + 2 * 24 + 4, 8 + 3 * 4)).toBe(PGS_BOX);
    expect(at(8 + 2 * 24 + 4, 8 + 1 * 4)).toBe(PGS_TEXT);
    expect(bitmap.pixels.includes(PGS_CLEAR)).toBe(false);
    expect(() => pgsBitmap('0a')).toThrow(/no glyph/);
  });

  it('shows a cue every 5 s for 4 s, at the bottom in the middle of the plane, and clears it', () => {
    const plane = { width: 640, height: 360 };
    const all = segments(pgsSup(plane, 12));
    // Display sets end with END (0x80); a shown one has PCS, WDS, PDS, ODS, a clear PCS and WDS.
    const sets: Segment[][] = [];
    let set: Segment[] = [];
    for (const s of all) {
      set.push(s);
      if (s.type === 0x80) {
        sets.push(set);
        set = [];
      }
    }
    expect(set).toEqual([]);
    expect(sets.map((d) => d.map((s) => s.type.toString(16)).join(' '))).toEqual(['16 17 14 15 80', '16 17 80', '16 17 14 15 80', '16 17 80', '16 17 14 15 80', '16 17 80']);
    expect(sets.map((d) => d[0]!.pts)).toEqual([0, 4, 5, 9, 10, 12]);
    for (const d of sets) expect(new Set(d.map((s) => s.pts)).size).toBe(1);
    // The second cue: "00:05".
    const [pcs, wds, pds, ods] = sets[2]!;
    expect([pcs!.body.readUInt16BE(0), pcs!.body.readUInt16BE(2)]).toEqual([640, 360]);
    expect(pcs!.body.readUInt8(10)).toBe(1); // one object
    const bitmap = pgsBitmap(cueClock(5));
    const x = pcs!.body.readUInt16BE(15);
    const y = pcs!.body.readUInt16BE(17);
    expect([x, y]).toEqual([(640 - 132) / 2, 360 - 44 - 18]);
    expect([wds!.body.readUInt16BE(2), wds!.body.readUInt16BE(4), wds!.body.readUInt16BE(6), wds!.body.readUInt16BE(8)]).toEqual([x, y, 132, 44]);
    // The palette: 2 bytes, then 5 per entry; the clear colour is see-through.
    expect(pds!.body.length % 5).toBe(2);
    expect(pds!.body.readUInt8(2 + 4)).toBe(0);
    // The object: first and last part, its length, its size, then the rows.
    expect(ods!.body.readUInt8(3)).toBe(0xc0);
    const length = (ods!.body.readUInt8(4) << 16) | ods!.body.readUInt16BE(5);
    expect(length).toBe(ods!.body.length - 7);
    expect([ods!.body.readUInt16BE(7), ods!.body.readUInt16BE(9)]).toEqual([132, 44]);
    const rows = decodeRuns(ods!.body.subarray(11));
    expect(rows).toHaveLength(44);
    expect(rows.flat()).toEqual(Array.from(bitmap.pixels));
    // A clear has no object, in the same window.
    const clear = sets[3]!;
    expect(clear[0]!.body.readUInt8(10)).toBe(0);
    expect(clear[1]!.body.subarray(2)).toEqual(wds!.body.subarray(2));
    // Composition numbers count up.
    expect(sets.map((d) => d[0]!.body.readUInt16BE(5))).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
