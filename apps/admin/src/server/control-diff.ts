/**
 * The draft's diff against the live config (RELAY step 94g3; docs/design/admin-panel.md §9,
 * "Publishing" 1): what Omar reads on his PC before he downloads the draft to sign it.
 *
 * It compares the two configs field by field, not line by line, so a blocklist of thousands of
 * hashes stays one line and a rule moved up the list is not a remove and an add:
 * - a list of rules (objects with a string `id`) is matched by id: each rule added, removed or
 *   changed (its own fields, one line each), then one `order` line when the rules both keep are in
 *   another order (the first rule that matches a TV decides);
 * - a list of strings (the blocklist's hashes, the token keys, a rule's countries) is a set: the
 *   ones added and the ones removed, counted, with the first `DIFF_LIST_MAX` shown;
 * - anything else that differs is one `changed` line with both values, cut at `DIFF_VALUE_MAX`.
 * Key order is not a change. The lines come in the order of the configs' sorted keys.
 */
import type { Draft } from './control-draft';

export type DiffChange = 'added' | 'removed' | 'changed' | 'order';

export interface DiffLine {
  /** Where: `kill[note].mode`, `licence.graceDays`, `blocklist.hashes`. */
  readonly path: string;
  readonly change: DiffChange;
  readonly before?: string;
  readonly after?: string;
  /** For a list of strings: how many were added or removed. */
  readonly count?: number;
}

/** The longest value a line shows. */
export const DIFF_VALUE_MAX = 200;
/** How many of a list's added or removed strings a line shows. */
export const DIFF_LIST_MAX = 10;

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const hasId = (value: unknown): value is Json & { readonly id: string } => isObject(value) && typeof value.id === 'string';

/** JSON with every object's keys sorted, so two values that differ only in key order give one text. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item)).join(',')}]`;
  if (isObject(value)) {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Whether two configs say the same thing (key order aside). */
export function sameConfig(a: Draft, b: Draft): boolean {
  return canonical(a) === canonical(b);
}

function shown(value: unknown): string {
  const text = canonical(value);
  return text.length > DIFF_VALUE_MAX ? `${text.slice(0, DIFF_VALUE_MAX - 1)}…` : text;
}

function listed(items: readonly string[]): string {
  const head = items.slice(0, DIFF_LIST_MAX).join(' ');
  return items.length > DIFF_LIST_MAX ? `${head} …` : head;
}

const at = (path: string, key: string): string => (path === '' ? key : `${path}.${key}`);

function ruleLists(path: string, before: readonly (Json & { readonly id: string })[], after: readonly (Json & { readonly id: string })[], out: DiffLine[]): void {
  const old = new Map(before.map((rule) => [rule.id, rule]));
  const now = new Map(after.map((rule) => [rule.id, rule]));
  for (const rule of after) {
    const was = old.get(rule.id);
    if (was === undefined) out.push({ path: `${path}[${rule.id}]`, change: 'added', after: shown(rule) });
    else walk(`${path}[${rule.id}]`, was, rule, out);
  }
  for (const rule of before) if (!now.has(rule.id)) out.push({ path: `${path}[${rule.id}]`, change: 'removed', before: shown(rule) });
  const kept = (rules: readonly { readonly id: string }[], other: ReadonlyMap<string, unknown>) => rules.filter((rule) => other.has(rule.id)).map((rule) => rule.id);
  const was = kept(before, now);
  const is = kept(after, old);
  if (was.join(' ') !== is.join(' ')) out.push({ path, change: 'order', before: was.join(' '), after: is.join(' ') });
}

function stringSets(path: string, before: readonly string[], after: readonly string[], out: DiffLine[]): void {
  const old = new Set(before);
  const now = new Set(after);
  const added = after.filter((item) => !old.has(item));
  const removed = before.filter((item) => !now.has(item));
  if (added.length > 0) out.push({ path, change: 'added', after: listed(added), count: added.length });
  if (removed.length > 0) out.push({ path, change: 'removed', before: listed(removed), count: removed.length });
  if (added.length === 0 && removed.length === 0) out.push({ path, change: 'order', before: shown(before), after: shown(after) });
}

function walk(path: string, before: unknown, after: unknown, out: DiffLine[]): void {
  if (canonical(before) === canonical(after)) return;
  if (before === undefined) {
    out.push({ path, change: 'added', after: shown(after) });
    return;
  }
  if (after === undefined) {
    out.push({ path, change: 'removed', before: shown(before) });
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.every(hasId) && after.every(hasId)) return ruleLists(path, before, after, out);
    if (before.every(isString) && after.every(isString)) return stringSets(path, before, after, out);
  } else if (isObject(before) && isObject(after)) {
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) walk(at(path, key), before[key], after[key], out);
    return;
  }
  out.push({ path, change: 'changed', before: shown(before), after: shown(after) });
}

/** What the draft changes from the live config, one line per change; empty when they say the same. */
export function configDiff(live: Draft, draft: Draft): DiffLine[] {
  const out: DiffLine[] = [];
  walk('', live, draft, out);
  return out;
}
