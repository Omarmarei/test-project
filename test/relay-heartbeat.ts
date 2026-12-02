import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';

/** A socket's heartbeat (RELAY step 78b2): the pings its client sent and the relay's pongs. */
export interface Beats {
  pings: number;
  pongs: number;
}

/**
 * Counts the heartbeat on one of Node's WebSockets that a relay client drives in `pnpm test:relay`:
 * its `send` is wrapped and a second message listener added, so the client's own handlers are
 * untouched.
 */
export function countBeats(ws: WebSocket): Beats {
  const beats: Beats = { pings: 0, pongs: 0 };
  const send = ws.send.bind(ws);
  ws.send = (data) => {
    if (data === RELAY_PING) beats.pings += 1;
    send(data);
  };
  ws.addEventListener('message', (event: MessageEvent) => {
    if (event.data === RELAY_PONG) beats.pongs += 1;
  });
  return beats;
}
