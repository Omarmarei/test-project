import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareVersions, licenceRuleFor, matchesRule, offeredIn, RULE_DAY_MS, trialEndsAt, versionParts } from './rules';

/**
 * The config's rule matching, shared by the TV and the server (RELAY step 70a, ADR-016): the kill
 * rules' match (moved from `@lablo/data`'s config-policy, whose tests still cover it there) and
 * the licence's rules.
 */

const TV = { platform: 'webos', version: '1.1.0', country: 'AE' };
const T0 = Date.UTC(2027, 0, 10, 12, 0, 0);

describe('offeredIn', () => {
  it('is the list, and true without one or for a country nobody knows', () => {
    const offer = { countries: ['US', 'EG'] };
    expect(offeredIn(offer, 'EG')).toBe(true);
    expect(offeredIn(offer, 'SA')).toBe(false);
    expect(offeredIn(offer, 'eg')).toBe(false);
    for (const nobody of [null, undefined]) expect(offeredIn(offer, nobody)).toBe(true);
    for (const none of [null, undefined]) expect(offeredIn(none, 'SA')).toBe(true);
  });
});

describe('the module', () => {
  it('imports nothing, so the TV reads it without zod (`@lablo/protocol/rules`)', () => {
    const source = readFileSync(join(import.meta.dirname, 'rules.ts'), 'utf8');
    expect(source).not.toMatch(/^\s*(import|export \{[^}]*\} from|export \* from)/m);
  });

  it('counts a day in milliseconds', () => {
    expect(RULE_DAY_MS).toBe(86400000);
  });
});

describe('versions', () => {
  it('reads and compares major.minor.patch', () => {
    expect(versionParts('1.10.3')).toEqual([1, 10, 3]);
    expect(versionParts('1.10')).toBeNull();
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0', '1.1.0')).toBe(0);
    expect(compareVersions('x', '1.1.0')).toBeNaN();
  });
});

describe('matchesRule', () => {
  it('matches every TV without conditions', () => {
    expect(matchesRule({}, TV)).toBe(true);
    expect(matchesRule({ versions: {} }, { ...TV, country: null })).toBe(true);
  });

  it('checks each condition it has', () => {
    expect(matchesRule({ platform: 'webos' }, TV)).toBe(true);
    expect(matchesRule({ platform: 'tizen' }, TV)).toBe(false);
    expect(matchesRule({ platform: 'webos' }, { ...TV, platform: 'browser' })).toBe(false);
    expect(matchesRule({ versions: { min: '1.1.0' } }, TV)).toBe(true);
    expect(matchesRule({ versions: { min: '1.1.1' } }, TV)).toBe(false);
    expect(matchesRule({ versions: { max: '1.1.0' } }, TV)).toBe(true);
    expect(matchesRule({ versions: { max: '1.0.9' } }, TV)).toBe(false);
    expect(matchesRule({ versions: { min: '1.0.0' } }, { ...TV, version: 'dev' })).toBe(false);
    expect(matchesRule({ countries: ['SA', 'AE'] }, TV)).toBe(true);
    expect(matchesRule({ countries: ['SA'] }, TV)).toBe(false);
    expect(matchesRule({ countries: ['AE'] }, { ...TV, country: null })).toBe(false);
  });
});

describe('licenceRuleFor', () => {
  const on = (id: string, match: object, from = T0) => ({ id, match, lock: true as const, from });
  const off = (id: string, match: object) => ({ id, match, lock: false as const });

  it('gives the first rule that matches, in the doc order', () => {
    const rules = [off('lg-us-later', { platform: 'webos', countries: ['US'] }), on('lg', { platform: 'webos' }), off('everyone', {})];
    expect(licenceRuleFor(rules, TV)).toBe(rules[1]);
    expect(licenceRuleFor(rules, { ...TV, country: 'US' })).toBe(rules[0]);
    expect(licenceRuleFor(rules, { ...TV, platform: 'tizen' })).toBe(rules[2]);
  });

  it('gives null when none matches (the lock is off) and for no rules', () => {
    expect(licenceRuleFor([on('samsung', { platform: 'tizen' })], TV)).toBeNull();
    expect(licenceRuleFor([], TV)).toBeNull();
  });

  it('skips a rule for older versions', () => {
    const rules = [on('new', { versions: { min: '1.2.0' } }), off('rest', {})];
    expect(licenceRuleFor(rules, TV)).toBe(rules[1]);
    expect(licenceRuleFor(rules, { ...TV, version: '1.2.0' })).toBe(rules[0]);
  });
});

describe('trialEndsAt', () => {
  const DAY = 86400000;

  it('counts the trial from when the server first saw the TV', () => {
    expect(trialEndsAt(T0, T0 - 10 * DAY, 42)).toBe(T0 + 42 * DAY);
  });

  it('counts from the day the lock came on for a TV seen before it (the late switch-on)', () => {
    expect(trialEndsAt(T0, T0 + 5 * DAY, 42)).toBe(T0 + 47 * DAY);
  });

  it('counts from either when both are the same instant', () => {
    expect(trialEndsAt(T0, T0, 1)).toBe(T0 + DAY);
  });
});
