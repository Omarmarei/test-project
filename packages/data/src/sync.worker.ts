/**
 * The sync worker (ADR-018 §G, RELAY step 80e1b): started by the app for one run and terminated
 * when it answers (step 80e2's schedule, through `import SyncWorker from
 * '@lablo/data/sync.worker?worker'` in apps/tv/src/data/workers.ts; the TV build inlines it as a
 * Blob worker). It holds the household's keys, which the main bundle never takes, pulls, merges,
 * pushes and commits through the sync API. It serves `syncHandlers` over RPC.
 */

import { fetchTransport } from './bytes';
import { openDatabase } from './idb';
import type { RpcPort } from './rpc';
import { serveRpc } from './rpc';
import { syncHandlers } from './sync-service';

serveRpc(self as unknown as RpcPort, syncHandlers({ openDb: () => openDatabase(indexedDB), transport: fetchTransport() }));
