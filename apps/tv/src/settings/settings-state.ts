import type { ReadonlySignal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { Navigator, Screen } from '@lablo/ui';
import type { LicenceView } from '../licence/licence-schedule';
import type { SourceDraft } from '../onboarding/form';
import type { LoadResult } from '../onboarding/loader';
import type { PairMatch, Pairing } from '../pairing/pair-state';
import { PAIR_SCREEN } from '../pairing/pair-state';
import type { BackupPage, BackupPageEngine, BackupPageHost } from './backup-state';
import { BACKUP_CONFIRM, BACKUP_SCREEN, createBackupPage } from './backup-state';
import type { ChannelEditor } from './channel-edit';
import { EDIT_SCREENS, createChannelEditor } from './channel-edit';
import type { EditedChannels } from './edited-channels';
import { CHANNELS_SCREEN, createEditedChannels } from './edited-channels';
import type { Groups, GroupsEngine } from './groups-state';
import { GROUP_SCREENS, createGroups } from './groups-state';
import type { LanguageChoice, LanguageOptions } from './language-choice';
import { LANGUAGE_SCREEN, createLanguageChoice } from './language-choice';
import type { Guides, GuidesEngine, GuidesOptions } from './guides-state';
import { createGuides } from './guides-state';
import type { Mapping, MappingEngine } from './mapping-state';
import { MAPPING_SCREEN, createMapping } from './mapping-state';
import type { ParentalAsk, ParentalPage, ParentalPageEngine } from './parental-page';
import { PARENTAL_SCREENS, createParentalPage } from './parental-page';
import type { PlayerSettings, PlayerSettingsOptions, PlayerSettingsRow } from './player-settings';
import type { RemindersHost, RemindersPage } from './reminders-page';
import { REMINDER_SCREENS, createRemindersPage } from './reminders-page';
import type { HelpersEngine, HelpersPage } from './helpers-page';
import { HELPER_SCREENS, createHelpersPage } from './helpers-page';
import { signal } from '@preact/signals';
import type { YourDataPage } from '../your-data/your-data';
import type { YourDataParts } from '../your-data/your-data-host';
import type { YourDataFile } from '../your-data/yourdata';
import { SUPPORT_EMAIL } from './help-text';
import { YOUR_DATA_SCREENS } from './your-data-screens';
import type { FollowsEngine, FollowsHost, FollowsPage } from './follows-page';
import { FOLLOW_SCREENS, createFollowsPage } from './follows-page';
import type { PrayerHost, PrayerPage } from './prayer-page';
import { PRAYER_CALC_SCREEN, PRAYER_REMOVE_SCREEN, PRAYER_SCREEN, PRAYER_TIME_SCREEN, createPrayerPage } from './prayer-page';
import { APPEARANCE_SCREEN, PLAYER_ACCESS_SCREEN, PLAYER_SETTINGS_SCREEN, createPlayerSettings } from './player-settings';
import type { SettingsItem } from './settings-items';
import { settingsOrder } from './settings-items';
import { LOGIN_SCREEN } from './source-login';
import type { SourceLoginOptions, SourcesEngine, SourcesList, SourcesOptions } from './sources-state';
import { SOURCE_MENU, SOURCE_REMOVE, SOURCE_RENAME, SOURCES_SCREEN, createSourcesList } from './sources-state';
import { ADD_SCREEN } from './source-add';
import type { ReportOptions, ReportRow } from './diag-report';
import { createReportRow } from './diag-report';
import type { ConnectionCheck, ConnectionOptions } from './connection-check';
import { CONNECTION_SCREEN, TEST_SCREEN, createConnectionCheck } from './connection-check';
import type { AboutPage } from './about-page';
import { DOC_SCREEN } from '../legal/doc-page';
import type { LegalLanguage } from '../legal/legal-text';
import { ABOUT_INFO_SCREEN, ABOUT_SCREEN, createAboutPage } from './about-page';
import type { HelpPage } from './help-page';
import { HELP_SCREEN, HELP_TOPIC_SCREEN, createHelpPage } from './help-page';
import type { TelemetrySwitch, TelemetrySwitchOptions } from './telemetry-switch';
import { createTelemetrySwitch } from './telemetry-switch';
import type { UnmatchedEngine, UnmatchedList } from './unmatched-state';
import { createUnmatchedList } from './unmatched-state';
import { settingsVisible } from './settings-window';

/**
 * The settings screen (RELAY step 22b2): opened by the live screen's header "Settings" button,
 * pushed on the live navigator. Two rows for now: "TV guides" (the guides screen, and from its
 * header "Channels without a guide", step 24c, whose OK on a channel opens the manual mapping's
 * picker, step 24e) and "Sources" (the sources and when they were updated, step 30c3a; its
 * header's "Add from your phone" opens the pairing screen, step 31c2a) and "Backup" (its on/off,
 * the backup code, a held backup's restore or replace, step 32d2b) and "Usage and crash reports"
 * (on or off, switched in place by OK, step 33b3: `telemetry-switch.ts`) and "Send a report to
 * support" (OK sends the diagnostics report, then the row shows its support code, step 33d2:
 * `diag-report.ts`) and "Channel groups" (the favourites lists and the live groups: move, hide, rename,
 * delete, a list's channels, step 35d: `groups-state.ts`) and "Channels" ("Clean channel names" and the
 * channels the user changed, step 36c: `edited-channels.ts`, its menu `channel-edit.ts`, which the
 * info bar's pencil opens over the player too) and "Parental control" (the PIN, "Lock adult
 * groups" and "Locked groups", step 38c1: `parental-page.ts`) and "Language" (a dialog of the
 * languages, step 38d2: `language-choice.ts`). The rows scroll, seven in view (step 38c1), in the
 * order of `settings-items.ts` (step 38d1: Sources first; the rows above are told in the order the
 * steps built them) and "Player" (the player's track languages, subtitle size and picture, step
 * 38d3: `player-settings.ts`) and "Check the connection" (the internet, each source's server and
 * the last stream, step 40a: `connection-check.ts`) and "Help" (short answers and the support
 * address, step 40c: `help-page.ts`, its words `help-text.ts`).
 * Back closes it.
 */

/** The settings screen's rows, in screen order (step 38d1: `settings-items.ts`, which the e2e helper reads too). */
export type { SettingsItem } from './settings-items';
export { SETTINGS_ITEMS } from './settings-items';

/** A settings row's height and the rows in view (step 39d: shared with the "Player" page). */
export { SETTINGS_ROW, SETTINGS_VISIBLE } from './settings-window';

/** The screens the settings put on the live navigator (the live screen paints them instead of its own). */
export const SETTINGS_SCREENS: readonly string[] = [
  'settings',
  'guides',
  'guide-menu',
  'guide-offset',
  'guide-matches',
  'guide-add',
  'unmatched',
  MAPPING_SCREEN,
  SOURCES_SCREEN,
  PAIR_SCREEN,
  LOGIN_SCREEN,
  SOURCE_MENU,
  SOURCE_REMOVE,
  SOURCE_RENAME,
  ADD_SCREEN,
  BACKUP_SCREEN,
  BACKUP_CONFIRM,
].concat(GROUP_SCREENS, [CHANNELS_SCREEN], EDIT_SCREENS, REMINDER_SCREENS, FOLLOW_SCREENS, [PRAYER_SCREEN, PRAYER_TIME_SCREEN, PRAYER_CALC_SCREEN, PRAYER_REMOVE_SCREEN], PARENTAL_SCREENS, [PLAYER_SETTINGS_SCREEN, PLAYER_ACCESS_SCREEN, APPEARANCE_SCREEN, LANGUAGE_SCREEN, CONNECTION_SCREEN, TEST_SCREEN, HELP_SCREEN, HELP_TOPIC_SCREEN, ABOUT_SCREEN, ABOUT_INFO_SCREEN, DOC_SCREEN], HELPER_SCREENS, YOUR_DATA_SCREENS);

/** "Licence" (step 72b): main's licence state, and its page (licence.js, main's host). */
export interface LicenceRow {
  readonly view: ReadonlySignal<LicenceView | null>;
  open(): void;
}

/** Whether the "Licence" row shows for `view`: a trial, a licence or the lock; not where the lock is off, nor before the state is known. */
export function licenceListed(view: LicenceView | null): boolean {
  return view !== null && view.state !== 'exempt';
}

export interface SettingsOptions extends Omit<GuidesOptions, 'openUnmatched' | 'engine'> {
  readonly nav: Navigator;
  readonly engine: GuidesEngine & UnmatchedEngine & MappingEngine & SourcesEngine & GroupsEngine & ParentalPageEngine;
  /** Makes the pairing screen on the live navigator (step 31c2a); without it Sources has no "Add" button. */
  readonly pairing?: (nav: Navigator, added: (draft: SourceDraft, result: LoadResult) => void) => Pairing;
  /** A source was added (from the phone, or on the TV: step 40f) or removed: the live screens read the catalogs and guides again. */
  readonly sourceAdded?: () => void;
  /** "Add a source" on the TV (step 40f, `SourcesOptions.add`); without it Sources has no such button. */
  readonly addSource?: SourcesOptions['add'];
  /** Runs a source's removal with the refreshes held (step 40f, main's `quiet`). */
  readonly quiet?: SourcesOptions['quiet'];
  /** Settings' backup page (step 32d2b); without it there is no "Backup" row. */
  readonly backup?: { readonly engine: BackupPageEngine; readonly host: BackupPageHost };
  /** The sources screen's login form's refresh (step 32d4b, `SourceLoginOptions.refresh`). */
  readonly refreshSource?: SourceLoginOptions['refresh'];
  /** Whether a source's last refresh failed because the storage is full (step 39s1, `SourcesOptions.storageFull`). */
  readonly storageFull?: (src: string) => boolean;
  /** The usage reports' switch (step 33b3); without it there is no "Usage and crash reports" row. */
  readonly telemetry?: TelemetrySwitchOptions;
  /** The app's version, shown on "About Lablo" (step 40d, main's `__APP_VERSION__`); without it the page shows none. */
  readonly version?: string;
  /** The legal text of "About Lablo": loads it in the language on show, and which that is; without it (tests) English's is in. */
  readonly legal?: { readonly load: () => Promise<unknown>; readonly language: () => LegalLanguage };
  /** The diagnostics report's send (step 33d2); without it there is no "Send a report to support" row. */
  readonly report?: ReportOptions;
  /** "Check the connection"'s online flag, last stream and servers' check (step 40a); without them there is no such row. */
  readonly connection?: ConnectionOptions;
  /** "Channel groups" changed the lists or the groups (step 35d): the live screen reads them again. */
  readonly listsChanged?: () => void;
  /** "Edit channel" or "Channels" changed the channels (step 36c): the live screen reads them again. */
  readonly channelsChanged?: () => unknown;
  /** The PIN pad (step 38c1, main.js's parental control); without it there is no "Parental control" row. */
  readonly pad?: ParentalAsk;
  /** "Parental control" changed the locks (step 38c1): the live, movies, series, search and Home screens read again. */
  readonly locksChanged?: () => void;
  /** The platform's lifecycle: "Parental control" asks the PIN again after the app was hidden. */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  /** The app's language (step 38d2, main's switch); without it there is no "Language" row. */
  readonly language?: LanguageOptions;
  /** The player's languages, subtitle size and picture (step 38d3, main's), and the theme (step 82b); without them there is no "Player" or "Appearance" row. */
  readonly player?: PlayerSettingsOptions;
  /** Main's reminders (step 68b2, its store); without them there is no "Reminders" row. */
  readonly reminders?: RemindersHost;
  /** Whether the guide can open (step 96s: the live list is in, with a channel): "Reminders" with none has a button to it; without it, none. */
  readonly guideReady?: () => boolean;
  /** "My teams" (step 68d1): the engine's guide scan with the profile; without it there is no row. `host`: a match's details (step 68d2). */
  readonly follows?: { readonly engine: FollowsEngine; readonly host?: FollowsHost };
  /** "Prayer times" (step 69e1): main's prayer store and the city picker's host; without them there is no row. */
  readonly prayer?: PrayerHost;
  /** "Licence" (step 72b): main's licence state and page; without it there is no row. */
  readonly licence?: LicenceRow;
  /** "Phone remote" (step 78a1): opens its screen (remote.js, main's host); without it there is no row. */
  readonly remote?: { open(): void };
  /** "Family helpers" (step 79a2): the phones kept as helpers, read and removed through the data engine; without it there is no row. */
  readonly helpers?: HelpersEngine;
  /** "Your data" (legal run, Task 11): what the server keeps and its erase, the reports' and the backup's erase, and the wipe; without it there is no row. */
  readonly yourData?: Omit<YourDataParts, 'email'>;
  /** yourdata.js's loader (main's `loadYourData`: only main.js may hold a lazy file's `import()`); without it there is no row. */
  readonly loadYourData?: () => Promise<YourDataFile>;
  /** "Who's watching?" (step 81c3): main's start again, where the start asks; given only while the TV has more than one viewer, else no row. */
  readonly viewers?: { open(): void };
  /** "Viewers" (step 81d1): opens the page (startup.js, main's host); without it there is no row. */
  readonly viewerList?: { open(kids?: { closed(): void }): void };
}

/** "Your data" once yourdata.js is in: its page and the component that draws it. */
export interface YourDataShown {
  readonly page: YourDataPage;
  readonly Screen: YourDataFile['YourDataPageScreen'];
}

export interface Settings {
  readonly guides: Guides;
  /** The sources screen (step 30c3a). */
  readonly sources: SourcesList;
  /** "Channels without a guide" (step 24c). */
  readonly unmatched: UnmatchedList;
  /** The manual mapping's picker (step 24e): from a channel without a guide, or from the programme details. */
  readonly mapping: Mapping;
  /** The pairing screen (step 31c2a), when the app can pair. */
  readonly pairing: Pairing | null;
  /** The backup page (step 32d2b), when the app has one. */
  readonly backup: BackupPage | null;
  /** The usage reports' switch (step 33b3), when the app has one. */
  readonly telemetry: TelemetrySwitch | null;
  /** The diagnostics report's row (step 33d2), when the app has one. */
  readonly report: ReportRow | null;
  /** "Check the connection" (step 40a), when the app gives its online flag and last stream. */
  readonly connection: ConnectionCheck | null;
  /** "Help" (step 40c): always there. */
  readonly help: HelpPage;
  /** "About Lablo" (step 40d): always there. */
  readonly about: AboutPage;
  /** "Channel groups" (step 35d). */
  readonly groups: Groups;
  /** "Edit channel" (step 36c): from "Channels", or over the player (the info bar's pencil). */
  readonly channel: ChannelEditor;
  /** "Channels" (step 36c). */
  readonly channels: EditedChannels;
  /** "Parental control" (step 38c1), when the app gives the PIN pad. */
  readonly parental: ParentalPage | null;
  /** "Language" (step 38d2), when the app gives its switch. */
  readonly language: LanguageChoice | null;
  /** "Player" (step 38d3), when the app gives the player's values. */
  readonly player: PlayerSettings | null;
  /** "Reminders" (step 68b2), when the app gives its reminders. */
  readonly reminders: RemindersPage | null;
  /** "My teams" (step 68d1), when the app gives its engine for it. */
  readonly follows: FollowsPage | null;
  /** "Prayer times" (step 69e1), when the app gives its store and picker. */
  readonly prayer: PrayerPage | null;
  /** "Family helpers" (step 79a2), when the app gives its engine for it. */
  readonly helpers: HelpersPage | null;
  /** "Your data" (legal run, Task 11), when the app gives its host. */
  readonly yourData: ReadonlySignal<YourDataShown | null>;
  /** The settings screen's rows, as at the last opening (step 72b: "Licence" while `licenceListed`, on top in the trial or the lock, step 96d): `settingsOrder` of `SETTINGS_ITEMS`, "Backup" only with its page, "Usage and crash reports" only with its switch, "Send a report to support" only with its send, "Check the connection" only with its options, "Parental control" only with the pad, "Player" and "Appearance" (step 82b) only with the player's values, "Language" only with the switch, "Reminders" only with main's reminders, "Phone remote" only with its host (step 78a1), "Family helpers" only with its engine (step 79a2), "Who's watching?" only with main's switch (step 81c3). */
  readonly items: readonly SettingsItem[];
  /**
   * The settings list's screen as last opened (step 72b): the live screen paints the list under
   * licence.js's loading screen, where the navigator's top is that loading screen.
   */
  readonly list: Screen | null;
  /** Opens the settings screen. */
  open(): void;
  /**
   * Opens the settings screen on `item`'s row, then its page over it, so Back lands on the row
   * ("Welcome back"'s end: Sources, step 32d4b, or Guides, 32d4c; a tip's "Show me", step 96i2).
   * A row not listed now opens the list alone. `row`: "Player"'s page opens on that row ("Sleep
   * timer", the "Still watching?" tip's "Show me", step 96i3).
   */
  openItem(item: SettingsItem, row?: PlayerSettingsRow): void;
  dispose(): void;
}

export function createSettings(options: SettingsOptions): Settings {
  const { nav } = options;
  const mapping = createMapping({
    nav,
    engine: options.engine,
    refreshNow: options.refreshNow,
    // The list and the guides' counts read again; the live screen and the guide hear from the scheduler.
    mapped: () => {
      unmatched.reload();
      guides.matchesChanged();
    },
    platform: options.platform,
    find: options.find,
    now: options.now,
  });
  const unmatched = createUnmatchedList({ nav, engine: options.engine, map: (target) => mapping.open(target) });
  const guides = createGuides({ ...options, openUnmatched: () => unmatched.open() });
  const pairing =
    options.pairing === undefined
      ? null
      : options.pairing(nav, () => {
          sources.reload();
          options.sourceAdded?.();
        });
  // The login form (step 32d4b): the settings' keyboard, and the save's refresh when the app gives one.
  const login: SourceLoginOptions = { platform: options.platform, find: options.find, now: options.now, refresh: options.refreshSource };
  const storageFull = options.storageFull;
  const sources = createSourcesList(
    pairing === null
      ? { nav, engine: options.engine, login, storageFull, add: options.addSource, changed: options.sourceAdded, quiet: options.quiet }
      : { nav, engine: options.engine, addFromPhone: () => pairing.open(), login, storageFull, add: options.addSource, changed: options.sourceAdded, quiet: options.quiet },
  );
  const backup = options.backup === undefined ? null : createBackupPage({ nav, engine: options.backup.engine, host: options.backup.host });
  const telemetry = options.telemetry === undefined ? null : createTelemetrySwitch(options.telemetry);
  const report = options.report === undefined ? null : createReportRow(options.report);
  const connection = options.connection === undefined ? null : createConnectionCheck(nav, options.engine, options.connection, report);
  // Help's pages do their step as the settings' own rows do (step 96r2), and the support topic follows the report's row.
  const help = createHelpPage({
    nav,
    report: report === null ? null : report.state,
    act: (action) => (items.indexOf(action) === -1 ? null : () => choose(action)),
    listed: (row) => listed().indexOf(row) !== -1,
  });
  const licenceRow = options.licence;
  const about = createAboutPage({
    nav,
    texts: options.legal?.load,
    language: options.legal?.language,
    version: options.version,
    tvId: () => {
      const view = licenceRow === undefined ? null : licenceRow.view.value;
      return view === null ? undefined : view.tvId;
    },
  });
  const groups = createGroups({ nav, engine: options.engine, changed: options.listsChanged, platform: options.platform, find: options.find, now: options.now });
  const channel = createChannelEditor({ nav, engine: options.engine, changed: options.channelsChanged, platform: options.platform, find: options.find, now: options.now, pad: options.pad });
  const channels = createEditedChannels({ nav, engine: options.engine, editor: channel, changed: options.channelsChanged });
  const pad = options.pad;
  // The PIN's check by phone (step 38c4): the same pairing screen, in its check mode.
  const phone = pairing === null ? undefined : (matches: PairMatch, matched: () => void) => pairing.check(matches, matched);
  const viewerList = options.viewerList;
  const parental =
    pad === undefined
      ? null
      : createParentalPage({ ...(viewerList === undefined ? {} : { kids: (closed: () => void) => viewerList.open({ closed }) }), nav, engine: options.engine, pad, changed: options.locksChanged, lifecycle: options.lifecycle, platform: options.platform, find: options.find, now: options.now, phone });
  const language = options.language === undefined ? null : createLanguageChoice(nav, options.language);
  const player = options.player === undefined ? null : createPlayerSettings(nav, options.player);
  // "Open the guide" (step 96s): Settings' list closes, then the Guide key's own way from what is under it (Home closes first; the live list opens it).
  const guide =
    options.guideReady === undefined
      ? {}
      : {
          guide: {
            ready: options.guideReady,
            open: () => {
              nav.pop();
              nav.handle('GUIDE');
            },
          },
        };
  const reminders = options.reminders === undefined ? null : createRemindersPage({ nav, engine: options.engine, reminders: options.reminders, ...guide });
  const follows = options.follows === undefined ? null : createFollowsPage({ nav, engine: options.follows.engine, platform: options.platform, find: options.find, ...(options.follows.host === undefined ? {} : { host: options.follows.host }) });
  const prayer = options.prayer === undefined ? null : createPrayerPage(nav, options.prayer);
  const licence = options.licence;
  const remote = options.remote;
  const helpers = options.helpers === undefined ? null : createHelpersPage(nav, options.helpers, options.remote);
  // "Your data" (legal run, Task 11): yourdata.js, loaded the first time the row opens.
  const yourDataParts = options.loadYourData === undefined ? undefined : options.yourData;
  const loadYourDataFile = options.loadYourData;
  const yourData = signal<YourDataShown | null>(null);
  let yourDataAsked = false;
  /** Settings was disposed: a file that comes in after is dropped. */
  let disposed = false;
  const openYourData = (): void => {
    const shown = yourData.peek();
    if (shown !== null) return shown.page.open();
    if (yourDataParts === undefined || loadYourDataFile === undefined || yourDataAsked) return;
    yourDataAsked = true;
    loadYourDataFile().then(
      (file) => {
        if (disposed) return;
        const page = file.createYourDataPage(nav, file.yourDataHost({ ...yourDataParts, email: SUPPORT_EMAIL }));
        yourData.value = { page, Screen: file.YourDataPageScreen };
        page.open();
      },
      (error: unknown) => {
        yourDataAsked = false;
        console.warn('yourdata.js could not be loaded', error);
      },
    );
  };
  const viewers = options.viewers;
  // The rows: worked out at each opening ("Licence" follows the licence's state, step 72b).
  // In the trial or the lock "Licence" is on top (step 96d, T3).
  const listed = (): SettingsItem[] => {
    const view = licence === undefined ? null : licence.view.peek();
    return settingsOrder(
      (item) =>
        (item !== 'licence' || licenceListed(view)) &&
        (item !== 'backup' || backup !== null) &&
        (item !== 'telemetry' || telemetry !== null) &&
        (item !== 'report' || report !== null) &&
        (item !== 'connection' || connection !== null) &&
        (item !== 'parental' || parental !== null) &&
        (item !== 'player' || player !== null) &&
        (item !== 'appearance' || player !== null) &&
        (item !== 'language' || language !== null) &&
        (item !== 'reminders' || reminders !== null) &&
        (item !== 'follows' || follows !== null) &&
        (item !== 'prayer' || prayer !== null) &&
        (item !== 'remote' || remote !== undefined) &&
        (item !== 'helpers' || helpers !== null) &&
        (item !== 'yourData' || yourDataParts !== undefined) &&
        (item !== 'viewers' || viewers !== undefined) &&
        (item !== 'viewerList' || viewerList !== undefined),
      view !== null && (view.state === 'trial' || view.state === 'locked'),
    );
  };
  let items = listed();
  let list: Screen | null = null;
  const open = (): void => {
    items = listed();
    list = nav.push({
      id: 'settings',
      zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: items.length, visible: settingsVisible(items) }],
      onSelect: (focus) => {
        const item = items[focus.index];
        if (item !== undefined) choose(item);
      },
    });
    // The usage reports' row shows the stored switch, read again at each opening.
    telemetry?.read();
    // The report's row starts again: a code shown at the last opening is gone.
    report?.opened();
  };
  /** Opens `item`'s page (its row's OK). */
  const choose = (item: SettingsItem, row?: PlayerSettingsRow): void => {
    if (item === 'guides') guides.open();
    else if (item === 'sources') sources.open();
    else if (item === 'backup') backup?.open();
    else if (item === 'telemetry') telemetry?.press();
    else if (item === 'report') report?.press();
    else if (item === 'connection') connection?.open();
    else if (item === 'help') help.open();
    else if (item === 'about') about.open();
    else if (item === 'groups') groups.open();
    else if (item === 'channels') channels.open();
    else if (item === 'parental') parental?.open();
    else if (item === 'player') player?.open(row);
    else if (item === 'appearance') player?.openAppearance();
    else if (item === 'language') language?.open();
    else if (item === 'reminders') reminders?.open();
    else if (item === 'follows') follows?.open();
    else if (item === 'prayer') prayer?.open();
    else if (item === 'licence') licence?.open();
    else if (item === 'remote') remote?.open();
    else if (item === 'helpers') helpers?.open();
    else if (item === 'yourData') openYourData();
    else if (item === 'viewers') viewers?.open();
    else if (item === 'viewerList') viewerList?.open();
  };
  return {
    guides,
    sources,
    unmatched,
    mapping,
    pairing,
    backup,
    telemetry,
    report,
    connection,
    help,
    about,
    groups,
    channel,
    channels,
    parental,
    language,
    player,
    reminders,
    follows,
    prayer,
    helpers,
    yourData,
    get items() {
      return items;
    },
    get list() {
      return list;
    },
    open,
    openItem(item, row): void {
      open();
      const index = items.indexOf(item);
      // A row not listed now (its feature off): the list alone.
      if (index === -1) return;
      // Back from the page lands on its row.
      nav.top.focus('items', index);
      choose(item, row);
    },
    dispose: () => {
      guides.dispose();
      sources.dispose();
      unmatched.dispose();
      mapping.dispose();
      pairing?.dispose();
      backup?.dispose();
      telemetry?.dispose();
      report?.dispose();
      connection?.dispose();
      groups.dispose();
      channel.dispose();
      channels.dispose();
      parental?.dispose();
      reminders?.dispose();
      follows?.dispose();
      prayer?.dispose();
      helpers?.dispose();
      disposed = true;
      yourData.peek()?.page.dispose();
    },
  };
}
