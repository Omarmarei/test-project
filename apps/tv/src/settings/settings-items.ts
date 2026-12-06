/**
 * The settings screen's rows by id, in screen order (RELAY step 38d1): what the viewer sets up
 * first comes first (the sources, their guides, the groups and channels, then the reminders, step
 * 68b2, "My teams", step 68d1: the viewer's own lists, and "Prayer times", step 69e1), then who may watch
 * what and the TV's viewers ("Viewers", step 81d1), then how the player plays (step 38d3) and how the app looks ("Appearance", step 82b), then the app's language (step 38d2), then "Phone
 * remote" (step 78a1) and "Trusted phones" (step 79a2), then the app's own matters (the backup, the reports, "Check the connection" before the report to support,
 * step 40a, "Help", step 40c, and "About Lablo", step 40d), then "Licence" (step 72b): it shows
 * only while a rule locks the TV or it has a licence, so it moves no other row. Then "Who's
 * watching?" (step 81c3), last: it shows only while the TV has more than one viewer.
 *
 * This file imports nothing, so the e2e helper (`e2e/settings-rows.ts`) reads the order from here
 * and addresses a row by its id: a new row, or a new order, moves no test.
 */

export type SettingsItem = 'sources' | 'guides' | 'groups' | 'channels' | 'reminders' | 'follows' | 'prayer' | 'parental' | 'viewerList' | 'player' | 'appearance' | 'language' | 'remote' | 'helpers' | 'backup' | 'telemetry' | 'connection' | 'report' | 'help' | 'about' | 'licence' | 'viewers';

export const SETTINGS_ITEMS: readonly SettingsItem[] = ['sources', 'guides', 'groups', 'channels', 'reminders', 'follows', 'prayer', 'parental', 'viewerList', 'player', 'appearance', 'language', 'remote', 'helpers', 'backup', 'telemetry', 'connection', 'report', 'help', 'about', 'licence', 'viewers'];
