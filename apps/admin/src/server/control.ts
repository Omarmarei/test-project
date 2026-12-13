/**
 * The control room's server side (RELAY step 94g2b; docs/design/admin-panel.md §9): the live config
 * as the panel sees it, the active TVs a rule would take in, and the draft of the next config in
 * the panel's own `ConfigDraft`: start one from the live config, save one form's edit, discard it.
 *
 * There is one draft at a time: Start is refused while one exists, so the page shows the newest.
 * Each save names the revision its form was shown at, so a form from an older page (another tab,
 * another device) is refused as `stale` instead of undoing a save it never saw. Start, save and
 * discard are audited (`control.start`, `control.save`, `control.discard`) and need a fresh
 * step-up, like the watch's Close. The audit keeps an edit's kind and the new revision, never the
 * hosts a block names (the config keeps only their salted hashes).
 */
import { randomBytes } from 'node:crypto';
import type { LiveConfig, MainDb, TvGroup } from '@lablo/web/admin';
import { activeTvGroups, panelLiveConfig } from '@lablo/web/admin';
import { audited } from './audit';
import type { Draft, DraftEdit, DraftEditKind, DraftRefusal, RulePlace, TunableName } from './control-draft';
import { applyEdit, draftOf, draftProblems, draftText, readDraft } from './control-draft';
import type { AdminDb } from './db';

/** A draft's id: `d` and 32 lowercase hex characters (CHECK `ConfigDraft_id`). */
export const DRAFT_ID = /^d[0-9a-f]{32}$/;

/** The largest revision a save names (the column is a 4-byte integer). */
const REVISION_MAX = 2_147_483_647;
/** The most hosts one block or unblock takes. */
export const HOSTS_MAX = 100;

/** Whether the panel runs on Vercel: then only the production keys verify a release. */
export function panelOnVercel(): boolean {
  return process.env.VERCEL !== undefined && process.env.VERCEL !== '';
}

/** The page's draft: its text read back, or the problems that stop it reading. */
export interface SavedDraft {
  readonly id: string;
  /** Null when its text no longer reads as a draft (`problems` says why). */
  readonly draft: Draft | null;
  readonly problems: readonly string[];
  /** The config it started from: a release id, or "bundled". */
  readonly baseId: string;
  readonly baseIssuedAt: Date;
  readonly revision: number;
  readonly updatedAt: Date;
}

/** The newest draft, or null when there is none. */
export async function currentDraft(db: AdminDb): Promise<SavedDraft | null> {
  const row = await db.configDraft.findFirst({ orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] });
  if (row === null) return null;
  const draft = readDraft(row.doc);
  let problems: string[] = [];
  if (draft === null) {
    try {
      problems = draftProblems(JSON.parse(row.doc));
    } catch {
      problems = ['(draft): not JSON'];
    }
  }
  return { id: row.id, draft, problems, baseId: row.baseId, baseIssuedAt: row.baseIssuedAt, revision: row.revision, updatedAt: row.updatedAt };
}

/** What the page shows: the live config, the draft, and the active TVs by what a rule matches. */
export interface ControlView {
  readonly live: LiveConfig;
  readonly draft: SavedDraft | null;
  readonly groups: readonly TvGroup[];
}

export async function controlView(admin: AdminDb, main: MainDb, production: boolean, now: number): Promise<ControlView> {
  const [live, draft, groups] = await Promise.all([panelLiveConfig(main, production), currentDraft(admin), activeTvGroups(main, now)]);
  return { live, draft, groups };
}

/** Why a change was not made; `refused` carries the draft module's reason and the signer's problems. */
export type ControlAnswer =
  | { readonly ok: true; readonly id: string; readonly revision: number; readonly hosts?: { readonly changed: readonly string[]; readonly unchanged: readonly string[] } }
  | { readonly ok: false; readonly reason: 'bad-input' | 'exists' | 'no-draft' | 'stale' | 'unreadable' }
  | { readonly ok: false; readonly reason: 'refused'; readonly refused: DraftRefusal; readonly problems: readonly string[] };

type Deps = { readonly db: AdminDb; readonly now: () => number };
type Session = { readonly tokenHash: string };

/** Starts a draft from the live config, unless one exists. */
export async function startDraft(deps: Deps, session: Session, main: MainDb, production: boolean): Promise<ControlAnswer> {
  const id = `d${randomBytes(16).toString('hex')}`;
  return audited<ControlAnswer>(deps.db, { action: 'control.start', target: id, sessionHash: session.tokenHash }, deps.now, async () => {
    if ((await deps.db.configDraft.count()) > 0) return { outcome: 'refused', after: { reason: 'exists' }, value: { ok: false, reason: 'exists' } };
    const live = await panelLiveConfig(main, production);
    const baseId = live.releaseId ?? 'bundled';
    const at = new Date(deps.now());
    await deps.db.configDraft.create({ data: { id, doc: draftText(draftOf(live.doc)), baseId, baseIssuedAt: new Date(live.doc.issuedAt), revision: 0, createdAt: at, updatedAt: at, sessionHash: session.tokenHash } });
    return { outcome: 'ok', after: { baseId, revision: 0 }, value: { ok: true, id, revision: 0 } };
  });
}

const isString = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPlace = (value: unknown): value is RulePlace => value === 'first' || value === 'last';

/**
 * A form's edit as the request sent it, rebuilt from its known fields only (a rule's own fields
 * are `applyEdit`'s to check), or null for any other shape.
 */
export function editOf(input: unknown): DraftEdit | null {
  if (typeof input !== 'object' || input === null) return null;
  const edit = input as Record<string, unknown>;
  const kind = edit.kind as DraftEditKind;
  switch (kind) {
    case 'kill.add':
      return 'rule' in edit ? { kind, rule: edit.rule } : null;
    case 'lock.add':
    case 'web.add':
      return 'rule' in edit && isPlace(edit.place) ? { kind, rule: edit.rule, place: edit.place } : null;
    case 'kill.remove':
    case 'lock.remove':
    case 'web.remove':
      return isString(edit.id, 40) ? { kind, id: edit.id } : null;
    case 'minVersion':
      return (edit.platform === 'tizen' || edit.platform === 'webos') && (edit.version === null || isString(edit.version, 17)) ? { kind, platform: edit.platform, version: edit.version } : null;
    case 'block':
    case 'unblock': {
      const hosts = edit.hosts;
      return Array.isArray(hosts) && hosts.length > 0 && hosts.length <= HOSTS_MAX && hosts.every((host) => isString(host, 300)) ? { kind, hosts } : null;
    }
    case 'grace':
      return isNumber(edit.days) ? { kind, days: edit.days } : null;
    case 'tunable':
      return isString(edit.name, 40) && (edit.value === null || isNumber(edit.value)) ? { kind, name: edit.name as TunableName, value: edit.value } : null;
    case 'sampling':
      return isString(edit.event, 40) && (edit.share === null || isNumber(edit.share)) ? { kind, event: edit.event, share: edit.share } : null;
    default:
      return null;
  }
}

/** `{ id, revision, edit }` as the page sent them, or null. */
function saveInput(input: unknown): { readonly id: string; readonly revision: number; readonly edit: DraftEdit } | null {
  if (typeof input !== 'object' || input === null) return null;
  const { id, revision, edit } = input as { readonly id?: unknown; readonly revision?: unknown; readonly edit?: unknown };
  if (typeof id !== 'string' || !DRAFT_ID.test(id)) return null;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0 || revision >= REVISION_MAX) return null;
  const parsed = editOf(edit);
  return parsed === null ? null : { id, revision, edit: parsed };
}

/** Saves one form's edit to the draft at the revision the form was shown at. */
export async function saveDraft(deps: Deps, session: Session, input: unknown): Promise<ControlAnswer> {
  const parsed = saveInput(input);
  if (parsed === null) return { ok: false, reason: 'bad-input' };
  const { id, revision, edit } = parsed;
  return audited<ControlAnswer>(deps.db, { action: 'control.save', target: id, sessionHash: session.tokenHash }, deps.now, async () => {
    const refused = (reason: 'no-draft' | 'stale' | 'unreadable') => ({ outcome: 'refused' as const, after: { kind: edit.kind, reason }, value: { ok: false as const, reason } });
    const row = await deps.db.configDraft.findUnique({ where: { id }, select: { doc: true, revision: true } });
    if (row === null) return refused('no-draft');
    if (row.revision !== revision) return refused('stale');
    const draft = readDraft(row.doc);
    if (draft === null) return refused('unreadable');
    const result = applyEdit(draft, edit);
    if (!result.ok) return { outcome: 'refused', after: { kind: edit.kind, reason: result.refused }, value: { ok: false, reason: 'refused', refused: result.refused, problems: result.problems } };
    const next = revision + 1;
    // Only at the revision read: a save in between moved it on, and this one is stale.
    const { count } = await deps.db.configDraft.updateMany({ where: { id, revision }, data: { doc: draftText(result.draft), revision: next, updatedAt: new Date(deps.now()), sessionHash: session.tokenHash } });
    if (count === 0) return refused('stale');
    const answer: ControlAnswer = result.hosts === undefined ? { ok: true, id, revision: next } : { ok: true, id, revision: next, hosts: result.hosts };
    return { outcome: 'ok', after: { kind: edit.kind, revision: next }, value: answer };
  });
}

/** Discards the draft. */
export async function discardDraft(deps: Deps, session: Session, input: unknown): Promise<ControlAnswer> {
  const id = typeof input === 'object' && input !== null ? (input as { readonly id?: unknown }).id : undefined;
  if (typeof id !== 'string' || !DRAFT_ID.test(id)) return { ok: false, reason: 'bad-input' };
  return audited<ControlAnswer>(deps.db, { action: 'control.discard', target: id, sessionHash: session.tokenHash }, deps.now, async () => {
    const row = await deps.db.configDraft.findUnique({ where: { id }, select: { revision: true } });
    const { count } = await deps.db.configDraft.deleteMany({ where: { id } });
    if (row === null || count === 0) return { outcome: 'refused', after: { reason: 'no-draft' }, value: { ok: false, reason: 'no-draft' } };
    return { outcome: 'ok', after: { revision: row.revision }, value: { ok: true, id, revision: row.revision } };
  });
}
