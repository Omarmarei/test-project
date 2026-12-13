/**
 * The takedown register (RELAY step 94g4; docs/design/admin-panel.md §9): each takedown notice Omar
 * gets, with the host it names, who sent it, their reference, the day it is dated, what was done
 * and the rule that did it. It is an operator record in the main database's `Takedown`, written as
 * `lablo_admin` (migration `20261219100000_takedown`) and read only by the panel.
 *
 * What was done is `blocklist` (the host, or a parent of it, is blocked), `kill` (a kill rule, named
 * by its id) or `none`. A `blocklist` or `kill` entry is recorded only once its rule exists in the
 * draft or the live config (the "linked rule"), so the register never claims an action the config
 * doesn't take; the page then says whether the rule is live, still in the draft only, or gone.
 *
 * A record is a write: a fresh step-up, audited `takedown.add` with the entry's id, action and rule
 * id, never its host or its sender (the audit keeps ids and hashes only).
 */
import { randomBytes } from 'node:crypto';
import { blocklistCandidates, blocklistHash, blocklistHost } from '@lablo/crypto';
import type { MainDb } from '@lablo/web/admin';
import { panelLiveConfig } from '@lablo/web/admin';
import { audited } from './audit';
import { currentDraft } from './control';
import type { AdminDb } from './db';

/** What was done about a notice (CHECK `Takedown_action`). */
export const TAKEDOWN_ACTIONS = ['blocklist', 'kill', 'none'] as const;
export type TakedownAction = (typeof TAKEDOWN_ACTIONS)[number];

/** The longest requester or reference (CHECKs `Takedown_requester`, `Takedown_reference`). */
export const TAKEDOWN_TEXT_MAX = 200;
/** A takedown's id: `t` and 32 lowercase hex characters (CHECK `Takedown_id`). */
export const TAKEDOWN_ID = /^t[0-9a-f]{32}$/;
/** A kill rule's id, the config's `ruleId` form (CHECK `Takedown_rule`). */
const RULE_ID = /^[a-z0-9-]{1,40}$/;
const DAY_TEXT = /^(\d{4})-(\d{2})-(\d{2})$/;
/** The first day a notice may be dated (CHECK `Takedown_day`). */
const FIRST_DAY = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;
/** Whether `text` holds a control character, which no requester or reference does (the CHECKs' `[[:cntrl:]]`). */
function hasControl(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}
/** The register's rows the page shows, newest first. */
export const TAKEDOWN_ROWS = 200;

/** The form's fields, which a refusal names. */
export type TakedownField = 'host' | 'requester' | 'reference' | 'receivedOn' | 'action' | 'ruleId';

/** A notice as the form sends it, checked: the host as `blocklistHost` writes it, the day at 00:00 UTC. */
export interface TakedownEntry {
  readonly host: string;
  readonly requester: string;
  readonly reference: string;
  readonly receivedOn: number;
  readonly action: TakedownAction;
  readonly ruleId: string | null;
}

/** A requester or a reference: trimmed, 1 to `TAKEDOWN_TEXT_MAX` characters, no control character. */
function textOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text === '' || text.length > TAKEDOWN_TEXT_MAX || hasControl(text) ? null : text;
}

/** A `YYYY-MM-DD` day that exists, from 2026 to tomorrow (UTC: the notice's own time zone may be ahead), at 00:00 UTC. */
export function dayOf(value: unknown, now: number): number | null {
  if (typeof value !== 'string') return null;
  const parts = DAY_TEXT.exec(value);
  if (parts === null) return null;
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const at = Date.UTC(year, month - 1, day);
  const back = new Date(at);
  if (back.getUTCFullYear() !== year || back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day) return null;
  return at < FIRST_DAY || at > now + DAY_MS ? null : at;
}

/** The form's input checked, or the first field it refuses (`input` itself: null). */
export function takedownOf(input: unknown, now: number): TakedownEntry | { readonly field: TakedownField } | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const form = input as Readonly<Record<string, unknown>>;
  const host = typeof form.host === 'string' ? blocklistHost(form.host.trim()) : null;
  if (host === null) return { field: 'host' };
  const requester = textOf(form.requester);
  if (requester === null) return { field: 'requester' };
  const reference = textOf(form.reference);
  if (reference === null) return { field: 'reference' };
  const receivedOn = dayOf(form.receivedOn, now);
  if (receivedOn === null) return { field: 'receivedOn' };
  const action = TAKEDOWN_ACTIONS.find((one) => one === form.action);
  if (action === undefined) return { field: 'action' };
  const ruleText = typeof form.ruleId === 'string' ? form.ruleId.trim() : form.ruleId;
  if (action === 'kill') {
    if (typeof ruleText !== 'string' || !RULE_ID.test(ruleText)) return { field: 'ruleId' };
    return { host, requester, reference, receivedOn, action, ruleId: ruleText };
  }
  // Only a kill names a rule: a blocklist entry's rule is the host itself.
  if (ruleText !== undefined && ruleText !== null && ruleText !== '') return { field: 'ruleId' };
  return { host, requester, reference, receivedOn, action, ruleId: null };
}

/** The part of a config (the live doc or a draft) that a takedown's rule lives in. */
interface Rules {
  readonly blocklist: { readonly salt: string; readonly hashes: readonly string[] };
  readonly kill: ReadonlyArray<{ readonly id: string }>;
}

/** Whether `rules` take the action: the host or a parent of it blocked, or the kill rule present. `none` takes nothing. */
export function rulesHold(rules: Rules, entry: Pick<TakedownEntry, 'host' | 'action' | 'ruleId'>): boolean {
  if (entry.action === 'kill') return rules.kill.some((rule) => rule.id === entry.ruleId);
  if (entry.action !== 'blocklist') return false;
  const hashes = new Set(rules.blocklist.hashes);
  return blocklistCandidates(entry.host).some((host) => hashes.has(blocklistHash(rules.blocklist.salt, host)));
}

/** Where a row's rule is now: in the live config, only in the draft, or in neither; null for `none`. */
export type RuleState = 'live' | 'draft' | 'gone' | null;

export function ruleState(entry: Pick<TakedownEntry, 'host' | 'action' | 'ruleId'>, live: Rules, draft: Rules | null): RuleState {
  if (entry.action === 'none') return null;
  if (rulesHold(live, entry)) return 'live';
  return draft !== null && rulesHold(draft, entry) ? 'draft' : 'gone';
}

/** The configs a takedown's rule is looked for in: the live one the panel reads, and the draft when it reads. */
async function configRules(admin: AdminDb, main: MainDb, production: boolean): Promise<{ readonly live: Rules; readonly draft: Rules | null }> {
  const [live, draft] = await Promise.all([panelLiveConfig(main, production), currentDraft(admin)]);
  return { live: live.doc, draft: draft?.draft ?? null };
}

export type TakedownAnswer =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly reason: 'bad-input' }
  | { readonly ok: false; readonly reason: 'field'; readonly field: TakedownField }
  | { readonly ok: false; readonly reason: 'not-linked' };

type Deps = { readonly db: AdminDb; readonly now: () => number };

/**
 * Records a notice: the form checked (a field it refuses is named, with no audit), then, audited, its
 * rule looked for in the draft and the live config (`not-linked` when neither holds it) and one
 * INSERT as `lablo_admin`.
 */
export async function addTakedown(deps: Deps, session: { readonly tokenHash: string }, main: MainDb, production: boolean, input: unknown): Promise<TakedownAnswer> {
  const entry = takedownOf(input, deps.now());
  if (entry === null) return { ok: false, reason: 'bad-input' };
  if ('field' in entry) return { ok: false, reason: 'field', field: entry.field };
  const id = `t${randomBytes(16).toString('hex')}`;
  const said = { action: entry.action, ruleId: entry.ruleId, receivedOn: new Date(entry.receivedOn).toISOString().slice(0, 10) };
  return audited<TakedownAnswer>(deps.db, { action: 'takedown.add', target: id, before: said, sessionHash: session.tokenHash }, deps.now, async () => {
    const { live, draft } = await configRules(deps.db, main, production);
    if (entry.action !== 'none' && ruleState(entry, live, draft) === 'gone') return { outcome: 'refused', after: { reason: 'not-linked' }, value: { ok: false, reason: 'not-linked' } };
    await main.takedown.createMany({ data: [{ id, ...entry, receivedOn: new Date(entry.receivedOn), createdAt: new Date(deps.now()) }] });
    return { outcome: 'ok', after: said, value: { ok: true, id } };
  });
}

/** A row of the register as the page shows it, with where its rule is now. */
export interface TakedownRow {
  readonly id: string;
  readonly host: string;
  readonly requester: string;
  readonly reference: string;
  /** `YYYY-MM-DD`. */
  readonly receivedOn: string;
  readonly action: TakedownAction;
  readonly ruleId: string | null;
  readonly createdAt: Date;
  readonly state: RuleState;
}

/** The newest `TAKEDOWN_ROWS` notices, by their day then when they were recorded, and how many there are. */
export async function takedownView(admin: AdminDb, main: MainDb, production: boolean): Promise<{ readonly rows: readonly TakedownRow[]; readonly total: number }> {
  const [found, total, { live, draft }] = await Promise.all([
    main.takedown.findMany({ orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }], take: TAKEDOWN_ROWS }),
    main.takedown.count(),
    configRules(admin, main, production),
  ]);
  const rows = found.map((row): TakedownRow => {
    const action = TAKEDOWN_ACTIONS.find((one) => one === row.action) ?? 'none';
    const entry = { host: row.host, action, ruleId: row.ruleId };
    return { id: row.id, host: row.host, requester: row.requester, reference: row.reference, receivedOn: row.receivedOn.toISOString().slice(0, 10), action, ruleId: row.ruleId, createdAt: row.createdAt, state: ruleState(entry, live, draft) };
  });
  return { rows, total };
}
