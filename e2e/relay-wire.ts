import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { REMOTE_RELAY_ORIGIN } from './remote-relay';

/**
 * What the relay sees of a session, for the "no plaintext" runs (RELAY steps 78i and 79e2): every
 * socket both pages open to it and every frame through them, both ways, and the relay's own record
 * in `wrangler dev`'s local observability. Also the TV's profile, the runs' control.
 */

/** The relay's sockets, as both pages open them. */
export const RELAY_WS = REMOTE_RELAY_ORIGIN.replace(/^http/, 'ws');

export type Side = 'tv' | 'phone';
export interface Frame {
  readonly side: Side;
  /** The socket's address. */
  readonly url: string;
  readonly sent: boolean;
  readonly data: string | Buffer;
}
/** What the relay saw: each socket's address and every frame, from both ends. */
export interface Wire {
  readonly urls: { side: Side; url: string }[];
  readonly frames: Frame[];
}

/** Records `page`'s relay sockets (a dedicated worker's included) and their frames both ways. */
export function record(page: Page, side: Side, wire: Wire): void {
  page.on('websocket', (ws) => {
    if (!ws.url().startsWith(`${RELAY_WS}/`)) return;
    const url = ws.url();
    wire.urls.push({ side, url });
    ws.on('framesent', (frame) => wire.frames.push({ side, url, sent: true, data: frame.payload }));
    ws.on('framereceived', (frame) => wire.frames.push({ side, url, sent: false, data: frame.payload }));
  });
}

/** The binary frames `side` sent or got, as base64 (each a sealed frame or a handshake's). */
export function binary(wire: Wire, side: Side, sent: boolean): string[] {
  return wire.frames.filter((f) => f.side === side && f.sent === sent && typeof f.data !== 'string').map((f) => (f.data as Buffer).toString('base64'));
}

/**
 * The relay's own record in `wrangler dev`'s local observability (on by default in wrangler 4): its
 * logs (each request's line, each socket event, anything the worker writes to the console) and its
 * traces' spans since `since`, as JSON (the store outlives a run). Cloudflare keeps none in production
 * (observability off in wrangler.json).
 */
export async function relayRecord(since: number): Promise<string> {
  const query = async (sql: string): Promise<string> => {
    const answer = await fetch(`${REMOTE_RELAY_ORIGIN}/cdn-cgi/local/explorer/api/local/observability/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sql }),
    });
    expect(answer.status).toBe(200);
    return answer.text();
  };
  return `${await query(`SELECT * FROM logs WHERE ts_ms >= ${since} ORDER BY ts_ms`)}
${await query(`SELECT * FROM spans WHERE start_ms >= ${since} ORDER BY start_ms`)}`;
}

/** The TV's whole profile, as IndexedDB keeps it. */
export function storedDoc(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            resolve(JSON.stringify((req.result as { doc?: unknown } | undefined)?.doc ?? null));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}
