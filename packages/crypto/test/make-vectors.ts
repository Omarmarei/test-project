/**
 * Makes `vectors.json`, the shared test vectors of @lablo/crypto (RELAY step 29b1).
 *
 * Every answer comes from a second implementation, never from the package under test:
 * - Node's own crypto (OpenSSL): base64url, SHA-256, HMAC, HKDF, scrypt, the X25519 and
 *   Ed25519 public keys, the Ed25519 signatures;
 * - tweetnacl called directly (the package only wraps it): `box` and `secretbox`;
 * - BigInt arithmetic for the frame nonces (the package adds byte by byte);
 * - the relay session (step 77b1) by hand: Node's X25519 (`diffieHellman`), HKDF and SHA-256, and
 *   tweetnacl's `secretbox` called directly; a helper's proof and the TV's door (step 79b2a) with
 *   Node's X25519, HMAC, HKDF and SHA-256.
 *
 * `pnpm exec tsx packages/crypto/test/make-vectors.ts --write` rewrites the file;
 * `vectors.test.ts` fails when the file and this generator disagree.
 */
import { createHash, createHmac, createPrivateKey, createPublicKey, diffieHellman, hkdfSync, scryptSync, sign } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import nacl from 'tweetnacl';
import type { CryptoVectors } from '../src/check-vectors';
import { patternBytes } from '../src/test-support';

export const VECTORS_FILE = path.join(import.meta.dirname, 'vectors.json');

const FRAME = 1048576;
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');
const b64url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
const text = (value: string): Uint8Array => new Uint8Array(Buffer.from(value, 'utf8'));
const bytesOf = (value: string): Uint8Array => new Uint8Array(Buffer.from(value, 'hex'));
const sha256 = (data: Uint8Array): Uint8Array => new Uint8Array(createHash('sha256').update(data).digest());
const hmac = (key: Uint8Array, data: Uint8Array): Uint8Array => new Uint8Array(createHmac('sha256', key).update(data).digest());
const hkdf = (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Uint8Array => new Uint8Array(hkdfSync('sha256', ikm, salt, info, length));
const scrypt = (password: Uint8Array, salt: Uint8Array, N: number, r: number, p: number, dkLen: number): Uint8Array =>
  new Uint8Array(scryptSync(password, salt, dkLen, { N, r, p, maxmem: 256 * 1024 * 1024 }));

/** The last 32 bytes of a public key's SPKI DER: the raw X25519 or Ed25519 key. */
function publicKeyOf(pkcs8Prefix: string, secret: Uint8Array): Uint8Array {
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from(pkcs8Prefix, 'hex'), Buffer.from(secret)]), format: 'der', type: 'pkcs8' });
  const spki = createPublicKey(key).export({ format: 'der', type: 'spki' });
  return new Uint8Array(spki.subarray(spki.length - 32));
}
const X25519_PKCS8 = '302e020100300506032b656e04220420';
const X25519_SPKI = '302a300506032b656e032100';
const ED25519_PKCS8 = '302e020100300506032b657004220420';

function ed25519Sign(seed: Uint8Array, message: Uint8Array): Uint8Array {
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from(ED25519_PKCS8, 'hex'), Buffer.from(seed)]), format: 'der', type: 'pkcs8' });
  return new Uint8Array(sign(null, message, key));
}

/** X25519 by OpenSSL. */
function x25519(secret: Uint8Array, peer: Uint8Array): Uint8Array {
  const privateKey = createPrivateKey({ key: Buffer.concat([Buffer.from(X25519_PKCS8, 'hex'), Buffer.from(secret)]), format: 'der', type: 'pkcs8' });
  const publicKey = createPublicKey({ key: Buffer.concat([Buffer.from(X25519_SPKI, 'hex'), Buffer.from(peer)]), format: 'der', type: 'spki' });
  return new Uint8Array(diffieHellman({ privateKey, publicKey }));
}

/** A relay frame sealed by hand: type 3, the counter (uint32 LE), three zero bytes, the salt, then secretbox. */
function relayFrame(key: Uint8Array, counter: number, body: Uint8Array, salt: Uint8Array): Uint8Array {
  const nonce = Buffer.alloc(24);
  nonce[0] = 3;
  nonce.writeUInt32LE(counter, 1);
  Buffer.from(salt).copy(nonce, 8);
  return new Uint8Array(Buffer.concat([nonce, Buffer.from(nacl.secretbox(body, new Uint8Array(nonce), key))]));
}

interface RelayPlan {
  readonly seeds: readonly [number, number, number];
  readonly revealSeed: number;
  readonly tvBody: string;
  readonly phoneBodies: readonly string[];
  readonly tvBodies: readonly string[];
}

/** The relay session's numbers, by hand (RELAY 77b's refinement). */
function relayParts(tvSecret: Uint8Array, phoneSecret: Uint8Array, ephemeralSecret: Uint8Array, reveal: Uint8Array): { phoneToTv: Uint8Array; tvToPhone: Uint8Array; commit: Uint8Array; sas: string } {
  const tvPk = publicKeyOf(X25519_PKCS8, tvSecret);
  const phonePk = publicKeyOf(X25519_PKCS8, phoneSecret);
  const ephemeralPk = publicKeyOf(X25519_PKCS8, ephemeralSecret);
  const commit = sha256(Buffer.concat([Buffer.from('lablo.relay.v1 commit'), reveal]));
  const th = sha256(Buffer.concat([Buffer.from('lablo.relay.v1'), tvPk, phonePk, commit, ephemeralPk]));
  const ikm = Buffer.concat([x25519(phoneSecret, tvPk), x25519(phoneSecret, ephemeralPk)]);
  const sas = String(Buffer.from(hkdf(reveal, th, text('sas'), 4)).readUInt32BE(0) % 1000000).padStart(6, '0');
  return { phoneToTv: hkdf(ikm, th, text('phone>tv'), 32), tvToPhone: hkdf(ikm, th, text('tv>phone'), 32), commit, sas };
}

function relayVector(plan: RelayPlan): CryptoVectors['relaySession'][number] {
  const [tvSeed, phoneSeed, ephemeralSeed] = plan.seeds;
  const tvSecret = patternBytes(32, tvSeed);
  const phoneSecret = patternBytes(32, phoneSeed);
  const ephemeralSecret = patternBytes(32, ephemeralSeed);
  const reveal = patternBytes(32, plan.revealSeed);
  const parts = relayParts(tvSecret, phoneSecret, ephemeralSecret, reveal);
  const acceptSalt = patternBytes(16, plan.revealSeed + 1);
  const frames = (key: Uint8Array, first: number, bodies: readonly string[], seed: number): CryptoVectors['relaySession'][number]['phoneFrames'] =>
    bodies.map((body, i) => {
      const salt = patternBytes(16, seed + i);
      return { body: hex(text(body)), salt: hex(salt), frame: hex(relayFrame(key, first + i, text(body), salt)) };
    });
  return {
    tvSecretKey: hex(tvSecret),
    phoneSecretKey: hex(phoneSecret),
    tvEphemeralSecretKey: hex(ephemeralSecret),
    reveal: hex(reveal),
    open: hex(Buffer.concat([Buffer.of(1), publicKeyOf(X25519_PKCS8, phoneSecret), parts.commit])),
    tvBody: hex(text(plan.tvBody)),
    acceptSalt: hex(acceptSalt),
    accept: hex(Buffer.concat([Buffer.of(2), publicKeyOf(X25519_PKCS8, ephemeralSecret), relayFrame(parts.tvToPhone, 1, text(plan.tvBody), acceptSalt)])),
    phoneFrames: frames(parts.phoneToTv, 1, plan.phoneBodies, 150),
    tvFrames: frames(parts.tvToPhone, 2, plan.tvBodies, 170),
    sas: parts.sas,
  };
}

/**
 * A helper's proof and the TV's door (step 79b2a), by hand: the session's th with Node's SHA-256 and
 * X25519, the proof with Node's HMAC, the door key with Node's HKDF (no salt), its name with SHA-256.
 * The TV's room key is its helper key here, as in a helper's session.
 */
function relayHelperVector(seeds: readonly [number, number, number], revealSeed: number, helperSeed: number): CryptoVectors['relayHelper'][number] {
  const [tvSeed, phoneSeed, ephemeralSeed] = seeds;
  const tvSecret = patternBytes(32, tvSeed);
  const phoneSecret = patternBytes(32, phoneSeed);
  const ephemeralSecret = patternBytes(32, ephemeralSeed);
  const reveal = patternBytes(32, revealSeed);
  const helperSecret = patternBytes(32, helperSeed);
  const tvPk = publicKeyOf(X25519_PKCS8, tvSecret);
  const commit = sha256(Buffer.concat([Buffer.from('lablo.relay.v1 commit'), reveal]));
  const th = sha256(Buffer.concat([Buffer.from('lablo.relay.v1'), tvPk, publicKeyOf(X25519_PKCS8, phoneSecret), commit, publicKeyOf(X25519_PKCS8, ephemeralSecret)]));
  const doorKey = hkdf(tvSecret, new Uint8Array(0), text('lablo.helper.door'), 16);
  return {
    tvSecretKey: hex(tvSecret),
    phoneSecretKey: hex(phoneSecret),
    tvEphemeralSecretKey: hex(ephemeralSecret),
    reveal: hex(reveal),
    helperSecretKey: hex(helperSecret),
    proof: hex(hmac(x25519(helperSecret, tvPk), Buffer.concat([Buffer.from('lablo.helper.proof'), th]))),
    doorKey: hex(doorKey),
    doorName: hex(sha256(Buffer.concat([Buffer.from('lablo.relay.door'), doorKey])).slice(0, 16)),
  };
}

/** The first reveal seed from `from` whose number starts with a zero (the six digits keep it). */
function zeroLedReveal(seeds: readonly [number, number, number], from: number): number {
  for (let seed = from; ; seed++) {
    if (relayParts(patternBytes(32, seeds[0]), patternBytes(32, seeds[1]), patternBytes(32, seeds[2]), patternBytes(32, seed)).sas.startsWith('0')) return seed;
  }
}

/** `base` + `index` as 192-bit little-endian numbers, by BigInt. */
function addNonce(base: Uint8Array, index: number): Uint8Array {
  let n = 0n;
  for (let i = base.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(base[i]!);
  n = (n + BigInt(index)) % (1n << 192n);
  const out = new Uint8Array(24);
  for (let i = 0; i < 24; i++) {
    out[i] = Number(n & 255n);
    n >>= 8n;
  }
  return out;
}

const flipped = (bytes: Uint8Array, index: number): Uint8Array => {
  const copy = bytes.slice();
  copy[index] = copy[index]! ^ 1;
  return copy;
};

/** A nonce base whose low eight bytes are ff…fe: frame 2 carries through all eight. */
function carryBase(): Uint8Array {
  const base = patternBytes(24, 71);
  base.fill(0xff, 0, 8);
  base[0] = 0xfe;
  return base;
}

function fileVector(key: Uint8Array, base: Uint8Array, size: number, seed: number): CryptoVectors['file'][number] {
  const plain = patternBytes(size, seed);
  const frames: Array<{ length: number; sha256: string }> = [];
  for (let i = 0; i * FRAME < size; i++) {
    const ct = nacl.secretbox(plain.subarray(i * FRAME, Math.min((i + 1) * FRAME, size)), addNonce(base, i), key);
    frames.push({ length: ct.length, sha256: hex(sha256(ct)) });
  }
  return { key: hex(key), base: hex(base), size, seed, frames };
}

export function makeVectors(): CryptoVectors {
  // Backup: one device, as the TV derives it (N = 2^15).
  const deviceSecret = 'LGUDID-0123456789abcdef0123456789abcdef';
  const platform = 'webos';
  const appId = 'com.lablo.iptv';
  const master = scrypt(text(deviceSecret), text(`lablo.backup.v1|${platform}|${appId}`), 32768, 8, 1, 32);
  const writeToken = hmac(master, text('write'));
  const encKey = hkdf(master, new Uint8Array(0), text('enc'), 32);
  const localKey = hkdf(master, new Uint8Array(0), text('local'), 32);
  const backupPlain = text('{"v":7,"sources":[{"kind":"m3u"}],"settings":{"language":"ar"}}');
  const backupNonce = patternBytes(24, 31);

  // Pairing: fixed TV and phone keys.
  const tvSecretKey = patternBytes(32, 41);
  const phoneSecretKey = patternBytes(32, 42);
  const tvPublicKey = publicKeyOf(X25519_PKCS8, tvSecretKey);
  const phonePublicKey = publicKeyOf(X25519_PKCS8, phoneSecretKey);
  const pairNonce = patternBytes(24, 43);
  const pairPlain = text('{"kind":"xtream","server":"http://provider.test:8080","username":"u","password":"p","fileKey":null}');

  // Config signing: the current key and the next one (rotation).
  const seedA = patternBytes(32, 61);
  const seedB = patternBytes(32, 62);
  const publicA = publicKeyOf(ED25519_PKCS8, seedA);
  const publicB = publicKeyOf(ED25519_PKCS8, seedB);
  const config = text('{"issuedAt":"2026-11-16T00:00:00Z","expiresAt":"2026-12-16T00:00:00Z","kill":[]}');
  const signatureA = ed25519Sign(seedA, config);
  const signatureB = ed25519Sign(seedB, config);

  // The licence (ADR-016): the chain from the backup's master, then a second TV.
  const licence = [master, patternBytes(32, 81)].map((licenceMaster) => {
    const licenceKey = hmac(licenceMaster, text('licence'));
    const tvId = hmac(licenceKey, text('id'));
    const secret = hmac(licenceKey, text('secret'));
    return { master: hex(licenceMaster), tvId: b64url(tvId), secret: b64url(secret), tvIdHash: b64url(sha256(tvId)), secretHash: b64url(sha256(secret)) };
  });
  // Two signers: a pattern seed, then the dev licence key (SHA-256 of its public label).
  const day = 86400000;
  const serverNow = Date.UTC(2026, 10, 30, 9, 0, 0);
  const tokenDocs = [
    { v: 1, tvIdHash: licence[0]!.tvIdHash, state: 'trial', seats: 0, serverNow, expiresAt: serverNow + 7 * day, trialEnds: serverNow + 41 * day },
    { v: 1, tvIdHash: licence[1]!.tvIdHash, state: 'licensed', seats: 2, serverNow, expiresAt: serverNow + 31 * day, licence: { kind: 'lifetime' } },
  ].map((doc) => JSON.stringify(doc));
  const tokenSeeds = [patternBytes(32, 82), sha256(text('lablo.licence.dev-key.v1'))];
  const licenceToken = tokenSeeds.map((seed, i) => ({
    seed: hex(seed),
    publicKey: b64url(publicKeyOf(ED25519_PKCS8, seed)),
    doc: tokenDocs[i]!,
    sig: b64url(ed25519Sign(seed, text(tokenDocs[i]!))),
  }));
  const [tokenA, tokenD] = licenceToken as [CryptoVectors['licenceToken'][number], CryptoVectors['licenceToken'][number]];
  const sigA = Buffer.from(tokenA.sig, 'base64url');

  // The household (ADR-016 §B): two Lablo codes, each with a seat label sealed; then the link.
  const household = [
    { code: '3J98T1W45HQZ6K0R2VXN8M7CPD', label: 'Living room', nonce: patternBytes(24, 91) },
    { code: '0123456789ABCDEFGHJKMNPQRS', label: 'غرفة النوم', nonce: patternBytes(24, 92) },
  ].map((h) => {
    const key = scrypt(text(h.code), text('lablo.household.v1'), 32768, 8, 1, 32);
    const auth = hmac(key, text('auth'));
    const labelKey = hkdf(key, new Uint8Array(0), text('label'), 32);
    return {
      code: h.code,
      key: hex(key),
      householdId: b64url(hmac(key, text('household'))),
      auth: b64url(auth),
      authHash: b64url(sha256(auth)),
      labelKey: hex(labelKey),
      label: h.label,
      labelNonce: hex(h.nonce),
      sealedLabel: { nonce: b64url(h.nonce), ct: b64url(nacl.secretbox(text(h.label), h.nonce, labelKey)) },
    };
  });
  // Sync across TVs (ADR-018 §B, step 80b1): each household key's slots, section keys and id key;
  // a source of each kind and a guide; a section sealed, and an empty one. Step 81g4 adds `viewers`.
  const syncSections = ['fav', 'lineup', 'watch', 'recent', 'settings', 'parental', 'sources', 'viewers'];
  const arabicFile = String.fromCharCode(0x642, 0x646, 0x648, 0x627, 0x62a) + '.m3u';
  const sync = [
    {
      hk: bytesOf(household[0]!.key),
      sources: [`http://tv.example.test:8080\nviewer1`, 'http://list.example.test/get.php?type=m3u_plus', `file\n${arabicFile}`],
      guides: ['https://guide.example.test/epg.xml.gz'],
      sealed: [
        { section: 'fav', plain: text('{"v":1,"section":"fav","rev":3,"pruned":0,"items":{},"registers":{}}'), nonce: patternBytes(24, 151) },
        { section: 'parental', plain: new Uint8Array(0), nonce: patternBytes(24, 152) },
      ],
    },
    {
      hk: bytesOf(household[1]!.key),
      sources: [`http://tv.example.test:8080\nviewer2`],
      guides: ['http://guide.example.test/a.xml', 'http://guide.example.test/b.xml'],
      sealed: [{ section: 'sources', plain: patternBytes(300, 153), nonce: patternBytes(24, 154) }],
    },
  ].map((s) => {
    const idKey = hkdf(s.hk, new Uint8Array(0), text('sync.id'), 32);
    const slots: Record<string, string> = {};
    const keys: Record<string, string> = {};
    for (const section of syncSections) {
      slots[section] = b64url(hmac(s.hk, text(`sync.slot.${section}`)));
      keys[section] = hex(hkdf(s.hk, new Uint8Array(0), text(`sync.${section}`), 32));
    }
    const sid = (kind: string, value: string): string => b64url(hmac(idKey, text(`${kind}\n${value}`))).slice(0, 22);
    return {
      key: hex(s.hk),
      sections: syncSections,
      slots,
      keys,
      idKey: hex(idKey),
      sources: s.sources.map((identity) => ({ identity, sid: sid('source', identity) })),
      guides: s.guides.map((link) => ({ link, sid: sid('guide', link) })),
      sealed: s.sealed.map((v) => ({
        section: v.section,
        plain: hex(v.plain),
        nonce: hex(v.nonce),
        envelope: { v: 1 as const, nonce: b64url(v.nonce), ct: b64url(nacl.secretbox(v.plain, v.nonce, bytesOf(keys[v.section]!))) },
      })),
    };
  });

  const linkTvSecretKey = patternBytes(32, 93);
  const linkSenderSecretKey = patternBytes(32, 94);
  const linkNonce = patternBytes(24, 95);
  const linkCode = household[0]!.code;

  const zero = new Uint8Array(24);
  const allFf = new Uint8Array(24).fill(0xff);

  // The relay session (step 77b1): a remote's opening frames; then an Arabic text, an empty body,
  // and a number that starts with a zero.
  const relaySeeds: readonly [number, number, number] = [111, 112, 113];
  const relaySession = [
    relayVector({
      seeds: [101, 102, 103],
      revealSeed: 104,
      tvBody: '{"k":"hello","v":1,"lang":"en"}',
      phoneBodies: ['{"k":"hello","v":1,"np":"..."}', '{"k":"key","key":"OK"}'],
      tvBodies: ['{"k":"ack","re":2}'],
    }),
    relayVector({
      seeds: relaySeeds,
      revealSeed: zeroLedReveal(relaySeeds, 120),
      tvBody: '',
      phoneBodies: ['{"k":"text","text":"لابلو"}', '', '{"k":"bye"}'],
      tvBodies: ['', '{"k":"bye"}'],
    }),
  ];
  // Zero, one and the two points of order 8 (libsodium's list of keys to refuse).
  const relayLowOrder = [
    '00'.repeat(32),
    `01${'00'.repeat(31)}`,
    'e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800',
    '5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157',
  ];

  return {
    version: 1,
    base64url: [0, 1, 2, 3, 4, 5, 6, 32, 33]
      .map((n) => patternBytes(n, n + 1))
      .concat([new Uint8Array([0xfb, 0xff, 0xbf]), new Uint8Array([0xff])])
      .map((bytes) => ({ hex: hex(bytes), b64url: b64url(bytes) })),
    base64urlInvalid: ['Zg==', 'Zm8=', 'Zm9vY', 'Z', 'A', 'Zm9vA', 'Zh', 'Zm9', 'ab+c', 'ab/c', 'ab c', 'abc\n', 'Zm9v\u0660'],
    sha256: [new Uint8Array(0), text('abc'), text('lablo'), patternBytes(1000, 9)].map((data) => ({ data: hex(data), digest: hex(sha256(data)) })),
    hmacSha256: [
      [text('Jefe'), text('what do ya want for nothing?')],
      [patternBytes(32, 3), text('lookup')],
      [patternBytes(100, 4), patternBytes(200, 5)],
    ].map(([key, data]) => ({ key: hex(key!), data: hex(data!), mac: hex(hmac(key!, data!)) })),
    hkdfSha256: [
      { ikm: bytesOf('0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b'), salt: bytesOf('000102030405060708090a0b0c'), info: bytesOf('f0f1f2f3f4f5f6f7f8f9'), length: 42 },
      { ikm: patternBytes(32, 6), salt: null, info: text('enc'), length: 32 },
      { ikm: patternBytes(32, 6), salt: null, info: text('local'), length: 32 },
      { ikm: patternBytes(80, 7), salt: patternBytes(80, 8), info: patternBytes(80, 9), length: 82 },
    ].map((v) => ({
      ikm: hex(v.ikm),
      salt: v.salt === null ? null : hex(v.salt),
      info: hex(v.info),
      length: v.length,
      okm: hex(hkdf(v.ikm, v.salt ?? new Uint8Array(0), v.info, v.length)),
    })),
    scrypt: [
      { password: new Uint8Array(0), salt: new Uint8Array(0), N: 16, r: 1, p: 1, dkLen: 64 },
      { password: text('password'), salt: text('NaCl'), N: 1024, r: 8, p: 16, dkLen: 64 },
      { password: patternBytes(20, 10), salt: patternBytes(12, 11), N: 256, r: 2, p: 3, dkLen: 20 },
    ].map((v) => ({ password: hex(v.password), salt: hex(v.salt), N: v.N, r: v.r, p: v.p, dkLen: v.dkLen, key: hex(scrypt(v.password, v.salt, v.N, v.r, v.p, v.dkLen)) })),
    backup: [
      {
        deviceSecret,
        platform,
        appId,
        master: hex(master),
        lookupId: b64url(hmac(master, text('lookup'))),
        writeToken: b64url(writeToken),
        writeTokenHash: b64url(sha256(writeToken)),
        encKey: hex(encKey),
        localKey: hex(localKey),
        plain: hex(backupPlain),
        nonce: hex(backupNonce),
        envelope: { v: 1, kdf: 'scrypt-15-8-1', nonce: b64url(backupNonce), ct: b64url(nacl.secretbox(backupPlain, backupNonce, encKey)) },
      },
    ],
    pairing: [
      {
        tvSecretKey: hex(tvSecretKey),
        tvPublicKey: hex(tvPublicKey),
        phoneSecretKey: hex(phoneSecretKey),
        phonePublicKey: hex(phonePublicKey),
        nonce: hex(pairNonce),
        plain: hex(pairPlain),
        sealed: { phonePk: b64url(phonePublicKey), nonce: b64url(pairNonce), ct: b64url(nacl.box(pairPlain, pairNonce, tvPublicKey, phoneSecretKey)) },
      },
    ],
    frameNonces: [
      [zero, 0],
      [zero, 1],
      [zero, 255],
      [zero, 256],
      [zero, 65535],
      [zero, 0xffffffff],
      [patternBytes(24, 12), 0],
      [patternBytes(24, 12), 5],
      [carryBase(), 1],
      [carryBase(), 2],
      [carryBase(), 3],
      [allFf, 1],
    ].map(([base, index]) => ({ base: hex(base as Uint8Array), index: index as number, nonce: hex(addNonce(base as Uint8Array, index as number)) })),
    file: [
      fileVector(patternBytes(32, 51), carryBase(), 2 * FRAME + 1000, 3),
      fileVector(patternBytes(32, 52), patternBytes(24, 53), 1000, 4),
      fileVector(patternBytes(32, 54), patternBytes(24, 55), 0, 5),
    ],
    ed25519: [
      { seed: hex(seedA), publicKey: hex(publicA), message: hex(config), signature: hex(signatureA) },
      { seed: hex(seedB), publicKey: hex(publicB), message: '', signature: hex(ed25519Sign(seedB, new Uint8Array(0))) },
    ],
    verify: [
      { message: hex(config), signature: hex(signatureA), publicKeys: [hex(publicA)], valid: true },
      { message: hex(config), signature: hex(signatureA), publicKeys: [hex(publicB), hex(publicA)], valid: true },
      { message: hex(config), signature: hex(signatureB), publicKeys: [hex(publicA), hex(publicB)], valid: true },
      { message: hex(config), signature: hex(signatureA), publicKeys: [hex(publicB)], valid: false },
      { message: hex(flipped(config, 5)), signature: hex(signatureA), publicKeys: [hex(publicA)], valid: false },
      { message: hex(config), signature: hex(flipped(signatureA, 3)), publicKeys: [hex(publicA)], valid: false },
      { message: hex(config), signature: hex(flipped(signatureA, 40)), publicKeys: [hex(publicA)], valid: false },
      { message: hex(config), signature: hex(signatureA.subarray(0, 63)), publicKeys: [hex(publicA)], valid: false },
      { message: hex(config), signature: hex(signatureA), publicKeys: [], valid: false },
    ],
    blocklist: ['example.test', 'cdn.example.test', 'xn--mgbh0fb.xn--kgbechtv'].map((host) => ({
      salt: 'kL9x-2026',
      host,
      hash: b64url(sha256(text(`kL9x-2026${host}`))),
    })),
    licence,
    licenceToken,
    licenceVerify: [
      { doc: tokenA.doc, sig: tokenA.sig, tokenKeys: [tokenA.publicKey], valid: true },
      { doc: tokenA.doc, sig: tokenA.sig, tokenKeys: [tokenD.publicKey, tokenA.publicKey], valid: true },
      // The right key first of two (case 1 has it last): the check tries every key, in any order.
      { doc: tokenD.doc, sig: tokenD.sig, tokenKeys: [tokenD.publicKey, tokenA.publicKey], valid: true },
      { doc: tokenA.doc, sig: tokenA.sig, tokenKeys: [tokenD.publicKey], valid: false },
      { doc: tokenA.doc.replace('"seats":0', '"seats":5'), sig: tokenA.sig, tokenKeys: [tokenA.publicKey], valid: false },
      { doc: tokenA.doc, sig: b64url(flipped(new Uint8Array(sigA), 20)), tokenKeys: [tokenA.publicKey], valid: false },
      { doc: tokenA.doc, sig: b64url(new Uint8Array(sigA.subarray(0, 63))), tokenKeys: [tokenA.publicKey], valid: false },
      { doc: tokenA.doc, sig: `${tokenA.sig}==`, tokenKeys: [tokenA.publicKey], valid: false },
      { doc: tokenA.doc, sig: tokenA.sig, tokenKeys: [b64url(new Uint8Array(Buffer.from(tokenA.publicKey, 'base64url').subarray(0, 31))), tokenA.publicKey], valid: true },
      { doc: tokenA.doc, sig: tokenA.sig, tokenKeys: [], valid: false },
    ],
    household,
    householdLink: [
      {
        code: linkCode,
        tvSecretKey: hex(linkTvSecretKey),
        senderSecretKey: hex(linkSenderSecretKey),
        nonce: hex(linkNonce),
        sealed: {
          phonePk: b64url(publicKeyOf(X25519_PKCS8, linkSenderSecretKey)),
          nonce: b64url(linkNonce),
          ct: b64url(nacl.box(text(linkCode), linkNonce, publicKeyOf(X25519_PKCS8, linkTvSecretKey), linkSenderSecretKey)),
        },
      },
    ],
    relaySession,
    relayLowOrder,
    relayHelper: [relayHelperVector([131, 132, 133], 134, 135), relayHelperVector([141, 142, 143], 144, 145)],
    sync,
  };
}

/** The file as written: two-space JSON, ASCII only (`\u` escapes), a final newline. */
export function vectorsJson(vectors: CryptoVectors): string {
  const json = JSON.stringify(vectors, null, 2).replace(/[\u007f-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `${json}\n`;
}

if (process.argv.includes('--write')) {
  writeFileSync(VECTORS_FILE, vectorsJson(makeVectors()));
  console.log(`wrote ${path.relative(process.cwd(), VECTORS_FILE)}`);
}
