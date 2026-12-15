/**
 * The group a server's per-address limits count an address under: the relay's (ADR-017, RELAY step
 * 77e, from Cloudflare's `cf-connecting-ip`) and the website's (step 98d1, `callerKey` in http.ts):
 *
 * - an IPv4 address, as it came;
 * - an IPv6 address, by its /64 (`2001:db8:77:1::/64`): a device sets the last 64 bits itself and
 *   may change them at will, so counting whole addresses would give each IPv6 client as many
 *   limits as it likes. Cloudflare's own tools draw the line there too (its IP Lists stop at /64);
 * - an IPv4-mapped IPv6 address (`::ffff:203.0.113.9`), as its IPv4 address;
 * - no address, `unknown`; text that is no address (only a local client can send it), as it came.
 *
 * The group is only the counter's: nothing keeps or logs it. No import, and not in the index
 * (`@lablo/protocol/address`).
 */

export const UNKNOWN_ADDRESS = 'unknown';

const HEXTET = /^[0-9a-f]{1,4}$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** A dotted IPv4 address as two hextets, or null. */
function ipv4Hextets(text: string): string[] | null {
  const match = IPV4.exec(text);
  if (match === null) return null;
  const bytes = match.slice(1).map(Number);
  if (bytes.some((byte) => byte > 255)) return null;
  return [((bytes[0]! << 8) | bytes[1]!).toString(16), ((bytes[2]! << 8) | bytes[3]!).toString(16)];
}

/** An IPv6 address's eight groups, or null when the text isn't one. */
function hextets(text: string): number[] | null {
  const halves = text.toLowerCase().split('::');
  if (halves.length > 2) return null;
  const compressed = halves.length === 2;
  /** One side of the `::`; only the address's last group may be a dotted IPv4 address. */
  const groupsOf = (part: string, last: boolean): string[] | null => {
    if (part === '') return [];
    const groups = part.split(':');
    const v4 = last ? ipv4Hextets(groups[groups.length - 1]!) : null;
    if (v4 !== null) groups.splice(groups.length - 1, 1, ...v4);
    return groups.every((group) => HEXTET.test(group)) ? groups : null;
  };
  const head = groupsOf(halves[0]!, !compressed);
  const tail = compressed ? groupsOf(halves[1]!, true) : [];
  if (head === null || tail === null) return null;
  const missing = 8 - head.length - tail.length;
  if (compressed ? missing < 1 : missing !== 0) return null;
  const zeros = Array.from({ length: compressed ? missing : 0 }, () => '0');
  return [...head, ...zeros, ...tail].map((group) => parseInt(group, 16));
}

export function addressGroup(address: string | null): string {
  if (address === null || address === '') return UNKNOWN_ADDRESS;
  const groups = hextets(address);
  // IPv4 (two groups at most, never eight), or text that is no address: as it came.
  if (groups === null) return address;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff].join('.');
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`;
}
