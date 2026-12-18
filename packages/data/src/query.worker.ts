/**
 * The query worker (architecture.md §1.2): started once by the app (`import QueryWorker from
 * '@lablo/data/query.worker?worker'` in apps/tv/src/data/workers.ts; the TV build inlines it as a
 * Blob worker) and kept running. It serves `QueryService` over RPC; the UI talks to it through
 * `createDataClient` (from `@lablo/data/client`).
 */

import { providerTransport } from './bytes';
import { openDatabase } from './idb';
import { QueryService } from './query-service';
import type { RpcPort } from './rpc';
import { serveRpc } from './rpc';

// The transport is for the provider only (the short-EPG fallback, step 9c; a film's or series' info;
// the account check): the catalog reads never fetch. Through Android's route (step 101d).
const service = new QueryService({ openDb: () => openDatabase(indexedDB), transport: providerTransport() });
serveRpc(self as unknown as RpcPort, service.handlers());
