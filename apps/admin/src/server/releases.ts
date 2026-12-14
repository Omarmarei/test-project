/**
 * The release tracker's server side (RELAY step 94h2; docs/design/admin-panel.md "### 12. More"):
 * each platform's versions with their adoption, the crash rate of each version and its store
 * submission's status, beside the live config's minimum version.
 *
 * Adoption and crashes are read from the main database as `lablo_admin` (`releaseFacts`); the
 * submissions are the panel's own (`StoreSubmission`), set by hand as LG's or Samsung's portal moves
 * one on. Setting a status is audited (`release.status`, the platform and version as the target) and
 * needs a fresh step-up, like the panel's other writes. "Set minimum version" is the control room's
 * own minimum-version edit: the row links there with the form filled in.
 */
import type { MainDb, ReleaseFacts, VersionCrashes } from '@lablo/web/admin';
import { byVersionDesc, panelLiveConfig, releaseFacts } from '@lablo/web/admin';
import { audited } from './audit';
import type { AdminDb } from './db';
import type { StorePlatform, StoreStatus, SubmissionAnswer } from './release-status';
import { APP_VERSION, STORE_PLATFORMS, STORE_STATUSES, submissionInput } from './release-status';

export interface Submission {
  readonly status: StoreStatus;
  readonly note: string;
  readonly at: Date;
}

export interface ReleaseRow {
  readonly version: string;
  /** Active TVs of this platform on this version now, and their share of the platform's. */
  readonly tvs: number;
  readonly share: number;
  /** The version's crash rate, both platforms together; null when no report names it. */
  readonly crashes: VersionCrashes | null;
  readonly submission: Submission | null;
  /** Older than the live config's minimum for this platform: these TVs are asked to update. */
  readonly belowMinimum: boolean;
}

export interface PlatformReleases {
  readonly platform: StorePlatform;
  /** The live config's minimum version, or null for none. */
  readonly minVersion: string | null;
  /** Newest version first: every version an active TV runs or a submission names. */
  readonly rows: readonly ReleaseRow[];
}

export interface ReleasesView {
  readonly window: ReleaseFacts['window'];
  readonly platforms: readonly PlatformReleases[];
}

/** The tracker's rows from the facts, the submissions and the live minimums (pure). */
export function releaseRows(
  facts: ReleaseFacts,
  submissions: readonly { readonly platform: string; readonly version: string; readonly status: string; readonly note: string; readonly at: Date }[],
  minVersion: Readonly<Partial<Record<StorePlatform, string>>>,
): PlatformReleases[] {
  const crashes = new Map(facts.crashes.map((line) => [line.version, line]));
  return STORE_PLATFORMS.map((platform) => {
    const min = minVersion[platform] ?? null;
    const adoption = new Map(facts.active.versions.filter((line) => line.platform === platform).map((line) => [line.version, line]));
    const filed = new Map(submissions.filter((row) => row.platform === platform).map((row) => [row.version, row]));
    const versions = [...new Set([...adoption.keys(), ...filed.keys()])].sort(byVersionDesc);
    return {
      platform,
      minVersion: min,
      rows: versions.map((version) => {
        const line = adoption.get(version);
        const row = filed.get(version);
        const status = STORE_STATUSES.find((one) => one === row?.status);
        return {
          version,
          tvs: line?.tvs ?? 0,
          share: line?.share ?? 0,
          crashes: crashes.get(version) ?? null,
          submission: row === undefined || status === undefined ? null : { status, note: row.note, at: row.at },
          belowMinimum: min !== null && APP_VERSION.test(version) && byVersionDesc(version, min) > 0,
        };
      }),
    };
  });
}

/** The release tracker at `now`. */
export async function releasesView(admin: AdminDb, main: MainDb, production: boolean, now: number): Promise<ReleasesView> {
  const [facts, submissions, live] = await Promise.all([releaseFacts(main, now), admin.storeSubmission.findMany({ select: { platform: true, version: true, status: true, note: true, at: true } }), panelLiveConfig(main, production)]);
  return { window: facts.window, platforms: releaseRows(facts, submissions, live.doc.minVersion) };
}

/** Sets a version's store status (a new one is added, a known one moved on), audited. */
export async function setSubmission(deps: { readonly db: AdminDb; readonly now: () => number }, session: { readonly tokenHash: string }, input: unknown): Promise<SubmissionAnswer> {
  const parsed = submissionInput(input);
  if ('field' in parsed) return { ok: false, reason: 'bad-input', field: parsed.field };
  const { platform, version, status, note } = parsed;
  const where = { platform_version: { platform, version } };
  const known = await deps.db.storeSubmission.findUnique({ where, select: { status: true } });
  // The note is Omar's own text: the audit keeps the statuses only.
  const entry = { action: 'release.status', target: `${platform} ${version}`, sessionHash: session.tokenHash, ...(known === null ? {} : { before: { status: known.status } }) };
  return audited<SubmissionAnswer>(deps.db, entry, deps.now, async () => {
    const row = { status, note, sessionHash: session.tokenHash, at: new Date(deps.now()) };
    await deps.db.storeSubmission.upsert({ where, create: { platform, version, ...row }, update: row });
    return { outcome: 'ok', after: { status }, value: { ok: true } };
  });
}
