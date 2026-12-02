/**
 * The remote page's link (RELAY step 77d2, ADR-017): the TV's QR opens `/r#r=<room>&k=<T>` (step
 * 78a makes it), the room id and the TV's room key T, both base64url. The fragment never reaches our
 * server; the page keeps it in the address bar, so a reload finds the room again.
 */
import { bytes32 } from '@lablo/protocol';
import { relayId } from '@lablo/protocol/relay';

export interface RemoteTarget {
  /** The room id: 16 bytes, base64url. */
  readonly room: string;
  /** The TV's room key T: 32 bytes, base64url (from the QR, never from a server on this path). */
  readonly key: string;
}

/** The room and the key from the fragment, or null when either is missing or malformed. */
export function readRemoteFragment(hash: string): RemoteTarget | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const room = params.get('r') ?? '';
  const key = params.get('k') ?? '';
  if (!relayId.safeParse(room).success || !bytes32.safeParse(key).success) return null;
  return { room, key };
}
