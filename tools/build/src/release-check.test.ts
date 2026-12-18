import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contentProblems,
  FORM_ONLY_PLACEHOLDERS,
  offerProblems,
  PACKAGES_DIR,
  packageNameProblems,
  STORE_PLACEHOLDERS,
  storePlaceholderProblems,
  trackedFileProblems,
  versionProblems,
  WHATS_NEW_CATALOGS,
  WHATS_NEW_FILE,
  whatsNewProblems,
} from './release-check';

const TIZEN = [
  '<widget version="{{version}}">',
  '<content src="index.html"/>',
  '<tizen:application id="abc.Lablo" package="abc" required_version="5.5"/>',
  '<tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>',
  '<tizen:privilege name="http://tizen.org/privilege/unlimitedstorage"/>',
  '<tizen:privilege name="http://developer.samsung.com/privilege/productinfo"/>',
  '<!-- {{checkout}} -->',
  '</widget>',
].join('\n');
const WEBOS = JSON.stringify({ id: 'com.x', version: '{{version}}', main: 'index.html', type: 'web', disableBackHistoryAPI: true, accessibility: { supportsAudioGuidance: true }, requiredACG: [] });

describe('versionProblems', () => {
  it('is clean for a good version and templates', () => {
    expect(versionProblems('1.0.0', TIZEN, WEBOS)).toEqual([]);
  });
  it('rejects a malformed or 0.0.0 version', () => {
    expect(versionProblems('1.0', TIZEN, WEBOS)).toHaveLength(1);
    expect(versionProblems('0.0.0', TIZEN, WEBOS)).toEqual(['apps/tv version is 0.0.0']);
  });
  it('flags a template with a hard-coded version', () => {
    const hard = TIZEN.replace('{{version}}', '1.0.0');
    expect(versionProblems('1.2.3', hard, WEBOS).join('|')).toContain('platforms/tizen/config.xml has no {{version}}');
  });
  it('flags a Tizen manifest that installs below Tizen 5.5 (ADR-015), once for both builds', () => {
    const old = TIZEN.replace('required_version="5.5"', 'required_version="4.0"');
    expect(versionProblems('1.0.0', old, WEBOS)).toEqual(['platforms/tizen/config.xml: required_version is "4.0", expected "5.5" (ADR-015)']);
  });
  it('checks both Tizen builds: one without the Checkout slot, or with a Checkout privilege of its own, fails (step 76a2)', () => {
    expect(versionProblems('1.0.0', TIZEN.replace('<!-- {{checkout}} -->', ''), WEBOS)).toEqual(['platforms/tizen/config.xml has no <!-- {{checkout}} --> slot']);
    const fixed = TIZEN.replace('<!-- {{checkout}} -->', '<tizen:privilege name="http://developer.samsung.com/privilege/billing"/><!-- {{checkout}} -->');
    expect(versionProblems('1.0.0', fixed, WEBOS)).toEqual(['platforms/tizen/config.xml: the billing privilege is declared, but only the Partner build may declare it (step 76a2)']);
    const noInfo = TIZEN.replace('<tizen:privilege name="http://developer.samsung.com/privilege/productinfo"/>', '');
    expect(versionProblems('1.0.0', noInfo, WEBOS)).toEqual(['platforms/tizen/config.xml: the productinfo privilege is missing']);
  });
});

describe('storePlaceholderProblems', () => {
  const NOTES = 'docs/store/samsung-tester-notes.md';
  const FORM_ONLY = [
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
  ];
  const notes = { name: NOTES, text: FORM_ONLY.map((p) => '`' + p + '`').join('\n') };

  it('names the file and placeholder', () => {
    const out = storePlaceholderProblems([{ name: 'docs/store/a.md', text: 'visit <official domain>' }, { name: 'docs/store/b.md', text: 'fine <lang>' }, notes]);
    expect(out).toEqual(['docs/store/a.md still has <official domain>']);
  });
  it('is clean when the domain is filled and the tester notes keep their form-only placeholders', () => {
    expect(storePlaceholderProblems([{ name: 'docs/store/a.md', text: 'visit https://example.com/terms' }, notes])).toEqual([]);
  });
  it('knows the ten form-only placeholders (step 85b): a value typed over any of them is a problem', () => {
    expect(Object.keys(FORM_ONLY_PLACEHOLDERS)).toEqual([NOTES]);
    expect(FORM_ONLY_PLACEHOLDERS[NOTES]).toEqual(FORM_ONLY);
    for (const placeholder of FORM_ONLY) {
      const filled = { name: NOTES, text: notes.text.replace(placeholder, 'filled-in') };
      expect(storePlaceholderProblems([filled])).toEqual([`${NOTES} lost ${placeholder}: its value goes in the store's form only, never in this repo`]);
    }
  });
  it('flags missing tester notes', () => {
    expect(storePlaceholderProblems([])).toEqual([`${NOTES} is missing (it holds the store forms' placeholders)`]);
  });
  it("flags a voucher code in any store document, but not Crockford's excluded letters or a longer run", () => {
    const leaked = { name: 'docs/store/lg-submission.md', text: 'Voucher Code: 7KQ2M9XRTW4H (lock), then `<home voucher>`' };
    expect(storePlaceholderProblems([leaked, notes])).toEqual(["docs/store/lg-submission.md has 7KQ2M9XRTW4H, shaped like a voucher code: vouchers go in the store's form only"]);
    const notCodes = { name: 'docs/store/x.md', text: 'LABLO_PASS_1Y 7KQ2M9XRTW4HZ 7KQ2M9XRTW4I lower 7kq2m9xrtw4h' };
    expect(storePlaceholderProblems([notCodes, notes])).toEqual([]);
  });
  it('keeps the domain as the one placeholder to fill in the repo', () => {
    expect(STORE_PLACEHOLDERS).toEqual(['<official domain>']);
  });
});

describe('offerProblems', () => {
  const signed = (doc: object): string => JSON.stringify({ doc: JSON.stringify({ v: 1, ...doc }), sig: 'x' });
  it('wants the list of open countries in the signed config', () => {
    expect(offerProblems(signed({ offer: { countries: ['EG'] } }))).toEqual([]);
    expect(offerProblems(signed({ flags: { offer: true } }))).toEqual(['config/config.signed.json lists no countries (`offer`): Lablo would be offered everywhere. Add the list to config/config.json and sign it']);
  });
});

describe('trackedFileProblems', () => {
  it('flags keys, packages and env files, not the example', () => {
    const out = trackedFileProblems(['a/author.p12', 'dist/Lablo.wgt', 'apps/web/.env', 'apps/web/.env.local', 'apps/web/.env.example', 'src/x.ts']);
    expect(out).toHaveLength(4);
    expect(out.join('|')).not.toContain('.env.example');
  });
});

describe('contentProblems', () => {
  // Each sample is put together at run time, so this file never trips the check it tests (86c).
  it('finds a private key, a token and a LAN address', () => {
    expect(contentProblems('k', '-----BEGIN RSA ' + 'PRIVATE KEY-----')).toHaveLength(1);
    expect(contentProblems('t', 'ghp_' + 'a'.repeat(36))).toHaveLength(1);
    expect(contentProblems('l', 'http://' + ['10', '50', '231', '153'].join('.') + ':8001')).toHaveLength(1);
    expect(contentProblems('s', 'LABLO_RATE_' + 'SECRET=abcdefghijklmnop')).toHaveLength(1);
  });
  it('passes plain text and an empty secret', () => {
    expect(contentProblems('ok', 'LABLO_RATE_SECRET= is set in Vercel; 127.0.0.1')).toEqual([]);
  });
});

describe('packageNameProblems', () => {
  it('wants the ipk of this version', () => {
    expect(packageNameProblems(['com.x_1.0.0_all.ipk'], 'com.x', '1.0.0')).toEqual([]);
    expect(packageNameProblems(['com.x_0.9.0_all.ipk'], 'com.x', '1.0.0')).toHaveLength(1);
  });
  it('names the folder build:tv packages into, not the staged dist/tv (86c)', () => {
    const buildScript = readFileSync(path.resolve(import.meta.dirname, '../build-tv.ts'), 'utf8');
    expect(buildScript).toContain(`const DIST_PACKAGES = path.join(ROOT, '${PACKAGES_DIR}');`);
    expect(packageNameProblems([], 'com.x', '1.0.0')).toEqual(['dist/packages has no com.x_1.0.0_all.ipk (the webOS package of this version)']);
  });
});

describe('whatsNewProblems (step 96i5)', () => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const list = (entries: string): string => `export const WHATS_NEW: readonly WhatsNewEntry[] = [${entries}];\nexport const WHATS_NEW_LINES = 3;`;
  const catalogs = (missing = ''): Array<{ name: string; text: string }> =>
    ['en', 'ar', 'fr', 'es'].map((language) => ({
      name: `${language}.ts`,
      text: `  'whatsNew.1.2.0.1': 'x',\n${language === missing ? '' : "  'whatsNew.1.2.0.2': 'y',\n"}`,
    }));
  const entries = "\n  { version: '1.2.0', lines: ['whatsNew.1.2.0.1', 'whatsNew.1.2.0.2'], show: 'follows' },\n  { version: '1.1.1', lines: [] },\n";

  it('passes a version with an entry whose lines are in the four catalogs, and an empty entry ("nothing new")', () => {
    expect(whatsNewProblems('1.2.0', list(entries), catalogs())).toEqual([]);
    expect(whatsNewProblems('1.1.1', list(entries), catalogs('fr'))).toEqual([]);
  });

  it('refuses a version with no entry, and a line missing from a catalog', () => {
    expect(whatsNewProblems('1.3.0', list(entries), catalogs())).toEqual([
      `${WHATS_NEW_FILE} has no WHATS_NEW entry for 1.3.0: add one (\`lines: []\` says nothing is new) and match the store listings' "What's new"`,
    ]);
    expect(whatsNewProblems('1.2.0', list(''), catalogs())).toHaveLength(1);
    expect(whatsNewProblems('1.2.0', list(entries), catalogs('fr'))).toEqual(['whatsNew.1.2.0.2 (WHATS_NEW 1.2.0) is missing from fr.ts']);
    expect(whatsNewProblems('1.2.0', 'export const NOTHING = [];', catalogs())).toEqual([`${WHATS_NEW_FILE} has no \`export const WHATS_NEW = [...];\``]);
  });

  it("reads the app's own list and catalogs: the shipped empty list has no entry for the current version yet", () => {
    const read = (rel: string): string => readFileSync(path.join(root, rel), 'utf8');
    const version = (JSON.parse(read('apps/tv/package.json')) as { version: string }).version;
    const source = read(WHATS_NEW_FILE);
    expect(source).toMatch(/export const WHATS_NEW: readonly WhatsNewEntry\[\] = \[/);
    expect(WHATS_NEW_CATALOGS.map((name) => read(name).indexOf("'whatsNew.title':") !== -1)).toEqual([true, true, true, true]);
    const problems = whatsNewProblems(version, source, WHATS_NEW_CATALOGS.map((name) => ({ name, text: read(name) })));
    // Before the first store release its entry is missing: one of release:check's intended failures (RELAY step 96i5).
    const listed = source.indexOf(`version: '${version}'`) !== -1;
    expect(problems).toEqual(listed ? [] : [`${WHATS_NEW_FILE} has no WHATS_NEW entry for ${version}: add one (\`lines: []\` says nothing is new) and match the store listings' "What's new"`]);
  });
});
