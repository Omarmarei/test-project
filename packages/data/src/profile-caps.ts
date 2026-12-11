/**
 * The profile's caps that the sync sections read when they load (`SECTION_LAYOUTS`; RELAY step
 * 80d3b1). They live here, importing nothing, because the profile's writers import the sync state
 * (to stamp each write), which imports the sync sections, which import the profile: a cap read
 * while that cycle loads must come from a module outside it. `profile.ts` re-exports them.
 */

/** Movies and episodes whose position is kept (architecture.md §1.3); a new one past this drops the one saved longest ago. */
export const MAX_PROGRESS = 500;

/** Shows whose last episode is kept (step 27c1); a new one past this drops the one saved longest ago. */
export const MAX_SHOWS = 200;

/**
 * Channels played last that are kept (step 28b2; 50 since step 92b, for the Live screen's "Recently
 * watched": Home's shelf still shows 20); a new one past this drops the one played longest ago.
 */
export const MAX_CHANNELS = 50;

/** Movies and shows watched that are kept (step 92c, watched.ts); a new one past this drops the one played longest ago. */
export const MAX_WATCHED = 200;
