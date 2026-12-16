import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { parse } from 'acorn';
import { describe, expect, it } from 'vitest';
import { ENGINES } from './engines';
import type { Variant } from './variants';
import {
  APP_SCREENS,
  APP_VARIANT,
  BACKUP_SEEDS,
  CSS_SEEDS,
  DEV_SCREENS,
  DEV_SCREENS_RULE,
  DEV_VARIANT,
  NO_POLYFILLS_VARIANT,
  PAIR_SEEDS,
  POLICY_SEEDS,
  SEEDS,
  STORE_SCREENS,
  SYNTAX_SEED_SCREENS,
  WALK_SEEDS,
  assertDevScreens,
  dropGuideCellX,
  mustPass,
  removeDeclarations,
  removeRules,
  screenPlatforms,
  seedBundle,
  seedCss,
  seedPolicy,
  stageApp,
  stageCssSeed,
  stageDev,
  stagePolicySeed,
  stageSeed,
  variantDist,
} from './variants';

const parses = (code: string, ecmaVersion: 5 | 2016 | 2017 | 2018 | 2019 | 2020): boolean => {
  try {
    parse(code, { ecmaVersion, sourceType: 'script' });
    return true;
  } catch {
    return false;
  }
};

/** The shape of the built app.css: comments, mirrored rules, an at-rule with nested blocks. */
const APP_CSS = `/* tokens */
:root {
  --row-height: 88px;
}

/* A theme (step 82a1), as the build writes it. */
html[data-theme='light']:not([data-player='on']) {
  --color-bg: #e9edf2;
}

html[data-theme=contrast]:not([data-player=on]) .z-chip.is-focused {
  outline: 4px solid #ffd400;
}

@font-face {
  font-family: 'Lablo Sans';
  src: url("assets/lablo-latin-400.woff2") format('woff2');
}

@keyframes z-spin {
  to {
    transform: rotate(360deg);
  }
}

/*
 * ListRow: a channel row (.z-row), var(--row-height) tall.
 */
.z-row {
  display: flex;
  height: var(--row-height);
}

.z-row__head,
.z-row__now {
  display: flex;
}

[dir="ltr"] .z-row__badges > * + * {
  margin-left: 8px;
}

[dir="rtl"] .z-row__badges > * + * {
  margin-right: 8px;
}

.z-row.is-focused {
  border-color: var(--color-focus);
}

.z-rowset {
  color: red;
}

/* The live screen (live.css). */
.live {
  display: flex;
  padding: var(--safe-y) var(--safe-x);
}

[dir="ltr"] .live__rail {
  margin-right: 32px;
}

[dir="rtl"] .live__rail {
  margin-left: 32px;
}

.live__rail .z-vlist__item > .z-chip {
  justify-content: flex-start;
}

.lively {
  color: blue;
}

.gallery {
  display: flex;
  width: var(--screen-width);
  padding: var(--safe-y) var(--safe-x);
  overflow: hidden;
}

.gallery.is-loading {
  padding: 0;
}

/* The grid guide's cells (GuideGrid.css), placed by a custom property. */
.z-guide__cell {
  position: absolute;
  width: var(--w);
}

[dir="ltr"] .z-guide__cell {
  left: var(--x);
}

[dir="rtl"] .z-guide__cell {
  right: var(--x);
}

[dir="ltr"] .z-guide__slot {
  left: var(--x);
}

[dir="rtl"] .z-guide__slot {
  right: var(--x);
}
`;

/** A fake build; `devScreens`: its test copy, whose app.css has the developer screens' rules (step 35b). */
function fakeDist(devScreens = false): string {
  const dist = mkdtempSync(path.join(tmpdir(), 'lablo-engines-'));
  for (const platform of ['tizen', 'webos']) {
    mkdirSync(path.join(dist, platform));
    writeFileSync(path.join(dist, platform, 'index.html'), '<!DOCTYPE html>');
    writeFileSync(path.join(dist, platform, 'main.js'), `!function(){window.app="${platform}"}();`);
    writeFileSync(path.join(dist, platform, 'app.css'), devScreens ? `${APP_CSS}\n.hello {\n  display: flex;\n}\n` : APP_CSS);
  }
  return dist;
}

describe('seeded variants', () => {
  it.each(SEEDS)('$id uses exactly ES$ecmaVersion syntax, which an engine older than its minChrome refuses', (seed) => {
    expect(parses(seed.code, seed.ecmaVersion)).toBe(true);
    expect(parses(seed.code, (seed.ecmaVersion - 1) as 2019)).toBe(false);
    expect(parses(seed.code, 2016)).toBe(false);
  });

  it('seeds the first edition past the build gate, ES2020 (the gate is ES2019 since step 61a)', () => {
    expect(SEEDS.map((seed) => seed.ecmaVersion)).toContain(2020);
    // An ES2018 or ES2019 seed would pass on Chromium 68: step 61b dropped the ES2018 one.
    for (const seed of SEEDS) expect(seed.ecmaVersion).toBeGreaterThan(2019);
  });

  it('has every seeded variant fail on at least one engine the harness runs, or it proves nothing (step 61b)', () => {
    const seeded: readonly Variant[] = [...SEEDS, ...CSS_SEEDS, ...POLICY_SEEDS, ...WALK_SEEDS, ...PAIR_SEEDS, ...BACKUP_SEEDS, NO_POLYFILLS_VARIANT];
    const passingEverywhere = seeded.filter((variant) => ENGINES.every((engine) => mustPass(variant, engine.major))).map((variant) => variant.id);
    expect(passingEverywhere).toEqual([]);
    // The ES2018 seed (minChrome 60) was such a case: it passes on 68, the only engine left.
    const es2018: Variant = { id: 'seed-es2018-object-spread', description: '', minChrome: 60, screens: SYNTAX_SEED_SCREENS };
    expect(ENGINES.every((engine) => mustPass(es2018, engine.major))).toBe(true);
    // The real builds pass on every engine.
    for (const variant of [APP_VARIANT, DEV_VARIANT]) expect(ENGINES.every((engine) => mustPass(variant, engine.major))).toBe(true);
  });

  it('prepends the seed to the bundle', () => {
    expect(seedBundle('main();', SEEDS[0]!)).toBe(`${SEEDS[0]!.code}\nmain();`);
  });

  it('expects failures exactly below each variant\'s minimum engine', () => {
    expect(mustPass(APP_VARIANT, 68)).toBe(true);
    const chaining = SEEDS.find((seed) => seed.id === 'seed-es2020-optional-chaining')!;
    expect([68, 79, 80].map((major) => mustPass(chaining, major))).toEqual([false, false, true]);
    expect([68, 70, 71].map((major) => mustPass(NO_POLYFILLS_VARIANT, major))).toEqual([false, false, true]);
  });

  it('stages the real builds and the seeded copies side by side', () => {
    const dist = fakeDist();
    const root = mkdtempSync(path.join(tmpdir(), 'lablo-variants-'));
    stageApp(dist, root);
    const seed = SEEDS[0]!;
    stageSeed(dist, root, seed);
    for (const platform of ['tizen', 'webos']) {
      const original = readFileSync(path.join(dist, platform, 'main.js'), 'utf8');
      expect(readFileSync(path.join(root, 'app', platform, 'main.js'), 'utf8')).toBe(original);
      expect(readFileSync(path.join(root, seed.id, platform, 'main.js'), 'utf8')).toBe(`${seed.code}\n${original}`);
      expect(readFileSync(path.join(root, seed.id, platform, 'index.html'), 'utf8')).toBe('<!DOCTYPE html>');
    }
    // The real build is never modified.
    expect(readFileSync(path.join(dist, 'webos', 'main.js'), 'utf8')).toBe('!function(){window.app="webos"}();');
  });

  it('asks for pnpm build:tv when there is nothing to test', () => {
    const empty = mkdtempSync(path.join(tmpdir(), 'lablo-empty-'));
    expect(() => stageApp(empty, path.join(empty, 'out'))).toThrow(/run pnpm build:tv first/);
    expect(() => stageDev(empty, path.join(empty, 'out'))).toThrow(/run pnpm build:tv first/);
  });

  it('stages the test copy (step 35b) beside the store build, each from its own folder', () => {
    const dist = fakeDist();
    const dev = fakeDist(true);
    writeFileSync(path.join(dev, 'tizen', 'main.js'), 'window.dev=1;');
    const root = mkdtempSync(path.join(tmpdir(), 'lablo-variants-'));
    expect(stageApp(dist, root)).toBe(APP_VARIANT);
    expect(stageDev(dev, root)).toBe(DEV_VARIANT);
    expect(readFileSync(path.join(root, 'app', 'tizen', 'main.js'), 'utf8')).toBe('!function(){window.app="tizen"}();');
    expect(readFileSync(path.join(root, 'dev', 'tizen', 'main.js'), 'utf8')).toBe('window.dev=1;');
    expect(readFileSync(path.join(root, 'dev', 'webos', 'main.js'), 'utf8')).toBe('!function(){window.app="webos"}();');
  });

  it("refuses a store build with the developer screens, and a test copy without them (by app.css's rule)", () => {
    const root = mkdtempSync(path.join(tmpdir(), 'lablo-variants-'));
    expect(() => stageApp(fakeDist(true), root)).toThrow(/app\.css has the developer screens: a store build must not/);
    expect(() => stageDev(fakeDist(), root)).toThrow(/app\.css has no developer screens \(run pnpm build:tv: its test copy is dist\/tv-dev\)/);
    // One platform's is enough to refuse.
    const mixed = fakeDist(true);
    writeFileSync(path.join(mixed, 'webos', 'app.css'), APP_CSS);
    expect(() => assertDevScreens(mixed, true)).toThrow(/webos.app\.css has no developer screens/);
    expect(() => assertDevScreens(mixed, false)).toThrow(/tizen.app\.css has the developer screens/);
  });

  it("knows the developer screens by a rule of their own stylesheet", () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../../../apps/tv/src/dev/dev-screens.css'), 'utf8');
    expect(css).toContain(DEV_SCREENS_RULE);
    expect(APP_CSS).not.toContain(DEV_SCREENS_RULE);
  });
});

describe('the screens each variant runs', () => {
  it('runs the store build on what a TV opens, and the test copy on the developer screens (step 35b)', () => {
    expect(APP_SCREENS).toEqual(['hello', 'gallery', 'onboarding', 'pairing', 'backup', 'code']);
    expect(DEV_SCREENS).toEqual(['hello', 'gallery']);
    expect(STORE_SCREENS).toEqual(['onboarding', 'pairing', 'backup', 'code']);
    expect(APP_VARIANT.screens).toEqual(STORE_SCREENS);
    expect(DEV_VARIANT.screens).toEqual(DEV_SCREENS);
    expect([APP_VARIANT.id, DEV_VARIANT.id]).toEqual(['app', 'dev']);
    expect([0, 68, 140].map((major) => mustPass(DEV_VARIANT, major))).toEqual([true, true, true]);
  });

  it('stages each variant from the build its screens are on, and refuses one on both kinds', () => {
    expect(variantDist(APP_VARIANT, 'tv', 'tv-dev')).toBe('tv');
    expect(variantDist(DEV_VARIANT, 'tv', 'tv-dev')).toBe('tv-dev');
    expect(variantDist(NO_POLYFILLS_VARIANT, 'tv', 'tv-dev')).toBe('tv-dev');
    for (const seed of SEEDS) expect(variantDist(seed, 'tv', 'tv-dev')).toBe('tv-dev');
    expect(CSS_SEEDS.map((seed) => variantDist(seed, 'tv', 'tv-dev'))).toEqual(['tv-dev', 'tv-dev', 'tv', 'tv', 'tv']);
    for (const seed of [...WALK_SEEDS, ...PAIR_SEEDS, ...BACKUP_SEEDS]) expect(variantDist(seed, 'tv', 'tv-dev')).toBe('tv');
    expect(() => variantDist({ id: 'mixed', screens: ['hello', 'onboarding'] }, 'tv', 'tv-dev')).toThrow(/mixed: runs developer screens and the store build's screens together/);
  });

  it('runs each screen on both TV builds, but the wipe only on the simulated webOS and the code walk only on Tizen', () => {
    for (const screen of ['hello', 'gallery', 'onboarding', 'pairing'] as const) expect(screenPlatforms(screen)).toEqual(['tizen', 'webos']);
    expect(screenPlatforms('backup')).toEqual(['webos']);
    expect(screenPlatforms('code')).toEqual(['tizen']);
  });

  it('runs the syntax seeds on the two developer screens: a parse error fails whatever opens', () => {
    expect(SYNTAX_SEED_SCREENS).toEqual(['hello', 'gallery']);
    for (const seed of SEEDS) expect(seed.screens).toEqual(SYNTAX_SEED_SCREENS);
  });

  it('runs the no-polyfills build on the hello screen only: the gallery needs no polyfill', () => {
    expect(NO_POLYFILLS_VARIANT.screens).toEqual(['hello']);
  });

  it("runs the component CSS seeds on the gallery, and live.css's and the grid guide's on the walk to them, and they must fail on every engine", () => {
    expect(CSS_SEEDS.map((seed) => [seed.id, seed.screens])).toEqual([
      ['seed-css-no-list-row', ['gallery']],
      ['seed-css-no-safe-area', ['gallery']],
      ['seed-css-no-live', ['onboarding']],
      ['seed-css-no-guide-x', ['onboarding']],
      ['seed-css-no-themes', ['onboarding']],
    ]);
    for (const seed of CSS_SEEDS) {
      expect([53, 56, 68, 140].map((major) => mustPass(seed, major))).toEqual([false, false, false, false]);
    }
  });
});

describe('the walk seeds', () => {
  it('break onboarding or the live screen it ends on, and must fail on every engine', () => {
    expect(WALK_SEEDS.map((seed) => seed.id)).toEqual(['seed-walk-no-input-focus', 'seed-walk-forgets-profile', 'seed-live-no-back-key', 'seed-focus-engine-stuck']);
    for (const seed of WALK_SEEDS) {
      expect(seed.screens).toEqual(['onboarding']);
      expect([53, 56, 68, 140].map((major) => mustPass(seed, major))).toEqual([false, false, false, false]);
    }
  });

  it.each(WALK_SEEDS)('$id is plain ES5, so only the walk can fail it, not the parser', (seed) => {
    expect(parses(seed.code, 5)).toBe(true);
  });

  it('turn off DOM focus, and delete the app database at every start', () => {
    const [noFocus, forgets] = WALK_SEEDS;
    expect(noFocus!.code).toBe('HTMLElement.prototype.focus = function () {};');
    expect(forgets!.code).toBe("indexedDB.deleteDatabase('lablo');");
  });

  it("keep the TVs' Back keys (Tizen 10009, webOS 461) from the app, and every other key reaches it", () => {
    const seed = WALK_SEEDS.find((s) => s.id === 'seed-live-no-back-key')!;
    const listeners: Array<{ type: string; listener: (event: unknown) => void; capture: unknown }> = [];
    const window = { addEventListener: (type: string, listener: (event: unknown) => void, capture: unknown) => listeners.push({ type, listener, capture }) };
    runInNewContext(seed.code, { window });
    expect(listeners.map((l) => [l.type, l.capture])).toEqual([['keydown', true]]);
    const stopped = (keyCode: number): boolean => {
      let stop = false;
      listeners[0]!.listener({ keyCode, stopImmediatePropagation: () => (stop = true) });
      return stop;
    };
    expect([10009, 461, 13, 37, 8, 428, 34].map(stopped)).toEqual([true, true, false, false, false, false, false]);
  });

  it("keep window.__LABLO_TEST__ on the first focus it saw, whatever the focus engine does next", () => {
    const seed = WALK_SEEDS.find((s) => s.id === 'seed-focus-engine-stuck')!;
    const window: { __LABLO_TEST__?: { focusPath(): string | null } } = {};
    runInNewContext(seed.code, { window, Object });
    let path: string | null = null;
    // The app installs its hook as main.tsx does, and its focus then moves.
    window.__LABLO_TEST__ = { focusPath: () => path };
    expect(window.__LABLO_TEST__.focusPath()).toBeNull();
    path = 'language/languages/0';
    expect(window.__LABLO_TEST__.focusPath()).toBe('language/languages/0');
    path = 'disclaimer/actions/0';
    expect(window.__LABLO_TEST__.focusPath()).toBe('language/languages/0');
  });

  it("keeps the app's configIdle and backupIdle, so the walk still waits for their workers before leaving (steps 30c1, 32c2)", () => {
    const seed = WALK_SEEDS.find((s) => s.id === 'seed-focus-engine-stuck')!;
    const window: { __LABLO_TEST__?: { focusPath(): string | null; configIdle(): boolean; backupIdle(): boolean } } = {};
    runInNewContext(seed.code, { window, Object });
    let idle = false;
    let backup = false;
    window.__LABLO_TEST__ = { focusPath: () => null, configIdle: () => idle, backupIdle: () => backup };
    expect(window.__LABLO_TEST__.configIdle()).toBe(false);
    idle = true;
    expect(window.__LABLO_TEST__.configIdle()).toBe(true);
    expect(window.__LABLO_TEST__.backupIdle()).toBe(false);
    backup = true;
    expect(window.__LABLO_TEST__.backupIdle()).toBe(true);
  });

  it('are staged like the syntax seeds: prepended to a copy of main.js', () => {
    const dist = fakeDist();
    const root = mkdtempSync(path.join(tmpdir(), 'lablo-variants-'));
    for (const seed of WALK_SEEDS) {
      stageSeed(dist, root, seed);
      expect(readFileSync(path.join(root, seed.id, 'tizen', 'main.js'), 'utf8')).toBe(`${seed.code}\n!function(){window.app="tizen"}();`);
    }
  });
});

describe('the pairing seed (step 31c2b)', () => {
  it('flips the QR code on the pairing screen only, and must fail on every engine', () => {
    expect(PAIR_SEEDS.map((seed) => seed.id)).toEqual(['seed-pair-qr-mirrored']);
    const [seed] = PAIR_SEEDS;
    expect(seed!.screens).toEqual(['pairing']);
    expect([53, 56, 68, 140].map((major) => mustPass(seed!, major))).toEqual([false, false, false, false]);
  });

  it('mirrors the QR code by a rule at the end of app.css, so it wins, and no script that the content policy would refuse (step 99a)', () => {
    const css = '.pair__qr {\n  width: 400px;\n}\n\n.pair__code {\n  color: #fff;\n}\n';
    expect(seedCss(css, PAIR_SEEDS[0]!)).toBe(`${css}\n.pair__qr { transform: scaleX(-1); }\n`);
  });

  it('fails the staging when no rule draws the QR code any more (a renamed class)', () => {
    for (const css of ['.pair__code { color: #fff; }', '.pair__qr-box { width: 400px; }']) expect(() => seedCss(css, PAIR_SEEDS[0]!)).toThrow(/seed-pair-qr-mirrored: nothing to take out of app.css, or to override/);
  });
});

describe('the wipe seed (step 32d1)', () => {
  it('runs on the wipe walk only, and must fail on every engine', () => {
    expect(BACKUP_SEEDS.map((seed) => seed.id)).toEqual(['seed-backup-luna-refused']);
    const [seed] = BACKUP_SEEDS;
    expect(seed!.screens).toEqual(['backup']);
    expect([53, 56, 68, 140].map((major) => mustPass(seed!, major))).toEqual([false, false, false, false]);
    expect(parses(seed!.code, 5)).toBe(true);
  });

  it('wraps the bridge so that every call is refused, a task later', () => {
    const tasks: Array<() => void> = [];
    function Sim(this: { onservicecallback: unknown }) {
      this.onservicecallback = null;
    }
    // (The realm's global object; not named `window`, which lint keeps for the platform adapters.)
    const page: Record<string, unknown> = { PalmServiceBridge: Sim };
    runInNewContext(BACKUP_SEEDS[0]!.code, { window: page, setTimeout: (run: () => void) => tasks.push(run) });
    const Bridge = page['PalmServiceBridge'] as new () => { onservicecallback: ((message: string) => void) | null; call(uri: string, params: string): void; cancel(): void };
    expect(Bridge).not.toBe(Sim);
    const answers: string[] = [];
    const bridge = new Bridge();
    bridge.onservicecallback = (message) => answers.push(message);
    bridge.call('luna://com.webos.service.sm/deviceid/getIDs', '{"idType":["LGUDID"]}');
    expect(answers).toEqual([]);
    tasks.shift()!();
    expect(answers.map((a) => JSON.parse(a) as unknown)).toEqual([{ returnValue: false, errorCode: -1, errorText: 'Denied method call' }]);
    const cancelled = new Bridge();
    cancelled.onservicecallback = (message) => answers.push(message);
    cancelled.call('luna://x', '{}');
    cancelled.cancel();
    tasks.shift()!();
    expect(answers).toHaveLength(1);
  });

  it('leaves a page without a bridge alone (the Tizen copy it is staged into too)', () => {
    const window: Record<string, unknown> = {};
    runInNewContext(BACKUP_SEEDS[0]!.code, { window, setTimeout });
    expect(window).toEqual({});
  });
});

describe('the content policy seed (step 99a)', () => {
  const page = (policy: string): string => `<head>\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${policy}; base-uri 'none'">\n</head>`;
  const TIZEN = page("media-src http: https:; object-src 'self' file:");
  const WEBOS = page("media-src http: https: rtsp:; object-src 'none'");
  const [tooTight] = POLICY_SEEDS as readonly [(typeof POLICY_SEEDS)[number]];

  it('runs on the hello screen, whose run loads what only a TV player does, and must fail on every engine', () => {
    expect(POLICY_SEEDS.map((seed) => [seed.id, seed.screens])).toEqual([['seed-policy-too-tight', ['hello']]]);
    expect([53, 56, 68, 140].map((major) => mustPass(tooTight, major))).toEqual([false, false, false, false]);
  });

  it("takes AVPlay's picture out of the Samsung's policy and rtsp out of the LG's, and nothing else", () => {
    expect(seedPolicy(TIZEN, tooTight, 'tizen')).toBe(page("media-src http: https:; object-src 'none'"));
    expect(seedPolicy(WEBOS, tooTight, 'webos')).toBe(page("media-src http: https:; object-src 'none'"));
  });

  it('fails the staging when the page has no such policy any more', () => {
    for (const platform of ['tizen', 'webos'] as const) {
      expect(() => seedPolicy('<!DOCTYPE html>', tooTight, platform)).toThrow(/seed-policy-too-tight: nothing to tighten/);
      // Outside the policy it is another thing that happens to read the same.
      expect(() => seedPolicy("<p>object-src 'self' file:; media-src http: https: rtsp:</p>", tooTight, platform)).toThrow(/nothing to tighten/);
    }
  });

  it('stages copies of both pages and leaves the build alone', () => {
    const dist = fakeDist(true);
    writeFileSync(path.join(dist, 'tizen', 'index.html'), TIZEN);
    writeFileSync(path.join(dist, 'webos', 'index.html'), WEBOS);
    const root = mkdtempSync(path.join(tmpdir(), 'lablo-policy-'));
    expect(stagePolicySeed(dist, root, tooTight)).toBe(tooTight);
    for (const platform of ['tizen', 'webos'] as const) {
      const original = platform === 'tizen' ? TIZEN : WEBOS;
      expect(readFileSync(path.join(root, tooTight.id, platform, 'index.html'), 'utf8')).toBe(seedPolicy(original, tooTight, platform));
      expect(readFileSync(path.join(root, tooTight.id, platform, 'main.js'), 'utf8')).toBe(`!function(){window.app="${platform}"}();`);
      expect(readFileSync(path.join(dist, platform, 'index.html'), 'utf8')).toBe(original);
    }
  });
});

describe('the CSS seeds', () => {
  const [noListRow, noSafeArea, noLive, noGuideX, noThemes] = CSS_SEEDS as readonly [
    (typeof CSS_SEEDS)[number],
    (typeof CSS_SEEDS)[number],
    (typeof CSS_SEEDS)[number],
    (typeof CSS_SEEDS)[number],
    (typeof CSS_SEEDS)[number],
  ];

  it("seed-css-no-themes takes out every theme's rules, quoted or not, and nothing else (step 82f)", () => {
    const css = seedCss(APP_CSS, noThemes);
    expect(noThemes.edit(APP_CSS).removed).toBe(2);
    expect(css).not.toContain('data-theme');
    expect(css).toContain(':root {\n  --row-height: 88px;\n}');
    expect(css).toContain('.z-row.is-focused {\n  border-color: var(--color-focus);\n}');
  });

  it('removeRules takes out whole rules and keeps at-rules and the other rules', () => {
    const result = removeRules(APP_CSS, (selector) => selector.startsWith('.gallery'));
    expect(result.removed).toBe(2);
    expect(result.css).not.toContain('.gallery');
    expect(result.css).toContain('@keyframes z-spin {\n  to {\n    transform: rotate(360deg);\n  }\n}');
    expect(result.css).toContain('.z-row {\n  display: flex;\n  height: var(--row-height);\n}');
    // The comments go first, so a comment naming a class is never taken for a selector.
    expect(result.css).not.toContain('/*');
    // At-rules are never style rules: even a predicate that drops everything keeps them.
    const bare = removeRules(APP_CSS, () => true);
    expect(bare.css).toContain("@font-face {\n  font-family: 'Lablo Sans';");
    expect(bare.css).toContain('@keyframes z-spin {');
    expect(bare.css).not.toContain('.z-row');
  });

  it('removeDeclarations takes out only the matching declarations of the named rule', () => {
    const result = removeDeclarations(APP_CSS, '.gallery', (d) => d.startsWith('padding'));
    expect(result.removed).toBe(1);
    expect(result.css).toContain('.gallery {\n  display: flex;\n  width: var(--screen-width);\n  overflow: hidden;\n}');
    expect(result.css).toContain('.gallery.is-loading {\n  padding: 0;\n}');
    expect(removeDeclarations(APP_CSS, '.gallery', (d) => d.startsWith('margin')).removed).toBe(0);
  });

  it('seed-css-no-list-row takes out every ListRow rule in both directions, and nothing else', () => {
    const css = seedCss(APP_CSS, noListRow);
    expect(css).not.toMatch(/\.z-row(__|[^\w-])/);
    expect(css).toContain('.z-rowset {\n  color: red;\n}');
    expect(css).toContain('padding: var(--safe-y) var(--safe-x);');
    expect(noListRow.edit(APP_CSS).removed).toBe(5);
  });

  it('seed-css-no-safe-area takes out the gallery padding only', () => {
    const css = seedCss(APP_CSS, noSafeArea);
    expect(css).not.toMatch(/\.gallery \{[^}]*padding/);
    expect(css).toContain('height: var(--row-height);');
  });

  it('seed-css-no-live takes out every live.css rule in both directions, and nothing else', () => {
    const css = seedCss(APP_CSS, noLive);
    expect(css).not.toMatch(/\.live(__|[^\w-])/);
    expect(css).toContain('.lively {\n  color: blue;\n}');
    expect(css).toContain('.gallery {\n  display: flex;');
    expect(css).toContain('.z-row {\n  display: flex;');
    expect(noLive.edit(APP_CSS).removed).toBe(4);
  });

  it("seed-css-no-guide-x takes out the cells' left: var(--x) and its mirror, and nothing else", () => {
    const css = seedCss(APP_CSS, noGuideX);
    expect(noGuideX.edit(APP_CSS).removed).toBe(2);
    expect(css).not.toMatch(/\.z-guide__cell \{[^}]*(left|right):/);
    // The rest of the cell's rule, and the slot labels' positions, stay.
    expect(css).toContain('.z-guide__cell {\n  position: absolute;\n  width: var(--w);\n}');
    expect(css).toContain('[dir="ltr"] .z-guide__slot {\n  left: var(--x);\n}');
    expect(css).toContain('[dir="rtl"] .z-guide__slot {\n  right: var(--x);\n}');
    expect(css).toContain('.gallery {\n  display: flex;');
  });

  it('seed-css-no-guide-x takes out nothing unless both directions are there: neither language may pass untested', () => {
    const ltrOnly = APP_CSS.replace('[dir="rtl"] .z-guide__cell {\n  right: var(--x);\n}', '');
    const rtlOnly = APP_CSS.replace('[dir="ltr"] .z-guide__cell {\n  left: var(--x);\n}', '');
    for (const css of [ltrOnly, rtlOnly]) {
      expect(css).not.toBe(APP_CSS);
      expect(dropGuideCellX(css)).toEqual({ css, removed: 0 });
      expect(() => seedCss(css, noGuideX)).toThrow(/seed-css-no-guide-x: nothing to take out/);
    }
  });

  it('fails the staging when a seed finds nothing to take out (a renamed class)', () => {
    const renamed = APP_CSS.replace(/z-row/g, 'z-line').replace(/\.gallery \{/g, '.showcase {').replace(/\.live/g, '.watch').replace(/z-guide__cell/g, 'z-epg__cell').replace(/data-theme/g, 'data-palette');
    for (const seed of CSS_SEEDS) expect(() => seedCss(renamed, seed)).toThrow(new RegExp(`${seed.id}: nothing to take out`));
  });

  it('stages seeded copies of app.css and leaves the build alone', () => {
    const dist = fakeDist();
    const root = mkdtempSync(path.join(tmpdir(), 'lablo-css-'));
    for (const seed of CSS_SEEDS) {
      expect(stageCssSeed(dist, root, seed)).toBe(seed);
      for (const platform of ['tizen', 'webos']) {
        expect(readFileSync(path.join(root, seed.id, platform, 'app.css'), 'utf8')).toBe(seedCss(APP_CSS, seed));
        expect(readFileSync(path.join(root, seed.id, platform, 'main.js'), 'utf8')).toBe(`!function(){window.app="${platform}"}();`);
      }
    }
    expect(readFileSync(path.join(dist, 'tizen', 'app.css'), 'utf8')).toBe(APP_CSS);
  });
});
