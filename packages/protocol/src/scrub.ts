/**
 * The URL and credential scrubber (architecture.md §3.4; RELAY step 33a): the free text that
 * telemetry carries (a crash's message and stack) goes through it on the TV, with the user's own
 * logins, links and hosts, and again on the server, without them.
 *
 * Telemetry never collects URLs, hosts, logins or IP addresses. The scrubber over-redacts rather
 * than under-redacts: a stack that reads `[host]` where `item.tv` was is still worth having; a
 * panel's host that leaks breaks the promise. A channel or programme name has no shape to find:
 * the app's own errors never put one in their message (step 33c).
 *
 * The rules, in order (each sees the text the ones before it left):
 * 1. URLs (`scheme://` up to the next space, quote or bracket) become `[url]`, except the app's
 *    own script frames: a `file://` URL keeps only its file's name and position (`main.js:1:2345`),
 *    and a Blob worker's (`blob:file:///<uuid>:1:2`, `blob:null/<uuid>:1:2`) reads `worker:1:2`.
 * 2. The `known` strings (the TV's own logins, links and hosts), exactly, longest first. Those
 *    shorter than `KNOWN_MIN_CHARS` are skipped: a 3-character password would take every match of
 *    it with it, and the rules below still catch it inside a URL or a pair.
 * 3. Credential pairs (`password=…` and the like, and their JSON form `"password":"…"`) keep the
 *    key and read `[x]`.
 * 4. An Xtream path without its URL (`/live/<user>/<password>/…`) loses its two login segments.
 * 5. `x@y` becomes `[email]`.
 * 6. IPv4 addresses (with a port), then IPv6 ones (the full form, or any with `::`), become `[ip]`.
 * 7. Dotted names whose last label counts as a top-level domain (`isTld`: the common generic ones,
 *    and every two-letter label but `js`, a superset of the country codes) and with a letter before
 *    it become `[host]`.
 *
 * Then the text is cut to `SCRUB_MAX_CHARS`. A longer input is cut to `SCRUB_INPUT_MAX_CHARS`
 * first, with the token at the cut dropped, so a cut never leaves part of a login behind.
 *
 * Each rule reads the text once (step 98d1): the URLs, the emails, the IPv6 addresses and the hosts
 * find their mark first (`://`, `@`, the run itself), so the work grows with the text's length.
 *
 * Schema-free and import-free (the `@lablo/protocol/scrub` entry point): the TV's workers import
 * it without zod. No regex feature an older phone's browser lacks (no lookbehind, named groups or
 * `s` flag), and no `new RegExp`.
 */

/** The longest text the scrubber gives: the `crash` event's `stack` (telemetry.ts). */
export const SCRUB_MAX_CHARS = 4000;

/** The longest text it reads; past it the rest is dropped before any rule runs. */
export const SCRUB_INPUT_MAX_CHARS = 16000;

/** A known string shorter than this is not looked for. */
export const KNOWN_MIN_CHARS = 4;

/** The common generic top-level domains; every two-letter label but `js` counts as well (`isTld`). */
export const TLDS: readonly string[] = [
  'com', 'net', 'org', 'info', 'biz', 'xyz', 'top', 'online', 'site', 'live', 'stream', 'club', 'pro', 'app', 'dev',
  'cloud', 'tech', 'store', 'shop', 'link', 'click', 'space', 'website', 'host', 'icu', 'vip', 'fun', 'one', 'work',
  'world', 'today', 'life', 'media', 'network', 'digital', 'global', 'plus', 'best', 'cam', 'lol', 'buzz', 'monster',
  'rest', 'sbs', 'cyou', 'cfd', 'quest', 'bond', 'win', 'mobi', 'name', 'asia', 'tel', 'travel', 'edu', 'gov', 'mil',
  'int', 'arpa', 'local', 'lan', 'home', 'internal', 'video', 'movie', 'watch', 'film', 'show', 'news', 'tube', 'box',
  'zone', 'center', 'systems', 'services', 'solutions', 'company', 'group', 'email', 'rocks', 'ninja', 'guru', 'studio',
  'cool', 'city', 'land', 'run', 'tools', 'support', 'football', 'sport', 'games', 'onion',
];

const TLD_SET: { [tld: string]: true } = {};
for (let i = 0; i < TLDS.length; i++) TLD_SET[TLDS[i]!] = true;

/** Whether a dotted name's last label counts as a top-level domain. */
export function isTld(label: string): boolean {
  const lower = label.toLowerCase();
  if (lower.length === 2) return lower !== 'js';
  return TLD_SET[lower] === true;
}

const SCHEME_CHAR = /[A-Za-z0-9+.-]/;
const URL_END = /[\s"'`<>()[\]{}]/g;
const BLOB_NULL = /blob:null\/[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;
const FRAME_FILE = /^[A-Za-z0-9_.-]{1,80}(:\d{1,9}){0,2}$/;
const UUID_FRAME = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}((:\d{1,9}){0,2})$/;
// A value already scrubbed (`[x]`) is taken whole: `]` ends a value, so `[x` alone would leave a `]` at each pass.
const PAIR_PATTERN =
  /\b(user|username|uname|login|pass|passwd|password|pwd|token|auth|apikey|api_key|key|secret|session|sessionid|sid|sig|signature)=(?:\[x\]|[^&\s"'`<>,;)\]}]*)/gi;
const JSON_PAIR_PATTERN =
  /("(?:user|username|uname|login|pass|passwd|password|pwd|token|auth|apikey|api_key|key|secret|session|sessionid|sid|sig|signature)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi;
const XTREAM_PATH = /\/(live|movie|series|timeshift)\/[^/\s"'`<>]+\/[^/\s"'`<>]+\//gi;
const EMAIL_NAME_CHAR = /[A-Za-z0-9._%+-]/;
const EMAIL_HOST = /[A-Za-z0-9.-]*/g;
const EMAIL_HOST_START = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*/;
const IPV4_PATTERN = /\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?/g;
const IPV6_PATTERN = /\[?(([0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|[0-9A-Fa-f:]*::[0-9A-Fa-f:]*)(%[A-Za-z0-9]+)?\]?(:\d{1,5})?/g;
/** The full form alone, for a run without `::`. */
const IPV6_FULL = /\[?([0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}(%[A-Za-z0-9]+)?\]?(:\d{1,5})?/g;
/** A run an IPv6 address can be in, and what may follow the address there. */
const HEX_RUN = /[0-9A-Fa-f:]+/g;
const IPV6_END = /^(%[A-Za-z0-9]+)?\]?(:\d{1,5})?/;
const DOTTED_RUN = /[A-Za-z0-9.-]+/g;
const LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const TOP_LABEL = /^[A-Za-z]{2,24}$/;
const ALNUM = /[A-Za-z0-9]/;
const LETTER = /[A-Za-z]/;
const SPACE = /\s/;

/** The text up to its last space. */
function withoutLastToken(text: string): string {
  let end = text.length;
  while (end > 0 && !SPACE.test(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}

/** A URL as the scrubber gives it back: the app's own script frame cut to its file, else `[url]`. */
function scrubUrl(url: string): string {
  const bare = url.slice(0, 5) === 'blob:' ? url.slice(5) : url;
  if (bare.slice(0, 7) !== 'file://') return '[url]';
  const last = bare.slice(bare.lastIndexOf('/') + 1);
  const uuid = UUID_FRAME.exec(last);
  if (uuid !== null) return 'worker' + uuid[1]!;
  return FRAME_FILE.exec(last) !== null ? last : '[url]';
}

/** The known strings worth looking for, longest first (an insertion sort: a handful of them). */
function knownOrder(known: readonly string[]): string[] {
  const kept: string[] = [];
  for (let i = 0; i < known.length; i++) {
    const s = known[i];
    if (typeof s !== 'string' || s.length < KNOWN_MIN_CHARS) continue;
    let at = kept.length;
    while (at > 0 && kept[at - 1]!.length < s.length) at--;
    kept.splice(at, 0, s);
  }
  return kept;
}

/** The text with each URL given to `scrubUrl`: from each `://`, back to its scheme's first letter and on to its end. */
function scrubUrls(text: string): string {
  let out = '';
  let from = 0;
  for (let mark = text.indexOf('://'); mark >= 0; mark = text.indexOf('://', mark + 3)) {
    let at = mark;
    while (at > from && SCHEME_CHAR.test(text.charAt(at - 1))) at--;
    while (at < mark && !LETTER.test(text.charAt(at))) at++;
    if (at === mark) continue;
    if (at - 5 >= from && text.slice(at - 5, at) === 'blob:') at -= 5;
    URL_END.lastIndex = mark + 3;
    const stop = URL_END.exec(text);
    const end = stop === null ? text.length : stop.index;
    out += text.slice(from, at) + scrubUrl(text.slice(at, end));
    from = end;
    mark = end - 3;
  }
  return out + text.slice(from);
}

/** The text with each `name@host` as `[email]`: from each `@`, back over the name and on over the host. */
function scrubEmails(text: string): string {
  let out = '';
  let from = 0;
  for (let mark = text.indexOf('@'); mark >= 0; mark = text.indexOf('@', mark + 1)) {
    let at = mark;
    while (at > from && EMAIL_NAME_CHAR.test(text.charAt(at - 1))) at--;
    EMAIL_HOST.lastIndex = mark + 1;
    const host = EMAIL_HOST_START.exec(EMAIL_HOST.exec(text)![0]);
    if (at === mark || host === null) continue;
    out += text.slice(from, at) + '[email]';
    from = mark + 1 + host[0].length;
  }
  return out + text.slice(from);
}

/** The text with each IPv6 address as `[ip]`: only in a run with a `::` or the full form's seven colons. */
function scrubIpv6(text: string): string {
  let out = '';
  let from = 0;
  HEX_RUN.lastIndex = 0;
  for (let found = HEX_RUN.exec(text); found !== null; found = HEX_RUN.exec(text)) {
    const run = found[0];
    const short = run.indexOf('::') >= 0;
    if (!short && run.split(':').length < 8) continue;
    const at = found.index > from && text.charAt(found.index - 1) === '[' ? found.index - 1 : found.index;
    const end = found.index + run.length;
    const part = text.slice(at, end) + IPV6_END.exec(text.slice(end))![0];
    const pattern = short ? IPV6_PATTERN : IPV6_FULL;
    pattern.lastIndex = 0;
    let read = end;
    for (let match = pattern.exec(part); match !== null; match = pattern.exec(part)) {
      out += text.slice(from, at + match.index) + '[ip]';
      from = at + pattern.lastIndex;
      read = Math.max(end, from);
    }
    HEX_RUN.lastIndex = read;
  }
  return out + text.slice(from);
}

/**
 * A run of letters, digits, hyphens and dots with its hosts as `[host]`: each chain of labels up to
 * the last one that could be a top-level domain (`TOP_LABEL`), when that one is (`isTld`) and a
 * letter comes before it. One pass: a chain without such a label has no host from any start in it.
 */
function scrubDotted(run: string): string {
  if (run.indexOf('.') < 0) return run;
  const labels = run.split('.');
  let out = '';
  let first = 0;
  while (first < labels.length) {
    const label = labels[first]!;
    // A chain may start inside its first label: at the first letter or digit of its last 63 characters.
    let start = Math.max(0, label.length - 63);
    while (start < label.length && !ALNUM.test(label.charAt(start))) start++;
    let top = -1;
    let next = first + 1;
    if (start < label.length && ALNUM.test(label.charAt(label.length - 1))) {
      for (; next < labels.length && LABEL.test(labels[next]!); next++) if (TOP_LABEL.test(labels[next]!)) top = next;
    }
    const end = top < 0 ? next : top + 1;
    const chain = labels.slice(first, end).join('.');
    const host = top >= 0 && isTld(labels[top]!) && LETTER.test(chain.slice(start, chain.length - labels[top]!.length));
    out += (first === 0 ? '' : '.') + (host ? chain.slice(0, start) + '[host]' : chain);
    first = end;
  }
  return out;
}

/** The text with URLs, logins, addresses and hosts taken out (the rules above). */
export function scrubText(text: string, known: readonly string[] = []): string {
  let out = String(text);
  if (out.length > SCRUB_INPUT_MAX_CHARS) out = withoutLastToken(out.slice(0, SCRUB_INPUT_MAX_CHARS));
  out = scrubUrls(out).replace(BLOB_NULL, 'worker');
  const order = knownOrder(known);
  for (let i = 0; i < order.length; i++) out = out.split(order[i]!).join('[login]');
  out = out
    .replace(PAIR_PATTERN, '$1=[x]')
    .replace(JSON_PAIR_PATTERN, '$1"[x]"')
    .replace(XTREAM_PATH, '/$1/[x]/[x]/');
  out = scrubIpv6(scrubEmails(out).replace(IPV4_PATTERN, '[ip]')).replace(DOTTED_RUN, scrubDotted);
  return out.length > SCRUB_MAX_CHARS ? out.slice(0, SCRUB_MAX_CHARS) : out;
}
