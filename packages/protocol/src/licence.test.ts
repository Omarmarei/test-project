import { describe, expect, it } from 'vitest';
import type { ProtocolSample, SampleSchema } from './check-samples';
import { SAMPLE_SCHEMAS, SAMPLES } from './check-samples';
import {
  base64UrlLength,
  householdSeatRequestSchema,
  LICENCE_DEV_SEED_LABEL,
  LICENCE_PLATFORMS,
  LICENCE_PRODUCTS,
  LICENCE_SEATS_MAX,
  LICENCE_STATES,
  LICENCE_STORES,
  LICENCE_TOKEN_MAX_CHARS,
  LICENCE_TOKEN_MAX_DAYS,
  licenceTokenDocSchema,
  MAIL_LINK_MINUTES,
  MAIL_LINK_TOKEN,
  pairCode,
  PLATFORMS,
  SEAT_LABEL_CT_MAX_CHARS,
  SEAT_LABEL_MAX_BYTES,
  SEAT_REMOVALS_DAYS,
  SEAT_REMOVALS_MAX,
  voucherCode,
} from './index';

/** The licence's wire (RELAY step 70a, ADR-016). The samples hold each schema's verdicts. */

const REQUESTS: readonly SampleSchema[] = [
  'licenceCheckRequest',
  'licenceRedeemRequest',
  'householdSeatRequest',
  'seatListRequest',
  'seatRemoveRequest',
  'purchaseRequest',
  'samsungListRequest',
  'paymentStartRequest',
  'mailLinkRequest',
];

const valid = (schema: SampleSchema): ProtocolSample[] => SAMPLES.filter((s) => s.schema === schema && s.issues.length === 0);

/** Every path to a string in `value`, with the string. */
function stringLeaves(value: unknown, path: readonly (string | number)[] = []): Array<{ path: Array<string | number>; text: string }> {
  if (typeof value === 'string') return [{ path: [...path], text: value }];
  if (Array.isArray(value)) return value.flatMap((item, i) => stringLeaves(item, [...path, i]));
  if (typeof value === 'object' && value !== null) return Object.entries(value).flatMap(([key, item]) => stringLeaves(item, [...path, key]));
  return [];
}

function withLeaf(value: unknown, path: readonly (string | number)[], text: string): unknown {
  if (path.length === 0) return text;
  const [head, ...rest] = path;
  const copy = (Array.isArray(value) ? [...(value as unknown[])] : { ...(value as object) }) as Record<string | number, unknown>;
  copy[head!] = withLeaf(copy[head!], rest, text);
  return copy;
}

describe('the limits and lists', () => {
  it('are the ones ADR-016 gives', () => {
    expect(LICENCE_SEATS_MAX).toBe(5);
    // Step 78x4: a household's removals; the TV's words say both numbers.
    expect([SEAT_REMOVALS_MAX, SEAT_REMOVALS_DAYS]).toEqual([5, 30]);
    expect(LICENCE_PRODUCTS).toEqual(['pass', 'lifetime']);
    expect(LICENCE_STORES).toEqual(['samsung', 'paymentwall', 'fake']);
    expect(LICENCE_STATES).toEqual(['trial', 'licensed', 'locked', 'exempt']);
    expect(LICENCE_TOKEN_MAX_DAYS).toBe(31);
    expect(LICENCE_TOKEN_MAX_CHARS).toBe(2048);
    expect(SEAT_LABEL_MAX_BYTES).toBe(160);
    expect(SEAT_LABEL_CT_MAX_CHARS).toBe(base64UrlLength(160 + 16));
    expect(LICENCE_DEV_SEED_LABEL).toBe('lablo.licence.dev-key.v1');
    // Step 87f1 (decision 16): a household's mail link holds 2 hours.
    expect(MAIL_LINK_MINUTES).toBe(120);
  });

  it("read a household's mail link as its id and end, then the MAC (step 87f1)", () => {
    const id = `${'Ab-_'.repeat(10)}AbE`;
    const mac = `${'x'.repeat(42)}w`;
    expect(MAIL_LINK_TOKEN.exec(`${id}.1795000000000.${mac}`)?.slice(1)).toEqual([`${id}.1795000000000`, mac]);
    for (const bad of [`${id}.1795000000000.${mac}.`, `.${id}.1795000000000.${mac}`, `${id}.1795000000000${mac}`, `${id}..${mac}`, `${id}.17950000000000.${mac}`]) {
      expect([bad, MAIL_LINK_TOKEN.test(bad)]).toEqual([bad, false]);
    }
  });

  it("name the TVs' platforms and the desktop dev app's, while telemetry keeps the TVs' (step 71b2)", () => {
    expect(LICENCE_PLATFORMS).toEqual(['tizen', 'webos', 'browser']);
    expect(PLATFORMS).toEqual(['tizen', 'webos']);
  });

  it('give every state a valid token sample, and the union no other state', () => {
    const states = valid('licenceTokenDoc').map((s) => (s.input as { state: string }).state);
    for (const state of LICENCE_STATES) expect(states).toContain(state);
    for (const state of states) expect(LICENCE_STATES).toContain(state);
  });
});

describe('the requests', () => {
  it('each have valid samples', () => {
    for (const schema of REQUESTS) expect([schema, valid(schema).length > 0]).toEqual([schema, true]);
  });

  it('take no free text: a panel link or a name in any string field is refused', () => {
    const intruders = ['https://panel.example/get.php?username=u&password=p', 'Living room', 'user@example.com'];
    let checked = 0;
    for (const schema of REQUESTS) {
      for (const sample of valid(schema)) {
        // The parsed value: a field parsing drops can hold anything, and never reaches the server's code.
        const kept = sample.output === undefined ? sample.input : sample.output;
        for (const leaf of stringLeaves(kept)) {
          for (const text of intruders) {
            const parsed = SAMPLE_SCHEMAS[schema].safeParse(withLeaf(kept, leaf.path, text));
            expect([sample.name, leaf.path.join('.'), text, parsed.success]).toEqual([sample.name, leaf.path.join('.'), text, false]);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('name the platform and version wherever they answer a token, and nowhere else (step 71b2)', () => {
    const answersToken: readonly SampleSchema[] = ['licenceCheckRequest', 'licenceRedeemRequest', 'householdSeatRequest', 'purchaseRequest'];
    for (const schema of REQUESTS) {
      const sample = valid(schema)[0]!.input as Record<string, unknown>;
      const fields = ['platform', 'appVersion'].filter((field) => field in sample);
      expect([schema, fields]).toEqual([schema, answersToken.includes(schema) ? ['platform', 'appVersion'] : []]);
      if (!answersToken.includes(schema)) continue;
      for (const field of ['platform', 'appVersion']) {
        const rest = { ...sample };
        delete rest[field];
        expect([schema, field, SAMPLE_SCHEMAS[schema].safeParse(rest).success]).toEqual([schema, field, false]);
      }
      expect([schema, SAMPLE_SCHEMAS[schema].safeParse({ ...sample, platform: 'browser' }).success]).toEqual([schema, true]);
    }
  });

  it("carry a seat's label sealed, never as text", () => {
    const sample = valid('householdSeatRequest')[0]!.input as Record<string, unknown>;
    expect(householdSeatRequestSchema.safeParse({ ...sample, label: { text: 'Living room' } }).success).toBe(false);
  });
});

describe('the voucher code', () => {
  it("is 12 characters of the pairing code's alphabet (Crockford: no I, L, O or U)", () => {
    const pairing = '7K3M9QZT';
    expect(pairCode.safeParse(pairing).success).toBe(true);
    expect(voucherCode.safeParse(`${pairing}ABCD`).success).toBe(true);
    for (const letter of ['I', 'L', 'O', 'U']) {
      expect(pairCode.safeParse(`7K3M9QZ${letter}`).success).toBe(false);
      expect(voucherCode.safeParse(`7K3M9QZT2W4${letter}`).success).toBe(false);
    }
  });
});

describe('the token', () => {
  it('fits its text limit with room to grow', () => {
    const longest = {
      v: 1,
      tvIdHash: 'x'.repeat(42) + 'w',
      state: 'licensed',
      licence: { kind: 'pass', until: 8640000000000000 },
      seats: LICENCE_SEATS_MAX,
      serverNow: 8640000000000000,
      expiresAt: 8640000000000000,
      trialEnds: 8640000000000000,
    };
    expect(JSON.stringify(longest).length).toBeLessThan(LICENCE_TOKEN_MAX_CHARS / 4);
  });

  it('runs its expiry check only on an otherwise valid token', () => {
    const trial = valid('licenceTokenDoc').find((s) => s.name === 'licence.token-trial')!.input as Record<string, unknown>;
    const parsed = licenceTokenDocSchema.safeParse({ ...trial, expiresAt: trial.serverNow, v: 2 });
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map((i) => i.code)).toEqual(['invalid_value']);
    // A range issue doesn't stop zod's checks: the expiry's runs too, on numbers it can read.
    const both = licenceTokenDocSchema.safeParse({ ...trial, expiresAt: trial.serverNow, seats: 9 });
    expect(both.error!.issues.map((i) => i.code)).toEqual(['too_big', 'custom']);
  });

  it('gives typed states', () => {
    const parsed = licenceTokenDocSchema.parse(valid('licenceTokenDoc').find((s) => s.name === 'licence.token-pass')!.input);
    expect(parsed.state === 'licensed' && parsed.licence.kind === 'pass' && parsed.licence.until).toBeGreaterThan(0);
  });
});
