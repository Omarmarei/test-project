# ADR-003: Chromium 53 IIFE build + acorn ES2016 syntax gate

- **Status:** Accepted (amended; since 2026-11-28 the target is Chromium 68, below)
- **Date:** 2026-11-01
- **Source:** docs/PLAN.md §3 "TV models to support", docs/architecture.md §4

## Context
TV web engines are never upgraded after the set ships. The minimum supported models are from 2018: Samsung Tizen 4.0 (Chromium 56) and LG webOS 4.x (Chromium 53). Chromium 53 lacks async functions, object spread, optional chaining and many newer APIs. A single modern construct that slips into the bundle gives a blank screen on those TVs, and we have few real devices to catch it.

## Decision
- **Production TV build** (`tools/build/build-tv.ts`): Rollup producing classic-script **IIFE** bundles, Babel `preset-env` with `targets: {chrome: '53'}`, core-js 3 with `useBuiltIns: 'usage'`. Workers are built the same way and inlined as Blob URLs. PostCSS runs `postcss-preset-env` (chrome 53) and `postcss-rtlcss`.
  - **Amended 2026-11-03 (RELAY step 11a): no `postcss-preset-env`; a CSS gate instead.** It brought 96 packages, about 25 of them released five days earlier (new dependencies must be two weeks old), to polyfill CSS the Chromium 53 cheat sheet already forbids. The build runs `postcss-rtlcss` (`combined` mode, from the shared `tv-css.config.ts`, which the Vite dev loop uses too) and then a **Chromium 53 CSS gate** on the output (`tools/build/src/css-gate.ts`): Grid, flex `gap`, sticky, logical properties, `inset`, `aspect-ratio`, unprefixed `user-select`/`clip-path`/`mask`, `clamp()`/`min()`/`max()`, `#rgba` hex, space-separated colours, new viewport units, `:is()`/`:where()`/`:has()`/`:focus-visible`/`:focus-within`, nesting, `@layer`/`@container`/`@property` and media range syntax fail the build with the file and line, as the ES2016 gate does for scripts.
  - **Amended 2026-11-21 (Omar, RELAY step 35e, [ADR-014](ADR-014-settings-loaded-on-first-open.md)):** the app and its test copy are no longer one IIFE: main.js (an ES5 AMD loader of our own at its top, then the app) and settings.js, which main.js loads the first time Settings opens. The lab, the vectors page and the workers stay one IIFE each.
- **Syntax gate:** every output bundle (workers and main) is parsed with acorn at `ecmaVersion: 2016`. Any newer syntax fails the build and CI. Since step 35e, settings.js too.
- **Bundle budgets:** main JS ≤ 500 KB minified, each worker ≤ 150 KB.
  - **Amended 2026-11-03 (Omar, RELAY.md "Main bundle budget"):** the main budget counts the main thread's own code only, that is main.js minus the worker strings inlined into it. Each inlined worker counts against its own 150 KB budget. A worker string is only parsed as code when its worker starts, and with four data workers inlined the old count left the UI about 30 KB.
  - **Amended 2026-11-21 (RELAY step 35e):** settings.js, the file main.js loads later, has a budget of its own: 150 KB of its own code ([ADR-014](ADR-014-settings-loaded-on-first-open.md)).
  - **Amended 2026-12-06 (Omar, RELAY step 81g4):** the sync worker alone has 160 KB (`WORKER_BUDGETS` in `tools/build/src/budgets.ts`); every other worker keeps 150 KB. It carries the merge, every sync section and the viewers' projection, and stood at 149.7 KB before the `viewers` section.
- **Amended 2026-11-28 (Omar's decision 6 of phase 2, RELAY steps 61a–61c, docs/PLAN-2.md): the target is Chromium 68.** ADR-012 (LG) and ADR-015 (Samsung) made the 2020 sets the oldest supported TVs: LG webOS 5 runs Chromium 68 and Samsung Tizen 5.5 runs 69.
  - Babel `preset-env` and core-js target `{chrome: '68'}` (`TV_TARGETS`, `tools/build/src/bundle.ts`). Babel no longer transforms async functions, object rest/spread or the ES2018/2019 regex and catch syntax; core-js dropped 39 polyfills.
  - **The syntax gate is ES2019** (`GATE_ECMA_VERSION`): Chromium 68 runs both ES2019 syntax additions. ES2020 and newer is refused.
  - **The CSS gate is Chromium 68's** (`css-gate.ts`): grid, `flow-root`, `position: sticky`, `:focus-within`, `::placeholder`, `:any-link`, `#rgba` hex, space-separated colours and unprefixed `user-select`/`clip-path` pass; flex `gap`, logical properties, `inset`, `display: contents`, unprefixed `mask`/`appearance`, `env()`, `image-set`, `clamp()`/`min()`/`max()` and newer stay refused.
  - **The old-engine harness runs the Chromium 68 snapshot alone** (step 61b): 53 and 56 fail a 68-targeted build by design. Its self-test seeds ES2020 syntax (the ES2018 seed passed on 68 and was dropped), a build without polyfills, and the CSS, walk, pairing, backup, lab and vectors breakages.
  - **`eslint-plugin-compat` never shipped:** the repo has no such plugin. What 68 lacks is caught by core-js's usage polyfills, the gates and the harness, and listed in CLAUDE.md's Chromium 68 cheat sheet, each line probed on the snapshot (step 61c).
  - The file keeps its name (`ADR-003-chrome53-…`): other documents link to it.
- **Desktop development** uses Vite with the browser platform adapter. It is not the shipping build.
- `eslint-plugin-compat` with browserslist `chrome 53` flags APIs that need a polyfill (planned; never shipped, see the 2026-11-28 amendment). The cheat sheet and polyfill rules live in CLAUDE.md.
- An old-engine harness (RELAY step 2b, `pnpm verify:engines`, [runbook](../runbooks/old-engines.md)) runs the built bundle in Chromium 53/56/68 snapshots, because Playwright cannot attach to those engines and test TVs are scarce. It runs the snapshots headed under Xvfb in a Debian 9 container, drives them over raw CDP, and proves with a self-test that it catches seeded ES2018/ES2020 syntax and a build without polyfills.

## Consequences
- Source can use modern syntax; the transpiler and the gate guarantee the output.
- API gaps that Babel cannot fix (at Chromium 53: `AbortController`, `ResizeObserver`, `Intl.PluralRules`, `DecompressionStream`; at 68: `DecompressionStream`, `structuredClone`, `Blob.text()`, async iteration of streams) must be avoided or polyfilled explicitly.
- `pnpm verify` grows to include both TV builds, the gate and the budgets once step 2 lands.
