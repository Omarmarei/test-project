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

/** An alert as a test gives it (RELAY step 62a, `TestAlert` in src/test-hook.ts): its words in both languages. */
interface LabloTestAlert {
  readonly id: string;
  /** `low`, `normal` (default) or `high`. */
  readonly priority?: 'low' | 'normal' | 'high';
  readonly title: { readonly en: string; readonly ar: string };
  readonly message: { readonly en: string; readonly ar: string };
  readonly actions: ReadonlyArray<{ readonly id: string; readonly label: { readonly en: string; readonly ar: string } }>;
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
    /** A guide scan through the extras worker (step 62b), resolving with its counts (`null`: no engine). */
    scanGuides(query: string): Promise<LabloGuideScan | null>;
  };
}

/** A guide scan's counts (RELAY step 62b, `GuideScanView` in src/test-hook.ts): no guide's id. */
interface LabloGuideScan {
  /** Guides read whole. */
  readonly guides: number;
  readonly buckets: number;
  readonly programmes: number;
  readonly matched: number;
  readonly restarts: number;
}
