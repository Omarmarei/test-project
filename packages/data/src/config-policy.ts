/**
 * The signed config's policy for this TV (architecture.md §3.3 C, RELAY step 30b1): the kill rule
 * that applies, the notices to show, and whether this build is below its platform's
 * `minVersion`. Pure: the config worker works it out from the verified doc and posts it to the
 * main thread (step 30b2), which enforces it (step 30c).
 *
 * The kill modes form a ladder, each including the ones below it: `notice` (tell the user once)
 * < `block-new-sources` < `disable-playback` < `disable-app`. A notice never stops anything, so
 * notices are listed apart from the strongest rule.
 *
 * TV code (a worker bundle): no `split`, array destructuring or object spread (Babel's helpers and
 * by-name polyfills).
 */
import type { KillMode, TvConfigDoc } from '@lablo/protocol';
import { compareVersions, licenceRuleFor, matchesRule } from '@lablo/protocol/rules';

// The version reading moved to `@lablo/protocol/rules` in step 70a; data's callers keep these names.
export { compareVersions, versionParts } from '@lablo/protocol/rules';

/** The platforms a build reports; `browser` is the desktop dev app. */
export type ConfigPlatform = 'tizen' | 'webos' | 'android' | 'browser';

/** What the policy depends on besides the doc. */
export interface PolicyInput {
  platform: ConfigPlatform;
  /** This build's version, major.minor.patch. */
  version: string;
  /** The country `GET /v1/config` saw (ISO 3166-1 alpha-2), `null` when it didn't know. */
  country: string | null;
}

/** A matching kill rule, as the app shows it. */
export interface PolicyRule {
  /** The rule's stable name (a notice is shown once per id). */
  id: string;
  mode: KillMode;
  /** The doc's own text, `null` when the rule has none (the app's own text then). */
  message: PolicyMessage | null;
}

/** A rule's text: English and Arabic always, French and Spanish when the doc has them (step 94h1). */
export interface PolicyMessage {
  en: string;
  ar: string;
  fr?: string;
  es?: string;
}

export interface ConfigPolicy {
  /** The strongest matching rule other than a notice (the doc's first among equals), or `null`. */
  kill: PolicyRule | null;
  /** The matching notices, in the doc's order. */
  notices: PolicyRule[];
  /** This build is below its platform's `minVersion`: the app asks for an update. */
  updateRequired: boolean;
  /** The platform's `minVersion`, `null` when the doc sets none. */
  minVersion: string | null;
  /** Feature flags (what is missing is the app's default). */
  flags: TvConfigDoc['flags'];
  /** Tuning (what is missing is the app's default). */
  tunables: TvConfigDoc['tunables'];
  /** Lablo's test stream's link (step 40b: Settings › "Check the connection"), `null` when the doc names none. */
  testStream: string | null;
  /** Lablo's speed test file and its size (step 64a: Settings › "Check the connection"), `null` when the doc names none. */
  speedTest: { url: string; bytes: number } | null;
  /** The licence's policy for this TV (step 72a, ADR-016 §C), `null` when the doc has no `licence` block. */
  licence: PolicyLicence | null;
  /** Where Lablo is offered (`offeredIn`), `null` when the doc lists no countries: everywhere. */
  offer: { countries: string[] } | null;
}

/**
 * The doc's licence policy as it applies to this TV (step 72a): main passes it to the licence
 * worker with each run, so that worker never reads the config itself.
 */
export interface PolicyLicence {
  /**
   * The lock-on day of the first rule matching this TV (`licenceRuleFor`), `null` when none
   * matches or the first that does keeps the lock off: then no countdown and no lock.
   */
  lockFrom: number | null;
  trialDays: number;
  graceDays: number;
  /** The public keys that may sign a licence token, base64url. */
  tokenKeys: string[];
  /**
   * The Buy screen offers the website's QR (step 78w4b1): the `on` of the first `web` rule
   * matching this TV, false when none does or the doc has no list. The licence worker ignores it.
   */
  web: boolean;
  /**
   * `true`: no doc's policy but `neverOnlinePolicy()` (step 78x2), for a TV that has never had a
   * verified config. Absent in a doc's policy.
   */
  neverOnline?: boolean;
}

/** The trial of a TV that has never had a verified config (step 78x2): the 6 weeks of ADR-016 §A. */
export const NEVER_ONLINE_TRIAL_DAYS = 42;
/** Its grace days (no token can be verified without a doc's `tokenKeys`, so none is ever held). */
export const NEVER_ONLINE_GRACE_DAYS = 7;

/**
 * The licence policy of a TV that has never had a verified config (step 78x2, decision 11): its
 * own count from its first start (`lockFrom` 0: `trialEndsAt` takes the later of the two), then
 * the lock (`unchecked`). The same 42 days for a TV that said "Not now": no rule locks it from the
 * start, as no rule reached it. No `tokenKeys`: a token can't be verified until a doc gives them.
 */
export function neverOnlinePolicy(): PolicyLicence {
  return { lockFrom: 0, trialDays: NEVER_ONLINE_TRIAL_DAYS, graceDays: NEVER_ONLINE_GRACE_DAYS, tokenKeys: [], web: false, neverOnline: true };
}

type KillRule = TvConfigDoc['kill'][number];

/** Each mode's place on the ladder. */
export const KILL_STRENGTH: Readonly<Record<KillMode, number>> = {
  notice: 0,
  'block-new-sources': 1,
  'disable-playback': 2,
  'disable-app': 3,
};

/** No config yet (or none that verifies): nothing killed, nothing blocked, no update asked for. */
export function noPolicy(): ConfigPolicy {
  return { kill: null, notices: [], updateRequired: false, minVersion: null, flags: {}, tunables: {}, testStream: null, speedTest: null, licence: null, offer: null };
}

/** True when the policy's kill rule is `mode` or stronger (`policyStops(p, 'disable-playback')`). */
export function policyStops(policy: ConfigPolicy, mode: Exclude<KillMode, 'notice'>): boolean {
  return policy.kill !== null && KILL_STRENGTH[policy.kill.mode] >= KILL_STRENGTH[mode];
}

/**
 * True when every condition the rule has holds for this TV. A rule naming countries needs a known
 * country; the desktop `browser` platform matches only rules without a platform. The matching is
 * `@lablo/protocol/rules`' (step 70a), which the server shares for the licence's rules.
 */
export function ruleMatches(rule: KillRule, input: PolicyInput): boolean {
  return matchesRule(rule.match, input);
}

function policyRule(rule: KillRule): PolicyRule {
  return { id: rule.id, mode: rule.mode, message: rule.message === undefined ? null : policyMessage(rule.message) };
}

/** A copy of the doc's message (never shared with the doc), with only the languages it has. */
function policyMessage(message: NonNullable<KillRule['message']>): PolicyMessage {
  const copy: PolicyMessage = { en: message.en, ar: message.ar };
  if (message.fr !== undefined) copy.fr = message.fr;
  if (message.es !== undefined) copy.es = message.es;
  return copy;
}

/** The doc's licence policy for this TV, `null` without a `licence` block. */
function policyLicence(licence: TvConfigDoc['licence'], input: PolicyInput): PolicyLicence | null {
  if (licence === undefined) return null;
  const rule = licenceRuleFor(licence.rules, input);
  const web = licence.web === undefined ? null : licenceRuleFor(licence.web, input);
  return {
    lockFrom: rule !== null && rule.lock ? rule.from : null,
    trialDays: licence.trialDays,
    graceDays: licence.graceDays,
    tokenKeys: licence.tokenKeys.slice(),
    web: web !== null && web.on,
  };
}

/** The doc's policy for this TV (`doc` is verified and parsed by `tvConfigDocSchema`). */
export function configPolicy(doc: TvConfigDoc, input: PolicyInput): ConfigPolicy {
  let kill: KillRule | null = null;
  const notices: PolicyRule[] = [];
  for (let i = 0; i < doc.kill.length; i++) {
    const rule = doc.kill[i]!;
    if (!ruleMatches(rule, input)) continue;
    if (rule.mode === 'notice') notices.push(policyRule(rule));
    else if (kill === null || KILL_STRENGTH[rule.mode] > KILL_STRENGTH[kill.mode]) kill = rule;
  }
  const minVersion = input.platform === 'browser' ? null : (doc.minVersion[input.platform] ?? null);
  return {
    kill: kill === null ? null : policyRule(kill),
    notices,
    updateRequired: minVersion !== null && compareVersions(input.version, minVersion) < 0,
    minVersion,
    flags: doc.flags,
    tunables: doc.tunables,
    testStream: doc.testStream === undefined ? null : doc.testStream.url,
    speedTest: doc.speedTest === undefined ? null : { url: doc.speedTest.url, bytes: doc.speedTest.bytes },
    licence: policyLicence(doc.licence, input),
    offer: doc.offer === undefined ? null : { countries: doc.offer.countries.slice() },
  };
}
