/**
 * The Android emulator's DNS guard (RELAY step 100c, PLAN-3 100c): keeps an emulator off
 * production, as `NO_PRODUCTION_FLAGS` keeps a test Chromium off it (step 95h). On Android that
 * switch can't help: the shell's native network route (HttpURLConnection, OkHttp in 101d) and the
 * WebView both ask the system's resolver. So the emulator starts with `-dns-server 127.0.0.1`
 * and this UDP server answers it: `lablo.net` and every name under it get NXDOMAIN, every other
 * name goes to the upstream resolver and its answer comes back unchanged. A packet it can't read
 * gets no answer, so it can't carry a production name past the guard. It listens on UDP only:
 * a lookup over TCP finds nothing there and fails, so the guard fails closed.
 *
 * `tools/engines/android-dns.ts` serves it and checks an emulator through it.
 */
import { createSocket, type RemoteInfo, type Socket } from 'node:dgram';
import { PRODUCTION_API_BASE, PRODUCTION_DOMAIN, PRODUCTION_RELAY_BASE } from '../../../tv-defines.config';

/** Bytes in a DNS header (RFC 1035 §4.1.1). */
const HEADER = 12;
/** RCODE 3, "name error": the name does not exist. */
const NXDOMAIN = 3;
/** How long a forwarded question waits for the upstream's answer. */
const UPSTREAM_TIMEOUT_MS = 5_000;

/** `lablo.net` or a name under it, in any case, with or without the root's dot. */
export function isProductionName(name: string): boolean {
  const lower = name.toLowerCase().replace(/\.$/, '');
  return lower === PRODUCTION_DOMAIN || lower.endsWith(`.${PRODUCTION_DOMAIN}`);
}

/**
 * The names an emulator check asks for: the domain, the API's and the relay's hosts, and a
 * made-up name under the domain (a guard that listed known hosts would let it through).
 */
export function productionNames(): string[] {
  const names = new Set([PRODUCTION_DOMAIN, `android-check.${PRODUCTION_DOMAIN}`]);
  for (const base of [PRODUCTION_API_BASE, PRODUCTION_RELAY_BASE]) {
    if (base !== null) names.add(new URL(base).hostname);
  }
  return [...names];
}

/** What a device's `ping -c 1 <name>` said about the name. */
export type Lookup =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'resolved'; readonly address: string }
  | { readonly kind: 'unclear'; readonly output: string };

export function readPing(output: string): Lookup {
  const resolved = /^PING \S+ \(([0-9a-f.:]+)\)/im.exec(output);
  if (resolved?.[1] !== undefined) return { kind: 'resolved', address: resolved[1] };
  if (/unknown host/i.test(output)) return { kind: 'unknown' };
  return { kind: 'unclear', output: output.trim().slice(0, 200) };
}

export interface Question {
  /** The name asked, labels joined by dots, as sent (no case change). */
  readonly name: string;
  /** Where the question section ends: the header and the question are `query.subarray(0, end)`. */
  readonly end: number;
}

/**
 * The single question of a standard query, or null for anything else: a response, another
 * opcode, not exactly one question, a compressed or cut-off name, or a missing type and class.
 */
export function readQuestion(query: Uint8Array): Question | null {
  if (query.length < HEADER) return null;
  const flags = query[2] ?? 0;
  const isResponse = (flags & 0x80) !== 0;
  const opcode = (flags >> 3) & 0x0f;
  const questions = ((query[4] ?? 0) << 8) | (query[5] ?? 0);
  if (isResponse || opcode !== 0 || questions !== 1) return null;
  const labels: string[] = [];
  let at = HEADER;
  for (;;) {
    const length = query[at];
    if (length === undefined) return null;
    at += 1;
    if (length === 0) break;
    // 0xC0: a compression pointer, which a query has no use for; 0x40 and 0x80 are reserved.
    if ((length & 0xc0) !== 0 || at + length > query.length) return null;
    labels.push(String.fromCharCode(...query.subarray(at, at + length)));
    at += length;
  }
  const end = at + 4;
  if (end > query.length || labels.length === 0) return null;
  return { name: labels.join('.'), end };
}

/** The NXDOMAIN answer to `query`: its id, opcode and RD bit, the question echoed, no records. */
export function nxdomainFor(query: Uint8Array, question: Question): Uint8Array {
  const answer = new Uint8Array(question.end);
  answer.set(query.subarray(0, question.end));
  // QR = 1, the opcode and RD kept, AA and TC clear; RA = 1, Z = 0, RCODE = NXDOMAIN.
  answer[2] = 0x80 | ((query[2] ?? 0) & 0x79);
  answer[3] = 0x80 | NXDOMAIN;
  // One question, and no answer, authority or additional record (the query's EDNS record goes).
  answer.set([0, 1, 0, 0, 0, 0, 0, 0], 4);
  return answer;
}

export interface Endpoint {
  readonly host: string;
  readonly port: number;
}

export interface DnsGuardOptions {
  /** Where the guard listens: `127.0.0.1:53` for an emulator (`-dns-server` takes no port). */
  readonly listen: Endpoint;
  /** The resolver that answers every other name. */
  readonly upstream: Endpoint;
  /** Told each name the guard refused, and each one it passed on. */
  readonly onQuestion?: (name: string, verdict: 'blocked' | 'forwarded') => void;
}

export interface DnsGuard {
  /** The port it listens on (the one asked for, or the one the system gave for port 0). */
  readonly port: number;
  /** Questions answered NXDOMAIN, passed upstream, and dropped as unreadable. */
  readonly counts: { blocked: number; forwarded: number; dropped: number };
  close(): Promise<void>;
}

/** Starts the guard; it answers until `close()`. */
export async function startDnsGuard(options: DnsGuardOptions): Promise<DnsGuard> {
  const counts = { blocked: 0, forwarded: 0, dropped: 0 };
  /** Each forwarded question's own socket, with the timer that gives up on it. */
  const pending = new Map<Socket, ReturnType<typeof setTimeout>>();
  const server = createSocket('udp4');
  const finish = (upstream: Socket): void => {
    const timer = pending.get(upstream);
    if (timer === undefined) return;
    clearTimeout(timer);
    pending.delete(upstream);
    upstream.close();
  };

  const forward = (query: Buffer, client: RemoteInfo): void => {
    const upstream = createSocket('udp4');
    const done = (): void => finish(upstream);
    pending.set(upstream, setTimeout(done, UPSTREAM_TIMEOUT_MS));
    upstream.on('error', done);
    upstream.on('message', (answer) => {
      server.send(answer, client.port, client.address);
      done();
    });
    upstream.send(query, options.upstream.port, options.upstream.host);
  };

  server.on('message', (query, client) => {
    const question = readQuestion(query);
    if (question === null) {
      counts.dropped += 1;
      return;
    }
    if (isProductionName(question.name)) {
      counts.blocked += 1;
      options.onQuestion?.(question.name, 'blocked');
      server.send(nxdomainFor(query, question), client.port, client.address);
      return;
    }
    counts.forwarded += 1;
    options.onQuestion?.(question.name, 'forwarded');
    forward(query, client);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.bind(options.listen.port, options.listen.host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    port: server.address().port,
    counts,
    close: () =>
      new Promise<void>((resolve) => {
        for (const upstream of [...pending.keys()]) finish(upstream);
        server.close(() => resolve());
      }),
  };
}
