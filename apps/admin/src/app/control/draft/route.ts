/**
 * The control room's draft as a file to sign (RELAY step 94g3; `server/control.ts` `draftDownload`):
 * a session is enough, since the page shows the same draft. The page links it with a plain `<a>`,
 * so nothing prefetches it; the session cookie is `SameSite=Strict`, so another site's link sends none.
 */
import { draftDownload } from '../../../server/control';
import { guardedRoute } from '../../../server/guarded';

export const GET = guardedRoute('session', 'control.download', ({ deps }, request) => draftDownload(deps.db, request));

export const dynamic = 'force-dynamic';
