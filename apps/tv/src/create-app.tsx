import type { ReadonlySignal } from '@preact/signals';
import { computed, effect, signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { render } from 'preact';
import type { CatalogItem, ContentKey, DeviceTier, SearchHit } from '@lablo/core';
import type { DeviceInfo, Platform, PlatformOptions } from '@lablo/platform-api';
import { normalizeLang } from '@lablo/core';
import type { BackupCallRequest, DiagSendResult, LastChannel, LoadedProfile } from '@lablo/data';
import type { TvAnswers } from '@lablo/data/client';
import { answeredYes, saidYes } from '@lablo/data/client';
import { followsOf, prayerOf, prayerOffOf, sameFollow, tipsShownOf, titleFollow, trialWarnedOf } from '@lablo/data/client';
import type { Language, Navigator, Viewport } from '@lablo/ui';
import { setScreenKeyboardLabels, setScreenKeyboardPhone, sharedScreenKeyboard } from '@lablo/ui';
import { answersOf, backupRequest } from './backup/backup-request';
import { createBackupSchedule } from './backup/backup-schedule';
import { applySync } from './sync/sync-apply';
import { createSyncSchedule } from './sync/sync-schedule';
import { lookupRequest } from './backup/lookup-request';
import { createConfigSchedule } from './data/config-schedule';
import { createLicenceSchedule, licencePolicyOf, localStore } from './licence/licence-schedule';
import { heldPolicy, keepTrialAsk, readTrialAsk, trialWeeks, trialWeeksUnknown } from './licence/trial-question';
import { startTrialWarn } from './licence/licence-warn';
import { createTipBudget } from './tips/tip-budget';
import type { PrayerOfferId } from './tips/prayer-market';
import { offeredPrayer, prayerMarket, prayerOfferFor } from './tips/prayer-market';
import type { PrayerOffer, TipsFile, WelcomeCard } from './tips/tips';
import { WHATS_NEW, whatsNewEntry, whatsNewId } from './tips/whats-new';
import type { CityChoice } from './cities/city-picker';
import type { LicenceLock } from './licence/licence-lock';
import { createLicenceLock } from './licence/licence-lock';
import type { DataEngine, SourceFacts } from './data/engine';
import { chosenUrl, plainUrl, readApiBase, readChosen, readNeverOnline, readRestored, readScreen, restartUrl } from './data/params';
import { createRefreshHold } from './data/refresh-hold';
import type { RefreshScheduler } from './data/refresh-scheduler';
import { createRefreshScheduler } from './data/refresh-scheduler';
import { createStorageState } from './data/storage-state';
import type { CitiesFile } from './cities/cities';
import type { CityPickerHost } from './lazy/cities-file';
import { createCitiesLoader, createCityPickerHost } from './lazy/cities-file';
import type { LicenceFileHostOptions } from './lazy/licence-file';
import { createLicenceFileHost } from './lazy/licence-file';
import { loadOnboarding } from './lazy/onboarding-file';
import { loadPrayerWhenOn } from './lazy/prayer-file';
import type { TipOffers } from './lazy/tips-file';
import { TIP_ACTIONS, createTipOffers } from './lazy/tips-file';
import { TipStripRoot, createTipStrip } from './lazy/tip-strip';
import type { RemoteFileHost, RemoteFileHostOptions } from './lazy/remote-file';
import { createRemoteFileHost, remoteKeys, remoteLineup, remoteSearch } from './lazy/remote-file';
import { createHelperLink, linkedHelpers } from './lazy/helper-link';
import type { SearchHost, SearchHostOptions } from './lazy/search-file';
import { createSearchHost } from './lazy/search-file';
import type { ViewersHostOptions } from './lazy/startup-file';
import { createViewersHost, startUnasked } from './lazy/startup-file';
import type { StartupFile } from './startup/startup';
import type { YourDataFile } from './your-data/yourdata';
import { HelperMarkRoot, loadMarkOnConnect } from './lazy/helper-mark-root';
import { serveHelpers } from './lazy/helper-serve';
import { createLazyFile } from './lazy/lazy-file';
import type { LoadedSettings, StartPinCheck, loadSettings, openPinCheck } from './settings/settings';
import type { SettingsOptions } from './settings/settings-state';
import { afterPaint } from './data/after-paint';
import { mark } from './marks';
import { createAppDataEngine } from './data/workers';
import type { Languages } from './i18n';
import { appI18n, hasLanguage, loadLanguage } from './i18n';
import { loadLegal } from './legal/legal-files';
import { introOn, showDevScreen, tourOn, whatsNewFixture } from './dev/dev-screens';
import type { AlertApp } from './alerts/AlertApp';
import { ALERT_PRIORITY, createAlertHost } from './alerts/alert-host';
import type { GateApp } from './gate/GateApp';
import { createGate, noticesShownOf, refusalFor } from './gate/gate-state';
import type { FoundChannel, Live } from './live/live-state';
import { createLive } from './live/live-state';
import { createViewerBadge } from './live/viewer-badge';
import type { Guide } from './guide/guide-state';
import { GUIDE_SCREEN, createGuide, guideFromPlayer } from './guide/guide-state';
import { NOW_SCREEN } from './guide/now-menu';
import { FAVOURITES_SCREEN, NEW_LIST_SCREEN, createFavouriteMenu } from './player/favourite-menu';
import type { Movies } from './movies/movies-state';
import { MOVIES_SCREEN, SERIES_SCREEN, createMovies, selectSeries } from './movies/movies-state';
import { episodePlay } from './shows/episode-play';
import { SHOW_SCREEN, createShowDetails } from './shows/show-details';
import { MOVIE_SCREEN, createMovieDetails, movieFacts, movieRequest } from './movies/movie-details';
import type { ResumePoint } from './movies/movie-progress';
import { createMovieProgress } from './movies/movie-progress';
import { SEARCH_SCREEN } from './search/search-id';
import type { Home } from './home/home-state';
import { HOME_DETAILS, HOME_SCREEN, createHome } from './home/home-state';
import type { HomeMore } from './home/home-more';
import { MORE_HIDDEN, REMOTE_USED, moreTiles } from './home/home-more';
import { createOffered, offeredSync } from './data/offered';
import { createEngineLoader } from './onboarding/engine-loader';
import type { SourceDraft } from './onboarding/form';
import type { LoadResult, SourceLoader } from './onboarding/loader';
import type { OnboardingFile } from './onboarding/onboarding';
import type { Onboarding, OnboardingAnswer } from './onboarding/onboarding-state';
import type { Pairing } from './pairing/pair-state';
import { createPairing } from './pairing/pair-state';
import type { PairPage } from './pairing/PairPage';
import { appPlayer, trackPreferences } from './player/app-player';
import { catchupRequest, heldProgramme, startOverProgramme } from './player/catchup';
import { createLastPlay } from './player/last-play';
import { appearance } from './player/appearance';
import { createPlayerMemory, railRefOf } from './player/player-memory';
import { createReminderClock } from './reminders/reminder-clock';
import { createReminderStore } from './reminders/reminder-store';
import type { PrayerFile } from './prayer/prayer';
import { civilDay, createPrayerStore, isRamadan } from './prayer/prayer-store';
import { shownHijri } from './prayer/hijri-date';
import { createFollowReminders } from './reminders/follow-reminders';
import { foundOf, watchFound, watchReminder } from './reminders/reminder-watch';
import type { DetailsFollow, DetailsReminders } from './guide/programme-details';
import { DETAILS_SCREEN } from './guide/programme-details';
import type { ArchiveProgramme } from './player/catchup';
import { playTuning } from './player/play-tuning';
import type { Player } from './player/player-state';
import type { Rect } from '@lablo/player';
import type { LiveAppProps } from './live/LiveApp';
import { networkReturns } from './player/network-return';
import { createPlayer } from './player/player-state';
import { createStage, setPlayerChrome, setPreviewChrome } from './player/stage';
import { offeredLanguage } from './onboarding/languages';
import type { LifecycleSource } from './parental/parental';
import { createParental } from './parental/parental';
import type { TermsHost } from './onboarding/agree';
import type { AgreeDue } from './onboarding/questions';
import { abroadDue, agreeDue, missingQuestions } from './onboarding/questions';
import { answerEdit, readStartProfile, startPoint } from './onboarding/start';
import { createCrashReporter, listenForCrashes } from './telemetry/crash-state';
import { appStartEvent, capabilityEvent, deviceProbes, diagParts } from './telemetry/telemetry-events';
import { onboardingSends } from './telemetry/onboarding-sends';
import { createTelemetry } from './telemetry/telemetry-state';
import { createFunnel, licenceStep, recordPlayer, recordRefresh, tipEvent } from './telemetry/usage-events';
import { installTestHook } from './test-hook';

/** The views `createApp` draws its screens with: the TV's (main.tsx) or, from step 103, the touch app's. */
export interface AppViews {
  /** The live screen, with the guide, home, movies, series, search and the player over it. */
  readonly Live: ComponentType<LiveAppProps>;
  /** The start's spinner, until its screen is ready (step 102b). */
  readonly Starting: ComponentType;
  /** The alerts over every screen (step 62a). */
  readonly Alerts: typeof AlertApp;
  /** The gate over every screen (step 30c2a). */
  readonly Gate: typeof GateApp;
  /** Setup's "Add it from your phone" page (onboarding's own screens are `files.onboarding`'s). */
  readonly PairPage: typeof PairPage;
  /** The lazy files with the other screens. */
  readonly files: AppFiles;
}

/**
 * The lazy files that bring the rest of the views' screens (RELAY step 102b): each makes what
 * its host needs, loading the file the first time it is asked. The TV's are main.tsx's
 * `import()`s, so a touch app's bundle carries none of the TV's files (main.js holds every
 * `import()` of a lazy file, tools/build/src/amd-loader.ts).
 */
export interface AppFiles {
  /** Setup's screens (onboarding.js). */
  readonly onboarding: () => Promise<OnboardingFile>;
  /** "Welcome back" and "Who's watching?" (startup.js). */
  readonly startup: () => Promise<StartupFile>;
  /** Settings › "Viewers" (startup.js). */
  readonly viewers: ViewersHostOptions['load'];
  readonly search: SearchHostOptions['load'];
  /** The Licence page, the lock card and Buy (licence.js). */
  readonly licence: LicenceFileHostOptions['load'];
  /** The phone remote's TV side (remote.js). */
  readonly remote: RemoteFileHostOptions['load'];
  /** Settings, its words added before it paints (settings.js with en-settings.js). */
  readonly settings: () => Promise<{ readonly loadSettings: typeof loadSettings; readonly openPinCheck: typeof openPinCheck }>;
  /** The one-time tips' cards and the key strip (tips.js). */
  readonly tips: () => Promise<TipsFile>;
  /** The city book and picker for prayer times (cities.js). */
  readonly cities: () => Promise<CitiesFile>;
  /** Settings › "Your data" (yourdata.js). */
  readonly yourData: () => Promise<YourDataFile>;
}

/** Where things sit on the screen the views are drawn for. */
export interface AppShape {
  /** The live screen's preview picture (the player's rect while it is not full screen): mirrored in right-to-left, lower under the storage line. */
  readonly previewBox: (rtl: boolean, storageLine: boolean) => Rect;
  /**
   * The screen the views are drawn on (step 102d3): the screens' rows, columns and tiles in view
   * follow it, and follow its changes (a touch screen turning). Absent: the TV's `SCREEN`, fixed.
   */
  readonly screen?: ReadonlySignal<Viewport>;
}

export interface AppOptions {
  /** Makes the build's platform; `redirects` is the profile's store for Tizen's redirect probe. */
  readonly platform: (options: PlatformOptions) => Platform;
  readonly views: AppViews;
  readonly shape: AppShape;
}

/**
 * Starts the app in the page's `#app`, once per page (RELAY step 102a): the data engine, the
 * schedules, the gate, the player and every screen's state. The entry point gives what differs
 * between the TV app and the touch app (PLAN-3 §102): the platform, the views that draw the
 * state and the screen's shape. `main.tsx` is the TV's entry: the build's platform, the TV's
 * views, the 1920x1080 layout's shape.
 */
export function createApp({ platform: makePlatform, views, shape }: AppOptions): void {
  const { files } = views;
  /** cities.js, loaded once for the settings, the picker, the tips' prayer offer and the test hook. */
  const citiesLoader = createCitiesLoader(files.cities);
  const loadCitiesFile = citiesLoader.load;
  /**
   * What the player keeps in the profile (RELAY step 20c1): filled from the start's profile, written
   * through the data engine (made by then: only a play writes).
   */
  const memory = createPlayerMemory({ edit: (edit) => dataEngine().editProfile(edit) });
  /** Where each movie was left (RELAY step 26d): filled from the start's profile, saved by the player. */
  const progress = createMovieProgress({ edit: (edit) => dataEngine().editProfile(edit) });
  /** The reminders (RELAY step 68b1): filled from the start's profile, changed by the guide's "Remind me" and the alerts. */
  const reminders = createReminderStore({ edit: (edit) => dataEngine().editProfile(edit), read: () => dataEngine().profile() });
  /** The prayer settings (RELAY step 69e1): filled from the start's profile, changed by Settings › "Prayer times". */
  const prayer = createPrayerStore({ edit: (edit) => dataEngine().editProfile(edit), read: () => dataEngine().profile() });
  /**
   * "Remind me of all" (RELAY step 68e1): the followed texts' matches added as reminders, after each
   * refresh that swapped a guide or a catalog in, when a switch turns on, and once after the start.
   */
  const followReminders = createFollowReminders({ engine: { profile: () => dataEngine().profile(), guideMatches: (request) => dataEngine().guideMatches(request) }, reminders });
  const platform = makePlatform({ redirects: memory.redirects });
  platform.registerKeys();
  // The app's own keyboard (step 40e) says its words in the page's language each time it opens.
  setScreenKeyboardLabels(() => {
    const t = appI18n(document.documentElement.lang || 'en').t;
    return {
      title: t('keyboard.title'),
      done: t('keyboard.done'),
      native: t('keyboard.native'),
      space: t('keyboard.space'),
      delete: t('keyboard.delete'),
      shift: t('keyboard.shift'),
      symbols: t('keyboard.symbols'),
      letters: t('keyboard.letters'),
      arabic: t('keyboard.arabic'),
      latin: t('keyboard.latin'),
      accents: t('keyboard.accents'),
      phone: t('keyboard.phone'),
    };
  });
  /** The device's tier once the platform says it (the guide's days). */
  let tier: DeviceTier = 'full';
  // tokens.css turns motion off on the low tier (`?tier=low` forces it in the browser).
  void platform.info().then(
    (info) => {
      tier = info.tier;
      document.documentElement.setAttribute('data-tier', info.tier);
    },
    () => undefined,
  );

  const root = document.getElementById('app');
  if (root === null) throw new Error('#app element missing from index.html');

  /**
   * Each source's facts (`DataEngine.sourceFacts`), read when the live screen opens and after any
   * catalog refresh that ended, an unchanged one too (step 59): an Xtream account's `allowed_output_formats` (RELAY step 20c2a; until they are
   * read, the start's last channel tries every format, the one that played first) and the panel's
   * zone for catch-up (step 25a).
   */
  let sourceFacts = new Map<string, SourceFacts>();

  /** Remote keys are being pressed (a running refresh pauses). */
  const busy = signal(false);
  let engine: DataEngine | null = null;
  /** Whether Lablo's storage on the TV is full (step 39s1): the live screen's line, the sources' rows. */
  const storage = createStorageState();

  /** The data engine, started once and shared by every screen. */
  function dataEngine(): DataEngine {
    if (engine === null) {
      engine = createAppDataEngine({
        onBusy: (value) => {
          busy.value = value;
        },
        // The backup's upload follows every change (step 32c2), and the sync's push (step 80e2).
        onProfileChanged: () => {
          backup.changed();
          sync.changed();
        },
        // Telemetry's `ingest_done` and `epg_match` (step 33b2).
        onRefreshed: (done) => void recordRefresh(done, dataEngine(), (event) => telemetry.record(event), Date.now, funnel),
        // Telemetry's `crash` for a worker's uncaught error (step 33c).
        onWorkerError: (error) => crashes.worker(error),
        storage,
      });
    }
    return engine;
  }

  /**
   * This build's config request (tv-defines.config.ts). `?api=` (step 30c1) points it at a test's
   * server: any origin in the desktop dev app, only this device's in a TV build.
   */
  const configRequest = {
    base: readApiBase(location.search, __API_BASE__, __PLATFORM__ === 'browser'),
    platform: __PLATFORM__,
    version: __APP_VERSION__,
    keys: __CONFIG_KEYS__,
  };

  /** The build's half of the backup's scrypt salt (step 32b): never changes once a TV has a backup. */
  const BACKUP_BUILD = { platform: __PLATFORM__, appId: __APP_ID__ };

  /** The platform a pairing status names (step 83b: the phone's "Rate Lablo" opens its store); the desktop dev app names none. */
  const PAIR_PLATFORM = __PLATFORM__ === 'browser' ? null : __PLATFORM__;

  /**
   * The backup worker's request for an upload or Settings' backup page: the device ID only after this
   * TV's "yes" to the backup, read afresh, else the backup code.
   */
  function backupCall(): Promise<BackupCallRequest> {
    return idCall('backup', false).then((asked) => asked.call);
  }

  /**
   * This TV's answer about one use of its ID, read afresh, and the request it allows
   * (`backupRequest`): a yes to the backup reads no ID for the trial, nor the other way round.
   * `allow` (step 96y): the user has just said "Allow".
   */
  function idCall(use: 'trialId' | 'backup', allow: boolean): Promise<{ said: boolean | null; call: BackupCallRequest }> {
    return dataEngine()
      .profile()
      .then((profile) => {
        const said = allow || answeredYes(answersOf(profile), use);
        return backupRequest(platform, said, BACKUP_BUILD).then((prepared) => ({ said, call: { platform: prepared.platform, appId: prepared.appId, secret: prepared.secret, base: configRequest.base } }));
      });
  }

  /** The app's language now, kept with each answer given at this TV. */
  const tvLang = (): string => document.documentElement.lang;

  /** Whether Lablo is offered in this TV's country (data/offered.ts): the store's country is asked for now, and again with each licence check. */
  const offered = createOffered(platform, () => config.policy.value.offer, localStore());
  void offered.read();

  /** The upload's request; none where Lablo isn't offered, but for a "no" whose copies are still to delete. */
  function uploadCall(): Promise<BackupCallRequest | null> {
    return idCall('backup', false).then(({ said, call }) => (offered.notOffered.peek() && said !== false ? null : call));
  }

  /** This TV has said whether its ID may start a trial: until then the licence has no policy to go by (`heldPolicy`). */
  const trialAnswered = signal(false);

  /**
   * Keeps an onboarding answer: the language in the profile, the others as this TV's own answers. Best effort: one that can't be saved is asked again on the next start, and
   * counts as a no until then. Resolves once it is kept, or failed.
   */
  function saveAnswer(answer: OnboardingAnswer): Promise<void> {
    const data = dataEngine();
    const { trialId, choices, texts } = answer;
    const say = (question: 'trialId' | 'backup' | 'reports', yes: boolean): Promise<unknown> => data.answerTv({ questions: [question], yes, lang: tvLang() });
    const saved: Promise<unknown> =
      trialId !== undefined
        ? say('trialId', trialId).then(() => {
            trialAnswered.value = true;
          })
        : choices !== undefined
          ? say('backup', choices.backup).then(() => say('reports', choices.reports))
          : texts !== undefined
            ? data.answerTv({ questions: [], yes: true, lang: tvLang().slice(0, 2), texts })
            : data.editProfile(answerEdit(answer));
    return saved.then(
      () => undefined,
      (error: unknown) => console.warn('The onboarding answer was not saved', error),
    );
  }

  /**
   * The backup's upload (RELAY step 32c2): 60 s after a profile change, at most every 30 minutes, at
   * once when the app is hidden, from the live screen on; "Replace it" from Settings (step 32d2b).
   */
  const backup = createBackupSchedule({
    engine: {
      uploadBackup: (request) => dataEngine().uploadBackup(request),
      replaceHeldBackup: (request) => dataEngine().replaceHeldBackup(request),
    },
    request: uploadCall,
    lifecycle: (listener) => platform.onLifecycle(listener),
  });
  /**
   * The sync with the household (RELAY step 80e2, ADR-018 §G): a pull 10 s after the live screen's
   * start (after a start's restore) and every 30 minutes while visible, a push 30 s after the last
   * edit (at most once a minute), at once when hidden; the backup's API base.
   */
  const sync = createSyncSchedule({
    engine: { syncNow: (request) => offeredSync(dataEngine(), () => dataEngine().profile().then(answersOf), () => offered.notOffered.peek())(request) },
    request: { base: configRequest.base },
    lang: tvLang,
    lifecycle: (listener) => platform.onLifecycle(listener),
  });
  /** Setup's look-up for this TV's backup is running: its backup worker may be in the database. */
  let lookingUp = false;
  /** The app's catalogs, for the screens that wait for a picked or restored language's file (step 84a2). */
  const CATALOGS: Languages = { has: hasLanguage, load: loadLanguage };

  /**
   * The signed config (RELAY step 30b2): a config worker after the start's first paint and then
   * every 6 h, never waited for; its policy (`config.policy`) is enforced from step 30c.
   */
  const config = createConfigSchedule({
    engine: { refreshConfig: (request, onCached) => dataEngine().refreshConfig(request, onCached) },
    request: configRequest,
    lifecycle: (listener) => platform.onLifecycle(listener),
  });

  /**
   * The licence (RELAY step 72a, ADR-016 §E): a licence worker once the live screen has painted and
   * the config's cached copy is read, then every 12 h; `licence.view` is main's small state signal.
   * The request is the backup's (the device ID only after a "yes" to the trial), and `declined` after
   * a "no" to it (step 78x1b: no free trial); the worker reads them only the first time it chooses the
   * TV's licence key, which waits for that answer (`heldPolicy`, licence/trial-question.ts). A TV that never had a verified config counts its own 42 days
   * where the build says so (step 78x2, `licencePolicyOf`).
   */
  const neverOnline = readNeverOnline(location.search, __NEVER_ONLINE_LOCK__, __PLATFORM__ === 'browser');
  const licence = createLicenceSchedule({
    engine: {
      checkLicence: (request, onCached) =>
        dataEngine()
          .checkLicence(request, onCached)
          .then((result) => {
            // "Allow this TV's ID" (step 96y), once the server's answer is kept: this TV's answer to the trial says so too.
            if (request.allow === true && result.failure === null) void saveAnswer({ trialId: true });
            return result;
          }),
      licenceUsed: (usedFrom) => dataEngine().licenceUsed(usedFrom),
    },
    request: (allow) =>
      Promise.all([idCall('trialId', allow), offered.read()]).then(([{ said, call }, storeCountry]) => ({ base: call.base, platform: __PLATFORM__, appVersion: __APP_VERSION__, appId: call.appId, secret: call.secret, declined: said === false, storeCountry })),
    policy: computed(() => heldPolicy(licencePolicyOf(config.last.value, neverOnline), trialAnswered.value)),
    config: config.last,
    lifecycle: (listener) => platform.onLifecycle(listener),
  });

  /** The free trial at stake for a TV that says no to its ID, `undefined` while this start's config isn't known. */
  const trialAtStake = computed(() => trialWeeks(config.last.value, neverOnline));
  // A rule that locks TVs came to one that was never asked about its trial: its next start asks.
  effect(() => {
    const weeks = trialAtStake.value;
    if (trialAnswered.value) keepTrialAsk(localStore(), false);
    else if (weeks !== undefined) keepTrialAsk(localStore(), weeks !== null);
  });

  /**
   * The config's rules inside the app (RELAY step 30c2b): `block-new-sources` refuses onboarding's
   * new source, `disable-playback` every play (and stops one playing); stronger rules do as well.
   */
  /**
   * Telemetry (RELAY step 33b1): events recorded in memory, sent by a telemetry worker 60 s after the
   * first one not yet sent, at most every 15 minutes, and when the app is hidden, from the live screen
   * on; the backup's API base, the config's sampling.
   */
  const telemetry = createTelemetry({
    engine: { sendTelemetry: (request) => dataEngine().sendTelemetry(request) },
    request: () => ({ base: configRequest.base, platform: __PLATFORM__, appVersion: __APP_VERSION__, sampling: config.policy.value.tunables.telemetrySampling ?? null }),
    closed: () => offered.notOffered.peek(),
    lifecycle: (listener) => platform.onLifecycle(listener),
  });
  /** The setup funnel's steps this session sees (step 63a); the telemetry worker sends each once an install. */
  const funnel = createFunnel((event) => telemetry.record(event));
  // The licence's steps (step 72c): the first trial it reads (only where a rule locks the TV), and the first lock.
  licence.view.subscribe((view) => {
    const step = view === null ? null : licenceStep(view.state);
    if (step !== null) funnel(step, Date.now());
  });

  /**
   * The diagnostics report (RELAY step 33d2), sent when the user asks in Settings: main's parts (the
   * clock, the zone, the language, the device, the config's status) and the session's last plays,
   * stalls and crashes; a telemetry worker reads the rest from the database, scrubs and posts it.
   */
  function sendReport(): Promise<DiagSendResult> {
    return platform.info().then((info) => {
      const at = Date.now();
      const last = config.last.value;
      const parts = diagParts(at, new Date(at).getTimezoneOffset(), document.documentElement.lang, info, deviceProbes(window), last === null ? 'none' : last.status);
      return dataEngine().sendDiagReport({ base: configRequest.base, platform: __PLATFORM__, appVersion: __APP_VERSION__, parts, events: telemetry.recent() });
    });
  }

  /**
   * Crash reports (RELAY step 33c): main's uncaught errors and unhandled rejections from here on, and
   * the data workers' errors (the engine's `onWorkerError`), at most 3 a session, each recorded as
   * telemetry's `crash`; the telemetry worker scrubs them before they are stored.
   */
  const crashes = createCrashReporter({ record: (event) => telemetry.record(event) });
  listenForCrashes(window, crashes);

  /**
   * What this TV is (step 33b1): `capability` (the worker drops a repeat) and the funnel's `install`
   * (step 63a: the worker keeps the first). At a start with the reports on, or in setup at the "yes"
   * that turns them on: nothing from before it is recorded.
   */
  function recordTv(at: number): Promise<DeviceInfo> {
    funnel('install', at);
    return platform.info().then((info) => {
      telemetry.record(capabilityEvent(at, info, deviceProbes(window)));
      return info;
    });
  }

  /**
   * The start's events (step 33b1), once its screen has painted: `recordTv`'s, and `app_start` (the
   * tier, the time to that first frame, the catalog's size).
   */
  function recordStart(): void {
    requestAnimationFrame(() => {
      const coldStartMs = performance.now();
      const at = Date.now();
      recordTv(at).then(
        (info) => {
          dataEngine()
            .summary()
            .then(
              (summary) => telemetry.record(appStartEvent(at, info.tier, coldStartMs, summary.items)),
              (error: unknown) => console.warn('The start was not recorded', error),
            );
        },
        (error: unknown) => console.warn('The start was not recorded', error),
      );
    });
  }

  const addRefusal = computed(() => refusalFor(config.policy.value, 'block-new-sources'));
  const playRefusal = computed(() => refusalFor(config.policy.value, 'disable-playback'));

  /** What the live screen stops while the gate stops the app, and starts again when it lifts (step 30c2a). */
  let gated: { readonly stop: () => void; readonly resume: () => void } | null = null;
  /** The gate stops the app now: a paired source's load that ends meanwhile leaves the refreshes stopped. */
  let gateStopped = false;
  /** This version's "What's new" (step 96i5, ux-pass L8), or null: nothing to tell. The test copy's `?whatsNew=fixture` gives it one. */
  const whatsNew = whatsNewFixture(location.search) ?? whatsNewEntry(WHATS_NEW, __APP_VERSION__);
  /** Setup ended in this page (step 96i5): the start after it marks "What's new" with no card, a fresh install having nothing new to hear. */
  let setupEnded = false;
  /** The one viewer's intro showed in this page (step 96w): it was the start's one tip. */
  let introShown = false;

  /** How often a restore waiting for the refresh slot looks again (step 32d2b). */
  const SLOT_LOOK_MS = 100;

  /** Resolves once no catalog or guide refresh holds the data engine's slot. */
  function refreshSlotFree(): Promise<void> {
    return new Promise<void>((resolve) => {
      const look = (): void => {
        if (dataEngine().refreshing) setTimeout(look, SLOT_LOOK_MS);
        else resolve();
      };
      look();
    });
  }

  /** The TV's tier, `full` when the platform can't say. */
  function deviceTier(): Promise<DeviceTier> {
    return platform.info().then(
      (info) => info.tier,
      (): DeviceTier => 'full',
    );
  }

  /**
   * The pairing screen on `nav` (RELAY step 31c2a): a pair worker per opening, the code's link on
   * this build's API origin (`?api=` in tests), the config's `block-new-sources` and `loader`'s add
   * path. `busy`: a load starts and ends (Settings holds the background refreshes meanwhile).
   * `setPin` (step 38c3, Settings): the done view's "Set a PIN", the pad's new PIN.
   */
  function pairingOn(
    nav: Navigator,
    added: (draft: SourceDraft, result: LoadResult) => void,
    loader: SourceLoader,
    busy?: (on: boolean) => void,
    setPin?: (kept: () => void) => void,
  ): Pairing {
    return createPairing({
      nav,
      session: () => dataEngine().pairing(PAIR_PLATFORM),
      base: configRequest.base,
      loader,
      refusal: addRefusal,
      lifecycle: (listener) => platform.onLifecycle(listener),
      added,
      // A file sent without a name (step 31d2b1), in the page's language (onboarding and the live screen set it).
      fileName: () => appI18n(document.documentElement.lang || 'en').t('pair.fileName'),
      ...(busy === undefined ? {} : { busy }),
      ...(setPin === undefined ? {} : { setPin }),
    });
  }

  /**
   * The config's gate (RELAY step 30c2a): `disable-app`, the "update Lablo" screen and the notices,
   * over every screen in a root of its own. It starts with the config (onboarding and the live
   * screen), and takes every key while it shows.
   */
  const gate = createGate({
    policy: config.policy,
    version: __APP_VERSION__,
    platform,
    target: window,
    shown: (id) => {
      // Best effort: a notice that can't be kept as shown shows again on the next start.
      dataEngine()
        .editProfile({ kind: 'notice', id })
        .catch((error: unknown) => console.warn('The notice was not kept as shown', error));
    },
    stopped: (on) => {
      gateStopped = on;
      if (on) gated?.stop();
      else gated?.resume();
    },
  });

  /** A key on an alert is the viewer's (step 62a): the live screen sets who hears of it. */
  let alertKey: () => void = () => undefined;

  /**
   * The alert host (RELAY step 62a): a card over every screen and the player, in a root of its own
   * before the gate's, with a queue by priority. It waits while the gate shows a view, and takes
   * every key while an alert shows. Under the licence's lock (step 72c) it waits too: the features
   * are out of reach, and an alert's `until` ends it meanwhile.
   */
  const alerts = createAlertHost({
    platform,
    target: window,
    blocked: computed(() => gate.view.value !== null || licence.locked.value !== null),
    activity: () => alertKey(),
  });

  /** The key strip (RELAY step 96i4): tips.js's line in a root of its own under the alerts'; the first key the live screen or an alert hears hides it. */
  const tipStrip = createTipStrip(files.tips);

  /** remote.js's host, made by the live screen (`showLive`): the helper's mark comes from it (step 79b3b), and a helper's answers (79d1). */
  const remoteHost = signal<RemoteFileHost | null>(null);
  /** The TV's helper phones (RELAY step 79b3a): a relay worker of its own listens at the TV's door while Lablo is open; remote.js answers them. */
  const helperLink = createHelperLink({ listener: () => dataEngine().helperListener(), relay: __RELAY_BASE__, lang: () => document.documentElement.lang, serve: serveHelpers(remoteHost) });
  /**
   * The TV listens for its helper phones once the live screen's language is in, after that paint
   * (step 79b3b: the listener says the page's language in each hello; at the start's first paint
   * `<html lang>` is still index.html's `en`). A TV with none ends that worker at once; a switch of
   * language reads the record again (the hello keeps the language it started with).
   */
  const listenForHelpers = (): void => afterPaint(() => helperLink.start());
  // The first helper to connect loads remote.js quietly, for its mark.
  loadMarkOnConnect(helperLink, remoteHost);

  /**
   * The focus of the screen on show, as `window.__LABLO_TEST__.focusPath()` (RELAY step 14b), and
   * the config's last answer and a refresh now (step 30c1); an alert through the host (step 62a); a
   * guide scan through the extras worker (step 62b), and its matches on live channels (step 68c); the
   * city list's search, which loads cities.js (step 69c1), and its picker on the live screen (69c2);
   * the player's mute (step 69d); the licence's state and a run now (step 72a).
   */
  let cityPicker: CityPickerHost | null = null;
  const showFocus = installTestHook(
    window,
    config,
    {
      // Telemetry's worker writes the database in the background too (step 33b1), and the licence's (step 72a).
      idle: () => !lookingUp && backup.idle() && telemetry.idle() && licence.idle() && sync.idle(),
      uploadNow: () => backup.uploadNow(),
    },
    telemetry,
    alerts,
    { scanGuides: (request) => dataEngine().scanGuides(request), guideMatches: (request) => dataEngine().guideMatches(request), remindFollows: () => followReminders.run() },
    {
      search: (text) => loadCitiesFile().then((file) => file.book.search(text)),
      // Before the live screen there is no picker; Back on cities.js's loading screen leaves it unanswered.
      pick: () => new Promise<{ readonly id: number } | null>((resolve) => (cityPicker === null ? resolve(null) : cityPicker.pick((choice) => resolve(choice === null ? null : choice.city)))),
    },
    {
      // The player's mute (step 69d), made now if nothing has played yet.
      setMuted: (on) => {
        const player = watchedPlayer();
        player.setMuted(on);
        return player.muteKind;
      },
    },
    // The licence's state and a run now (step 72a).
    licence,
    // A key strip of a test's words (step 96i4).
    tipStrip,
  );

  /**
   * The player's lifecycle (RELAY step 38b): the platform's, through parental control's hold once the
   * live screen is up (after an unlocked session, `visible` waits for the PIN).
   */
  let playerLifecycle: LifecycleSource = (listener) => platform.onLifecycle(listener);

  /**
   * The app's player controller, made on the first play (RELAY step 20a): the stage under the page,
   * the platform's engines on it, and the platform's probe, screensaver and lifecycle.
   */
  /** The run's last stream, for Settings › "Check the connection" (RELAY step 40a). */
  const lastPlay = createLastPlay();
  /** Lablo's test stream plays (step 40b): its plays stay out of "Last stream" and telemetry. */
  let testing = false;

  const playerController = appPlayer({
    lifecycle: (listener) => playerLifecycle(listener),
    platform,
    stage: () => createStage(document),
    checkAccount: (src) => dataEngine().account(src),
    online: () => navigator.onLine,
    // Settings › "Player"'s languages (step 38d3), else the page's (LiveApp sets it): sound in it first.
    preferences: () => trackPreferences(memory.audioLang(), memory.subtitleLang(), document.documentElement.lang),
    memory: memory.sources,
    trackMemory: memory.tracks,
    // The config's blocklist (step 30c3b): each stream URL, and Tizen's redirect answer, before it opens.
    blocked: (urls) => dataEngine().blockedOrNone(urls),
    // Telemetry's `play_result` and `stall` (step 33b2), and the funnel's first play (step 63a).
    report: (report) => {
      if (testing) return;
      lastPlay.report(report);
      recordPlayer(Date.now(), report, (event) => telemetry.record(event), funnel);
    },
    // "Buffering" (step 39d): Fast start or Stable, Fast start's numbers from remote config, read at each play.
    tuning: () => playTuning(memory.bufferMode(), config.policy.value.tunables),
  });

  let watched = false;
  /** The controller, its statuses kept for "Check the connection" too (step 40a: the last failure). */
  const watchedPlayer: typeof playerController = () => {
    const made = playerController();
    if (!watched) {
      watched = true;
      made.subscribe((status) => {
        if (!testing) lastPlay.status(status);
      });
    }
    return made;
  };

  /** The background refreshes while the live screen shows (RELAY step 22a). */
  let refreshes: RefreshScheduler | null = null;

  /**
   * Starts the refresh schedule for the live screen: stale catalogs and due guides are read in the
   * background, and the screen picks up what swapped in (`readFormats`: the accounts' formats again).
   */
  function startRefreshes(live: Live, guide: Guide, posters: readonly Movies[], search: SearchHost, home: Home, readFacts: () => void, firstMs?: number): void {
    refreshes?.dispose();
    refreshes = createRefreshScheduler({
      engine: dataEngine(),
      tier: () =>
        platform.info().then(
          (info) => info.tier,
          (): DeviceTier => 'full',
        ),
      // The live screen sets the page's language (LiveApp): the guides' titles in it first.
      languages: () => {
        const ui = normalizeLang(document.documentElement.lang);
        return ui === '' ? [] : [ui];
      },
      lifecycle: (listener) => platform.onLifecycle(listener),
      onFacts: readFacts,
      onCatalog: () => {
        live.catalogChanged();
        for (const screen of posters) screen.catalogChanged();
        search.catalogChanged();
        home.catalogChanged();
        // A new channel can carry a followed text's programme (step 68e1).
        void followReminders.run();
      },
      onGuides: () => {
        live.guidesChanged();
        guide.guidesChanged();
        void followReminders.run();
      },
    });
    refreshes.start(firstMs);
  }

  /**
   * The live screen (RELAY step 14a): the stored sources' channels, in the language picked in
   * onboarding (`null`: the TV's). OK on a channel opens the player (step 20a). `resume` (step
   * 20c1): the channel watched last plays at once, over the live screen, before its catalog loads.
   * `restored` (step 32c2): the profile has just come back from a backup, with none of its catalogs:
   * the refresh schedule's first check comes at once. `toSources` (step 32d4b): a restored source
   * needs its login again, so Settings › Sources opens over the live screen; `toGuides` (step
   * 32d4c): else a guide of the user's needs its link, so Settings › Guide sources does. Settings ›
   * "Language" (step 38d2) switches the language in place: the profile's answer, then the live
   * screen painted again in it. `kids` (step 81e2): a kids viewer watches, so no door leads to
   * Settings (the header's button, the info bar's pencil, the guide's "Guide channel", the lock
   * card's, the restore's Sources or guides); the lock card has "Who's watching?" instead.
   */
  function showLive(into: Element, language: Language | null, resume: LastChannel | null = null, restored = false, toSources = false, toGuides = false, several = false, kids = false): void {
    // The last channel's check first (RELAY step 39s4): the query worker answers in order, so asked
    // before the live screen's reads it comes back at once, not after the catalog's (about 0.9 s on
    // the Samsung TV).
    const resumeCheck = resume === null ? null : dataEngine().itemsByKey({ keys: [resume.item.key], kind: 'live', sources: [resume.item.src], limit: 1 });
    let player: Player | null = null;
    /** The licence's lock over this screen (step 72c), made once it has painted. */
    let licenceLock: LicenceLock | null = null;
    /** The live list's preview box (step 67b) in the language on show, under the storage line when it shows. */
    const boxNow = (full: boolean) => shape.previewBox(document.documentElement.dir === 'rtl', full);
    // The last channel's start goes first (step 20c1): a preview asked before its check settles waits for it.
    let resuming = resumeCheck !== null;
    let heldPreview: number | null = null;
    /** The live list's preview (step 67b): its row plays in the box, or ends (`null`); none while the gate stops the app, nor under the licence's lock (step 72c). */
    const previewRow = (index: number | null): void => {
      if (resuming) heldPreview = index;
      else if (index === null) player?.endPreview();
      else if (!gateStopped && licence.locked.peek() === null) player?.preview(index, boxNow(storage.full.peek()));
    };
    /** The last channel's check settled: a preview asked meanwhile plays now, unless the last channel did. */
    const resumed = (): void => {
      resuming = false;
      const held = heldPreview;
      heldPreview = null;
      if (held !== null) previewRow(held);
    };
    /** The player: made further down, before any key reaches the live screen (Settings › "Player" uses it, step 38d3). */
    const livePlayer = (): Player => player!;
    /** The language on show: onboarding's, or the one Settings › "Language" switched to (`null`: the TV's). */
    let shown = language;
    let paint: () => void = () => undefined;
    const readFacts = (): void => {
      dataEngine()
        .sourceFacts()
        .then(
          (facts) => {
            sourceFacts = facts;
          },
          (error: unknown) => console.warn("The sources' facts were not read", error),
        );
    };
    readFacts();
    let openSettings: () => void = () => undefined;
    let openConnection: () => void = () => undefined;
    let openRemote: () => void = () => undefined;
    let lockEntry: () => void = () => undefined;
    let favourite: (item: CatalogItem) => void = () => undefined;
    // The app starts again on `to` (Settings' "Restore it", step 32d2b; parental's Back; a viewer switch, step 81c3):
    // the player closes, the refreshes and the uploads stop, nothing starts meanwhile.
    let restarting = false;
    const startAgain = (to: string): void => {
      restarting = true;
      gated?.stop();
      location.replace(to);
    };
    // "Who's watching?" (step 81c3): with more than one viewer, the header's button and Settings' row start the app again on the
    // plain address, and the start asks. So no screen stays on the viewer before, and main reads nothing again.
    const plainStart = (): void => startAgain(plainUrl(location.href));
    const switchViewer = several ? plainStart : undefined;
    // That button is the viewer watching's circle (step 96u2), read again when a profile changes here or by the sync.
    const whoWatches = several ? createViewerBadge(dataEngine()) : undefined;
    if (whoWatches !== undefined) afterPaint(whoWatches.read);
    /** The screen the views are sized for now (step 102d3; `undefined`: the TV's). */
    let drawnOn = shape.screen?.peek();
    const live = createLive({
      platform,
      engine: dataEngine(),
      // A match's "Start over" over "My teams" (step 68d2): that programme from the channel's archive.
      play: (index, programme) => (programme === undefined ? player?.show(index) : player?.catchup(index, programme)),
      // A search hit or a recent channel in a hidden group (step 35d): it plays over the list on show.
      playOver: (row, guess) => player?.over(row, guess),
      startCategory: resume === null ? null : railRefOf(resume),
      listChanging: () => {
        player?.listChanging();
        guide.listChanging();
      },
      openSettings: () => openSettings(),
      openGuide: (row) => guide.open(row),
      openMovies: () => movies.open(),
      openSeries: () => series.open(),
      // On the live channels and the category on show (step 92e).
      openSearch: (from) => search.open(from),
      // The yellow key (step 78a1): the phone remote, in remote.js.
      openRemote: () => openRemote(),
      openHome: () => home.open(),
      switchViewer,
      viewer: whoWatches?.badge,
      kids,
      // The rail's "Locked groups" / "Lock again" (step 38b).
      lockEntry: () => lockEntry(),
      // The red key on a channel of the list (step 39b).
      favourite: (item) => favourite(item),
      // The focused channel in the box beside the list (step 67b), unless "Preview while browsing" is off (step 67c2).
      preview: previewRow,
      previews: memory.preview(),
      // "List density" (step 82c2), "Channel logos" (step 82c3) and "Channel view" (step 82d): the profile's.
      density: memory.density(),
      logos: memory.logos(),
      view: memory.view(),
      // How the logos load (step 82c3: `POSTER_TIERS`).
      tier: () => tier,
      // "Recently watched" (step 92b): the channels played last, read again when the list is on top after the player.
      channels: memory,
      screen: drawnOn,
    });
    // The red key's favourites panel over the list (step 39b): the info bar's panel, on the live screen.
    const listFavourites = createFavouriteMenu({
      edit: (edit) => dataEngine().editProfile(edit),
      lists: live.lists,
      changed: () => live.listsChanged(),
      platform,
      nav: live.nav,
      // The panel closes itself on Back and STOP; over the list, nothing closes with it.
      closed: () => undefined,
      stop: () => undefined,
    });
    favourite = (item) => listFavourites.show(item);
    // OK on a poster (step 26c): the movie's details over the grid; "Play" opens the player over them, and Back from it returns to them.
    // A movie left part way (step 26d): "Resume from" plays it from there; back from the player, the details read its position again.
    const details = createMovieDetails({
      nav: live.nav,
      engine: dataEngine(),
      progress,
      play: (item, info, fromMs) => {
        const length = movieFacts(item, info).lengthSecs;
        const request = movieRequest(item, info);
        // The panel's length, else the one kept with the movie's place (played before the read came back).
        const left = progress.point(item.key);
        const lengthMs = length !== null ? length * 1000 : left === null ? null : left.lengthMs;
        player?.playMovie({ item, request, lengthMs, ...(fromMs === undefined ? {} : { fromMs }), closed: () => details.refresh() });
      },
    });
    // The header's "Movies" (step 26a): the poster grid of the sources' movies, each tile with its bar (26d); Back returns to the header.
    // Its header's "Search" and the blue key (step 92e): the search on the movies and the category on show.
    const movies = createMovies({
      nav: live.nav,
      engine: dataEngine(),
      tier: () => tier,
      select: (item) => details.open(item),
      progress,
      lockEntry: () => lockEntry(),
      openSearch: (from) => search.open(from),
      screen: drawnOn,
    });
    // OK on a show (step 27b): its details over the series grid, its seasons and episodes read from its panel; Back returns to the grid.
    // OK on an episode (step 27c1): the player over the details, from where it was left; Back returns to the details on the show's last episode.
    // Its end (step 27c2): the next episode in the details' seasons, from where it was left, after a countdown.
    const show = createShowDetails({
      nav: live.nav,
      engine: dataEngine(),
      progress,
      play: (item, seasons, place, fromMs) => {
        const closed = (): void => show.refresh();
        const kept = (key: ContentKey): ResumePoint | null => progress.point(key);
        player?.playMovie(episodePlay(fromMs === undefined ? { show: item, seasons, place, kept, closed } : { show: item, seasons, place, kept, fromMs, closed }));
      },
    });
    // The header's "Series" (step 27a): the movies screen for series. A playlist's episode opens as a movie does; a panel's show opens its details.
    const series = createMovies({
      nav: live.nav,
      engine: dataEngine(),
      kind: 'series',
      tier: () => tier,
      select: (item) => selectSeries(item, { episode: (episode) => details.open(episode), show: (item) => show.open(item) }),
      progress,
      lockEntry: () => lockEntry(),
      openSearch: (from) => search.open(from),
      screen: drawnOn,
    });
    // The header's "Search" (step 28a): OK on a channel plays it from its group (the live list shows it), on a movie or a show opens its details; Back returns to the search.
    // A phone's pick from its search (step 78d) opens the same way, over the screen on show.
    const hitFound = (item: CatalogItem, hit: SearchHit): FoundChannel => ({ key: item.key, src: hit.src, catIdx: hit.catIdx, chunk: hit.chunk, slot: hit.slot, item });
    const openFound = (item: CatalogItem, hit: SearchHit): void => {
      if (item.kind === 'live') void live.playFound(hitFound(item, hit));
      else if (item.kind === 'movie') details.open(item);
      else selectSeries(item, { episode: (episode) => details.open(episode), show: (found) => show.open(found) });
    };
    // A channel a phone picks (steps 78d and 78e1) plays as a reminder's Watch: over the player too
    // (its `show` does nothing while it is open), which closes first unless it already plays it live.
    const playPicked = (found: FoundChannel): void => {
      if (player === null) void live.playFound(found);
      else watchFound(player, (picked) => void live.playFound(picked), found);
    };
    const search = createSearchHost({ nav: live.nav, engine: dataEngine(), platform, select: openFound, tier: () => tier, place: (hit) => live.placeOf(hit), screen: shape.screen, load: files.search });
    // "Remind me" on a programme to come (step 68b1): in the guide's details, over "My teams" (step 68d2) and over Home (step 68e2).
    const followsReminders: DetailsReminders = {
      has: (target) => reminders.has(target.key, target.start),
      toggle: (target) => reminders.toggle({ key: target.key, start: target.start, end: target.end, title: target.title }),
    };
    // The first reminder set in the guide or over Home (step 96i2, ux-pass L2): "My teams"' tip once its details dialog
    // closes (the host is made with the start's tips, below). Over "My teams" itself, no tip.
    let tipOffers: TipOffers | null = null;
    const detailsReminders: DetailsReminders = {
      has: followsReminders.has,
      toggle: (target) => {
        const done = followsReminders.toggle(target);
        if (done === 'added') tipOffers?.afterClose(live.nav.top, 'follow-after-reminder');
        return done;
      },
    };
    // "Follow" in the guide's and Home's details (step 96q2, ux-pass L7): "My teams" on the programme's title (in settings.js).
    const detailsFollow: DetailsFollow | undefined = kids
      ? undefined
      : {
          has: (title) => dataEngine().profile().then((profile) => profile !== null && followsOf(profile.doc).some((follow) => sameFollow(follow.text, titleFollow(title)))),
          open: (title) => settings.use((file) => file.settings.follows?.openAdd(title)),
        };
    // A programme's channel from its details over "My teams" (step 68d2) or Home (step 68e2): Watch and
    // Watch live play it live, Start over the programme from its archive; the channel from its group,
    // the player over the screen (as from the search). Nothing plays when it is gone or locked now.
    // Under the licence's lock (step 72c) the lock card shows instead.
    const watchProgramme = (key: ContentKey, programme: ArchiveProgramme | null): void => {
      if (licenceLock !== null && licenceLock.holds()) {
        licenceLock.cover();
        return;
      }
      dataEngine()
        .located({ key })
        .then(
          (channel) => {
            if (channel !== null) void live.playFound(foundOf(channel), programme === null ? undefined : programme);
          },
          (error: unknown) => console.warn("A programme's channel was not found", error),
        );
    };
    // The header's "Home" (step 28b1): shelves of what was left part way, the newest movies and the series updated last; OK on a tile opens its details, as on its own screen.
    // "Recent channels" (step 28b2): OK plays the channel from its group on the live list, the player over Home; Back returns to Home.
    // "Coming up for you" (step 68e2): main's reminders; OK opens the programme's details over Home.
    // "Get more from Lablo" (step 96q1, ux-pass L6), last, never for a kids viewer: the features not used yet, each opening over Home.
    const tvCountry = (): Promise<string | null> => platform.info().then((info) => info.country, () => null);
    const uiLanguage = (): Language => offeredLanguage(normalizeLang(document.documentElement.lang));
    const more: HomeMore = {
      tiles: (doc) =>
        tvCountry().then((country) => moreTiles(doc, prayer.settings.peek() === null && prayer.enabled.peek() && prayerMarket(uiLanguage(), country))),
      open: (invite) => {
        if (invite === 'follow') settings.use((file) => file.settings.follows?.openAdd());
        else if (invite === 'phone') remotePage.open();
        else if (invite === 'viewers') viewersPage.open();
        // The prayer offer's card (step 96j3), as the welcome tour shows it: pressed for, so past the start's one tip.
        else
          void Promise.all([files.tips(), tvCountry()]).then(
            ([file, country]) => tourPrayer(file, country),
            (error: unknown) => console.warn('The prayer offer could not be shown', error),
          );
      },
      hide: () => tipOffers?.note(MORE_HIDDEN),
      used: prayer.settings,
    };
    const home = createHome({
      nav: live.nav,
      engine: dataEngine(),
      tier: () => tier,
      select: (item) => {
        if (item.kind === 'movie') details.open(item);
        else selectSeries(item, { episode: (episode) => details.open(episode), show: (found) => show.open(found) });
      },
      progress,
      channels: memory,
      play: (channel) => void live.playKept(railRefOf(channel), channel.item.key, channel.index, { item: channel.item, number: channel.number }),
      coming: { list: reminders.list, reminders: detailsReminders, follow: detailsFollow, watch: watchProgramme },
      // The live header's buttons on Home (step 96p1, ux-pass W6), opening over Home what they open over the list; "Guide" closes Home
      // first (the guide belongs to the list), Search opens on the live channels as from "All channels".
      header: {
        guide: () => live.openGuide(),
        movies: () => movies.open(),
        series: () => series.open(),
        search: () => search.open({ kind: 'live' }),
        settings: () => openSettings(),
        switchViewer,
        viewer: whoWatches?.badge,
        kids,
      },
      more: kids ? undefined : more,
      screen: drawnOn,
    });
    // The header's "Guide" (step 23c): the grid over the list's category; OK on air plays, Back returns to the list.
    const guide = createGuide({
      nav: live.nav,
      engine: dataEngine(),
      list: live.list,
      tier: () => tier,
      play: (index) => player?.show(index),
      closed: (index) => live.focusRow(index),
      // "Guide channel" in the programme details (step 24e): the manual mapping's picker over the guide (in settings.js, step 35e).
      map: kids ? undefined : (target) => settings.use((file) => file.settings.mapping.open(target)),
      // "Watch from the start" (step 25a): the programme from the channel's archive, the player over the guide.
      catchup: (index, programme) => player?.catchup(index, programme),
      // "Remind me" on a programme to come (step 68b1).
      reminders: detailsReminders,
      follow: detailsFollow,
      // "Guide density" (step 82e): read at each open.
      density: () => memory.guideDensity(),
      screen: drawnOn,
    });
    // A new screen (step 102d3): the live, movies, series, guide and home screens take its sizes; search.js follows `shape.screen` itself.
    // (`subscribe` runs at once too, with the screen it started on.)
    shape.screen?.subscribe((screen) => {
      if (screen === drawnOn) return;
      drawnOn = screen;
      for (const view of [live, movies, series, guide, home]) view.setScreen(screen);
    });
    // The header's "Settings" (step 22b2): the guides screen changes the guide list, then reads it.
    // A guide's time offset (step 24b) needs no refresh: the screens ask their programmes again.
    // Sources › "Add from your phone" (step 31c2a): the background refreshes wait while the phone's
    // source loads; once it is in, the screens read the catalogs and guides again.
    const addLoader = createEngineLoader({
      engine: dataEngine(),
      tier: deviceTier,
      languages: () => {
        const ui = normalizeLang(document.documentElement.lang);
        return ui === '' ? [] : [ui];
      },
    });
    // The refreshes held while something needs the slot to itself (step 50b): the holds nest, and
    // the last to let go starts them again.
    const refreshHold = createRefreshHold({
      stop: () => {
        refreshes?.dispose();
        refreshes = null;
      },
      start: () => {
        if (!gateStopped && !restarting) startRefreshes(live, guide, [movies, series], search, home, readFacts);
      },
      slotFree: refreshSlotFree,
    });
    const holdRefreshes = refreshHold.hold;
    /** Runs `job` with no catalog or guide refresh running or starting (a restore clears the catalogs). */
    const quiet = refreshHold.quiet;
    /** A source's catalog came in outside the schedule (the phone's add, a login given again): the screens read it, and its guides. */
    const sourceAdded = (): void => {
      readFacts();
      live.catalogChanged();
      movies.catalogChanged();
      series.catalogChanged();
      search.catalogChanged();
      home.catalogChanged();
      live.guidesChanged();
      guide.guidesChanged();
    };
    // licence.js (step 72b): the Licence page, loaded the first time Settings' "Licence" opens it, behind its own loading screen;
    // the lock card too (step 72c), with Settings over it and the platform's root Back.
    // The Lablo code (step 73a): the licence worker keeps it, the TV's model labels the seat, the parental PIN guards it.
    const licencePage = createLicenceFileHost({
      nav: live.nav,
      load: files.licence,
      licence,
      settings: () => openSettings(),
      // The offline card's "Check the connection" (step 96k3): Settings' check over the card, Back returns to it.
      connection: () => openConnection(),
      who: kids ? plainStart : undefined,
      rootBack: platform.rootBackPolicy(),
      leave: () => platform.exitApp(),
      household: {
        code: () => dataEngine().licenceCode(),
        info: () => platform.info(),
        hasPin: () => dataEngine().lockState().then((state) => state.pin),
        ask: (done) => parental.ask(done),
        // Your TVs (step 73b1): the API's base, the household named by the kept code or a typed one.
        seats: (code) => dataEngine().licenceSeats({ base: configRequest.base, code }),
        remove: (seat, code) => dataEngine().licenceRemoveSeat({ base: configRequest.base, seat, code }),
        // Your TVs › "Add a TV" (step 73b2b2): the kept code sent to a new TV's link code, and how far it got.
        link: (pairCode) => dataEngine().licenceLink({ base: configRequest.base, pairCode }),
        linkProgress: (pairCode) => dataEngine().licenceLinkProgress({ base: configRequest.base, pairCode }),
        // The link screen (step 73b2a): a pair worker of its own, its codes on the API's base.
        pairing: () => dataEngine().pairing(PAIR_PLATFORM),
        base: configRequest.base,
        // "Buy on your phone" (step 78w4b2a): the website's page in the app's language.
        lang: () => document.documentElement.lang,
        // The Buy screen (step 74a3): the household's id, which the store's purchase names.
        id: () => dataEngine().licenceHouseholdId(),
        // Samsung Checkout's lists (step 76a2): the server's key for each, on the API's base.
        samsungList: (ask) => dataEngine().licenceSamsungList({ base: configRequest.base, ...ask }),
        // LG's form and "Buy on your phone" (step 90b1): this TV as the household's payment start,
        // with the upgrade when that is what the form sells (step 90c2).
        paymentStart: (product, agreed) => dataEngine().licencePaymentStart({ base: configRequest.base, product, agreed }),
        // The Buy screen's box (Task 10): its agreement kept as this TV's own, which Samsung's product list carries.
        agree: (agreed) => dataEngine().answerTv({ questions: [], yes: true, lang: agreed.lang, texts: { agreed: agreed.version } }),
        // Your TVs' sync row (step 80f3): the schedule's last answer and "Keep this TV in sync".
        sync,
        country: offered.country,
        notOffered: offered.notOffered,
      },
      platform,
    });
    // remote.js (step 78a1): the phone remote, loaded the first time Settings' "Phone remote" or the live list's yellow key opens it;
    // its companion worker opens a room on the relay, and the QR leads the phone to the API's `/r`.
    // Settings › "Viewers" (step 81d1), in startup.js behind its own loading screen: its Back starts the app again when
    // the TV went from one viewer to more, or back, so the header's button, Settings' row and the picker follow
    // (which asks the adult who was here no PIN, this once: step 96u).
    // The PIN pad below (Parental control's too): "Set as kids" asks a new PIN while none is set, "Set as adult" the PIN (step 81d2a);
    // the new PIN only after the login check below, as Parental's "Set a PIN" (step 81i).
    const pad = { ask: (done: () => void) => parental.ask(done), choose: (done: () => void) => parental.choose(done), check: (matched: () => void) => pinLoginCheck(matched) };
    // "Set as kids" makes a kids profile anyway: the TV's first PIN set there brings no kids tip (step 96i3).
    const viewersPad = { ask: pad.ask, choose: (done: () => void) => parental.choose(done, true), check: pad.check };
    const viewersPage = createViewersHost({ nav: live.nav, engine: dataEngine(), platform, several, restart: () => startAgain(chosenUrl(location.href)), pad: viewersPad, changed: () => whoWatches?.read(), load: files.viewers });
    const remotePage = createRemoteFileHost({
      nav: live.nav,
      load: files.remote,
      session: () => dataEngine().relay(),
      relay: __RELAY_BASE__,
      api: configRequest.base,
      lang: () => document.documentElement.lang,
      // A phone's keys (step 78b1) go where the remote's would: none under the gate, an alert's own, none while the TV's keyboard or a field types.
      keys: remoteKeys({
        gate: gate.view,
        alerts,
        keyboard: sharedScreenKeyboard,
        focused: () => document.activeElement,
        activity: () => alertKey(),
        lifecycle: (listener) => platform.onLifecycle(listener),
      }),
      // Its sound buttons (step 96x): the player's mute once something played, and the TV's volume where an app may turn it (Samsung).
      sound: { player: () => (watched ? watchedPlayer() : null), volume: platform.volume },
      // A phone's search (step 78d): the TV's own, its pick opened as OK on the TV's search (a channel as `playPicked`), none under the licence's lock.
      search: remoteSearch({
        engine: dataEngine(),
        locked: () => licenceLock !== null && licenceLock.holds(),
        open: (item, hit) => (item.kind === 'live' ? playPicked(hitFound(item, hit)) : openFound(item, hit)),
      }),
      // A phone's lineup (step 78e1): read as the TV's screens list it; a channel's tap played from its group (`playPicked`), none under the licence's lock.
      lineup: remoteLineup({ engine: dataEngine(), locked: () => licenceLock !== null && licenceLock.holds(), playFound: playPicked }),
      // A phone's edits (step 78f1): written as the TV's screens write them; then the live screen reads the lists and groups, or the channels, again.
      edits: { engine: dataEngine(), changed: (lists) => void (lists ? live.listsChanged() : live.channelsChanged()) },
      // A phone's "Keep as a helper" (step 79a2): the TV asks on the alert host, behind the parental PIN where one is set.
      alerts,
      pin: { has: () => dataEngine().lockState().then((state) => state.pin), ask: (done) => parental.ask(done) },
      // The desktop dev app answers as a Samsung (step 100a: every other app by its own name).
      tv: platform.id === 'browser' ? 'tizen' : platform.id,
      // A phone kept as a helper (step 79b3a): the TV listens for it, and the backup takes it (step 98f2).
      trusted: () => {
        helperLink.start();
        backup.changed();
      },
      // A phone taken (step 96i3): the `remote-used` mark (Home's "More" row, L6), and "Family helpers"' tip once the screen
      // it was taken on closed; none back on that page itself (`HELPERS_SCREEN`: its "Open Phone remote", step 96s).
      connected: () => {
        tipOffers?.note(REMOTE_USED);
        tipOffers?.afterClose(live.nav.top, 'helper-after-remote', 'helpers');
      },
      // A helper's settings (step 79d2): Settings' own language and player options, made below.
      settings: () => settingsOptions,
    });
    openRemote = () => remotePage.open();
    remoteHost.value = remotePage;
    // The settings' screens are in settings.js (step 35e): what they need from here is kept, and they are made when the file is in.
    const settingsOptions: SettingsOptions = {
      nav: live.nav,
      version: __APP_VERSION__,
      legal: { load: () => loadLegal(uiLanguage()), language: uiLanguage },
      engine: dataEngine(),
      refreshNow: () => (refreshes === null ? Promise.resolve() : refreshes.refreshNow()),
      offsetChanged: () => {
        live.guidesChanged();
        guide.guidesChanged();
      },
      platform,
      // A source with locked groups added while no PIN is set (step 38c3): the done view's "Set a PIN" opens the pad below.
      pairing: (nav, added) => pairingOn(nav, added, addLoader, holdRefreshes, (kept) => parental.choose(kept)),
      backup: {
        engine: dataEngine(),
        host: {
          request: backupCall,
          lang: tvLang,
          schedule: backup,
          notOffered: offered.notOffered,
          quiet,
          // The start's path again: "Welcome back".
          restart: () => startAgain(restartUrl(location.href)),
        },
      },
      sourceAdded,
      // Sources › "Add a source" (step 40f): the same loader as the phone's add, the refreshes held while it runs; a removal runs with the refreshes held too.
      addSource: { loader: addLoader, refusal: addRefusal, busy: holdRefreshes, setPin: (kept) => parental.choose(kept) },
      quiet,
      // "Usage and crash reports" (step 33b3): this TV's answer, then telemetry follows what was stored.
      telemetry: { engine: dataEngine(), lang: tvLang, setOn: (on) => telemetry.setOn(on), notOffered: offered.notOffered },
      // "Send a report to support" (step 33d2): main's parts and the session's last events; the worker adds the rest.
      report: { send: sendReport },
      // "Check the connection" (step 40a): the TV's online flag and the run's last stream; the servers through the data engine.
      connection: {
        online: () => navigator.onLine,
        last: () => lastPlay.value(),
        checkSources: (sources) => dataEngine().checkSources(sources),
        // Lablo's test stream (step 40b): the config's link while playback is allowed, on the app's player.
        test: {
          link: () => (playRefusal.value === null ? config.policy.value.testStream : null),
          player: watchedPlayer,
          playing: (on) => {
            testing = on;
            setPlayerChrome(document, on);
          },
        },
        // Lablo's speed test file (step 64b): the config's, read at each check.
        speed: { file: () => config.policy.value.speedTest },
      },
      // "Channel groups" (step 35d): after each edit the live screen reads the lists and groups again.
      listsChanged: () => void live.listsChanged(),
      // "Edit channel" and "Channels" (step 36c): after each edit the live screen reads the channels again.
      channelsChanged: () => live.channelsChanged(),
      // "Parental control" (step 38c1): the PIN pad below, and after each change of the locks every screen reads again.
      pad,
      locksChanged: () => {
        void live.channelsChanged();
        movies.catalogChanged();
        series.catalogChanged();
        search.catalogChanged();
        home.catalogChanged();
      },
      lifecycle: (listener) => platform.onLifecycle(listener),
      // "Language" (step 38d2): the page's language (LiveApp sets it; en-XA reads `en`); a switch
      // writes onboarding's answer (best effort: a write that fails leaves the next start in the old
      // language), then the live screen paints again in the new one, Settings included.
      language: {
        current: () => offeredLanguage(normalizeLang(document.documentElement.lang)),
        set: (picked) => {
          dataEngine()
            .editProfile(answerEdit({ language: picked }))
            .catch((error: unknown) => console.warn('The language was not saved', error));
          shown = picked;
          paint();
        },
      },
      // "Player" (step 38d3): the languages are the profile's (read at each stream's tracks); the
      // subtitles' size and the picture go through the player, as its own menus change them.
      player: {
        modes: () => livePlayer().pictureModes(),
        values: () => {
          const made = livePlayer();
          return {
            audio: memory.audioLang(),
            subtitles: memory.subtitleLang(),
            size: made.menu.size.value,
            picture: made.picture.value,
            clock: made.watchClock.value,
            still: made.stillHours.value,
            infoBar: made.infoBar.value,
            buffer: memory.bufferMode(),
            preview: memory.preview(),
            captionBg: memory.captionBackground(),
            captionColor: memory.captionColor(),
            largeText: memory.largeText(),
            theme: memory.theme(),
            density: memory.density(),
            logos: memory.logos(),
            view: memory.view(),
            guideDensity: memory.guideDensity(),
          };
        },
        setAudio: (lang) => memory.setAudioLang(lang),
        setSubtitles: (lang) => memory.setSubtitleLang(lang),
        setSize: (size) => livePlayer().setSubtitleSize(size),
        setPicture: (mode) => livePlayer().setPicture(mode),
        setClock: (on) => livePlayer().setWatchClock(on),
        // "Still watching?" and the sleep timer (step 39c): the player's; the timer's row reads its signal.
        setStill: (hours) => livePlayer().setStillHours(hours),
        setInfoBar: (seconds) => livePlayer().setInfoBar(seconds),
        sleep: () => livePlayer().sleep.value,
        setSleep: (minutes) => livePlayer().setSleep(minutes),
        // "Buffering" (step 39d): the profile's, read at the next play.
        setBuffer: (mode) => memory.setBufferMode(mode),
        // "Preview while browsing" (step 67c2): the profile's, and the live screen's at once.
        setPreview: (on) => {
          memory.setPreview(on);
          live.setPreviews(on);
        },
        // Step 43: the captions' look and "Larger text" (the profile's, shown at once).
        setCaptionBg: (value) => {
          memory.setCaptionBackground(value);
          appearance.setCaptionBackground(value);
        },
        setCaptionColor: (value) => {
          memory.setCaptionColor(value);
          appearance.setCaptionColor(value);
        },
        setLargeText: (on) => {
          memory.setLargeText(on);
          appearance.setLargeText(on);
        },
        // Settings › "Appearance" (step 82b): the theme, the profile's and shown at once.
        setTheme: (value) => {
          memory.setTheme(value);
          appearance.setTheme(value);
        },
        // "List density" (step 82c2): the profile's, and the live list's at once.
        setDensity: (value) => {
          memory.setDensity(value);
          live.setDensity(value);
        },
        // "Channel logos" (step 82c3): the same.
        setLogos: (value) => {
          memory.setLogos(value);
          live.setLogos(value);
        },
        // "Channel view" (step 82d): the same.
        // The guide reads it at its next open.
        setGuideDensity: (value) => memory.setGuideDensity(value),
        setView: (value) => {
          memory.setView(value);
          live.setView(value);
        },
      },
      // A login given again (step 32d4b): the source's own refresh with the schedule held (the
      // schedule keeps a refused `needs-login` for 2 h, and `refreshNow` reads only the guides), then
      // its guides at once and the screens. Always a new catalog (`force`, step 59): an Xtream
      // catalog's URLs carry the login, and another account's lists can be the same bytes, which a
      // plain refresh keeps (`unchanged`) with the old URLs, and the account's formats unread.
      refreshSource: (src, source) =>
        quiet(() => deviceTier().then((tier) => dataEngine().refresh({ src, source, force: true }, { lowTier: tier === 'low' }))).then((result) => {
          if (result.status === 'committed') {
            void refreshes?.refreshNow();
            sourceAdded();
          }
          return result;
        }),
      // A source whose refresh failed for space says so on its row (step 39s1).
      storageFull: (src) => storage.sourceFull(src),
      // Settings › "Reminders" (step 68b2): main's list, so a removal reaches the alert clock and the guide's details at once.
      reminders,
      // Its empty page's "Open the guide" (step 96s).
      guideReady: () => live.status.peek() === 'ready',
      // Settings › "My teams" (step 68d1): the followed texts' scans. A match's details (step 68d2): "Remind me" on
      // main's reminders; Watch and Start over play the channel from its group, the player over the page (as from the
      // search; nothing when it is gone or locked now).
      follows: {
        engine: dataEngine(),
        host: {
          reminders: followsReminders,
          watch: watchProgramme,
          // "Remind me of all" turned on (step 68e1): the reminders now.
          remindAll: () => void followReminders.run(),
        },
      },
      // Settings › "Prayer times" (step 69e1): main's prayer store, and the city picker on the live
      // screen (cities.js loads behind its own loading screen the first time).
      prayer: {
        settings: prayer.settings,
        set: (next) => prayer.set(next),
        // The Hijri date's rows (step 69f2).
        hijri: prayer.hijri,
        setHijri: (next) => prayer.setHijri(next),
        // The prayer feature's switch (step 69h).
        enabled: prayer.enabled,
        setEnabled: (on) => prayer.setEnabled(on),
        pick: (answer) => (cityPicker === null ? answer(null) : cityPicker.pick(answer)),
      },
      // Settings › "Licence" (step 72b): the row while the licence is a trial, a licence or locked; its page in licence.js.
      licence: { view: licence.view, open: () => licencePage.open() },
      // Settings › "Phone remote" (step 78a1): its screen in remote.js.
      remote: { open: () => remotePage.open() },
      // "Family helpers" (step 79a2): the phones kept as helpers, each call through a relay worker of its own; a removal reaches the listener (79b3a).
      helpers: linkedHelpers(dataEngine(), helperLink, () => backup.changed()),
      // Settings › "Your data" (legal run, Task 11): raw parts; settings.js builds the rest.
      yourData: { engine: dataEngine(), base: configRequest.base, lang: tvLang, backup: backupCall },
      loadYourData: files.yourData,
      // Settings › "Who's watching?" (step 81c3): the row only with more than one viewer.
      viewers: switchViewer && { open: switchViewer },
      // Settings › "Viewers" (step 81d1).
      viewerList: { open: (kids) => viewersPage.open(kids) },
    };
    // settings.js loads the first time Settings opens (or the guide's "Guide channel"): a loading screen meanwhile, Back cancels.
    // Its English words come with it (`loadSettingsFile`), added before Settings paints.
    const settings = createLazyFile<LoadedSettings>({
      nav: live.nav,
      load: () => files.settings().then((file) => file.loadSettings(settingsOptions)),
    });
    openSettings = () => settings.use((file) => file.settings.open());
    openConnection = () => settings.use((file) => file.settings.connection?.open());
    // The city picker (step 69c2): cities.js loads the first time it opens, behind its own loading screen.
    cityPicker = createCityPickerHost({ nav: live.nav, platform, country: tvCountry, load: loadCitiesFile });
    const cities = cityPicker;
    // Before a first PIN (step 38c2): settings.js' login check, `matched` once a source's login was typed again.
    // The rails' no-PIN dialog and Settings › "Viewers"' "Set as kids" (step 81i) run it.
    const pinLoginCheck = (matched: () => void): void =>
      settings.use((file) => {
        file.settings.parental?.check.run(matched);
      });
    // Parental control (step 38b): the rails' last entry, the PIN pad, and the end of an unlocked
    // session when the app is hidden. After an unlock or a relock every screen reads again; Back on
    // the pad that asks when the app comes back starts the app again, locked.
    const parental = createParental({
      nav: live.nav,
      engine: dataEngine(),
      lifecycle: (listener) => platform.onLifecycle(listener),
      changed: (unlocked) => {
        void live.lockChanged(unlocked);
        movies.lockChanged(unlocked);
        series.lockChanged(unlocked);
        search.catalogChanged();
        home.catalogChanged();
      },
      // (The plain address: after a restore, `restored=1` would show "Welcome back" again, step 81c3.)
      restart: plainStart,
      // The no-PIN dialog's "Set a PIN" (step 38c2): settings.js's login check first.
      check: pinLoginCheck,
      // The TV's first PIN (step 96i3, `kids-after-pin`): "Profiles"' tip once the pad closed.
      kept: () => tipOffers?.afterClose(live.nav.top, 'kids-after-pin'),
    });
    lockEntry = () => parental.toggle();
    playerLifecycle = parental.heldLifecycle;
    // OK on a channel opens the player on the live navigator (step 20a); Back returns to its row.
    const kept = memory.subtitleSize();
    const picture = memory.picture();
    // A key on an alert counts as the live screen's and the player's (the refresh pause, "Still watching?"), and hides the key strip (step 96i4).
    alertKey = () => {
      live.activity();
      player?.activity();
      tipStrip.key();
    };
    player = createPlayer({
      nav: live.nav,
      list: live.list,
      player: watchedPlayer,
      chrome: (on) => setPlayerChrome(document, on),
      // The live list's preview (step 67b): the page's hole around its box.
      previewChrome: (on) => setPreviewChrome(document, on),
      // A preview left resting (step 67d2): the list says why and waits for a key.
      previewRested: (reason) => live.restPreview(reason),
      // A prayer alert's pause ended the preview (step 69e2b): its end has the list preview its focused channel again.
      previewAgain: () => live.previewChanged(),
      // Back from the player: the list on the channel that played (its preview on when Back kept the stream, step 67c), and the guide when the player opened from it.
      closed: (index, kept) => {
        live.focusRow(index, kept);
        guide.follow(index);
      },
      // BACK on a live channel (step 67c): its stream goes on in the live list's box, when the player closes onto the list itself, not under the gate, for a channel that may preview.
      keep: (_index, row) => (!gateStopped && live.nav.top === live.home && live.mayPreview(row) ? boxNow(storage.full.peek()) : null),
      // (From "Recently watched", step 92b, the channel's own group: the profile doesn't name that entry.)
      tuned: (row, index) => memory.tuned(row.item, row.number, live.shownCategory(row.item), index),
      outputFormats: (src) => sourceFacts.get(src)?.outputFormats ?? null,
      catchupRequest: (row, programme, from) => catchupRequest(row, programme, sourceFacts.get(row.item.src), Date.now(), from),
      // A catch-up playing on past its programme (step 25d): the programme aired then, as the guide shows it.
      programmeAt: (row, at) =>
        dataEngine()
          .nowNext([row.item.key], at)
          .then((found) => {
            const now = found.length === 0 ? null : found[0]!.now;
            return now === null ? null : { start: now.start, end: now.end, title: now.title };
          }),
      // "Start over" on the info bar (step 66c): the programme on air by the list's now/next, when the archive holds it; asked again as the list or its minute moves.
      startOver: (row) => {
        const guide = live.list.guide(row.item.key);
        return startOverProgramme(row, guide === undefined ? null : guide.now, Date.now());
      },
      listed: computed(() => [live.version.value, live.clock.value]),
      // Pause on live (step 66d): the programme on air at the pause by the list's now/next, when the channel has catch-up.
      heldProgramme: (row, at) => heldProgramme(row, live.list.guide(row.item.key), at),
      // The live seek bar (step 96o2, W1): the same programme, asked as the bar shows it.
      liveProgramme: (row, at) => heldProgramme(row, live.list.guide(row.item.key), at),
      // The bar opened onto that timeline (step 96o2b): the start's tip may be its key strip, once.
      liveSeekOpened: () => tipOffers?.strip('catchup-keys'),
      // The focus on a button with a colour key's mark (step 96o3, W2): the start's tip may be the strip that says what the marks are.
      colourKeyFocused: () => tipOffers?.strip('colour-keys'),
      ...(kept === null ? {} : { subtitleSize: kept }),
      sized: (size) => memory.setSubtitleSize(size),
      ...(picture === null ? {} : { picture }),
      pictured: (mode) => memory.setPicture(mode),
      // "Clock while watching" (step 39a).
      watchClock: memory.clock(),
      watchClocked: (on) => memory.setClock(on),
      // "Still watching?" (step 39c): its hours; the sleep timer lives in the player, for this run only.
      stillHours: memory.stillHours(),
      stillSet: (hours) => memory.setStillHours(hours),
      // "Info bar stays" (step 96n1): its seconds.
      infoBar: memory.infoBar(),
      infoBarSet: (seconds) => memory.setInfoBar(seconds),
      // The Guide key on a channel (step 39a): the guide on the channel's row, over the live screen or the guide.
      toGuide: (under) =>
        guideFromPlayer(
          under,
          () => live.status.value === 'ready',
          (row) => guide.open(row),
        ),
      // Where a movie is (step 26d): every 10 s while it plays, and when it stops, is left or the app hides; an episode's with its show (step 27c1),
      // and whether one comes after it (step 27d: "Continue watching").
      progressed: (item, positionMs, lengthMs, ended, showKey, more) => progress.save(item.key, positionMs, lengthMs, ended, showKey, more),
      // "Watched" (step 92c): a movie, or an episode's show, once it starts playing.
      started: (item, showKey) => progress.started(item, showKey),
      // Held after an unlocked session until the PIN (step 38b), as the controller's is.
      lifecycle: parental.heldLifecycle,
      // The network came back (step 42a): the internet's error card plays again by itself once `online` has held.
      networkBack: networkReturns(window, () => navigator.onLine),
      // The config's disable-playback (step 30c2b). The start's last channel plays before the cached policy arrives, then stops.
      refusal: playRefusal,
      // Each config answer (step 30c3b): the stream on show is asked about again, after the query worker read the new blocklist.
      blocklist: config.last,
      // The info bar's star (step 35c): the panel edits the favourites lists, then the live screen reads them again.
      favourites: { edit: (edit) => dataEngine().editProfile(edit), lists: live.lists, changed: () => live.listsChanged(), platform },
      // The info bar's pencil (step 36c): settings.js's "Edit channel" over the player.
      editChannel: {
        open: (item, closed, stop, streamInfo, sleep) => settings.use((file) => file.settings.channel.openOver(item, closed, stop, streamInfo, sleep)),
        close: () => settings.loaded.value?.settings.channel.close(),
      },
      // The error card's "Help" (step 96r2): settings.js's page about the failure, over the player.
      help: {
        open: (topic, stop) => settings.use((file) => file.settings.help.openOver(topic, stop)),
        close: () => settings.loaded.peek()?.settings.help.closeOver(),
      },
      kids,
    });
    // The channel watched last plays once the query worker gives it (step 38b): a locked one, or one
    // gone from the catalog, doesn't play; nor does it once the user has moved on.
    if (resume !== null && resumeCheck !== null) {
      const last = player;
      resumeCheck.then(
          (found) => {
            // Not under the licence's lock (step 72c: known at the first paint from the last start's hint).
            if (found.length > 0 && live.nav.top === live.home && licence.locked.peek() === null) last.resume({ item: resume.item, number: resume.number }, resume.index);
            resumed();
          },
          (error: unknown) => {
            console.warn('The last channel could not be checked', error);
            resumed();
          },
        );
    }
    // Something plays, full screen: a licence that is paid back only while it wasn't used is used now.
    const using = player;
    effect(() => {
      if (licence.view.value !== null && using.open.value && using.status.value.state === 'playing') licence.played();
    });
    // The reminders' alerts (step 68b1): one minute before, through the alert host, while the app shows.
    // Watch plays the channel from its group, as a search hit (the player closed first).
    const watching = player;
    createReminderClock({
      reminders: reminders.list,
      alerts,
      // Its channel at alert time: none when it is gone or locked now (no alert then).
      find: (reminder) => dataEngine().located({ key: reminder.key }),
      watch: (channel) => watchReminder(watching, (found) => void live.playFound(found), channel),
      done: (reminder) => {
        reminders.remove(reminder.key, reminder.start);
      },
      lifecycle: (listener) => platform.onLifecycle(listener),
    }).start();
    // The start's one tip (step 96i1, ux-pass L2): the trial's warning, "What's new" and every one-time hint share it.
    const tips = createTipBudget({
      shown: () => dataEngine().profile().then((profile) => (profile === null ? [] : tipsShownOf(profile.doc))),
      kids,
      playerOpen: watching.open,
      infoBar: watching.info,
      mark: (id) => void dataEngine().editProfile({ kind: 'tip', id }),
    });
    if (introShown) tips.claim('who-intro');
    // The usage report counts each card shown and its answer (step 96i6), the id and the answer only; never the prayer
    // offer's, which `tipEvent` gives nothing for.
    const recordTip = (id: string, answer: string): void => {
      const event = tipEvent(Date.now(), id, answer);
      if (event !== null) telemetry.record(event);
    };
    // The tips' cards (step 96i2): tips.js loads quietly when one is offered; "Show me" opens its Settings page.
    tipOffers = createTipOffers({
      load: files.tips,
      budget: tips,
      alerts,
      playerOpen: watching.open,
      nav: live.nav,
      open: (target, row) => settings.use((file) => file.settings.openItem(target, row)),
      answered: recordTip,
      strip: { host: tipStrip, infoBar: watching.info },
    });
    // The TV's own keyboard (step 96i3, ux-pass L2's `keyboard-phone`): its second opening in a start earns "Phone remote"'s
    // tip, offered once that keyboard closed and stayed closed (never over the keys).
    const screenKeyboard = sharedScreenKeyboard();
    let keyboardOpens = 0;
    let keyboardTip = false;
    screenKeyboard.subscribe((open) => {
      if (open) {
        keyboardOpens += 1;
        if (keyboardOpens === 2) keyboardTip = true;
      } else if (keyboardTip)
        void Promise.resolve().then(() => {
          if (!keyboardTip || screenKeyboard.isOpen) return;
          keyboardTip = false;
          tipOffers?.offer('keyboard-phone');
        });
    });
    // The keyboard's "Phone" key (step 96x, ux-pass P2): the field goes to a phone. None on a screen the licence's lock shows
    // (Phone remote can't open over it), nor in onboarding; the gate ends any edit itself. Its press answers the tip above.
    setScreenKeyboardPhone(() =>
      licenceLock !== null && licenceLock.holds()
        ? null
        : () => {
            keyboardTip = false;
            remotePage.type();
          },
    );
    // The first "Still watching?" (step 96i3, `sleep-after-still`): the sleep timer's tip once the player closed. Not after
    // the sleep timer's own end: that one is known already.
    let stillAsked = false;
    watching.still.subscribe((prompt) => {
      if (prompt !== null && prompt.reason === 'idle') stillAsked = true;
    });
    watching.open.subscribe((open) => {
      if (open || !stillAsked) return;
      stillAsked = false;
      tipOffers?.offer('sleep-after-still');
    });
    // "What's new" (step 96i5, ux-pass L8): this version's card once, after the trial's first look (its card wins the start)
    // and with the player closed. The start after setup or a restore marks it with no card: nothing new to hear on this TV.
    /** Runs `then` with the player closed: now, or once it next closes. */
    const whenClosed = (then: () => void): void => {
      let asked = false;
      let stop = (): void => undefined;
      stop = watching.open.subscribe((open) => {
        if (open || asked) return;
        asked = true;
        // (A call inside `subscribe` itself stops nothing yet: the line after it does.)
        stop();
        then();
      });
      if (asked) stop();
    };
    let offerWhatsNew = (): void => undefined;
    if (!kids && whatsNew !== null) {
      const entry = whatsNew;
      const id = whatsNewId(entry.version);
      if (setupEnded || restored) tips.note(id);
      else offerWhatsNew = () => whenClosed(() => tipOffers?.offer(id, (file) => file.whatsNew(entry)));
    }
    // The prayer offer (step 96j3, ux-pass L5): an Arabic or Gulf TV with no prayer city, on a start after a channel played
    // (never setup's or a restore's), asked after "What's new" (which wins the start). tips.js and cities.js load quietly
    // first: a failed load shows nothing and marks nothing. The city (or one from the picker) stores a notice at each prayer.
    // In Ramadan (step 96j4), its Ramadan card instead: Iftar and Suhoor beside the clock, the picker its one way to a city.
    const offerPrayer = (): void => {
      if (kids || setupEnded || restored) return;
      void Promise.all([dataEngine().profile(), tvCountry()]).then(
        ([profile, country]) => {
          if (profile === null) return;
          // The channels played last (the viewer's own): none before the first play.
          const channels = (profile.doc as { channels?: unknown }).channels;
          const id = prayerOfferFor({
            language: uiLanguage(),
            country,
            city: prayerOf(profile.doc) !== null,
            off: prayerOffOf(profile.doc),
            kids,
            played: Array.isArray(channels) && channels.length > 0,
            // The TV's date in Ramadan by the viewer's Hijri adjust, as the countdowns count it (step 69f2).
            ramadan: isRamadan(civilDay(live.clock.peek()), prayer.adjust.peek()),
          });
          if (id !== null) whenClosed(() => askPrayer(id, country));
        },
        () => undefined,
      );
    };
    /** The prayer offer's answer (steps 96j3, 96j5): its city (`show`) or the picker's (`other`) stored, then "Prayer times are on". */
    const prayerAnswered = (file: TipsFile, choice: CityChoice | null, answer: string): void => {
      const store = (picked: CityChoice | null): void => {
        if (picked === null) return;
        prayer.set(offeredPrayer(picked));
        const done = file.prayerDone(picked);
        alerts.show({ id: 'tip-prayer-done', priority: ALERT_PRIORITY.low, actions: done.actions ?? ['ok'], text: done.text });
      };
      if (answer === 'show') store(choice);
      else if (answer === 'other') cities.pick(store);
    };
    const askPrayer = (id: PrayerOfferId, country: string | null): void => {
      // A city set meanwhile (Settings › "Prayer times") ends it.
      if (prayer.settings.peek() !== null) return;
      let file: TipsFile | null = null;
      let offered: PrayerOffer | null = null;
      tipOffers?.offer(
        id,
        (tipsFile) =>
          loadCitiesFile().then((citiesFile) => {
            file = tipsFile;
            // (The Ramadan card's one button opens the picker, which reads the cities loaded here.)
            if (id === 'prayer-ramadan') return tipsFile.prayerRamadan();
            offered = tipsFile.prayerOffer(citiesFile, country);
            return offered.card;
          }),
        (answer) => {
          if (file !== null) prayerAnswered(file, offered?.choice ?? null, answer);
        },
      );
    };
    // The welcome tour (step 96j5, ux-pass U1): three cards the first time the player closes onto the live list in a start
    // whose profile has not seen it (setup's own start too), through the start's budget, so a card that took the start goes
    // first. "Show me" opens its feature and ends the tour. The dev server and the test copy ask for it (`?tour=on`).
    const tourPrayer = (file: TipsFile, country: string | null): void => {
      // The tour holds the start's tip, so its prayer card makes the offer at once, and marks it: never offered again.
      // With a city set meanwhile, Settings › "Prayer times".
      if (prayer.settings.peek() !== null) {
        settings.use((loaded) => loaded.settings.openItem('prayer'));
        return;
      }
      loadCitiesFile().then(
        (citiesFile) => {
          const offered = file.prayerOffer(citiesFile, country);
          tips.note('prayer-offer');
          const { card } = offered;
          void alerts.show({ id: 'tip-prayer-offer', priority: ALERT_PRIORITY.low, actions: card.actions ?? TIP_ACTIONS, text: card.text }).answer.then((answer) => {
            prayerAnswered(file, offered.choice, answer);
          });
        },
        (error: unknown) => console.warn('The prayer offer could not be shown', error),
      );
    };
    const tour = (): void => {
      void tvCountry().then((country) => {
        const language = uiLanguage();
        let file: TipsFile | null = null;
        tipOffers?.offer(
          'welcome',
          (tipsFile) => {
            file = tipsFile;
            return tipsFile.welcome(language, country)[0] ?? null;
          },
          (answer, card) => {
            const step = (card as Partial<WelcomeCard>).step;
            if (answer !== 'show' || file === null) return;
            if (step === 'phone') remotePage.open();
            else if (step === 'follow') settings.use((loaded) => loaded.settings.openItem('follows'));
            else if (step === 'viewers') viewersPage.open();
            else if (step === 'prayer') tourPrayer(file, country);
          },
        );
      });
    };
    if (!kids && tourOn(location.search)) {
      let wasOpen = watching.open.peek();
      let waiting = true;
      const stop = watching.open.subscribe((open) => {
        const closed = wasOpen && !open;
        wasOpen = open;
        if (!closed || !waiting) return;
        // After the navigator's own change: the live list on top, not a page the player closed onto.
        void Promise.resolve().then(() => {
          if (!waiting || watching.open.peek() || live.nav.top !== live.home) return;
          waiting = false;
          stop();
          tour();
        });
      });
    }
    // The trial's warnings (step 96h2, ux-pass T2): a card at 7, 3 and 1 day(s) left, once each, never over the player; none for a kids viewer.
    if (!kids)
      startTrialWarn({
        view: licence.view,
        playing: watching.open,
        lifecycle: (listener) => platform.onLifecycle(listener),
        alerts,
        warned: () => dataEngine().profile().then((profile) => (profile === null ? null : trialWarnedOf(profile.doc))),
        mark: (warned) => void dataEngine().editProfile({ kind: 'trialWarned', ends: warned.ends, bucket: warned.bucket }),
        buy: () => licencePage.buy(),
        // Legal Task 13: a licence from a stopped code (terms 9.3), on the Licence page once a day.
        notice: () => licencePage.open(),
        claim: () => tips.claim('trial'),
        settled: () => {
          offerWhatsNew();
          offerPrayer();
        },
      });
    // The prayer alerts (step 69e2a): a card at each alerted prayer's minute, while the app shows.
    // Pause and Mute (step 69e2b): the player, its controller once made, and the TV's screen reader.
    // From prayer.js (step 96a), loaded the first time the feature is on with a city; the Ramadan countdowns' maths too.
    const countdownOf = signal<PrayerFile['ramadanCountdown'] | null>(null);
    loadPrayerWhenOn({
      active: prayer.active,
      opened: ({ createPrayerClock, playerActs, ramadanCountdown }) => {
        createPrayerClock({
          // The settings while the prayer feature is on (step 69h): off, no alert, and a card on show closes.
          settings: prayer.active,
          adjust: prayer.adjust,
          alerts,
          lifecycle: (listener) => platform.onLifecycle(listener),
          act: playerActs({ player: watching, controller: () => (watched ? watchedPlayer() : null), screenReader: () => platform.screenReader() }),
        }).start();
        countdownOf.value = ramadanCountdown;
      },
    });
    // The storage line came or went (step 39s1): the preview's box moves with the list.
    const previewed = player;
    storage.full.subscribe((full) => {
      const at = previewed.previewing.peek();
      if (at !== -1) previewed.preview(at, boxNow(full));
    });
    // The config's disable-playback lifted (step 67c): the focused channel previews again, with no move.
    let refusedBefore = playRefusal.peek() !== null;
    playRefusal.subscribe((rule) => {
      if (refusedBefore && rule === null) live.previewChanged();
      refusedBefore = rule !== null;
    });
    // Ramadan's Iftar and Suhoor countdowns (step 69f1): on the live screen's minute tick, with a city chosen; the fast days by the
    // viewer's Hijri adjust (step 69f2). The Hijri date beside the clock (step 69f2), with its option on.
    // Neither while the prayer feature is off (step 69h).
    // (None until prayer.js is in: it holds the maths.)
    const ramadan = computed(() => {
      const countdown = countdownOf.value;
      return countdown === null ? null : countdown(prayer.active.value, live.clock.value, prayer.adjust.value);
    });
    const hijriDate = computed(() => shownHijri(prayer.shownHijri.value, live.clock.value));
    showFocus(live.nav);
    paint = () => render(<views.Live platform={platform} live={live} language={shown} player={player} settings={settings} cities={cities} guide={guide} movies={movies} series={series} details={details} show={show} searchPage={search} home={home} parental={parental} favourites={listFavourites} storageFull={storage.full} ramadan={ramadan} hijri={hijriDate} licence={licence.view} licencePage={licencePage} remotePage={remotePage} viewersPage={viewersPage} onLanguage={listenForHelpers} onKey={tipStrip.key} />, into);
    paint();
    // The player's engines (AVPlay's object on Tizen) take most of a second to make on the Samsung TV
    // (step 39s4): made once the live screen has painted, while the query worker answers the check
    // above, instead of after it. A start with no last channel still makes none.
    if (resumeCheck !== null) {
      setTimeout(() => {
        try {
          playerController();
        } catch (error) {
          // The first play says so again, on its error card.
          console.warn('The player could not be made ahead of the last channel', error);
        }
      }, 0);
    }
    startRefreshes(live, guide, [movies, series], search, home, readFacts, restored ? 0 : undefined);
    backup.start();
    telemetry.start();
    // The licence's first run once this screen has painted (step 72a); not stopped by the gate.
    licence.start();
    // The sync (step 80e2): its first pull 10 s on; stopped by the gate, not by the lock. What a
    // run changed (step 80f2): removed sources lose their catalogs, added ones load, the app reads it.
    sync.last.subscribe(
      (answer) =>
        void applySync(answer, {
          removeSource: (src) => dataEngine().removeSource(src),
          quiet,
          refresh: (catalogs) => void refreshes?.refreshNow(catalogs),
          told: (settings) => {
            sourceAdded();
            backup.changed();
            whoWatches?.read();
            if (settings) {
              void dataEngine().profile().then((profile) => prayer.load(profile));
              void followReminders.run();
            }
          },
        }),
    );
    sync.start();
    // The lock (step 72c): over the live list and the covered screens, the lock card; Settings and the rest stay open.
    // Locked already (the last start's hint): the card at once.
    const covered = [GUIDE_SCREEN, DETAILS_SCREEN, NOW_SCREEN, MOVIES_SCREEN, SERIES_SCREEN, MOVIE_SCREEN, SHOW_SCREEN, SEARCH_SCREEN, HOME_SCREEN, HOME_DETAILS, 'player', 'tracks', FAVOURITES_SCREEN, NEW_LIST_SCREEN];
    licenceLock = createLicenceLock({
      nav: live.nav,
      home: live.home,
      locked: licence.locked,
      // settings.js's screens over the player ("Edit channel") go with it.
      covers: (id) => covered.indexOf(id) !== -1 || (settings.loaded.peek()?.over(id) ?? false),
      stop: () => {
        player?.close();
        player?.endPreview();
      },
      show: () => licencePage.lock(),
      lifted: () => live.previewChanged(),
    });
    licenceLock.start();
    // (A kids viewer's start: a restore's logins wait for an adult, step 81e2.)
    if (!kids) {
      if (toSources) settings.use((file) => file.settings.openItem('sources'));
      else if (toGuides) settings.use((file) => file.settings.openItem('guides'));
    }
    // Under the gate's `disable-app` or update (step 30c2a): the player closes, the refreshes and the backup's uploads stop, until it lifts.
    gated = {
      stop: () => {
        player?.close();
        // The live list's preview too (step 67b): nothing plays under the gate.
        player?.endPreview();
        refreshes?.dispose();
        refreshes = null;
        backup.stop();
        telemetry.stop();
        sync.stop();
      },
      resume: () => {
        // The live list's preview again (step 67c), with no move.
        live.previewChanged();
        // Under a hold (a removal, an add) the last to let go starts them.
        if (refreshHold.holders() === 0) startRefreshes(live, guide, [movies, series], search, home, readFacts);
        backup.start();
        telemetry.start();
        sync.start();
      },
    };
  }

  /** The app starts again on the profile a restore left: "Welcome back" (as after Settings' "Restore it"), or plainly when a source got there meanwhile. */
  function restartOn(restored: boolean): void {
    if (restored) location.replace(restartUrl(location.href));
    else location.reload();
  }

  /** How long a start waits for the config, when it has to know whether a trial is at stake. */
  const CONFIG_WAIT_MS = 4_000;

  /** Runs `then` once `known` holds a value, or with `unknown` after `CONFIG_WAIT_MS`. */
  function whenKnown<T>(known: ReadonlySignal<T | undefined>, unknown: T, then: (value: T) => void): void {
    let done = false;
    const settle = (value: T): void => {
      if (done) return;
      done = true;
      then(value);
    };
    known.subscribe((value) => {
      if (value !== undefined) settle(value);
    });
    setTimeout(() => settle(unknown), CONFIG_WAIT_MS);
  }

  /** What setup needs to know of the terms: why they are asked about, and this TV's answers so far. */
  function termsHost(due: AgreeDue | null, licensed: boolean, answers: TvAnswers): TermsHost {
    return { due, licensed, country: offered.country, abroad: () => abroadDue(answers, offered.country.peek()), load: loadLegal, page: (language) => configRequest.base + '/terms?lang=' + language };
  }

  /** The start's spinner, until its screen is ready. */
  function starting(into: Element): void {
    render(<views.Starting />, into);
  }

  /**
   * The start of a TV that has its source, after what it still has to answer: its own answers are in
   * no backup, so a TV whose profile came back is asked here, before "Who's watching?" and the live
   * screen, where the licence chooses its number and the backup and the reports go by the answers.
   *
   * Only a TV that misses one waits for the config (is a trial at stake?). One that was never asked
   * about a trial, because no rule locked TVs at its setup, is asked once such a rule has come
   * (`readTrialAsk`). One that agreed to older terms waits for its licence's kept state too: with a
   * licence it may keep them, and a state that doesn't come in time counts as one.
   */
  function startAnswered(into: Element, profile: LoadedProfile | null, restored: boolean, toSources = false, toGuides = false): void {
    const go = (asked: LoadedProfile | null): void => startWith(into, asked, restored, toSources, toGuides);
    const answers = answersOf(profile);
    const missing = missingQuestions(answers, Date.now(), readTrialAsk(localStore()), offered.country.peek());
    if (profile === null || missing.length === 0 || startPoint(profile).screen !== 'home') {
      go(profile);
      return;
    }
    starting(into);
    applyLook(profile);
    // (Started again by `startWith`: only the first call counts.)
    config.start();
    const due = agreeDue(answers, Date.now());
    const language = startPoint(profile).language;
    const show = (weeks: number | null, licensed: boolean): void => {
      const ask = missingQuestions(answers, Date.now(), weeks !== null, offered.country.peek());
      if (ask.length === 0) {
        go(profile);
        return;
      }
      void Promise.all([loadOnboarding({ load: files.onboarding }), loadLegal(language ?? 'en')]).then(([{ createOnboarding, OnboardingApp }]) => {
        let saved: Promise<unknown> = Promise.resolve();
        const asking = createOnboarding({
          platform,
          // (No source is added here.)
          loader: createEngineLoader({ engine: dataEngine(), tier: () => Promise.resolve('full'), languages: () => [] }),
          initial: { language },
          catalogs: CATALOGS,
          ask,
          terms: termsHost(due, licensed, answers),
          trial: { weeks: signal(weeks), unknown: weeks },
          answer: (answer) => {
            saved = Promise.all([saved, saveAnswer(answer)]);
          },
        });
        showFocus(asking.nav);
        const finish = (): void => {
          starting(into);
          asking.dispose();
          // The answers are kept before anything goes by them; then the profile with them.
          void saved.then(() => dataEngine().profile()).then(
            (after) => go(after ?? profile),
            () => go(profile),
          );
        };
        render(<OnboardingApp platform={platform} onboarding={asking} PairPage={views.PairPage} onFinish={finish} />, into);
      }, () => go(profile)); // (A file of the app's own package that doesn't load is a broken install: asked at the next start, not locked out.)
    };
    whenKnown(trialAtStake, trialWeeksUnknown(neverOnline), (weeks) => {
      // (Where its data's country is still to be answered, nothing is sent first: such a TV may keep the old terms.)
      const abroad = abroadDue(answers, offered.country.peek());
      if (due === null || due === 'first' || abroad) {
        show(weeks, abroad);
        return;
      }
      if (answers.trialId !== undefined) trialAnswered.value = true;
      licence.start();
      whenKnown(
        computed(() => (licence.view.value === null ? undefined : licence.view.value.state === 'licensed')),
        true,
        (licensed) => show(weeks, licensed),
      );
    });
  }

  /**
   * Onboarding (RELAY steps 13a and 13b): the source loads through the data engine, and every
   * answer goes into the profile as it is given. "Start watching" opens the live screen.
   *
   * Telemetry's sends start here only on a TV that said yes to the reports before (`answers`) and has no terms due: its
   * sources are all gone. The gate's `disable-app` stops them meanwhile, as on the live screen.
   *
   * `before`: the live screen was shown on this TV before, so it isn't stopped where Lablo isn't offered.
   *
   * The screens come from onboarding.js (step 96a), with the start's spinner up while it loads.
   */
  function showOnboarding(into: Element, language: Language | null, answers: TvAnswers, before: boolean): void {
    void loadOnboarding({ load: files.onboarding }).then((file) => openOnboarding(into, file, language, answers, before));
  }

  function openOnboarding(into: Element, { createOnboarding, OnboardingApp }: OnboardingFile, language: Language | null, answers: TvAnswers, before: boolean): void {
    const data = dataEngine();
    let onboarding: Onboarding | null = null;
    const sends = onboardingSends(telemetry, () => gateStopped);
    gated = sends;
    // (Not before terms that are due: "Your choices" asks about the reports again.)
    if (saidYes(answers, 'reports') && agreeDue(answers, Date.now()) === null && !abroadDue(answers, offered.country.peek())) sends.agreed();
    const loader = createEngineLoader({
      engine: data,
      tier: () => platform.info().then(
        (info) => info.tier,
        (): DeviceTier => 'full',
      ),
      languages: () => {
        const picked = onboarding?.language.peek() ?? null;
        return picked === null ? [] : [picked];
      },
    });
    const started = createOnboarding({
      platform,
      loader,
      initial: { language },
      // A pick loads its language's file before the terms (step 84a2), and the terms in it.
      catalogs: CATALOGS,
      // A TV that agreed to these terms before (its sources are all gone) isn't asked again.
      terms: termsHost(agreeDue(answers, Date.now()) === null ? null : 'first', false, answers),
      // Lablo isn't offered in this TV's country: setup stops after the language.
      ...(before ? {} : { closed: offered.notOffered }),
      // The config's block-new-sources (step 30c2b), read at "Add source".
      refusal: addRefusal,
      // "Use your phone" (step 31c2a): the pairing screen, its source added by the same loader. Not on
      // a phone (step 103a2a): it is the phone. A tablet keeps it.
      ...(platform.touch?.phone === true ? {} : { pairing: (nav: Navigator, added: (draft: SourceDraft, result: LoadResult) => void) => pairingOn(nav, added, loader) }),
      // "Restore with a backup code" (step 32d3c): the backup worker restores over no profile or a
      // sourceless one, after the refresh slot is free; the app then starts again on the profile.
      restoreCode: {
        engine: data,
        build: { platform: BACKUP_BUILD.platform, appId: BACKUP_BUILD.appId, base: configRequest.base },
        underId: () => backupCall().then((call) => call.secret !== null),
        slotFree: refreshSlotFree,
        restart: restartOn,
      },
      // "I used Lablo on this TV before": the one read of the TV's ID before a question of its own, for the one look-up
      // it was pressed for. Restored: the app starts again, as after the code's.
      lookBack: {
        engine: {
          restoreBackup: (request, options) => {
            lookingUp = true;
            const ended = (): void => {
              lookingUp = false;
            };
            const answer = data.restoreBackup(request, options);
            answer.then(ended, ended);
            return answer;
          },
          profile: () => data.profile(),
        },
        request: () => lookupRequest(platform, BACKUP_BUILD, configRequest.base),
        slotFree: refreshSlotFree,
        restart: restartOn,
      },
      // The done screen's "Set a PIN" (step 38c3): a pad of onboarding's own, with no session to end on hide (nothing is unlocked).
      pad: (nav) => createParental({ nav, engine: data, changed: () => undefined, restart: () => location.reload() }),
      answer: (answer) => {
        void saveAnswer(answer);
        const { choices } = answer;
        if (choices === undefined) return;
        // A yes to the reports starts them here; a no, after an earlier yes, drops what is held.
        telemetry.load(choices.reports);
        if (choices.reports) {
          sends.agreed();
          void recordTv(Date.now()).catch((error: unknown) => console.warn('The TV was not recorded', error));
        }
      },
      // What "Not now" to the TV's ID costs: the trial, asked about only where the config locks this TV.
      trial: { weeks: trialAtStake, unknown: trialWeeksUnknown(neverOnline) },
    });
    onboarding = started;
    showFocus(started.nav);
    const finish = (): void => {
      const picked = started.language.peek();
      setupEnded = true;
      started.dispose();
      const live = (several = false): void => showLive(into, picked, null, false, false, false, several);
      if (!introOn(location.search)) {
        live();
        return;
      }
      // The one viewer's intro (step 96w), once; what the viewer picked there keeps is read before the live screen.
      data.profile().then(
        (profile) => {
          if (profile === null || !introDue(profile)) {
            live();
            return;
          }
          introShown = true;
          whoStart(into, profile, (after) => {
            memory.load(after);
            loadViewer(after);
            live(severalIn(after));
          }, true);
        },
        () => live(),
      );
    };
    // (The pairing screen's view from main.js, which settings.js, licence.js and remote.js share.)
    render(<OnboardingApp platform={platform} onboarding={started} PairPage={views.PairPage} onFinish={finish} />, into);
  }

  /** More than one viewer in the profile. (The raw list's length: main reads no viewer; startup.js asks nothing if only one is readable.) */
  function severalIn(profile: LoadedProfile | null): boolean {
    const viewers = profile === null ? undefined : (profile.doc as { viewers?: unknown }).viewers;
    return Array.isArray(viewers) && viewers.length > 1;
  }

  /**
   * Whether setup ends with the one viewer's intro (step 96w): one viewer, the intro not shown yet
   * on this TV, and no lock on the live screen: the licence's, or the one a "Not now" to the trial
   * brings where the config locks TVs (no free trial).
   */
  function introDue(profile: LoadedProfile): boolean {
    if (severalIn(profile) || tipsShownOf(profile.doc).indexOf('who-intro') !== -1 || licence.locked.peek() !== null) return false;
    const policy = licencePolicyOf(config.last.peek(), neverOnline);
    return answeredYes(answersOf(profile), 'trialId') !== false || policy === null || policy === undefined || policy.lockFrom === null;
  }

  /** What main keeps of the viewer watching, beside the player's memory. */
  function loadViewer(profile: LoadedProfile | null): void {
    progress.load(profile);
    reminders.load(profile);
    prayer.load(profile);
  }

  /** The profile's captions, text size and theme, for every screen from here on. */
  function applyLook(profile: LoadedProfile | null): void {
    memory.load(profile);
    appearance.setCaptionBackground(memory.captionBackground());
    appearance.setCaptionColor(memory.captionColor());
    appearance.setLargeText(memory.largeText());
    appearance.setTheme(memory.theme());
  }

  /**
   * The start's screen for `profile`: the live screen when it has a source, else onboarding; then
   * the gate and the config. `restored` (step 32c2): the profile has just come back from a backup,
   * so the channel watched last doesn't play by itself (its catalog is being read again, and its
   * address may be months old) and the catalogs are read at once.
   *
   * A profile with more than one viewer asks "Who's watching?" first (step 81c2), with its
   * appearance (Larger text) applied, then starts again with the picked viewer's view (`asked`).
   * The worker's view says when that viewer is a kids viewer (step 81e2, `kids`).
   */
  function startWith(into: Element, profile: LoadedProfile | null, restored: boolean, toSources = false, toGuides = false, asked = false): void {
    // The start's first frame (step 86b), asked for before anything else waits for it, so the mark
    // comes first in that frame's tasks: start-throttled.spec.ts checks that nothing new started before it.
    // (After "Who's watching?", `asked`, the start's first frame was the picker's.)
    if (!asked) afterPaint(() => mark('lablo:start-paint'));
    applyLook(profile);
    const start = startPoint(profile);
    const several = severalIn(profile);
    if (!asked && start.screen === 'home' && several) {
      whoStart(into, profile!, (picked) => startWith(into, picked, restored, toSources, toGuides, true));
      return;
    }
    loadViewer(profile);
    // Telemetry's switch (step 33b1): this TV's answer, off without a "yes". And whether its trial was answered.
    const answers = answersOf(profile);
    const reports = saidYes(answers, 'reports');
    if (answers.trialId !== undefined) trialAnswered.value = true;
    // While a kids profile is in use nothing is recorded or sent, whatever the answer.
    const child = profile?.kids === true;
    telemetry.load(reports, child);
    // (A picked viewer's view keeps the TV's viewers: the header's "Who's watching?" and Settings' row, step 81c3.)
    if (start.screen === 'home') showLive(into, start.language, restored ? null : start.resume, restored, toSources, toGuides, several, child);
    // (A tip shown: only the live screen and the end of setup show one.)
    else showOnboarding(into, start.language, answers, profile !== null && tipsShownOf(profile.doc).length > 0);
    if (reports && !child) recordStart();
    // The helper's mark (step 79b3b): "‹name› is connected" over every screen and the player, in its own root before the alerts' (under them and the gate).
    const markRoot = document.createElement('div');
    document.body.appendChild(markRoot);
    render(<HelperMarkRoot platform={platform} host={remoteHost} link={helperLink} />, markRoot);
    // The key strip (step 96i4), in its own root after the mark's, before the alerts' (under them and the gate): it takes no key.
    const stripRoot = document.createElement('div');
    document.body.appendChild(stripRoot);
    render(<TipStripRoot platform={platform} host={tipStrip} />, stripRoot);
    // The alerts over every screen (step 62a), in their own root before the gate's: the host starts once it can draw.
    const alertRoot = document.createElement('div');
    document.body.appendChild(alertRoot);
    render(<views.Alerts platform={platform} host={alerts} />, alertRoot);
    // The gate over every screen (step 30c2a), in its own root after #app; nothing shows until the config says so.
    const gateRoot = document.createElement('div');
    document.body.appendChild(gateRoot);
    render(<views.Gate platform={platform} gate={gate} />, gateRoot);
    gate.start(noticesShownOf(profile));
    // After the start's screen has painted: the config never delays it.
    config.start();
    // The extras worker (step 62b), started after that paint too, so a feature's first scan never waits for it.
    afterPaint(() => {
      dataEngine().startExtras();
      // "Remind me of all" catches up (step 68e1): a run that failed, or room freed under the cap.
      void followReminders.run();
    });
  }

  /**
   * A start on a profile that has just come back (`?restored=1`: Settings' "Restore it", step 32d2b,
   * or a restore during setup): "Welcome back" from startup.js (step 81c1), what this TV still has to
   * answer, then the live screen. The profile's language loads beside startup.js (step 84a2).
   */
  function startRestored(into: Element, profile: LoadedProfile): void {
    const language = startPoint(profile).language;
    const ready = language === null ? null : loadLanguage(language);
    files.startup().then((file) => (ready === null ? file : ready.then(() => file))).then(
      (file) => {
        const look = file.createBackupStart({ restored: profile, catalogs: CATALOGS });
        showFocus(look.nav);
        render(<file.BackupStartApp platform={platform} start={look} />, into);
        void look.done.then((end) => {
          startAnswered(into, end.profile, end.restored, end.toSources, end.toGuides);
          look.dispose();
        });
      },
      // (startup.js not loaded: as after "Continue".)
      () => startAnswered(into, profile, true),
    );
  }

  /** "Forgot your PIN?" at "Who's watching?" (step 96u3): settings.js' login check on the picker's navigator. (Its pairing screen adds no source.) */
  const startPinCheck = (nav: Navigator): Promise<StartPinCheck> =>
    files.settings().then((file) =>
      file.openPinCheck({
        nav,
        engine: dataEngine(),
        platform,
        pairing: (on) => pairingOn(on, () => undefined, createEngineLoader({ engine: dataEngine(), tier: () => Promise.resolve('full'), languages: () => [] })),
      }),
    );

  /**
   * "Who's watching?" (step 81c2), from startup.js, then `go` with the profile it ends with: the
   * picked viewer's view, or `profile` (Back, a viewer gone, a failure, or the file not loaded).
   * Where an adult needs the PIN (step 96u) `profile` is only ever a kids viewer's: with the file
   * not loaded the start is the first kids viewer's (`startUnasked`), and while the worker fails
   * there the picker is tried again, the spinner up. `intro` (step 96w): the one viewer's, as setup ends.
   */
  function whoStart(into: Element, profile: LoadedProfile, go: (picked: LoadedProfile) => void, intro = false): void {
    files.startup().then(
      (file) => {
        const who = file.createWho({ engine: dataEngine(), platform, profile, chosen: readChosen(location.search), intro, loadCheck: startPinCheck });
        showFocus(who.nav);
        render(<file.WhoApp platform={platform} who={who} />, into);
        void who.done.then((picked) => {
          who.dispose();
          go(picked);
        });
      },
      () => void startUnasked(dataEngine(), profile).then(go, () => setTimeout(() => whoStart(into, profile, go), 3_000)),
    );
  }

  // The developer screens behind `?screen=` (RELAY step 35b): the dev app's and the TV build's test
  // copy's only; the store build's stand-in shows none, so it starts as a TV does.
  if (!showDevScreen(readScreen(location.search), root, { platform, showFocus, dataEngine, configRequest, busy })) {
    // The profile decides: a stored source skips onboarding (step 13b).
    starting(root);
    void readStartProfile(dataEngine()).then((profile) => {
      if (profile !== null && readRestored(location.search)) startRestored(root, profile);
      else startAnswered(root, profile, false);
    });
  }
}
