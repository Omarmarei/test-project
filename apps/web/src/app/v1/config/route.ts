import { configAnswer } from '../../../server/config';
import { liveConfig } from '../../../server/live-config';

// The answer carries the caller's country and the live config (step 94f1): built for each request, never at build time.
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return configAnswer((await liveConfig()).signed, request.headers);
}
