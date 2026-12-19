/**
 * The prayer alerts' English words, which only prayer.js reads (RELAY step 102d3, for room in
 * main.js: the alerts' clock went to prayer.js in step 96a, its words stayed). prayer.js carries
 * them and adds them to the app's English when it opens (`openPrayer`: `addEnglish` in
 * ./loaded.ts), as search.js adds its own (./en-search.ts), so they cost main.js nothing. The
 * prayers' names (`prayer.*`, which Settings reads too) and Ramadan's countdowns stay in ./en.ts.
 * ./en-licence.test.ts checks by the sources which file reads each key. Arabic keeps every key in
 * ./ar.ts.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_PRAYER = {
  // A prayer's card (step 69e2b): what the alert did, and its one button.
  'prayerAlert.notice': 'Prayer time: {time} in {city}',
  'prayerAlert.ok': 'OK',
  'prayerAlert.paused': 'Prayer time: {time} in {city}. Paused until {until}',
  'prayerAlert.muted': 'Prayer time: {time} in {city}. Sound off until {until}',
  'prayerAlert.pausedVoice': 'Prayer time: {time} in {city}. Paused until {until}: muting would silence Voice Guide too',
  'prayerAlert.pausedNoMute': "Prayer time: {time} in {city}. Paused until {until}: this TV can't mute Lablo alone",
  'prayerAlert.resume': 'Resume now',
  'prayerAlert.soundOn': 'Sound on',
} as const;

/** The keys of prayer.js's words: part of the app's `MessageKey` (./en.ts). */
export type PrayerKey = keyof typeof EN_PRAYER;
