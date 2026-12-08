/**
 * `pnpm licence <command>`: the licence's admin CLI (RELAY step 71d). The commands are in
 * licence-cli.ts, the runbook in docs/runbooks/licence.md. DATABASE_URL comes from the
 * environment, or else from apps/web/.env, as for the Prisma CLI and `pnpm test:web`;
 * LABLO_MAIL_SECRET (for `forget-email --yes`) from the environment, or with it from that file.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { createDb, databaseUrl } from '../src/server/db';
import { runLicenceCli } from './licence-cli';

const envFile = path.join(import.meta.dirname, '..', '.env');
if (process.env.DATABASE_URL === undefined && existsSync(envFile)) process.loadEnvFile(envFile);

/** One line from the terminal; the prompt goes to stderr, so stdout stays the run's record. */
async function ask(prompt: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return await lines.question(prompt);
  } finally {
    lines.close();
  }
}

process.exitCode = await runLicenceCli(
  process.argv.slice(2),
  {
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    ask,
    now: Date.now,
    random: (n) => new Uint8Array(randomBytes(n)),
    mailSecret: () => process.env.LABLO_MAIL_SECRET,
  },
  () => {
    const url = databaseUrl();
    const client = createDb(url);
    return { url, client, close: () => client.$disconnect() };
  },
);
