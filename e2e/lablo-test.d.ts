/**
 * The dev app's test hook (apps/tv/src/test-hook.ts `LabloTestHook`), as e2e code reads it inside
 * the page. Written out here: the root tsc can't load the app's modules (they reach .tsx).
 */
interface LabloConfigView {
  readonly status: 'fresh' | 'cached' | 'none';
  readonly failure: string | null;
  readonly issuedAt: number | null;
  readonly kill: { readonly id: string; readonly mode: string } | null;
  readonly notices: readonly string[];
  readonly updateRequired: boolean;
}

/** `LicenceView` in src/licence/licence-schedule.ts (the test hook's licence state, RELAY step 72a; `ahead`, step 72b). */
interface LabloLicenceView {
  readonly state: 'trial' | 'licensed' | 'locked' | 'exempt';
  readonly ends: number | null;
  readonly reason: 'over' | 'unchecked' | 'no-trial' | 'blocked' | null;
  readonly seats: number;
  /** A Lablo code is kept (step 73a). */
  readonly household: boolean;
  readonly ahead: number;
  /** The licence that covers this TV while licensed (step 90b3). */
  readonly kind?: 'one' | 'home' | 'pass';
  /** What the TV's Lablo code holds (step 90b3). */
  readonly code?: { readonly kind: 'home' } | { readonly kind: 'one'; readonly ones: number } | { readonly kind: 'pass'; readonly until: number };
  /** A licence past its 60 days without our server, and what the last check reached. */
  readonly overdue?: boolean;
  readonly reach?: 'checking' | 'answered' | 'no-internet' | 'us-down';
  /** Why a blocked TV is blocked (legal Task 13). */
  readonly why?: 'order' | 'notice' | 'security' | 'misuse';
  /** Locked `over` while this install's own trial would still run: a used TV (terms 12.5). */
  readonly before?: true;
  /** A licence from a stopped code ends then (terms 9.3), or a warning runs until then (terms 20.3); legal Task 13. */
  readonly notice?: { readonly kind: 'stopping'; readonly until: number } | { readonly kind: 'warn'; readonly why: 'order' | 'notice' | 'security' | 'misuse'; readonly until: number };
  /** The TV ID support asks for (step 94c4). */
  readonly tvId?: string;
  /** The money back for a licence this TV bought. */
  readonly refund?: { readonly state: 'open'; readonly until: number; readonly usedFrom?: number } | { readonly state: 'asked' };
}

/** A test alert's words (`TestWords` in src/test-hook.ts): both languages, French and Spanish if given (step 84f). */
interface LabloTestWords {
  readonly en: string;
  readonly ar: string;
  readonly fr?: string;
  readonly es?: string;
}

/** An alert as a test gives it (RELAY step 62a, `TestAlert` in src/test-hook.ts): its words in both languages. */
interface LabloTestAlert {
  readonly id: string;
  /** `low`, `normal` (default) or `high`. */
  readonly priority?: 'low' | 'normal' | 'high';
  readonly title: LabloTestWords;
  readonly message: LabloTestWords;
  readonly actions: ReadonlyArray<{ readonly id: string; readonly label: LabloTestWords }>;
  /** The wall clock's ms: the alert ends as `timeout` then. */
  readonly until?: number;
}

interface Window {
  __LABLO_TEST__?: {
    focusPath(): string | null;
    /** The config's last answer (RELAY step 30c1). */
    config(): LabloConfigView | null;
    /** A config run now, resolving with its answer. */
    refreshConfig(): Promise<LabloConfigView | null>;
    /** No config run in progress or due. */
    configIdle(): boolean;
    /** No backup look-up or upload running (RELAY step 32c2), and no telemetry send (step 33b1). */
    backupIdle(): boolean;
    /** A backup upload now, resolving with its state (`sent`, `same`, `held` …; `null`: none ran). */
    uploadBackup(): Promise<string | null>;
    /** A telemetry send now (step 33b1), resolving with its answer (`{state: 'sent', sent, queued}` …; `null`: none ran). */
    sendTelemetry(): Promise<{ readonly state: string; readonly [field: string]: unknown } | null>;
    /** An alert through the alert host (step 62a), resolving with its answer: a button's id, `timeout`, `closed` or `replaced` (`null`: no host). */
    alert(alert: LabloTestAlert): Promise<string | null>;
    /** A guide scan of one text through the extras worker (steps 62b and 68c), resolving with its counts (`null`: no engine). */
    scanGuides(text: string): Promise<LabloGuideScan | null>;
    /** One text's programmes on live channels (step 68c), by start then channel (`null`: no engine). */
    guideMatches(text: string): Promise<LabloGuideMatches | null>;
    /** "Remind me of all"'s run now (step 68e1), as after a guide refresh: `true` once it has ended (`null`: no engine). */
    remindFollows(): Promise<boolean | null>;
    /** The city list's search (step 69c1: loads cities.js the first time), at most 50 rows by population (`null`: no list). */
    findCities(text: string): Promise<readonly LabloCity[] | null>;
    /** The city picker on the live screen (step 69c2: loads cities.js the first time), resolving with the picked city's id (`null`: Back, or no picker here). */
    openCityPicker(): Promise<number | null>;
    /** The app player's mute (step 69d: makes the player if none exists yet), answering what it silences on this TV (`null`: no player here). */
    mute(on: boolean): 'stream' | 'device' | 'none' | null;
    /** The licence's state (RELAY step 72a), null before its first answer. */
    licence(): LabloLicenceView | null;
    /** A licence run now, resolving with its state (null: none ran). */
    checkLicence(): Promise<LabloLicenceView | null>;
    /** A key strip of these words (RELAY step 96i4: loads tips.js the first time), resolving true once it shows (`false`: tips.js failed; `null`: no strip here). */
    tipStrip(words: LabloTestWords): Promise<boolean | null>;
  };
}

/** A city of the list (RELAY step 69c1, `CityView` in src/test-hook.ts): GeoNames' public data. */
interface LabloCity {
  readonly id: number;
  readonly en: string;
  readonly ar: string | null;
  readonly country: string;
  readonly region: string | null;
  readonly latitude: number;
  readonly longitude: number;
}

/** A guide scan's counts (RELAY steps 62b and 68c, `GuideScanView` in src/test-hook.ts): no guide's id. */
interface LabloGuideScan {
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

/** One text's programmes on live channels (RELAY step 68c, `GuideMatchesView` in src/test-hook.ts): times in UTC epoch minutes, as the grid's. */
interface LabloGuideMatches {
  readonly matches: readonly { readonly key: string; readonly start: number; readonly end: number; readonly title: string }[];
  readonly capped: boolean;
}
