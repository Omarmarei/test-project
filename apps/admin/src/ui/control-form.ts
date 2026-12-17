/**
 * The control room's forms (RELAY step 94g2b): the fields each form shows, and the draft edit its
 * values make. Pure, so the client component stays a shell and the tests read the edits. Only the
 * shape is checked here (a number that is not one, a missing day); the draft module checks the
 * rest on save (`applyEdit`), the same checks the signer makes.
 */
import { KILL_MODES } from '@lablo/protocol';
import type { DraftEdit, TunableName } from '../server/control-draft';
import { TUNABLE_NAMES } from '../server/control-draft';

/** The forms that add or set something (a rule's removal is its row's own button). */
export const FORM_KINDS = ['kill.add', 'minVersion', 'block', 'unblock', 'grace', 'offer', 'lock.add', 'web.add', 'tunable', 'sampling'] as const;
export type FormKind = (typeof FORM_KINDS)[number];

export interface FormField {
  readonly name: string;
  readonly type: 'text' | 'textarea' | 'select' | 'date';
  /** A select's values; `''` is "any". */
  readonly options?: readonly string[];
}

/** Which TVs a rule takes in: each field left empty matches every TV. */
const MATCH_FIELDS: readonly FormField[] = [
  { name: 'platform', type: 'select', options: ['', 'tizen', 'webos'] },
  { name: 'versionMin', type: 'text' },
  { name: 'versionMax', type: 'text' },
  { name: 'countries', type: 'text' },
];
const PLACE: FormField = { name: 'place', type: 'select', options: ['first', 'last'] };

export const FORM_FIELDS: Readonly<Record<FormKind, readonly FormField[]>> = {
  'kill.add': [{ name: 'id', type: 'text' }, { name: 'mode', type: 'select', options: KILL_MODES }, { name: 'messageEn', type: 'textarea' }, { name: 'messageAr', type: 'textarea' }, { name: 'messageFr', type: 'textarea' }, { name: 'messageEs', type: 'textarea' }, ...MATCH_FIELDS],
  minVersion: [
    { name: 'forPlatform', type: 'select', options: ['tizen', 'webos'] },
    { name: 'version', type: 'text' },
  ],
  block: [{ name: 'hosts', type: 'textarea' }],
  unblock: [{ name: 'hosts', type: 'textarea' }],
  grace: [{ name: 'days', type: 'text' }],
  offer: [{ name: 'offerCountries', type: 'textarea' }],
  'lock.add': [{ name: 'id', type: 'text' }, { name: 'lock', type: 'select', options: ['on', 'off'] }, { name: 'lockFrom', type: 'date' }, PLACE, ...MATCH_FIELDS],
  'web.add': [{ name: 'id', type: 'text' }, { name: 'on', type: 'select', options: ['on', 'off'] }, PLACE, ...MATCH_FIELDS],
  tunable: [
    { name: 'name', type: 'select', options: TUNABLE_NAMES },
    { name: 'value', type: 'text' },
  ],
  sampling: [
    { name: 'event', type: 'text' },
    { name: 'share', type: 'text' },
  ],
};

/** The address that opens the control room with the forced-update form filled in (the release tracker's "Set as minimum", step 94h2). */
export function minVersionLink(platform: string, version: string): string {
  return `/control?${new URLSearchParams({ minPlatform: platform, minVersion: version }).toString()}#control-min-version`;
}

/** The forced-update form's values from the control page's address, or null when it names none or a wrong one. */
export function minVersionDefaults(params: Readonly<Record<string, string | string[] | undefined>>): Readonly<Record<string, string>> | null {
  const { minPlatform: platform, minVersion: version } = params;
  if (platform !== 'tizen' && platform !== 'webos') return null;
  if (typeof version !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version)) return null;
  return { forPlatform: platform, version };
}

/** The TVs' languages a rule's message can carry, in the order the panel names them (step 94h1). */
const MESSAGE_LANGUAGES = ['en', 'ar', 'fr', 'es'] as const;

/** The languages a rule's message has (a TV in any other reads the English). */
export function messageLanguages(message: Readonly<Record<string, string | undefined>>): string[] {
  return MESSAGE_LANGUAGES.filter((code) => message[code] !== undefined);
}

/** The edit a form's values make, or the field whose value is not of its kind. */
export type FormEdit = { readonly ok: true; readonly edit: DraftEdit } | { readonly ok: false; readonly field: string };

type Values = Readonly<Record<string, string | undefined>>;

const value = (values: Values, name: string): string => (values[name] ?? '').trim();

/** A number field: `null` when empty (the app's own default), `undefined` when not a number. */
function numberOf(text: string): number | null | undefined {
  if (text === '') return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

/** Country codes as typed: spaces, commas or line breaks between them, in either case. */
function codesIn(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .filter((code) => code !== '')
    .map((code) => code.toUpperCase());
}

/** The rule's match: only the conditions given (none matches every TV). */
function matchOf(values: Values): Record<string, unknown> {
  const match: Record<string, unknown> = {};
  const platform = value(values, 'platform');
  if (platform !== '') match.platform = platform;
  const min = value(values, 'versionMin');
  const max = value(values, 'versionMax');
  if (min !== '' || max !== '') match.versions = { ...(min === '' ? {} : { min }), ...(max === '' ? {} : { max }) };
  const countries = codesIn(value(values, 'countries'));
  if (countries.length > 0) match.countries = countries;
  return match;
}

const isPlace = (place: string): place is 'first' | 'last' => place === 'first' || place === 'last';

/** The edit `kind`'s form makes from `values` (each field's text, as the form read it). */
export function formEdit(kind: FormKind, values: Values): FormEdit {
  switch (kind) {
    case 'kill.add': {
      const en = value(values, 'messageEn');
      const ar = value(values, 'messageAr');
      // French and Spanish are optional (step 94h1): a TV in a language the message lacks reads English.
      const fr = value(values, 'messageFr');
      const es = value(values, 'messageEs');
      const message = en === '' && ar === '' && fr === '' && es === '' ? {} : { message: { en, ar, ...(fr === '' ? {} : { fr }), ...(es === '' ? {} : { es }) } };
      return { ok: true, edit: { kind, rule: { id: value(values, 'id'), match: matchOf(values), mode: value(values, 'mode'), ...message } } };
    }
    case 'minVersion': {
      const platform = value(values, 'forPlatform');
      if (platform !== 'tizen' && platform !== 'webos') return { ok: false, field: 'forPlatform' };
      const version = value(values, 'version');
      return { ok: true, edit: { kind, platform, version: version === '' ? null : version } };
    }
    case 'block':
    case 'unblock': {
      const hosts = (values.hosts ?? '').split(/[\s,]+/).filter((host) => host !== '');
      return hosts.length === 0 ? { ok: false, field: 'hosts' } : { ok: true, edit: { kind, hosts } };
    }
    case 'grace': {
      const days = numberOf(value(values, 'days'));
      return typeof days === 'number' ? { ok: true, edit: { kind, days } } : { ok: false, field: 'days' };
    }
    case 'offer': {
      const countries = [...new Set(codesIn(value(values, 'offerCountries')))].sort();
      return countries.length === 0 || countries.some((code) => !/^[A-Z]{2}$/.test(code)) ? { ok: false, field: 'offerCountries' } : { ok: true, edit: { kind, countries } };
    }
    case 'lock.add': {
      const place = value(values, 'place');
      if (!isPlace(place)) return { ok: false, field: 'place' };
      const base = { id: value(values, 'id'), match: matchOf(values) };
      if (value(values, 'lock') === 'off') return { ok: true, edit: { kind, place, rule: { ...base, lock: false } } };
      // The day the lock comes on, from midnight UTC (a date input's value is yyyy-mm-dd).
      const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value(values, 'lockFrom'));
      if (day === null) return { ok: false, field: 'lockFrom' };
      return { ok: true, edit: { kind, place, rule: { ...base, lock: true, from: Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])) } } };
    }
    case 'web.add': {
      const place = value(values, 'place');
      if (!isPlace(place)) return { ok: false, field: 'place' };
      return { ok: true, edit: { kind, place, rule: { id: value(values, 'id'), match: matchOf(values), on: value(values, 'on') !== 'off' } } };
    }
    case 'tunable': {
      const number = numberOf(value(values, 'value'));
      return number === undefined ? { ok: false, field: 'value' } : { ok: true, edit: { kind, name: value(values, 'name') as TunableName, value: number } };
    }
    case 'sampling': {
      const share = numberOf(value(values, 'share'));
      return share === undefined ? { ok: false, field: 'share' } : { ok: true, edit: { kind, event: value(values, 'event'), share } };
    }
  }
}
