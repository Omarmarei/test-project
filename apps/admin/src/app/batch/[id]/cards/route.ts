/**
 * A batch's printable cards (RELAY step 94d3), in English or, with `?lang=ar`, Arabic: a fresh
 * step-up, one audit row with the count (`server/batch-export.ts`). A route, not a page, because a
 * page only checks the session (review line 5). Linked with a plain `<a>`, so nothing prefetches it.
 */
import { exportResponse } from '../../../../server/batch-export';
import { panelMainDb } from '../../../../server/desk';
import { guardedRoute } from '../../../../server/guarded';
import { panelSealKeys } from '../../../../server/reveal';

export const GET = guardedRoute('write', 'batch.cards', ({ deps, session }, request) => exportResponse('cards', deps, session, request, panelMainDb(), panelSealKeys()));

export const dynamic = 'force-dynamic';
