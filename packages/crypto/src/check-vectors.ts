/**
 * The shared test vectors' checks (RELAY step 29b1): one function that the Node tests
 * (`test/vectors.test.ts`) and the old engines (the vectors page in `dist/tv-vectors`, in a
 * page and in a Blob worker) both run over `test/vectors.json`, so every engine is held to
 * the same answers. `test/make-vectors.ts` computes those answers with Node's own crypto
 * (OpenSSL) and tweetnacl, never through this package.
 *
 * Its own entry point (`@lablo/crypto/check-vectors`): the app never imports it. Plain ES2017
 * loops; it runs on Chromium 53.
 */
import type { BackupEnvelope, SealedPayload, SyncEnvelope } from './index';
import {
  backupKeys,
  boxKeyPairFromSecretKey,
  blocklistHash,
  concatBytes,
  relayDoorKey,
  relayDoorName,
  RELAY_HELPER_PROOF_LABEL,
  RELAY_SESSION_LABEL,
  deriveBackupMaster,
  deriveHouseholdKey,
  fileCipherLength,
  frameNonce,
  fromBase64Url,
  hkdfSha256,
  hmacSha256,
  householdKeys,
  licenceKeys,
  openBackup,
  openFile,
  openHouseholdLink,
  openPairPayload,
  openSeatLabel,
  acceptRelaySession,
  startRelaySession,
  randomBytes,
  scrypt,
  sealBackup,
  sealFile,
  sealHouseholdLink,
  sealPairPayload,
  sealSeatLabel,
  sha256,
  signDetached,
  signKeyPairFromSeed,
  signLicenceToken,
  toBase64Url,
  tokenHash,
  utf8,
  verifyLicenceToken,
  verifySignature,
  guideSid,
  newListId,
  openSection,
  sealSection,
  sourceSid,
  syncKeys,
  SYNC_LIST_ID_BYTES,
  FILE_FRAME_BYTES,
  FILE_FRAME_OVERHEAD,
} from './index';
import { fromHex, patternBytes, toHex } from './test-support';

/** Bytes are lowercase hex in the file; wire values (base64url) are as they go on the wire. */
export interface CryptoVectors {
  readonly version: 1;
  readonly base64url: ReadonlyArray<{ readonly hex: string; readonly b64url: string }>;
  /** Strings `fromBase64Url` must refuse. */
  readonly base64urlInvalid: readonly string[];
  readonly sha256: ReadonlyArray<{ readonly data: string; readonly digest: string }>;
  readonly hmacSha256: ReadonlyArray<{ readonly key: string; readonly data: string; readonly mac: string }>;
  readonly hkdfSha256: ReadonlyArray<{ readonly ikm: string; readonly salt: string | null; readonly info: string; readonly length: number; readonly okm: string }>;
  readonly scrypt: ReadonlyArray<{ readonly password: string; readonly salt: string; readonly N: number; readonly r: number; readonly p: number; readonly dkLen: number; readonly key: string }>;
  readonly backup: ReadonlyArray<{
    readonly deviceSecret: string;
    readonly platform: string;
    readonly appId: string;
    readonly master: string;
    readonly lookupId: string;
    readonly writeToken: string;
    readonly writeTokenHash: string;
    readonly encKey: string;
    readonly localKey: string;
    readonly plain: string;
    readonly nonce: string;
    readonly envelope: BackupEnvelope;
  }>;
  readonly pairing: ReadonlyArray<{
    readonly tvSecretKey: string;
    readonly tvPublicKey: string;
    readonly phoneSecretKey: string;
    readonly phonePublicKey: string;
    readonly nonce: string;
    readonly plain: string;
    readonly sealed: SealedPayload;
  }>;
  readonly frameNonces: ReadonlyArray<{ readonly base: string; readonly index: number; readonly nonce: string }>;
  /** A file of `patternBytes(size, seed)`: each frame's length and SHA-256 (together, the whole file). */
  readonly file: ReadonlyArray<{
    readonly key: string;
    readonly base: string;
    readonly size: number;
    readonly seed: number;
    readonly frames: ReadonlyArray<{ readonly length: number; readonly sha256: string }>;
  }>;
  readonly ed25519: ReadonlyArray<{ readonly seed: string; readonly publicKey: string; readonly message: string; readonly signature: string }>;
  readonly verify: ReadonlyArray<{ readonly message: string; readonly signature: string; readonly publicKeys: readonly string[]; readonly valid: boolean }>;
  readonly blocklist: ReadonlyArray<{ readonly salt: string; readonly host: string; readonly hash: string }>;
  /** The TV's licence values from a backup master (ADR-016 §A), and the server's hashes of them. */
  readonly licence: ReadonlyArray<{
    readonly master: string;
    readonly tvId: string;
    readonly secret: string;
    readonly tvIdHash: string;
    readonly secretHash: string;
  }>;
  /** A token signed by a seed's key: `doc` the exact text, `sig` and `publicKey` base64url (ADR-016 §D). */
  readonly licenceToken: ReadonlyArray<{ readonly seed: string; readonly publicKey: string; readonly doc: string; readonly sig: string }>;
  /** The TV's token check, wire values as they come (base64url signature and keys). */
  readonly licenceVerify: ReadonlyArray<{ readonly doc: string; readonly sig: string; readonly tokenKeys: readonly string[]; readonly valid: boolean }>;
  /** A Lablo code's household (ADR-016 §B): its key, the server's values, a seat label sealed. */
  readonly household: ReadonlyArray<{
    readonly code: string;
    readonly key: string;
    readonly householdId: string;
    readonly auth: string;
    readonly authHash: string;
    readonly labelKey: string;
    readonly label: string;
    readonly labelNonce: string;
    readonly sealedLabel: { readonly nonce: string; readonly ct: string };
  }>;
  /** The code boxed to a new TV's pairing key (pairing purpose `link`). */
  readonly householdLink: ReadonlyArray<{
    readonly code: string;
    readonly tvSecretKey: string;
    readonly senderSecretKey: string;
    readonly nonce: string;
    readonly sealed: SealedPayload;
  }>;
  /**
   * A relay session (ADR-017, step 77b1): the keys and the reveal given, the frames as they go on
   * the wire (hex), the phone's frames numbered from 1 and the TV's from 2 (the accept's is 1).
   */
  readonly relaySession: ReadonlyArray<{
    readonly tvSecretKey: string;
    readonly phoneSecretKey: string;
    readonly tvEphemeralSecretKey: string;
    readonly reveal: string;
    readonly open: string;
    readonly tvBody: string;
    readonly acceptSalt: string;
    readonly accept: string;
    readonly phoneFrames: ReadonlyArray<{ readonly body: string; readonly salt: string; readonly frame: string }>;
    readonly tvFrames: ReadonlyArray<{ readonly body: string; readonly salt: string; readonly frame: string }>;
    readonly sas: string;
  }>;
  /** Keys of low order (hex): X25519 with each gives zero, so every side refuses them. */
  readonly relayLowOrder: readonly string[];
  /**
   * A helper's session (step 79b2a): the session's keys and reveal as in `relaySession` (the TV's
   * room key is its helper key), the phone's helper secret, its proof over the session, and the
   * TV's door key and name from the TV's helper secret (hex).
   */
  readonly relayHelper: ReadonlyArray<{
    readonly tvSecretKey: string;
    readonly phoneSecretKey: string;
    readonly tvEphemeralSecretKey: string;
    readonly reveal: string;
    readonly helperSecretKey: string;
    readonly proof: string;
    readonly doorKey: string;
    readonly doorName: string;
  }>;
  /**
   * Sync across TVs (ADR-018 §B, step 80b1): a household key (hex), its sections' slots (base64url)
   * and keys (hex) and its id key; sources' and guides' household ids; sections sealed.
   */
  readonly sync: ReadonlyArray<{
    readonly key: string;
    readonly sections: readonly string[];
    readonly slots: Readonly<Record<string, string>>;
    readonly keys: Readonly<Record<string, string>>;
    readonly idKey: string;
    readonly sources: ReadonlyArray<{ readonly identity: string; readonly sid: string }>;
    readonly guides: ReadonlyArray<{ readonly link: string; readonly sid: string }>;
    readonly sealed: ReadonlyArray<{ readonly section: string; readonly plain: string; readonly nonce: string; readonly envelope: SyncEnvelope }>;
  }>;
}

export interface VectorResult {
  /** `section[i].what`, the same on every engine. */
  readonly name: string;
  readonly ok: boolean;
  /** What differed, or the error. Empty when ok. */
  readonly detail: string;
  /** The check's time, ms (the backup's scrypt is the one that matters on a TV). */
  readonly ms: number;
}

type Check = () => Promise<string> | string;

const same = (what: string, got: string, want: string): string => (got === want ? '' : `${what}: got ${got}, expected ${want}`);

function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** Runs every check in order; one check's error is its own failure, never the others'. */
export async function checkVectors(vectors: CryptoVectors): Promise<VectorResult[]> {
  const checks: Array<{ name: string; run: Check }> = [];
  const add = (name: string, run: Check): void => {
    checks.push({ name, run });
  };

  for (let i = 0; i < vectors.base64url.length; i++) {
    const v = vectors.base64url[i]!;
    add(`base64url[${i}].encode`, () => same('b64url', toBase64Url(fromHex(v.hex)), v.b64url));
    add(`base64url[${i}].decode`, () => {
      const bytes = fromBase64Url(v.b64url);
      return bytes === null ? 'refused' : same('hex', toHex(bytes), v.hex);
    });
  }
  for (let i = 0; i < vectors.base64urlInvalid.length; i++) {
    const text = vectors.base64urlInvalid[i]!;
    add(`base64urlInvalid[${i}]`, () => (fromBase64Url(text) === null ? '' : `accepted ${text}`));
  }
  for (let i = 0; i < vectors.sha256.length; i++) {
    const v = vectors.sha256[i]!;
    add(`sha256[${i}]`, () => same('digest', toHex(sha256(fromHex(v.data))), v.digest));
  }
  for (let i = 0; i < vectors.hmacSha256.length; i++) {
    const v = vectors.hmacSha256[i]!;
    add(`hmacSha256[${i}]`, () => same('mac', toHex(hmacSha256(fromHex(v.key), fromHex(v.data))), v.mac));
  }
  for (let i = 0; i < vectors.hkdfSha256.length; i++) {
    const v = vectors.hkdfSha256[i]!;
    add(`hkdfSha256[${i}]`, () => same('okm', toHex(hkdfSha256(fromHex(v.ikm), fromHex(v.info), v.length, v.salt === null ? undefined : fromHex(v.salt))), v.okm));
  }
  for (let i = 0; i < vectors.scrypt.length; i++) {
    const v = vectors.scrypt[i]!;
    add(`scrypt[${i}]`, async () => same('key', toHex(await scrypt(fromHex(v.password), fromHex(v.salt), { N: v.N, r: v.r, p: v.p, dkLen: v.dkLen })), v.key));
  }
  for (let i = 0; i < vectors.backup.length; i++) {
    const v = vectors.backup[i]!;
    add(`backup[${i}].master`, async () => same('master', toHex(await deriveBackupMaster(v.deviceSecret, v.platform, v.appId)), v.master));
    add(`backup[${i}].keys`, () => {
      const keys = backupKeys(fromHex(v.master));
      return (
        same('lookupId', keys.lookupId, v.lookupId) +
        same('writeToken', keys.writeToken, v.writeToken) +
        same('encKey', toHex(keys.encKey), v.encKey) +
        same('localKey', toHex(keys.localKey), v.localKey)
      );
    });
    add(`backup[${i}].writeTokenHash`, () => same('hash', tokenHash(v.writeToken) ?? 'null', v.writeTokenHash));
    add(`backup[${i}].seal`, () => {
      const sealed = sealBackup(fromHex(v.plain), fromHex(v.encKey), fromHex(v.nonce));
      return same('v', String(sealed.v), String(v.envelope.v)) + same('kdf', sealed.kdf, v.envelope.kdf) + same('nonce', sealed.nonce, v.envelope.nonce) + same('ct', sealed.ct, v.envelope.ct);
    });
    add(`backup[${i}].open`, () => {
      const plain = openBackup(v.envelope, fromHex(v.encKey));
      if (plain === null) return 'refused';
      const wrong = openBackup(v.envelope, fromHex(v.localKey));
      return same('plain', toHex(plain), v.plain) + (wrong === null ? '' : 'opened under localKey');
    });
  }
  for (let i = 0; i < vectors.pairing.length; i++) {
    const v = vectors.pairing[i]!;
    add(`pairing[${i}].keys`, () => {
      const tv = boxKeyPairFromSecretKey(fromHex(v.tvSecretKey));
      const phone = boxKeyPairFromSecretKey(fromHex(v.phoneSecretKey));
      return same('tvPublicKey', toHex(tv.publicKey), v.tvPublicKey) + same('phonePublicKey', toHex(phone.publicKey), v.phonePublicKey);
    });
    add(`pairing[${i}].seal`, () => {
      const phone = boxKeyPairFromSecretKey(fromHex(v.phoneSecretKey));
      const sealed = sealPairPayload(fromHex(v.plain), fromHex(v.tvPublicKey), phone, fromHex(v.nonce));
      return same('phonePk', sealed.phonePk, v.sealed.phonePk) + same('nonce', sealed.nonce, v.sealed.nonce) + same('ct', sealed.ct, v.sealed.ct);
    });
    add(`pairing[${i}].open`, () => {
      const plain = openPairPayload(v.sealed, fromHex(v.tvSecretKey));
      return plain === null ? 'refused' : same('plain', toHex(plain), v.plain);
    });
  }
  for (let i = 0; i < vectors.frameNonces.length; i++) {
    const v = vectors.frameNonces[i]!;
    add(`frameNonces[${i}]`, () => same('nonce', toHex(frameNonce(fromHex(v.base), v.index)), v.nonce));
  }
  for (let i = 0; i < vectors.file.length; i++) {
    const v = vectors.file[i]!;
    add(`file[${i}]`, () => {
      const plain = patternBytes(v.size, v.seed);
      const key = fromHex(v.key);
      const base = fromHex(v.base);
      const ct = sealFile(plain, key, base);
      let out = same('length', String(ct.length), String(fileCipherLength(v.size)));
      out += same('frames', String(Math.ceil(ct.length / (FILE_FRAME_BYTES + FILE_FRAME_OVERHEAD))), String(v.frames.length));
      for (let f = 0; f < v.frames.length; f++) {
        const start = f * (FILE_FRAME_BYTES + FILE_FRAME_OVERHEAD);
        const frame = ct.subarray(start, Math.min(start + FILE_FRAME_BYTES + FILE_FRAME_OVERHEAD, ct.length));
        out += same(`frame ${f} length`, String(frame.length), String(v.frames[f]!.length)) + same(`frame ${f}`, toHex(sha256(frame)), v.frames[f]!.sha256);
      }
      const opened = openFile(ct, key, base, v.size);
      return out + (opened === null ? 'did not open' : same('opened', toHex(sha256(opened)), toHex(sha256(plain))));
    });
  }
  for (let i = 0; i < vectors.ed25519.length; i++) {
    const v = vectors.ed25519[i]!;
    add(`ed25519[${i}]`, () => {
      const pair = signKeyPairFromSeed(fromHex(v.seed));
      const signature = signDetached(fromHex(v.message), pair.secretKey);
      return same('publicKey', toHex(pair.publicKey), v.publicKey) + same('signature', toHex(signature), v.signature);
    });
  }
  for (let i = 0; i < vectors.verify.length; i++) {
    const v = vectors.verify[i]!;
    add(`verify[${i}]`, () => {
      const keys: Uint8Array[] = [];
      for (let k = 0; k < v.publicKeys.length; k++) keys.push(fromHex(v.publicKeys[k]!));
      return same('valid', String(verifySignature(fromHex(v.message), fromHex(v.signature), keys)), String(v.valid));
    });
  }
  for (let i = 0; i < vectors.blocklist.length; i++) {
    const v = vectors.blocklist[i]!;
    add(`blocklist[${i}]`, () => same('hash', blocklistHash(v.salt, v.host), v.hash));
  }
  for (let i = 0; i < vectors.licence.length; i++) {
    const v = vectors.licence[i]!;
    add(`licence[${i}].keys`, () => {
      const keys = licenceKeys(fromHex(v.master));
      return same('tvId', keys.tvId, v.tvId) + same('secret', keys.secret, v.secret) + same('tvIdHash', keys.tvIdHash, v.tvIdHash);
    });
    // What the server keeps of each (its tokenHash), from the wire values alone.
    add(`licence[${i}].hashes`, () => same('tvIdHash', tokenHash(v.tvId) ?? 'null', v.tvIdHash) + same('secretHash', tokenHash(v.secret) ?? 'null', v.secretHash));
  }
  for (let i = 0; i < vectors.licenceToken.length; i++) {
    const v = vectors.licenceToken[i]!;
    add(`licenceToken[${i}].sign`, () => {
      const pair = signKeyPairFromSeed(fromHex(v.seed));
      const token = signLicenceToken(v.doc, pair.secretKey);
      return same('publicKey', toBase64Url(pair.publicKey), v.publicKey) + same('sig', token.sig, v.sig);
    });
    add(`licenceToken[${i}].verify`, () => (verifyLicenceToken({ doc: v.doc, sig: v.sig }, [v.publicKey]) ? '' : 'refused'));
  }
  for (let i = 0; i < vectors.licenceVerify.length; i++) {
    const v = vectors.licenceVerify[i]!;
    add(`licenceVerify[${i}]`, () => same('valid', String(verifyLicenceToken({ doc: v.doc, sig: v.sig }, v.tokenKeys)), String(v.valid)));
  }
  for (let i = 0; i < vectors.household.length; i++) {
    const v = vectors.household[i]!;
    add(`household[${i}].key`, async () => same('key', toHex(await deriveHouseholdKey(v.code)), v.key));
    add(`household[${i}].keys`, () => {
      const keys = householdKeys(fromHex(v.key));
      return same('householdId', keys.householdId, v.householdId) + same('auth', keys.auth, v.auth) + same('labelKey', toHex(keys.labelKey), v.labelKey);
    });
    add(`household[${i}].authHash`, () => same('authHash', tokenHash(v.auth) ?? 'null', v.authHash));
    add(`household[${i}].seal`, () => {
      const sealed = sealSeatLabel(v.label, fromHex(v.labelKey), fromHex(v.labelNonce));
      return same('nonce', sealed.nonce, v.sealedLabel.nonce) + same('ct', sealed.ct, v.sealedLabel.ct);
    });
    add(`household[${i}].open`, () => {
      const label = openSeatLabel(v.sealedLabel, fromHex(v.labelKey));
      if (label === null) return 'refused';
      // Under the household key itself (not the label key) it must not open.
      return same('label', label, v.label) + (openSeatLabel(v.sealedLabel, fromHex(v.key)) === null ? '' : 'opened under the household key');
    });
  }
  for (let i = 0; i < vectors.householdLink.length; i++) {
    const v = vectors.householdLink[i]!;
    add(`householdLink[${i}].seal`, () => {
      const tv = boxKeyPairFromSecretKey(fromHex(v.tvSecretKey));
      const sealed = sealHouseholdLink(v.code, tv.publicKey, boxKeyPairFromSecretKey(fromHex(v.senderSecretKey)), fromHex(v.nonce));
      return same('phonePk', sealed.phonePk, v.sealed.phonePk) + same('nonce', sealed.nonce, v.sealed.nonce) + same('ct', sealed.ct, v.sealed.ct);
    });
    add(`householdLink[${i}].open`, () => same('code', openHouseholdLink(v.sealed, fromHex(v.tvSecretKey)) ?? 'null', v.code));
  }
  for (let i = 0; i < vectors.relaySession.length; i++) {
    const v = vectors.relaySession[i]!;
    const tv = boxKeyPairFromSecretKey(fromHex(v.tvSecretKey));
    const phone = boxKeyPairFromSecretKey(fromHex(v.phoneSecretKey));
    const ephemeral = boxKeyPairFromSecretKey(fromHex(v.tvEphemeralSecretKey));
    const tvSession = () => acceptRelaySession(tv, fromHex(v.open), fromHex(v.tvBody), ephemeral, fromHex(v.acceptSalt));
    add(`relaySession[${i}].open`, () => same('open', toHex(startRelaySession(tv.publicKey, phone, fromHex(v.reveal)).frame), v.open));
    add(`relaySession[${i}].accept`, () => {
      const accepted = tvSession();
      return accepted === null ? 'refused' : same('accept', toHex(accepted.frame), v.accept);
    });
    // The phone: the TV's accept opens to its hello and the number; its frames seal as given and
    // the TV's open, once each; its own frame doesn't open on its side.
    add(`relaySession[${i}].phone`, () => {
      const opened = startRelaySession(tv.publicKey, phone, fromHex(v.reveal)).accept(fromHex(v.accept));
      if (opened === null) return 'refused the accept';
      let out = same('tvBody', toHex(opened.body), v.tvBody) + same('sas', opened.session.sas, v.sas);
      for (let f = 0; f < v.phoneFrames.length; f++) {
        const frame = v.phoneFrames[f]!;
        out += same(`phoneFrames[${f}]`, toHex(opened.session.seal(fromHex(frame.body), fromHex(frame.salt))), frame.frame);
      }
      for (let f = 0; f < v.tvFrames.length; f++) {
        const body = opened.session.open(fromHex(v.tvFrames[f]!.frame));
        out += body === null ? `tvFrames[${f}] refused` : same(`tvFrames[${f}] body`, toHex(body), v.tvFrames[f]!.body);
      }
      if (opened.session.open(fromHex(v.tvFrames[0]!.frame)) !== null) out += 'opened a frame twice';
      if (opened.session.open(fromHex(v.phoneFrames[0]!.frame)) !== null) out += 'opened its own frame';
      return out;
    });
    // The TV: the phone's frames open, once each; the reveal gives the number and a changed one
    // nothing; its frames seal as given; its own frame doesn't open on its side.
    add(`relaySession[${i}].tv`, () => {
      const accepted = tvSession();
      if (accepted === null) return 'refused the open';
      let out = '';
      for (let f = 0; f < v.phoneFrames.length; f++) {
        const body = accepted.session.open(fromHex(v.phoneFrames[f]!.frame));
        out += body === null ? `phoneFrames[${f}] refused` : same(`phoneFrames[${f}] body`, toHex(body), v.phoneFrames[f]!.body);
      }
      if (accepted.session.open(fromHex(v.phoneFrames[0]!.frame)) !== null) out += 'opened a frame twice';
      out += same('sas', accepted.session.confirm(fromHex(v.reveal)) ?? 'null', v.sas);
      const wrong = fromHex(v.reveal);
      wrong[31] = wrong[31]! ^ 1;
      if (accepted.session.confirm(wrong) !== null) out += 'confirmed a changed reveal';
      for (let f = 0; f < v.tvFrames.length; f++) {
        const frame = v.tvFrames[f]!;
        out += same(`tvFrames[${f}]`, toHex(accepted.session.seal(fromHex(frame.body), fromHex(frame.salt))), frame.frame);
      }
      if (accepted.session.open(fromHex(v.tvFrames[0]!.frame)) !== null) out += 'opened its own frame';
      return out;
    });
  }
  for (let i = 0; i < vectors.relayLowOrder.length; i++) {
    const key = fromHex(vectors.relayLowOrder[i]!);
    add(`relayLowOrder[${i}]`, () => {
      const tv = boxKeyPairFromSecretKey(patternBytes(32, 201));
      const reveal = patternBytes(32, 202);
      let out = '';
      // As the phone's key in an open, the TV refuses it.
      const open = new Uint8Array(65);
      open[0] = 1;
      open.set(key, 1);
      open.set(sha256(reveal), 33);
      if (acceptRelaySession(tv, open, new Uint8Array(0)) !== null) out += 'the TV accepted it as the phone key; ';
      // As the TV's session key in an accept, the phone refuses it.
      const start = startRelaySession(tv.publicKey);
      const good = acceptRelaySession(tv, start.frame, new Uint8Array(0));
      if (good === null) return 'the TV refused a good open';
      const bad = new Uint8Array(good.frame);
      bad.set(key, 1);
      if (start.accept(bad) !== null) out += 'the phone accepted it as the TV session key; ';
      // As a helper's key, the TV refuses it, even with the proof anyone can make for it (X25519 gives zero).
      const th = sha256(concatBytes(concatBytes(concatBytes(utf8(RELAY_SESSION_LABEL), tv.publicKey), start.frame.subarray(1)), good.frame.subarray(1, 33)));
      if (good.session.checkHelper(key, hmacSha256(new Uint8Array(32), concatBytes(utf8(RELAY_HELPER_PROOF_LABEL), th)))) out += 'the TV took it as a helper key; ';
      // As the TV's room key, the phone won't start.
      let started = true;
      try {
        startRelaySession(key);
      } catch {
        started = false;
      }
      return out + (started ? 'the phone started with it as the TV key' : '');
    });
  }
  for (let i = 0; i < vectors.relayHelper.length; i++) {
    const v = vectors.relayHelper[i]!;
    const tv = boxKeyPairFromSecretKey(fromHex(v.tvSecretKey));
    const phone = boxKeyPairFromSecretKey(fromHex(v.phoneSecretKey));
    const ephemeral = boxKeyPairFromSecretKey(fromHex(v.tvEphemeralSecretKey));
    const helper = boxKeyPairFromSecretKey(fromHex(v.helperSecretKey));
    const start = () => startRelaySession(tv.publicKey, phone, fromHex(v.reveal));
    add(`relayHelper[${i}].door`, () => {
      const key = relayDoorKey(fromHex(v.tvSecretKey));
      return same('doorKey', toHex(key), v.doorKey) + same('doorName', toHex(relayDoorName(key)), v.doorName);
    });
    // The phone: its proof over the session it opened.
    add(`relayHelper[${i}].phone`, () => {
      const started = start();
      const accepted = acceptRelaySession(tv, started.frame, new Uint8Array(0), ephemeral);
      if (accepted === null) return 'the TV refused the open';
      const opened = started.accept(accepted.frame);
      return opened === null ? 'refused the accept' : same('proof', toHex(opened.session.helperProof(helper.secretKey)), v.proof);
    });
    // The TV: the proof checks for the helper's key, and neither a changed proof nor another key does.
    add(`relayHelper[${i}].tv`, () => {
      const accepted = acceptRelaySession(tv, start().frame, new Uint8Array(0), ephemeral);
      if (accepted === null) return 'refused the open';
      let out = accepted.session.checkHelper(helper.publicKey, fromHex(v.proof)) ? '' : 'refused the proof; ';
      const wrong = fromHex(v.proof);
      wrong[0] = wrong[0]! ^ 1;
      if (accepted.session.checkHelper(helper.publicKey, wrong)) out += 'took a changed proof; ';
      if (accepted.session.checkHelper(phone.publicKey, fromHex(v.proof))) out += 'took the proof for another key';
      return out;
    });
  }
  for (let i = 0; i < vectors.sync.length; i++) {
    const v = vectors.sync[i]!;
    add(`sync[${i}].keys`, () => {
      const keys = syncKeys(fromHex(v.key), v.sections);
      let out = same('sections', String(Object.keys(keys.slots).length), String(Object.keys(v.slots).length));
      for (let j = 0; j < v.sections.length; j++) {
        const section = v.sections[j]!;
        out += same(`slot ${section}`, keys.slots[section]!, v.slots[section]!) + same(`key ${section}`, toHex(keys.keys[section]!), v.keys[section]!);
      }
      return out + same('idKey', toHex(keys.idKey), v.idKey);
    });
    add(`sync[${i}].sids`, () => {
      const idKey = fromHex(v.idKey);
      let out = '';
      for (let j = 0; j < v.sources.length; j++) out += same(`source ${j}`, sourceSid(idKey, v.sources[j]!.identity), v.sources[j]!.sid);
      for (let j = 0; j < v.guides.length; j++) out += same(`guide ${j}`, guideSid(idKey, v.guides[j]!.link), v.guides[j]!.sid);
      return out;
    });
    add(`sync[${i}].seal`, () => {
      let out = '';
      for (let j = 0; j < v.sealed.length; j++) {
        const s = v.sealed[j]!;
        const envelope = sealSection(fromHex(s.plain), fromHex(v.keys[s.section]!), fromHex(s.nonce));
        out += same(`v ${j}`, String(envelope.v), String(s.envelope.v)) + same(`nonce ${j}`, envelope.nonce, s.envelope.nonce) + same(`ct ${j}`, envelope.ct, s.envelope.ct);
      }
      return out;
    });
    // Each opens under its section's key, and neither under the next section's key nor the id key.
    add(`sync[${i}].open`, () => {
      let out = '';
      for (let j = 0; j < v.sealed.length; j++) {
        const s = v.sealed[j]!;
        const plain = openSection(s.envelope, fromHex(v.keys[s.section]!));
        out += plain === null ? `refused ${j}; ` : same(`plain ${j}`, toHex(plain), s.plain);
        let at = 0;
        while (at < v.sections.length && v.sections[at] !== s.section) at++;
        const next = v.sections[(at + 1) % v.sections.length]!;
        if (openSection(s.envelope, fromHex(v.keys[next]!)) !== null) out += `${j} opened under the key of ${next}; `;
        if (openSection(s.envelope, fromHex(v.idKey)) !== null) out += `${j} opened under the id key; `;
      }
      return out;
    });
  }
  // A list's household id: 16 fresh random bytes, 22 characters (nothing to compare across engines).
  add('syncListId', () => {
    const a = newListId();
    const b = newListId();
    const bytes = fromBase64Url(a);
    return same('length', String(a.length), '22') + same('bytes', String(bytes === null ? -1 : bytes.length), String(SYNC_LIST_ID_BYTES)) + (a === b ? 'the same id twice' : '');
  });
  // The engine's CSPRNG reaches tweetnacl (in a worker too); nothing to compare across engines.
  add('random', () => {
    const a = randomBytes(32);
    const b = randomBytes(32);
    return same('length', String(a.length), '32') + (toHex(a) === toHex(b) ? 'the same bytes twice' : '');
  });
  // The labels are UTF-8 (an Arabic device secret or salt would be).
  add('utf8', () => same('hex', toHex(utf8('لابلو')), 'd984d8a7d8a8d984d988'));

  const results: VectorResult[] = [];
  for (let i = 0; i < checks.length; i++) {
    const check = checks[i]!;
    const started = Date.now();
    try {
      const detail = await check.run();
      results.push({ name: check.name, ok: detail === '', detail, ms: Date.now() - started });
    } catch (error) {
      results.push({ name: check.name, ok: false, detail: errorText(error), ms: Date.now() - started });
    }
  }
  return results;
}
