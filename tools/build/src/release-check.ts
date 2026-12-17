import { assertAppVersion, checkAppinfo, checkConfigXml, fillCheckout, fillTemplate } from './platform-files';

/**
 * The release checklist's checks (RELAY step 45), pure so they are tested without a repo:
 * `tools/build/release-check.ts` (`pnpm release:check`) reads the files and calls these, then
 * runs `build:tv --release` (legal gate, ES2016/CSS gates, budgets, packages). Each function
 * returns the problems it found, [] when clean. This tool imports no workspace package.
 */

/** One version source: apps/tv/package.json feeds both manifests (`{{version}}`) and About (`__APP_VERSION__`). */
export function versionProblems(version: string, tizenTemplate: string, webosTemplate: string): string[] {
  const problems: string[] = [];
  try {
    assertAppVersion(version);
  } catch (error) {
    return [(error as Error).message];
  }
  if (version === '0.0.0') problems.push('apps/tv version is 0.0.0');
  // A manifest template with a hard-coded version would drift from the one source.
  for (const [name, template] of [['platforms/tizen/config.xml', tizenTemplate], ['platforms/webos/appinfo.json', webosTemplate]] as const) {
    if (template.indexOf('{{version}}') === -1) problems.push(`${name} has no {{version}} placeholder`);
  }
  // Both Tizen builds (step 76a2): the Public Seller build, and the Partner build with Samsung Checkout.
  for (const checkout of [false, true]) {
    try {
      checkConfigXml(fillCheckout(fillTemplate(tizenTemplate, version), checkout), version, checkout);
    } catch (error) {
      const message = (error as Error).message;
      if (problems.indexOf(message) === -1) problems.push(message);
    }
  }
  try {
    checkAppinfo(fillTemplate(webosTemplate, version), version);
  } catch (error) {
    problems.push((error as Error).message);
  }
  return problems;
}

/**
 * Placeholders in the store documents that must be filled in this repo before a submission: the
 * official domain, which only Omar has and which is public anyway.
 */
export const STORE_PLACEHOLDERS: readonly string[] = ['<official domain>'];

/**
 * Placeholders whose values go into a store's form only, never into this repo, which is public
 * while CI runs (`test-server.md` step 8; step 85b): the test server's accounts, the reviewers'
 * vouchers (one in a public file would unlock anyone's TV) and Samsung's sandbox test buyer and
 * card. Each must stay in the file that holds it, so a value typed over one is caught here.
 */
export const FORM_ONLY_PLACEHOLDERS: Readonly<Record<string, readonly string[]>> = {
  'docs/store/samsung-tester-notes.md': [
    '<test server address>',
    '<tester username>',
    '<tester password>',
    '<expired account>',
    '<maxed account>',
    '<lock voucher>',
    '<home voucher>',
    '<test buyer account>',
    '<test buyer password>',
    '<test card>',
  ],
};

/** A voucher code as the licence CLI prints it: 12 of Crockford's characters (`voucherCode`, packages/protocol/src/licence.ts). */
const VOUCHER_SHAPE = /\b[0-9A-HJKMNP-TV-Z]{12}\b/g;

export function storePlaceholderProblems(files: ReadonlyArray<{ readonly name: string; readonly text: string }>): string[] {
  const problems: string[] = [];
  for (const file of files) {
    for (const placeholder of STORE_PLACEHOLDERS) {
      if (file.text.indexOf(placeholder) !== -1) problems.push(`${file.name} still has ${placeholder}`);
    }
    for (const code of file.text.match(VOUCHER_SHAPE) ?? []) problems.push(`${file.name} has ${code}, shaped like a voucher code: vouchers go in the store's form only`);
  }
  for (const name of Object.keys(FORM_ONLY_PLACEHOLDERS)) {
    const file = files.find((f) => f.name === name);
    if (file === undefined) {
      problems.push(`${name} is missing (it holds the store forms' placeholders)`);
      continue;
    }
    for (const placeholder of FORM_ONLY_PLACEHOLDERS[name]!) {
      if (file.text.indexOf(placeholder) === -1) problems.push(`${name} lost ${placeholder}: its value goes in the store's form only, never in this repo`);
    }
  }
  return problems;
}

/** The config the website serves until the admin panel publishes one, signed. */
export const SIGNED_CONFIG_FILE = 'config/config.signed.json';

/** The signed config (`text`, the file's) lists the countries where Lablo is offered: without the list it is offered, and sold, everywhere. */
export function offerProblems(text: string): string[] {
  const doc = JSON.parse((JSON.parse(text) as { doc: string }).doc) as { offer?: unknown };
  return doc.offer === undefined ? [`${SIGNED_CONFIG_FILE} lists no countries (\`offer\`): Lablo would be offered everywhere. Add the list to config/config.json and sign it`] : [];
}

/** Files that never belong in the public repo, by extension. */
const FORBIDDEN_FILE = /\.(p12|pfx|pem|key|jks|keystore|ipk|wgt|tpk|apk|exe|dll|zip|sdk|crt|cer)$/i;
/** Allowed despite the extension (public test material); none yet. */
const FILE_ALLOWED: readonly string[] = [];
/** `.env` files except the example. */
const ENV_FILE = /(^|\/)\.env(\.|$)(?!example$)/;
/** Biggest file that may be tracked, bytes (a screenshot or a font is well below it). */
export const MAX_TRACKED_BYTES = 5 * 1024 * 1024;

const SECRET_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['a private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['an API secret key', /\bsk-[A-Za-z0-9_-]{32,}\b/],
  ['an AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a filled LABLO_RATE_SECRET', /LABLO_RATE_SECRET\s*=\s*[A-Za-z0-9+/_-]{12,}/],
  ['the hotspot address of the Samsung test TV', /\b10\.50\.231\.\d{1,3}\b/],
];

/** File names (from `git ls-files`) that must not be tracked. */
export function trackedFileProblems(files: readonly string[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (FILE_ALLOWED.indexOf(file) !== -1) continue;
    if (FORBIDDEN_FILE.test(file)) problems.push(`${file} is a binary, package or key file: it must not be tracked`);
    else if (ENV_FILE.test(file)) problems.push(`${file} is an env file: it must not be tracked`);
  }
  return problems;
}

/** A text file's content: secrets and personal addresses. */
export function contentProblems(name: string, text: string): string[] {
  const problems: string[] = [];
  for (const [what, pattern] of SECRET_PATTERNS) {
    if (pattern.test(text)) problems.push(`${name} contains ${what}`);
  }
  return problems;
}

/** Where build:tv puts the packages (tools/build/build-tv.ts's DIST_PACKAGES), not the staged dist/tv (86c). */
export const PACKAGES_DIR = 'dist/packages';

/** Version of a built package's file name, in PACKAGES_DIR: `<id>_<version>_all.ipk` (webOS). */
export function packageNameProblems(files: readonly string[], id: string, version: string): string[] {
  return files.indexOf(`${id}_${version}_all.ipk`) === -1 ? [`${PACKAGES_DIR} has no ${id}_${version}_all.ipk (the webOS package of this version)`] : [];
}

/** "What's new"'s entries (RELAY step 96i5) and the catalogs that hold their words: English (tips.js's), Arabic, French, Spanish. */
export const WHATS_NEW_FILE = 'apps/tv/src/tips/whats-new.ts';
export const WHATS_NEW_CATALOGS: readonly string[] = ['apps/tv/src/i18n/en-tips.ts', 'apps/tv/src/i18n/ar.ts', 'apps/tv/src/i18n/fr.ts', 'apps/tv/src/i18n/es.ts'];

/**
 * "What's new" for the version (step 96i5, docs/design/ux-pass.md L8): `WHATS_NEW` (in `source`,
 * whats-new.ts read as text) has an entry for it, an empty `lines: []` being a deliberate "nothing
 * new", and each of its lines' keys is in the four catalogs (`catalogs`: path and text).
 */
export function whatsNewProblems(version: string, source: string, catalogs: ReadonlyArray<{ readonly name: string; readonly text: string }>): string[] {
  const list = /export const WHATS_NEW\b[^=]*=\s*\[([\s\S]*?)\];/.exec(source);
  if (list === null) return [`${WHATS_NEW_FILE} has no \`export const WHATS_NEW = [...];\``];
  const entry = /\{\s*version:\s*'([^']*)',\s*lines:\s*\[([^\]]*)\]/g;
  for (let found = entry.exec(list[1]!); found !== null; found = entry.exec(list[1]!)) {
    if (found[1] !== version) continue;
    const keys = [...found[2]!.matchAll(/'([^']+)'/g)].map((key) => key[1]!);
    const problems: string[] = [];
    for (const key of keys)
      for (const catalog of catalogs) if (catalog.text.indexOf(`'${key}':`) === -1) problems.push(`${key} (WHATS_NEW ${version}) is missing from ${catalog.name}`);
    return problems;
  }
  return [`${WHATS_NEW_FILE} has no WHATS_NEW entry for ${version}: add one (\`lines: []\` says nothing is new) and match the store listings' "What's new"`];
}
