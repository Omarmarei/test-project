/**
 * The TV app's content policy (RELAY step 99a): where its page may load scripts, styles, workers,
 * pictures and media from, as a `<meta http-equiv>` at the top of each build's index.html. What
 * the list doesn't name is refused (`default-src 'none'`).
 *
 * - **Scripts and styles:** the app's own files beside the page (`OWN_FILES`, so Samsung's
 *   `$WEBAPIS/webapis/webapis.js` too) and the boot-error script, by its hash. No other inline
 *   script, no `eval`, nothing from the network.
 * - **Workers:** Blob URLs only (the build inlines them). A Blob worker takes the page's policy, so
 *   `connect-src` covers the data workers' requests.
 * - **Pictures, guides and streams:** any http or https address, because users' providers are
 *   anywhere and many have no https. `data:` is a logo written into a playlist. `rtsp:` on the LG
 *   only: whether its player takes one is untested (PLAN.md, spike S4), and the policy must not be
 *   what decides it (AVPlay's streams never reach the policy). No `blob:`: the app plays by address
 *   (`Html5Engine`), never through `MediaSource`.
 * - **The relay:** its one WebSocket address. `http:` and `https:` don't cover `wss:`.
 * - **`object-src`:** AVPlay's picture is an `<object>` with no address, which is checked as the
 *   page's own: `'none'` on a Samsung would leave the player black.
 * - **Paymentwall's screens** (the LG's store, step 75b): only in a webOS build with a project key,
 *   which must name their script's and stylesheets' host and let the script `eval` its answers and
 *   write its own `style` and handler attributes.
 * - **Android** (step 101a, ADR-020): the page comes from the shell's own https address
 *   (`https://appassets.androidplatform.net/assets/`), so `'self'` alone names its files: no `file:`,
 *   no `<object>`, no `rtsp:`. The native route for providers (`/net/?u=`) is that same https
 *   origin. `http:` stays for the debug builds (the lab and the test copy), whose WebView allows
 *   mixed content so tests reach the mock provider and the local API; a store build's WebView keeps
 *   its default and never loads http from the page, whatever the policy says.
 *
 * The lab and the vectors page have none: neither ships.
 */
import { createHash } from 'node:crypto';
import type { TvPlatform } from './platform-files';

export interface PolicyOptions {
  /** The relay's http(s) origin (`tvDefines().relayBase`). */
  readonly relayBase: string;
  /** The LG sells through Paymentwall (`tvDefines().paymentwallKey` is set). */
  readonly paymentwall: boolean;
}

/**
 * The app's own files. `'self'` alone is a black screen on an LG: webOS gives each app an origin of
 * its own (`file://com.lablo.iptv-webos`), which isn't where its files are (`file:///media/…`), so
 * the TV refused main.js and app.css (RELAY step 99c, webOS 6). `file:` names them on any TV, and adds
 * nothing where `'self'` works: on a plain `file://` page it already means any `file:` address.
 */
const OWN_FILES = ["'self'", 'file:'];

/** Paymentwall's script, platform file and stylesheets (`PAYMENTWALL_ASSETS` in platform-webos). */
const PAYMENTWALL_HOST = 'https://api.paymentwall.com';

/** A policy source for one inline script: the SHA-256 of its exact text. */
export function inlineScriptSource(script: string): string {
  return `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`;
}

/** The relay's WebSocket origin. */
function socketOrigin(relayBase: string): string {
  if (!/^https?:\/\/[^/?#\s;,'"]+$/.test(relayBase)) throw new Error(`the relay's origin must be http(s)://host[:port], not "${relayBase}"`);
  return relayBase.replace(/^http/, 'ws');
}

/** Android's own files: the page's https origin (ADR-020, decision 2). */
const ANDROID_OWN_FILES = ["'self'"];

/** The policy of `platform`'s page, whose one inline script is `bootScript`. */
export function contentPolicy(platform: TvPlatform, bootScript: string, { relayBase, paymentwall }: PolicyOptions): string {
  const pays = platform === 'webos' && paymentwall;
  const own = platform === 'android' ? ANDROID_OWN_FILES : OWN_FILES;
  const directives: string[][] = [
    ['default-src', "'none'"],
    ['script-src', ...own, inlineScriptSource(bootScript), ...(pays ? [PAYMENTWALL_HOST, "'unsafe-eval'"] : [])],
    ...(pays ? [['script-src-attr', "'unsafe-inline'"]] : []),
    ['style-src', ...own, ...(pays ? [PAYMENTWALL_HOST, "'unsafe-inline'"] : [])],
    ['font-src', ...own],
    ['worker-src', 'blob:'],
    ['connect-src', 'http:', 'https:', socketOrigin(relayBase)],
    ['img-src', 'http:', 'https:', 'data:'],
    ['media-src', 'http:', 'https:', ...(platform === 'webos' ? ['rtsp:'] : [])],
    ['object-src', ...(platform === 'tizen' ? OWN_FILES : ["'none'"])],
    ['base-uri', "'none'"],
    ['form-action', "'none'"],
  ];
  return directives.map((directive) => directive.join(' ')).join('; ');
}

/** The page's policy tag. It must come before every script and stylesheet: it doesn't cover what is above it. */
export function contentPolicyTag(policy: string): string {
  if (/["<>&]/.test(policy)) throw new Error(`the content policy can't be written in an attribute: ${policy}`);
  return `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
}
