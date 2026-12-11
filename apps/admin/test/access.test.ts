import { beforeAll, describe, expect, it } from 'vitest';
import type { AccessExpect } from '../src/server/access';
import { ACCESS_MAX_LENGTH, ACCESS_SKEW_S, verifyAccessToken } from '../src/server/access';
import type { TestTeam } from './access-token';
import { AUD, EMAIL, goodClaims, newTeam, signToken, TEAM } from './access-token';

const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const EXPECT: AccessExpect = { issuer: TEAM, aud: AUD, email: EMAIL };

let team: TestTeam;
let other: TestTeam;
const keyFor = async (kid: string) => (kid === team.kid ? team.publicKey : null);

beforeAll(async () => {
  team = await newTeam('kid-1');
  other = await newTeam('kid-2');
});

const verify = (token: string | null, now = NOW) => verifyAccessToken(token, keyFor, EXPECT, now);

describe('verifyAccessToken (RELAY step 94a1)', () => {
  it("passes Access's application token for Omar, with aud as an array or a string, and the email in any case", async () => {
    expect(await verify(await signToken(team, goodClaims(NOW)))).toEqual({ ok: true, email: EMAIL });
    expect(await verify(await signToken(team, goodClaims(NOW, { aud: AUD })))).toEqual({ ok: true, email: EMAIL });
    expect(await verify(await signToken(team, goodClaims(NOW, { aud: ['other-app', AUD] })))).toMatchObject({ ok: true });
    expect(await verify(await signToken(team, goodClaims(NOW, { email: 'Owner@Lablo.Test' })))).toMatchObject({ ok: true });
    // nbf is optional.
    const { nbf: _nbf, ...noNbf } = goodClaims(NOW);
    expect(await verify(await signToken(team, noNbf))).toMatchObject({ ok: true });
  });

  it('refuses a missing or empty header', async () => {
    expect(await verify(null)).toEqual({ ok: false, refusal: 'missing' });
    expect(await verify('')).toEqual({ ok: false, refusal: 'missing' });
  });

  it('refuses tokens that are not three base64url parts of JSON objects, or too long', async () => {
    const good = await signToken(team, goodClaims(NOW));
    const [head, body, signature] = good.split('.') as [string, string, string];
    for (const token of [
      'abc',
      `${head}.${body}`,
      `${good}.x`,
      `${head}.${body}.${signature}=`,
      `${head}.${body}.${signature.slice(0, 10)}+${signature.slice(10)}`,
      `${Buffer.from('[1]').toString('base64url')}.${body}.${signature}`,
      `${head}.${Buffer.from('not json').toString('base64url')}.${signature}`,
      `${head}.${'A'.repeat(ACCESS_MAX_LENGTH)}.${signature}`,
    ]) {
      expect(await verify(token), token.slice(0, 40)).toEqual({ ok: false, refusal: 'malformed' });
    }
  });

  it('refuses any algorithm but RS256, before looking for a key', async () => {
    for (const alg of ['none', 'HS256', 'RS512', 'ES256', undefined]) {
      const token = await signToken(team, goodClaims(NOW), { header: { alg, kid: team.kid } });
      expect(await verify(token), String(alg)).toEqual({ ok: false, refusal: 'alg' });
    }
  });

  it('refuses a token with no kid or a kid the team has no key for', async () => {
    expect(await verify(await signToken(team, goodClaims(NOW), { header: { alg: 'RS256' } }))).toEqual({ ok: false, refusal: 'kid' });
    expect(await verify(await signToken(team, goodClaims(NOW), { header: { alg: 'RS256', kid: '' } }))).toEqual({ ok: false, refusal: 'kid' });
    expect(await verify(await signToken(other, goodClaims(NOW)))).toEqual({ ok: false, refusal: 'kid' });
  });

  it("refuses a token signed by another key under the team's kid, and a token whose claims were changed after signing", async () => {
    expect(await verify(await signToken(team, goodClaims(NOW), { signer: other.privateKey }))).toEqual({ ok: false, refusal: 'signature' });
    const good = await signToken(team, goodClaims(NOW));
    const [head, , signature] = good.split('.') as [string, string, string];
    const changed = Buffer.from(JSON.stringify(goodClaims(NOW, { email: 'someone@else.test' }))).toString('base64url');
    expect(await verify(`${head}.${changed}.${signature}`)).toEqual({ ok: false, refusal: 'signature' });
  });

  it('refuses another issuer, another application or no aud', async () => {
    expect(await verify(await signToken(team, goodClaims(NOW, { iss: 'https://other.cloudflareaccess.com' })))).toEqual({ ok: false, refusal: 'iss' });
    expect(await verify(await signToken(team, goodClaims(NOW, { iss: `${TEAM}/` })))).toEqual({ ok: false, refusal: 'iss' });
    expect(await verify(await signToken(team, goodClaims(NOW, { aud: ['other-app'] })))).toEqual({ ok: false, refusal: 'aud' });
    expect(await verify(await signToken(team, goodClaims(NOW, { aud: undefined })))).toEqual({ ok: false, refusal: 'aud' });
    expect(await verify(await signToken(team, goodClaims(NOW, { aud: { [AUD]: true } })))).toEqual({ ok: false, refusal: 'aud' });
  });

  it('refuses an expired token past the skew, and one not valid yet, and passes inside the skew', async () => {
    const exp = Math.floor(NOW / 1000);
    expect(await verify(await signToken(team, goodClaims(NOW, { exp: exp - ACCESS_SKEW_S })))).toEqual({ ok: false, refusal: 'expired' });
    expect(await verify(await signToken(team, goodClaims(NOW, { exp: exp - ACCESS_SKEW_S + 1 })))).toMatchObject({ ok: true });
    expect(await verify(await signToken(team, goodClaims(NOW, { exp: undefined })))).toEqual({ ok: false, refusal: 'expired' });
    expect(await verify(await signToken(team, goodClaims(NOW, { exp: String(exp + 60) })))).toEqual({ ok: false, refusal: 'expired' });
    expect(await verify(await signToken(team, goodClaims(NOW, { nbf: exp + ACCESS_SKEW_S + 1 })))).toEqual({ ok: false, refusal: 'early' });
    expect(await verify(await signToken(team, goodClaims(NOW, { nbf: exp + ACCESS_SKEW_S })))).toMatchObject({ ok: true });
    expect(await verify(await signToken(team, goodClaims(NOW, { nbf: 'soon' })))).toEqual({ ok: false, refusal: 'early' });
  });

  it("refuses anyone but Omar, and a service token (no email)", async () => {
    expect(await verify(await signToken(team, goodClaims(NOW, { email: 'someone@else.test' })))).toEqual({ ok: false, refusal: 'email' });
    expect(await verify(await signToken(team, goodClaims(NOW, { email: `${EMAIL}.evil.test` })))).toEqual({ ok: false, refusal: 'email' });
    expect(await verify(await signToken(team, goodClaims(NOW, { email: undefined, sub: '', common_name: 'client.access' })))).toEqual({ ok: false, refusal: 'email' });
  });
});
