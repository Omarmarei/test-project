/**
 * The guide scan (RELAY step 68c, PLAN-2 §6.7): the programmes of the stored guides whose titles
 * hold every word of a text. Pure: the extras worker walks the guides' buckets in chunks
 * (packages/data's `walkGuides`) and hands each one to the visit `scanGuide` makes.
 *
 * - **Several texts in one pass:** each title goes through `normalizeName` once, then every text's
 *   words are looked for in it, so the followed texts after a refresh (step 68e) cost one pass.
 * - **The words:** a text's words as the catalog search takes them (`searchTerms` of its
 *   normalized form: distinct, the longest first). A title matches when it holds every one of
 *   them anywhere (search's AND words). A text with no words finds nothing.
 * - **Titles only;** an empty title is skipped, and so is a programme that ended by `from`.
 * - **Bounded:** per text, the `max` (default `GUIDE_SCAN_MAX`) soonest matches by start, then
 *   channel. Inside one guide that order is total (a channel has one programme per start), so the
 *   sort needs no stability (Chromium 68's isn't). The list is sorted and cut whenever it reaches
 *   twice `max`, so a text that matches everything holds at most that many; `capped` says more
 *   matched than were kept.
 *
 * Times are the guide's: UTC epoch minutes, before any tvg-shift or guide offset (the query
 * worker applies those per live channel). Uses search.ts and normalize.ts, whose typed arrays
 * cost polyfills on the TV build: for workers only, never the main thread.
 *
 * ES2019 (the Chromium 68 extras worker).
 */

import type { EpgBucket } from './epg-guide';
import { normalizeName } from './normalize';
import { searchTerms } from './search';

/** Matches kept per text and guide: the soonest. */
export const GUIDE_SCAN_MAX = 500;

/** A programme a scan found, in guide time (UTC epoch minutes, no shift), its title as stored. */
export interface GuideMatch {
  readonly channel: string;
  readonly start: number;
  readonly end: number;
  readonly title: string;
}

/** What one text found in one guide. */
export interface GuideTextFound {
  /** Sorted by start, then channel; at most `max`. */
  readonly matches: GuideMatch[];
  /** More matched than `matches` holds. */
  readonly capped: boolean;
}

export interface GuideScanOptions {
  /** Guide minutes: a programme ending at or before it is skipped (default: none is). */
  readonly from?: number;
  /** Matches kept per text (default `GUIDE_SCAN_MAX`). */
  readonly max?: number;
}

/** A pass over one guide: shown each bucket, asked once for what each text found. */
export interface GuideScanVisit {
  bucket(bucket: EpgBucket): void;
  end(): GuideTextFound[];
}

/** A text's words for `scanGuide`: its normalized form split as the search splits a query. */
export function guideScanTerms(text: string): string[] {
  return searchTerms(normalizeName(text));
}

/** Start, then channel. */
function soonest(a: GuideMatch, b: GuideMatch): number {
  return a.start - b.start || (a.channel < b.channel ? -1 : a.channel > b.channel ? 1 : 0);
}

/** Whether `name` holds every one of `terms` (there is at least one). */
function holdsAll(name: string, terms: readonly string[]): boolean {
  for (let i = 0; i < terms.length; i++) if (name.indexOf(terms[i]!) === -1) return false;
  return true;
}

/** A pass over one guide for the texts whose words are `terms` (one list per text). */
export function scanGuide(terms: readonly (readonly string[])[], options: GuideScanOptions = {}): GuideScanVisit {
  const from = options.from ?? -Infinity;
  const max = options.max ?? GUIDE_SCAN_MAX;
  const n = terms.length;
  const lists: GuideMatch[][] = [];
  const capped: boolean[] = [];
  // The texts that can match: those with words.
  const live: number[] = [];
  for (let t = 0; t < n; t++) {
    lists.push([]);
    capped.push(false);
    if (terms[t]!.length > 0) live.push(t);
  }
  /** Sorts text `t`'s list and keeps its `max` soonest. */
  const cut = (t: number): void => {
    const list = lists[t]!;
    list.sort(soonest);
    if (list.length > max) {
      list.length = max;
      capped[t] = true;
    }
  };
  return {
    bucket: (bucket) => {
      if (live.length === 0) return;
      const titles = bucket.title;
      for (let i = 0; i < titles.length; i++) {
        const end = bucket.end[i]!;
        const title = titles[i];
        if (end <= from || !title) continue;
        const name = normalizeName(title);
        for (let k = 0; k < live.length; k++) {
          const t = live[k]!;
          if (!holdsAll(name, terms[t]!)) continue;
          const list = lists[t]!;
          list.push({ channel: bucket.channel, start: bucket.start[i]!, end, title });
          if (list.length >= max * 2) cut(t);
        }
      }
    },
    end: () => {
      const out: GuideTextFound[] = [];
      for (let t = 0; t < n; t++) {
        cut(t);
        out.push({ matches: lists[t]!, capped: capped[t]! });
      }
      return out;
    },
  };
}
