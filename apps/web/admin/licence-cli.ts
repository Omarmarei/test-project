/**
 * `pnpm licence <command>` (RELAY step 71d, docs/runbooks/licence.md): the licence's admin CLI,
 * run by hand against the database `DATABASE_URL` names (ADR-016's support path).
 *
 *   voucher --kind one|home|pass|lock [--uses N] [--count M] [--yes]
 *   refund (--store samsung|paymentwall|fake --ref <ref> | --voucher <code> | --licence <number>) [--yes]
 *   reissue --order <id> [--yes]
 *   seat-remove (--code | --household <id>) (--seat <id> | --all) [--yes]
 *   removals-reset (--code | --household <id>) [--yes]
 *   lookup (--store … --ref … | --voucher <code> | --licence <number> | --code | --household <id>)
 *   forget-email [--yes]
 *
 * - **The first line names the database** (host, port and name; never the user or the password),
 *   with "(not local)" for any host but this machine's.
 * - **Writes are dry runs until `--yes`:** they print what they would change, and write nothing.
 *   A production write is Omar's word each time (global CLAUDE.md).
 * - **A voucher's code is printed once,** when it is made (a reissue's too); the row keeps its hash.
 * - **The Lablo code is asked for** (`--code` takes no value: a shell keeps its history), read as
 *   a TV reads a typed one, and turned into the household's id and label key here. Only the id
 *   reaches the database; with the key the seats' labels open, so support can tell the TVs apart.
 *   A buyer's email address (`forget-email`) is asked for too, and never printed.
 * - **Exit codes:** 0 done (a dry run too), 1 nothing found or a refusal, 2 bad arguments.
 */
import { parseArgs } from 'node:util';
import { deriveHouseholdKey, householdKeys, openSeatLabel, readBackupCode } from '@lablo/crypto';
import { bytes16, bytes32, LICENCE_SEATS_MAX, voucherCode } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import { forgetBuyerEmail } from '../src/server/buyer-mail';
import type { VoucherKind } from '../src/server/licence';
import { countingLicence, newVoucherCode, SEAT_REMOVALS, seatRemovalsAt, VOUCHER_KINDS } from '../src/server/licence';
import { pingbackOrderId } from '../src/server/stores/paymentwall';
import { normalEmail } from '../src/subscribe/email';
import type { HouseholdFound, LicenceRef, LicenceRow, ReceiptStore, ReissueOutcome, VoucherFound, WebOrderFound } from './licence-admin';
import {
  findHousehold,
  findLicences,
  findVoucher,
  findWebOrder,
  findWebOrderById,
  householdLicences,
  makeVouchers,
  RECEIPT_STORES,
  refundLicences,
  reissueOrderCode,
  reissueRefusal,
  removeSeats,
  resetSeatRemovals,
  revokeVoucher,
  seatCount,
  upgradesAlone,
  upgradesLeftAlone,
} from './licence-admin';

export const LICENCE_USAGE: string[] = [
  'pnpm licence voucher --kind one|home|pass|lock [--uses N] [--count M] [--yes]',
  '    makes M codes (1 to 500, default 1) of N uses each (1 to 1000, default 1); each code is printed once',
  'pnpm licence refund (--store samsung|paymentwall|fake --ref <ref> | --voucher <code> | --licence <number>) [--yes]',
  '    refunds a licence (its TVs lock at their next check); --voucher refunds all it gave and closes it;',
  '    an upgrade the refund leaves with no One is named, with the command that refunds it too',
  'pnpm licence reissue --order <id> [--yes]',
  '    replaces a lost code of a paid website order no TV used: the old code closes, the new one is printed once',
  'pnpm licence seat-remove (--code | --household <id>) (--seat <id> | --all) [--yes]',
  '    frees one seat of the household, or all of them (support’s removals don’t count against the TVs’)',
  'pnpm licence removals-reset (--code | --household <id>) [--yes]',
  '    forgets the household’s removals: its TVs may remove 5 TVs again in the next 30 days',
  'pnpm licence lookup (--store … --ref … | --voucher <code> | --licence <number> | --code | --household <id>)',
  '    --store paymentwall --ref also finds a website order: its dates, its code’s uses and licences',
  'pnpm licence forget-email [--yes]',
  '    deletes a buyer’s email address (asked for) from every order and household, and the reminders claimed for it',
  '',
  'Writes are dry runs until --yes. --code asks for the Lablo code: never type it on the command line.',
  'The database is DATABASE_URL, or apps/web/.env’s. docs/runbooks/licence.md has the rest.',
];

export type HouseholdRef = { readonly by: 'code' } | { readonly by: 'household'; readonly id: string };
export type LicenceTarget = LicenceRef | { readonly by: 'voucher'; readonly code: string };

export type LicenceCommand =
  | { readonly command: 'help' }
  | { readonly command: 'voucher'; readonly kind: VoucherKind; readonly uses: number; readonly count: number; readonly yes: boolean }
  | { readonly command: 'refund'; readonly target: LicenceTarget; readonly yes: boolean }
  | { readonly command: 'reissue'; readonly order: string; readonly yes: boolean }
  /** `seat` null: every seat. */
  | { readonly command: 'seat-remove'; readonly household: HouseholdRef; readonly seat: string | null; readonly yes: boolean }
  | { readonly command: 'removals-reset'; readonly household: HouseholdRef; readonly yes: boolean }
  | { readonly command: 'lookup'; readonly target: LicenceTarget | HouseholdRef }
  | { readonly command: 'forget-email'; readonly yes: boolean };

type Refused = { readonly error: string };

const COMMANDS = ['voucher', 'refund', 'reissue', 'seat-remove', 'removals-reset', 'lookup', 'forget-email'] as const;
type CommandName = (typeof COMMANDS)[number];

const OPTIONS = {
  kind: { type: 'string' },
  uses: { type: 'string' },
  count: { type: 'string' },
  yes: { type: 'boolean' },
  store: { type: 'string' },
  ref: { type: 'string' },
  voucher: { type: 'string' },
  licence: { type: 'string' },
  order: { type: 'string' },
  code: { type: 'boolean' },
  household: { type: 'string' },
  seat: { type: 'string' },
  all: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const;

/** The options that take a value: `--household -abc…` is legal (base64url ids and references may start with a dash). */
const VALUE_OPTIONS = new Set(Object.keys(OPTIONS).filter((name) => OPTIONS[name as keyof typeof OPTIONS].type === 'string').map((name) => `--${name}`));

/** `--name value` as `--name=value`, so Node's parseArgs takes a value that starts with a dash as it is. */
function joinValues(argv: readonly string[]): string[] {
  const joined: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (VALUE_OPTIONS.has(arg) && i + 1 < argv.length) {
      joined.push(`${arg}=${argv[i + 1]!}`);
      i++;
    } else {
      joined.push(arg);
    }
  }
  return joined;
}

type Values = { -readonly [K in keyof typeof OPTIONS]?: (typeof OPTIONS)[K]['type'] extends 'string' ? string : boolean };

const ALLOWED: Readonly<Record<CommandName, readonly string[]>> = {
  voucher: ['kind', 'uses', 'count', 'yes'],
  refund: ['store', 'ref', 'voucher', 'licence', 'yes'],
  reissue: ['order', 'yes'],
  'seat-remove': ['code', 'household', 'seat', 'all', 'yes'],
  'removals-reset': ['code', 'household', 'yes'],
  lookup: ['store', 'ref', 'voucher', 'licence', 'code', 'household'],
  'forget-email': ['yes'],
};

const USES_MAX = 1000;
const COUNT_MAX = 500;
const REF_MAX_CHARS = 256;
/** Postgres's largest bigint: a licence's number. */
const LICENCE_ID_MAX = 9223372036854775807n;

/** A new voucher code: `licence.ts`'s (a website order makes them too, step 78w2). */
export { newVoucherCode };

/** A voucher code as typed: spaces and dashes dropped, lower case read as upper, I and L as 1, O as 0. */
export function readVoucherCode(typed: string): string | null {
  let code = '';
  for (const char of typed) {
    if (char === ' ' || char === '-' || char === '\t' || char === '\n') continue;
    const upper = char.toUpperCase();
    code += upper === 'I' || upper === 'L' ? '1' : upper === 'O' ? '0' : upper;
  }
  return voucherCode.safeParse(code).success ? code : null;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The run's first line: the database's host, port and name, never its user or password. */
export function databaseLine(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('DATABASE_URL isn’t a database URL');
  }
  const port = parsed.port === '' ? '5432' : parsed.port;
  return `database: ${parsed.hostname}:${port}${parsed.pathname}${LOCAL_HOSTS.has(parsed.hostname) ? '' : ' (not local)'}`;
}

/** 1 when absent; else 1 to `max`, written plainly. */
function wholeNumber(text: string | undefined, max: number): number | null {
  if (text === undefined) return 1;
  if (!/^[1-9][0-9]*$/.test(text)) return null;
  const n = Number(text);
  return n <= max ? n : null;
}

function isCommand(name: string | undefined): name is CommandName {
  return (COMMANDS as readonly (string | undefined)[]).includes(name);
}

/** The licence, voucher or household one target option names, or 'needs' when there isn't exactly one. */
function targetOf(values: Values): LicenceTarget | HouseholdRef | 'needs' | Refused {
  const given: string[] = [];
  if (values.store !== undefined || values.ref !== undefined) given.push('receipt');
  if (values.voucher !== undefined) given.push('voucher');
  if (values.licence !== undefined) given.push('licence');
  if (values.code === true) given.push('code');
  if (values.household !== undefined) given.push('household');
  if (given.length !== 1) return 'needs';
  if (values.voucher !== undefined) {
    const code = readVoucherCode(values.voucher);
    return code === null ? { error: '--voucher is a voucher’s 12 characters' } : { by: 'voucher', code };
  }
  if (values.licence !== undefined) {
    const id = /^[1-9][0-9]{0,18}$/.test(values.licence) ? BigInt(values.licence) : null;
    return id === null || id > LICENCE_ID_MAX ? { error: '--licence is a licence’s number' } : { by: 'licence', id };
  }
  if (values.code === true) return { by: 'code' };
  if (values.household !== undefined) return householdIdOf(values.household);
  if (values.store === undefined || values.ref === undefined) return 'needs';
  if (!(RECEIPT_STORES as readonly string[]).includes(values.store)) return { error: '--store is samsung, paymentwall or fake' };
  if (values.ref.length === 0 || values.ref.length > REF_MAX_CHARS) return { error: '--ref is 1 to 256 characters' };
  return { by: 'receipt', store: values.store as ReceiptStore, ref: values.ref };
}

function householdIdOf(id: string): HouseholdRef | Refused {
  return bytes32.safeParse(id).success ? { by: 'household', id } : { error: '--household is a household’s id (43 characters)' };
}

/** The command the arguments ask for, or why they can't be run. */
export function parseLicenceArgs(argv: readonly string[]): LicenceCommand | Refused {
  let values: Values;
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({ args: joinValues(argv), options: OPTIONS, allowPositionals: true, strict: true }));
  } catch (error) {
    return { error: (error as Error).message };
  }
  if (argv.length === 0 || values.help === true) return { command: 'help' };
  const [command, ...extra] = positionals;
  if (!isCommand(command)) return { error: 'unknown command: voucher, refund, reissue, seat-remove, removals-reset, lookup or forget-email' };
  if (extra.length > 0) return { error: 'one command, then its options (--code takes no value: the CLI asks for the code)' };
  for (const name of Object.keys(values)) if (!ALLOWED[command].includes(name)) return { error: `--${name} doesn’t go with ${command}` };
  const yes = values.yes === true;

  if (command === 'voucher') {
    const kind = (VOUCHER_KINDS as readonly string[]).includes(values.kind ?? '') ? (values.kind as VoucherKind) : null;
    if (kind === null) return { error: 'voucher needs --kind one, home, pass or lock' };
    const uses = wholeNumber(values.uses, USES_MAX);
    if (uses === null) return { error: '--uses is a whole number from 1 to 1000' };
    const count = wholeNumber(values.count, COUNT_MAX);
    if (count === null) return { error: '--count is a whole number from 1 to 500' };
    return { command, kind, uses, count, yes };
  }
  if (command === 'reissue') {
    if (values.order === undefined) return { error: 'reissue needs --order <id>' };
    const order = pingbackOrderId(values.order);
    return order === null ? { error: '--order is an order’s id: o and 32 lowercase hex characters' } : { command, order, yes };
  }
  if (command === 'seat-remove') {
    if ((values.code === true) === (values.household !== undefined)) return { error: 'seat-remove needs --code or --household' };
    if ((values.seat !== undefined) === (values.all === true)) return { error: 'seat-remove needs --seat <id> or --all' };
    const household = values.code === true ? ({ by: 'code' } as const) : householdIdOf(values.household!);
    if ('error' in household) return household;
    if (values.seat !== undefined && !bytes16.safeParse(values.seat).success) return { error: '--seat is a seat’s id (22 characters)' };
    return { command, household, seat: values.seat ?? null, yes };
  }
  if (command === 'forget-email') return { command, yes };
  if (command === 'removals-reset') {
    if ((values.code === true) === (values.household !== undefined)) return { error: 'removals-reset needs --code or --household' };
    const household = values.code === true ? ({ by: 'code' } as const) : householdIdOf(values.household!);
    return 'error' in household ? household : { command, household, yes };
  }
  const target = targetOf(values);
  if (target === 'needs') {
    return { error: command === 'refund' ? 'refund needs one of --store with --ref, --voucher or --licence' : 'lookup needs one of --store with --ref, --voucher, --licence, --code or --household' };
  }
  if ('error' in target) return target;
  // ALLOWED keeps --code and --household off a refund, so its target is a licence's or a voucher's.
  return command === 'refund' ? { command, target: target as LicenceTarget, yes } : { command, target };
}

export interface CliIo {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  /** Asks for a line on the terminal: the Lablo code, or a buyer's email address. */
  readonly ask: (prompt: string) => Promise<string>;
  readonly now: () => number;
  /** `n` random bytes: a voucher's code. */
  readonly random: (n: number) => Uint8Array;
  /** The site's `LABLO_MAIL_SECRET`, for `forget-email --yes` (the reminders keep an address's keyed hash). */
  readonly mailSecret?: () => string | undefined;
}

export interface LicenceConnection {
  readonly url: string;
  readonly client: PrismaClient;
  readonly close: () => Promise<void>;
}

const DRY_RUN = 'Nothing written: run again with --yes to write.';

const iso = (date: Date): string => date.toISOString();

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * The licences, one line each. A One names the TV it covers first while that TV is on its code
 * (decision 20, Q1): by its seat when `seats` (the household's, by `tvIdHash`) has it, else by its
 * `tvIdHash`. An upgrade in `alone` (`upgradesAlone`, step 90c1) says it counts for nothing, with
 * the command that refunds it.
 */
function licenceLines(rows: readonly LicenceRow[], seats: ReadonlyMap<string, string> = new Map(), alone: ReadonlySet<bigint> = new Set()): string[] {
  return [
    `licences: ${rows.length}`,
    ...rows.map((row) => {
      const parts = [`licence ${row.id}: ${row.kind} (${row.store})`, `given ${iso(row.createdAt)}`];
      if (row.until !== null) parts.push(`until ${iso(row.until)}`);
      if (row.refundedAt !== null) parts.push(`refunded ${iso(row.refundedAt)}`);
      if (row.kind === 'one' && row.coveredTvIdHash !== null) {
        const seat = seats.get(row.coveredTvIdHash);
        parts.push(seat === undefined ? `covers TV ${row.coveredTvIdHash} first` : `covers seat ${seat} first`);
      }
      parts.push(row.householdId === null ? 'a TV with no household' : `household ${row.householdId}`);
      if (alone.has(row.id)) parts.push(`no One beside it, so it counts for nothing: pnpm licence refund --licence ${row.id}`);
      return `  ${parts.join(', ')}`;
    }),
  ];
}

/**
 * After a refund's line: each upgrade it leaves (or would leave) with no One of its owner beside
 * it, so counting for nothing, and the command that refunds it too.
 */
function upgradeLines(rows: readonly LicenceRow[], done: boolean): string[] {
  return rows.map((row) => `  licence ${row.id}: upgrade (${row.store}) ${done ? 'is' : 'would be'} left with no One, so it counts for nothing: pnpm licence refund --licence ${row.id}`);
}

/** A voucher kind as the CLI says it: the products by their names (decision 20), the rest as typed. */
const VOUCHER_NAMES: Readonly<Record<VoucherKind, string>> = { one: 'One', home: 'Home', pass: 'pass', lock: 'lock' };

function voucherLines(found: VoucherFound): string[] {
  return [`voucher: ${found.kind}, uses ${found.uses} of ${found.maxUses}, made ${iso(found.createdAt)}`, ...licenceLines(found.licences)];
}

/**
 * A website order (step 78w2): its kind and dates, its code's voucher (never the code) and the
 * licences it gave. A voucher made after the payment is a reissue's (step 78w3b). A code locked
 * to a country (step 90e) says so, for the buyer whose TV is refused.
 */
function webOrderLines(found: WebOrderFound): string[] {
  const dates = [`made ${iso(found.createdAt)}`, found.paidAt === null ? 'not paid' : `paid ${iso(found.paidAt)}`];
  if (found.refundedAt !== null) dates.push(`refunded ${iso(found.refundedAt)}`);
  let voucher = 'none (no payment came)';
  if (found.voucher !== null) {
    voucher = `uses ${found.voucher.uses} of ${found.voucher.maxUses}`;
    if (found.paidAt !== null && found.voucher.createdAt > found.paidAt) voucher += `, reissued ${iso(found.voucher.createdAt)}`;
    if (found.refundedAt !== null) voucher += ', closed by the refund';
  }
  const locked = found.lockedTo === null ? [] : [`its code works only on TVs in ${found.lockedTo}`];
  return [`website order ${found.id}: ${found.kind}, ${dates.join(', ')}`, `its code’s voucher: ${voucher}`, ...locked, ...licenceLines(found.licences)];
}

/** How many of the household's removals count at `now`, and when one more is allowed once they are all used (step 78x4). */
function removalsLine(found: HouseholdFound, now: number): string {
  const { counted, until } = seatRemovalsAt(found.seatRemovals, now);
  return `removals in the last 30 days: ${counted.length} of ${SEAT_REMOVALS.limit}${until === null ? '' : `, one more from ${iso(new Date(until))}`}`;
}

/** The household, its seats and its removals; each label opened with `labelKey` when the code was given. */
function householdLines(found: HouseholdFound, labelKey: Uint8Array | null, now: number): string[] {
  return [
    `household ${found.id}, made ${iso(found.createdAt)}`,
    `seats: ${found.seats.length} of ${LICENCE_SEATS_MAX}`,
    ...found.seats.map((seat) => {
      const opened = labelKey === null ? null : openSeatLabel({ nonce: seat.labelNonce, ct: seat.labelCt }, labelKey);
      const label = labelKey === null ? '(sealed)' : opened === null ? '(doesn’t open with this code)' : JSON.stringify(opened);
      return `  seat ${seat.id}: ${label}, added ${iso(seat.addedAt)}, last seen ${iso(seat.seenAt)}`;
    }),
    removalsLine(found, now),
  ];
}

function refunds(n: number, already: number): string {
  return `${plural(n, 'licence')}${already === 0 ? '' : ` (${already} refunded already keep${already === 1 ? 's' : ''} the first date)`}`;
}

/** What a refund that changed licences adds: when the TVs see it. */
function lockNote(refunded: number): string {
  return refunded === 0 ? '' : ' The TVs lock at their next check.';
}

/** What counts now among the licences (not refunded; passes stacked), as the token would say. */
function countsNow(rows: readonly LicenceRow[], now: number): string {
  const licence = countingLicence(
    rows.filter((row) => row.refundedAt === null),
    now,
  );
  if (licence === null) return 'nothing';
  return licence.kind === 'pass' ? `a pass until ${iso(new Date(licence.until))}` : licence.kind;
}

async function makeCommand(command: Extract<LicenceCommand, { command: 'voucher' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const what = `${plural(command.count, `${VOUCHER_NAMES[command.kind]} voucher`)} of ${plural(command.uses, 'use')}${command.count === 1 ? '' : ' each'}`;
  if (!command.yes) {
    io.out(`Dry run: would make ${what}.`);
    io.out(DRY_RUN);
    return 0;
  }
  const codes = Array.from({ length: command.count }, () => newVoucherCode(io.random));
  await makeVouchers(client, codes, command.kind, command.uses, io.now());
  io.out(`Made ${what}. Shown this once:`);
  for (const code of codes) io.out(`  ${code}`);
  return 0;
}

async function refundCommand(command: Extract<LicenceCommand, { command: 'refund' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const { target } = command;
  if (target.by === 'voucher') {
    const found = await findVoucher(client, target.code);
    if (found === null) {
      io.err('No such voucher.');
      return 1;
    }
    for (const line of voucherLines(found)) io.out(line);
    const ids = found.licences.map((row) => row.id);
    const already = found.licences.filter((row) => row.refundedAt !== null).length;
    if (!command.yes) {
      io.out(`Dry run: would refund ${refunds(found.licences.length - already, already)} and close the voucher.`);
      for (const line of upgradeLines(await upgradesLeftAlone(client, ids), false)) io.out(line);
      io.out(DRY_RUN);
      return 0;
    }
    const refunded = await revokeVoucher(client, target.code, io.now());
    io.out(`Refunded ${refunds(refunded, already)} and closed the voucher.${lockNote(refunded)}`);
    for (const line of upgradeLines(await upgradesLeftAlone(client, ids), true)) io.out(line);
    return 0;
  }
  const rows = await findLicences(client, target);
  if (rows.length === 0) {
    io.err('No licence found.');
    return 1;
  }
  for (const line of licenceLines(rows, new Map(), await upgradesAlone(client, rows))) io.out(line);
  const ids = rows.map((row) => row.id);
  const already = rows.filter((row) => row.refundedAt !== null).length;
  if (!command.yes) {
    io.out(`Dry run: would refund ${refunds(rows.length - already, already)}.`);
    for (const line of upgradeLines(await upgradesLeftAlone(client, ids), false)) io.out(line);
    io.out(DRY_RUN);
    return 0;
  }
  const refunded = await refundLicences(client, ids, io.now());
  io.out(`Refunded ${refunds(refunded, already)}.${lockNote(refunded)}`);
  for (const line of upgradeLines(await upgradesLeftAlone(client, ids), true)) io.out(line);
  return 0;
}

/** Why a reissue was refused, as support reads it. */
const REISSUE_REFUSED: Readonly<Record<Exclude<ReissueOutcome, 'reissued'>, string>> = {
  none: 'No such order.',
  unpaid: 'Refused: no payment for this order has reached Lablo, so it has no code to replace.',
  refunded: 'Refused: the order was refunded, so its code stays closed.',
  used: 'Refused: its code was used (its uses and licences are above), so a new one would be a second licence.',
};

/**
 * Replaces a website buyer's lost code (step 78w3b): the order's lines, then a dry run, or the
 * transaction and the new code printed once. Refused (1) for an order unknown, unpaid, refunded
 * or whose code was used, by what it shows and again by what the transaction finds under its locks.
 */
async function reissueCommand(command: Extract<LicenceCommand, { command: 'reissue' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const found = await findWebOrderById(client, command.order);
  if (found === null) {
    io.err(REISSUE_REFUSED.none);
    return 1;
  }
  for (const line of webOrderLines(found)) io.out(line);
  const refusal = reissueRefusal(found);
  if (refusal !== null) {
    io.err(REISSUE_REFUSED[refusal]);
    return 1;
  }
  if (!command.yes) {
    io.out('Dry run: would replace its code with a new one; the old code would stop working.');
    io.out(DRY_RUN);
    return 0;
  }
  const code = newVoucherCode(io.random);
  const outcome = await reissueOrderCode(client, found.id, code, io.now());
  if (outcome !== 'reissued') {
    io.err(REISSUE_REFUSED[outcome]);
    return 1;
  }
  io.out('Replaced its code: the old one no longer works. The new code, shown this once:');
  io.out(`  ${code}`);
  return 0;
}

/** The shortest mail secret the site takes (`createMailSetup`). */
const MAIL_SECRET_MIN = 32;

/**
 * `forget-email` (decision 16, step 87e1): every `BuyerMail` row with an address (asked for, and
 * never printed), and the reminders claimed for it, as the mails' stop link deletes them. Its
 * mails' links stop working, and "Lost your code?" ends for it. The reminders keep the address's
 * keyed hash, so the write needs the site's LABLO_MAIL_SECRET; a dry run doesn't.
 */
async function forgetEmailCommand(command: Extract<LicenceCommand, { command: 'forget-email' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const email = normalEmail(await io.ask('Email address: '));
  if (email === null) {
    io.err('That isn’t an email address.');
    return 1;
  }
  const rows = await client.buyerMail.count({ where: { email } });
  if (rows === 0) {
    io.err('No buyer rows with this address.');
    return 1;
  }
  io.out(`buyer rows with this address: ${rows}`);
  if (!command.yes) {
    io.out('Dry run: would delete them and the reminders claimed for this address.');
    io.out(DRY_RUN);
    return 0;
  }
  const secret = io.mailSecret?.();
  if (secret === undefined || secret.length < MAIL_SECRET_MIN) {
    io.err('Refused: forget-email --yes needs the site’s LABLO_MAIL_SECRET (the reminders keep the address’s keyed hash).');
    return 1;
  }
  const gone = await client.$transaction((tx) => forgetBuyerEmail(tx, email, secret));
  io.out(`Deleted ${plural(gone, 'buyer row')} and the reminders claimed for this address.`);
  return 0;
}

/** The household a code (asked for) or an id names, with the label key for a code; else the exit code. */
async function householdOf(ref: HouseholdRef, client: PrismaClient, io: CliIo): Promise<{ readonly found: HouseholdFound; readonly labelKey: Uint8Array | null } | number> {
  let householdId: string;
  let labelKey: Uint8Array | null = null;
  if (ref.by === 'code') {
    const code = readBackupCode(await io.ask('Lablo code: '));
    if (code === null) {
      io.err('That isn’t a Lablo code.');
      return 1;
    }
    const keys = householdKeys(await deriveHouseholdKey(code));
    householdId = keys.householdId;
    labelKey = keys.labelKey;
  } else {
    householdId = ref.id;
  }
  const found = await findHousehold(client, householdId);
  if (found === null) {
    io.err('No such household.');
    return 1;
  }
  return { found, labelKey };
}

async function seatRemoveCommand(command: Extract<LicenceCommand, { command: 'seat-remove' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const home = await householdOf(command.household, client, io);
  if (typeof home === 'number') return home;
  for (const line of householdLines(home.found, home.labelKey, io.now())) io.out(line);
  const { seat } = command;
  if (seat !== null && !home.found.seats.some((row) => row.id === seat)) {
    io.err('No such seat in this household.');
    return 1;
  }
  if (!command.yes) {
    io.out(`Dry run: would remove ${seat === null ? `all ${plural(home.found.seats.length, 'seat')}` : `seat ${seat}`}.`);
    io.out(DRY_RUN);
    return 0;
  }
  const gone = await removeSeats(client, home.found.id, seat);
  if (seat !== null && gone === 0) {
    io.err('No such seat in this household.');
    return 1;
  }
  io.out(`Removed ${seat === null ? `all ${plural(gone, 'seat')}` : `seat ${seat}`}. Trials and licences stay.`);
  return 0;
}

/** `removals-reset` (step 78x4): the household's lines, then its removals forgotten with --yes. */
async function removalsResetCommand(command: Extract<LicenceCommand, { command: 'removals-reset' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const home = await householdOf(command.household, client, io);
  if (typeof home === 'number') return home;
  const now = io.now();
  for (const line of householdLines(home.found, home.labelKey, now)) io.out(line);
  const forgotten = plural(seatRemovalsAt(home.found.seatRemovals, now).counted.length, 'removal');
  if (!command.yes) {
    io.out(`Dry run: would forget ${forgotten}.`);
    io.out(DRY_RUN);
    return 0;
  }
  await resetSeatRemovals(client, home.found.id);
  io.out(`Forgot ${forgotten}. Its TVs may remove ${SEAT_REMOVALS.limit} in the next 30 days.`);
  return 0;
}

async function lookupCommand(command: Extract<LicenceCommand, { command: 'lookup' }>, client: PrismaClient, io: CliIo): Promise<number> {
  const { target } = command;
  if (target.by === 'code' || target.by === 'household') {
    const home = await householdOf(target, client, io);
    if (typeof home === 'number') return home;
    const licences = await householdLicences(client, home.found.id);
    const seats = new Map(home.found.seats.map((seat) => [seat.tvIdHash, seat.id]));
    for (const line of [...householdLines(home.found, home.labelKey, io.now()), ...licenceLines(licences, seats, await upgradesAlone(client, licences))]) io.out(line);
    io.out(`counts now: ${countsNow(licences, io.now())}`);
    return 0;
  }
  if (target.by === 'voucher') {
    const found = await findVoucher(client, target.code);
    if (found === null) {
      io.err('No such voucher.');
      return 1;
    }
    for (const line of voucherLines(found)) io.out(line);
    return 0;
  }
  const rows = await findLicences(client, target);
  // A Paymentwall `ref` pays a household's licence (the LG) or a website order (step 78w2).
  const order = rows.length === 0 && target.by === 'receipt' && target.store === 'paymentwall' ? await findWebOrder(client, target.ref) : null;
  if (order !== null) {
    for (const line of webOrderLines(order)) io.out(line);
    return 0;
  }
  if (rows.length === 0) {
    io.err(target.by === 'receipt' && target.store === 'paymentwall' ? 'No licence or website order found.' : 'No licence found.');
    return 1;
  }
  for (const line of licenceLines(rows, new Map(), await upgradesAlone(client, rows))) io.out(line);
  for (const row of rows) {
    if (row.householdId !== null) io.out(`household ${row.householdId}: ${await seatCount(client, row.householdId)} of ${LICENCE_SEATS_MAX} seats`);
  }
  return 0;
}

/**
 * Runs `pnpm licence <argv>`: the usage for help (2 for bad arguments, connecting to nothing),
 * else the database's line and the command. Every error ends the run with its message and 1.
 */
export async function runLicenceCli(argv: readonly string[], io: CliIo, connect: () => LicenceConnection | Promise<LicenceConnection>): Promise<number> {
  const command = parseLicenceArgs(argv);
  if ('error' in command) {
    for (const line of [command.error, '', ...LICENCE_USAGE]) io.err(line);
    return 2;
  }
  if (command.command === 'help') {
    for (const line of LICENCE_USAGE) io.out(line);
    return 0;
  }
  let connection: LicenceConnection;
  try {
    connection = await connect();
  } catch (error) {
    io.err((error as Error).message);
    return 1;
  }
  try {
    io.out(databaseLine(connection.url));
    if (command.command === 'voucher') return await makeCommand(command, connection.client, io);
    if (command.command === 'refund') return await refundCommand(command, connection.client, io);
    if (command.command === 'reissue') return await reissueCommand(command, connection.client, io);
    if (command.command === 'seat-remove') return await seatRemoveCommand(command, connection.client, io);
    if (command.command === 'removals-reset') return await removalsResetCommand(command, connection.client, io);
    if (command.command === 'forget-email') return await forgetEmailCommand(command, connection.client, io);
    return await lookupCommand(command, connection.client, io);
  } catch (error) {
    io.err((error as Error).message);
    return 1;
  } finally {
    await connection.close();
  }
}
