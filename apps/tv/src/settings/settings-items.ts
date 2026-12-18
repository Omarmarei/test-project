/**
 * The settings screen's rows by id, in sections (RELAY step 96d, G1): "Channels" (the sources,
 * their guides, the groups and channels), "Watching" (the player, "Appearance" and the language),
 * "Family" (the profiles, "Who's watching?" under them, and parental control), "Extras" (the
 * reminders, "My teams", "Prayer times", "Phone remote" and "Family helpers"), "Help and support"
 * (Help, "Check the connection" and the report to support) and "This TV" (the backup, the usage
 * reports, "Licence" and "About Lablo"). Rows that hide ("Licence" where the lock is off, "Who's
 * watching?" with one viewer, a row whose page the app doesn't give) leave their section's place.
 *
 * During the trial or the lock "Licence" is its own row above the first section (T3), so "Buy"
 * is one key away; once a licence is bought it sits in "This TV".
 *
 * This file imports nothing, so the e2e helper (`e2e/settings-rows.ts`) reads the order from here
 * and addresses a row by its id: a new row, or a new order, moves no test.
 */

export type SettingsItem = 'sources' | 'guides' | 'groups' | 'channels' | 'reminders' | 'follows' | 'prayer' | 'parental' | 'viewerList' | 'player' | 'appearance' | 'language' | 'remote' | 'helpers' | 'backup' | 'telemetry' | 'connection' | 'report' | 'help' | 'about' | 'licence' | 'viewers' | 'yourData';

/** A section's id: its heading is `settings.section.<id>`. */
export type SettingsSection = 'channels' | 'watching' | 'family' | 'extras' | 'help' | 'tv';

export const SETTINGS_SECTIONS: ReadonlyArray<{ readonly id: SettingsSection; readonly items: readonly SettingsItem[] }> = [
  { id: 'channels', items: ['sources', 'guides', 'groups', 'channels'] },
  { id: 'watching', items: ['player', 'appearance', 'language'] },
  { id: 'family', items: ['viewerList', 'viewers', 'parental'] },
  { id: 'extras', items: ['reminders', 'follows', 'prayer', 'remote', 'helpers'] },
  { id: 'help', items: ['help', 'connection', 'report'] },
  { id: 'tv', items: ['backup', 'telemetry', 'licence', 'yourData', 'about'] },
];

/** Every row, the sections one after another. */
export const SETTINGS_ITEMS: readonly SettingsItem[] = SETTINGS_SECTIONS.reduce<SettingsItem[]>((all, section) => all.concat(section.items), []);

/** The rows `shown` in screen order: with `licenceTop` (the trial or the lock), "Licence" first. The app's list and the e2e helper both call it. */
export function settingsOrder(shown: (item: SettingsItem) => boolean, licenceTop: boolean): SettingsItem[] {
  const order = SETTINGS_ITEMS.filter(shown);
  return licenceTop && order.indexOf('licence') >= 0 ? (['licence'] as SettingsItem[]).concat(order.filter((item) => item !== 'licence')) : order;
}

/** Row `index`'s section in `list`; none for "Licence" on top (it is first only there) or past the end. */
export function settingsSection(list: readonly SettingsItem[], index: number): SettingsSection | null {
  const item = list[index];
  if (item === undefined || (item === 'licence' && index === 0)) return null;
  for (const section of SETTINGS_SECTIONS) if (section.items.indexOf(item) >= 0) return section.id;
  return null;
}

/** The heading drawn above row `index` in a window from `from`: its section's, at the section's first row and at the window's first, so the rows in view always say where they are. */
export function settingsHeading(list: readonly SettingsItem[], index: number, from: number): SettingsSection | null {
  const section = settingsSection(list, index);
  return section !== null && (index === from || settingsSection(list, index - 1) !== section) ? section : null;
}
