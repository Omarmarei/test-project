import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { QUIET_ZONE, qrPicture } from '../src/server/qr';
import { otpauthUri } from '../src/server/totp';

/** Draws the picture's path the way a browser would, 4 pixels a module, white elsewhere. */
function pixels(side: number, path: string): { data: Uint8ClampedArray; width: number } {
  const scale = 4;
  const width = side * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
  // Every command of the path is a run; nothing else is drawn.
  expect(runs.map((r) => r[0]).join('')).toBe(path);
  for (const [, xs, ys, ns, back] of runs) {
    const x0 = Number(xs);
    const y = Number(ys);
    const n = Number(ns);
    expect(Number(back)).toBe(n);
    for (let x = x0; x < x0 + n; x++) {
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const at = ((y * scale + dy) * width + x * scale + dx) * 4;
          data[at] = data[at + 1] = data[at + 2] = 0;
        }
      }
    }
  }
  return { data, width };
}

describe('qrPicture (the setup page’s QR code, RELAY step 94a3)', () => {
  it('an independent decoder reads the authenticator link back from the path', () => {
    const uri = otpauthUri(Uint8Array.from({ length: 20 }, (_, i) => i * 13), 'joudy.lablo.net');
    const picture = qrPicture(uri);
    const { data, width } = pixels(picture.side, picture.path);
    expect(jsQR(data, width, width, { inversionAttempts: 'dontInvert' })?.data).toBe(uri);
  });

  it('leaves the quiet zone light on every side', () => {
    const picture = qrPicture('otpauth://totp/x');
    const runs = [...picture.path.matchAll(/M(\d+) (\d+)h(\d+)/g)].map(([, x, y, n]) => ({ x: Number(x), y: Number(y), n: Number(n) }));
    expect(runs.length).toBeGreaterThan(0);
    expect(Math.min(...runs.map((r) => r.x))).toBe(QUIET_ZONE);
    expect(Math.min(...runs.map((r) => r.y))).toBe(QUIET_ZONE);
    expect(Math.max(...runs.map((r) => r.x + r.n))).toBe(picture.side - QUIET_ZONE);
    expect(Math.max(...runs.map((r) => r.y + 1))).toBe(picture.side - QUIET_ZONE);
  });
});
