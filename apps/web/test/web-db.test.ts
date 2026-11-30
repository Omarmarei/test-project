import { describe, expect, it } from 'vitest';
import { columnWords, forbiddenColumn, plainSecretColumn, withDatabase } from './web-db';

/** The `pnpm test:web` helpers that need no database (RELAY step 29a). */

describe('forbiddenColumn', () => {
  it.each([
    'ip',
    'clientIp',
    'client_ip',
    'ipAddress',
    'IPv4',
    'remoteAddr',
    'streamUrl',
    'playlist_url',
    'serverURL',
    'epgUri',
    'host',
    'apiHostname',
    'providerDomain',
    'password',
    'xtreamPassword',
    'credentials',
    'username',
    'userAgent',
    'loginName',
    'email',
    'macAddress',
    'duid',
    'deviceDUID',
    'lgudid',
    'serialNumber',
  ])('rejects %s', (name) => {
    expect(forbiddenColumn(name)).toBe(true);
  });

  it.each([
    'id',
    'codeHash',
    'tvPk',
    'pollTokenHash',
    'payload',
    'status',
    'createdAt',
    'expiresAt',
    'lookupId',
    'writeTokenHash',
    'size',
    'updatedAt',
    'installId',
    'kind',
    'platform',
    'appVersion',
    'data',
    'at',
    'receivedAt',
    'code',
    'report',
    // Words that only contain a forbidden one.
    'description',
    'skipped',
    'passes',
    'hostage',
    'shipped',
    'macro',
  ])('allows %s', (name) => {
    expect(forbiddenColumn(name)).toBe(false);
  });

  it('splits camelCase, PascalCase, acronyms and snake_case into words', () => {
    expect(columnWords('pollTokenHash')).toStrictEqual(['poll', 'token', 'hash']);
    expect(columnWords('serverURLPath')).toStrictEqual(['server', 'url', 'path']);
    expect(columnWords('client_ip_v4')).toStrictEqual(['client', 'ip', 'v4']);
    expect(columnWords('clientIPAddress')).toStrictEqual(['client', 'ip', 'address']);
  });
});

describe('plainSecretColumn (RELAY step 71a)', () => {
  it.each([
    'tvId',
    'tv_id',
    'tvIdB64',
    'idOfTv',
    'secret',
    'tvSecret',
    'secretValue',
    'auth',
    'householdAuth',
    'pollToken',
    'writeToken',
    'receipt',
    'storeReceipt',
    'voucher',
    'voucherCode',
    'code',
    'pairCode',
    'householdKey',
    'labelKey',
    // The hash must be the name's last word.
    'hashCode',
    'secretHashed',
    'tokenHashHex',
  ])('rejects %s', (name) => {
    expect(plainSecretColumn(name)).toBe(true);
  });

  it.each([
    'tvIdHash',
    'secretHash',
    'authHash',
    'codeHash',
    'pollTokenHash',
    'writeTokenHash',
    'receiptHash',
    'voucherHash',
    'receipt_hash',
    'CODE_HASH',
    // Not named for a secret.
    'id',
    'householdId',
    'lookupId',
    'installId',
    'tvPk',
    'labelNonce',
    'labelCt',
    'kind',
    'store',
    'until',
    'uses',
    'hash',
    // Words that only contain a secret's word.
    'author',
    'encoded',
    'keyboard',
    'tvGuide',
  ])('allows %s', (name) => {
    expect(plainSecretColumn(name)).toBe(false);
  });
});

describe('withDatabase', () => {
  it('keeps the server, the user and the options, and swaps the database', () => {
    expect(withDatabase('postgresql://lablo@127.0.0.1:54329/lablo?sslmode=disable', 'lablo_test')).toBe(
      'postgresql://lablo@127.0.0.1:54329/lablo_test?sslmode=disable',
    );
  });
});
