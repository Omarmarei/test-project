/**
 * The old Chromium engine the TV build must run on (docs/PLAN.md §3, ADR-003): Chromium 68, the
 * oldest supported TV's (ADR-012, ADR-015). Chromium 53 (LG webOS 4) and 56 (Samsung Tizen 4) ran
 * here until RELAY step 61b; the build targets 68 since step 61a and fails on them by design.
 *
 * Each entry is a Linux x64 snapshot from the public `chromium-browser-snapshots` bucket. The
 * position is the closest snapshot just below the milestone's branch point, so the build still
 * reports that major version (the harness checks the user agent). The SHA-256 pins the exact zip.
 * The CI cache key hashes this file: changing an engine re-downloads it.
 */
export interface Engine {
  /** Short id, used on the command line (`--engine chrome68`) and in reports. */
  readonly id: string;
  /** The Chromium major version the snapshot must report. */
  readonly major: number;
  /** Chromium commit position of the snapshot. */
  readonly position: number;
  readonly sha256: string;
  readonly bytes: number;
  /** The TVs this engine stands in for. */
  readonly tvs: string;
}

export const ENGINES: readonly Engine[] = [
  {
    id: 'chrome68',
    major: 68,
    position: 561732, // M68 branch point 561733 (550428 is M67's)
    sha256: '6933d0afce6e17304b62029fbbd246cbe9e130eb0d90d7682d3765d3dbc8e1c8',
    bytes: 105_410_045,
    tvs: 'LG webOS 5 (2020); Samsung Tizen 5.5 (2020) runs Chromium 69',
  },
];

/**
 * Chromium switches that model the TV runtime around a packaged app. The TV app runtimes
 * (webOS WAM, Tizen WRT) load the app from file:// with file-URL access granted. Desktop
 * Chromium does not, and then denies IndexedDB inside a Blob worker (its origin is opaque) on
 * 68 (and did on 53 and 56 alike), while main-thread IndexedDB works (probe of 2026-11-02).
 * Without this switch the harness would test a desktop policy instead of the TV's. Spike S1 confirms
 * IndexedDB inside a Blob worker on the real TVs; see docs/runbooks/old-engines.md.
 */
export const TV_RUNTIME_FLAGS: readonly string[] = ['--allow-file-access-from-files'];

/**
 * The app owns the whole 1920x1080 screen, as on a TV, so layout and screenshots see the full
 * canvas (step 11c). Without these the headed window kept 974 px of 1080 (Chromium 53 to 68):
 * `--kiosk` drops the tab strip and toolbar, and `--test-type` (as chromedriver passes it) the
 * 39 px "unsupported command-line flag: --no-sandbox" bar. A CDP viewport override instead
 * would let the page lay out at 1080 px, but the old engines' screenshots would still be cut.
 */
export const TV_SCREEN_FLAGS: readonly string[] = ['--kiosk', '--test-type'];

export function snapshotUrl(engine: Pick<Engine, 'position'>): string {
  return `https://commondatastorage.googleapis.com/chromium-browser-snapshots/Linux_x64/${engine.position}/chrome-linux.zip`;
}

/** Picks engines by id; an empty selection means all of them. */
export function selectEngines(ids: readonly string[]): Engine[] {
  if (ids.length === 0) return [...ENGINES];
  const unknown = ids.filter((id) => !ENGINES.some((engine) => engine.id === id));
  if (unknown.length > 0) {
    throw new Error(`unknown --engine ${unknown.join(', ')} (expected ${ENGINES.map((e) => e.id).join(', ')})`);
  }
  return ENGINES.filter((engine) => ids.includes(engine.id));
}

/** `Mozilla/5.0 … Chrome/53.0.2785.0 Safari/537.36` → 53. */
export function chromeMajor(userAgent: string): number | null {
  const match = /\bChrome\/(\d+)\./.exec(userAgent);
  return match?.[1] === undefined ? null : Number(match[1]);
}
