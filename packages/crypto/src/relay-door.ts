/**
 * A door of the relay (ADR-017 "The family helper", RELAY step 79b1): the socket a TV holds while
 * Lablo is open and it has a helper, on which the relay passes it a helper phone's knock (the room
 * that phone opened). The door's name is made from a key only the TV holds, so the relay can check
 * at each connection that the socket is the door's owner without storing anything, and a phone
 * that knows the name (the TV gives it to each helper) can knock but never sit there.
 *
 * Name = the first 16 bytes of SHA-256("lablo.relay.door" ‖ door key), the key 16 bytes.
 *
 * The TV's door key (step 79b2a) = HKDF-SHA256(its helper secret key, no salt, info
 * "lablo.helper.door", 16 bytes), so a TV restored from a backup keeps its door with its helpers.
 */
import { concatBytes, utf8 } from './bytes';
import { hkdfSha256, sha256 } from './hash';

export const RELAY_DOOR_LABEL = 'lablo.relay.door';
/** The door key's HKDF info (step 79b2a). */
export const RELAY_DOOR_KEY_INFO = 'lablo.helper.door';
/** The door key's length: a relay id's (16 bytes, base64url on the wire). */
export const RELAY_DOOR_KEY_BYTES = 16;
/** The name's length: a relay id's too. */
export const RELAY_DOOR_NAME_BYTES = 16;

/** The TV's door key from its helper secret key (X25519, 32 bytes); a RangeError for any other length. */
export function relayDoorKey(helperSecretKey: Uint8Array): Uint8Array {
  if (helperSecretKey.length !== 32) throw new RangeError("the TV's helper secret key is 32 bytes");
  return hkdfSha256(helperSecretKey, utf8(RELAY_DOOR_KEY_INFO), RELAY_DOOR_KEY_BYTES);
}

/** The door's name for `key`; a RangeError for a key that isn't 16 bytes. */
export function relayDoorName(key: Uint8Array): Uint8Array {
  if (key.length !== RELAY_DOOR_KEY_BYTES) throw new RangeError(`a door key is ${RELAY_DOOR_KEY_BYTES} bytes`);
  return sha256(concatBytes(utf8(RELAY_DOOR_LABEL), key)).slice(0, RELAY_DOOR_NAME_BYTES);
}
