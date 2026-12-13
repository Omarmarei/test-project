/**
 * A batch's codes as a CSV download (RELAY step 94d3): a fresh step-up, one audit row with the
 * count (`server/batch-export.ts`). The batch page links it with a plain `<a>`, so nothing
 * prefetches it; the session cookie is `SameSite=Strict`, so another site's link sends none.
 */
import { exportResponse } from '../../../../server/batch-export';
import { panelMainDb } from '../../../../server/desk';
import { guardedRoute } from '../../../../server/guarded';
import { panelSealKeys } from '../../../../server/reveal';

export const GET = guardedRoute('write', 'batch.csv', ({ deps, session }, request) => exportResponse('csv', deps, session, request, panelMainDb(), panelSealKeys()));

export const dynamic = 'force-dynamic';
