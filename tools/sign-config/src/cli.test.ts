import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG_FILES, insideRepo, runSignConfig, signedNameOf, type CliEnv } from './cli';
import { DAY_MS, devPublicKey, formatSeed, licenceDevPublicKey, publicKeyOf, verifyConfig, parseKeys } from './config';

/** `pnpm sign-config`'s commands on a throwaway repo (RELAY step 30a). */

const NOW = Date.UTC(2026, 10, 17, 8, 0, 0);
const SALT = 'cli-test-salt-0123456789';

let base: string;
let root: string;
let outside: string;
let lines: string[];
let seeds: number;

function env(now = NOW): CliEnv {
  return {
    root,
    now,
    newSeed: () => new Uint8Array(32).fill(++seeds),
    log: (line) => lines.push(line),
  };
}

const run = (args: string[], now = NOW): number => runSignConfig(args, env(now));
const readJson = (file: string): unknown => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const writeJson = (file: string, data: unknown): void => writeFileSync(path.join(root, file), `${JSON.stringify(data, null, 2)}\n`);
const source = { v: 1, minVersion: {}, kill: [], blocklist: { salt: SALT, hashes: [] }, flags: {}, tunables: {} };
/** `source` with the list of open countries, which a production signature needs. */
const offered = { ...source, offer: { countries: ['EG', 'US'] } };

function seedFile(byte: number): string {
  const file = path.join(outside, `seed-${byte}.txt`);
  writeFileSync(file, formatSeed(new Uint8Array(32).fill(byte)));
  return file;
}

beforeEach(() => {
  base = mkdtempSync(path.join(os.tmpdir(), 'sign-config-'));
  root = path.join(base, 'repo');
  outside = path.join(base, 'outside');
  mkdirSync(path.join(root, 'config'), { recursive: true });
  mkdirSync(outside);
  writeJson(CONFIG_FILES.source, source);
  writeJson(CONFIG_FILES.keys, { production: [], dev: devPublicKey() });
  lines = [];
  seeds = 0;
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe('keygen and pubkey', () => {
  it('writes a new seed outside the repo and prints its public key', () => {
    const out = path.join(outside, 'lablo-config-1.seed');
    expect(run(['keygen', '--out', out])).toBe(0);
    const seed = new Uint8Array(32).fill(1);
    expect(readFileSync(out, 'utf8')).toBe(formatSeed(seed));
    expect(lines).toContain(`Public key: ${publicKeyOf(seed)}`);
    lines = [];
    expect(run(['pubkey', '--key', out])).toBe(0);
    expect(lines).toStrictEqual([publicKeyOf(seed)]);
  });

  it('refuses a path inside the repo, and an existing file', () => {
    for (const out of [path.join(root, 'seed.txt'), path.join(root, 'config', 'seed.txt'), root]) {
      lines = [];
      expect(run(['keygen', '--out', out])).toBe(1);
      expect(lines).toStrictEqual([`error: refusing ${out}: a signing seed never goes inside the repo (it is public)`]);
    }
    expect(existsSync(path.join(root, 'seed.txt'))).toBe(false);
    const out = path.join(outside, 'taken.seed');
    writeFileSync(out, 'keep me');
    lines = [];
    expect(run(['keygen', '--out', out])).toBe(1);
    expect(readFileSync(out, 'utf8')).toBe('keep me');
    expect(lines).toStrictEqual([`error: can't write ${out}: does it exist already?`]);
  });

  it('knows what is inside the repo', () => {
    expect(insideRepo(root, root)).toBe(true);
    expect(insideRepo(root, path.join(root, 'a', 'b'))).toBe(true);
    expect(insideRepo(root, path.join(root, '..', 'repo', 'x'))).toBe(true);
    expect(insideRepo(root, path.join(base, 'repo-other', 'x'))).toBe(false);
    expect(insideRepo(root, path.join(root, '..'))).toBe(false);
    expect(insideRepo(root, outside)).toBe(false);
    // Another drive (Windows) or another root.
    expect(insideRepo('D:/repo', 'C:/keys/seed.txt')).toBe(false);
  });

  it('needs its options', () => {
    expect(run(['keygen'])).toBe(1);
    expect(lines).toStrictEqual(['error: keygen needs --out <file outside the repo>']);
    lines = [];
    expect(run(['pubkey'])).toBe(1);
    expect(lines).toStrictEqual(['error: pubkey needs --key <seed file>']);
    lines = [];
    expect(run(['pubkey', '--key', path.join(outside, 'missing')])).toBe(1);
    expect(lines).toStrictEqual([`error: can't read the seed file ${path.join(outside, 'missing')}`]);
  });
});

describe('sign and verify', () => {
  it('signs with the dev key while there are no production keys, and verifies', () => {
    expect(run(['sign', '--dev', '--days', '30'])).toBe(0);
    expect(lines[0]).toBe(`Signed ${CONFIG_FILES.signed} with the dev key ${devPublicKey()}.`);
    const signed = readJson(CONFIG_FILES.signed) as { doc: string; sig: string };
    expect(JSON.parse(signed.doc)).toMatchObject({ issuedAt: NOW, expiresAt: NOW + 30 * DAY_MS });
    expect(readFileSync(path.join(root, CONFIG_FILES.signed), 'utf8')).toBe(`${JSON.stringify(signed, null, 2)}\n`);
    lines = [];
    expect(run(['verify'], NOW + 1)).toBe(0);
    expect(lines[0]).toBe(`${CONFIG_FILES.signed} is good: signed with the dev key, it matches ${CONFIG_FILES.source}.`);
    expect(lines[1]).toContain('(29 days left)');
    expect(lines[2]).toBe('0 kill rules, 0 blocked hosts.');
    expect(lines[3]).toBe('No licence policy: the lock is off on every TV.');
  });

  it('reports the licence policy (step 70a)', () => {
    const rules = [{ id: 'lg', match: { platform: 'webos' }, lock: true, from: NOW }, { id: 'rest', match: {}, lock: false }];
    writeJson(CONFIG_FILES.source, { ...source, licence: { rules, trialDays: 42, graceDays: 14, tokenKeys: [licenceDevPublicKey()] } });
    expect(run(['sign', '--dev'])).toBe(0);
    lines = [];
    expect(run(['verify'])).toBe(0);
    expect(lines[3]).toBe("Licence: 2 rules (1 with the lock on), a 42-day trial, 14 days' grace offline, 1 token key.");
    expect(lines[4]).toBe("The website's QR: no rules, so no TV shows it.");
    expect(lines).toHaveLength(6);
  });

  it("reports the website's QR rules (step 78w4b1)", () => {
    const web = [{ id: 'gcc', match: { countries: ['AE', 'SA'] }, on: true }, { id: 'lg', match: { platform: 'webos' }, on: true }, { id: 'rest', match: {}, on: false }];
    writeJson(CONFIG_FILES.source, { ...source, licence: { rules: [], web, trialDays: 42, graceDays: 14, tokenKeys: [licenceDevPublicKey()] } });
    expect(run(['sign', '--dev'])).toBe(0);
    lines = [];
    expect(run(['verify'])).toBe(0);
    expect(lines[3]).toBe("Licence: 0 rules (0 with the lock on), a 42-day trial, 14 days' grace offline, 1 token key.");
    expect(lines[4]).toBe("The website's QR: 3 rules (2 that show it).");
    writeJson(CONFIG_FILES.source, { ...source, licence: { rules: [], web: [{ id: 'rest', match: {}, on: true }], trialDays: 42, graceDays: 14, tokenKeys: [licenceDevPublicKey()] } });
    expect(run(['sign', '--dev'])).toBe(0);
    lines = [];
    expect(run(['verify'])).toBe(0);
    expect(lines[4]).toBe("The website's QR: 1 rule (1 that shows it).");
  });

  it('refuses to sign token keys that are config keys, and writes nothing (step 70a)', () => {
    writeJson(CONFIG_FILES.source, { ...source, licence: { rules: [], trialDays: 42, graceDays: 14, tokenKeys: [devPublicKey()] } });
    expect(run(['sign', '--dev'])).toBe(1);
    expect(lines).toStrictEqual(['error: licence.tokenKeys[0]: is a config signing key (keys.json); the licence has keys of its own']);
    expect(existsSync(path.join(root, CONFIG_FILES.signed))).toBe(false);
  });

  it('says where Lablo is offered: a list’s size, or everywhere with none (a dev config)', () => {
    expect(run(['sign', '--dev'])).toBe(0);
    expect(run(['verify'])).toBe(0);
    expect(lines).toContain('Offered in every country: the doc lists none.');
    writeJson(CONFIG_FILES.source, { ...source, offer: { countries: ['EG'] } });
    lines = [];
    expect(run(['sign', '--dev'])).toBe(0);
    expect(run(['verify'])).toBe(0);
    expect(lines).toContain('Offered in 1 country.');
  });

  it('signs for 180 days by default', () => {
    expect(run(['sign', '--dev'])).toBe(0);
    const signed = readJson(CONFIG_FILES.signed) as { doc: string };
    expect(JSON.parse(signed.doc)).toMatchObject({ expiresAt: NOW + 180 * DAY_MS });
  });

  it('signs with a production key once keys.json has it, and then refuses the dev key', () => {
    const keyA = seedFile(1);
    expect(run(['sign', '--key', keyA])).toBe(1);
    expect(lines).toStrictEqual([`error: this seed's public key ${publicKeyOf(new Uint8Array(32).fill(1))} is not in config/keys.json's production keys`]);
    writeJson(CONFIG_FILES.keys, { production: [publicKeyOf(new Uint8Array(32).fill(1)), publicKeyOf(new Uint8Array(32).fill(2))], dev: devPublicKey() });
    lines = [];
    expect(run(['sign', '--dev'])).toBe(1);
    expect(lines).toStrictEqual(['error: production keys exist in config/keys.json: the live config must be signed with one of them']);
    // A production config says where Lablo is offered.
    lines = [];
    expect(run(['sign', '--key', seedFile(2)])).toBe(1);
    expect(lines).toStrictEqual(['error: offer: a production config lists the countries where Lablo is offered; without the list it is offered everywhere']);
    expect(existsSync(path.join(root, CONFIG_FILES.signed))).toBe(false);
    writeJson(CONFIG_FILES.source, offered);
    expect(run(['sign', '--key', seedFile(2)])).toBe(0);
    lines = [];
    expect(run(['verify'])).toBe(0);
    expect(lines[0]).toContain('signed with the production key');
    expect(lines).toContain('Offered in 2 countries.');
    const verified = verifyConfig(readJson(CONFIG_FILES.signed), readJson(CONFIG_FILES.source), parseKeys(readJson(CONFIG_FILES.keys)));
    expect(verified.signedBy).toBe('production');
  });

  it('refuses a dev-signed file once production keys exist', () => {
    expect(run(['sign', '--dev'])).toBe(0);
    writeJson(CONFIG_FILES.keys, { production: [publicKeyOf(new Uint8Array(32).fill(1))], dev: devPublicKey() });
    lines = [];
    expect(run(['verify'])).toBe(1);
    expect(lines).toStrictEqual(['error: config.signed.json: signed with the dev key, but production keys exist: sign it with a production key']);
  });

  it('needs exactly one key', () => {
    expect(run(['sign'])).toBe(1);
    expect(run(['sign', '--dev', '--key', seedFile(1)])).toBe(1);
    expect(lines).toStrictEqual(['error: sign needs --key <seed file> or --dev (one of them)', 'error: sign needs --key <seed file> or --dev (one of them)']);
    expect(existsSync(path.join(root, CONFIG_FILES.signed))).toBe(false);
  });

  it('refuses a bad doc or a bad number of days, and writes nothing', () => {
    writeJson(CONFIG_FILES.source, { ...source, flag: {} });
    expect(run(['sign', '--dev'])).toBe(1);
    expect(lines).toStrictEqual(['error: flag: not a field of the config (a typo?)']);
    writeJson(CONFIG_FILES.source, source);
    lines = [];
    expect(run(['sign', '--dev', '--days', 'ten'])).toBe(1);
    expect(lines).toStrictEqual(['error: days must be a whole number from 1 to 400']);
    expect(existsSync(path.join(root, CONFIG_FILES.signed))).toBe(false);
  });

  it('catches config.json edited and not signed again', () => {
    expect(run(['sign', '--dev'])).toBe(0);
    writeJson(CONFIG_FILES.source, { ...source, flags: { newGuide: true } });
    lines = [];
    expect(run(['verify'])).toBe(1);
    expect(lines).toStrictEqual(['error: config.signed.json: its doc is not config.json: run pnpm sign-config sign']);
  });

  it('fails verify once the signature has expired', () => {
    expect(run(['sign', '--dev', '--days', '2'])).toBe(0);
    lines = [];
    expect(run(['verify'], NOW + 2 * DAY_MS - 1)).toBe(0);
    lines = [];
    expect(run(['verify'], NOW + 2 * DAY_MS)).toBe(1);
    expect(lines).toStrictEqual([`error: the config expired on ${new Date(NOW + 2 * DAY_MS).toISOString()}: sign it again`]);
  });

  it('reports a missing or broken file', () => {
    expect(run(['verify'])).toBe(1);
    expect(lines).toStrictEqual([`error: can't read ${CONFIG_FILES.signed}`]);
    writeFileSync(path.join(root, CONFIG_FILES.keys), '{"production": [');
    lines = [];
    expect(run(['sign', '--dev'])).toBe(1);
    expect(lines).toStrictEqual([`error: ${CONFIG_FILES.keys} is not JSON`]);
  });
});

describe('sign --in: a draft from the panel (step 94g1)', () => {
  const PRODUCTION = publicKeyOf(new Uint8Array(32).fill(1));
  const draft = { ...offered, kill: [{ id: 'note', match: {}, mode: 'notice', message: { en: 'Hello', ar: 'مرحبا' } }] };

  function withProductionKey(): string {
    writeJson(CONFIG_FILES.keys, { production: [PRODUCTION], dev: devPublicKey() });
    return seedFile(1);
  }

  const configFiles = (): string[] => [CONFIG_FILES.source, CONFIG_FILES.keys].map((file) => readFileSync(path.join(root, file), 'utf8'));

  it('signs the draft into its .signed.json beside it with a production key, and leaves config/ alone', () => {
    const key = withProductionKey();
    writeJson('draft.json', draft);
    const before = configFiles();
    expect(run(['sign', '--key', key, '--in', 'draft.json', '--days', '365'])).toBe(0);
    expect(lines).toStrictEqual([
      `Signed draft.signed.json with the production key ${PRODUCTION}.`,
      `It holds until ${new Date(NOW + 365 * DAY_MS).toISOString()} (365 days).`,
      "Upload it on the admin panel's control room page.",
    ]);
    const signed = readJson('draft.signed.json') as { doc: string; sig: string };
    expect(readFileSync(path.join(root, 'draft.signed.json'), 'utf8')).toBe(`${JSON.stringify(signed, null, 2)}\n`);
    expect(verifyConfig(signed, draft, parseKeys(readJson(CONFIG_FILES.keys)))).toMatchObject({ signedBy: 'production', doc: { issuedAt: NOW, expiresAt: NOW + 365 * DAY_MS } });
    expect(existsSync(path.join(root, CONFIG_FILES.signed))).toBe(false);
    expect(configFiles()).toStrictEqual(before);
  });

  it('--out names the file, inside the repo or outside it', () => {
    const key = withProductionKey();
    const drafts = path.join(outside, 'Downloads');
    mkdirSync(drafts);
    writeFileSync(path.join(drafts, 'lablo-draft.json'), JSON.stringify(draft));
    expect(run(['sign', '--key', key, '--in', path.join(drafts, 'lablo-draft.json')])).toBe(0);
    expect(verifyConfig(JSON.parse(readFileSync(path.join(drafts, 'lablo-draft.signed.json'), 'utf8')), draft, parseKeys(readJson(CONFIG_FILES.keys))).signedBy).toBe('production');
    const out = path.join(outside, 'upload-me.json');
    expect(run(['sign', '--key', key, '--in', path.join(drafts, 'lablo-draft.json'), '--out', out])).toBe(0);
    expect(lines[lines.length - 3]).toBe(`Signed ${out} with the production key ${PRODUCTION}.`);
    expect(existsSync(out)).toBe(true);
    lines = [];
    expect(run(['sign', '--key', key, '--in', path.join(drafts, 'lablo-draft.json'), '--out', 'signed/x.json'])).toBe(1);
    expect(lines).toStrictEqual(["error: can't write signed/x.json: does its folder exist?"]);
    mkdirSync(path.join(root, 'signed'));
    expect(run(['sign', '--key', key, '--in', path.join(drafts, 'lablo-draft.json'), '--out', 'signed/x.json'])).toBe(0);
    expect(existsSync(path.join(root, 'signed', 'x.json'))).toBe(true);
  });

  it('refuses --out without --in, the draft itself and config/ as the signed file, and writes nothing', () => {
    const key = withProductionKey();
    writeJson('draft.json', draft);
    const before = readFileSync(path.join(root, 'draft.json'), 'utf8');
    const cases: Array<[string[], string]> = [
      [['--out', 'x.json'], `error: sign --out needs --in <draft>: without it, sign writes ${CONFIG_FILES.signed}`],
      [['--in', 'draft.json', '--out', 'draft.json'], 'error: --out draft.json is the draft itself: name another file'],
      [['--in', 'draft.json', '--out', path.join(root, 'draft.json')], `error: --out ${path.join(root, 'draft.json')} is the draft itself: name another file`],
      [['--in', 'draft.json', '--out', CONFIG_FILES.signed], `error: --out ${CONFIG_FILES.signed} is ${CONFIG_FILES.signed}: a panel draft is signed into a file of its own`],
      [['--in', 'draft.json', '--out', CONFIG_FILES.source], `error: --out ${CONFIG_FILES.source} is ${CONFIG_FILES.source}: a panel draft is signed into a file of its own`],
      [['--in', 'draft.json', '--out', CONFIG_FILES.keys], `error: --out ${CONFIG_FILES.keys} is ${CONFIG_FILES.keys}: a panel draft is signed into a file of its own`],
    ];
    for (const [args, error] of cases) {
      lines = [];
      expect(run(['sign', '--key', key, ...args])).toBe(1);
      expect(lines).toStrictEqual([error]);
    }
    expect(existsSync(path.join(root, CONFIG_FILES.signed))).toBe(false);
    expect(existsSync(path.join(root, 'x.json'))).toBe(false);
    expect(readFileSync(path.join(root, 'draft.json'), 'utf8')).toBe(before);
  });

  it('refuses a stamped, broken, missing or bad draft, and the dev key, and writes nothing', () => {
    const key = withProductionKey();
    const cases: Array<[string | null, string[], string]> = [
      [JSON.stringify({ ...draft, issuedAt: NOW, expiresAt: NOW + DAY_MS }), ['--key', key], 'error: config.json: leave out issuedAt and expiresAt (signing sets them)'],
      ['{"v": 1,', ['--key', key], 'error: draft.json is not JSON'],
      [null, ['--key', key], "error: can't read draft.json"],
      [JSON.stringify({ ...draft, flag: {} }), ['--key', key], 'error: flag: not a field of the config (a typo?)'],
      [JSON.stringify(draft), ['--dev'], 'error: production keys exist in config/keys.json: the live config must be signed with one of them'],
    ];
    for (const [text, keyArgs, error] of cases) {
      rmSync(path.join(root, 'draft.json'), { force: true });
      if (text !== null) writeFileSync(path.join(root, 'draft.json'), text);
      lines = [];
      expect(run(['sign', ...keyArgs, '--in', 'draft.json'])).toBe(1);
      expect(lines).toStrictEqual([error]);
      expect(existsSync(path.join(root, 'draft.signed.json'))).toBe(false);
    }
  });

  it('names the signed file after the draft', () => {
    expect(signedNameOf('draft.json')).toBe('draft.signed.json');
    expect(signedNameOf('C:/Users/x/Downloads/DRAFT.JSON')).toBe('C:/Users/x/Downloads/DRAFT.signed.json');
    expect(signedNameOf('draft')).toBe('draft.signed.json');
    expect(signedNameOf('draft.json.txt')).toBe('draft.json.txt.signed.json');
  });
});

describe('block and unblock', () => {
  it('changes config.json, which then needs signing again', () => {
    expect(run(['sign', '--dev'])).toBe(0);
    lines = [];
    expect(run(['block', 'Bad.Example', 'other.example'])).toBe(0);
    expect(lines).toStrictEqual(['Blocked bad.example.', 'Blocked other.example.', 'Now sign the config again (pnpm sign-config sign) and commit both files.']);
    expect(readFileSync(path.join(root, CONFIG_FILES.source), 'utf8')).toBe(`${JSON.stringify(readJson(CONFIG_FILES.source), null, 2)}\n`);
    expect((readJson(CONFIG_FILES.source) as { blocklist: { hashes: string[] } }).blocklist.hashes).toHaveLength(2);
    expect(run(['verify'])).toBe(1);
    expect(run(['sign', '--dev'])).toBe(0);
    lines = [];
    expect(run(['verify'])).toBe(0);
    expect(lines[2]).toBe('0 kill rules, 2 blocked hosts.');
    lines = [];
    expect(run(['block', 'bad.example'])).toBe(0);
    expect(lines).toStrictEqual(['bad.example was already blocked.']);
    lines = [];
    expect(run(['unblock', 'bad.example', 'never.example'])).toBe(0);
    expect(lines).toStrictEqual(['Unblocked bad.example.', 'never.example was not blocked.', 'Now sign the config again (pnpm sign-config sign) and commit both files.']);
    expect((readJson(CONFIG_FILES.source) as { blocklist: { hashes: string[] } }).blocklist.hashes).toHaveLength(1);
  });

  it('needs hosts, and refuses a bad one without changing anything', () => {
    expect(run(['block'])).toBe(1);
    expect(run(['unblock'])).toBe(1);
    expect(lines).toStrictEqual(['error: block needs at least one host', 'error: unblock needs at least one host']);
    const before = readFileSync(path.join(root, CONFIG_FILES.source), 'utf8');
    lines = [];
    expect(run(['block', 'ok.example', 'https://bad.example/'])).toBe(1);
    expect(lines).toHaveLength(1);
    expect(readFileSync(path.join(root, CONFIG_FILES.source), 'utf8')).toBe(before);
  });
});

describe('usage', () => {
  it('prints the usage for no or an unknown command', () => {
    expect(run([])).toBe(2);
    expect(lines[0]).toMatch(/^Usage:\n {2}pnpm sign-config keygen/);
    expect(run(['publish'])).toBe(2);
  });

  it('refuses unknown options, missing values and stray hosts', () => {
    expect(run(['sign', '--dev', '--force'])).toBe(1);
    expect(run(['sign', '--days'])).toBe(1);
    expect(run(['sign', '--key', '--dev'])).toBe(1);
    expect(run(['verify', 'example.com'])).toBe(1);
    expect(run(['keygen', 'x', '--out', path.join(outside, 'k')])).toBe(1);
    expect(lines).toStrictEqual([
      'error: unknown option --force',
      'error: --days needs a value',
      'error: --key needs a value',
      'error: verify takes no hosts',
      'error: keygen takes no hosts',
    ]);
    expect(existsSync(path.join(outside, 'k'))).toBe(false);
  });
});
