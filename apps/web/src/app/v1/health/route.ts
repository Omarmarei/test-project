import { databaseProbe } from '../../../server/db';
import { databaseCheck, health, servicesCheck } from '../../../server/health';
import { services } from '../../../server/services';

// Asked at request time, never at build time or from a cache.
export const dynamic = 'force-dynamic';

/** This instance's checks, each answer reused for 10 s: the blob store and the limiter (step 65b), the database (step 98d1). */
const databaseStatus = databaseCheck(() => databaseProbe());
const servicesStatus = servicesCheck(() => services());

export function GET(): Promise<Response> {
  return health({ db: databaseStatus, services: servicesStatus });
}
