/**
 * The extras worker's service (RELAY step 62b, PLAN-2 §6.0): the persistent worker beside the
 * query worker that will run the guide scan (step 68c), the reminders' look-ups (68e) and the
 * prayer maths (69). It reads the guide stores read-only (`walkGuides`, guide-scan.ts) and opens
 * the database at its first call, so an extras worker that nothing has asked yet holds no
 * connection.
 *
 * - `scan` (a stand-in until step 68c): one full pass over every programme title of every guide's
 *   current generation, each title through `normalizeName` and matched by every word of the query
 *   (`searchTerms`, as the catalog search ANDs them), counted per guide. Counts only: step 68c
 *   replaces the matching with core's `scanGuide(terms)` and answers the programmes.
 * - `setBusy`: the UI's remote keys. A scan pauses between chunks while they go on (the ingest's
 *   `Throttle`, which also forgets a busy flag after 15 s and yields a task every 50 ms).
 */

import { normalizeName, searchTerms } from '@lablo/core';
import { walkGuides } from './guide-scan';
import type { RpcContext } from './rpc';
import { NEVER } from './rpc';
import type { CancelToken } from './rpc';
import type { Clock } from './throttle';
import { Throttle } from './throttle';

export interface ExtrasServiceOptions {
  openDb: () => Promise<IDBDatabase>;
  /** The throttle's clock (tests). */
  clock?: Clock;
}

/** What to scan for: raw user text, normalized as names are. */
export interface GuideScanRequest {
  readonly query: string;
}

/** One guide's generation as the stand-in scan read it. */
export interface GuideScanCount {
  readonly epgSrc: string;
  readonly gen: number;
  /** Programmes read. */
  readonly programmes: number;
  /** Their titles holding every word of the query. */
  readonly matched: number;
}

export interface GuideScanResult {
  /** The guides read whole, in rank order. */
  readonly guides: GuideScanCount[];
  readonly programmes: number;
  readonly matched: number;
  /** Buckets read, passes started again included. */
  readonly buckets: number;
  /** Guide passes started again because a refresh committed a newer generation mid-pass. */
  readonly restarts: number;
}

/** Whether `name` holds every one of `terms` (none: no). */
function holdsAll(name: string, terms: readonly string[]): boolean {
  if (terms.length === 0) return false;
  for (let i = 0; i < terms.length; i++) if (name.indexOf(terms[i]!) === -1) return false;
  return true;
}

export class ExtrasService {
  private opening: Promise<IDBDatabase> | null = null;
  private readonly throttle: Throttle;

  constructor(private readonly options: ExtrasServiceOptions) {
    this.throttle = new Throttle(options.clock === undefined ? {} : { clock: options.clock });
  }

  handlers() {
    return {
      scan: (req: GuideScanRequest, ctx: RpcContext): Promise<GuideScanResult> => this.scan(req, ctx.token),
      setBusy: (req: { busy: boolean }): void => {
        this.throttle.setBusy(req.busy);
      },
    };
  }

  /** The stand-in scan (see the module comment). */
  async scan(req: GuideScanRequest, token: CancelToken = NEVER): Promise<GuideScanResult> {
    const terms = searchTerms(normalizeName(req.query));
    const db = await this.db();
    const walk = await walkGuides(
      db,
      () => {
        let programmes = 0;
        let matched = 0;
        return {
          bucket: (bucket) => {
            const titles = bucket.title;
            programmes += titles.length;
            for (let i = 0; i < titles.length; i++) if (holdsAll(normalizeName(titles[i]!), terms)) matched++;
          },
          end: () => ({ programmes, matched }),
        };
      },
      { token, checkpoint: (t) => this.throttle.checkpoint(t) },
    );
    let programmes = 0;
    let matched = 0;
    const guides = walk.guides.map((g) => {
      programmes += g.found.programmes;
      matched += g.found.matched;
      return { epgSrc: g.epgSrc, gen: g.gen, programmes: g.found.programmes, matched: g.found.matched };
    });
    return { guides, programmes, matched, buckets: walk.buckets, restarts: walk.restarts };
  }

  /** The database, opened at the first call (again after a failed open). */
  private db(): Promise<IDBDatabase> {
    if (this.opening === null) {
      const opening = this.options.openDb();
      this.opening = opening;
      opening.catch(() => {
        if (this.opening === opening) this.opening = null;
      });
    }
    return this.opening;
  }
}
