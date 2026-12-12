import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';

/**
 * A software passkey for the Postgres tests (RELAY step 94a3): an ES256 key, `fmt: none`
 * attestation and a tiny CBOR encoder, so registration, sign-in, a replayed answer and a counter
 * going back are tested against `@simplewebauthn/server` before 94a5's e2e runs a browser's
 * virtual authenticator.
 */

/** What the encoder takes: integers, text, bytes, and maps (string keys, or any keys in a Map). */
type Cbor = number | string | Uint8Array | ReadonlyMap<Cbor, Cbor> | { readonly [key: string]: Cbor };

/** A CBOR item's head (RFC 8949 §3): the major type and the length or value. */
function head(major: number, value: number): Buffer {
  if (value < 24) return Buffer.from([(major << 5) | value]);
  if (value < 0x100) return Buffer.from([(major << 5) | 24, value]);
  if (value < 0x10000) {
    const bytes = Buffer.from([(major << 5) | 25, 0, 0]);
    bytes.writeUInt16BE(value, 1);
    return bytes;
  }
  const bytes = Buffer.from([(major << 5) | 26, 0, 0, 0, 0]);
  bytes.writeUInt32BE(value, 1);
  return bytes;
}

export function cbor(value: Cbor): Buffer {
  if (typeof value === 'number') return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === 'string') {
    const text = Buffer.from(value, 'utf8');
    return Buffer.concat([head(3, text.length), text]);
  }
  if (value instanceof Uint8Array) return Buffer.concat([head(2, value.length), value]);
  const entries: [Cbor, Cbor][] = value instanceof Map ? [...(value as ReadonlyMap<Cbor, Cbor>).entries()] : Object.entries(value);
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([key, item]) => [cbor(key), cbor(item)])]);
}

const sha256 = (data: Uint8Array | string): Buffer => createHash('sha256').update(data).digest();

// Authenticator data flags (WebAuthn §6.1): user present, user verified, backup eligible and state, attested credential.
const UP = 0x01;
const UV = 0x04;
const BE = 0x08;
const BS = 0x10;
const AT = 0x40;

export interface SoftOptions {
  /** Whether the user is verified (a fingerprint or PIN); true unless a test says otherwise. */
  readonly userVerified?: boolean;
  /** Whether the passkey is synced by its provider. */
  readonly backedUp?: boolean;
}

/** Where an answer claims to come from, to test answers made for another site. */
export interface AnswerOverrides {
  readonly origin?: string;
  readonly rpID?: string;
  /** The signature counter to report, instead of the next one. */
  readonly counter?: number;
}

export class SoftAuthenticator {
  readonly credentialId = randomBytes(16);
  readonly id = this.credentialId.toString('base64url');
  private readonly keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  private counter = 0;

  constructor(
    private readonly site: { readonly origin: string; readonly rpID: string },
    private readonly options: SoftOptions = {},
  ) {}

  private flags(extra: number): number {
    const verified = this.options.userVerified ?? true;
    return UP | (verified ? UV : 0) | (this.options.backedUp === true ? BE | BS : 0) | extra;
  }

  private authData(rpID: string, flags: number, counter: number, attested?: Buffer): Buffer {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter, 0);
    return Buffer.concat([sha256(rpID), Buffer.from([flags]), count, ...(attested === undefined ? [] : [attested])]);
  }

  private clientData(type: 'webauthn.create' | 'webauthn.get', challenge: string, origin: string): Buffer {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }), 'utf8');
  }

  /** The public key as COSE_Key (RFC 9053): EC2, ES256, P-256, x and y. */
  private coseKey(): Buffer {
    const jwk = this.keys.publicKey.export({ format: 'jwk' });
    const x = Buffer.from(jwk.x ?? '', 'base64url');
    const y = Buffer.from(jwk.y ?? '', 'base64url');
    return cbor(
      new Map<Cbor, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, x],
        [-3, y],
      ]),
    );
  }

  /** `navigator.credentials.create`'s answer to `challenge`, as `@simplewebauthn/browser` sends it. */
  register(challenge: string, overrides: AnswerOverrides = {}): RegistrationResponseJSON {
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(this.credentialId.length, 0);
    const attested = Buffer.concat([Buffer.alloc(16), idLength, this.credentialId, this.coseKey()]);
    const authData = this.authData(overrides.rpID ?? this.site.rpID, this.flags(AT), this.counter, attested);
    const attestationObject = cbor({ fmt: 'none', attStmt: {}, authData });
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      clientExtensionResults: {},
      authenticatorAttachment: 'platform',
      response: {
        clientDataJSON: this.clientData('webauthn.create', challenge, overrides.origin ?? this.site.origin).toString('base64url'),
        attestationObject: attestationObject.toString('base64url'),
        transports: ['internal'],
      },
    };
  }

  /** `navigator.credentials.get`'s answer to `challenge`: the next counter, signed with the passkey's key. */
  answer(challenge: string, overrides: AnswerOverrides = {}): AuthenticationResponseJSON {
    if (overrides.counter === undefined) this.counter += 1;
    const authenticatorData = this.authData(overrides.rpID ?? this.site.rpID, this.flags(0), overrides.counter ?? this.counter);
    const clientDataJSON = this.clientData('webauthn.get', challenge, overrides.origin ?? this.site.origin);
    const signature = sign('sha256', Buffer.concat([authenticatorData, sha256(clientDataJSON)]), this.keys.privateKey);
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      clientExtensionResults: {},
      authenticatorAttachment: 'platform',
      response: {
        clientDataJSON: clientDataJSON.toString('base64url'),
        authenticatorData: authenticatorData.toString('base64url'),
        signature: signature.toString('base64url'),
        userHandle: Buffer.from('lablo-admin').toString('base64url'),
      },
    };
  }
}
