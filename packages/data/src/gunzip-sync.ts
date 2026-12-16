/**
 * A whole gzip text opened at once, never past a size known before anything is unpacked: a backup's
 * and a synced section's plaintext (RELAY steps 32c1 and 98f1).
 */
import { gunzipSync } from 'fflate';

/**
 * The text in `bytes`, or `null` when it isn't gzip, isn't UTF-8 or unpacks past `maxBytes`. The
 * gzip's trailer says how far it unpacks, and fflate sizes its output by it: never more than the cap.
 */
export function gunzipText(bytes: Uint8Array, maxBytes: number): string | null {
  const n = bytes.length;
  // The trailer's last four bytes: the plain length, little-endian (mod 2^32). (Too short a stream
  // reads as a small length here, and fflate refuses it.)
  const size = (bytes[n - 4]! | (bytes[n - 3]! << 8) | (bytes[n - 2]! << 16) | (bytes[n - 1]! << 24)) >>> 0;
  if (size > maxBytes) return null;
  try {
    const plain = gunzipSync(bytes);
    return plain.length === size ? new TextDecoder('utf-8', { fatal: true }).decode(plain) : null;
  } catch {
    return null;
  }
}
