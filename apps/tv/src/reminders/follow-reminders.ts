import type { GuideScanRequest, LoadedProfile } from '@lablo/data';
import type { Reminder } from '@lablo/data/client';
import { REMINDER_AUTO_AHEAD_MS, REMINDER_AUTO_MAX, followsOf } from '@lablo/data/client';
import type { GuideTextMatches } from '../data/engine';
import type { ReminderStore } from './reminder-store';

/**
 * "Remind me of all"'s runs (RELAY step 68e1, PLAN-2 §6.7; architecture.md "Built in step 68e1"):
 * a reminder for each programme to come that a followed text with its switch on finds.
 *
 * - **A run** reads the profile, takes the texts whose switch is on (none: nothing scans), asks one
 *   `guideMatches` for them, and gives the store the candidates (`followCandidates`): one `auto`
 *   edit. The worker leaves out what is reminded already, what the user took out (the skips), and
 *   what goes past the cap.
 * - **When** (main): after a refresh pass swapped a guide or a catalog in, when a switch turns on
 *   (Settings › My teams), and once after the start's first paint.
 * - **One at a time:** a run asked while one runs makes one more after it (several asks share it).
 *   A failed read, scan or edit is logged; the next ask tries again.
 */

const MINUTE = 60_000;

/** What a run needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface FollowRemindersEngine {
  profile(): Promise<LoadedProfile | null>;
  guideMatches(request: GuideScanRequest): Promise<GuideTextMatches[]>;
}

export interface FollowRemindersOptions {
  readonly engine: FollowRemindersEngine;
  /** Main's reminders: the adds go as one edit. */
  readonly reminders: Pick<ReminderStore, 'addAll'>;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

export interface FollowReminders {
  /** A run now, or right after the one running. Resolves when that run has ended, whatever it did. */
  run(): Promise<void>;
}

/**
 * The reminders to offer for `answers` at `now` (ms): every text's matches whose alert minute is
 * still ahead (as the worker's `auto` takes them), each programme once, by start then key; the
 * soonest `REMINDER_AUTO_MAX` (more could never be added).
 */
export function followCandidates(answers: readonly GuideTextMatches[], now: number): Reminder[] {
  const seen = new Set<string>();
  const out: Reminder[] = [];
  for (let a = 0; a < answers.length; a += 1) {
    const matches = answers[a]!.matches;
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i]!;
      const id = `${m.start} ${m.key}`;
      if (m.start * MINUTE - REMINDER_AUTO_AHEAD_MS <= now || seen.has(id)) continue;
      seen.add(id);
      out.push({ key: m.key, start: m.start, end: m.end, title: m.title });
    }
  }
  out.sort((x, y) => x.start - y.start || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
  return out.length > REMINDER_AUTO_MAX ? out.slice(0, REMINDER_AUTO_MAX) : out;
}

export function createFollowReminders(options: FollowRemindersOptions): FollowReminders {
  const { engine } = options;
  const clock = options.clock ?? Date.now;
  /** The run going on (`null`: none). */
  let current: Promise<void> | null = null;
  /** The run asked for after it (`null`: none). */
  let queued: Promise<void> | null = null;

  const once = async (): Promise<void> => {
    try {
      const profile = await engine.profile();
      const texts: string[] = [];
      for (const follow of followsOf(profile === null ? null : profile.doc)) if (follow.remind === true) texts.push(follow.text);
      if (texts.length === 0) return;
      const at = clock();
      const answers = await engine.guideMatches({ texts, at });
      options.reminders.addAll(followCandidates(answers, at));
    } catch (error) {
      console.warn('"Remind me of all" could not add its reminders', error);
    }
  };

  const start = (): Promise<void> => {
    const made = once().then(() => {
      current = null;
    });
    current = made;
    return made;
  };

  return {
    run(): Promise<void> {
      if (current === null) return start();
      if (queued === null) {
        queued = current.then(() => {
          queued = null;
          return start();
        });
      }
      return queued;
    },
  };
}
