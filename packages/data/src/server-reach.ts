/**
 * What a failed licence check says of this TV's connection: the TV has no internet, or the internet
 * works and our server doesn't. A licence past its 60 days without our server locks only in the
 * first case (./licence-state.ts), so anything not known counts for the licence.
 *
 * - **`reachOf`** reads the check's failure: an answer of any kind means the internet works.
 * - **`otherHost`** asks other servers when the check got no answer at all: the one with the signed
 *   config's speed test file and those of this TV's own sources, but not our own, none on the home
 *   network and none on the config's blocklist. It asks each for its root by `HEAD` (`askRoot`), so
 *   no login or link leaves the TV, and any HTTP answer will do. Only for a licence past its days,
 *   once for each check that failed.
 *
 * TV code (the licence worker's bundle): no `split`, array destructuring or object spread.
 */
import { NET_ROUTE, ROUTE_ERROR, providerUrl } from '@lablo/core';
import { cachedBlocklist } from './blocklist';
import type { FetchLike } from './bytes';
import { NetworkError } from './bytes';
import { CONFIG_KEY } from './config-constants';
import { getValue } from './idb';
import type { LicenceFailure } from './licence-service';
import type { ServerReach } from './licence-state';
import { STORE } from './schema';
import type { Clock } from './throttle';

/** The stored current profile's id (./profile.ts, `storedProfileDoc`). */
const CURRENT = 'current';

/** How long the other servers get to answer. */
export const OTHER_HOST_TIMEOUT_MS = 10_000;

/** The most servers asked at once. */
export const OTHER_HOSTS_MAX = 5;

/** Answers about what was asked (a code, a voucher, a purchase) or the TV's country, which only our server gives. */
const SAID: readonly LicenceFailure[] = ['conflict', 'unknown', 'used', 'country', 'expired', 'blocked', 'not-offered'];

/** Whether the check got no answer at all, so another server has to say whether the internet works. */
export function unanswered(failure: LicenceFailure | null): boolean {
  return failure === 'network' || failure === 'timeout';
}

/**
 * @param licence the check's failure (`null`: a token came).
 * @param other whether another server answered just now; `null`: none asked, or none to ask.
 */
export function reachOf(licence: LicenceFailure | null, other: boolean | null): ServerReach {
  if (licence === null || SAID.indexOf(licence) !== -1) return 'answered';
  // The TV's own storage failed: nothing was sent.
  if (licence === 'storage') return 'checking';
  if (!unanswered(licence)) return 'us-down';
  return other === null ? 'checking' : other ? 'us-down' : 'no-internet';
}

/** An http(s) link's parts, in lower case. */
interface LinkHost {
  readonly scheme: string;
  /** The host alone (`[…]` for an IPv6 address). */
  readonly name: string;
  /** The host with its port. */
  readonly host: string;
}

/** The http(s) link `url`'s host, or `null` for anything else. (`URL` would bring its polyfill into this worker.) */
function parse(url: unknown): LinkHost | null {
  const link = typeof url === 'string' ? /^\s*(https?):\/\/([^/?#\\\s]+)/i.exec(url) : null;
  if (link === null) return null;
  // (A login before the last `@` is left out.)
  const authority = link[2]!.slice(link[2]!.lastIndexOf('@') + 1).toLowerCase();
  const host = /^(\[[0-9a-f:.]+\]|[^:[\]]+)(?::\d{1,5})?$/.exec(authority);
  return host === null ? null : { scheme: link[1]!.toLowerCase(), name: host[1]!, host: authority };
}

/** Addresses of a home's or a carrier's inner network, and the TV itself. */
const PRIVATE = /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.|^\[(?:::1?\]|f[cde])|\.(?:local|lan|home|internal|arpa)$/i;

/** Whether `host` (a name or an address, no port) is on the internet: not a home network's address or name. */
export function isPublicHost(host: string): boolean {
  return !PRIVATE.test(host) && (host.indexOf('.') !== -1 || host.charAt(0) === '[');
}

/** `value[name]` when `value` is an object, else `undefined`. */
function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined;
}

/** The speed test file's link in the cached config record (as ./blocklist.ts reads it), or `undefined`. */
function speedLink(record: unknown): unknown {
  const doc = field(record, 'doc');
  try {
    return typeof doc === 'string' ? field(field(JSON.parse(doc), 'speedTest'), 'url') : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The roots (`scheme://host[:port]/`) of the servers to ask, each once: the speed test file's, then
 * the sources' in the profile's order. `base` is our own server's origin.
 */
export async function otherHosts(db: IDBDatabase, base: string): Promise<string[]> {
  const ours = parse(base);
  const config = await getValue<unknown>(db, STORE.kv, CONFIG_KEY);
  const blocklist = cachedBlocklist(config);
  const roots: string[] = [];
  const add = (link: unknown, signed: boolean): void => {
    const url = parse(link);
    if (url === null || (ours !== null && url.host === ours.host) || roots.length === OTHER_HOSTS_MAX) return;
    // (The signed config's own link needs no look: it is never a home's, but in a test.)
    if (!signed && (!isPublicHost(url.name) || blocklist.blocksUrl(link as string))) return;
    const root = url.scheme + '://' + url.host + '/';
    if (roots.indexOf(root) === -1) roots.push(root);
  };
  add(speedLink(config), true);
  // (The stored current document, read here: ./profile.ts would bring its upgrades into this worker.)
  const sources = field(field(await getValue<unknown>(db, STORE.profile, CURRENT), 'doc'), 'sources');
  if (Array.isArray(sources)) {
    for (let i = 0; i < sources.length; i++) {
      const source: unknown = sources[i];
      const account = field(source, 'account');
      const link = field(source, 'type') === 'xtream' ? (field(account, 'base') ?? field(source, 'base')) : (field(source, 'url') ?? field(source, 'origin'));
      add(link, false);
    }
  }
  return roots;
}

export interface OtherHostOptions {
  /** The TV's online flag: off means no internet, with no request. */
  readonly online: () => boolean;
  /** Asks a server for its root: resolves with any HTTP answer, rejects with none. */
  readonly ask: (root: string) => Promise<unknown>;
  readonly clock: Clock;
}

/** Whether a server other than ours answers within `OTHER_HOST_TIMEOUT_MS` (`null`: there is none to ask, or the TV's storage failed). */
export async function otherHost(db: IDBDatabase, base: string, options: OtherHostOptions): Promise<boolean | null> {
  if (!options.online()) return false;
  let roots: string[];
  try {
    roots = await otherHosts(db, base);
  } catch {
    return null;
  }
  if (roots.length === 0) return null;
  return new Promise<boolean>((resolve) => {
    let left = roots.length;
    const none = (): void => {
      left -= 1;
      if (left === 0) resolve(false);
    };
    for (let i = 0; i < roots.length; i++) options.ask(roots[i]!).then(() => resolve(true), none);
    void options.clock.sleep(OTHER_HOST_TIMEOUT_MS).then(() => resolve(false));
  });
}

/**
 * The licence worker's `ask`: the root by `HEAD`, its answer unread (`no-cors`: a server that names
 * no origins still answers). On Android it goes through the shell's route (step 101d), where a
 * server that never answered is the route's own failure (`X-Lablo-Error`), not an answer.
 */
export function askRoot(root: string, fetchFn: FetchLike = (url, init) => fetch(url, init)): Promise<unknown> {
  const asked = fetchFn(providerUrl(root), { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit' });
  // (On the TVs `NET_ROUTE` is '': the check leaves their bundles.)
  return NET_ROUTE === ''
    ? asked
    : asked.then((res) => {
        if (res.headers.get(ROUTE_ERROR) !== null) throw new NetworkError();
        return res;
      });
}
