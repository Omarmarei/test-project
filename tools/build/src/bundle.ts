import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { babel } from '@rollup/plugin-babel';
import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import terser from '@rollup/plugin-terser';
import type { LoggingFunction, OutputChunk, OutputOptions, Plugin, RollupLog } from 'rollup';
import { rollup } from 'rollup';
import type { TvDefines } from '../../../tv-defines.config';
import { appIdFor, defineValues, netRouteFor, tvDefines } from '../../../tv-defines.config';
import { DEFINE_NAME, amdLoaderScript } from './amd-loader';
import { checkSyntax, formatViolation } from './syntax-gate';

const require = createRequire(import.meta.url);

/** The repo's root (STORE_SWAPS' paths are relative to it). */
const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The installed core-js version; Babel's usage-based polyfills must match it. */
export const CORE_JS_VERSION = (require('core-js/package.json') as { version: string }).version;

/**
 * The oldest TV engine: Chromium 68 (2020 LG webOS 5; Samsung's 2020 Tizen 5.5 runs 69). RELAY
 * step 61a moved it from 53 when the 2018-2019 sets were dropped (ADR-012, ADR-015).
 */
export const TV_TARGETS = { chrome: '68' } as const;

/**
 * Android's oldest engine (RELAY step 101a, PLAN-3 §2): Android 9's WebView, 66.0.3359 on the API 28
 * TV image (step 100c), which a box that never updates it from the Play Store keeps. ES2019 syntax
 * runs there too (optional catch binding and line separators in strings are Chromium 66), so the
 * syntax gate is the same; the CSS gate stands for 66 (src/css-gate.ts).
 */
export const ANDROID_TARGETS = { chrome: '66' } as const;

/**
 * The core-js polyfills a Chromium 66 target asks for and a 68 one doesn't, kept native on Android
 * (step 101a). core-js replaces V8 6.6's whole `Promise` for one bug in resolving a custom thenable
 * (Chromium bug 830565; core-js forces it for V8 6.6 alone; the app defines no thenable of its own,
 * only promises and async functions), and `URL` and `URLSearchParams` for edge cases its feature
 * check finds there (core-js's `internals/url-constructor-detection.js`). Replacing them would put
 * both implementations into main.js and into nearly every worker (`Promise` is in almost every
 * file), and swap the engine's own Promise for a slower one on the oldest devices. The TVs' build,
 * which has none of them, ran on WebView 66 in step 100c (the Lab's S0–S3, S7, S10).
 * `bundle.test.ts` fails if core-js's list between 66 and 68 changes, so a new entry is decided
 * here, not slipped in.
 */
export const WEBVIEW_66_NATIVE: readonly string[] = ['es.promise', 'es.promise.finally', 'web.url', 'web.url-search-params'];

export type BuildPlatform = 'tizen' | 'webos' | 'android' | 'browser';

/** The engine a platform's build is for: Babel's targets, and the polyfills kept out there. */
export function engineFor(platform: BuildPlatform): { readonly targets: { readonly chrome: string }; readonly native: readonly string[] } {
  return platform === 'android' ? { targets: ANDROID_TARGETS, native: WEBVIEW_66_NATIVE } : { targets: TV_TARGETS, native: [] };
}

export interface BundleOptions {
  /** Absolute path of the entry module. */
  readonly input: string;
  /** Value of the `__PLATFORM__` define; `__APP_ID__` is its manifest's id (`appIdFor`). */
  readonly platform: BuildPlatform;
  /**
   * `__API_BASE__`, `__APP_VERSION__` and `__CONFIG_KEYS__` (tv-defines.config.ts; default a TV
   * build's: the production keys, or the dev key while there are none).
   */
  readonly defines?: TvDefines;
  /** Label used in gate errors, e.g. `main.js (webos)`. */
  readonly label?: string;
  /**
   * Inject core-js polyfills (default true). Only the old-engine harness self-test turns this
   * off (`build-tv --unsafe-no-polyfills`), to prove it catches a missing polyfill.
   */
  readonly polyfills?: boolean;
  /**
   * Keep the developer screens (RELAY step 35b): the TV build's test copy (`build-tv`'s `dev`
   * target). Default false: each of `STORE_SWAPS` is replaced by its stand-in.
   */
  readonly devScreens?: boolean;
  /** The modules a store build swaps (default `STORE_SWAPS`; tests give their own). */
  readonly swaps?: readonly StoreSwap[];
  /** The modules a split build copies into a lazy file (default `LAZY_COPIES`; tests give their own). */
  readonly copies?: readonly LazyCopy[];
  /**
   * Workers built already in this run, by entry, platform and polyfills (`build-tv` passes one
   * map to every build): a worker the app, its test copy and the lab all inline is built once.
   */
  readonly workerCache?: Map<string, BundleResult>;
  /**
   * Split at each dynamic `import()` (RELAY step 35e): main.js (the loader at its top, then the
   * entry) and one lazy file per `import()`, each through terser, the worker strings and the
   * syntax gate (amd-loader.ts). Default false: one IIFE with every `import()` inlined (the lab,
   * the vectors page, the workers).
   */
  readonly split?: boolean;
  /** A lazy file's label in gate errors (default `<file> of <label>`). */
  readonly lazyLabel?: (fileName: string) => string;
}

/** A file a split build loads later (`BundleOptions.split`), next to main.js. */
export interface LazyChunk {
  /** `settings.js`: the file name, which is its AMD id plus `.js`. */
  readonly fileName: string;
  readonly code: string;
  /** UTF-8 bytes of `code` that are inlined workers (`BundleResult.inlinedBytes`). */
  readonly inlinedBytes: number;
  /** The modules in it (Rollup's ids: absolute paths, and `\0` ones). */
  readonly modules: readonly string[];
}

export interface BuiltWorker {
  /** Absolute path of the worker entry. */
  readonly entry: string;
  readonly code: string;
}

export interface BundleResult {
  readonly code: string;
  /** Every worker inlined into `code` (already gated), including workers inlined into those. */
  readonly workers: readonly BuiltWorker[];
  /**
   * UTF-8 bytes of `code` that are the string literals of the workers inlined directly into
   * it. They count against each worker's own budget, not this bundle's (budgets.ts).
   */
  readonly inlinedBytes: number;
  /**
   * The `.css` files the bundle imports (absolute paths), in the order the modules that
   * import them run: tools/build/src/css.ts turns them into app.css. Workers may import none.
   */
  readonly css: readonly string[];
  /** The modules in `code` (Rollup's ids: absolute paths, and `\0` ones). */
  readonly modules: readonly string[];
  /** A split build's lazy files ([] otherwise). Their workers are in `workers` too. */
  readonly lazy: readonly LazyChunk[];
}

/** A bundle that would not run on Chromium 68. */
export class SyntaxGateError extends Error {
  override readonly name = 'SyntaxGateError';
}

const EXTENSIONS = ['.ts', '.tsx', '.mjs', '.js', '.jsx'];

/**
 * Dependencies that get no core-js polyfills (see the Babel `overrides` below). Only for
 * libraries whose used code needs nothing Chromium 68 lacks: fflate's `Gunzip` uses typed
 * arrays only, and the bundled ingest worker runs it with the APIs 68 lacks deleted
 * (`test/ingest-worker-bundle.test.ts`).
 */
export const POLYFILL_FREE_DEPENDENCIES = [/[\\/]node_modules[\\/]fflate[\\/]/];

/**
 * Dependencies that get only the core-js polyfills listed for them. Babel injects a polyfill
 * into a file for every API name it sees there, before tree-shaking, and core-js modules are
 * never dropped: zod 4's core files name `URL`, `atob`, `Promise`, typed arrays and more in
 * code `@lablo/protocol` never runs, so one small `zod/mini` schema came to a 110 KB bundle,
 * most of it polyfills (URL, DOMException…). What zod calls for the protocol's schemas, all
 * while the schemas are built: `globalThis` (its core reads it at load), `Object.fromEntries`
 * (every `z.enum`), `Object.entries` and `Object.values` (the enum's values) and
 * `Object.getOwnPropertyDescriptors` (`z.extend`). Chromium 68 has the last three (54), so only
 * the first two are injected since RELAY step 61a. A new kind of schema may need more: the
 * protocol samples, bundled alone, run in a realm without what 68 lacks
 * (test/crypto-vectors-bundle.test.ts), and with the crypto vectors on Chromium 68
 * (`pnpm verify:engines`, RELAY step 29b2a).
 */
export const DEPENDENCY_POLYFILLS: ReadonlyArray<{ readonly test: RegExp; readonly polyfills: readonly string[] }> = [
  {
    test: /[\\/]node_modules[\\/]zod[\\/]/,
    polyfills: [
      'es.global-this',
      'es.object.entries',
      'es.object.values',
      'es.object.from-entries',
      'es.object.get-own-property-descriptors',
    ],
  },
];

/**
 * A preset-env `exclude` entry for every core-js polyfill but `polyfills` (by full name). Only
 * polyfill names (`es.`, `esnext.`, `web.`) match: the syntax transforms stay.
 */
export function polyfillsExcept(polyfills: readonly string[]): RegExp {
  const names = polyfills.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`^(?!(?:${names})$)(?:es|esnext|web)\\.`);
}

/**
 * core-js polyfills that are never injected. Babel's usage detection can't see types, so any
 * `.map(` pulls in the ES2025 iterator helpers, any `new Set` the ES2025 Set methods and any
 * `Uint8Array` the ES2026 base64 methods: about 30 KB of every bundle for APIs nothing calls.
 * They are all APIs that TV code can't call anyway, because every package and `apps/tv`
 * compile against `lib: ES2017` (pinned by `bundle.test.ts`). Polyfills for ES2017 APIs and
 * for the few newer ones the code may use (`Promise.prototype.finally`, `Array.prototype.flat`,
 * `globalThis`) are still injected.
 */
export const UNUSED_POLYFILLS: readonly RegExp[] = [
  /^es(next)?\.iterator\./, // iterator helpers (ES2025)
  /^es(next)?\.set\.[a-z-]+\.v2$/, // Set methods: union, intersection… (ES2025)
  /^es(next)?\.(weak-)?map\.get-or-insert/, // Map upsert (ES2026)
  /^es(next)?\.uint8-array\./, // Uint8Array base64 and hex (ES2026)
  // `.at()` (ES2022): a field named `at` (a time, a place) brought in both, about 2.5 KB per bundle (step 96u3).
  /^es(next)?\.(array\.at|string\.at(-alternative)?)$/,
  /^es(next)?\.typed-array\.(at|find-last|find-last-index|to-reversed|to-sorted|with)$/, // ES2022-ES2023
  /^es(next)?\.array-buffer\.(detached|transfer|transfer-to-fixed-length)$/, // ES2024
  /^es\.error\.cause$/, // ES2022
  // JSON.parse source text access (ES2026): Babel injects `esnext.json.parse`, which loads
  // `es.json.parse`. Native JSON.parse is used without a reviver anyway.
  /^es(next)?\.json\.parse$/,
  /^es\.symbol\.description$/, // ES2019, not in lib ES2017
  // Chromium 49+ has it: core-js only mends newer engines' `d` and `v` flags, and a programme's field named `flags` brought it in.
  /^es\.regexp\.flags$/,
];
const WORKER_SUFFIX = '?worker';
const WORKER_PREFIX = '\0lablo-worker:';
/** Stands in for worker `n`'s code until the bundle is minified (substituteWorkers). */
const workerPlaceholder = (n: number): string => `__LABLO_WORKER_${n}__`;
const WORKER_PLACEHOLDERS = /(["'])__LABLO_WORKER_(\d+)__\1/g;

/**
 * U+2028 and U+2029 ended a line inside a string literal before ES2019 (Chromium 66), and still
 * do in a regex literal, so inlined worker code keeps them escaped, as terser does in the code
 * around it. Built from char codes so the source file itself never contains the raw characters.
 */
const LINE_SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, 'g');

function escapeLineSeparators(text: string): string {
  return text.replace(LINE_SEPARATORS, (char) => `\\u${char.charCodeAt(0).toString(16)}`);
}

const occurrences = (text: string, char: string): number => text.split(char).length - 1;

/**
 * A string literal for `text`, in whichever quote needs fewer escapes (as terser would pick): minified code is mostly double-quoted strings, so the four workers inlined in
 * single quotes are 5.9 KB (1.6%) smaller than in their `JSON.stringify` form.
 */
export function stringLiteral(text: string): string {
  const json = escapeLineSeparators(JSON.stringify(text));
  if (occurrences(text, "'") >= occurrences(text, '"')) return json;
  // JSON escapes are a backslash and one character (`\u` keeps its four digits after it),
  // so matching them as pairs never splits one.
  const body = json.slice(1, -1).replace(/\\(.)|'/g, (match: string, escaped: string | undefined) => {
    if (escaped === undefined) return "\\'";
    return escaped === '"' ? '"' : match;
  });
  return `'${body}'`;
}

/**
 * Babel's usage-based polyfills inject `import "core-js/modules/…"` into every file,
 * including workspace packages that do not depend on core-js. Resolve those imports from
 * this tool, which does.
 */
function resolveCoreJs(): Plugin {
  return {
    name: 'lablo-core-js',
    resolveId(source) {
      if (source === 'core-js' || source.startsWith('core-js/')) return require.resolve(source);
      return null;
    },
  };
}

/** A module the store build replaces with a stand-in that exports the same (RELAY step 35b). */
export interface StoreSwap {
  /** The real module, relative to the repo's root. */
  readonly module: string;
  /** Its stand-in, relative to the repo's root. */
  readonly stand: string;
}

/**
 * The developer screens (Omar's decision of 2026-11-20): the store build takes a stand-in that
 * shows none, so their code, their CSS and the hello worker stay out of main.js and app.css.
 */
export const STORE_SWAPS: readonly StoreSwap[] = [{ module: 'apps/tv/src/dev/dev-screens.tsx', stand: 'apps/tv/src/dev/dev-screens.store.ts' }];

/**
 * Lablo Lab's own swaps, beside `STORE_SWAPS` (RELAY step 84c): the lab stays one file, so each
 * catalog file the app loads on demand would be inside it. It keeps Arabic alone.
 */
export const LAB_SWAPS: readonly StoreSwap[] = [{ module: 'apps/tv/src/i18n/language-files.ts', stand: 'apps/tv/src/i18n/language-files.lab.ts' }];

/** A file path as one comparable string (Windows paths in either slash and case). */
function samePath(file: string): string {
  return path.resolve(file).split(path.sep).join('/').toLowerCase();
}

/**
 * Resolves each import of a swapped module to its stand-in. Only imports whose last segment names
 * a swapped module are resolved a second time (`this.resolve`), so the rest cost nothing.
 */
export function storeSwaps(swaps: readonly StoreSwap[], root: string = ROOT): Plugin {
  const stands = new Map<string, string>();
  const names = new Set<string>();
  for (const swap of swaps) {
    stands.set(samePath(path.resolve(root, swap.module)), path.resolve(root, swap.stand));
    names.add(path.basename(swap.module).replace(/\.[^.]+$/, ''));
  }
  return {
    name: 'lablo-store-swaps',
    async resolveId(source, importer, options) {
      if (importer === undefined) return null;
      const last = source.slice(source.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
      if (!names.has(last)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved === null) return null;
      return stands.get(samePath(resolved.id)) ?? resolved;
    },
  };
}

/**
 * A module a lazy file holds a copy of (RELAY step 78w4b2a). Rollup puts a module that two lazy
 * files import in a third file both load, which the loader refuses (`checkChunks`): the importers
 * named here get a module of their own instead, read from the same source, so each lazy file
 * holds its copy.
 */
export interface LazyCopy {
  /** The module copied, relative to the repo's root. */
  readonly module: string;
  /** The importers that get the copy, relative to the root: a file, or a folder ending in `/`. */
  readonly from: string;
  /** The copy's file name beside `module`: its module id, never a file on disk. */
  readonly as: string;
}

/**
 * Core's QR encoder: remote.js's (the phone page's QR, step 78a1), and licence.js's own copy for
 * the website's QR (step 78w4b2a), which its screens import as `@lablo/core/qr`. Data's viewers'
 * reader: startup.js's own copy for the "Who's watching?" picker (step 81c2), which it imports as
 * `@lablo/data/viewers`, and a copy of the parental.ts that copy imports (`from` names the first
 * copy's id): settings.js holds parental.ts, and a module both files import is a shared chunk.
 * The refund by country: settings.js holds it with the terms' facts (legal-common.ts), and licence.js's
 * Buy screen gets its own copy. licence.js's blocked card gets its own copy of the terms' facts too
 * (the address to write to, legal Task 13), with the same refunds copy.
 * The backup code's typing, grouping and reading (step 96a): licence.js holds them; onboarding.js's
 * "Restore with a backup code" gets its own copies (a `from` may name an earlier copy's id; two
 * entries with one `as` share one copy), and settings.js's Backup page its own of the grouping.
 * The legal documents' page and what it reads (apps/tv/src/legal/, protocol's legal-common.ts) and the QR
 * encoder: settings.js and remote.js hold them; onboarding.js gets its own copies for the agreement.
 * "Your data"'s QR (legal run, Task 11): yourdata.js gets its own copy of the encoder, which remote.js holds.
 * The day's prayer times and core's maths (step 96a, imported as `@lablo/core/prayer-times`):
 * prayer.js holds them; settings.js's "Prayer times" page gets its own copies.
 */
export const LAZY_COPIES: readonly LazyCopy[] = [
  { module: 'packages/core/src/qr.ts', from: 'apps/tv/src/licence/screens/', as: 'qr.licence.ts' },
  { module: 'packages/core/src/qr.ts', from: 'apps/tv/src/your-data/', as: 'qr.yourdata.ts' },
  { module: 'packages/protocol/src/refunds.ts', from: 'apps/tv/src/licence/screens/', as: 'refunds.licence.ts' },
  { module: 'packages/protocol/src/legal-common.ts', from: 'apps/tv/src/licence/screens/', as: 'legal-common.licence.ts' },
  { module: 'packages/protocol/src/refunds.ts', from: 'packages/protocol/src/legal-common.licence.ts', as: 'refunds.licence.ts' },
  { module: 'packages/data/src/viewers.ts', from: 'apps/tv/src/startup/', as: 'viewers.startup.ts' },
  { module: 'packages/data/src/parental.ts', from: 'packages/data/src/viewers.startup.ts', as: 'parental.startup.ts' },
  { module: 'apps/tv/src/onboarding/code-text.ts', from: 'apps/tv/src/onboarding/restore-code.ts', as: 'code-text.onboarding.ts' },
  { module: 'apps/tv/src/backup/code-groups.ts', from: 'apps/tv/src/onboarding/code-text.onboarding.ts', as: 'code-groups.onboarding.ts' },
  { module: 'apps/tv/src/backup/code-groups.ts', from: 'apps/tv/src/settings/BackupPage.tsx', as: 'code-groups.settings.ts' },
  { module: 'packages/crypto/src/backup-code.ts', from: 'apps/tv/src/onboarding/code-text.onboarding.ts', as: 'backup-code.onboarding.ts' },
  { module: 'packages/crypto/src/backup-code.ts', from: 'apps/tv/src/onboarding/RestoreCodePage.tsx', as: 'backup-code.onboarding.ts' },
  { module: 'apps/tv/src/legal/doc-page.ts', from: 'apps/tv/src/onboarding/', as: 'doc-page.onboarding.ts' },
  { module: 'apps/tv/src/legal/doc-page.ts', from: 'apps/tv/src/legal/DocPage.onboarding.tsx', as: 'doc-page.onboarding.ts' },
  { module: 'apps/tv/src/legal/DocPage.tsx', from: 'apps/tv/src/onboarding/', as: 'DocPage.onboarding.tsx' },
  { module: 'apps/tv/src/legal/legal-text.ts', from: 'apps/tv/src/onboarding/', as: 'legal-text.onboarding.ts' },
  { module: 'apps/tv/src/legal/legal-text.ts', from: 'apps/tv/src/legal/doc-page.onboarding.ts', as: 'legal-text.onboarding.ts' },
  { module: 'apps/tv/src/legal/legal-text.ts', from: 'apps/tv/src/legal/DocPage.onboarding.tsx', as: 'legal-text.onboarding.ts' },
  { module: 'packages/protocol/src/legal-common.ts', from: 'apps/tv/src/onboarding/', as: 'legal-common.onboarding.ts' },
  { module: 'packages/protocol/src/legal-common.ts', from: 'apps/tv/src/legal/legal-text.onboarding.ts', as: 'legal-common.onboarding.ts' },
  { module: 'packages/protocol/src/legal-common.ts', from: 'apps/tv/src/legal/DocPage.onboarding.tsx', as: 'legal-common.onboarding.ts' },
  { module: 'packages/protocol/src/refunds.ts', from: 'packages/protocol/src/legal-common.onboarding.ts', as: 'refunds.onboarding.ts' },
  { module: 'packages/core/src/qr.ts', from: 'apps/tv/src/onboarding/', as: 'qr.onboarding.ts' },
  { module: 'apps/tv/src/prayer/day-times.ts', from: 'apps/tv/src/settings/prayer-page.ts', as: 'day-times.settings.ts' },
  { module: 'packages/core/src/prayer-times.ts', from: 'apps/tv/src/prayer/day-times.settings.ts', as: 'prayer-times.settings.ts' },
];

/**
 * Resolves each import of a copied module from its importers to the copy's id, and loads that id
 * from the module's source. Only imports from the named importers are resolved a second time.
 */
export function lazyCopies(copies: readonly LazyCopy[], root: string = ROOT): Plugin {
  const wanted = copies.map((copy) => {
    const module = path.resolve(root, copy.module);
    const from = samePath(path.resolve(root, copy.from)) + (copy.from.endsWith('/') ? '/' : '');
    return { module: samePath(module), from, id: path.join(path.dirname(module), copy.as), source: module };
  });
  const sources = new Map(wanted.map((copy) => [samePath(copy.id), copy.source]));
  return {
    name: 'lablo-lazy-copies',
    async resolveId(source, importer, options) {
      if (importer === undefined) return null;
      const by = samePath(importer);
      const mine = wanted.filter((copy) => (copy.from.endsWith('/') ? by.startsWith(copy.from) : by === copy.from));
      if (mine.length === 0) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved === null) return null;
      const copy = mine.find((one) => one.module === samePath(resolved.id));
      return copy === undefined ? resolved : { id: copy.id, moduleSideEffects: resolved.moduleSideEffects };
    },
    async load(id) {
      const source = sources.get(samePath(id));
      return source === undefined ? null : readFile(source, 'utf8');
    },
  };
}

/**
 * `import MyWorker from './my.worker?worker'` (the same syntax Vite uses in development):
 * the worker is bundled as its own Chromium 68 IIFE, gated, and inlined as a string that is
 * started from a Blob URL. Blob workers avoid the `file://` worker question on packaged TV
 * apps (spike S1 confirms them on the TVs).
 *
 * The string goes in as a placeholder, and `substituteWorkers` puts the worker's code in
 * after minification (the code is minified already), so the bundle knows exactly how many of
 * its bytes are worker code.
 */
function inlineWorkers(options: BundleOptions, workers: BuiltWorker[], literals: string[]): Plugin {
  return {
    name: 'lablo-inline-workers',
    async resolveId(source, importer) {
      if (!source.endsWith(WORKER_SUFFIX)) return null;
      const target = source.slice(0, -WORKER_SUFFIX.length);
      const resolved = await this.resolve(target, importer, { skipSelf: true });
      if (resolved === null) this.error(`Cannot resolve worker "${target}" imported from ${importer ?? '?'}`);
      return WORKER_PREFIX + resolved.id;
    },
    async load(id) {
      if (!id.startsWith(WORKER_PREFIX)) return null;
      const entry = id.slice(WORKER_PREFIX.length);
      const cacheKey = `${entry}|${options.platform}|${options.polyfills === false ? 'bare' : 'polyfilled'}`;
      const cached = options.workerCache?.get(cacheKey);
      const built =
        cached ??
        (await bundleIife({
          input: entry,
          platform: options.platform,
          label: `worker ${entry}`,
          polyfills: options.polyfills,
          workerCache: options.workerCache,
        }));
      options.workerCache?.set(cacheKey, built);
      if (built.css.length > 0) this.error(`Worker ${entry} imports CSS (${built.css.join(', ')}); workers have no DOM`);
      workers.push({ entry, code: built.code }, ...built.workers);
      literals.push(stringLiteral(built.code));
      return [
        `var source = ${JSON.stringify(workerPlaceholder(literals.length - 1))};`,
        'export default function LabloWorker() {',
        "  var url = URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));",
        '  return new Worker(url);',
        '}',
      ].join('\n');
    },
  };
}

/**
 * Runs after terser: puts each inlined worker's code (a string literal) where its
 * placeholder is, and adds up the bytes it put in, by file. A worker that tree-shaking dropped
 * has no placeholder left and adds nothing.
 */
function substituteWorkers(literals: readonly string[], inlined: Map<string, number>): Plugin {
  return {
    name: 'lablo-worker-literals',
    renderChunk(code, chunk) {
      let bytes = 0;
      const out = code.replace(WORKER_PLACEHOLDERS, (_match, _quote, n: string) => {
        const literal = literals[Number(n)];
        if (literal === undefined) throw new Error(`unknown worker placeholder ${workerPlaceholder(Number(n))}`);
        bytes += Buffer.byteLength(literal, 'utf8');
        return literal;
      });
      inlined.set(chunk.fileName, bytes);
      return { code: out, map: null };
    },
  };
}

/**
 * `import './x.css'`: the module becomes empty in the bundle, and the file is listed for
 * app.css. The order is the modules' evaluation order (a depth-first walk of the static
 * imports from the entry, in source order), so CSS a module imports comes before the CSS of
 * the modules that import it, as in Vite's dev server.
 *
 * An `import()` is followed only when its file is written (RELAY step 103a1): one in a branch the
 * build folds away (`__PLATFORM__ === 'browser'`, `touchApp()` on a TV) is still in the module
 * graph, and its CSS (the touch kit's page, touch.js's) would otherwise join a TV's app.css.
 */
export function cssOrder(entries: readonly string[], info: (id: string) => { readonly importedIds: readonly string[]; readonly dynamicallyImportedIds: readonly string[] } | null, written: (id: string) => boolean): string[] {
  const css: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const module = info(id);
    if (module === null) return;
    for (const dependency of module.importedIds) visit(dependency);
    for (const dependency of module.dynamicallyImportedIds) if (written(dependency)) visit(dependency);
    if (id.endsWith('.css')) css.push(id);
  };
  for (const id of entries) visit(id);
  return css;
}

function collectCss(css: string[]): Plugin {
  return {
    name: 'lablo-css',
    load(id) {
      return id.endsWith('.css') ? { code: '', moduleSideEffects: false } : null;
    },
    generateBundle(_options, bundle) {
      const written = new Set<string>();
      // A lazy file's module, or one inlined into the single file (the lab's), is in a chunk's modules.
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue;
        if (file.facadeModuleId !== null) written.add(file.facadeModuleId);
        for (const id of Object.keys(file.modules)) written.add(id);
      }
      const entries = [...this.getModuleIds()].filter((id) => this.getModuleInfo(id)?.isEntry === true);
      css.splice(0, css.length, ...cssOrder(entries, (id) => this.getModuleInfo(id), (id) => written.has(id)));
    },
  };
}

/**
 * Whether a cycle Rollup reports (`ids`, as it gives them) is the profile's with the sync modules
 * (RELAY step 80d3b1): the profile's writers stamp through `sync-write`, whose sync modules import
 * the profile back. Only functions are read across it at run time (the caps the sync sections read
 * at load are in `profile-caps.ts`), so it is known and quiet; a cycle with any other module in it
 * still warns.
 */
export function isProfileSyncCycle(ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every((id) => /(^|\/)packages\/data\/src\/(profile|sync-[a-z]+)\.ts$/.test(id.replace(/\\/g, '/')));
}

function onwarn(warning: RollupLog, warn: LoggingFunction): void {
  // An unresolved import would silently become a global lookup that fails on the TV.
  if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
  // core-js internals are circular by design.
  if (warning.code === 'CIRCULAR_DEPENDENCY' && warning.ids?.some((id) => id.includes('core-js'))) return;
  if (warning.code === 'CIRCULAR_DEPENDENCY' && warning.ids !== undefined && isProfileSyncCycle(warning.ids)) return;
  warn(warning);
}

interface Collected {
  readonly workers: BuiltWorker[];
  /** Worker `n`'s code as a string literal, for placeholder `n`. */
  readonly literals: string[];
  /** Bytes of inlined worker literals, by output file. */
  readonly inlined: Map<string, number>;
  readonly css: string[];
}

function plugins(options: BundleOptions, collected: Collected): Plugin[] {
  const { targets, native } = engineFor(options.platform);
  return [
    replace({
      preventAssignment: true,
      values: {
        __PLATFORM__: JSON.stringify(options.platform),
        __APP_ID__: JSON.stringify(appIdFor(options.platform)),
        __NET_ROUTE__: JSON.stringify(netRouteFor(options.platform)),
        ...defineValues(options.defines ?? tvDefines('package')),
        'process.env.NODE_ENV': JSON.stringify('production'),
      },
    }),
    ...(options.devScreens === true ? [] : [storeSwaps(options.swaps ?? STORE_SWAPS)]),
    // (A build in one file has every module once already.)
    ...(options.split === true ? [lazyCopies(options.copies ?? LAZY_COPIES)] : []),
    inlineWorkers(options, collected.workers, collected.literals),
    collectCss(collected.css),
    resolveCoreJs(),
    nodeResolve({ extensions: EXTENSIONS, browser: true }),
    // Must run before Babel so core-js (CommonJS) is converted after Babel injects its imports.
    commonjs(),
    babel({
      babelHelpers: 'bundled',
      babelrc: false,
      configFile: false,
      browserslistConfigFile: false,
      extensions: EXTENSIONS,
      // Transpile dependencies too (they may ship newer syntax); never core-js itself.
      exclude: [/[\\/]core-js[\\/]/],
      sourceType: 'unambiguous',
      presets: [
        [
          require.resolve('@babel/preset-env'),
          {
            targets,
            ...(options.polyfills === false ? { useBuiltIns: false } : { useBuiltIns: 'usage', corejs: CORE_JS_VERSION, exclude: [...UNUSED_POLYFILLS, ...native] }),
            bugfixes: true,
            modules: false,
          },
        ],
        [require.resolve('@babel/preset-typescript'), { onlyRemoveTypeImports: true }],
      ],
      // Libraries already written for old engines: their syntax is still transpiled (and gated),
      // but no polyfills are injected. Babel adds polyfill imports per file, before tree-shaking,
      // so fflate's unused worker helper (`URL.createObjectURL`) alone would pull core-js's URL
      // polyfill (about 25 KB minified) into the ingest worker.
      overrides: [
        {
          test: POLYFILL_FREE_DEPENDENCIES,
          presets: [[require.resolve('@babel/preset-env'), { targets, useBuiltIns: false, bugfixes: true, modules: false }]],
        },
        // Dependencies with a short list of the polyfills they need (none when polyfills are off).
        ...DEPENDENCY_POLYFILLS.map(({ test, polyfills }) => ({
          test,
          presets: [
            [
              require.resolve('@babel/preset-env'),
              {
                targets,
                ...(options.polyfills === false ? { useBuiltIns: false } : { useBuiltIns: 'usage', corejs: CORE_JS_VERSION, exclude: [polyfillsExcept(polyfills)] }),
                bugfixes: true,
                modules: false,
              },
            ],
          ],
        })),
      ],
      plugins: [[require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'automatic', importSource: 'preact' }]],
    }),
    // UTF-8 out (not `ascii_only`): an Arabic letter costs 2 bytes in the file, where its
    // `\uXXXX` escape cost 6 (about 35 KB of main.js in step 32d3). The TV pages declare
    // `<meta charset="utf-8">`, so a file:// script without a charset of its own is read as
    // UTF-8, and Blob workers always are. Terser still escapes what can't stand as it is: U+2028
    // and U+2029 (they ended a line in a string before ES2019, and still do in a regex literal),
    // U+FEFF and lone surrogates (no UTF-8 form). bundle.test.ts pins each.
    terser({
      format: { comments: false, ascii_only: false },
      compress: { passes: 2 },
    }),
    // After terser: renderChunk hooks run in plugin order.
    substituteWorkers(collected.literals, collected.inlined),
  ];
}

/** A split build's file names: the entry is main.js, a lazy file is named after its module. */
const SPLIT_OUTPUT: OutputOptions = {
  format: 'amd',
  // `__labloDefine('settings', ['exports', './main'], …)`: ids are the file names (amd-loader.ts).
  amd: { autoId: true, define: DEFINE_NAME },
  entryFileNames: 'main.js',
  chunkFileNames: '[name].js',
  // The names main exports to a lazy file are minified (one or two letters each).
  minifyInternalExports: true,
  // The loader goes before main's define (a banner is in the chunk before terser runs).
  banner: (chunk) => (chunk.isEntry ? amdLoaderScript(chunk.fileName.replace(/\.js$/, '')) : ''),
};

/**
 * The shape the loader handles (amd-loader.ts): one entry, and lazy files that each need only the
 * entry (none shared between lazy files, none loading another). Returns what is wrong, or [].
 */
export function checkChunks(chunks: ReadonlyArray<Pick<OutputChunk, 'fileName' | 'isEntry' | 'isDynamicEntry' | 'imports' | 'dynamicImports'>>): string[] {
  const entries = chunks.filter((chunk) => chunk.isEntry);
  if (entries.length !== 1) return [`a split build has one entry, not ${entries.length}`];
  const entry = entries[0]!;
  const problems: string[] = [];
  if (entry.imports.length > 0) problems.push(`${entry.fileName} imports ${entry.imports.join(', ')}: the loader loads nothing at the start`);
  for (const chunk of chunks) {
    if (chunk === entry) continue;
    if (!chunk.isDynamicEntry) problems.push(`${chunk.fileName} is shared by lazy files: the loader loads one file per import()`);
    const others = chunk.imports.filter((file) => file !== entry.fileName);
    if (others.length > 0) problems.push(`${chunk.fileName} imports ${others.join(', ')}: a lazy file may import only ${entry.fileName}`);
    if (chunk.dynamicImports.length > 0) problems.push(`${chunk.fileName} loads ${chunk.dynamicImports.join(', ')}: only ${entry.fileName} may load a lazy file`);
  }
  return problems;
}

function gate(code: string, label: string): void {
  const violation = checkSyntax(code, label);
  if (violation !== null) throw new SyntaxGateError(formatViolation(violation));
}

/**
 * Bundles `input` into one minified classic-script IIFE for the TV, with every
 * `?worker` import inlined, then runs the ES2019 syntax gate on the result. With `split`, main.js
 * and its lazy files instead (`BundleOptions.split`), each gated.
 * Throws `SyntaxGateError` if the output would not parse on Chromium 68.
 */
export async function bundleIife(options: BundleOptions): Promise<BundleResult> {
  const collected: Collected = { workers: [], literals: [], inlined: new Map(), css: [] };
  const split = options.split === true;
  const bundle = await rollup({
    input: options.input,
    plugins: plugins(options, collected),
    onwarn,
    // A split entry exports nothing: no facade file re-exporting main's code.
    ...(split ? { preserveEntrySignatures: false as const } : {}),
  });
  try {
    const { output } = await bundle.generate(split ? SPLIT_OUTPUT : { format: 'iife', inlineDynamicImports: true });
    const chunks = output.filter((file): file is OutputChunk => file.type === 'chunk');
    const label = options.label ?? options.input;
    if (split) {
      const problems = checkChunks(chunks);
      if (problems.length > 0) throw new Error(`${label}: the split build has a shape its loader can't load:\n${problems.map((p) => `  ${p}`).join('\n')}`);
    }
    const [entry] = chunks.filter((chunk) => chunk.isEntry);
    if (entry === undefined) throw new Error(`${label}: no entry chunk`);
    gate(entry.code, label);
    const lazy = chunks
      .filter((chunk) => chunk !== entry)
      .map((chunk): LazyChunk => {
        gate(chunk.code, options.lazyLabel?.(chunk.fileName) ?? `${chunk.fileName} of ${label}`);
        return { fileName: chunk.fileName, code: chunk.code, inlinedBytes: collected.inlined.get(chunk.fileName) ?? 0, modules: Object.keys(chunk.modules) };
      });
    return {
      code: entry.code,
      workers: collected.workers,
      inlinedBytes: collected.inlined.get(entry.fileName) ?? 0,
      css: collected.css,
      modules: Object.keys(entry.modules),
      lazy,
    };
  } finally {
    await bundle.close();
  }
}
