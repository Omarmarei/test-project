import type { ReadonlySignal } from '@preact/signals';
import { followsOf, tipsShownOf } from '@lablo/data/client';

/**
 * Home's last shelf, "Get more from Lablo" (RELAY step 96q1, docs/design/ux-pass.md L6): up to
 * `MORE_MAX` invitations to features this viewer has not used yet, then "Hide this row". Pure: what
 * the profile says is read here; main says whether prayer times are offered, and opens each one.
 *
 *   follow   no followed team or show: My teams' "Add" form
 *   prayer   a prayer market (L5's `prayerMarket`: Arabic or a Gulf TV) with no city, the feature
 *            not switched off: the prayer offer
 *   phone    no phone taken yet (the mark `remote-used`): "Phone remote"
 *   viewers  one viewer: "Profiles"
 *   hide     the mark `more-hidden`: the row never comes back on this TV
 *
 * An invitation goes once its feature is used; with none left there is no row (never "Hide this
 * row" alone).
 */

export type MoreInvite = 'follow' | 'prayer' | 'phone' | 'viewers';
export type MoreTile = MoreInvite | 'hide';

/** The invitations shown at once, at most. */
export const MORE_MAX = 3;

/** The marks among the tips shown (`tipsShown`, packages/data/src/tips.ts): the row hidden, and a phone taken (step 96i3). */
export const MORE_HIDDEN = 'more-hidden';
export const REMOTE_USED = 'remote-used';

/** The tiles for profile document `doc`; `prayer`: main's word on prayer times (see above). */
export function moreTiles(doc: unknown, prayer: boolean): readonly MoreTile[] {
  const marks = tipsShownOf(doc);
  if (marks.indexOf(MORE_HIDDEN) !== -1) return [];
  const viewers = (doc as { viewers?: unknown } | null | undefined)?.viewers;
  const tiles: MoreTile[] = [];
  if (followsOf(doc).length === 0) tiles.push('follow');
  if (prayer) tiles.push('prayer');
  if (marks.indexOf(REMOTE_USED) === -1) tiles.push('phone');
  if (!Array.isArray(viewers) || viewers.length < 2) tiles.push('viewers');
  return tiles.length === 0 ? tiles : tiles.slice(0, MORE_MAX).concat('hide');
}

/** What the shelf needs from main. */
export interface HomeMore {
  /** The tiles for the profile document as just read. */
  tiles(doc: unknown): Promise<readonly MoreTile[]>;
  /** OK on an invitation: its feature, over Home. */
  open(invite: MoreInvite): void;
  /** OK on "Hide this row": the mark written. */
  hide(): void;
  /** Changes when a feature was used with no screen over Home (the prayer offer's card): the tiles are read again. */
  readonly used: ReadonlySignal<unknown>;
}
