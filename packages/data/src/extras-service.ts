/**
 * The extras worker's service (RELAY steps 62b and 68c, PLAN-2 §6.0 and §6.7): the persistent
 * worker beside the query worker that runs the guide scan, and will hold the reminders' look-ups
 * (68e); the prayer maths run in main (step 69e's refine). It reads the guide stores read-only (`walkGuides`,
 * guide-scan.ts) and opens the database at its first call, so an extras worker that nothing has
 * asked yet holds no connection.
 *
 * - `answerTv`: keeps this TV's own answer to one or more questions (`tv.answers`, tv-answers.ts)
 *   in one transaction, the others as they are. (The backup's and the sync's switches write theirs
 *   in their own workers, where the rest of the change happens.)
 *
 * - `scan` (step 68c): for each of up to `SCAN_TEXTS_MAX` texts, the programmes of every guide's
 *   current generation whose titles hold all its words (core's `scanGuide`: one pass reads every
 *   text not cached, each title normalized once), the `GUIDE_SCAN_MAX` soonest per text and guide,
 *   in guide time. The query worker maps them to live channels (`programmeMatches`).
 *   - **From when:** a programme that ended by the scan's minute less `SCAN_SHIFT_MARGIN` is left
 *     out. Guide time is not the channel's: a tvg-shift (at most 24 h) and the guide's offset (at
 *     most 12 h) move it, so anything still to come on some channel stays.
 *   - **The cache, per text and generation:** keyed by the text's words (sorted, so `b a` and
 *     `a b` share), then per guide: the generation it read (its number and commit time: a guide
 *     deleted and stored again restarts at generation 1), its `from`, what it found. A cached
 *     answer serves while the guide's generation is the same and its `from` is not later than the
 *     scan's (time moves on, so it holds everything the scan wants, less what has ended since,
 *     which is filtered out; a clock set back reads again). A guide cached for every text is not
 *     read at all. The `SCAN_CACHE_TEXTS` texts asked most recently are kept, each with one entry
 *     per guide it has seen (a guide gone is never answered: the walk lists only stored ones).
 * - `setBusy`: the UI's remote keys. A scan pauses between chunks while they go on (the ingest's
 *   `Throttle`, which also forgets a busy flag after 15 s and yields a task every 50 ms).
 */

import type { GuideMatch, GuideTextFound } from '@lablo/core';
import { guideScanTerms, scanGuide } from '@lablo/core';
import type { GuideVisit } from './guide-scan';
import { walkGuides } from './guide-scan';
import type { RpcContext } from './rpc';
import { NEVER } from './rpc';
import { transact } from './idb';
import { STORE } from './schema';
import type { CancelToken } from './rpc';
import type { Clock } from './throttle';
import { Throttle } from './throttle';
import type { TvAnswers, TvQuestion } from './tv-answers';
import type { TvTexts } from './tv-answers-store';
import { putTvAnswer } from './tv-answers-store';

/** Texts one scan takes (step 68d's page follows up to 10). */
export const SCAN_TEXTS_MAX = 10;
/** Texts whose matches the cache keeps. */
export const SCAN_CACHE_TEXTS = 16;
/** Minutes before the scan's that a programme may have ended and still be kept: 24 h of tvg-shift, 12 h of guide offset. */
export const SCAN_SHIFT_MARGIN = 36 * 60;

export interface ExtrasServiceOptions {
  openDb: () => Promise<IDBDatabase>;
  /** The throttle's clock (tests). */
  clock?: Clock;
  /** The time a scan without `at` is made at, and an answer's (default `Date.now`). */
  now?: () => number;
}

/** An answer given at this TV: the same one for each of `questions` (one screen may ask two things), and what was said to each of `texts` (its version). */
export interface TvAnswerRequest {
  readonly questions: readonly TvQuestion[];
  readonly yes: boolean;
  /** The language the question was shown in. */
  readonly lang: string;
  readonly texts?: TvTexts;
}

/** What to scan for: raw user texts, normalized as names are. */
export interface GuideScanRequest {
  readonly texts: readonly string[];
  /** Epoch ms (default: now). */
  readonly at?: number;
}

/** What one text found in one guide's generation (guide time: before any shift). */
export interface GuideScanFound {
  readonly epgSrc: string;
  readonly gen: number;
  /** Sorted by start, then channel. */
  readonly matches: GuideMatch[];
  /** More matched than were kept. */
  readonly capped: boolean;
}

/** One text's answer: every guide read, in rank order. */
export interface TextScan {
  /** The text as asked. */
  readonly text: string;
  readonly guides: GuideScanFound[];
}

export interface GuideScanResult {
  /** One per text asked, in its order. */
  readonly texts: TextScan[];
  /** Programmes and buckets read (passes started again included); none for what the cache answered. */
  readonly programmes: number;
  readonly buckets: number;
  /** Guide passes started again because a refresh committed a newer generation mid-pass. */
  readonly restarts: number;
  /** Guide passes that read nothing: every text cached for that generation, or none with words. */
  readonly cached: number;
}

/** One text's answer for one guide's generation, as cached. */
interface CachedGuide {
  readonly gen: number;
  readonly updatedAt: number | null;
  readonly from: number;
  readonly found: GuideTextFound;
}

const NOTHING: GuideTextFound = { matches: [], capped: false };

export class ExtrasService {
  private opening: Promise<IDBDatabase> | null = null;
  private readonly throttle: Throttle;
  /** The text's sorted words -> guide -> what it found; least recently asked first. */
  private readonly cache = new Map<string, Map<string, CachedGuide>>();

  constructor(private readonly options: ExtrasServiceOptions) {
    this.throttle = new Throttle(options.clock === undefined ? {} : { clock: options.clock });
  }

  handlers() {
    return {
      scan: (req: GuideScanRequest, ctx: RpcContext): Promise<GuideScanResult> => this.scan(req, ctx.token),
      setBusy: (req: { busy: boolean }): void => {
        this.throttle.setBusy(req.busy);
      },
      answerTv: (req: TvAnswerRequest): Promise<TvAnswers> => this.answerTv(req),
    };
  }

  /** Keeps this TV's answer, with when it was given; answers every answer now kept. */
  async answerTv(req: TvAnswerRequest): Promise<TvAnswers> {
    const { questions, yes, lang, texts } = req;
    if (typeof yes !== 'boolean' || typeof lang !== 'string') throw new TypeError('An answer is a yes or a no, in a language');
    const at = (this.options.now ?? Date.now)();
    return transact<TvAnswers>(await this.db(), STORE.kv, 'readwrite', (tx, done) => putTvAnswer(tx.objectStore(STORE.kv), questions, { yes, at, lang }, done, texts));
  }

  /** The guide scan (see the module comment). Rejects with a `RangeError` for more than `SCAN_TEXTS_MAX` texts. */
  async scan(req: GuideScanRequest, token: CancelToken = NEVER): Promise<GuideScanResult> {
    const texts = req.texts;
    if (texts.length > SCAN_TEXTS_MAX) throw new RangeError(`A guide scan takes up to ${SCAN_TEXTS_MAX} texts`);
    const at = req.at ?? (this.options.now ?? Date.now)();
    const from = Math.floor(at / 60_000) - SCAN_SHIFT_MARGIN;
    // Each text's cache key; the distinct ones with words are scanned.
    const keys: string[] = [];
    const wanted: string[] = [];
    const wantedTerms: string[][] = [];
    for (const text of texts) {
      const terms = guideScanTerms(text);
      const key = terms.length === 0 ? '' : terms.slice().sort().join(' ');
      keys.push(key);
      if (key !== '' && wanted.indexOf(key) === -1) {
        wanted.push(key);
        wantedTerms.push(terms);
      }
    }
    // The texts asked become the most recent; the least recent go past the limit.
    const entries = wanted.map((key) => {
      const entry = this.cache.get(key) ?? new Map<string, CachedGuide>();
      this.cache.delete(key);
      this.cache.set(key, entry);
      return entry;
    });
    while (this.cache.size > SCAN_CACHE_TEXTS) this.cache.delete(this.cache.keys().next().value as string);

    const db = await this.db();
    let programmes = 0;
    let cached = 0;
    const walk = await walkGuides<GuideTextFound[]>(
      db,
      ({ epgSrc, gen, updatedAt }): GuideVisit<GuideTextFound[]> => {
        // Per wanted text: its cached answer for this generation, or null to read.
        const found = entries.map((entry): GuideTextFound | null => {
          const hit = entry.get(epgSrc);
          if (hit === undefined || hit.gen !== gen || hit.updatedAt !== updatedAt || hit.from > from) return null;
          return hit.from === from ? hit.found : { matches: hit.found.matches.filter((m) => m.end > from), capped: hit.found.capped };
        });
        const read: number[] = [];
        found.forEach((f, i) => {
          if (f === null) read.push(i);
        });
        if (read.length === 0) {
          cached++;
          return { skip: true, bucket: () => undefined, end: () => found as GuideTextFound[] };
        }
        const pass = scanGuide(
          read.map((i) => wantedTerms[i]!),
          { from },
        );
        return {
          bucket: (bucket) => {
            programmes += bucket.start.length;
            pass.bucket(bucket);
          },
          end: () => {
            const ended = pass.end();
            read.forEach((i, k) => {
              found[i] = ended[k]!;
              entries[i]!.set(epgSrc, { gen, updatedAt, from, found: ended[k]! });
            });
            return found as GuideTextFound[];
          },
        };
      },
      { token, checkpoint: (t) => this.throttle.checkpoint(t) },
    );
    return {
      texts: texts.map((text, t) => {
        const w = wanted.indexOf(keys[t]!);
        return {
          text,
          guides: walk.guides.map((g) => {
            const f = w === -1 ? NOTHING : g.found[w]!;
            return { epgSrc: g.epgSrc, gen: g.gen, matches: f.matches, capped: f.capped };
          }),
        };
      }),
      programmes,
      buckets: walk.buckets,
      restarts: walk.restarts,
      cached,
    };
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
