import { describe, expect, it } from 'vitest';
import type { ProtocolSample, SampleSchema } from './check-samples';
import { SAMPLE_SCHEMAS, SAMPLES } from './check-samples';
import { licenceTokenDocSchema3da5dda5 } from './fixtures/licence-token-doc-3da5dda5';
import {
  BLOCK_REASONS,
  base64UrlLength,
  RECEIPT_TOKEN,
  codeLicenceSchema,
  householdSeatRequestSchema,
  LICENCE_DEV_SEED_LABEL,
  LICENCE_KINDS,
  LICENCE_PLATFORMS,
  LICENCE_PRODUCTS,
  LICENCE_SEATS_MAX,
  LICENCE_STATES,
  LICENCE_STORES,
  LICENCE_TOKEN_MAX_CHARS,
  LICENCE_TOKEN_MAX_DAYS,
  licenceTokenDocSchema,
  pairCode,
  PLATFORMS,
  purchaseRequestSchema,
  SEAT_LABEL_CT_MAX_CHARS,
  SEAT_LABEL_MAX_BYTES,
  SEAT_REMOVALS_DAYS,
  SEAT_REMOVALS_MAX,
  voucherCode,
  WEB_PRODUCTS,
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
    expect(LICENCE_PRODUCTS).toEqual(['one', 'home', 'upgrade']);
    expect(WEB_PRODUCTS).toEqual(['one', 'home']);
    // Decision 20: the TVs each kind covers on a code, and its days (null: for ever); the pass is a voucher's only.
    expect(LICENCE_KINDS).toEqual({
      one: { tvs: 1, days: null },
      home: { tvs: 5, days: null },
      upgrade: { tvs: 5, days: null },
      pass: { tvs: 5, days: 365 },
    });
    for (const product of LICENCE_PRODUCTS) expect(Object.keys(LICENCE_KINDS)).toContain(product);
    for (const product of WEB_PRODUCTS) expect(LICENCE_PRODUCTS).toContain(product);
    expect(LICENCE_STORES).toEqual(['samsung', 'paymentwall', 'fake']);
    expect(LICENCE_STATES).toEqual(['trial', 'licensed', 'locked', 'exempt']);
    expect(LICENCE_TOKEN_MAX_DAYS).toBe(31);
    expect(LICENCE_TOKEN_MAX_CHARS).toBe(2048);
    expect(SEAT_LABEL_MAX_BYTES).toBe(160);
    expect(SEAT_LABEL_CT_MAX_CHARS).toBe(base64UrlLength(160 + 16));
    expect(LICENCE_DEV_SEED_LABEL).toBe('lablo.licence.dev-key.v1');
  });

  it("name the apps' platforms and the desktop dev app's, while telemetry keeps the apps' (steps 71b2, 100a)", () => {
    expect(LICENCE_PLATFORMS).toEqual(['tizen', 'webos', 'android', 'browser']);
    expect(PLATFORMS).toEqual(['tizen', 'webos', 'android']);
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

  it('buy each product a store sells, and nothing else: the pass is a voucher only, `lifetime` is Home’s old name (decision 20)', () => {
    const sample = valid('purchaseRequest')[0]!.input as Record<string, unknown>;
    for (const product of LICENCE_PRODUCTS) expect([product, purchaseRequestSchema.safeParse({ ...sample, product }).success]).toEqual([product, true]);
    for (const product of ['pass', 'lifetime', 'One', 'LABLO_ONE', '']) expect([product, purchaseRequestSchema.safeParse({ ...sample, product }).success]).toEqual([product, false]);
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
  // Step 94c3a: the doc the server signs for a blocked TV (licence.ts `tokenFor`; the web test
  // "answers a blocked TV's check …" pins it field by field).
  const blockedDoc = JSON.stringify({ v: 1, tvIdHash: 'x'.repeat(42) + 'w', seats: 0, serverNow: 1_000, expiresAt: 2_000, state: 'locked', blocked: true });

  it('keeps `blocked` on a locked token, and only `true` there (step 94c3a)', () => {
    expect(licenceTokenDocSchema.parse(JSON.parse(blockedDoc))).toMatchObject({ state: 'locked', blocked: true });
    const doc = JSON.parse(blockedDoc) as Record<string, unknown>;
    expect(licenceTokenDocSchema.safeParse({ ...doc, blocked: false }).success).toBe(false);
    // On another state it is a field that state doesn't know: dropped, never a block.
    expect(licenceTokenDocSchema.parse({ ...doc, state: 'licensed', licence: { kind: 'home' } })).not.toHaveProperty('blocked');
  });

  it('keeps a block’s `why` on a locked token, one of the terms’ reasons only (legal Task 13); a token without it reads as before', () => {
    const doc = JSON.parse(blockedDoc) as Record<string, unknown>;
    for (const why of BLOCK_REASONS) expect(licenceTokenDocSchema.parse({ ...doc, why })).toMatchObject({ state: 'locked', blocked: true, why });
    expect(licenceTokenDocSchema.parse(doc)).not.toHaveProperty('why');
    for (const why of ['business', 'Order', '', 1]) expect(licenceTokenDocSchema.safeParse({ ...doc, why }).success, String(why)).toBe(false);
    expect(BLOCK_REASONS).toEqual(['order', 'notice', 'security', 'misuse']);
    // A build from before it drops it, and locks as blocked (the frozen copy keeps neither).
    expect(licenceTokenDocSchema3da5dda5.parse({ ...doc, why: 'notice' })).not.toHaveProperty('why');
  });

  it('keeps a warning (`warn`: a reason and a date) in any state (terms 20.3, legal Task 13); a build from before drops it', () => {
    const doc = JSON.parse(blockedDoc) as Record<string, unknown>;
    const { blocked: _blocked, why: _why, ...plain } = doc;
    const warn = { why: 'misuse', until: 1_900_000_000_000 };
    for (const state of [{ state: 'locked' }, { state: 'exempt' }, { state: 'licensed', licence: { kind: 'one' } }, { state: 'trial', trialEnds: 1_900_000_000_000 }]) {
      expect(licenceTokenDocSchema.parse({ ...plain, ...state, warn }), state.state).toMatchObject({ ...state, warn });
    }
    expect(licenceTokenDocSchema.parse(plain)).not.toHaveProperty('warn');
    for (const bad of [{ why: 'business', until: 1 }, { why: 'misuse' }, { until: 1 }, { why: 'misuse', until: -1 }]) expect(licenceTokenDocSchema.safeParse({ ...plain, warn: bad }).success, JSON.stringify(bad)).toBe(false);
    expect(licenceTokenDocSchema3da5dda5.parse({ ...plain, warn })).not.toHaveProperty('warn');
  });

  it('reads as plain `locked` on a build from before step 94c3a (a frozen copy of its schema): the TV locks', () => {
    const old = licenceTokenDocSchema3da5dda5.parse(JSON.parse(blockedDoc));
    expect(old).toStrictEqual({ v: 1, tvIdHash: 'x'.repeat(42) + 'w', seats: 0, serverNow: 1_000, expiresAt: 2_000, state: 'locked' });
  });

  it('fits its text limit with room to grow', () => {
    const longest = {
      v: 1,
      tvIdHash: 'x'.repeat(42) + 'w',
      state: 'licensed',
      licence: { kind: 'pass', until: 8640000000000000 },
      codeLicence: { kind: 'pass', until: 8640000000000000 },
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
    for (const kind of ['one', 'home'] as const) {
      const sample = valid('licenceTokenDoc').find((s) => s.name === 'licence.token-' + kind)!.input;
      expect(licenceTokenDocSchema.parse(sample)).toMatchObject({ state: 'licensed', licence: { kind } });
    }
  });

  it('carries a licensed TV’s copy of the contract (`receipt`), of its shape only; another state drops it', () => {
    const one = valid('licenceTokenDoc').find((s) => s.name === 'licence.token-one')!.input as Record<string, unknown>;
    const signature = 'Ab_-'.repeat(10) + 'xyz';
    for (const receipt of [`42.${signature}`, `o${'0123456789abcdef'.repeat(2)}.${signature}`]) expect(licenceTokenDocSchema.parse({ ...one, receipt })).toMatchObject({ receipt });
    for (const receipt of ['', '42', `0.${signature}`, `42.${signature}=`, `o${'A'.repeat(32)}.${signature}`, `b${'0'.repeat(32)}.${signature}`, 42]) expect(licenceTokenDocSchema.safeParse({ ...one, receipt }).success, String(receipt)).toBe(false);
    const trial = valid('licenceTokenDoc').find((s) => s.name === 'licence.token-trial')!.input as Record<string, unknown>;
    expect(licenceTokenDocSchema.parse({ ...trial, receipt: `42.${signature}` })).not.toHaveProperty('receipt');
    expect(RECEIPT_TOKEN.test(`42.${signature}`)).toBe(true);
  });

  it('carries what the TV’s code holds (`codeLicence`, decision 20) on every state, or none', () => {
    const trial = valid('licenceTokenDoc').find((s) => s.name === 'licence.token-trial')!.input as Record<string, unknown>;
    const base = { ...trial };
    delete base.state;
    delete base.trialEnds;
    const states: ReadonlyArray<Record<string, unknown>> = [
      { ...base, state: 'trial', trialEnds: trial.trialEnds },
      { ...base, state: 'licensed', licence: { kind: 'one' } },
      { ...base, state: 'locked' },
      { ...base, state: 'exempt' },
    ];
    const held = [{ kind: 'home' }, { kind: 'one', ones: 1 }, { kind: 'one', ones: LICENCE_SEATS_MAX }, { kind: 'pass', until: trial.serverNow }];
    const refused = [
      { kind: 'one' },
      { kind: 'one', ones: 0 },
      { kind: 'one', ones: LICENCE_SEATS_MAX + 1 },
      { kind: 'one', ones: 1.5 },
      { kind: 'pass' },
      { kind: 'upgrade' },
      { kind: 'lifetime' },
      'home',
      null,
    ];
    for (const state of states) {
      expect([state.state, licenceTokenDocSchema.safeParse(state).success]).toEqual([state.state, true]);
      for (const codeLicence of held) {
        const parsed = licenceTokenDocSchema.safeParse({ ...state, codeLicence });
        expect([state.state, codeLicence, parsed.success]).toEqual([state.state, codeLicence, true]);
        expect(parsed.data!.codeLicence).toEqual(codeLicence);
      }
      for (const codeLicence of refused) expect([state.state, codeLicence, licenceTokenDocSchema.safeParse({ ...state, codeLicence }).success]).toEqual([state.state, codeLicence, false]);
    }
    // A Home's field it doesn't know is dropped, as the licence's own.
    expect(codeLicenceSchema.parse({ kind: 'home', ones: 2 })).toEqual({ kind: 'home' });
  });
});
