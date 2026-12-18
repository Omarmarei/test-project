/**
 * Per-platform files around the bundle: index.html, the platform manifest (config.xml or
 * appinfo.json) with the app version filled in, and checks that each bundle carries only
 * its own platform adapter.
 */
import type { PolicyOptions } from './content-policy';
import { contentPolicy, contentPolicyTag } from './content-policy';

export type TvPlatform = 'tizen' | 'webos';

export const TV_PLATFORMS: readonly TvPlatform[] = ['tizen', 'webos'];

/**
 * Runs before the bundle. If the bundle fails to parse or throws during boot on an old TV,
 * the error shows on screen instead of a blank page. Plain ES5; the syntax gate checks it too.
 */
export const BOOT_ERROR_SCRIPT = [
  'window.onerror = function (message, source, line, column) {',
  "  var box = document.getElementById('boot-error');",
  '  if (!box) return;',
  "  box.style.display = 'block';",
  "  box.textContent += 'Boot error: ' + message + ' (' + source + ':' + line + ':' + column + ')\\n';",
  '};',
].join('\n');

/**
 * The classic-script page for a TV build (the bundles are classic scripts, not ES modules), under
 * its content policy (step 99a), which comes before everything the page loads.
 */
export function renderIndexHtml(platform: TvPlatform, policy: PolicyOptions): string {
  // Samsung's Product API (model, firmware) is injected by the TV at this virtual path.
  const platformScripts = platform === 'tizen' ? ['<script src="$WEBAPIS/webapis/webapis.js"></script>'] : [];
  return [
    '<!DOCTYPE html>',
    // The app sets lang and dir from the locale; app.css's mirrored rules need dir on <html>.
    '<html lang="en" dir="ltr">',
    '<head>',
    '<meta charset="utf-8">',
    contentPolicyTag(contentPolicy(platform, BOOT_ERROR_SCRIPT, policy)),
    '<title>Lablo</title>',
    '<link rel="stylesheet" href="app.css">',
    `<script>${BOOT_ERROR_SCRIPT}</script>`,
    ...platformScripts,
    '</head>',
    '<body>',
    '<div id="boot-error" class="boot-error"></div>',
    '<div id="app"></div>',
    '<script src="main.js"></script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** Tizen and webOS both want `major.minor.patch`; Tizen caps them at 255.255.65535. */
export function assertAppVersion(version: string): void {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const [major, minor, patch] = (match?.slice(1) ?? []).map(Number);
  if (major === undefined || minor === undefined || patch === undefined || major > 255 || minor > 255 || patch > 65535) {
    throw new Error(`apps/tv version "${version}" must be major.minor.patch, at most 255.255.65535`);
  }
}

/** Fills `{{version}}` in a platform manifest template. */
export function fillTemplate(template: string, version: string): string {
  if (!template.includes('{{version}}')) throw new Error('platform manifest has no {{version}} placeholder');
  return template.split('{{version}}').join(version);
}

/** Checks the rules the webOS build relies on; returns the parsed manifest. */
export function checkAppinfo(text: string, version: string): { id: string; version: string; requiredACG: readonly string[] } {
  const info = JSON.parse(text) as Record<string, unknown>;
  const problems: string[] = [];
  if (typeof info.id !== 'string' || info.id === '') problems.push('"id" is missing');
  if (info.version !== version) problems.push(`"version" is ${JSON.stringify(info.version)}, expected "${version}"`);
  if (info.main !== 'index.html') problems.push('"main" must be "index.html"');
  if (info.type !== 'web') problems.push('"type" must be "web"');
  // The app handles Back itself (root Back policy, architecture.md §1.2).
  if (info.disableBackHistoryAPI !== true) problems.push('"disableBackHistoryAPI" must be true');
  // Without it LG's Audio Guidance reads nothing of the app (spike S11), and the listings promise a voice guide.
  const access = info.accessibility as Record<string, unknown> | undefined;
  if (access?.supportsAudioGuidance !== true) problems.push('"accessibility.supportsAudioGuidance" must be true');
  // LG's ACG (ADR-012): mandatory on webOS 27+ and in the Seller Lounge; [] when no luna API is called.
  const acg = info.requiredACG;
  if (!Array.isArray(acg) || !acg.every((group) => typeof group === 'string')) problems.push('"requiredACG" must be an array of ACG group names');
  if (problems.length > 0) throw new Error(`platforms/webos/appinfo.json: ${problems.join('; ')}`);
  return { id: info.id as string, version, requiredACG: acg as string[] };
}

/** The oldest Tizen the app installs on: 5.5, the 2020 sets (ADR-015). */
export const TIZEN_REQUIRED_VERSION = '5.5';

/** Every Tizen build reads the model, the firmware and the DUID (steps 2 and 15a), and Checkout's country (step 76a2). */
export const PRODUCTINFO_PRIVILEGE = 'http://developer.samsung.com/privilege/productinfo';
/**
 * Samsung Checkout's privileges (RELAY step 76a2): only the Partner build (`SAMSUNG_CHECKOUT` in
 * tv-defines.config.ts) declares them, so the Public Seller build never does.
 */
export const CHECKOUT_PRIVILEGES: readonly string[] = ['http://developer.samsung.com/privilege/billing', 'http://developer.samsung.com/privilege/sso.partner'];
/** config.xml's slot for them. */
export const CHECKOUT_SLOT = '<!-- {{checkout}} -->';

/** Fills config.xml's Checkout slot: the two privileges for the Partner build (`checkout`), nothing otherwise. */
export function fillCheckout(template: string, checkout: boolean): string {
  if (!template.includes(CHECKOUT_SLOT)) throw new Error(`platforms/tizen/config.xml has no ${CHECKOUT_SLOT} slot`);
  const privileges = checkout ? CHECKOUT_PRIVILEGES.map((name) => `<tizen:privilege name="${name}"/>`).join('\n    ') : '';
  return template.split(CHECKOUT_SLOT).join(privileges);
}

/**
 * Checks the Tizen manifest; returns the application id used to launch the app. `checkout`: the
 * Partner build, which must declare Samsung Checkout's privileges (and no other build may).
 */
export function checkConfigXml(text: string, version: string, checkout: boolean): { appId: string } {
  const problems: string[] = [];
  if (!text.includes(`version="${version}"`)) problems.push(`widget version is not "${version}"`);
  if (!text.includes('<content src="index.html"/>')) problems.push('<content src="index.html"/> is missing');
  if (!text.includes('http://tizen.org/privilege/tv.inputdevice')) problems.push('the tv.inputdevice privilege is missing');
  // The catalog and the guides need more than the default quota (step 39s1).
  if (!text.includes('http://tizen.org/privilege/unlimitedstorage')) problems.push('the unlimitedstorage privilege is missing');
  if (!text.includes(`"${PRODUCTINFO_PRIVILEGE}"`)) problems.push('the productinfo privilege is missing');
  for (const name of CHECKOUT_PRIVILEGES) {
    const declared = text.includes(`"${name}"`);
    const short = name.slice(name.lastIndexOf('/') + 1);
    if (checkout && !declared) problems.push(`the ${short} privilege is missing from the Partner build (step 76a2)`);
    if (!checkout && declared) problems.push(`the ${short} privilege is declared, but only the Partner build may declare it (step 76a2)`);
  }
  if (text.includes('{{checkout}}')) problems.push(`the ${CHECKOUT_SLOT} slot is not filled`);
  const appId = /<tizen:application\s+id="([^"]+)"/.exec(text)?.[1];
  if (appId === undefined) problems.push('<tizen:application id="…"> is missing');
  const required = /<tizen:application\s[^>]*required_version="([^"]*)"/.exec(text)?.[1];
  if (required !== TIZEN_REQUIRED_VERSION) {
    problems.push(`required_version is ${required === undefined ? 'missing' : `"${required}"`}, expected "${TIZEN_REQUIRED_VERSION}" (ADR-015)`);
  }
  if (problems.length > 0 || appId === undefined) throw new Error(`platforms/tizen/config.xml: ${problems.join('; ')}`);
  return { appId };
}

/**
 * Strings that prove another platform's adapter leaked into a bundle (the `__PLATFORM__`
 * define should have removed it).
 */
const FOREIGN_MARKERS: Record<TvPlatform, readonly string[]> = {
  // `com.webos.media`: the lab's luna selectTrack (S5, step 15c2); `pwsmart`: Paymentwall's SDK, LG's store (step 75a2).
  tizen: ['PalmSystem', 'webOSRelaunch', 'com.webos.media', 'Desktop browser', 'pwsmart'],
  // `application/avplayer` and `getTotalTrackInfo`: the lab's AVPlay player (S4, S8, step 15c2);
  // `getUserPurchaseList`: Samsung Checkout's store (step 76a2), which only Tizen's licence.js may hold.
  webos: ['tvinputdevice', 'productinfo', 'application/avplayer', 'getTotalTrackInfo', 'Desktop browser', 'getUserPurchaseList'],
};

export function foreignCode(platform: TvPlatform, code: string): string[] {
  return FOREIGN_MARKERS[platform].filter((marker) => code.includes(marker));
}
