/**
 * The developer gallery's English (RELAY steps 11b and 23b): only the developer screens read
 * these keys, and they are in the test copy and the dev server alone (`STORE_SWAPS`, step 35b), so
 * main.js (./en.ts) doesn't carry them (legal Task 13 needed the room). dev/dev-screens.tsx adds
 * them when it loads (`addEnglish`); the other languages keep theirs in their own files.
 */
export const EN_GALLERY = {
  'gallery.title': 'Components',
  'gallery.channelCount': '{n, plural, one {# channel} other {# channels}}',
  'gallery.selected': 'Selected: {what}',
  'gallery.pressOk': 'Press OK on any item',
  'gallery.guideTitle': 'TV guide',
  'gallery.continueWatching': 'Continue watching',
  'gallery.status': 'Progress and status',
  'gallery.loading': 'Loading channels',
  'gallery.guideUpdated': 'Guide updated',
  'gallery.timeline': 'Media timeline',
  'gallery.playMessage': 'Playback arrives with the player. This is the Dialog component.',
} as const;

export type GalleryKey = keyof typeof EN_GALLERY;
