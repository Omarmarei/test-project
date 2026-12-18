// "Your data" (legal run, Task 11): the usage reports of one install go. Its own request: the TV's number never travels with it. The work is in src/server/telemetry.ts.
import { preflight } from '../../../../server/http';
import { eraseTelemetry, telemetryRoute } from '../../../../server/telemetry';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return telemetryRoute((deps) => eraseTelemetry(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
