/**
 * The licence worker (ADR-016 §E, RELAY step 72a): started by the app for one licence run and
 * terminated when it answers (`import LicenceWorker from '@lablo/data/licence.worker?worker'` in
 * apps/tv/src/data/workers.ts; the TV build inlines it as a Blob worker). It holds the TV's
 * licence keys, scrypt for the device ID's master, the token's signature check and its schema,
 * which the main bundle can't take. It serves `licenceHandlers` over RPC; the app talks to it
 * through `createLicenceClient`.
 */

import { fetchTransport } from './bytes';
import { openDatabase } from './idb';
import { licenceHandlers } from './licence-service';
import type { RpcPort } from './rpc';
import { serveRpc } from './rpc';

serveRpc(self as unknown as RpcPort, licenceHandlers({ openDb: () => openDatabase(indexedDB), transport: fetchTransport(), online: () => navigator.onLine }));
