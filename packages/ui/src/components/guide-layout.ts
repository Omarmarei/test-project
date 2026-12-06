/**
 * The grid guide's sizes in px (RELAY step 23b): layout constants, never measured. In a file of
 * its own, with no JSX or CSS, so the e2e tests (root tsc) can check the drawing against them.
 *
 * A screen picks its zone's `visibleRows` with `guideFits(height)` and its `span` (minutes) so
 * that `guideWidth(span)` fits its box.
 */
export const GUIDE_LAYOUT = {
  /** The time header above the rows. */
  headerHeight: 56,
  /** Each row comes after a gap: below the header, and between rows. */
  rowHeight: 80,
  rowGap: 8,
  /** The channel column at the inline start, and the space after it. */
  channelWidth: 400,
  channelGap: 8,
  /** One minute of the timeline: a 30-minute slot is 330 px, two hours 1,320. */
  minuteWidth: 11,
  /** Space between two cells, taken from the end of each. */
  cellGap: 4,
} as const;

/** A grid's sizes: `GUIDE_LAYOUT`, or another density's (`GUIDE_COMPACT`). */
export interface GuideLayout {
  readonly headerHeight: number;
  readonly rowHeight: number;
  readonly rowGap: number;
  readonly channelWidth: number;
  readonly channelGap: number;
  readonly minuteWidth: number;
  readonly cellGap: number;
}

/**
 * "Guide density: Compact" (RELAY step 82e): rows of 52 px, 4 apart (a 40 px line of Larger text
 * fits inside the 4 px ring), and 7 px a minute (a 30-minute slot is 210 px, three hours 1,260).
 * The channel column takes what three hours leave of the same width.
 */
export const GUIDE_COMPACT: GuideLayout = {
  ...GUIDE_LAYOUT,
  rowHeight: 52,
  rowGap: 4,
  channelWidth: 460,
  minuteWidth: 7,
};

/** The grid's width for a view of `span` minutes: the channel column, then the timeline. */
export function guideWidth(span: number, layout: GuideLayout = GUIDE_LAYOUT): number {
  return layout.channelWidth + layout.channelGap + span * layout.minuteWidth;
}

/** The grid's height with `rows` rows in view: the header, then each row after its gap. */
export function guideHeight(rows: number, layout: GuideLayout = GUIDE_LAYOUT): number {
  return layout.headerHeight + rows * (layout.rowHeight + layout.rowGap);
}

/** The rows a grid of `height` px shows: its zone's `visibleRows` (at least 1). */
export function guideFits(height: number, layout: GuideLayout = GUIDE_LAYOUT): number {
  return Math.max(1, Math.floor((height - layout.headerHeight) / (layout.rowHeight + layout.rowGap)));
}
