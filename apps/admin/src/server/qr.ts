/**
 * The setup page's QR code (RELAY step 94a3): the authenticator app's `otpauth://` link drawn as
 * one SVG path, made on the server so the browser gets only the path. `uqr` (pure JS, no
 * dependencies; the oracle `@lablo/core`'s own encoder is tested against) encodes it, because the
 * admin boundary refuses `@lablo/core`, the TV side.
 */
import { encode } from 'uqr';

/** Light modules around the code, which a reader needs to find it (the QR standard's quiet zone). */
export const QUIET_ZONE = 4;

export interface QrPicture {
  /** The SVG's viewBox side in modules, the quiet zone included. */
  readonly side: number;
  /** The dark modules: one `M x y h n v1 h-n z` rectangle per run of them in a row. */
  readonly path: string;
}

/** `text` as a QR code at level M (or higher where it fits the same size), for an `<svg viewBox="0 0 side side">`. */
export function qrPicture(text: string): QrPicture {
  const qr = encode(text, { ecc: 'M', border: 0 });
  let path = '';
  qr.data.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x++;
      const run = x - start;
      path += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
    }
  });
  return { side: qr.size + 2 * QUIET_ZONE, path };
}
