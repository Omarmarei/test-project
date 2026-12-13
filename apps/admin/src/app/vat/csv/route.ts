/**
 * The VAT export as a CSV download (RELAY step 94f5): a fresh step-up, one audit row naming the
 * period with its line count (`server/vat-export.ts`). The VAT page links it with a plain `<a>`, so
 * nothing prefetches it; the session cookie is `SameSite=Strict`, so another site's link sends none.
 */
import { panelMainDb } from '../../../server/desk';
import { guardedRoute } from '../../../server/guarded';
import { vatResponse } from '../../../server/vat-export';

export const GET = guardedRoute('write', 'vat.csv', ({ deps, session }, request) => vatResponse(deps, session, request, panelMainDb()));

export const dynamic = 'force-dynamic';
