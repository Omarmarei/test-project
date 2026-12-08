// The daily job (decision 16, RELAY step 87c): Vercel's cron calls it once a day (apps/web/vercel.json) with CRON_SECRET as its bearer. The work is in src/server/daily.ts.
import { dailyRoute } from '../../../../server/daily';

export const dynamic = 'force-dynamic';

/** Seconds: above the job's 40 s budget for mails, and allowed on every Vercel plan. */
export const maxDuration = 60;

export function GET(request: Request): Promise<Response> {
  return dailyRoute(request);
}
