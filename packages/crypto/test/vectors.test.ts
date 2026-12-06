// The shared test vectors in Node (RELAY step 29b1). The same file and the same checks run in
// Chromium 68 through `pnpm verify:engines` (tools/engines/src/vectors.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CryptoVectors } from '../src/check-vectors';
import { checkVectors } from '../src/check-vectors';
import { VECTORS_FILE, makeVectors, vectorsJson } from './make-vectors';

const committed = readFileSync(VECTORS_FILE, 'utf8');
const vectors = JSON.parse(committed) as CryptoVectors;

type DeepMutable<T> = { -readonly [K in keyof T]: DeepMutable<T[K]> };
type Editable = DeepMutable<CryptoVectors>;

/** A deep copy with one value changed by `edit`. */
function changed(edit: (copy: Editable) => void): CryptoVectors {
  const copy = JSON.parse(committed) as Editable;
  edit(copy);
  return copy;
}

/** Tab, newline and printable ASCII only. */
function isPlainAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code !== 9 && code !== 10 && (code < 32 || code > 126)) return false;
  }
  return true;
}

/** The last hex digit turned into another one. */
const otherHex = (value: string): string => value.slice(0, -1) + (value.endsWith('0') ? '1' : '0');
/** The first base64url character turned into another one (the unused bits stay zero). */
const otherB64 = (value: string): string => (value.startsWith('A') ? 'B' : 'A') + value.slice(1);

describe('the shared vectors', () => {
  it("are exactly what Node's crypto and tweetnacl give (make-vectors.ts), ASCII only", () => {
    const made = vectorsJson(makeVectors());
    expect(committed).toBe(made);
    expect(isPlainAscii(committed)).toBe(true);
  });

  it('cover every function of the package', () => {
    expect(vectors.version).toBe(1);
    for (const section of ['base64url', 'base64urlInvalid', 'sha256', 'hmacSha256', 'hkdfSha256', 'scrypt', 'backup', 'pairing', 'frameNonces', 'file', 'ed25519', 'verify', 'blocklist', 'licence', 'licenceToken', 'licenceVerify', 'household', 'householdLink', 'relaySession', 'relayLowOrder', 'relayHelper', 'sync'] as const) {
      expect(vectors[section].length, section).toBeGreaterThan(0);
    }
    // The backup as the TV derives it, a file of three frames whose nonces carry, both answers of verify.
    expect(vectors.backup[0]!.envelope.kdf).toBe('scrypt-15-8-1');
    expect(vectors.file.some((file) => file.frames.length === 3)).toBe(true);
    expect(vectors.verify.some((v) => v.valid) && vectors.verify.some((v) => !v.valid)).toBe(true);
    // The licence chain starts at the backup vector's master (the TV's own path); both answers of the token check.
    expect(vectors.licence[0]!.master).toBe(vectors.backup[0]!.master);
    expect(vectors.licenceToken.length).toBe(2);
    expect(vectors.licenceVerify.some((v) => v.valid) && vectors.licenceVerify.some((v) => !v.valid)).toBe(true);
    // The relay: two sessions, one whose number starts with a zero; an empty body; four low-order keys.
    expect(vectors.relaySession.length).toBe(2);
    expect(vectors.relaySession.some((v) => v.sas.startsWith('0'))).toBe(true);
    expect(vectors.relaySession.some((v) => v.tvBody === '' || v.phoneFrames.some((f) => f.body === ''))).toBe(true);
    expect(vectors.relayLowOrder.length).toBe(4);
    // A helper's proof and the TV's door (step 79b2a): two sessions, each with its own helper key.
    expect(vectors.relayHelper.length).toBe(2);
    expect(vectors.relayHelper[0]!.helperSecretKey).not.toBe(vectors.relayHelper[1]!.helperSecretKey);
    // Sync (step 80b1): both households' keys, ADR-018's seven sections and step 81g4's `viewers`, a source of each kind, an empty section.
    expect(vectors.sync.map((v) => v.key)).toEqual([vectors.household[0]!.key, vectors.household[1]!.key]);
    for (const v of vectors.sync) expect(v.sections).toEqual(['fav', 'lineup', 'watch', 'recent', 'settings', 'parental', 'sources', 'viewers']);
    expect(vectors.sync[0]!.sources.map((s) => s.identity.split('\n')[0])).toEqual(['http://tv.example.test:8080', 'http://list.example.test/get.php?type=m3u_plus', 'file']);
    expect(vectors.sync.some((v) => v.sealed.some((s) => s.plain === ''))).toBe(true);
  });

  it('all pass in Node', async () => {
    const results = await checkVectors(vectors);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(results.length).toBe(
      2 * vectors.base64url.length +
        vectors.base64urlInvalid.length +
        vectors.sha256.length +
        vectors.hmacSha256.length +
        vectors.hkdfSha256.length +
        vectors.scrypt.length +
        5 * vectors.backup.length +
        3 * vectors.pairing.length +
        vectors.frameNonces.length +
        vectors.file.length +
        vectors.ed25519.length +
        vectors.verify.length +
        vectors.blocklist.length +
        2 * vectors.licence.length +
        2 * vectors.licenceToken.length +
        vectors.licenceVerify.length +
        5 * vectors.household.length +
        2 * vectors.householdLink.length +
        4 * vectors.relaySession.length +
        vectors.relayLowOrder.length +
        3 * vectors.relayHelper.length +
        4 * vectors.sync.length +
        3,
    );
    expect(new Set(results.map((r) => r.name)).size).toBe(results.length);
  });

  // Each section's check can fail: one expected value changed fails exactly the checks that read it.
  it.each<[string, (v: Editable) => void, string[]]>([
    ['base64url encode', (v) => void (v.base64url[1]!.b64url = otherB64(v.base64url[1]!.b64url)), ['base64url[1].encode', 'base64url[1].decode']],
    ['base64url decode', (v) => void (v.base64url[2]!.hex = otherHex(v.base64url[2]!.hex)), ['base64url[2].encode', 'base64url[2].decode']],
    ['base64urlInvalid', (v) => void (v.base64urlInvalid[0] = 'Zg'), ['base64urlInvalid[0]']],
    ['sha256', (v) => void (v.sha256[1]!.digest = otherHex(v.sha256[1]!.digest)), ['sha256[1]']],
    ['hmacSha256', (v) => void (v.hmacSha256[0]!.mac = otherHex(v.hmacSha256[0]!.mac)), ['hmacSha256[0]']],
    ['hkdfSha256 salt', (v) => void (v.hkdfSha256[0]!.salt = null), ['hkdfSha256[0]']],
    ['hkdfSha256 info', (v) => void (v.hkdfSha256[1]!.info = otherHex(v.hkdfSha256[1]!.info)), ['hkdfSha256[1]']],
    ['scrypt', (v) => void (v.scrypt[2]!.p = 2), ['scrypt[2]']],
    ['backup master', (v) => void (v.backup[0]!.appId = 'com.lablo.iptv2'), ['backup[0].master']],
    ['backup lookupId', (v) => void (v.backup[0]!.lookupId = otherB64(v.backup[0]!.lookupId)), ['backup[0].keys']],
    ['backup localKey', (v) => void (v.backup[0]!.localKey = otherHex(v.backup[0]!.localKey)), ['backup[0].keys']],
    ['backup localKey = encKey', (v) => void (v.backup[0]!.localKey = v.backup[0]!.encKey), ['backup[0].keys', 'backup[0].open']],
    ['backup writeTokenHash', (v) => void (v.backup[0]!.writeTokenHash = otherB64(v.backup[0]!.writeTokenHash)), ['backup[0].writeTokenHash']],
    ['backup envelope', (v) => void (v.backup[0]!.envelope.ct = otherB64(v.backup[0]!.envelope.ct)), ['backup[0].seal', 'backup[0].open']],
    ['pairing public key', (v) => void (v.pairing[0]!.phonePublicKey = otherHex(v.pairing[0]!.phonePublicKey)), ['pairing[0].keys']],
    ['pairing box', (v) => void (v.pairing[0]!.sealed.ct = otherB64(v.pairing[0]!.sealed.ct)), ['pairing[0].seal', 'pairing[0].open']],
    ['frame nonce', (v) => void (v.frameNonces[9]!.nonce = otherHex(v.frameNonces[9]!.nonce)), ['frameNonces[9]']],
    ['file frame', (v) => void (v.file[0]!.frames[2]!.sha256 = otherHex(v.file[0]!.frames[2]!.sha256)), ['file[0]']],
    ['file base', (v) => void (v.file[0]!.base = otherHex(v.file[0]!.base)), ['file[0]']],
    ['ed25519', (v) => void (v.ed25519[0]!.signature = otherHex(v.ed25519[0]!.signature)), ['ed25519[0]']],
    ['verify', (v) => void (v.verify[3]!.valid = true), ['verify[3]']],
    ['blocklist', (v) => void (v.blocklist[1]!.host = 'example.test'), ['blocklist[1]']],
    ['licence master', (v) => void (v.licence[0]!.master = otherHex(v.licence[0]!.master)), ['licence[0].keys']],
    ['licence tvId', (v) => void (v.licence[0]!.tvId = otherB64(v.licence[0]!.tvId)), ['licence[0].keys', 'licence[0].hashes']],
    ['licence secret', (v) => void (v.licence[1]!.secret = otherB64(v.licence[1]!.secret)), ['licence[1].keys', 'licence[1].hashes']],
    ['licence tvIdHash', (v) => void (v.licence[1]!.tvIdHash = otherB64(v.licence[1]!.tvIdHash)), ['licence[1].keys', 'licence[1].hashes']],
    ['licence secretHash', (v) => void (v.licence[1]!.secretHash = otherB64(v.licence[1]!.secretHash)), ['licence[1].hashes']],
    ['licence token seed', (v) => void (v.licenceToken[0]!.seed = otherHex(v.licenceToken[0]!.seed)), ['licenceToken[0].sign']],
    ['licence token key', (v) => void (v.licenceToken[0]!.publicKey = otherB64(v.licenceToken[0]!.publicKey)), ['licenceToken[0].sign', 'licenceToken[0].verify']],
    ['licence token doc', (v) => void (v.licenceToken[1]!.doc = v.licenceToken[1]!.doc.replace('"seats":2', '"seats":3')), ['licenceToken[1].sign', 'licenceToken[1].verify']],
    ['licence token sig', (v) => void (v.licenceToken[1]!.sig = otherB64(v.licenceToken[1]!.sig)), ['licenceToken[1].sign', 'licenceToken[1].verify']],
    ['licence verify', (v) => void (v.licenceVerify[3]!.valid = true), ['licenceVerify[3]']],
    ['household code', (v) => void (v.household[0]!.code = '3J98T1W45HQZ6K0R2VXN8M7CPE'), ['household[0].key']],
    ['household id', (v) => void (v.household[1]!.householdId = otherB64(v.household[1]!.householdId)), ['household[1].keys']],
    ['household auth', (v) => void (v.household[1]!.auth = otherB64(v.household[1]!.auth)), ['household[1].keys', 'household[1].authHash']],
    ['household authHash', (v) => void (v.household[0]!.authHash = otherB64(v.household[0]!.authHash)), ['household[0].authHash']],
    ['household labelKey', (v) => void (v.household[0]!.labelKey = otherHex(v.household[0]!.labelKey)), ['household[0].keys', 'household[0].seal', 'household[0].open']],
    ['household label', (v) => void (v.household[1]!.label = 'Bedroom'), ['household[1].seal', 'household[1].open']],
    ['household sealed label', (v) => void (v.household[1]!.sealedLabel.ct = otherB64(v.household[1]!.sealedLabel.ct)), ['household[1].seal', 'household[1].open']],
    ['household label = key', (v) => void (v.household[0]!.labelKey = v.household[0]!.key), ['household[0].keys', 'household[0].seal', 'household[0].open']],
    ['household key = labelKey', (v) => void (v.household[0]!.key = v.household[0]!.labelKey), ['household[0].key', 'household[0].keys', 'household[0].open']],
    ['link code', (v) => void (v.householdLink[0]!.code = v.household[1]!.code), ['householdLink[0].seal', 'householdLink[0].open']],
    ['link box', (v) => void (v.householdLink[0]!.sealed.ct = otherB64(v.householdLink[0]!.sealed.ct)), ['householdLink[0].seal', 'householdLink[0].open']],
    ['link sender', (v) => void (v.householdLink[0]!.senderSecretKey = otherHex(v.householdLink[0]!.senderSecretKey)), ['householdLink[0].seal']],
    ['relay open', (v) => void (v.relaySession[0]!.open = otherHex(v.relaySession[0]!.open)), ['relaySession[0].open', 'relaySession[0].accept', 'relaySession[0].tv']],
    ['relay reveal', (v) => void (v.relaySession[0]!.reveal = otherHex(v.relaySession[0]!.reveal)), ['relaySession[0].open', 'relaySession[0].phone', 'relaySession[0].tv']],
    ['relay accept', (v) => void (v.relaySession[1]!.accept = otherHex(v.relaySession[1]!.accept)), ['relaySession[1].accept', 'relaySession[1].phone']],
    ['relay TV session key', (v) => void (v.relaySession[1]!.tvEphemeralSecretKey = otherHex(v.relaySession[1]!.tvEphemeralSecretKey)), ['relaySession[1].accept', 'relaySession[1].tv']],
    ['relay phone frame', (v) => void (v.relaySession[0]!.phoneFrames[1]!.frame = otherHex(v.relaySession[0]!.phoneFrames[1]!.frame)), ['relaySession[0].phone', 'relaySession[0].tv']],
    ['relay phone salt', (v) => void (v.relaySession[0]!.phoneFrames[0]!.salt = otherHex(v.relaySession[0]!.phoneFrames[0]!.salt)), ['relaySession[0].phone']],
    ['relay TV frame', (v) => void (v.relaySession[1]!.tvFrames[0]!.frame = otherHex(v.relaySession[1]!.tvFrames[0]!.frame)), ['relaySession[1].phone', 'relaySession[1].tv']],
    // Only the accept carries the TV's hello: the TV's later frames don't change.
    ['relay TV body', (v) => void (v.relaySession[0]!.tvBody = '00'), ['relaySession[0].accept', 'relaySession[0].phone']],
    ['relay sas', (v) => void (v.relaySession[1]!.sas = v.relaySession[1]!.sas === '000000' ? '000001' : '000000'), ['relaySession[1].phone', 'relaySession[1].tv']],
    ['relay low order', (v) => void (v.relayLowOrder[1] = '09'.repeat(32)), ['relayLowOrder[1]']],
    ['helper proof', (v) => void (v.relayHelper[0]!.proof = otherHex(v.relayHelper[0]!.proof)), ['relayHelper[0].phone', 'relayHelper[0].tv']],
    ['helper key', (v) => void (v.relayHelper[1]!.helperSecretKey = otherHex(v.relayHelper[1]!.helperSecretKey)), ['relayHelper[1].phone', 'relayHelper[1].tv']],
    // The proof is over th: the TV's session key changes it; the door comes from the TV's helper secret alone.
    ['helper TV session key', (v) => void (v.relayHelper[0]!.tvEphemeralSecretKey = otherHex(v.relayHelper[0]!.tvEphemeralSecretKey)), ['relayHelper[0].phone', 'relayHelper[0].tv']],
    ['helper reveal', (v) => void (v.relayHelper[1]!.reveal = otherHex(v.relayHelper[1]!.reveal)), ['relayHelper[1].phone', 'relayHelper[1].tv']],
    ['helper TV key', (v) => void (v.relayHelper[0]!.tvSecretKey = otherHex(v.relayHelper[0]!.tvSecretKey)), ['relayHelper[0].door', 'relayHelper[0].phone', 'relayHelper[0].tv']],
    ['door key', (v) => void (v.relayHelper[1]!.doorKey = otherHex(v.relayHelper[1]!.doorKey)), ['relayHelper[1].door']],
    ['door name', (v) => void (v.relayHelper[0]!.doorName = otherHex(v.relayHelper[0]!.doorName)), ['relayHelper[0].door']],
    // Sync (step 80b1): each value is read by its own checks only.
    ['sync household key', (v) => void (v.sync[0]!.key = otherHex(v.sync[0]!.key)), ['sync[0].keys']],
    ['sync slot', (v) => void (v.sync[1]!.slots.parental = otherB64(v.sync[1]!.slots.parental!)), ['sync[1].keys']],
    ['sync section dropped', (v) => void v.sync[1]!.sections.pop(), ['sync[1].keys']],
    ['sync id key', (v) => void (v.sync[0]!.idKey = otherHex(v.sync[0]!.idKey)), ['sync[0].keys', 'sync[0].sids']],
    ['sync section key', (v) => void (v.sync[0]!.keys.fav = otherHex(v.sync[0]!.keys.fav!)), ['sync[0].keys', 'sync[0].seal', 'sync[0].open']],
    // The next section's key made the sealed one's: the envelope opens under it.
    // sync[1] seals `sources`; `open` tries the key of the section after it (`viewers` since step 81g4).
    ['sync section keys equal', (v) => void (v.sync[1]!.keys.viewers = v.sync[1]!.keys.sources!), ['sync[1].keys', 'sync[1].open']],
    ['sync source sid', (v) => void (v.sync[0]!.sources[2]!.sid = otherB64(v.sync[0]!.sources[2]!.sid)), ['sync[0].sids']],
    ['sync guide link', (v) => void (v.sync[1]!.guides[1]!.link = v.sync[1]!.guides[0]!.link), ['sync[1].sids']],
    ['sync source as a guide', (v) => void (v.sync[0]!.guides[0]!.sid = v.sync[0]!.sources[0]!.sid), ['sync[0].sids']],
    ['sync sealed plain', (v) => void (v.sync[1]!.sealed[0]!.plain = otherHex(v.sync[1]!.sealed[0]!.plain)), ['sync[1].seal', 'sync[1].open']],
    ['sync sealed nonce', (v) => void (v.sync[0]!.sealed[1]!.nonce = otherHex(v.sync[0]!.sealed[1]!.nonce)), ['sync[0].seal']],
    ['sync envelope', (v) => void (v.sync[0]!.sealed[0]!.envelope.ct = otherB64(v.sync[0]!.sealed[0]!.envelope.ct)), ['sync[0].seal', 'sync[0].open']],
    ['sync envelope format', (v) => void (v.sync[0]!.sealed[1]!.envelope.v = 2 as 1), ['sync[0].seal', 'sync[0].open']],
  ])('catch a changed vector: %s', async (_label, edit, failing) => {
    const results = await checkVectors(changed(edit));
    expect(results.filter((r) => !r.ok).map((r) => r.name)).toEqual(failing);
    for (const result of results.filter((r) => !r.ok)) expect(result.detail).not.toBe('');
  });

  it("reports a check's error as that check's failure only", async () => {
    const results = await checkVectors(changed((v) => void (v.sha256[0]!.data = 'zz')));
    expect(results.filter((r) => !r.ok).map((r) => [r.name, r.detail])).toEqual([['sha256[0]', 'Error: not lowercase hex: zz']]);
  });
});
