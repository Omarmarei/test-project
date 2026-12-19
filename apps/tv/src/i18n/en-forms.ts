/**
 * The source form's and the backup restore's English words, which only setup (onboarding.js) and
 * Settings (settings.js) read (RELAY step 102d3, for room in main.js). Two lazy files read them, so
 * they are a lazy file of their own, en-forms.js, which main asks for beside each of the two and
 * adds to the app's English (`addEnglish` in ./loaded.ts). The name field's label (`field.name`,
 * which the favourites panel reads too) stays in ./en.ts. ./en-licence.test.ts checks by the
 * sources which file reads each key. Arabic keeps every key in ./ar.ts.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_FORMS = {
  // Onboarding's form (step 13), which Settings › Sources shares.
  'onboarding.typeHint': 'Press OK on a field to type, and OK again when you are done.',
  'onboarding.add': 'Add source',
  'loading.edit': 'Edit details',
  // Settings' backup row, which setup's "Restore with a code" names.
  'settings.backup': 'Backup',

  // The source form's fields.
  'field.server': 'Server address',
  // Step 96f1 (S2): an example address (an argument, so it is isolated in Arabic).
  'field.serverHint': 'For example: {example}. {scheme} is added if you leave it out.',
  'field.username': 'Username',
  'field.password': 'Password',
  'field.playlist': 'Playlist link',
  'field.linkHint': 'Starts with {http} or {https}',
  'field.epg': 'TV guide link (optional)',
  'field.epgHint': 'If your provider gave you one',
  'field.nameHint': 'Shown in your list of sources',
  'field.required': 'Fill this in',
  'field.url': 'Enter a link that starts with {http} or {https}',
  'field.spaces': "A link can't contain spaces",

  // Restoring a backup (RELAY step 32d2b): Settings' backup page and setup's "Restore with a code".
  'backup.restoreConfirm': 'Restore',
  'backup.restoreFailed': "Couldn't reach the server. Check your internet connection and try again.",
  'backup.restoreNewer': 'This backup was made by a newer version of Lablo. Update Lablo, then restore it.',
  'backup.restoreOther': "It couldn't be restored. Nothing on this TV was changed.",
} as const;

/** The keys of en-forms.js's words: part of the app's `MessageKey` (./en.ts). */
export type FormsKey = keyof typeof EN_FORMS;
