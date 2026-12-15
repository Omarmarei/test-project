import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';

/**
 * Who is watching, for the header's "Who's watching?" (RELAY step 96u2, ux-pass F2): the live
 * screen's and Home's button is the viewer's circle, in its colour with its mark, as on the
 * picker's tile. Main carries no viewers' reader (it is in startup.js and the query worker), so
 * the viewer's entry is read raw.
 *
 * Main-safe: no `trim` or regex.
 */

export interface ViewerBadge {
  /** `null`: none given, so the mark is its place's number. */
  readonly name: string | null;
  /** Its place among the TV's viewers, from 1. */
  readonly place: number;
  /** 0 to 7 (`--color-viewer-*`). */
  readonly colour: number;
}

/** The circle's mark: a named viewer's first letter (a surrogate pair kept whole), else its place's number. */
export function viewerMark(name: string | null, place: string): string {
  if (name === null) return place;
  const first = name.charCodeAt(0);
  return (first >= 0xd800 && first <= 0xdbff ? name.substring(0, 2) : name.charAt(0)).toUpperCase();
}

/** Viewer `id`'s entry in `doc` as a badge; `null` when it has none. */
export function badgeOf(doc: unknown, id: string): ViewerBadge | null {
  const viewers = (doc as { viewers?: unknown }).viewers;
  if (!Array.isArray(viewers)) return null;
  for (let i = 0; i < viewers.length; i += 1) {
    const viewer = viewers[i] as { id?: unknown; name?: unknown; colour?: unknown } | null;
    if (typeof viewer !== 'object' || viewer === null || viewer.id !== id) continue;
    const { name, colour } = viewer;
    return {
      name: typeof name === 'string' && name !== '' ? name : null,
      place: i + 1,
      colour: typeof colour === 'number' && colour % 1 === 0 && colour >= 0 && colour < 8 ? colour : 0,
    };
  }
  return null;
}

export interface ViewerBadgeReader {
  /** The viewer watching (`null`: not read yet, or a read that failed: the button keeps its person). */
  readonly badge: ReadonlySignal<ViewerBadge | null>;
  /** Reads it again (a profile renamed here, or by another TV's sync). */
  read(): void;
}

export function createViewerBadge(engine: { profile(): Promise<LoadedProfile | null>; viewer(): Promise<string> }): ViewerBadgeReader {
  const badge = signal<ViewerBadge | null>(null);
  /** Bumps on each read: an older read's answer is dropped. */
  let seq = 0;
  return {
    badge,
    read(): void {
      seq += 1;
      const mine = seq;
      Promise.all([engine.profile(), engine.viewer()]).then(
        ([read, id]) => {
          if (mine === seq && read !== null) badge.value = badgeOf(read.doc, id);
        },
        (error: unknown) => console.warn('The viewer watching could not be read', error),
      );
    },
  };
}
