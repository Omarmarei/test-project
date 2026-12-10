import { licencePolicy, voucherCode } from '@lablo/protocol';
import { describe, expect, it, vi } from 'vitest';
import type { CliIo, LicenceConnection } from '../admin/licence-cli';
import { databaseLine, LICENCE_USAGE, newVoucherCode, parseLicenceArgs, readVoucherCode, runLicenceCli } from '../admin/licence-cli';
import { LOCK_VOUCHER_BACK_MS, VOUCHER_KINDS } from '../src/server/licence';
import { storeRefHash } from '../src/server/stores/products';

/**
 * `pnpm licence`'s arguments, codes and database line (RELAY step 71d), with no database: the
 * commands themselves run against Postgres in licence-admin.web.test.ts.
 */

const HOUSEHOLD = 'A'.repeat(43);
const SEAT = `${'B'.repeat(21)}Q`;
const ORDER = `o${'0123456789abcdef'.repeat(2)}`;

describe('the arguments', () => {
  it('give the usage for nothing, --help or -h', () => {
    expect(parseLicenceArgs([])).toStrictEqual({ command: 'help' });
    expect(parseLicenceArgs(['--help'])).toStrictEqual({ command: 'help' });
    expect(parseLicenceArgs(['-h'])).toStrictEqual({ command: 'help' });
    expect(parseLicenceArgs(['lookup', '--help'])).toStrictEqual({ command: 'help' });
  });

  it('make vouchers: a kind, then uses and count (1 each by default), a dry run unless --yes', () => {
    expect(parseLicenceArgs(['voucher', '--kind', 'home'])).toStrictEqual({ command: 'voucher', kind: 'home', uses: 1, count: 1, yes: false });
    expect(parseLicenceArgs(['voucher', '--kind', 'one', '--count', '3'])).toStrictEqual({ command: 'voucher', kind: 'one', uses: 1, count: 3, yes: false });
    expect(parseLicenceArgs(['voucher', '--kind', 'pass', '--uses', '1000', '--count', '500', '--yes'])).toStrictEqual({ command: 'voucher', kind: 'pass', uses: 1000, count: 500, yes: true });
    expect(parseLicenceArgs(['voucher', '--kind', 'lock', '--uses', '7'])).toStrictEqual({ command: 'voucher', kind: 'lock', uses: 7, count: 1, yes: false });
  });

  it('refuse a voucher with no kind, another kind, or uses and counts out of range', () => {
    const kind = { error: 'voucher needs --kind one, home, pass or lock' };
    expect(parseLicenceArgs(['voucher'])).toStrictEqual(kind);
    expect(parseLicenceArgs(['voucher', '--kind', 'reviewer'])).toStrictEqual(kind);
    // Decision 20: `lifetime` is gone (Home took its place), and an upgrade is never a voucher.
    expect(parseLicenceArgs(['voucher', '--kind', 'lifetime'])).toStrictEqual(kind);
    expect(parseLicenceArgs(['voucher', '--kind', 'upgrade'])).toStrictEqual(kind);
    const uses = { error: '--uses is a whole number from 1 to 1000' };
    for (const value of ['0', '1001', '1.5', '01', '-1', '', 'x']) expect(parseLicenceArgs(['voucher', '--kind', 'home', `--uses=${value}`])).toStrictEqual(uses);
    const count = { error: '--count is a whole number from 1 to 500' };
    for (const value of ['0', '501', '2e2']) expect(parseLicenceArgs(['voucher', '--kind', 'home', '--count', value])).toStrictEqual(count);
    expect(parseLicenceArgs(['voucher', '--kind', 'home', '--uses', '999', '--count', '499'])).toMatchObject({ uses: 999, count: 499 });
  });

  it('refund by a store’s reference, a voucher or a licence’s number', () => {
    expect(parseLicenceArgs(['refund', '--store', 'samsung', '--ref', 'INV-1'])).toStrictEqual({ command: 'refund', target: { by: 'receipt', store: 'samsung', ref: 'INV-1' }, yes: false });
    expect(parseLicenceArgs(['refund', '--store', 'paymentwall', '--ref', 'r'.repeat(256), '--yes'])).toStrictEqual({ command: 'refund', target: { by: 'receipt', store: 'paymentwall', ref: 'r'.repeat(256) }, yes: true });
    expect(parseLicenceArgs(['refund', '--store', 'fake', '--ref', 'a b'])).toMatchObject({ target: { by: 'receipt', store: 'fake', ref: 'a b' } });
    expect(parseLicenceArgs(['refund', '--voucher', '7k3m-9qzt 2w4x'])).toStrictEqual({ command: 'refund', target: { by: 'voucher', code: '7K3M9QZT2W4X' }, yes: false });
    expect(parseLicenceArgs(['refund', '--licence', '12'])).toStrictEqual({ command: 'refund', target: { by: 'licence', id: 12n }, yes: false });
    expect(parseLicenceArgs(['refund', '--licence', '9223372036854775807'])).toMatchObject({ target: { by: 'licence', id: 9223372036854775807n } });
  });

  it('refuse a refund with no target, two targets, or a malformed one', () => {
    const needs = { error: 'refund needs one of --store with --ref, --voucher or --licence' };
    expect(parseLicenceArgs(['refund'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['refund', '--store', 'samsung'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['refund', '--ref', 'INV-1'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['refund', '--voucher', '7K3M9QZT2W4X', '--licence', '1'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['refund', '--store', 'samsung', '--ref', 'INV-1', '--licence', '1'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['refund', '--store', 'voucher', '--ref', 'x'])).toStrictEqual({ error: '--store is samsung, paymentwall or fake' });
    for (const ref of ['', 'r'.repeat(257)]) expect(parseLicenceArgs(['refund', '--store', 'samsung', `--ref=${ref}`])).toStrictEqual({ error: '--ref is 1 to 256 characters' });
    for (const code of ['7K3M9QZT2W4', '7K3M9QZT2W4XY', '7K3M9QZT2W4U', '7K3M9QZT2W4!']) expect(parseLicenceArgs(['refund', '--voucher', code])).toStrictEqual({ error: '--voucher is a voucher’s 12 characters' });
    for (const id of ['0', '012', '1.0', '-1', 'x', '1'.repeat(20), '9223372036854775808']) expect(parseLicenceArgs(['refund', `--licence=${id}`])).toStrictEqual({ error: '--licence is a licence’s number' });
  });

  it('remove a seat, or all, of the household a code or an id names', () => {
    expect(parseLicenceArgs(['seat-remove', '--code', '--seat', SEAT])).toStrictEqual({ command: 'seat-remove', household: { by: 'code' }, seat: SEAT, yes: false });
    expect(parseLicenceArgs(['seat-remove', '--household', HOUSEHOLD, '--all', '--yes'])).toStrictEqual({ command: 'seat-remove', household: { by: 'household', id: HOUSEHOLD }, seat: null, yes: true });
  });

  it('refuse a seat removal without one household and one seat (or --all)', () => {
    expect(parseLicenceArgs(['seat-remove', '--all'])).toStrictEqual({ error: 'seat-remove needs --code or --household' });
    expect(parseLicenceArgs(['seat-remove', '--code', '--household', HOUSEHOLD, '--all'])).toStrictEqual({ error: 'seat-remove needs --code or --household' });
    expect(parseLicenceArgs(['seat-remove', '--code'])).toStrictEqual({ error: 'seat-remove needs --seat <id> or --all' });
    expect(parseLicenceArgs(['seat-remove', '--code', '--seat', SEAT, '--all'])).toStrictEqual({ error: 'seat-remove needs --seat <id> or --all' });
    expect(parseLicenceArgs(['seat-remove', '--household', 'A'.repeat(42), '--all'])).toStrictEqual({ error: '--household is a household’s id (43 characters)' });
    expect(parseLicenceArgs(['seat-remove', '--household', `${'A'.repeat(42)}=`, '--all'])).toStrictEqual({ error: '--household is a household’s id (43 characters)' });
    expect(parseLicenceArgs(['seat-remove', '--code', '--seat', 'B'.repeat(23)])).toStrictEqual({ error: '--seat is a seat’s id (22 characters)' });
  });

  it('reset the removals of the household a code or an id names (step 78x4), and refuse anything else', () => {
    expect(parseLicenceArgs(['removals-reset', '--code'])).toStrictEqual({ command: 'removals-reset', household: { by: 'code' }, yes: false });
    expect(parseLicenceArgs(['removals-reset', '--household', HOUSEHOLD, '--yes'])).toStrictEqual({ command: 'removals-reset', household: { by: 'household', id: HOUSEHOLD }, yes: true });
    expect(parseLicenceArgs(['removals-reset', '--yes'])).toStrictEqual({ error: 'removals-reset needs --code or --household' });
    expect(parseLicenceArgs(['removals-reset', '--code', '--household', HOUSEHOLD])).toStrictEqual({ error: 'removals-reset needs --code or --household' });
    expect(parseLicenceArgs(['removals-reset', '--household', 'A'.repeat(42)])).toStrictEqual({ error: '--household is a household’s id (43 characters)' });
    expect(parseLicenceArgs(['removals-reset', '--code', '--all'])).toStrictEqual({ error: '--all doesn’t go with removals-reset' });
    expect(parseLicenceArgs(['removals-reset', '--code', '--seat', SEAT])).toStrictEqual({ error: '--seat doesn’t go with removals-reset' });
  });

  it('look up by any of the five', () => {
    expect(parseLicenceArgs(['lookup', '--voucher', '7K3M9QZT2W4X'])).toStrictEqual({ command: 'lookup', target: { by: 'voucher', code: '7K3M9QZT2W4X' } });
    expect(parseLicenceArgs(['lookup', '--store', 'samsung', '--ref', 'INV-1'])).toStrictEqual({ command: 'lookup', target: { by: 'receipt', store: 'samsung', ref: 'INV-1' } });
    expect(parseLicenceArgs(['lookup', '--licence', '3'])).toStrictEqual({ command: 'lookup', target: { by: 'licence', id: 3n } });
    expect(parseLicenceArgs(['lookup', '--code'])).toStrictEqual({ command: 'lookup', target: { by: 'code' } });
    expect(parseLicenceArgs(['lookup', '--household', HOUSEHOLD])).toStrictEqual({ command: 'lookup', target: { by: 'household', id: HOUSEHOLD } });
    const needs = { error: 'lookup needs one of --store with --ref, --voucher, --licence, --code or --household' };
    expect(parseLicenceArgs(['lookup'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['lookup', '--code', '--voucher', '7K3M9QZT2W4X'])).toStrictEqual(needs);
    expect(parseLicenceArgs(['lookup', '--household', HOUSEHOLD, '--licence', '3'])).toStrictEqual(needs);
  });

  it('take a value that starts with a dash as it is (a base64url id or a reference may)', () => {
    const dashed = `-${'A'.repeat(42)}`;
    const seat = `-${'B'.repeat(20)}Q`;
    expect(parseLicenceArgs(['lookup', '--household', dashed])).toStrictEqual({ command: 'lookup', target: { by: 'household', id: dashed } });
    expect(parseLicenceArgs(['seat-remove', '--household', dashed, '--seat', seat])).toStrictEqual({ command: 'seat-remove', household: { by: 'household', id: dashed }, seat, yes: false });
    expect(parseLicenceArgs(['refund', '--store', 'paymentwall', '--ref', '-r1', '--yes'])).toStrictEqual({ command: 'refund', target: { by: 'receipt', store: 'paymentwall', ref: '-r1' }, yes: true });
    expect(parseLicenceArgs(['lookup', `--household=${dashed}`])).toStrictEqual({ command: 'lookup', target: { by: 'household', id: dashed } });
    // A flag never takes the next argument.
    expect(parseLicenceArgs(['seat-remove', '--code', '--all', '--yes'])).toStrictEqual({ command: 'seat-remove', household: { by: 'code' }, seat: null, yes: true });
  });

  it('reissue a website order’s code by the order’s id, a dry run unless --yes (step 78w3b)', () => {
    expect(parseLicenceArgs(['reissue', '--order', ORDER])).toStrictEqual({ command: 'reissue', order: ORDER, yes: false });
    expect(parseLicenceArgs(['reissue', '--order', ORDER, '--yes'])).toStrictEqual({ command: 'reissue', order: ORDER, yes: true });
    expect(parseLicenceArgs(['reissue', `--order=${ORDER}`])).toStrictEqual({ command: 'reissue', order: ORDER, yes: false });
  });

  it('refuse a reissue without an order’s id, with a malformed one, or with another target', () => {
    expect(parseLicenceArgs(['reissue'])).toStrictEqual({ error: 'reissue needs --order <id>' });
    expect(parseLicenceArgs(['reissue', '--yes'])).toStrictEqual({ error: 'reissue needs --order <id>' });
    const malformed = { error: '--order is an order’s id: o and 32 lowercase hex characters' };
    for (const value of [`O${'a1'.repeat(16)}`, `o${'A1'.repeat(16)}`, 'a1'.repeat(16) + 'a', `o${'a1'.repeat(15)}a`, `o${'a1'.repeat(16)}0`, `o${'g1'.repeat(16)}`, ` ${ORDER}`, '']) {
      expect(parseLicenceArgs(['reissue', `--order=${value}`]), value).toStrictEqual(malformed);
    }
    expect(parseLicenceArgs(['reissue', '--order', ORDER, '--voucher', '7K3M9QZT2W4X'])).toStrictEqual({ error: '--voucher doesn’t go with reissue' });
    expect(parseLicenceArgs(['reissue', '--order', ORDER, '--store', 'paymentwall'])).toStrictEqual({ error: '--store doesn’t go with reissue' });
    expect(parseLicenceArgs(['lookup', '--order', ORDER])).toStrictEqual({ error: '--order doesn’t go with lookup' });
    expect(parseLicenceArgs(['refund', '--order', ORDER])).toStrictEqual({ error: '--order doesn’t go with refund' });
  });

  it('forget a buyer’s email address, asked for and never typed on the line, a dry run unless --yes (step 87e1)', () => {
    expect(parseLicenceArgs(['forget-email'])).toStrictEqual({ command: 'forget-email', yes: false });
    expect(parseLicenceArgs(['forget-email', '--yes'])).toStrictEqual({ command: 'forget-email', yes: true });
    expect(parseLicenceArgs(['forget-email', 'buyer@example.com'])).toStrictEqual({ error: 'one command, then its options (--code takes no value: the CLI asks for the code)' });
    expect(parseLicenceArgs(['forget-email', '--order', ORDER])).toStrictEqual({ error: '--order doesn’t go with forget-email' });
    expect(parseLicenceArgs(['forget-email', '--code'])).toStrictEqual({ error: '--code doesn’t go with forget-email' });
  });

  it('refuse an option that doesn’t go with the command, --yes on a lookup included', () => {
    expect(parseLicenceArgs(['voucher', '--kind', 'home', '--seat', SEAT])).toStrictEqual({ error: '--seat doesn’t go with voucher' });
    expect(parseLicenceArgs(['refund', '--licence', '1', '--kind', 'pass'])).toStrictEqual({ error: '--kind doesn’t go with refund' });
    expect(parseLicenceArgs(['refund', '--licence', '1', '--code'])).toStrictEqual({ error: '--code doesn’t go with refund' });
    expect(parseLicenceArgs(['lookup', '--licence', '1', '--yes'])).toStrictEqual({ error: '--yes doesn’t go with lookup' });
    expect(parseLicenceArgs(['seat-remove', '--code', '--all', '--uses', '2'])).toStrictEqual({ error: '--uses doesn’t go with seat-remove' });
  });

  it('refuse an unknown command, options with no command, a value after --code, and unknown options', () => {
    expect(parseLicenceArgs(['delete'])).toStrictEqual({ error: 'unknown command: voucher, refund, reissue, seat-remove, removals-reset, lookup or forget-email' });
    expect(parseLicenceArgs(['--yes'])).toStrictEqual({ error: 'unknown command: voucher, refund, reissue, seat-remove, removals-reset, lookup or forget-email' });
    // The Lablo code is asked for, never taken from the command line (a shell keeps its history).
    const later = { error: 'one command, then its options (--code takes no value: the CLI asks for the code)' };
    expect(parseLicenceArgs(['lookup', '--code', '0123456789ABCDEFGHJKMNPQRS'])).toStrictEqual(later);
    expect(parseLicenceArgs(['lookup', 'refund'])).toStrictEqual(later);
    const glued = parseLicenceArgs(['lookup', '--code=0123456789ABCDEFGHJKMNPQRS']);
    expect(glued).toHaveProperty('error');
    expect(JSON.stringify(glued)).not.toContain('0123456789');
    expect(parseLicenceArgs(['lookup', '--colour', 'red'])).toHaveProperty('error');
    expect(parseLicenceArgs(['voucher', '--kind'])).toHaveProperty('error');
  });
});

describe('a voucher code', () => {
  it('is 12 characters of Crockford’s alphabet, one per random byte’s low 5 bits', () => {
    expect(newVoucherCode(() => Uint8Array.from({ length: 12 }, (_, i) => i))).toBe('0123456789AB');
    expect(newVoucherCode(() => Uint8Array.from([31, 32, 63, 255, 18, 19, 20, 21, 22, 26, 27, 30]))).toBe('Z0ZZJKMNPTVY');
    const asked: number[] = [];
    newVoucherCode((n) => {
      asked.push(n);
      return new Uint8Array(n);
    });
    expect(asked).toStrictEqual([12]);
  });

  it('is one the TV may send, whatever the bytes', () => {
    const all = Array.from({ length: 256 }, (_, i) => i);
    for (let start = 0; start < 256; start += 12) {
      const code = newVoucherCode(() => Uint8Array.from(all.slice(start, start + 12).concat(all).slice(0, 12)));
      expect(voucherCode.safeParse(code).success).toBe(true);
    }
    const seen = new Set<string>();
    for (const byte of all) seen.add(newVoucherCode(() => new Uint8Array(12).fill(byte)).charAt(0));
    expect([...seen].join('')).toBe('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
  });

  it('is read as typed: spaces and dashes dropped, lower case as upper, I and L as 1, O as 0', () => {
    expect(readVoucherCode('7k3m-9qzt 2w4x')).toBe('7K3M9QZT2W4X');
    expect(readVoucherCode('ILOO-ilo0-1234')).toBe('11001100' + '1234');
    expect(readVoucherCode('\t7K3M9QZT2W4X\n')).toBe('7K3M9QZT2W4X');
    for (const typed of ['7K3M9QZT2W4', '7K3M9QZT2W4XX', '7K3M9QZT2W4U', '7K3M9QZT2W4.', '']) expect(readVoucherCode(typed)).toBeNull();
  });
});

describe('the database line', () => {
  it('names the host, the port and the database, never the user or the password', () => {
    expect(databaseLine('postgresql://lablo:s3cret@localhost:5433/lablo?schema=public')).toBe('database: localhost:5433/lablo');
    expect(databaseLine('postgres://u:p@127.0.0.1/lablo_test')).toBe('database: 127.0.0.1:5432/lablo_test');
    expect(databaseLine('postgres://u:p@[::1]:6000/x')).toBe('database: [::1]:6000/x');
    const remote = databaseLine('postgresql://owner:made-up-password@ep-quiet-sea-123.eu-central-1.aws.neon.tech/neondb?sslmode=require');
    expect(remote).toBe('database: ep-quiet-sea-123.eu-central-1.aws.neon.tech:5432/neondb (not local)');
    expect(remote).not.toContain('made-up-password');
  });

  it('refuses a URL it can’t read without repeating it', () => {
    expect(() => databaseLine('not a url with p4ssword')).toThrow(/^DATABASE_URL isn’t a database URL$/);
  });
});

describe('the run', () => {
  function io(): CliIo & { lines: string[]; errors: string[] } {
    const lines: string[] = [];
    const errors: string[] = [];
    return { lines, errors, out: (line) => lines.push(line), err: (line) => errors.push(line), ask: () => Promise.reject(new Error('no prompt here')), now: () => 0, random: (n) => new Uint8Array(n) };
  }
  const noConnection = (): LicenceConnection => {
    throw new Error('no connection here');
  };

  it('prints the usage for help, and connects to nothing', async () => {
    const got = io();
    const connect = vi.fn(noConnection);
    expect(await runLicenceCli([], got, connect)).toBe(0);
    expect(got.lines).toStrictEqual(LICENCE_USAGE);
    expect(got.errors).toStrictEqual([]);
    expect(connect).not.toHaveBeenCalled();
  });

  it('answers 2 for bad arguments, with the reason and the usage, and connects to nothing', async () => {
    const got = io();
    const connect = vi.fn(noConnection);
    expect(await runLicenceCli(['voucher'], got, connect)).toBe(2);
    expect(got.errors).toStrictEqual(['voucher needs --kind one, home, pass or lock', '', ...LICENCE_USAGE]);
    expect(got.lines).toStrictEqual([]);
    expect(connect).not.toHaveBeenCalled();
  });

  it('answers 1 when it can’t connect (DATABASE_URL unset), with the reason', async () => {
    const got = io();
    expect(await runLicenceCli(['lookup', '--licence', '1'], got, () => Promise.reject(new Error('DATABASE_URL is not set')))).toBe(1);
    expect(got.errors).toStrictEqual(['DATABASE_URL is not set']);
    expect(got.lines).toStrictEqual([]);
  });

  it('answers 1 when the command fails, with the error’s message, and still closes the connection', async () => {
    const got = io();
    let closed = 0;
    const client = { licence: { findMany: () => Promise.reject(new Error('the database went away')) } } as unknown as LicenceConnection['client'];
    const connect = (): LicenceConnection => ({ url: 'postgresql://u:p@localhost:5432/lablo', client, close: () => Promise.resolve(void closed++) });
    expect(await runLicenceCli(['lookup', '--licence', '1'], got, connect)).toBe(1);
    expect(got.lines).toStrictEqual(['database: localhost:5432/lablo']);
    expect(got.errors).toStrictEqual(['the database went away']);
    expect(closed).toBe(1);
  });

  it('looks a Paymentwall ref up as a website order when no licence has it, and only a Paymentwall ref (step 78w2)', async () => {
    const asked: unknown[] = [];
    const client = {
      licence: { findMany: () => Promise.resolve([]) },
      webOrder: {
        findUnique: (query: unknown) => {
          asked.push(query);
          return Promise.resolve(null);
        },
      },
    } as unknown as LicenceConnection['client'];
    const connect = (): LicenceConnection => ({ url: 'postgresql://u:p@localhost:5432/lablo', client, close: () => Promise.resolve() });
    const got = io();
    expect(await runLicenceCli(['lookup', '--store', 'paymentwall', '--ref', 'b78w2'], got, connect)).toBe(1);
    expect(got.errors).toStrictEqual(['No licence or website order found.']);
    // By the ref's hash, as the pingback kept it.
    expect(asked).toMatchObject([{ where: { refHash: storeRefHash('b78w2') } }]);
    for (const store of ['samsung', 'fake']) {
      const other = io();
      expect(await runLicenceCli(['lookup', '--store', store, '--ref', 'b78w2'], other, connect)).toBe(1);
      expect(other.errors).toStrictEqual(['No licence found.']);
    }
    // A refund by a ref doesn't look for orders: the buyer's refund goes through Paymentwall.
    const refund = io();
    expect(await runLicenceCli(['refund', '--store', 'paymentwall', '--ref', 'b78w2', '--yes'], refund, connect)).toBe(1);
    expect(refund.errors).toStrictEqual(['No licence found.']);
    expect(asked).toHaveLength(1);
  });

  it('names each command in the usage', () => {
    const text = LICENCE_USAGE.join('\n');
    for (const command of ['voucher', 'refund', 'reissue', 'seat-remove', 'removals-reset', 'lookup', 'forget-email']) expect(text).toContain(`pnpm licence ${command}`);
  });
});

describe('the voucher kinds', () => {
  it('are one, home, pass and lock', () => {
    expect(VOUCHER_KINDS).toStrictEqual(['one', 'home', 'pass', 'lock']);
    expect(LICENCE_USAGE[0]).toBe('pnpm licence voucher --kind one|home|pass|lock [--uses N] [--count M] [--yes]');
  });

  it('end a trial with `lock` by the config’s largest trialDays, so no rule’s trial outlasts it', () => {
    expect(LOCK_VOUCHER_BACK_MS).toBe(365 * 86_400_000);
    const policy = { rules: [], graceDays: 0, tokenKeys: ['A'.repeat(43)] };
    expect(licencePolicy.safeParse({ ...policy, trialDays: 365 }).success).toBe(true);
    expect(licencePolicy.safeParse({ ...policy, trialDays: 366 }).success).toBe(false);
  });
});
