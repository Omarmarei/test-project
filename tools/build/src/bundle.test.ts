import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { BundleResult, LazyCopy, StoreSwap } from './bundle';
import { LAB_SWAPS, LAZY_COPIES, STORE_SWAPS, SyntaxGateError, UNUSED_POLYFILLS, WEBVIEW_66_NATIVE, bundleIife, checkChunks, cssOrder, engineFor, isProfileSyncCycle, stringLiteral } from './bundle';
import { DEFINE_NAME } from './amd-loader';
import { scriptPage } from '../test/script-page';
import { tvDefines } from '../../../tv-defines.config';
import { checkSyntax } from './syntax-gate';
import { parse } from 'acorn';

const require = createRequire(import.meta.url);
const FIXTURES = path.resolve(import.meta.dirname, '../test/fixtures');
const fixture = (name: string): string => path.join(FIXTURES, name);

/**
 * What Chromium 68 lacks that the fixtures call (RELAY step 61a): a realm without them runs a
 * bundle only if core-js filled them. (A vm realm has no `queueMicrotask` or `structuredClone`.)
 */
const WITHOUT_CHROMIUM_68 =
  'delete Object.fromEntries; delete Array.prototype.flat; delete Array.prototype.flatMap; delete String.prototype.matchAll; delete Promise.allSettled;';

/** Runs an IIFE bundle in a fresh realm without what Chromium 68 lacks (`WITHOUT_CHROMIUM_68`). */
function runWithoutModernApis(code: string): unknown {
  const context = vm.createContext({});
  vm.runInContext(WITHOUT_CHROMIUM_68, context);
  vm.runInContext(code, context);
  return vm.runInContext('globalThis.fixture', context);
}

/** Whether `code` parses as an ES`ecmaVersion` classic script. */
function parsesAs(code: string, ecmaVersion: 2016 | 2018): boolean {
  try {
    parse(code, { ecmaVersion, sourceType: 'script' });
    return true;
  } catch {
    return false;
  }
}

/** The core-js modules in a bundle, by name (`es.object.from-entries`). */
const coreJs = (modules: readonly string[]): string[] =>
  modules.map((id) => /core-js[\\/]modules[\\/]((?:es|esnext|web)\.[a-z0-9.-]+?)\.js/.exec(id)?.[1]).filter((name): name is string => name !== undefined);

describe("app.css's files (cssOrder, step 103a1)", () => {
  // main imports a.css and a component (with its b.css); it loads settings (written) and, in a
  // branch the build folds away, the touch app (not written) with touch.css and the kit's kit.css.
  const graph: Record<string, { importedIds: string[]; dynamicallyImportedIds: string[] }> = {
    'main.tsx': { importedIds: ['a.css', 'Button.tsx'], dynamicallyImportedIds: ['settings.ts', 'touch.tsx'] },
    'Button.tsx': { importedIds: ['b.css'], dynamicallyImportedIds: [] },
    'settings.ts': { importedIds: ['settings.css', 'Button.tsx'], dynamicallyImportedIds: [] },
    'touch.tsx': { importedIds: ['touch.css', 'kit.ts'], dynamicallyImportedIds: [] },
    'kit.ts': { importedIds: ['kit.css'], dynamicallyImportedIds: [] },
    'a.css': { importedIds: [], dynamicallyImportedIds: [] },
    'b.css': { importedIds: [], dynamicallyImportedIds: [] },
    'settings.css': { importedIds: [], dynamicallyImportedIds: [] },
    'touch.css': { importedIds: [], dynamicallyImportedIds: [] },
    'kit.css': { importedIds: [], dynamicallyImportedIds: [] },
  };
  const info = (id: string) => graph[id] ?? null;

  it("takes a written lazy file's CSS after main's, a module's own before its importer's, and each once", () => {
    expect(cssOrder(['main.tsx'], info, () => true)).toEqual(['a.css', 'b.css', 'settings.css', 'touch.css', 'kit.css']);
  });

  it('leaves out the CSS of an import() whose file the build does not write (a folded branch)', () => {
    expect(cssOrder(['main.tsx'], info, (id) => id !== 'touch.tsx')).toEqual(['a.css', 'b.css', 'settings.css']);
    // A module the file imports statically comes with it, whatever its own import()s.
    expect(cssOrder(['main.tsx'], info, () => false)).toEqual(['a.css', 'b.css']);
  });
});

describe('isProfileSyncCycle (step 80d3b1)', () => {
  it("quiets only the profile's cycle with the sync modules", () => {
    const root = 'D:\\repo\\packages\\data\\src\\';
    expect(isProfileSyncCycle([root + 'profile.ts', root + 'sync-write.ts', root + 'sync-state.ts', root + 'sync-sections.ts'])).toBe(true);
    expect(isProfileSyncCycle(['/repo/packages/data/src/profile.ts', '/repo/packages/data/src/sync-sources.ts'])).toBe(true);
    expect(isProfileSyncCycle(['packages/data/src/profile.ts', 'packages/data/src/sync-write.ts'])).toBe(true);
    expect(isProfileSyncCycle([root + 'profile.ts', root + 'sync-write.ts', root + 'idb.ts'])).toBe(false);
    expect(isProfileSyncCycle(['/repo/packages/core/src/profile.ts', '/repo/packages/data/src/sync-write.ts'])).toBe(false);
    expect(isProfileSyncCycle([root + 'profile-caps.ts', root + 'sync-write.ts'])).toBe(false);
    expect(isProfileSyncCycle([])).toBe(false);
  });
});

describe('bundleIife (Rollup IIFE + Babel chrome 68 + core-js)', () => {
  it('turns modern source into gated Chromium 68 code with working polyfills and an inlined worker', async () => {
    const result = await bundleIife({ input: fixture('modern.ts'), platform: 'webos' });

    // ?. and ?? are gone (the ES2019 gate already ran inside); async functions and object
    // rest/spread (Chromium 55 and 60) stay as they are: the code is ES2018, not ES2016.
    expect(checkSyntax(result.code, 'main')).toBeNull();
    expect([parsesAs(result.code, 2018), parsesAs(result.code, 2016)]).toEqual([true, false]);
    expect(result.code).toMatch(/\basync\b/);
    expect(result.code).toMatch(/\bawait\b/);
    // core-js fills what 68 lacks, and only that: Object.entries (54) and padStart (57) are native.
    expect(coreJs(result.modules)).toEqual(expect.arrayContaining(['es.object.from-entries', 'es.array.flat']));
    expect(coreJs(result.modules)).not.toEqual(expect.arrayContaining(['es.object.entries']));
    expect(coreJs(result.modules)).not.toEqual(expect.arrayContaining(['es.string.pad-start']));
    expect(coreJs(result.modules)).not.toEqual(expect.arrayContaining(['es.promise']));

    const exported = runWithoutModernApis(result.code) as { run(): Promise<string> };
    await expect(exported.run()).resolves.toBe('2,none,y=002');

    expect(result.workers).toHaveLength(1);
    const [worker] = result.workers;
    expect(worker?.entry).toBe(fixture('echo.worker.ts'));
    expect(worker?.code).toContain('echo-worker-marker');
    expect(checkSyntax(worker?.code ?? '', 'worker')).toBeNull();
    // The worker travels inside the main bundle and starts from a Blob URL.
    expect(result.code).toContain('echo-worker-marker');
    expect(result.code).toContain('createObjectURL');
    // Its string literal is in main.js exactly once, no placeholder is left, and its bytes are
    // what the main budget leaves out.
    const literal = stringLiteral(worker?.code ?? '');
    expect(result.code.split(literal)).toHaveLength(2);
    expect(result.code).not.toContain('__LABLO_WORKER_');
    expect(result.inlinedBytes).toBe(Buffer.byteLength(literal, 'utf8'));
    expect(result.inlinedBytes).toBeGreaterThan(0);
  }, 60_000);

  it('writes worker strings as literals in the quote that needs fewer escapes', () => {
    const sep = String.fromCharCode(0x2028);
    const cases = [
      ['plain', '"plain"'],
      ['say "hi"', `'say "hi"'`],
      ["it's", `"it's"`],
      [`a "b" 'c' "d"`, `'a "b" \\'c\\' "d"'`],
      [`back\\slash "q" \\" end`, `'back\\\\slash "q" \\\\" end'`],
      [`line\nbreak${sep} "x"`, `'line\\nbreak\\u2028 "x"'`],
    ] as const;
    for (const [text, expected] of cases) {
      const literal = stringLiteral(text);
      expect(literal).toBe(expected);
      expect(checkSyntax(`var s = ${literal};`, 'literal')).toBeNull();
      expect(vm.runInNewContext(literal)).toBe(text);
    }
  });

  it('inlines nothing into a bundle without workers', async () => {
    const result = await bundleIife({ input: fixture('per-platform.ts'), platform: 'webos' });
    expect([result.workers.length, result.inlinedBytes]).toEqual([0, 0]);
  }, 60_000);

  it('writes non-ASCII text as UTF-8, escaping only what an ES2016 script or a UTF-8 file cannot hold (step 32d3)', async () => {
    const result = await bundleIife({ input: fixture('non-ascii.ts'), platform: 'webos' });
    const code = result.code;
    const char = (...units: number[]): string => String.fromCharCode(...units);
    const escape = (unit: number): string => `${char(92)}u${unit.toString(16)}`;
    // Arabic as it is: 2 bytes a letter in the file, where a `\uXXXX` escape took 6.
    expect(code).toContain('مرحبًا بعودتك');
    expect(code).toContain(`${char(0x2068)}x${char(0x2069)}`);
    expect(code).toContain(char(0xd83d, 0xde00));
    // Line separators end a line in an ES2016 string or regex literal, a BOM is invisible, and a
    // lone surrogate has no UTF-8 form (the file would hold U+FFFD): all stay escaped.
    for (const unit of [0x2028, 0x2029, 0xfeff, 0xd800, 0xdbff]) {
      expect(code).not.toContain(char(unit));
      expect(code).toContain(escape(unit));
    }
    const asWritten = Buffer.from(code, 'utf8').toString('utf8');
    expect(asWritten).toBe(code);
    expect(checkSyntax(asWritten, 'main')).toBeNull();
    const context = vm.createContext({});
    vm.runInContext(asWritten, context);
    expect(JSON.parse(vm.runInContext('JSON.stringify(globalThis.fixture)', context) as string)).toEqual({
      strings: ['مرحبًا بعودتك', `${char(0x2068)}x${char(0x2069)}`, `a${char(0x2028)}b${char(0x2029)}c`, `${char(0xfeff)}d`, `${char(0xd800)}e`, char(0xd83d, 0xde00)],
      letters: true,
      lineEnds: true,
      highSurrogate: true,
    });
  }, 60_000);

  it("compiles core's parsers and search to gated Chromium 68 code that gives the same results as Node", async () => {
    const result = await bundleIife({ input: fixture('core-parsers.ts'), platform: 'webos', label: 'core-parsers' });
    expect(checkSyntax(result.code, 'main')).toBeNull();
    const bundled = (runWithoutModernApis(result.code) as { run(): string }).run();
    const { run } = await import('../test/fixtures/core-parsers');
    expect(bundled).toBe(run());
    // The run reached every parser (spot checks on the expected output).
    expect(bundled).toContain('x:tv:live:7 News lablo 1 hd lablo1 {"mode":"xc","days":3,"source":null}');
    expect(bundled).toContain(`index-${Date.UTC(2026, 10, 2, 10, 30) / 1000}-2700.m3u8`);
    expect(bundled).toContain(`News & more a <b>b</b> ${Date.UTC(2026, 10, 2, 12)}`);
    expect(bundled).toContain('/timeshift/u/p%40ss/45/2026-11-02:16-15/101.ts');
    expect(bundled).toContain('clock 345');
    expect(bundled).toContain('"username":"special+user","password":"a b"');
    expect(bundled).toContain('news=3:0/0.0/word*,2/2.0/start,3/2.1/substring');
    expect(bundled).toContain('new 24=1:2/2.0/word');
    expect(bundled).toContain('[{"year":1448,"month":9,"day":1},{"year":1448,"month":1,"day":1},{"year":2077,"month":11,"day":17},30,null]');
  }, 60_000);

  it('injects no polyfills for the ES2019+ APIs nothing can call, and still the ones that are needed', async () => {
    const result = await bundleIife({ input: fixture('collections.ts'), platform: 'webos' });
    expect((runWithoutModernApis(result.code) as { run(): string }).run()).toBe('6|n3,n1,n2|3,2|007|7|3');
    // Method names the excluded core-js modules define (terser keeps property names), and the
    // error text of the JSON.parse source-text polyfill (`esnext.json.parse` → `es.json.parse`).
    const excluded = ['toBase64', 'setFromHex', 'getOrInsert', 'symmetricDifference', 'isDisjointFrom', 'toSorted', 'transferToFixedLength'];
    for (const name of [...excluded, 'after the parsed data at']) {
      expect(result.code).not.toContain(name);
    }
    // Chromium 68 has padStart (57): no polyfill. It lacks Object.fromEntries (73): core-js fills it.
    expect(coreJs(result.modules)).not.toEqual(expect.arrayContaining(['es.string.pad-start']));
    // A field named `at` or `flags` brings in nothing (step 96u3).
    for (const name of ['es.array.at', 'es.string.at-alternative', 'es.regexp.flags']) expect(coreJs(result.modules)).not.toContain(name);
    expect(coreJs(result.modules)).toEqual(expect.arrayContaining(['es.object.from-entries']));
  }, 60_000);

  it("builds Android for Chromium 66, keeping WebView 66's own Promise and URL, and still fills the rest (step 101a)", async () => {
    expect(engineFor('android')).toEqual({ targets: { chrome: '66' }, native: ['es.promise', 'es.promise.finally', 'web.url', 'web.url-search-params'] });
    for (const platform of ['tizen', 'webos', 'browser'] as const) expect(engineFor(platform), platform).toEqual({ targets: { chrome: '68' }, native: [] });
    const android = await bundleIife({ input: fixture('webview66.ts'), platform: 'android' });
    const modules = coreJs(android.modules);
    for (const name of WEBVIEW_66_NATIVE) expect(modules, name).not.toContain(name);
    // core-js's replacement Promise refuses to resolve itself with this text; its URL names a bad scheme.
    for (const text of ["Promise can't be resolved itself", 'Invalid scheme']) expect(android.code, text).not.toContain(text);
    // What 66 lacks beside them is still filled, as on the TVs.
    expect(modules).toContain('es.object.from-entries');
    const webos = await bundleIife({ input: fixture('webview66.ts'), platform: 'webos' });
    expect(modules.sort()).toEqual(coreJs(webos.modules).sort());
    expect(checkSyntax(android.code, 'main.js (android)')).toBeNull();
    const context = vm.createContext({ URL, URLSearchParams });
    vm.runInContext(`${WITHOUT_CHROMIUM_68} ${android.code}`, context);
    await expect((vm.runInContext('globalThis.fixture', context) as { run(): Promise<string> }).run()).resolves.toBe('yes|example.invalid|1');
  }, 60_000);

  it("keeps exactly the polyfills core-js asks for between Chromium 66 and 68 native on Android: a new one is decided, not slipped in (step 101a)", () => {
    // core-js-compat comes with Babel's preset-env, which the build resolves the same way.
    const compat = createRequire(require.resolve('@babel/preset-env'))('core-js-compat') as (options: { targets: { chrome: string } }) => { list: string[] };
    const at68 = new Set(compat({ targets: { chrome: '68' } }).list);
    const only66 = compat({ targets: { chrome: '66' } }).list.filter((name) => !at68.has(name) && !UNUSED_POLYFILLS.some((re) => re.test(name)));
    expect(only66.sort()).toEqual([...WEBVIEW_66_NATIVE].sort());
  });

  it('excludes only APIs that TV code cannot call: every bundled package compiles against lib ES2017', () => {
    expect(UNUSED_POLYFILLS.length).toBeGreaterThan(0);
    const root = path.resolve(import.meta.dirname, '../../..');
    const configs = [...readdirSync(path.join(root, 'packages')).map((p) => path.join('packages', p)), path.join('apps', 'tv')];
    for (const dir of configs) {
      const config = JSON.parse(readFileSync(path.join(root, dir, 'tsconfig.json'), 'utf8')) as { compilerOptions?: { lib?: string[] } };
      const libs = (config.compilerOptions?.lib ?? ['ES2017']).filter((l) => !l.startsWith('DOM'));
      expect([dir, libs]).toEqual([dir, ['ES2017']]);
    }
  });

  it('leaves the polyfills out only when asked to (the old-engine self-test build)', async () => {
    const result = await bundleIife({ input: fixture('modern.ts'), platform: 'webos', polyfills: false });
    // Still Chromium 68 syntax, but nothing patches the missing APIs.
    expect(checkSyntax(result.code, 'main')).toBeNull();
    expect(result.code).not.toContain('core-js');
    const exported = runWithoutModernApis(result.code) as { run(): Promise<string> };
    await expect(exported.run()).rejects.toThrow(/is not a function/);
  }, 60_000);

  it('fails the build on syntax newer than Chromium 68 that Babel cannot transpile (the regex d flag)', async () => {
    const build = bundleIife({ input: fixture('match-indices.ts'), platform: 'tizen', label: 'main.js (tizen)' });
    await expect(build).rejects.toThrow(SyntaxGateError);
    await expect(build).rejects.toThrow(/ES2019 syntax gate failed for main\.js \(tizen\).*Invalid regular expression flag/);
  }, 60_000);

  it.each([
    ['tizen', 'TIZEN_ONLY_MARKER', 'WEBOS_ONLY_MARKER'],
    ['webos', 'WEBOS_ONLY_MARKER', 'TIZEN_ONLY_MARKER'],
  ] as const)('the %s build keeps only its own platform code', async (platform, kept, dropped) => {
    const { code } = await bundleIife({ input: fixture('per-platform.ts'), platform });
    expect(code).toContain(kept);
    expect(code).not.toContain(dropped);
  }, 60_000);
  it("replaces the app's build constants: a TV build's by default, or the ones given (step 30b2), and the platform's app id (step 32b)", async () => {
    const own = tvDefines('package');
    const { code } = await bundleIife({ input: fixture('app-defines.ts'), platform: 'webos' });
    expect(code).not.toMatch(/__(API_BASE|APP_VERSION|CONFIG_KEYS|APP_ID|PAYMENTWALL_KEY|SAMSUNG_CHECKOUT|RELAY_BASE|NEVER_ONLINE_LOCK)__/);
    expect(runWithoutModernApis(code)).toEqual({ base: own.apiBase, version: own.version, keys: own.configKeys, appId: 'com.lablo.iptv', paymentwall: own.paymentwallKey, checkout: own.samsungCheckout, relay: own.relayBase, neverOnline: own.neverOnlineLock });
    const given = { apiBase: 'http://api.test', version: '9.8.7', configKeys: ['k1', 'k2'], paymentwallKey: 't_key', samsungCheckout: true, relayBase: 'https://relay.test', neverOnlineLock: true };
    const other = await bundleIife({ input: fixture('app-defines.ts'), platform: 'tizen', defines: given });
    expect(runWithoutModernApis(other.code)).toEqual({ base: 'http://api.test', version: '9.8.7', keys: ['k1', 'k2'], appId: 'LabloIPTV1.Lablo', paymentwall: 't_key', checkout: true, relay: 'https://relay.test', neverOnline: true });
    // Android's (step 101a): the shell's applicationId.
    const android = await bundleIife({ input: fixture('app-defines.ts'), platform: 'android' });
    expect((runWithoutModernApis(android.code) as { appId: string }).appId).toBe('net.lablo.player');
  }, 60_000);
});

describe('the store swaps (RELAY step 35b)', () => {
  const ROOT = path.resolve(import.meta.dirname, '../../..');
  const SWAPS: readonly StoreSwap[] = [{ module: 'tools/build/test/fixtures/swap/feature.ts', stand: 'tools/build/test/fixtures/swap/feature.store.ts' }];
  const run = (code: string): unknown => {
    const context = vm.createContext({});
    vm.runInContext(code, context);
    return vm.runInContext('globalThis.fixture', context);
  };

  it("takes each stand-in in a store build, with none of the real module's CSS, and leaves a namesake alone", async () => {
    const store = await bundleIife({ input: fixture('swap/entry.ts'), platform: 'webos', swaps: SWAPS });
    expect(run(store.code)).toBe('the stand-in + another module of that name');
    expect(store.code).not.toContain('the real feature');
    expect(store.css).toEqual([]);
  }, 60_000);

  it('keeps the real module in the test copy (devScreens), its CSS too', async () => {
    const dev = await bundleIife({ input: fixture('swap/entry.ts'), platform: 'webos', swaps: SWAPS, devScreens: true });
    expect(run(dev.code)).toBe('the real feature + another module of that name');
    expect(dev.code).not.toContain('the stand-in');
    expect(dev.css).toEqual([fixture('swap/feature.css')]);
  }, 60_000);

  it("swaps the app's developer screens, each beside a stand-in that exists", () => {
    expect(STORE_SWAPS).toEqual([{ module: 'apps/tv/src/dev/dev-screens.tsx', stand: 'apps/tv/src/dev/dev-screens.store.ts' }]);
    for (const swap of STORE_SWAPS) {
      expect(existsSync(path.join(ROOT, swap.module))).toBe(true);
      expect(existsSync(path.join(ROOT, swap.stand))).toBe(true);
      expect(path.dirname(swap.stand)).toBe(path.dirname(swap.module));
    }
  });

  it("swaps the lab's catalog files for Arabic alone (step 84c), beside a stand-in that exists", () => {
    expect(LAB_SWAPS).toEqual([{ module: 'apps/tv/src/i18n/language-files.ts', stand: 'apps/tv/src/i18n/language-files.lab.ts' }]);
    for (const swap of LAB_SWAPS) {
      expect(existsSync(path.join(ROOT, swap.module))).toBe(true);
      expect(existsSync(path.join(ROOT, swap.stand))).toBe(true);
      expect(path.dirname(swap.stand)).toBe(path.dirname(swap.module));
    }
    // Each file's loaders, read as text (this tool imports no app module): `language: () => import('./file')`.
    const loaders = (file: string): string[] =>
      Array.from(readFileSync(path.join(ROOT, file), 'utf8').matchAll(/^ {2}(\w+): \(\) => import\('\.\/(\w+)'\)/gm), (m) => `${m[1]}=${m[2]}`);
    expect(loaders(LAB_SWAPS[0]!.module)).toEqual(['ar=ar', 'fr=fr', 'es=es']);
    expect(loaders(LAB_SWAPS[0]!.stand)).toEqual(['ar=ar']);
  });
});

describe('the worker cache (RELAY step 35b)', () => {
  it('builds each worker once per platform and polyfills, and inlines the cached build', async () => {
    const cache = new Map<string, BundleResult>();
    const first = await bundleIife({ input: fixture('modern.ts'), platform: 'webos', workerCache: cache });
    const key = `${fixture('echo.worker.ts')}|webos|polyfilled`;
    expect([...cache.keys()]).toEqual([key]);
    expect(cache.get(key)!.code).toBe(first.workers[0]!.code);
    // The next build of the same platform takes the cached worker: a marker in its place shows up.
    cache.set(key, { ...cache.get(key)!, code: 'self.fromCache = 1;' });
    const second = await bundleIife({ input: fixture('modern.ts'), platform: 'webos', workerCache: cache });
    expect(second.workers.map((w) => w.code)).toEqual(['self.fromCache = 1;']);
    expect(second.code).toContain(stringLiteral('self.fromCache = 1;'));
    expect(second.inlinedBytes).toBe(Buffer.byteLength(stringLiteral('self.fromCache = 1;'), 'utf8'));
    // Another platform, or a build without polyfills, builds its own.
    const tizen = await bundleIife({ input: fixture('modern.ts'), platform: 'tizen', workerCache: cache });
    expect(tizen.workers[0]!.code).toContain('echo-worker-marker');
    const bare = await bundleIife({ input: fixture('modern.ts'), platform: 'webos', polyfills: false, workerCache: cache });
    expect(bare.workers[0]!.code).toContain('echo-worker-marker');
    expect([...cache.keys()].sort()).toEqual([key, `${fixture('echo.worker.ts')}|tizen|polyfilled`, `${fixture('echo.worker.ts')}|webos|bare`].sort());
  }, 120_000);
});

describe('the split build (RELAY step 35e)', () => {
  it('writes main.js with the loader at its top and one lazy file, each gated, each with its own polyfills and workers', async () => {
    const result = await bundleIife({ input: fixture('split/entry.ts'), platform: 'webos', split: true, label: 'main.js (webos)' });
    expect(result.lazy.map((file) => file.fileName)).toEqual(['lazy-part.js']);
    const [part] = result.lazy;
    expect(checkSyntax(result.code, 'main')).toBeNull();
    expect(checkSyntax(part!.code, 'lazy')).toBeNull();
    // The loader, then main's own define; the lazy file defines itself on main.
    expect(result.code.indexOf(DEFINE_NAME)).toBeLessThan(result.code.indexOf(`${DEFINE_NAME}("main"`));
    expect(part!.code.startsWith(`${DEFINE_NAME}("lazy-part",["exports","./main"]`)).toBe(true);
    // What only the lazy part needs is in its file: its code, its worker, its polyfill.
    expect(result.code).not.toContain('lazy-part-marker');
    expect(part!.code).toContain('lazy-part-marker');
    expect(result.code).not.toContain('echo-worker-marker');
    expect(part!.inlinedBytes).toBe(Buffer.byteLength(stringLiteral(result.workers[0]!.code), 'utf8'));
    expect(result.inlinedBytes).toBe(0);
    expect(coreJs(result.modules)).not.toContain('es.array.flat');
    expect(coreJs(part!.modules)).toContain('es.array.flat');
    expect(result.modules.map((id) => path.basename(id))).toEqual(expect.arrayContaining(['entry.ts', 'shared.ts']));
    expect(result.modules.some((id) => id.endsWith('lazy-part.ts'))).toBe(false);
    expect(part!.modules.map((id) => path.basename(id))).toContain('lazy-part.ts');
    expect(part!.modules.some((id) => id.endsWith('shared.ts'))).toBe(false);

    // On a page without what Chromium 68 lacks: the lazy part loads once, by one tag, and shares main's modules.
    const page = scriptPage(new Map([['lazy-part.js', part!.code]]), WITHOUT_CHROMIUM_68);
    page.run(result.code);
    const fixtureApi = page.fixture<{ open(from: string): Promise<string>; count(): number }>();
    expect(fixtureApi.count()).toBe(1);
    expect(page.requested).toEqual([]);
    await expect(fixtureApi.open('entry')).resolves.toBe('[entry] 002 1b lazy-part-marker');
    await expect(fixtureApi.open('again')).resolves.toBe('[again] 003 1b lazy-part-marker');
    expect(page.requested).toEqual(['lazy-part.js']);
    expect(fixtureApi.count()).toBe(3);
  }, 60_000);

  it('loads the lazy file again after a failed load', async () => {
    const result = await bundleIife({ input: fixture('split/entry.ts'), platform: 'tizen', split: true });
    const files = new Map<string, string>();
    const page = scriptPage(files);
    page.run(result.code);
    const fixtureApi = page.fixture<{ open(from: string): Promise<string> }>();
    await expect(fixtureApi.open('x')).rejects.toThrow('lazy-part.js did not load');
    files.set('lazy-part.js', result.lazy[0]!.code);
    await expect(fixtureApi.open('y')).resolves.toBe('[y] 002 1b lazy-part-marker');
    expect(page.requested).toEqual(['lazy-part.js', 'lazy-part.js']);
  }, 60_000);

  it('gates each lazy file, labelled as asked', async () => {
    const labelled = bundleIife({ input: fixture('split/bad-lazy.ts'), platform: 'webos', split: true, label: 'main.js (webos)', lazyLabel: (file) => `${file} (webos)` });
    await expect(labelled).rejects.toThrow(SyntaxGateError);
    await expect(labelled).rejects.toThrow(/ES2019 syntax gate failed for match-indices\.js \(webos\).*Invalid regular expression flag/);
    const plain = bundleIife({ input: fixture('split/bad-lazy.ts'), platform: 'webos', split: true, label: 'main.js (webos)' });
    await expect(plain).rejects.toThrow(/gate failed for match-indices\.js of main\.js \(webos\)/);
  }, 60_000);

  it('writes several lazy files that each need only main.js, and loads two at the same time (step 61d)', async () => {
    const result = await bundleIife({ input: fixture('split/two-files.ts'), platform: 'tizen', split: true, label: 'main.js (tizen)' });
    expect(result.lazy.map((file) => file.fileName).sort()).toEqual(['lazy-part.js', 'lazy-words.js']);
    const words = result.lazy.find((file) => file.fileName === 'lazy-words.js')!;
    const part = result.lazy.find((file) => file.fileName === 'lazy-part.js')!;
    expect(words.code.startsWith(`${DEFINE_NAME}("lazy-words",["exports"]`)).toBe(true);
    expect(result.code).not.toContain('lazy-words-marker');
    expect(part.code).not.toContain('lazy-words-marker');
    const page = scriptPage(new Map(result.lazy.map((file) => [file.fileName, file.code])), WITHOUT_CHROMIUM_68);
    page.run(result.code);
    const fixtureApi = page.fixture<{ part(from: string): Promise<string>; words(): Promise<string>; count(): number }>();
    // Both asked before either has come: a tag each, both in, one main.
    const both = Promise.all([fixtureApi.words(), fixtureApi.part('both'), fixtureApi.words()]);
    expect(page.requested).toEqual(['lazy-words.js', 'lazy-part.js']);
    await expect(both).resolves.toEqual(['مرحبا lazy-words-marker', '[both] 002 1b lazy-part-marker', 'مرحبا lazy-words-marker']);
    expect(fixtureApi.count()).toBe(2);
    expect(page.attached()).toBe(0);
  }, 60_000);

  it('refuses a shape its loader cannot load: a file shared by two lazy files', async () => {
    const build = bundleIife({ input: fixture('split/two-lazy.ts'), platform: 'webos', split: true, label: 'main.js (webos)' });
    await expect(build).rejects.toThrow(
      [
        "main.js (webos): the split build has a shape its loader can't load:",
        '  lazy-one.js imports lazy-shared.js: a lazy file may import only main.js',
        '  lazy-two.js imports lazy-shared.js: a lazy file may import only main.js',
        '  lazy-shared.js is shared by lazy files: the loader loads one file per import()',
      ].join('\n'),
    );
  }, 60_000);

  describe('a lazy file with a copy of its own (step 78w4b2a)', () => {
    const SHARED = 'tools/build/test/fixtures/split/lazy-shared.ts';
    const build = (copies: readonly LazyCopy[]) => bundleIife({ input: fixture('split/two-lazy.ts'), platform: 'webos', split: true, label: 'main.js (webos)', copies });
    const named = (file: BundleResult['lazy'][number]) => file.modules.map((id) => path.basename(id)).filter((name) => name.startsWith('lazy-shared'));

    it('builds two lazy files that import one module when one of them gets a copy: each file holds one, and each runs', async () => {
      const result = await build([{ module: SHARED, from: 'tools/build/test/fixtures/split/lazy-two.ts', as: 'lazy-shared.two.ts' }]);
      expect(result.lazy.map((file) => file.fileName).sort()).toEqual(['lazy-one.js', 'lazy-two.js']);
      const one = result.lazy.find((file) => file.fileName === 'lazy-one.js')!;
      const two = result.lazy.find((file) => file.fileName === 'lazy-two.js')!;
      expect(named(one)).toEqual(['lazy-shared.ts']);
      expect(named(two)).toEqual(['lazy-shared.two.ts']);
      expect(result.modules.some((id) => path.basename(id).startsWith('lazy-shared'))).toBe(false);
      expect(one.code).toContain('shared by');
      expect(two.code).toContain('shared by');
      const page = scriptPage(new Map(result.lazy.map((file) => [file.fileName, file.code])), WITHOUT_CHROMIUM_68);
      page.run(result.code);
      const fixtureApi = page.fixture<{ one(): Promise<string>; two(): Promise<string> }>();
      await expect(fixtureApi.one()).resolves.toBe('shared by one');
      await expect(fixtureApi.two()).resolves.toBe('shared by two');
    }, 60_000);

    it('copies nothing for other importers or other modules, and gives a folder of importers one copy: the shared file is refused again', async () => {
      await expect(build([{ module: SHARED, from: 'tools/build/test/fixtures/swap/', as: 'lazy-shared.two.ts' }])).rejects.toThrow('lazy-shared.js is shared by lazy files');
      await expect(build([{ module: 'tools/build/test/fixtures/split/shared.ts', from: 'tools/build/test/fixtures/split/lazy-two.ts', as: 'shared.two.ts' }])).rejects.toThrow('lazy-shared.js is shared by lazy files');
      // Both importers are in the folder: the copy is theirs, and shared like the module.
      await expect(build([{ module: SHARED, from: 'tools/build/test/fixtures/split/', as: 'lazy-shared.two.ts' }])).rejects.toThrow('lazy-shared.two.js is shared by lazy files');
    }, 60_000);

    it("copies core's QR encoder into licence.js's screens, data's viewers' reader with its parental.ts into startup.js (step 81c2), the backup code's helpers into onboarding.js and settings.js, the legal documents' page with the facts it quotes and the QR encoder into onboarding.js, and the day's prayer times with core's maths into settings.js (step 96a), under names that are no files on disk", () => {
      const ROOT = path.resolve(import.meta.dirname, '../../..');
      expect(LAZY_COPIES).toEqual([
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
      ]);
      const ids = LAZY_COPIES.map((copy) => path.posix.join(path.posix.dirname(copy.module), copy.as));
      for (const copy of LAZY_COPIES) {
        expect(existsSync(path.join(ROOT, copy.module))).toBe(true);
        // (An importer is on disk, or is another copy: the copy's own imports.)
        expect(existsSync(path.join(ROOT, copy.from)) || ids.indexOf(copy.from) !== -1).toBe(true);
        expect(existsSync(path.join(ROOT, path.dirname(copy.module), copy.as))).toBe(false);
      }
    });
  });

  it('checks the chunk graph: one entry, lazy files that need only it', () => {
    const chunk = (fileName: string, more: Partial<{ isEntry: boolean; isDynamicEntry: boolean; imports: string[]; dynamicImports: string[] }> = {}) => ({
      fileName,
      isEntry: false,
      isDynamicEntry: true,
      imports: [] as string[],
      dynamicImports: [] as string[],
      ...more,
    });
    const main = chunk('main.js', { isEntry: true, isDynamicEntry: false, dynamicImports: ['settings.js'] });
    expect(checkChunks([main, chunk('settings.js', { imports: ['main.js'] })])).toEqual([]);
    expect(checkChunks([main])).toEqual([]);
    expect(checkChunks([chunk('settings.js')])).toEqual(['a split build has one entry, not 0']);
    expect(checkChunks([main, { ...main, fileName: 'other.js' }])).toEqual(['a split build has one entry, not 2']);
    expect(checkChunks([{ ...main, imports: ['vendor.js'] }, chunk('vendor.js', { isDynamicEntry: false })])).toEqual([
      'main.js imports vendor.js: the loader loads nothing at the start',
      'vendor.js is shared by lazy files: the loader loads one file per import()',
    ]);
    expect(checkChunks([main, chunk('settings.js', { imports: ['main.js', 'shared.js'] })])).toEqual(['settings.js imports shared.js: a lazy file may import only main.js']);
    expect(checkChunks([main, chunk('settings.js', { dynamicImports: ['help.js'] })])).toEqual(['settings.js loads help.js: only main.js may load a lazy file']);
  });

  it('keeps an unsplit build one IIFE with its import() inlined', async () => {
    const result = await bundleIife({ input: fixture('split/entry.ts'), platform: 'webos' });
    expect(result.lazy).toEqual([]);
    expect(result.code).toContain('lazy-part-marker');
    expect(result.code).not.toContain(DEFINE_NAME);
    const context = vm.createContext({});
    vm.runInContext(result.code, context);
    const fixtureApi = vm.runInContext('globalThis.fixture', context) as { open(from: string): Promise<string> };
    await expect(fixtureApi.open('one')).resolves.toBe('[one] 002 1b lazy-part-marker');
  }, 60_000);
});
