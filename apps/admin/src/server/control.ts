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
 *
 * Step 94g3 publishes: the draft's download at the revision the page showed (to sign on Omar's
 * PC), the signed file's upload into the main database's `ConfigRelease` (the one write here that
 * reaches the TVs), a rollback's draft from an older release, and the expiry warning.
 */
import { randomBytes } from 'node:crypto';
import type { ConfigDoc } from '@lablo/protocol';
import type { CountryTvs, LiveConfig, MainDb, ReleaseHistory, TvGroup, UploadRefusal } from '@lablo/web/admin';
import { OFFER_COUNTRIES_MAX } from '@lablo/protocol';
import { activeTvGroups, activeTvsByCountry, CONFIG_RED_DAYS, checkUpload, panelLiveConfig, releaseConfig, releaseHistory, uploadKeys } from '@lablo/web/admin';
import { audited } from './audit';
import { sameConfig } from './control-diff';
import type { Draft, DraftEdit, DraftEditKind, DraftRefusal, RulePlace, TunableName } from './control-draft';
import { applyEdit, draftOf, draftProblems, draftText, readDraft } from './control-draft';
import type { AdminDb } from './db';

/** A draft's id: `d` and 32 lowercase hex characters (CHECK `ConfigDraft_id`). */
export const DRAFT_ID = /^d[0-9a-f]{32}$/;
/** A release's id: `r` and 32 lowercase hex characters (CHECK `ConfigRelease_id`). */
export const RELEASE_ID = /^r[0-9a-f]{32}$/;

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

/** What the page shows: the live config, the draft, the releases a rollback may start from, and the active TVs by what a rule matches. */
export interface ControlView {
  readonly live: LiveConfig;
  readonly draft: SavedDraft | null;
  readonly history: ReleaseHistory;
  readonly groups: readonly TvGroup[];
  /** The active TVs by country, the most first. */
  readonly countries: readonly CountryTvs[];
}

export async function controlView(admin: AdminDb, main: MainDb, production: boolean, now: number): Promise<ControlView> {
  const [live, draft, history, groups, countries] = await Promise.all([panelLiveConfig(main, production), currentDraft(admin), releaseHistory(main, production), activeTvGroups(main, now), activeTvsByCountry(main, now)]);
  return { live, draft, history, groups, countries };
}

/**
 * The live config's expiry as the page warns of it, the home's red countdown's way: whole days
 * left, and a warning under `CONFIG_RED_DAYS` (30); null before that.
 */
export function expiryWarning(expiresAt: number, now: number): { readonly daysLeft: number; readonly expired: boolean } | null {
  const daysLeft = Math.floor((expiresAt - now) / 86_400_000);
  if (daysLeft >= CONFIG_RED_DAYS) return null;
  return { daysLeft, expired: now >= expiresAt };
}

/** Why a change was not made; `refused` carries the draft module's reason and the signer's problems. */
export type ControlAnswer =
  | { readonly ok: true; readonly id: string; readonly revision: number; readonly hosts?: { readonly changed: readonly string[]; readonly unchanged: readonly string[] } }
  | { readonly ok: false; readonly reason: 'bad-input' | 'exists' | 'no-draft' | 'no-release' | 'stale' | 'unreadable' }
  | { readonly ok: false; readonly reason: 'refused'; readonly refused: DraftRefusal; readonly problems: readonly string[] };

type Deps = { readonly db: AdminDb; readonly now: () => number };
type Session = { readonly tokenHash: string };

/**
 * Makes the draft `id` from `config`, unless a draft exists: Start's from the live config, a
 * rollback's from an older release. `baseId` names where it came from.
 */
async function createDraft(deps: Deps, session: Session, id: string, config: () => Promise<LiveConfig | null>, baseIdOf: (config: LiveConfig) => string) {
  if ((await deps.db.configDraft.count()) > 0) return { outcome: 'refused' as const, after: { reason: 'exists' }, value: { ok: false as const, reason: 'exists' as const } };
  const from = await config();
  if (from === null) return { outcome: 'refused' as const, after: { reason: 'no-release' }, value: { ok: false as const, reason: 'no-release' as const } };
  const baseId = baseIdOf(from);
  const at = new Date(deps.now());
  await deps.db.configDraft.create({ data: { id, doc: draftText(draftOf(from.doc)), baseId, baseIssuedAt: new Date(from.doc.issuedAt), revision: 0, createdAt: at, updatedAt: at, sessionHash: session.tokenHash } });
  return { outcome: 'ok' as const, after: { baseId, revision: 0 }, value: { ok: true as const, id, revision: 0 } };
}

/** Starts a draft from the live config, unless one exists. */
export async function startDraft(deps: Deps, session: Session, main: MainDb, production: boolean): Promise<ControlAnswer> {
  const id = `d${randomBytes(16).toString('hex')}`;
  return audited<ControlAnswer>(deps.db, { action: 'control.start', target: id, sessionHash: session.tokenHash }, deps.now, () =>
    createDraft(deps, session, id, () => panelLiveConfig(main, production), (live) => live.releaseId ?? 'bundled'),
  );
}

/**
 * A rollback (admin-panel.md §9): a draft with an older release's content, or the bundled file's
 * (`from` is the release's id or "bundled"), unless a draft exists. A TV refuses a doc older than
 * the one it holds, so the old content is signed anew like any draft. The release must still pass
 * the live config's checks, else `no-release`.
 */
export async function rollbackDraft(deps: Deps, session: Session, main: MainDb, production: boolean, input: unknown): Promise<ControlAnswer> {
  const from = typeof input === 'object' && input !== null ? (input as { readonly from?: unknown }).from : undefined;
  if (typeof from !== 'string' || (from !== 'bundled' && !RELEASE_ID.test(from))) return { ok: false, reason: 'bad-input' };
  const id = `d${randomBytes(16).toString('hex')}`;
  return audited<ControlAnswer>(deps.db, { action: 'control.rollback', target: id, sessionHash: session.tokenHash }, deps.now, () =>
    createDraft(deps, session, id, () => releaseConfig(main, production, from), () => from),
  );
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
    case 'offer': {
      const countries = edit.countries;
      return Array.isArray(countries) && countries.length <= OFFER_COUNTRIES_MAX && countries.every((country) => isString(country, 2)) ? { kind, countries } : null;
    }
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

/** The name the draft downloads as; the signer writes `<name>.signed.json` beside it. */
export function draftFileName(revision: number): string {
  return `lablo-draft-${revision}.json`;
}

/**
 * The draft as the file Omar signs (`pnpm sign-config sign --in <file>`): its saved text, at the
 * revision the page showed (`?id=…&revision=…`). A save since then (another tab, another device)
 * answers 409, so what he signs is what the diff showed him. Read-only: a session is enough.
 */
export async function draftDownload(db: AdminDb, request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const id = query.get('id') ?? '';
  const shown = query.get('revision') ?? '';
  const revision = Number(shown);
  const plain = (status: number, text: string) => new Response(`${text}\n`, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  if (!DRAFT_ID.test(id) || !/^\d{1,10}$/.test(shown)) return plain(400, 'Open the download from the control room.');
  const row = await db.configDraft.findUnique({ where: { id }, select: { doc: true, revision: true } });
  if (row === null) return plain(404, 'The draft is gone (discarded or uploaded). Reload the control room.');
  if (row.revision !== revision) return plain(409, 'The draft changed since the control room was loaded. Reload it, read the diff again, then download.');
  if (readDraft(row.doc) === null) return plain(409, 'The draft no longer reads as a config. Discard it and start again.');
  return new Response(row.doc, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${draftFileName(revision)}"`, 'cache-control': 'no-store' },
  });
}

/** What an upload came to: the release stored (and whether it closed the draft it was signed from), or why not. */
export type UploadAnswer =
  | { readonly ok: true; readonly id: string; readonly issuedAt: number; readonly draftClosed: boolean }
  | { readonly ok: false; readonly reason: 'bad-input' }
  | { readonly ok: false; readonly reason: 'upload'; readonly refusal: UploadRefusal };

/** Prisma's error for a unique constraint (`ConfigRelease.issuedAt`). */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { readonly code?: unknown }).code === 'P2002';
}

/** Deletes the newest draft when it says what `doc` says: it was signed and uploaded. */
async function closeSignedDraft(db: AdminDb, doc: ConfigDoc): Promise<boolean> {
  const saved = await currentDraft(db);
  if (saved?.draft == null || !sameConfig(saved.draft, draftOf(doc))) return false;
  // Only at the revision read: a save since then changed what was signed, so the draft stays.
  const { count } = await db.configDraft.deleteMany({ where: { id: saved.id, revision: saved.revision } });
  return count > 0;
}

/**
 * Stores a signed file as a `ConfigRelease` (admin-panel.md §9, "Publishing" 3 to 5): `checkUpload`
 * against the live config the panel reads (the production keys only, the bundled file's token
 * keys, newer than the live config), then one INSERT as `lablo_admin`. The site serves it to the
 * TVs and the licence server within a minute (`LIVE_CONFIG_TTL_MS`). A draft that says what the
 * release says is deleted: it is done. Audited `control.upload` with the release's times and key,
 * never its text (which holds no host anyway: only salted hashes); Omar's phone is told.
 */
export async function uploadRelease(deps: Deps & { readonly alert: (text: string) => Promise<void> }, session: Session, main: MainDb, production: boolean, input: unknown): Promise<UploadAnswer> {
  const text = typeof input === 'object' && input !== null ? (input as { readonly text?: unknown }).text : undefined;
  if (typeof text !== 'string' || text === '') return { ok: false, reason: 'bad-input' };
  const id = `r${randomBytes(16).toString('hex')}`;
  const answer = await audited<UploadAnswer>(deps.db, { action: 'control.upload', target: id, sessionHash: session.tokenHash }, deps.now, async () => {
    const refused = (refusal: UploadRefusal) => ({ outcome: 'refused' as const, after: { refusal }, value: { ok: false as const, reason: 'upload' as const, refusal } });
    const now = deps.now();
    const check = checkUpload(text, await panelLiveConfig(main, production), now, uploadKeys());
    if (!check.ok) return refused(check.refusal);
    const { release } = check;
    try {
      await main.configRelease.createMany({ data: [{ id, doc: release.doc, sig: release.sig, issuedAt: release.issuedAt, expiresAt: release.expiresAt, keyId: release.keyId, note: null, createdAt: new Date(now) }] });
    } catch (error) {
      // Another upload of the same issue time got there first.
      if (isUniqueViolation(error)) return refused('not-newer');
      throw error;
    }
    const draftClosed = await closeSignedDraft(deps.db, check.config.doc);
    const issuedAt = release.issuedAt.getTime();
    return { outcome: 'ok', after: { issuedAt, expiresAt: release.expiresAt.getTime(), keyId: release.keyId, draftClosed }, value: { ok: true, id, issuedAt, draftClosed } };
  });
  if (answer.ok) await deps.alert(uploadAlert(answer.issuedAt));
  return answer;
}

/** The push to Omar's phone when a config release is stored. */
export function uploadAlert(issuedAt: number): string {
  return `Lablo admin: a new config was uploaded (signed ${new Date(issuedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC). If that wasn't you, sign out everywhere now.`;
}
