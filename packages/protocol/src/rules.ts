/**
 * The signed config's rule matching (architecture.md §3.3 C; RELAY steps 30b1 and 70a, ADR-016),
 * shared by the TV and the server: the kill rules' match and the licence's rules. The server may
 * import only `protocol` and `crypto` (ADR-005), so the matching lives here rather than in
 * `@lablo/data` (whose config-policy re-exports it).
 *
 * Schema-free and importing nothing (`@lablo/protocol/rules`), so the TV's main bundle and its
 * workers read it without zod. TV code: no `split`, array destructuring or object spread
 * (Babel's helpers and by-name polyfills); version numbers are read with `charCodeAt`.
 */

/** One day in milliseconds: the config counts the trial and the grace in days. */
export const RULE_DAY_MS = 86400000;

/** How long a licence holds on a TV that our server doesn't answer: after it, only a TV with no internet locks. */
export const LICENCE_OFFLINE_DAYS = 60;

/** The days between two checks of a TV that no licence rule locks and that has nothing to ask. */
export const LICENCE_QUIET_DAYS = 30;

/** Where Lablo is offered, as the signed config lists it (`offer`): ISO 3166-1 alpha-2 codes. */
export interface OfferedCountries {
  readonly countries: readonly string[];
}

/**
 * Whether Lablo is offered in `country`: true without a list (a config that has none), and for a
 * country that isn't known (a TV whose store doesn't say, the desktop dev app).
 */
export function offeredIn(offer: OfferedCountries | null | undefined, country: string | null | undefined): boolean {
  return offer === null || offer === undefined || country === null || country === undefined || offer.countries.indexOf(country) !== -1;
}

/** What a rule is matched against. */
export interface RuleInput {
  /** `tizen`, `webos`, or the desktop dev app's `browser` (which matches only rules naming no platform). */
  readonly platform: string;
  /** The build's version, major.minor.patch. */
  readonly version: string;
  /** The country `GET /v1/config` saw (ISO 3166-1 alpha-2), `null` when it didn't know. */
  readonly country: string | null;
}

/** A rule's conditions: each one it has must hold; one with none matches every TV. */
export interface RuleMatch {
  readonly platform?: string | undefined;
  readonly versions?: { readonly min?: string | undefined; readonly max?: string | undefined } | undefined;
  readonly countries?: readonly string[] | undefined;
}

/**
 * major.minor.patch as three numbers, or `null` for anything else (a sign, a fourth part, a
 * missing part, more than 5 digits in a part).
 */
export function versionParts(version: string): number[] | null {
  const parts = [0, 0, 0];
  let part = 0;
  let digits = 0;
  for (let i = 0; i < version.length; i++) {
    const c = version.charCodeAt(i);
    if (c === 46 /* . */) {
      if (digits === 0 || part === 2) return null;
      part++;
      digits = 0;
    } else if (c >= 48 && c <= 57 && digits < 5) {
      parts[part] = parts[part]! * 10 + (c - 48);
      digits++;
    } else {
      return null;
    }
  }
  return digits === 0 || part !== 2 ? null : parts;
}

/**
 * Below zero when `a` is older than `b`, zero when equal, above zero when newer; `NaN` when either
 * isn't major.minor.patch (so no comparison holds: a rule naming versions doesn't match, and no
 * update is asked for).
 */
export function compareVersions(a: string, b: string): number {
  const x = versionParts(a);
  const y = versionParts(b);
  if (x === null || y === null) return NaN;
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i]! - y[i]!;
  }
  return 0;
}

/**
 * True when every condition the rule has holds for this TV. A rule naming countries needs a known
 * country; the desktop `browser` platform matches only rules without a platform.
 */
export function matchesRule(match: RuleMatch, input: RuleInput): boolean {
  if (match.platform !== undefined && match.platform !== input.platform) return false;
  const versions = match.versions;
  if (versions !== undefined) {
    if (versions.min !== undefined && !(compareVersions(input.version, versions.min) >= 0)) return false;
    if (versions.max !== undefined && !(compareVersions(input.version, versions.max) <= 0)) return false;
  }
  const countries = match.countries;
  if (countries !== undefined && (input.country === null || countries.indexOf(input.country) === -1)) return false;
  return true;
}

/**
 * The licence rule for this TV (ADR-016): the first in the doc's order that matches, or `null`
 * when none does, which means the lock is off (no countdown, no lock).
 */
export function licenceRuleFor<R extends { readonly match: RuleMatch }>(rules: readonly R[], input: RuleInput): R | null {
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]!;
    if (matchesRule(rule.match, input)) return rule;
  }
  return null;
}

/**
 * When a TV's trial ends (ADR-016): `trialDays` after the later of when the server first saw it
 * and `from`, the day its rule switched the lock on. A TV seen before a late switch-on gets the
 * whole trial from that day.
 */
export function trialEndsAt(firstSeen: number, from: number, trialDays: number): number {
  return Math.max(firstSeen, from) + trialDays * RULE_DAY_MS;
}
