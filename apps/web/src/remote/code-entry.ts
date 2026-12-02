/**
 * The remote page's typed code (RELAY step 78a2a, ADR-017 "The typed code"): `/r` with no link
 * shows a field for the code the TV shows beside its QR code (step 78a2b). The server answers the
 * room and a key of the TV's for it, and the page opens that room exactly as a QR's link would:
 * it writes them into its fragment (`r=<room>&k=<key>`) and loads again, so the seat key, the
 * reload and everything after are the QR path's. The TV, which knows the phone came by the typed
 * code, asks its user with the six digits before it lets the phone in.
 */
import type { RemoteApi } from '../phone/api';
import { normalizeCode } from '../phone/code';
import type { RemoteEvent, RemoteState } from './state';

export interface CodeEntryDeps {
  readonly api: RemoteApi;
  readonly dispatch: (event: RemoteEvent) => void;
  /** Opens a room's link: the page sets its fragment to this, and loads it. */
  readonly open: (fragment: string) => void;
}

/** What a QR's link carries after `#`, for a room and the TV's key. */
export function remoteFragment(room: string, key: string): string {
  return `r=${room}&k=${key}`;
}

/** The code typed in the field: the server's answer, then the room's link, or the reason it didn't open. */
export async function submitRemoteCode(state: RemoteState, deps: CodeEntryDeps): Promise<void> {
  const view = state.view;
  if (view.kind !== 'code' || view.busy) return;
  deps.dispatch({ type: 'codeSubmit' });
  const code = normalizeCode(view.input);
  if (code === null) return;
  const result = await deps.api.target(code);
  deps.dispatch({ type: 'codeAnswer', code, result });
  if (result.ok) deps.open(remoteFragment(result.value.room, result.value.tvPk));
}
