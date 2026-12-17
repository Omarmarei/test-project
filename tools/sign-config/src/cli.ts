/**
 * `pnpm sign-config <command>` (RELAY step 30a, docs/runbooks/config.md):
 *
 *   keygen --out <file>             a new signing seed in a file outside the repo; prints its public key
 *   pubkey --key <file>             prints a seed file's public key
 *   sign (--key <file> | --dev) [--days N]
 *                                   dates config/config.json, checks it and signs it into
 *                                   config/config.signed.json (N days, default 180, at most 400)
 *   sign --key <file> --in <draft> [--out <file>] [--days N]
 *                                   the same for a draft from the admin panel's control room (step
 *                                   94g1): signs it into --out (default: the draft's name with
 *                                   .signed.json), the file the panel's upload takes; config/ is
 *                                   left alone. Paths are relative to the repo's root.
 *   verify                         checks config/config.signed.json against config/keys.json,
 *                                   config/config.json and today's date
 *   block <host>...                 adds the hosts' hashes to config/config.json's blocklist
 *   unblock <host>...               takes them out
 *
 * The production seeds never enter the repo or a chat: keygen refuses a path inside the repo.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ConfigDoc } from '@lablo/protocol';
import {
  ConfigError,
  DAY_MS,
  DEFAULT_DAYS,
  blockHosts,
  devSeed,
  expiryProblem,
  formatSeed,
  parseKeys,
  parseSeed,
  publicKeyOf,
  signConfig,
  trustedKeys,
  unblockHosts,
  verifyConfig,
} from './config';

export interface CliEnv {
  /** The repo's root: `config/` is read and written there. */
  readonly root: string;
  readonly now: number;
  /** A fresh 32-byte seed (keygen). */
  readonly newSeed: () => Uint8Array;
  readonly log: (line: string) => void;
}

export const CONFIG_FILES = {
  source: 'config/config.json',
  signed: 'config/config.signed.json',
  keys: 'config/keys.json',
} as const;

export function defaultEnv(root: string): CliEnv {
  return { root, now: Date.now(), newSeed: () => new Uint8Array(randomBytes(32)), log: (line) => console.log(line) };
}

const USAGE = [
  'pnpm sign-config keygen --out <file outside the repo>',
  'pnpm sign-config pubkey --key <seed file>',
  'pnpm sign-config sign (--key <seed file> | --dev) [--days N]',
  'pnpm sign-config sign --key <seed file> --in <draft from the panel> [--out <file>] [--days N]',
  'pnpm sign-config verify',
  'pnpm sign-config block <host>...',
  'pnpm sign-config unblock <host>...',
];

interface Args {
  readonly flags: Map<string, string | true>;
  readonly rest: readonly string[];
}

const VALUE_FLAGS = new Set(['--out', '--key', '--days', '--in']);
const BARE_FLAGS = new Set(['--dev']);

function parseArgs(args: readonly string[]): Args {
  const flags = new Map<string, string | true>();
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (VALUE_FLAGS.has(arg)) {
      const value = args[i + 1];
      if (value === undefined || value.startsWith('--')) throw new ConfigError([`${arg} needs a value`]);
      flags.set(arg, value);
      i++;
    } else if (BARE_FLAGS.has(arg)) flags.set(arg, true);
    else if (arg.startsWith('--')) throw new ConfigError([`unknown option ${arg}`]);
    else rest.push(arg);
  }
  return { flags, rest };
}

function value(args: Args, flag: string): string | undefined {
  const found = args.flags.get(flag);
  return typeof found === 'string' ? found : undefined;
}

/** A JSON file at `full`, named `file` in the errors. */
function readJsonAt(full: string, file: string): unknown {
  let text: string;
  try {
    text = readFileSync(full, 'utf8');
  } catch {
    throw new ConfigError([`can't read ${file}`]);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ConfigError([`${file} is not JSON`]);
  }
}

function readJson(env: CliEnv, file: string): unknown {
  return readJsonAt(path.join(env.root, file), file);
}

function writeJsonAt(full: string, data: unknown): void {
  writeFileSync(full, `${JSON.stringify(data, null, 2)}\n`);
}

function writeJson(env: CliEnv, file: string, data: unknown): void {
  writeJsonAt(path.join(env.root, file), data);
}

/** `--in`'s default `--out`: `draft.json` gives `draft.signed.json`. */
export function signedNameOf(draft: string): string {
  return draft.toLowerCase().endsWith('.json') ? `${draft.slice(0, -'.json'.length)}.signed.json` : `${draft}.signed.json`;
}

/** Where `sign` reads and writes: config/'s two files, or a panel draft and its signed file. */
interface SignFiles {
  readonly source: unknown;
  /** The signed file's full path and its name in the log. */
  readonly out: string;
  readonly outName: string;
}

function signFiles(env: CliEnv, args: Args): SignFiles {
  const draft = value(args, '--in');
  const out = value(args, '--out');
  if (draft === undefined) {
    if (out !== undefined) throw new ConfigError([`sign --out needs --in <draft>: without it, sign writes ${CONFIG_FILES.signed}`]);
    return { source: readJson(env, CONFIG_FILES.source), out: path.join(env.root, CONFIG_FILES.signed), outName: CONFIG_FILES.signed };
  }
  const outName = out ?? signedNameOf(draft);
  const draftPath = path.resolve(env.root, draft);
  const outPath = path.resolve(env.root, outName);
  if (outPath === draftPath) throw new ConfigError([`--out ${outName} is the draft itself: name another file`]);
  // The bundled file is signed from config.json alone, which `verify` and CI check.
  for (const file of [CONFIG_FILES.signed, CONFIG_FILES.source, CONFIG_FILES.keys]) {
    if (outPath === path.resolve(env.root, file)) throw new ConfigError([`--out ${outName} is ${file}: a panel draft is signed into a file of its own`]);
  }
  return { source: readJsonAt(draftPath, draft), out: outPath, outName };
}

/** True when `file` is the repo's root or inside it. */
export function insideRepo(root: string, file: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(file));
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

function keygen(env: CliEnv, args: Args): void {
  const out = value(args, '--out');
  if (out === undefined) throw new ConfigError(['keygen needs --out <file outside the repo>']);
  if (insideRepo(env.root, out)) {
    throw new ConfigError([`refusing ${out}: a signing seed never goes inside the repo (it is public)`]);
  }
  const seed = env.newSeed();
  try {
    // 'wx': never overwrite a seed that exists.
    writeFileSync(path.resolve(out), formatSeed(seed), { flag: 'wx', mode: 0o600 });
  } catch {
    throw new ConfigError([`can't write ${out}: does it exist already?`]);
  }
  env.log(`Wrote a new signing seed to ${path.resolve(out)}.`);
  env.log(`Public key: ${publicKeyOf(seed)}`);
  env.log('Keep the seed in the password manager and on paper; delete this file once it is stored.');
}

function readSeed(file: string): Uint8Array {
  let text: string;
  try {
    text = readFileSync(path.resolve(file), 'utf8');
  } catch {
    throw new ConfigError([`can't read the seed file ${file}`]);
  }
  return parseSeed(text);
}

function sign(env: CliEnv, args: Args): void {
  const keyFile = value(args, '--key');
  const dev = args.flags.get('--dev') === true;
  if ((keyFile === undefined) === !dev) throw new ConfigError(['sign needs --key <seed file> or --dev (one of them)']);
  const daysText = value(args, '--days');
  const days = daysText === undefined ? DEFAULT_DAYS : Number(daysText);
  const keys = parseKeys(readJson(env, CONFIG_FILES.keys));
  const seed = keyFile === undefined ? devSeed() : readSeed(keyFile);
  const publicKey = publicKeyOf(seed);
  if (!trustedKeys(keys).includes(publicKey)) {
    throw new ConfigError([
      dev
        ? 'production keys exist in config/keys.json: the live config must be signed with one of them'
        : `this seed's public key ${publicKey} is not in config/keys.json's production keys`,
    ]);
  }
  const files = signFiles(env, args);
  const signed = signConfig(files.source, seed, env.now, days);
  // What verify checks against keys.json (the licence's token keys, step 70a), before anything is written.
  const { doc } = verifyConfig(signed, files.source, keys);
  if (!dev && doc.offer === undefined) throw new ConfigError(['offer: a production config lists the countries where Lablo is offered; without the list it is offered everywhere']);
  try {
    writeJsonAt(files.out, signed);
  } catch {
    throw new ConfigError([`can't write ${files.outName}: does its folder exist?`]);
  }
  env.log(`Signed ${files.outName} with the ${dev ? 'dev' : 'production'} key ${publicKey}.`);
  env.log(`It holds until ${new Date(env.now + days * DAY_MS).toISOString()} (${days} days).`);
  if (value(args, '--in') !== undefined) env.log("Upload it on the admin panel's control room page.");
}

function verify(env: CliEnv): void {
  const keys = parseKeys(readJson(env, CONFIG_FILES.keys));
  const verified = verifyConfig(readJson(env, CONFIG_FILES.signed), readJson(env, CONFIG_FILES.source), keys);
  const expired = expiryProblem(verified.doc, env.now);
  if (expired !== null) throw new ConfigError([expired]);
  const days = Math.floor((verified.doc.expiresAt - env.now) / DAY_MS);
  env.log(`${CONFIG_FILES.signed} is good: signed with the ${verified.signedBy} key, it matches ${CONFIG_FILES.source}.`);
  env.log(`Issued ${new Date(verified.doc.issuedAt).toISOString()}, expires ${new Date(verified.doc.expiresAt).toISOString()} (${days} days left).`);
  env.log(`${verified.doc.kill.length} kill rules, ${verified.doc.blocklist.hashes.length} blocked hosts.`);
  env.log(licenceLine(verified.doc));
  const web = webLine(verified.doc);
  if (web !== null) env.log(web);
  env.log(verified.doc.offer === undefined ? 'Offered in every country: the doc lists none.' : `Offered in ${plural(verified.doc.offer.countries.length, 'country', 'countries')}.`);
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** The licence policy in one line (step 70a). */
function licenceLine(doc: ConfigDoc): string {
  const licence = doc.licence;
  if (licence === undefined) return 'No licence policy: the lock is off on every TV.';
  const on = licence.rules.filter((rule) => rule.lock).length;
  return `Licence: ${plural(licence.rules.length, 'rule', 'rules')} (${on} with the lock on), a ${licence.trialDays}-day trial, ${licence.graceDays} days' grace offline, ${plural(licence.tokenKeys.length, 'token key', 'token keys')}.`;
}

/** The website's QR rules in one line (step 78w4b1), `null` without a licence policy. */
function webLine(doc: ConfigDoc): string | null {
  const licence = doc.licence;
  if (licence === undefined) return null;
  const web = licence.web ?? [];
  if (web.length === 0) return "The website's QR: no rules, so no TV shows it.";
  const on = web.filter((rule) => rule.on).length;
  return `The website's QR: ${plural(web.length, 'rule', 'rules')} (${on} that ${on === 1 ? 'shows' : 'show'} it).`;
}

function changeBlocklist(env: CliEnv, args: Args, block: boolean): void {
  if (args.rest.length === 0) throw new ConfigError([`${block ? 'block' : 'unblock'} needs at least one host`]);
  const change = (block ? blockHosts : unblockHosts)(readJson(env, CONFIG_FILES.source), args.rest);
  writeJson(env, CONFIG_FILES.source, change.source);
  for (const host of change.changed) env.log(`${block ? 'Blocked' : 'Unblocked'} ${host}.`);
  for (const host of change.unchanged) env.log(`${host} was ${block ? 'already blocked' : 'not blocked'}.`);
  if (change.changed.length > 0) env.log('Now sign the config again (pnpm sign-config sign) and commit both files.');
}

/** Runs one command; 0 on success, 1 with the problems logged, 2 for a usage mistake. */
export function runSignConfig(argv: readonly string[], env: CliEnv): number {
  const [command, ...rest] = argv;
  try {
    const args = parseArgs(rest);
    const noArgs = (): void => {
      if (args.rest.length > 0) throw new ConfigError([`${command} takes no hosts`]);
    };
    switch (command) {
      case 'keygen':
        noArgs();
        keygen(env, args);
        return 0;
      case 'pubkey': {
        noArgs();
        const keyFile = value(args, '--key');
        if (keyFile === undefined) throw new ConfigError(['pubkey needs --key <seed file>']);
        env.log(publicKeyOf(readSeed(keyFile)));
        return 0;
      }
      case 'sign':
        noArgs();
        sign(env, args);
        return 0;
      case 'verify':
        noArgs();
        verify(env);
        return 0;
      case 'block':
      case 'unblock':
        changeBlocklist(env, args, command === 'block');
        return 0;
      default:
        env.log(`Usage:\n  ${USAGE.join('\n  ')}`);
        return 2;
    }
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    for (const problem of error.problems) env.log(`error: ${problem}`);
    return 1;
  }
}
