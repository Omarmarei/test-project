/**
 * A job's latest run (RELAY step 94f2, `JobRun`), which the admin panel's home reads (step 94f3):
 * started (`ok` and `finishedAt` null), then ended with its counts, or with its error's kind. A run
 * that never ended (Vercel stopped it at its time limit) stays started, and the panel shows it red.
 * `state`, which the job keeps between runs (step 94f6), is never touched here.
 */
import type { PrismaClient } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';

/** The daily job's name in `JobRun` (daily.ts); here so the admin entry reads it without the job's imports. */
export const DAILY_JOB = 'daily';

/** The longest error text kept (CHECK `JobRun_error`). */
export const JOB_ERROR_MAX = 200;

/** Marks `name`'s run as started at `at`: the last run's end, counts and error go. */
export async function jobStarted(client: PrismaClient, name: string, at: number): Promise<void> {
  const startedAt = new Date(at);
  await client.jobRun.upsert({
    where: { name },
    create: { name, startedAt },
    update: { startedAt, finishedAt: null, ok: null, counts: Prisma.DbNull, error: null },
  });
}

/** Marks `name`'s run as ended at `at`: ok with its counts, or failed with `error` (an error's kind). */
export async function jobEnded(client: PrismaClient, name: string, at: number, outcome: { readonly counts: Prisma.InputJsonObject } | { readonly error: string }): Promise<void> {
  const finishedAt = new Date(at);
  const data = 'counts' in outcome ? { finishedAt, ok: true, counts: outcome.counts, error: null } : { finishedAt, ok: false, counts: Prisma.DbNull, error: outcome.error.slice(0, JOB_ERROR_MAX) };
  await client.jobRun.update({ where: { name }, data });
}
