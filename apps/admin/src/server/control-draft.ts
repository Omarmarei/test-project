/**
 * The control room's drafts (RELAY step 94g2; docs/design/admin-panel.md §9): the next config's
 * source, made from the live doc and changed one form at a time. Pure: no database, no clock.
 *
 * A draft is `config/config.json`'s form, a doc without `issuedAt` and `expiresAt`, so that `pnpm
 * sign-config sign --in <draft.json>` dates and signs it on Omar's PC (`stampDoc` refuses a dated
 * source). `draftProblems` holds a draft to the signer's own checks (`docProblems` in
 * tools/sign-config/src/config.ts, which the panel may not import): the schema, https links for
 * the test files, sorted unique hashes, a rule id used twice or a rule after one that matches every
 * TV, a token key listed twice, and the signed text's size. So a draft the panel saves signs.
 *
 * `licence.trialDays` is shown, never changed: the site skips a release whose `trialDays` differs
 * from `LICENCE_TERMS.trialDays` (`checkRelease`). `flags`, `testStream` and `speedTest` have no
 * form and keep the live values.
 */
import { blocklistHash, blocklistHost } from '@lablo/crypto';
import type { ConfigDoc, Platform } from '@lablo/protocol';
import { configDocSchema, CONFIG_DOC_MAX_CHARS, killRule, licenceRule, licenceWebRule, PLATFORMS } from '@lablo/protocol';

/** A draft: the doc without its dates. */
export type Draft = Omit<ConfigDoc, 'issuedAt' | 'expiresAt'>;
type KillRule = Draft['kill'][number];
type Licence = NonNullable<Draft['licence']>;
type LicenceRule = Licence['rules'][number];
type WebRule = NonNullable<Licence['web']>[number];

/** The dates `draftProblems` stamps to check a draft (any pair the schema takes would do). */
const CHECK_ISSUED_AT = Date.UTC(2026, 0, 1);
const CHECK_EXPIRES_AT = Date.UTC(2027, 0, 1);

/** One of the platforms Lablo ships on (`PLATFORMS`: the TVs' and, from step 100b, Android's). */
export function isPlatform(value: unknown): value is Platform {
  return (PLATFORMS as readonly unknown[]).indexOf(value) !== -1;
}

/** The tunables a form sets, each a number (`telemetrySampling` has a form of its own). */
export const TUNABLE_NAMES =['liveBufferSeconds', 'vodBufferSeconds', 'openTimeoutMs', 'stallTimeoutMs', 'epgDaysBack', 'epgDaysAhead'] as const;
export type TunableName = (typeof TUNABLE_NAMES)[number];

/** A telemetry event kind, as the doc's `telemetrySampling` keys it. */
const EVENT_KIND = /^[a-z_]{1,32}$/;

/** The draft of a doc: a copy without `issuedAt` and `expiresAt`. */
export function draftOf(doc: ConfigDoc): Draft {
  const { issuedAt: _issued, expiresAt: _expires, ...rest } = structuredClone(doc);
  return rest;
}

/** The draft's text as it is saved and downloaded: two-space JSON and a final line break, as the signer's files. */
export function draftText(draft: Draft): string {
  return `${JSON.stringify(draft, null, 2)}\n`;
}

/** A saved draft's text back as a draft, or `null` when it is not one (`draftProblems` says why). */
export function readDraft(text: string): Draft | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  return draftProblems(value).length === 0 ? (value as Draft) : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The paths of fields the schema would drop: a typo the signer refuses too. */
function strippedPaths(input: unknown, output: unknown, path: string): string[] {
  if (Array.isArray(input) && Array.isArray(output)) {
    return input.flatMap((item, i) => strippedPaths(item, output[i], `${path}[${i}]`));
  }
  if (!isObject(input) || !isObject(output)) return [];
  const paths: string[] = [];
  for (const key of Object.keys(input)) {
    const at = path === '' ? key : `${path}.${key}`;
    if (!(key in output)) paths.push(at);
    else paths.push(...strippedPaths(input[key], output[key], at));
  }
  return paths;
}

function matchesEveryTv(match: LicenceRule['match']): boolean {
  const versions = match.versions;
  return match.platform === undefined && match.countries === undefined && (versions === undefined || (versions.min === undefined && versions.max === undefined));
}

/** A list where the first match decides: an id used twice, a rule after one that matches every TV. */
function ruleListProblems(path: string, rules: ReadonlyArray<{ readonly id: string; readonly match: LicenceRule['match'] }>, firstDecides: boolean): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  let everyone = -1;
  rules.forEach((rule, i) => {
    if (ids.has(rule.id)) problems.push(`${path}[${i}].id: ${rule.id} is used twice`);
    ids.add(rule.id);
    if (!firstDecides) return;
    if (everyone !== -1) problems.push(`${path}[${i}]: never applies: ${path}[${everyone}] (${rules[everyone]!.id}) before it matches every TV`);
    else if (matchesEveryTv(rule.match)) everyone = i;
  });
  return problems;
}

/**
 * Every problem with a draft, `[]` when it signs: the signer's checks on the doc it would date, as
 * "path: what is wrong".
 */
export function draftProblems(draft: unknown): string[] {
  if (!isObject(draft)) return ['(draft): not a JSON object'];
  if ('issuedAt' in draft || 'expiresAt' in draft) return ['(draft): has issuedAt or expiresAt (the signer dates the draft)'];
  const stamped = { ...draft, issuedAt: CHECK_ISSUED_AT, expiresAt: CHECK_EXPIRES_AT };
  const parsed = configDocSchema.safeParse(stamped);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(draft)'}: ${issue.message}`);
  }
  const doc = parsed.data;
  const problems = strippedPaths(stamped, doc, '').map((path) => `${path}: not a field of the config (a typo?)`);
  if (doc.testStream !== undefined && doc.testStream.url.slice(0, 8).toLowerCase() !== 'https://') problems.push('testStream.url: must be an https:// link');
  if (doc.speedTest !== undefined && doc.speedTest.url.slice(0, 8).toLowerCase() !== 'https://') problems.push('speedTest.url: must be an https:// link');
  const hashes = doc.blocklist.hashes;
  for (let i = 1; i < hashes.length; i++) {
    if (!(hashes[i - 1]! < hashes[i]!)) {
      problems.push('blocklist.hashes: must be sorted and unique');
      break;
    }
  }
  const countries = doc.offer?.countries ?? [];
  if (countries.some((country, i) => countries.indexOf(country) !== i)) problems.push('offer.countries: a country listed twice');
  problems.push(...ruleListProblems('kill', doc.kill, false));
  const licence = doc.licence;
  if (licence !== undefined) {
    problems.push(...ruleListProblems('licence.rules', licence.rules, true));
    if (licence.web !== undefined) problems.push(...ruleListProblems('licence.web', licence.web, true));
    licence.tokenKeys.forEach((key, i) => {
      if (licence.tokenKeys.indexOf(key) !== i) problems.push(`licence.tokenKeys[${i}]: listed twice`);
    });
  }
  // The signer signs the dated doc's compact text; the site and the TVs take at most this much.
  if (JSON.stringify(stamped).length > CONFIG_DOC_MAX_CHARS) problems.push(`(draft): over ${CONFIG_DOC_MAX_CHARS} characters once dated`);
  return problems;
}

/** Where a new rule goes in a list where the first match decides. */
export type RulePlace = 'first' | 'last';

/** One form's change to a draft. */
export type DraftEdit =
  /** An announcement (mode `notice`, with its message) or one of the three switches. */
  | { readonly kind: 'kill.add'; readonly rule: unknown }
  | { readonly kind: 'kill.remove'; readonly id: string }
  /** The forced update: the lowest version a platform's TVs may run, `null` for none. */
  | { readonly kind: 'minVersion'; readonly platform: Platform; readonly version: string | null }
  | { readonly kind: 'block'; readonly hosts: readonly string[] }
  | { readonly kind: 'unblock'; readonly hosts: readonly string[] }
  | { readonly kind: 'grace'; readonly days: number }
  /** Where Lablo is offered: the whole list, in place of the one before. */
  | { readonly kind: 'offer'; readonly countries: readonly string[] }
  /** The lock: on (`lock: true` from a day) or off for the TVs a rule matches. */
  | { readonly kind: 'lock.add'; readonly rule: unknown; readonly place: RulePlace }
  | { readonly kind: 'lock.remove'; readonly id: string }
  /** The website's QR on the Buy screen. */
  | { readonly kind: 'web.add'; readonly rule: unknown; readonly place: RulePlace }
  | { readonly kind: 'web.remove'; readonly id: string }
  /** A tuning value, `null` for the app's own default. */
  | { readonly kind: 'tunable'; readonly name: TunableName; readonly value: number | null }
  /** The share of installs that send an event kind, `null` for the app's own default. */
  | { readonly kind: 'sampling'; readonly event: string; readonly share: number | null };

export type DraftEditKind = DraftEdit['kind'];

/**
 * Why an edit was refused: `bad-rule` a rule the schema refuses (or an announcement without its
 * message), `rule-exists` an id the list has, `no-rule` an id it lacks, `bad-host` a host
 * `blocklistHost` refuses, `no-licence` a licence form on a doc without a licence policy,
 * `bad-value` a number or name out of range, `invalid` a draft the signer would refuse afterwards
 * (too many rules, too long).
 */
export type DraftRefusal = 'bad-rule' | 'rule-exists' | 'no-rule' | 'bad-host' | 'no-licence' | 'bad-value' | 'invalid';

export type DraftEditResult =
  | { readonly ok: true; readonly draft: Draft; readonly hosts?: { readonly changed: readonly string[]; readonly unchanged: readonly string[] } }
  | { readonly ok: false; readonly refused: DraftRefusal; readonly problems: readonly string[] };

function refuse(refused: DraftRefusal, problems: readonly string[] = []): DraftEditResult {
  return { ok: false, refused, problems };
}

function placed<R>(list: readonly R[], rule: R, place: RulePlace): R[] {
  return place === 'first' ? [rule, ...list] : [...list, rule];
}

/** The blocklist after adding (`block`) or taking out the hosts' hashes, or the hosts it refuses. */
function blocklistEdit(draft: Draft, hosts: readonly string[], block: boolean): DraftEditResult {
  const bad: string[] = [];
  const named = new Map<string, string>();
  for (const input of hosts) {
    const host = blocklistHost(input.trim());
    if (host === null) bad.push(`not a host: ${JSON.stringify(input)} (give the bare host, xn-- for a non-ASCII name)`);
    else named.set(host, blocklistHash(draft.blocklist.salt, host));
  }
  if (bad.length > 0 || named.size === 0) return refuse('bad-host', bad.length > 0 ? bad : ['no host given']);
  const hashes = new Set(draft.blocklist.hashes);
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const [host, hash] of named) {
    if (hashes.has(hash) === block) unchanged.push(host);
    else {
      changed.push(host);
      if (block) hashes.add(hash);
      else hashes.delete(hash);
    }
  }
  return { ok: true, draft: { ...draft, blocklist: { ...draft.blocklist, hashes: [...hashes].sort() } }, hosts: { changed, unchanged } };
}

function withLicence(draft: Draft, change: (licence: Licence) => Licence | DraftEditResult): DraftEditResult {
  if (draft.licence === undefined) return refuse('no-licence');
  const next = change(draft.licence);
  if ('ok' in next) return next;
  return { ok: true, draft: { ...draft, licence: next } };
}

function edited(draft: Draft, edit: DraftEdit): DraftEditResult {
  switch (edit.kind) {
    case 'kill.add': {
      const parsed = killRule.safeParse(edit.rule);
      if (!parsed.success) return refuse('bad-rule', parsed.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(rule)'}: ${issue.message}`));
      const rule: KillRule = parsed.data;
      if (rule.mode === 'notice' && rule.message === undefined) return refuse('bad-rule', ['message: an announcement needs its text in English and Arabic (French and Spanish are optional)']);
      if (draft.kill.some((known) => known.id === rule.id)) return refuse('rule-exists');
      return { ok: true, draft: { ...draft, kill: [...draft.kill, rule] } };
    }
    case 'kill.remove': {
      if (!draft.kill.some((rule) => rule.id === edit.id)) return refuse('no-rule');
      return { ok: true, draft: { ...draft, kill: draft.kill.filter((rule) => rule.id !== edit.id) } };
    }
    case 'minVersion': {
      const { [edit.platform]: _old, ...others } = draft.minVersion;
      return { ok: true, draft: { ...draft, minVersion: edit.version === null ? others : { ...others, [edit.platform]: edit.version } } };
    }
    case 'block':
    case 'unblock':
      return blocklistEdit(draft, edit.hosts, edit.kind === 'block');
    case 'grace':
      return withLicence(draft, (licence) => ({ ...licence, graceDays: edit.days }));
    case 'offer':
      return { ok: true, draft: { ...draft, offer: { countries: [...edit.countries] } } };
    case 'lock.add':
      return withLicence(draft, (licence) => {
        const parsed = licenceRule.safeParse(edit.rule);
        if (!parsed.success) return refuse('bad-rule', parsed.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(rule)'}: ${issue.message}`));
        if (licence.rules.some((rule) => rule.id === parsed.data.id)) return refuse('rule-exists');
        return { ...licence, rules: placed<LicenceRule>(licence.rules, parsed.data, edit.place) };
      });
    case 'lock.remove':
      return withLicence(draft, (licence) => {
        if (!licence.rules.some((rule) => rule.id === edit.id)) return refuse('no-rule');
        return { ...licence, rules: licence.rules.filter((rule) => rule.id !== edit.id) };
      });
    case 'web.add':
      return withLicence(draft, (licence) => {
        const parsed = licenceWebRule.safeParse(edit.rule);
        if (!parsed.success) return refuse('bad-rule', parsed.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(rule)'}: ${issue.message}`));
        const web = licence.web ?? [];
        if (web.some((rule) => rule.id === parsed.data.id)) return refuse('rule-exists');
        return { ...licence, web: placed<WebRule>(web, parsed.data, edit.place) };
      });
    case 'web.remove':
      return withLicence(draft, (licence) => {
        const web = licence.web ?? [];
        if (!web.some((rule) => rule.id === edit.id)) return refuse('no-rule');
        const rest = web.filter((rule) => rule.id !== edit.id);
        if (rest.length > 0) return { ...licence, web: rest };
        const { web: _web, ...withoutWeb } = licence;
        return withoutWeb;
      });
    case 'tunable': {
      if (!(TUNABLE_NAMES as readonly string[]).includes(edit.name)) return refuse('bad-value', [`${String(edit.name)}: not a tuning value`]);
      const { [edit.name]: _old, ...others } = draft.tunables;
      return { ok: true, draft: { ...draft, tunables: edit.value === null ? others : { ...others, [edit.name]: edit.value } } };
    }
    case 'sampling': {
      if (!EVENT_KIND.test(edit.event)) return refuse('bad-value', [`${JSON.stringify(edit.event)}: not an event kind (a to z and _, at most 32)`]);
      const { telemetrySampling, ...others } = draft.tunables;
      const { [edit.event]: _old, ...kinds } = telemetrySampling ?? {};
      const next = edit.share === null ? kinds : { ...kinds, [edit.event]: edit.share };
      return { ok: true, draft: { ...draft, tunables: Object.keys(next).length === 0 ? others : { ...others, telemetrySampling: next } } };
    }
  }
}

/**
 * The draft after one form's change, or why not: the change itself is checked, then the whole
 * draft against the signer's checks (`draftProblems`). The draft given is never changed: every
 * edit makes new objects along the path it changes (the rest is shared, and only ever serialised).
 */
export function applyEdit(draft: Draft, edit: DraftEdit): DraftEditResult {
  const result = edited(draft, edit);
  if (!result.ok) return result;
  const problems = draftProblems(result.draft);
  if (problems.length === 0) return result;
  // A number out of range reads better as `bad-value` than as a problem with the whole draft.
  return refuse(edit.kind === 'grace' || edit.kind === 'offer' || edit.kind === 'tunable' || edit.kind === 'sampling' || edit.kind === 'minVersion' ? 'bad-value' : 'invalid', problems);
}
