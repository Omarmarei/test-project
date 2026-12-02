// The phone remote's typed code (RELAY step 78a2a): the room and the TV's key for a typed code (the phone page). The work is in src/server/remote-code.ts.
import { remoteCodeRoute, remoteTarget } from '../../../../server/remote-code';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ code: string }> }): Promise<Response> {
  const { code } = await context.params;
  return remoteCodeRoute('target', (deps) => remoteTarget(deps, request, code));
}
