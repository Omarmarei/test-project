import { databaseProbe } from '../../../server/db';
import { check, health, servicesCheck } from '../../../server/health';
import { services } from '../../../server/services';

// Asked at request time, never at build time or from a cache.
export const dynamic = 'force-dynamic';

/** This instance's check of the blob store and the limiter, its answer reused for 10 s (step 65b). */
const servicesStatus = servicesCheck(() => services());

export function GET(): Promise<Response> {
  return health({ db: () => check('the database', () => databaseProbe()), services: servicesStatus });
}
