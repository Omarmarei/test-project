import type { TipsKey } from '../i18n/en-tips';
import type { SettingsItem } from '../settings/settings-items';

/**
 * "What's new" after an update (RELAY step 96i5, docs/design/ux-pass.md L8): what a version brings,
 * told once on each TV in the TV's language, as one of the start's tips (./tip-budget.ts).
 *
 * - **The entries:** `WHATS_NEW`, one per version that has something to say: up to three lines
 *   (tips.js's catalog keys, `whatsNew.<version>.<n>`, written out: en-licence.test reads them
 *   literally) and the Settings row its "Show me" opens. An entry with no line is a deliberate
 *   "nothing new": `release:check` (tools/build/src/release-check.ts) refuses a version with no
 *   entry, and test/store-listings.test.ts keeps each store listing's "What's new" in step.
 * - **The mark:** no profile field of its own. `new-<version>` joins the TV's tips shown
 *   (`tipsShown`), when the card painted. Setup's end writes it (a fresh install has nothing new to
 *   hear), and so does a profile's first start after a restore; both only for a version with lines.
 * - **The card:** at a start whose version has lines and no mark, after the trial's first look (T2
 *   wins the start), with the player closed; never for a kids viewer.
 *
 * Main-bundle data (main decides with no load whether there is a card); the card's words are in
 * tips.js, which gets the entry from main (`TipsFile.whatsNew`).
 */
export interface WhatsNewEntry {
  /** The app version (`__APP_VERSION__`) it is shown in. */
  readonly version: string;
  /** Its lines, up to three: catalog keys of tips.js's words (four languages each). */
  readonly lines: readonly TipsKey[];
  /** "Show me" opens this Settings row; without it the card has OK only. */
  readonly show?: SettingsItem;
}

/** The versions that tell something, newest first. Ships empty until an update brings features. */
export const WHATS_NEW: readonly WhatsNewEntry[] = [];

/** The most lines a card holds. */
export const WHATS_NEW_LINES = 3;

/** The mark of version `version`'s card among the tips shown. */
export function whatsNewId(version: string): string {
  return `new-${version}`;
}

/**
 * The test copy's entry for `version` (dev/dev-screens.tsx's `?whatsNew=fixture`, for e2e/tips.spec.ts): two tips'
 * lines, already in the four catalogs, and "Show me" on My teams. Only the test copy calls it; the store build drops it.
 */
export function whatsNewFixture(version: string): WhatsNewEntry {
  return { version, lines: ['tips.follow.body', 'tips.kids.body'], show: 'follows' };
}

/** The entry with something to tell for `version` (one line or more), or null: no entry, or a deliberate "nothing new". */
export function whatsNewEntry(entries: readonly WhatsNewEntry[], version: string): WhatsNewEntry | null {
  for (const entry of entries) if (entry.version === version) return entry.lines.length > 0 ? entry : null;
  return null;
}
