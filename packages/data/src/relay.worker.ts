/**
 * The companion worker (ADR-017 "The TV's client", RELAY step 77c2a): started by the app for each
 * opening of the phone remote and ended when it closes (`DataEngine.relay`, through
 * `import RelayWorker from '@lablo/data/relay.worker?worker'` in apps/tv/src/data/workers.ts; the
 * TV build inlines it as a Blob worker). It holds the room's socket, the room key T, the seat key,
 * the phone's session, the bodies' schemas and `JSON.stringify`, which the main bundle can't take.
 * It serves `relayHandlers` over RPC and pushes the client's events (`link`, `hello`, `request`,
 * `left`, `ended`) to the app, which talks to it through `createRelayClient`.
 *
 * The same bundle serves the helper listener (step 79b2b, `helperListenerHandlers`: `listen`,
 * `helpersChanged`, `answerHelper`, `stopListening`; events `helper`, `helperLeft`,
 * `helperRequest`, `stopped`), which main runs in an instance of its own while Lablo is open with
 * a helper (step 79b3). Each instance uses one of the two sets; the names don't overlap.
 *
 * The worker's `WebSocket` takes DOM events in its handlers, which `RelaySocket` types more
 * loosely (`{data}`, `{code}`): the cast is the only difference.
 */

import { fetchTransport } from './bytes';
import { helperListenerHandlers } from './helper-listener';
import { openDatabase } from './idb';
import type { RelaySocket } from './relay-service';
import { relayHandlers } from './relay-service';
import type { RpcPort, RpcServer } from './rpc';
import { serveRpc } from './rpc';

// Events go out through the server, which exists once `serveRpc` has returned; the clients emit
// only after a call (`open`, `listen`) has arrived, so none is lost.
let server: RpcServer | null = null;
const options = {
  transport: fetchTransport(),
  socket: (url: string) => new WebSocket(url) as unknown as RelaySocket,
  // The helpers record in `kv` (step 79a1).
  openDb: () => openDatabase(indexedDB),
  emit: (name: string, value: unknown) => {
    if (server !== null) server.emit(name, value);
  },
};
server = serveRpc(self as unknown as RpcPort, { ...relayHandlers(options), ...helperListenerHandlers(options) });
