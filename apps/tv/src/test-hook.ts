import type { ReadonlySignal } from '@preact/signals';
import type { BackupUploadResult, ConfigResult, ConfigStatus, GuideScanRequest, GuideScanResult, LicenceResult, ProgrammeMatch, TelemetrySendResult } from '@lablo/data';
import type { EngineMute } from '@lablo/player';
import type { Focus, Navigator } from '@lablo/ui';
import type { AlertHandle, AlertSpec } from './alerts/alert-host';
import type { AppI18n } from './i18n';
import type { City } from './cities/city-book';
import { ALERT_PRIORITY } from './alerts/alert-host';
import type { LicenceView } from './licence/licence-schedule';
import { licenceViewOf } from './licence/licence-schedule';

/**
 * `window.__LABLO_TEST__` (RELAY step 14b, architecture.md §4): what the focus engine has
 * focused, for the e2e `RemoteDriver` (e2e/remote-driver.ts) and the old-engine harness.
 *
 * - **Engine, not DOM:** the path comes from the navigator of the screen on show, so a test can
 *   tell a focus that moved from one that only rendered.
 * - **In every build:** the old-engine harness tests the bundles that ship, so they carry it. It
 *   holds no data: a screen, a zone and an index, and the config's verdict.
 * - **The config** (step 30c1): the last config answer as plain data, and a refresh now. The
 *   refresh is the same fetch the schedule makes every 6 h, so a test can serve a changed config
 *   and see it arrive without waiting.
 * - **The backup** (step 32c2): whether a backup worker may be in the database (the look-up at a
 *   start with no profile, an upload), for the old-engine walk's idle wait; and an upload now, so
 *   an e2e test needn't wait 60 s for one.
 * - **Telemetry** (step 33b1): its worker counts in `backupIdle` (main.tsx: both write the
 *   database in the background, and every wait that wipes it asks that one), and a send now, whose
 *   answer is plain data with no URL.
 * - **An alert** (step 62a): one through the alert host, its words in both languages from the
 *   test (as the config's messages are), resolving with its answer. No feature queues one yet.
 * - **The guide scan** (steps 62b and 68c): one text through the extras worker, resolving with its
 *   counts only (how many guides, buckets, programmes and matches, passes from the cache; no
 *   guide's id), and the same text's matches on live channels (`guideMatches`: keys, times and
 *   titles).
 * - **"Remind me of all"** (step 68e1): a run now (`remindFollows`), as after a guide refresh,
 *   resolving `true` once it has ended.
 * - **The cities** (step 69c1): a search of the city list, which loads cities.js the first time,
 *   resolving with the rows (public GeoNames data); and the picker (step 69c2) on the live screen,
 *   resolving with the picked city's id, until the prayer page (69e) opens it.
 */
export interface LabloTestHook {
  /** `screen/zone/index` of the screen on show (`live/channels/3`), or null before one shows. */
  focusPath(): string | null;
  /** The last config answer, or null before the first (and on the developer screens). */
  config(): ConfigView | null;
  /** A config run now (`ConfigSchedule.refreshNow`), resolving with its answer. */
  refreshConfig(): Promise<ConfigView | null>;
  /**
   * No config run in progress or due (`ConfigSchedule.idle`): the old-engine walk waits for it
   * before leaving a page, so no worker is in the database then. True without a schedule.
   */
  configIdle(): boolean;
  /**
   * No backup look-up or upload running (step 32c2), and no telemetry send (step 33b1). True
   * without a backup schedule.
   */
  backupIdle(): boolean;
  /** An upload now (`BackupSchedule.uploadNow`), resolving with its state (`null`: none ran). */
  uploadBackup(): Promise<string | null>;
  /** A telemetry send now (`Telemetry.sendNow`, step 33b1), resolving with its answer (a `TelemetrySendResult`; `null`: none ran). */
  sendTelemetry(): Promise<{ readonly state: string; readonly [field: string]: unknown } | null>;
  /** An alert through the alert host (step 62a), resolving with its answer (`null`: no host here). */
  alert(alert: TestAlert): Promise<string | null>;
  /** A guide scan of one text through the extras worker (steps 62b and 68c), resolving with its counts (`null`: no engine here). */
  scanGuides(text: string): Promise<GuideScanView | null>;
  /** One text's programmes on live channels (step 68c: the engine's `guideMatches`; `null`: no engine here). */
  guideMatches(text: string): Promise<GuideMatchesView | null>;
  /** "Remind me of all"'s run now (step 68e1), as after a guide refresh: `true` once it has ended (`null`: no engine here). */
  remindFollows(): Promise<boolean | null>;
  /** The city list's search (step 69c1: loads cities.js the first time), at most 50 rows (`null`: no list here). */
  findCities(text: string): Promise<readonly CityView[] | null>;
  /** The city picker on the live screen (step 69c2: loads cities.js the first time), resolving with the picked city's id (`null`: Back, or no picker here). */
  openCityPicker(): Promise<number | null>;
  /** The app player's mute (step 69d), answering `muteKind` (`null`: no player here). */
  mute(on: boolean): EngineMute | null;
  /** The licence's state (step 72a: `LicenceSchedule.view`), `null` before its first answer (and on the developer screens). */
  licence(): LicenceView | null;
  /** A licence run now (`LicenceSchedule.checkNow`), resolving with its state (`null`: none ran). */
  checkLicence(): Promise<LicenceView | null>;
  /** A key strip of the test's words (step 96i4: loads tips.js the first time), resolving true once it shows (`false`: tips.js failed; `null`: no strip here). */
  tipStrip(words: TestWords): Promise<boolean | null>;
}

/** What the hook reads the licence from (main.tsx: the app's `LicenceSchedule`, step 72a). */
export interface LicenceHookSource {
  readonly view: ReadonlySignal<LicenceView | null>;
  checkNow(): Promise<LicenceResult | null>;
}

/** What the hook shows a key strip through (main.tsx's strip host, step 96i4). */
export interface StripHookSource {
  show(text: (i18n: AppI18n) => string): Promise<boolean>;
}

/** A city as a test reads it (`LabloCity` in env.d.ts): its search words left out. */
export type CityView = Omit<City, 'also'>;

/** What the hook searches the cities through (main.tsx: apps/tv/src/lazy/cities-file.ts's `loadCities`). */
export interface CitiesHookSource {
  search(text: string): Promise<readonly City[]>;
  /** The picker opened on the live screen: the city picked (its id), or null (Back, or no live screen yet). */
  pick(): Promise<{ readonly id: number } | null>;
}

/** A guide scan's answer as a test reads it (`LabloGuideScan` in env.d.ts): counts only. */
/** The app's player, for its mute (step 69d). */
export interface MuteHookSource {
  /** Sets the mute and answers what it silences. */
  setMuted(on: boolean): EngineMute;
}

export interface GuideScanView {
  /** Guides read whole. */
  readonly guides: number;
  readonly buckets: number;
  readonly programmes: number;
  /** The text's matches kept, over every guide. */
  readonly matched: number;
  readonly restarts: number;
  /** Guide passes answered from the cache. */
  readonly cached: number;
}

/** One text's programmes on live channels, as a test reads them (`LabloGuideMatches` in env.d.ts). */
export interface GuideMatchesView {
  readonly matches: readonly ProgrammeMatch[];
  readonly capped: boolean;
}

/** What the hook scans the guides through (main.tsx's data engine, steps 62b and 68c). */
export interface GuideScanHookSource {
  scanGuides(request: GuideScanRequest): Promise<GuideScanResult>;
  guideMatches(request: GuideScanRequest): Promise<readonly GuideMatchesView[]>;
  /** "Remind me of all"'s run (step 68e1). */
  remindFollows(): Promise<void>;
}

/**
 * Words in both languages, and in French and Spanish when the test gives them (step 84f: the text-fit walk in four
 * languages). A French or Spanish UI without its own words, and the pseudo-locale, read the English.
 */
export interface TestWords {
  readonly en: string;
  readonly ar: string;
  readonly fr?: string;
  readonly es?: string;
}

/** An alert as a test gives it (`LabloTestAlert` in e2e/lablo-test.d.ts): plain data. */
export interface TestAlert {
  readonly id: string;
  /** `ALERT_PRIORITY`'s name (default `normal`). */
  readonly priority?: keyof typeof ALERT_PRIORITY;
  readonly title: TestWords;
  readonly message: TestWords;
  readonly actions: ReadonlyArray<{ readonly id: string; readonly label: TestWords }>;
  /** The wall clock's ms. */
  readonly until?: number;
}

/** What the hook queues alerts through (main.tsx's alert host). */
export interface AlertHookSource {
  show(spec: AlertSpec): AlertHandle;
}

/** A test's words in `language` (English for a language it gave none in). */
const pick = (words: TestWords, language: string): string => (language === 'ar' ? words.ar : ((language === 'fr' ? words.fr : language === 'es' ? words.es : undefined) ?? words.en));

/** A test's alert as the host takes it: its words picked by the UI's language at each paint. */
export function testAlert(alert: TestAlert): AlertSpec {
  return {
    id: alert.id,
    priority: ALERT_PRIORITY[alert.priority ?? 'normal'],
    actions: alert.actions.map((action) => action.id),
    text: (i18n) => {
      const language = i18n.locale.language;
      return { title: pick(alert.title, language), message: pick(alert.message, language), labels: alert.actions.map((action) => pick(action.label, language)) };
    },
    ...(alert.until === undefined ? {} : { until: alert.until }),
  };
}

/** A config answer as a test reads it (JSON-safe; `LabloConfigView` in env.d.ts). */
export interface ConfigView {
  readonly status: ConfigStatus;
  /** A `ConfigFailure`. */
  readonly failure: string | null;
  readonly issuedAt: number | null;
  /** The kill rule in force (not a notice), or null. */
  readonly kill: { readonly id: string; readonly mode: string } | null;
  /** The matching notices' ids, in the doc's order. */
  readonly notices: readonly string[];
  readonly updateRequired: boolean;
}

/** What the hook reads the config from (the app's `ConfigSchedule`). */
export interface ConfigHookSource {
  readonly last: ReadonlySignal<ConfigResult | null>;
  refreshNow(): Promise<ConfigResult | null>;
  idle(): boolean;
}

/** What the hook reads the backup from (main.tsx: the look-up's flag and the upload schedule). */
export interface BackupHookSource {
  idle(): boolean;
  uploadNow(): Promise<BackupUploadResult | null>;
}

/** What the hook sends telemetry through (main.tsx's `Telemetry`, step 33b1). */
export interface TelemetryHookSource {
  sendNow(): Promise<TelemetrySendResult | null>;
}

export interface TestHookTarget {
  __LABLO_TEST__?: LabloTestHook;
}

/** `live/channels/3`: the focus as a path. */
export function focusPath(focus: Pick<Focus, 'screen' | 'zone' | 'index'>): string {
  return focus.screen + '/' + focus.zone + '/' + focus.index;
}

/** A config answer as plain data (no message texts: a test asks about rules by id). */
export function configView(result: ConfigResult | null): ConfigView | null {
  if (result === null) return null;
  const { kill, notices, updateRequired } = result.policy;
  return {
    status: result.status,
    failure: result.failure,
    issuedAt: result.issuedAt,
    kill: kill === null ? null : { id: kill.id, mode: kill.mode },
    notices: notices.map((notice) => notice.id),
    updateRequired,
  };
}

/**
 * Puts the hook on `target` (the window). Returns the setter main.tsx calls with each screen's
 * navigator as it shows (`null`: none, e.g. while the start reads the profile). Without
 * `config` (the developer screens), `config()` is null and `refreshConfig()` resolves null;
 * without `backup`, `backupIdle()` is true and `uploadBackup()` resolves null; without `telemetry`,
 * `sendTelemetry()` resolves null; without `alerts`, `alert()` resolves null; without `guides`,
 * `scanGuides()`, `guideMatches()` and `remindFollows()` resolve null; without `cities`,
 * `findCities()` and `openCityPicker()` resolve null; without `licence`, `licence()` is null and
 * `checkLicence()` resolves null.
 */
export function installTestHook(
  target: TestHookTarget,
  config: ConfigHookSource | null = null,
  backup: BackupHookSource | null = null,
  telemetry: TelemetryHookSource | null = null,
  alerts: AlertHookSource | null = null,
  guides: GuideScanHookSource | null = null,
  cities: CitiesHookSource | null = null,
  player: MuteHookSource | null = null,
  licence: LicenceHookSource | null = null,
  strip: StripHookSource | null = null,
): (nav: Pick<Navigator, 'snapshot'> | null) => void {
  let current: Pick<Navigator, 'snapshot'> | null = null;
  target.__LABLO_TEST__ = {
    focusPath: () => (current === null ? null : focusPath(current.snapshot())),
    config: () => (config === null ? null : configView(config.last.peek())),
    refreshConfig: () => (config === null ? Promise.resolve(null) : config.refreshNow().then(configView)),
    configIdle: () => config === null || config.idle(),
    backupIdle: () => backup === null || backup.idle(),
    uploadBackup: () => (backup === null ? Promise.resolve(null) : backup.uploadNow().then((result) => (result === null ? null : result.state))),
    sendTelemetry: () => (telemetry === null ? Promise.resolve(null) : telemetry.sendNow()),
    alert: (alert) => {
      if (alerts === null) return Promise.resolve(null);
      try {
        return alerts.show(testAlert(alert)).answer;
      } catch (error) {
        return Promise.reject(error);
      }
    },
    scanGuides: (text) =>
      guides === null
        ? Promise.resolve(null)
        : guides.scanGuides({ texts: [text] }).then((result) => {
            const found = result.texts[0]!.guides;
            let matched = 0;
            for (const g of found) matched += g.matches.length;
            return { guides: found.length, buckets: result.buckets, programmes: result.programmes, matched, restarts: result.restarts, cached: result.cached };
          }),
    guideMatches: (text) => (guides === null ? Promise.resolve(null) : guides.guideMatches({ texts: [text] }).then((answers) => ({ matches: answers[0]!.matches, capped: answers[0]!.capped }))),
    remindFollows: () => (guides === null ? Promise.resolve(null) : guides.remindFollows().then(() => true)),
    findCities: (text) =>
      cities === null
        ? Promise.resolve(null)
        : cities.search(text).then((found) => found.map(({ id, en, ar, country, region, latitude, longitude }) => ({ id, en, ar, country, region, latitude, longitude }))),
    openCityPicker: () => (cities === null ? Promise.resolve(null) : cities.pick().then((city) => (city === null ? null : city.id))),
    mute: (on) => (player === null ? null : player.setMuted(on)),
    licence: () => (licence === null ? null : licence.view.peek()),
    checkLicence: () => (licence === null ? Promise.resolve(null) : licence.checkNow().then((result) => (result === null ? null : licenceViewOf(result, Date.now())))),
    tipStrip: (words) => (strip === null ? Promise.resolve(null) : strip.show((i18n) => pick(words, i18n.locale.language))),
  };
  return (nav) => {
    current = nav;
  };
}
