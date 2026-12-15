import type { XtreamAccount } from '@lablo/core';
import { normalizeXtreamBase } from '@lablo/core';
import type { FileFeed } from '@lablo/data/client';

/**
 * The "add a source" form (RELAY step 13a): its fields per source type and the checks that run
 * on the TV before anything is fetched. What the provider says about the login is step 13b's.
 */

export type SourceType = 'xtream' | 'm3u';

export type FieldId = 'server' | 'username' | 'password' | 'playlist' | 'epg' | 'name';

export interface FieldSpec {
  readonly id: FieldId;
  /** `url` gets the TV keyboard's URL layout; `password` hides what is typed. */
  readonly kind: 'text' | 'url' | 'password';
  readonly required: boolean;
}

/** The fields in screen order. The guide link and the name are optional on both. */
export const FORM_FIELDS: Readonly<Record<SourceType, readonly FieldSpec[]>> = {
  xtream: [
    { id: 'server', kind: 'url', required: true },
    { id: 'username', kind: 'text', required: true },
    { id: 'password', kind: 'password', required: true },
    { id: 'epg', kind: 'url', required: false },
    { id: 'name', kind: 'text', required: false },
  ],
  m3u: [
    { id: 'playlist', kind: 'url', required: true },
    { id: 'epg', kind: 'url', required: false },
    { id: 'name', kind: 'text', required: false },
  ],
};

/**
 * Onboarding's shorter form (step 96f2, S3): a login is the server, the username and the password,
 * since an Xtream panel brings its own guide (`packages/data/src/epg-sources.ts`) and the name is
 * the host. Another guide goes in Settings › Guide sources; Settings' Add form keeps `FORM_FIELDS`.
 */
export const FIRST_START_FIELDS: Readonly<Record<SourceType, readonly FieldSpec[]>> = {
  xtream: FORM_FIELDS.xtream.filter((field) => field.id !== 'epg' && field.id !== 'name'),
  m3u: FORM_FIELDS.m3u,
};

/**
 * The server field's example (step 96f1, S2: `field.serverHint`'s `{example}`, an argument so the
 * Arabic isolates it). `example.com` is reserved (RFC 2606) and names no provider.
 */
export const SERVER_EXAMPLE = 'tv.example.com:8080';

/** Why a field is refused: empty, not an http(s) address, or a link with spaces in it. */
export type FieldProblem = 'required' | 'url' | 'spaces';

export type FormValues = Partial<Record<FieldId, string>>;
export type FormProblems = Partial<Record<FieldId, FieldProblem>>;

/**
 * A source as the form gives it; step 13b loads it through the data engine. The phone's M3U file
 * (step 31d2b1) comes only from the pairing screen: `file()` fetches its frames in the pair worker,
 * once, resolving the feed for the refresh or rejecting with a `LoadError`.
 */
export type SourceDraft =
  | { readonly type: 'xtream'; readonly name: string; readonly named?: boolean; readonly account: XtreamAccount; readonly epgUrls: readonly string[] }
  | { readonly type: 'm3u'; readonly name: string; readonly named?: boolean; readonly url: string; readonly epgUrls: readonly string[] }
  | { readonly type: 'm3u-file'; readonly name: string; readonly named?: boolean; readonly epgUrls: readonly string[]; readonly file: () => Promise<FileFeed> };

/**
 * The draft's name was typed or sent (S8, step 96g2). `false`: none was, so `name` is the server's
 * host (or `pair.fileName`) and the load's titles say "your source"; absent (a stored source's
 * draft) counts as named.
 */
export function isNamed(draft: Pick<SourceDraft, 'named'>): boolean {
  return draft.named !== false;
}

/** A source the form itself gives: a login or a link. */
export type FormDraft = Exclude<SourceDraft, { type: 'm3u-file' }>;

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const HTTP = /^https?$/i;
const WHITESPACE = /\s/;
/** `host[:port]` with no login in it. */
const AUTHORITY = /^[^:/@?#]+(?::\d{1,5})?$/;

/**
 * A link from what was typed on a remote: trimmed, `http://` added when no scheme was given
 * (TV keyboards make `://` slow to type). `null` when it has spaces, another scheme, no host,
 * or a login in the address.
 */
export function normalizeLink(input: string): string | null {
  let text = input.trim();
  if (text === '' || WHITESPACE.test(text)) return null;
  const scheme = SCHEME.exec(text);
  if (scheme === null) text = `http://${text}`;
  else if (!HTTP.test(scheme[1] ?? '')) return null;
  const start = text.indexOf('://') + 3;
  let end = text.length;
  for (const mark of ['/', '?', '#']) {
    const at = text.indexOf(mark, start);
    if (at !== -1 && at < end) end = at;
  }
  const authority = text.slice(start, end);
  if (!AUTHORITY.test(authority)) return null;
  return `${text.slice(0, start).toLowerCase()}${authority.toLowerCase()}${text.slice(end)}`;
}

/** The host of a link `normalizeLink` or `normalizeXtreamBase` gave, for a default name. */
export function linkHost(link: string): string {
  const start = link.indexOf('://') + 3;
  let end = link.length;
  for (const mark of [':', '/', '?', '#']) {
    const at = link.indexOf(mark, start);
    if (at !== -1 && at < end) end = at;
  }
  return link.slice(start, end);
}

function linkProblem(text: string, normalized: string | null): FieldProblem | null {
  if (normalized !== null) return null;
  return WHITESPACE.test(text.trim()) ? 'spaces' : 'url';
}

export interface CheckedForm {
  /** Each refused field's problem; empty when the form is fine. */
  readonly problems: FormProblems;
  /** The source, when nothing was refused. */
  readonly draft: FormDraft | null;
}

/**
 * Checks the form: required fields filled, links that are http(s) addresses. Usernames and
 * passwords are trimmed: TV keyboards can add a space after a word, and providers' logins have
 * none at the ends. A missing name becomes the server's host. `fields` is the form's list
 * (`FIRST_START_FIELDS` at first start): a field it doesn't show counts as empty.
 */
export function checkForm(type: SourceType, values: FormValues, fields: readonly FieldSpec[] = FORM_FIELDS[type]): CheckedForm {
  const problems: FormProblems = {};
  const shown = (id: FieldId): boolean => fields.some((field) => field.id === id);
  const text = (id: FieldId): string => (shown(id) ? (values[id] ?? '') : '').trim();
  for (const field of fields) {
    if (field.required && text(field.id) === '') problems[field.id] = 'required';
  }

  const link = (id: FieldId, normalize: (input: string) => string | null): string | null => {
    if (text(id) === '' || problems[id] !== undefined) return null;
    const normalized = normalize(text(id));
    const problem = linkProblem(text(id), normalized);
    if (problem !== null) problems[id] = problem;
    return normalized;
  };
  const epgUrl = link('epg', normalizeLink);
  // The form has one guide field; a source from the phone may bring up to four (step 31c2a).
  const epgUrls = epgUrl === null ? [] : [epgUrl];

  if (type === 'xtream') {
    const base = link('server', normalizeXtreamBase);
    if (base === null || Object.keys(problems).length > 0) return { problems, draft: null };
    const account: XtreamAccount = { base, username: text('username'), password: text('password') };
    return { problems, draft: { type, name: text('name') || linkHost(base), named: text('name') !== '', account, epgUrls } };
  }
  const url = link('playlist', normalizeLink);
  if (url === null || Object.keys(problems).length > 0) return { problems, draft: null };
  return { problems, draft: { type, name: text('name') || linkHost(url), named: text('name') !== '', url, epgUrls } };
}

/** The first refused field in screen order (`fields`, as `checkForm` had them), or -1. */
export function firstProblem(type: SourceType, problems: FormProblems, fields: readonly FieldSpec[] = FORM_FIELDS[type]): number {
  for (let i = 0; i < fields.length; i++) {
    if (problems[fields[i]!.id] !== undefined) return i;
  }
  return -1;
}
