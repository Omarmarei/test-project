/**
 * The extras worker (RELAY step 62b, PLAN-2 §6.0): started once by the app after the start's first
 * paint (`import ExtrasWorker from '@lablo/data/extras.worker?worker'` in
 * apps/tv/src/data/workers.ts; the TV build inlines it as a Blob worker) and kept running, beside
 * the query worker. It reads the guide stores read-only for the guide scan (step 68c), and will
 * hold the reminders' look-ups and the prayer maths. It serves `ExtrasService` over RPC; the app
 * talks to it through `createExtrasClient` (from `@lablo/data/client`).
 */

import { ExtrasService } from './extras-service';
import { openDatabase } from './idb';
import type { RpcPort } from './rpc';
import { serveRpc } from './rpc';

serveRpc(self as unknown as RpcPort, new ExtrasService({ openDb: () => openDatabase(indexedDB) }).handlers());
