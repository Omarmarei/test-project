/**
 * The takedown register (RELAY step 94g4; docs/design/admin-panel.md §9; legal Task 13): each notice
 * the owner gets, with what it is about (a host, a Lablo code or a seller), where it came from (a
 * notice, an official order or our own finding, with its facts), who sent it, their reference, the
 * day it is dated, the hour it came, and what was done. It is an operator record in the main
 * database's `Takedown`, written as `lablo_admin` and read only by the panel.
 *
 * What was done is `blocklist` (the host, or a parent of it, is blocked), `kill` (a kill rule, named
 * by its id), `none` (with the reason, which goes to the sender) or `pending` (not decided yet). A
 * `blocklist` or `kill` entry is recorded only once its rule exists in the draft or the live config
 * (the "linked rule"), so the register never claims an action the config doesn't take; the page
 * then says whether the rule is live, still in the draft only, or gone.
 *
 * The register is only ever added to: what happens later is a `TakedownEvent` of its own: the hour
 * the notice came (`received`), the decision with who made it (`decided`), the hour its block took
 * effect (`live`), an objection passed on (`objection`), a lifted block with its reason (`removed`).
 * The terms' clock (article 11.4): a decision normally within 48 hours of the notice, weekends
 * counted; the page shows the hours left and turns red at 24. An objection's block is lifted 10
 * Working Days (Sunday to Thursday) after it was passed on (11.8 (a)); never offered for an address
 * marked as known to infringe.
 *
 * A record is a write: a fresh step-up, audited `takedown.add` or `takedown.event` with the entry's
 * id, action and rule id, never its host, its sender or a reason (the audit keeps ids and hashes only).
 */
import { randomBytes } from 'node:crypto';
import { blocklistCandidates, blocklistHash, blocklistHost } from '@lablo/crypto';
import type { MainDb } from '@lablo/web/admin';
import { cairoTime, panelLiveConfig } from '@lablo/web/admin';
import { audited } from './audit';
import { DESK_KEY } from './desk';
import { currentDraft } from './control';
import type { AdminDb } from './db';

/** What was done about a notice (CHECK `Takedown_action`); `pending` waits for a `decided` event. */
export const TAKEDOWN_ACTIONS = ['blocklist', 'kill', 'none', 'pending'] as const;
export type TakedownAction = (typeof TAKEDOWN_ACTIONS)[number];
/** What a decision can be (CHECK `TakedownEvent_action`). */
export type DecidedAction = Exclude<TakedownAction, 'pending'>;
/** What a notice is about (CHECK `Takedown_about`). */
export const TAKEDOWN_ABOUT = ['host', 'code', 'seller'] as const;
export type TakedownAbout = (typeof TAKEDOWN_ABOUT)[number];
/** Where it came from (CHECK `Takedown_source`). */
export const TAKEDOWN_SOURCES = ['notice', 'order', 'finding'] as const;
export type TakedownSource = (typeof TAKEDOWN_SOURCES)[number];
/** The events the panel adds after the record (CHECK `TakedownEvent_kind` also has `received`). */
export const TAKEDOWN_LATER = ['decided', 'live', 'objection', 'removed'] as const;
export type TakedownLater = (typeof TAKEDOWN_LATER)[number];
export type TakedownEventKind = 'received' | TakedownLater;

/** The longest requester, reference or named code or seller (CHECKs `Takedown_requester`, `Takedown_reference`, `Takedown_named`). */
export const TAKEDOWN_TEXT_MAX = 200;
/** The longest facts of a finding (CHECK `Takedown_facts`). */
export const TAKEDOWN_FACTS_MAX = 1000;
/** The longest "by" (CHECK `TakedownEvent_by`). */
export const TAKEDOWN_BY_MAX = 80;
/** The longest reason (CHECK `TakedownEvent_reason`). */
export const TAKEDOWN_REASON_MAX = 500;
/** A takedown's id: `t` and 32 lowercase hex characters (CHECK `Takedown_id`). */
export const TAKEDOWN_ID = /^t[0-9a-f]{32}$/;
/** The terms' clock (article 11.4): a decision normally within 48 hours, weekends counted. */
export const DECIDE_HOURS = 48;
/** The page turns a notice red when this many hours or fewer are left. */
export const RED_HOURS = 24;
/** An objection's block is lifted this many Working Days after it was passed on (11.8 (a)). */
export const OBJECTION_WORKING_DAYS = 10;
/** A kill rule's id, the config's `ruleId` form (CHECK `Takedown_rule`). */
const RULE_ID = /^[a-z0-9-]{1,40}$/;
const DAY_TEXT = /^(\d{4})-(\d{2})-(\d{2})$/;
/** The first day a notice may be dated (CHECK `Takedown_day`). */
const FIRST_DAY = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** How far ahead of the server's clock a typed hour may be (a clock a little fast). */
const AHEAD_MS = 10 * 60_000;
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
export type TakedownField = 'about' | 'host' | 'named' | 'source' | 'facts' | 'requester' | 'reference' | 'receivedOn' | 'receivedAt' | 'action' | 'ruleId' | 'by' | 'reason';

/** A notice as the form sends it, checked: the host as `blocklistHost` writes it, the day at 00:00 UTC. */
export interface TakedownEntry {
  readonly about: TakedownAbout;
  readonly host: string | null;
  readonly named: string | null;
  readonly source: TakedownSource;
  readonly facts: string | null;
  readonly known: boolean;
  readonly requester: string;
  readonly reference: string;
  readonly receivedOn: number;
  /** The hour the notice reached us. */
  readonly receivedAt: number;
  readonly action: TakedownAction;
  readonly ruleId: string | null;
  /** Who recorded it (and decided, for an action other than `pending`). */
  readonly by: string;
  /** Why, for `none` (required) or any decision (optional). */
  readonly reason: string | null;
}

/** Trimmed, 1 to `max` characters, no control character (`lines` lets a reason or facts keep line breaks). */
function textOf(value: unknown, max = TAKEDOWN_TEXT_MAX, lines = false): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const plain = lines ? text.replace(/\r?\n/g, ' ') : text;
  return text === '' || text.length > max || hasControl(plain) ? null : text;
}

/** An empty field (none) or a text as `textOf` checks it (`undefined`: refused). */
function optionalText(value: unknown, max: number, lines = false): string | null | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return null;
  return textOf(value, max, lines) ?? undefined;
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

/** A `datetime-local` Cairo time from 2026 up to now (a notice can't come later than it is recorded). */
export function hourOf(value: unknown, now: number): number | null {
  if (typeof value !== 'string') return null;
  const at = cairoTime(value);
  return at === null || at < FIRST_DAY || at > now + AHEAD_MS ? null : at;
}

/** A decision's action and rule: a kill names its rule, nothing else does, and a host-less notice blocks nothing. */
function decisionOf(form: Readonly<Record<string, unknown>>, host: string | null, actions: readonly string[]): { readonly action: TakedownAction; readonly ruleId: string | null } | { readonly field: TakedownField } {
  const action = TAKEDOWN_ACTIONS.find((one) => one === form.action && actions.includes(one));
  if (action === undefined || (host === null && (action === 'blocklist' || action === 'kill'))) return { field: 'action' };
  const ruleText = typeof form.ruleId === 'string' ? form.ruleId.trim() : form.ruleId;
  if (action === 'kill') return typeof ruleText === 'string' && RULE_ID.test(ruleText) ? { action, ruleId: ruleText } : { field: 'ruleId' };
  // Only a kill names a rule: a blocklist entry's rule is the host itself.
  if (ruleText !== undefined && ruleText !== null && ruleText !== '') return { field: 'ruleId' };
  return { action, ruleId: null };
}

/** The form's input checked, or the first field it refuses (`input` itself: null). */
export function takedownOf(input: unknown, now: number): TakedownEntry | { readonly field: TakedownField } | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const form = input as Readonly<Record<string, unknown>>;
  const about = form.about === undefined ? 'host' : TAKEDOWN_ABOUT.find((one) => one === form.about);
  if (about === undefined) return { field: 'about' };
  const hostText = typeof form.host === 'string' ? form.host.trim() : form.host;
  const host = typeof hostText === 'string' && hostText !== '' ? blocklistHost(hostText) : about === 'host' ? null : hostText === undefined || hostText === null || hostText === '' ? null : undefined;
  if (host === undefined || (about === 'host' && host === null) || (host === null && typeof hostText === 'string' && hostText !== '')) return { field: 'host' };
  // A code's notice names its household by ID, as the desk shows it: a Lablo code itself is never stored.
  const named = about === 'host' ? (optionalText(form.named, TAKEDOWN_TEXT_MAX) === null ? null : undefined) : textOf(form.named);
  if (named === undefined || (about !== 'host' && named === null) || (about === 'code' && !DESK_KEY.test(named ?? ''))) return { field: 'named' };
  const source = form.source === undefined ? 'notice' : TAKEDOWN_SOURCES.find((one) => one === form.source);
  if (source === undefined) return { field: 'source' };
  const facts = optionalText(form.facts, TAKEDOWN_FACTS_MAX, true);
  if (facts === undefined || (source === 'finding' && facts === null)) return { field: 'facts' };
  const requester = textOf(form.requester);
  if (requester === null) return { field: 'requester' };
  const reference = textOf(form.reference);
  if (reference === null) return { field: 'reference' };
  const receivedOn = dayOf(form.receivedOn, now);
  if (receivedOn === null) return { field: 'receivedOn' };
  const receivedAt = hourOf(form.receivedAt, now);
  if (receivedAt === null) return { field: 'receivedAt' };
  const decision = decisionOf(form, host, TAKEDOWN_ACTIONS);
  if ('field' in decision) return decision;
  const by = textOf(form.by, TAKEDOWN_BY_MAX);
  if (by === null) return { field: 'by' };
  const reason = optionalText(form.reason, TAKEDOWN_REASON_MAX, true);
  if (reason === undefined || (decision.action === 'none' && reason === null)) return { field: 'reason' };
  const known = form.known === true || form.known === 'on' || form.known === 'true';
  return { about, host, named, source, facts, known, requester, reference, receivedOn, receivedAt, action: decision.action, ruleId: decision.ruleId, by, reason };
}

/** The part of a config (the live doc or a draft) that a takedown's rule lives in. */
interface Rules {
  readonly blocklist: { readonly salt: string; readonly hashes: readonly string[] };
  readonly kill: ReadonlyArray<{ readonly id: string }>;
}

/** Whether `rules` take the action: the host or a parent of it blocked, or the kill rule present. `none` and `pending` take nothing. */
export function rulesHold(rules: Rules, entry: { readonly host: string | null; readonly action: TakedownAction; readonly ruleId: string | null }): boolean {
  if (entry.action === 'kill') return rules.kill.some((rule) => rule.id === entry.ruleId);
  if (entry.action !== 'blocklist' || entry.host === null) return false;
  const hashes = new Set(rules.blocklist.hashes);
  return blocklistCandidates(entry.host).some((host) => hashes.has(blocklistHash(rules.blocklist.salt, host)));
}

/** Where a row's rule is now: in the live config, only in the draft, or in neither; null for `none` and `pending`. */
export type RuleState = 'live' | 'draft' | 'gone' | null;

export function ruleState(entry: { readonly host: string | null; readonly action: TakedownAction; readonly ruleId: string | null }, live: Rules, draft: Rules | null): RuleState {
  if (entry.action === 'none' || entry.action === 'pending') return null;
  if (rulesHold(live, entry)) return 'live';
  return draft !== null && rulesHold(draft, entry) ? 'draft' : 'gone';
}

/** The hours left of the 48 at `now` for a notice that came at `receivedAt` (weekends counted; below 0 once late), rounded down. */
export function hoursLeft(receivedAt: number, now: number): number {
  return Math.floor((receivedAt + DECIDE_HOURS * HOUR_MS - now) / HOUR_MS);
}

const CAIRO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * The Cairo day `days` Working Days after the Cairo day of `at` (Sunday to Thursday, the terms'
 * definition), as `YYYY-MM-DD`. Egypt's public holidays aren't known here: the page says to move the
 * date for one.
 */
export function workingDaysOn(at: number, days: number): string {
  const [year, month, day] = CAIRO_DAY.format(new Date(at)).split('-').map(Number) as [number, number, number];
  let cursor = Date.UTC(year, month - 1, day);
  for (let left = days; left > 0; ) {
    cursor += DAY_MS;
    const weekday = new Date(cursor).getUTCDay();
    if (weekday !== 5 && weekday !== 6) left -= 1;
  }
  return new Date(cursor).toISOString().slice(0, 10);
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
  | { readonly ok: false; readonly reason: 'not-linked' }
  | { readonly ok: false; readonly reason: 'not-found' }
  /** The event doesn't fit the notice now: decided twice, live or lifted without a block, lifted twice, or a lift of a known address. */
  | { readonly ok: false; readonly reason: 'not-now' };

type Deps = { readonly db: AdminDb; readonly now: () => number };

const newId = (prefix: 't' | 'e'): string => `${prefix}${randomBytes(16).toString('hex')}`;

/**
 * Records a notice: the form checked (a field it refuses is named, with no audit), then, audited, its
 * rule looked for in the draft and the live config (`not-linked` when neither holds it) and, in one
 * transaction as `lablo_admin`, the notice, its `received` event and, unless it is `pending`, its
 * `decided` event.
 */
export async function addTakedown(deps: Deps, session: { readonly tokenHash: string }, main: MainDb, production: boolean, input: unknown): Promise<TakedownAnswer> {
  const entry = takedownOf(input, deps.now());
  if (entry === null) return { ok: false, reason: 'bad-input' };
  if ('field' in entry) return { ok: false, reason: 'field', field: entry.field };
  const id = newId('t');
  const said = { action: entry.action, ruleId: entry.ruleId, about: entry.about, source: entry.source, receivedOn: new Date(entry.receivedOn).toISOString().slice(0, 10) };
  return audited<TakedownAnswer>(deps.db, { action: 'takedown.add', target: id, before: said, sessionHash: session.tokenHash }, deps.now, async () => {
    const { live, draft } = await configRules(deps.db, main, production);
    if ((entry.action === 'blocklist' || entry.action === 'kill') && ruleState(entry, live, draft) === 'gone') return { outcome: 'refused', after: { reason: 'not-linked' }, value: { ok: false, reason: 'not-linked' } };
    const now = new Date(deps.now());
    const { about, host, named, source, facts, known, requester, reference, action, ruleId, by, reason } = entry;
    await main.$transaction(async (tx) => {
      await tx.takedown.createMany({ data: [{ id, about, host, named, source, facts, known, requester, reference, receivedOn: new Date(entry.receivedOn), action, ruleId, createdAt: now }] });
      const events: Array<{ id: string; takedownId: string; kind: TakedownEventKind; at: Date; by: string; reason: string | null; action: string | null; ruleId: string | null; createdAt: Date }> = [
        { id: newId('e'), takedownId: id, kind: 'received', at: new Date(entry.receivedAt), by, reason: null, action: null, ruleId: null, createdAt: now },
      ];
      if (action !== 'pending') events.push({ id: newId('e'), takedownId: id, kind: 'decided', at: now, by, reason, action, ruleId, createdAt: now });
      await tx.takedownEvent.createMany({ data: events });
    });
    return { outcome: 'ok', after: said, value: { ok: true, id } };
  });
}

/** A notice's events, as the page and the checks read them. */
export interface TakedownEventRow {
  readonly kind: TakedownEventKind;
  readonly at: Date;
  readonly by: string;
  readonly reason: string | null;
  readonly action: DecidedAction | null;
  readonly ruleId: string | null;
}

/** What a notice is now, from its row and its events: the latest decision wins over the row's `pending`. */
export interface TakedownNow {
  readonly action: TakedownAction;
  readonly ruleId: string | null;
  readonly receivedAt: Date | null;
  readonly decidedAt: Date | null;
  readonly liveAt: Date | null;
  readonly objectionAt: Date | null;
  readonly removedAt: Date | null;
}

export function takedownNow(row: { readonly action: string; readonly ruleId: string | null }, events: readonly TakedownEventRow[]): TakedownNow {
  const last = (kind: TakedownEventKind): TakedownEventRow | undefined => events.filter((event) => event.kind === kind).sort((a, b) => b.at.getTime() - a.at.getTime())[0];
  const decided = last('decided');
  const action = decided?.action ?? TAKEDOWN_ACTIONS.find((one) => one === row.action) ?? 'none';
  return {
    action,
    ruleId: decided === undefined ? row.ruleId : decided.ruleId,
    receivedAt: last('received')?.at ?? null,
    decidedAt: decided?.at ?? null,
    liveAt: last('live')?.at ?? null,
    objectionAt: last('objection')?.at ?? null,
    removedAt: last('removed')?.at ?? null,
  };
}

/** Whether `kind` may be added now: a decision only to a pending notice; live, an objection and a lift only to a block not lifted; no live twice; no lift of a known address. */
export function eventAllowed(kind: TakedownLater, now: TakedownNow, known: boolean): boolean {
  if (kind === 'decided') return now.action === 'pending';
  const blocks = (now.action === 'blocklist' || now.action === 'kill') && now.removedAt === null;
  if (kind === 'live') return blocks && now.liveAt === null;
  if (kind === 'removed') return blocks && !known;
  return blocks;
}

/** A later event as the row's form sends it, checked. */
export interface TakedownLaterEntry {
  readonly takedownId: string;
  readonly kind: TakedownLater;
  readonly by: string;
  readonly reason: string | null;
  readonly action: DecidedAction | null;
  readonly ruleId: string | null;
}

export function takedownLaterOf(input: unknown): TakedownLaterEntry | { readonly field: TakedownField } | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const form = input as Readonly<Record<string, unknown>>;
  const kind = TAKEDOWN_LATER.find((one) => one === form.kind);
  if (typeof form.takedownId !== 'string' || !TAKEDOWN_ID.test(form.takedownId) || kind === undefined) return null;
  const by = textOf(form.by, TAKEDOWN_BY_MAX);
  if (by === null) return { field: 'by' };
  const reason = optionalText(form.reason, TAKEDOWN_REASON_MAX, true);
  if (reason === undefined) return { field: 'reason' };
  if (kind !== 'decided') {
    if ((kind === 'objection' || kind === 'removed') && reason === null) return { field: 'reason' };
    return { takedownId: form.takedownId, kind, by, reason, action: null, ruleId: null };
  }
  // The host is checked against the row: here only the form's shape.
  const decision = decisionOf(form, 'host', ['blocklist', 'kill', 'none']);
  if ('field' in decision) return decision;
  if (decision.action === 'none' && reason === null) return { field: 'reason' };
  return { takedownId: form.takedownId, kind, by, reason, action: decision.action as DecidedAction, ruleId: decision.ruleId };
}

/**
 * Adds what happened later to a notice: the form checked, then, audited, the notice read with its
 * events, the event checked against it (`eventAllowed`; a decision to block also needs its rule in
 * the draft or the live config) and one INSERT as `lablo_admin`, at the server's time.
 */
export async function addTakedownEvent(deps: Deps, session: { readonly tokenHash: string }, main: MainDb, production: boolean, input: unknown): Promise<TakedownAnswer> {
  const entry = takedownLaterOf(input);
  if (entry === null) return { ok: false, reason: 'bad-input' };
  if ('field' in entry) return { ok: false, reason: 'field', field: entry.field };
  const id = newId('e');
  const said = { takedownId: entry.takedownId, kind: entry.kind, action: entry.action, ruleId: entry.ruleId };
  return audited<TakedownAnswer>(deps.db, { action: 'takedown.event', target: id, before: said, sessionHash: session.tokenHash }, deps.now, async () => {
    const row = await main.takedown.findUnique({ where: { id: entry.takedownId }, include: { events: true } });
    if (row === null) return { outcome: 'refused', after: { reason: 'not-found' }, value: { ok: false, reason: 'not-found' } };
    const now = takedownNow(row, row.events.map(eventRowOf));
    if (!eventAllowed(entry.kind, now, row.known) || (row.host === null && (entry.action === 'blocklist' || entry.action === 'kill'))) return { outcome: 'refused', after: { reason: 'not-now' }, value: { ok: false, reason: 'not-now' } };
    if (entry.action === 'blocklist' || entry.action === 'kill') {
      const { live, draft } = await configRules(deps.db, main, production);
      if (ruleState({ host: row.host, action: entry.action, ruleId: entry.ruleId }, live, draft) === 'gone') return { outcome: 'refused', after: { reason: 'not-linked' }, value: { ok: false, reason: 'not-linked' } };
    }
    const at = new Date(deps.now());
    await main.takedownEvent.createMany({ data: [{ id, takedownId: row.id, kind: entry.kind, at, by: entry.by, reason: entry.reason, action: entry.action, ruleId: entry.ruleId, createdAt: at }] });
    return { outcome: 'ok', after: said, value: { ok: true, id } };
  });
}

function eventRowOf(event: { readonly kind: string; readonly at: Date; readonly by: string; readonly reason: string | null; readonly action: string | null; readonly ruleId: string | null }): TakedownEventRow {
  const kind = (['received', ...TAKEDOWN_LATER] as const).find((one) => one === event.kind) ?? 'received';
  const action = (['blocklist', 'kill', 'none'] as const).find((one) => one === event.action) ?? null;
  return { kind, at: event.at, by: event.by, reason: event.reason, action, ruleId: event.ruleId };
}

/** A row of the register as the page shows it, with where its rule is now and what its clock says. */
export interface TakedownRow {
  readonly id: string;
  readonly about: TakedownAbout;
  readonly host: string | null;
  readonly named: string | null;
  readonly source: TakedownSource;
  readonly facts: string | null;
  readonly known: boolean;
  readonly requester: string;
  readonly reference: string;
  /** `YYYY-MM-DD`. */
  readonly receivedOn: string;
  readonly action: TakedownAction;
  readonly ruleId: string | null;
  readonly createdAt: Date;
  readonly state: RuleState;
  readonly events: readonly TakedownEventRow[];
  readonly now: TakedownNow;
  /** Hours left of the 48 for a pending notice with its hour; null otherwise. */
  readonly hoursLeft: number | null;
  /** The day its block may be lifted after the objection (`YYYY-MM-DD`), while a block stands. */
  readonly liftOn: string | null;
  /** Which later events the row's form offers. */
  readonly allowed: readonly TakedownLater[];
}

/** The newest `TAKEDOWN_ROWS` notices, by their day then when they were recorded, and how many there are. */
export async function takedownView(admin: AdminDb, main: MainDb, production: boolean, at: number = Date.now()): Promise<{ readonly rows: readonly TakedownRow[]; readonly total: number }> {
  const [found, total, { live, draft }] = await Promise.all([
    main.takedown.findMany({ orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }], take: TAKEDOWN_ROWS, include: { events: { orderBy: [{ at: 'asc' }, { id: 'asc' }] } } }),
    main.takedown.count(),
    configRules(admin, main, production),
  ]);
  const rows = found.map((row): TakedownRow => {
    const events = row.events.map(eventRowOf);
    const now = takedownNow(row, events);
    const about = TAKEDOWN_ABOUT.find((one) => one === row.about) ?? 'host';
    const source = TAKEDOWN_SOURCES.find((one) => one === row.source) ?? 'notice';
    const state = ruleState({ host: row.host, action: now.action, ruleId: now.ruleId }, live, draft);
    const blocks = (now.action === 'blocklist' || now.action === 'kill') && now.removedAt === null;
    return {
      id: row.id,
      about,
      host: row.host,
      named: row.named,
      source,
      facts: row.facts,
      known: row.known,
      requester: row.requester,
      reference: row.reference,
      receivedOn: row.receivedOn.toISOString().slice(0, 10),
      action: now.action,
      ruleId: now.ruleId,
      createdAt: row.createdAt,
      state,
      events,
      now,
      hoursLeft: now.action === 'pending' && now.receivedAt !== null ? hoursLeft(now.receivedAt.getTime(), at) : null,
      liftOn: blocks && now.objectionAt !== null ? workingDaysOn(now.objectionAt.getTime(), OBJECTION_WORKING_DAYS) : null,
      allowed: TAKEDOWN_LATER.filter((kind) => eventAllowed(kind, now, row.known)),
    };
  });
  return { rows, total };
}
