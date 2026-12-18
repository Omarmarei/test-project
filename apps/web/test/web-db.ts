import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';

/**
 * Helpers for `pnpm test:web` (vitest.web.config.ts, RELAY step 29a): the database the tests
 * run against, and the Prisma CLI.
 */

export const WEB = path.resolve(import.meta.dirname, '..');

/**
 * The database each `pnpm test:web` run drops, creates and migrates from scratch:
 * `LABLO_TEST_DATABASE` gives two runs on one server a database each. Only a `lablo_test_<x>`
 * name is taken, so a run can never drop the development (`lablo`) or e2e database.
 */
export const TEST_DATABASE = testDatabase(process.env.LABLO_TEST_DATABASE);

function testDatabase(name: string | undefined): string {
  if (name === undefined || name === '') return 'lablo_test';
  if (!/^lablo_test_[a-z0-9_]{1,30}$/.test(name)) throw new Error(`LABLO_TEST_DATABASE must be lablo_test_ and lower-case letters, digits or _: ${name}`);
  return name;
}

/** The same for each `pnpm e2e:web` run (RELAY step 31b; playwright.web.config.ts). */
export const E2E_DATABASE = 'lablo_e2e';

/**
 * What a TV's payment start and Samsung's product list carry (Task 10): the terms now published,
 * agreed to in the box beside the pay button. Spread into a request's body.
 */
export const AGREED_NOW = { agreed: { version: TERMS_VERSION, lang: 'en', at: 1_797_000_000_000 } } as const;

/**
 * Paymentwall's keys on the `pnpm e2e:web` server (RELAY step 71c2), so the e2e can sign a
 * pingback as Paymentwall would. Made up for the tests; never a real project's.
 */
export const E2E_PAYMENTWALL_ENV = { PAYMENTWALL_PROJECT_KEY: 'e2e-paymentwall-project-key', PAYMENTWALL_SECRET_KEY: 'e2e-paymentwall-secret-key' } as const;

/**
 * The website sale's prices on the `pnpm e2e:web` server (RELAY step 78w2): the default in US
 * dollars, Saudi Arabia's in riyals and Egypt's in pounds (a TV's QR, decision 20's Q7, step
 * 90b4b, and codes locked to Egypt, step 90e), each with a One's upgrade to Home (a TV's QR on a
 * code holding a One, step 90c1). Made up for the tests; the real prices are Omar's (step 34).
 */
export const E2E_SALE_ENV = {
  LABLO_WEB_PRICES: JSON.stringify({
    US: { currency: 'USD', one: '12.99', home: '24.99', upgrade: '12.00' },
    SA: { currency: 'SAR', one: '49.00', home: '94.00', upgrade: '45.00' },
    EG: { currency: 'EGP', one: '299.00', home: '499.00', upgrade: '200.00', lock: true },
  }),
} as const;

/**
 * One store's page on the `pnpm e2e:web` server (RELAY step 83a), so the landing page shows a
 * linked store and a "Coming soon" one. Made up for the tests; the real pages come at step 34.
 */
export const E2E_STORE_ENV = {
  LABLO_STORE_TIZEN: 'https://store.example/apps/lablo-tizen',
} as const;

/**
 * The mail secret on the `pnpm e2e:web` server (RELAY step 87a2), so the e2e can sign a buyer's
 * stop link for rows it makes itself. Made up for the tests; never a real one.
 */
export const E2E_MAIL_ENV = { LABLO_MAIL_SECRET: 'e2e-mail-secret-made-up-for-the-tests' } as const;

/**
 * The cron's secret on the `pnpm e2e:web` server (RELAY step 87c), so the e2e can call the daily
 * route as Vercel's cron does. Made up for the tests; never a real one.
 */
export const E2E_CRON_ENV = { CRON_SECRET: 'e2e-cron-secret-made-up-for-the-tests' } as const;

/**
 * Samsung Checkout's env on the `pnpm e2e:web` run's second server (RELAY step 76a3), so the e2e
 * recomputes the CheckValues the real `POST /v1/licence/samsung` makes. Made up for the tests;
 * never a real DPI key or app. Only that server has it: on it a Samsung purchase would call
 * Samsung's real staging host, so no spec posts one there (the main e2e server keeps Samsung's env
 * unset, and its Samsung purchase answers 503).
 */
export const E2E_SAMSUNG_ENV = { SAMSUNG_DPI_KEY: 'e2e-samsung-dpi-key-not-a-real-one', SAMSUNG_APP_ID: '3201911000076', SAMSUNG_DPI_ZONE: 'DEV' } as const;

/** The second server's port (playwright.web.config.ts). */
export const E2E_SAMSUNG_PORT = Number(process.env.LABLO_WEB_E2E_SAMSUNG_PORT ?? 3102);

/**
 * The price book's database and server (RELAY step 94e1, review line 4): the third `next start`
 * of `pnpm e2e:web`, alone on its own database, for apps/web/e2e/price-book.spec.ts. One `web` row
 * in `lablo_e2e` would put the book in charge of the first two servers and switch their
 * `LABLO_WEB_PRICES` cases off.
 */
export const E2E_BOOK_DATABASE = 'lablo_e2e_book';

/** The third server's port (playwright.web.config.ts). */
export const E2E_BOOK_PORT = Number(process.env.LABLO_WEB_E2E_BOOK_PORT ?? 3103);

/** Shows the whole site on the e2e's servers: a built one is "under construction" without it (`src/server/site-gate.ts`). */
export const E2E_OPEN_ENV = { LABLO_SITE_OPEN: '1' } as const;

/** The closed site's server (`pnpm e2e:web`, apps/web/e2e/site-closed.spec.ts) and its made-up preview key. */
export const E2E_CLOSED_PORT = Number(process.env.LABLO_WEB_E2E_CLOSED_PORT ?? 3104);
export const E2E_PREVIEW_KEY = 'a-made-up-preview-key';
export const E2E_CLOSED_ENV = { LABLO_SITE_PREVIEW_HASH: createHash('sha256').update(E2E_PREVIEW_KEY).digest('hex') } as const;

/**
 * The country the third server's config release locks (step 94f1): apps/web/e2e/global-setup.ts
 * seeds the release, apps/web/e2e/live-config.spec.ts checks a TV there. price-book.spec.ts, the
 * server's other spec, reads no licence policy.
 */
export const E2E_LOCKED_COUNTRY = 'SA';

/** DATABASE_URL from the environment (CI), or else from apps/web/.env (local development). */
export function serverUrl(): string {
  const envFile = path.join(WEB, '.env');
  if (process.env.DATABASE_URL === undefined && existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === '') {
    throw new Error('pnpm test:web needs a database: `pnpm web:db`, then copy apps/web/.env.example to apps/web/.env (docs/runbooks/web.md)');
  }
  return url;
}

/** The same server and user, another database. */
export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export interface CliResult {
  status: number | null;
  output: string;
}

/** Runs the Prisma CLI in apps/web against `databaseUrl`. */
export function prisma(args: string[], databaseUrl: string): CliResult {
  const bin = createRequire(path.join(WEB, 'package.json')).resolve('prisma/build/index.js');
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: WEB,
    env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' },
    encoding: 'utf8',
    timeout: 120_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

/**
 * Words that must never name a column: the server holds no IP address, URL, host, device id or
 * credential (CLAUDE.md "Legal guardrails", architecture.md §3.2–3.4). A camelCase or snake_case
 * name is split into its words first.
 */
export const FORBIDDEN_COLUMN_WORDS = new Set([
  'ip',
  'ips',
  'ipv4',
  'ipv6',
  'addr',
  'address',
  'url',
  'urls',
  'uri',
  'host',
  'hosts',
  'hostname',
  'domain',
  'password',
  'passwd',
  'pass',
  'credential',
  'credentials',
  'username',
  'user',
  'login',
  'email',
  'mac',
  'duid',
  'udid',
  'lgudid',
  'serial',
]);

export function columnWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter((word) => word !== '')
    .map((word) => word.toLowerCase());
}

/**
 * Words for a value that proves who a caller is, or that a store could recognise (RELAY step 71a):
 * a TV's or a household's secret, a token, a store's receipt, a voucher, a code, a key. A column
 * named for one holds its hash, so the name's last word is `hash` (`secretHash`, `codeHash`).
 */
export const SECRET_COLUMN_WORDS = new Set(['secret', 'auth', 'token', 'receipt', 'voucher', 'code', 'key']);

/**
 * Whether a column's name says it keeps a secret as it was sent: one of `SECRET_COLUMN_WORDS`, or
 * a TV's id (`tv` with `id`: the server keeps `tvIdHash` only, ADR-016 §A), without `hash` last.
 */
export function plainSecretColumn(name: string): boolean {
  const words = columnWords(name);
  const secret = words.some((word) => SECRET_COLUMN_WORDS.has(word)) || (words.includes('tv') && words.includes('id'));
  return secret && words[words.length - 1] !== 'hash';
}

export function forbiddenColumn(name: string): boolean {
  // The whole name too: `IPv4` splits as `I Pv4`.
  return FORBIDDEN_COLUMN_WORDS.has(name.toLowerCase()) || columnWords(name).some((word) => FORBIDDEN_COLUMN_WORDS.has(word));
}
