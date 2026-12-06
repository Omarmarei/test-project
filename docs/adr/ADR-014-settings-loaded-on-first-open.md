# ADR-014: Settings load on first open: a split TV build with an AMD loader of our own

- **Status:** Accepted
- **Date:** 2026-11-21
- **Source:** RELAY.md step 35e (Omar's option 1 of 2026-11-21, asked in leg 125 as step 36's size question), [ADR-003](ADR-003-chrome53-iife-syntax-gate.md)
- **Amended:** 2026-11-28 (RELAY step 61d): a second lazy file, `ar.js` (below, "Several lazy files"). 2026-12-06 (RELAY step 81c1): `startup.js`, the start's own screens (below, "The start's screens").

## Context
After step 35d main.js had 487.6 KB of its 500 KB budget on Tizen (ADR-003). Steps 36 to 40 each add a screen, and one screen costs 15 to 18 KB of main.js. The settings (`apps/tv/src/settings`) were 66.1 KB of main.js, parsed at every start though most starts never open them. The 500 KB is a planning number; the real limit is S6's "cached cold start to usable ≤ 3 s" on the 2018 TV, measured only at step 41. Omar chose to load the settings on first open rather than raise the budget.

Chromium 53 (the oldest engine the build targets) has no `import()`: Chromium 63 added it. A second classic-script IIFE can't share main's modules: it would carry its own Preact and its own signals core, whose components and signals don't work with main's.

## Decision
- **The app build is split** (`tools/build/src/bundle.ts`, `split`): Rollup's own code splitting, written as **AMD** with `amd.autoId` and `amd.define: '__labloDefine'`. Each dynamic `import()` in the source becomes a file beside main.js. The app and its test copy are split; the lab, the vectors page and the workers stay one IIFE each.
- **A loader of our own at the top of main.js** (`tools/build/src/amd-loader.ts`, Rollup's `banner` for the entry, so terser minifies it with the chunk): plain ES5, about 700 bytes minified. The entry runs as soon as it is defined; a lazy file loads by a `<script>` tag (`<id>.js`, next to the page), once, a second request waiting for the same tag; a tag that fails rejects every waiting request and goes, so the next request loads it again. Its only global is `__labloDefine` (no `define` or `require` on `window`).
- **One shape only** (`checkChunks`): one entry, and lazy files that each need only main.js (none shared between lazy files, none loading another). The build fails on any other, so the loader never fetches a dependency.
- **Every file is checked:** terser, the inlined worker strings and the ES2016 gate run on each file; settings.js has its own budget (`lazy`, 150 KB, without its inlined workers); the ACG and foreign-code checks read every file.
- **settings.js holds all of `apps/tv/src/settings/`** (`APP_LAZY`, `tools/build/src/lazy-files.ts`): a module of that folder in main.js fails the build, naming it. What main keeps to open the settings lives elsewhere: `apps/tv/src/lazy/` (the loader and its loading screen), the guide's `MappingReading`, the backup code's `codeGroups`. `apps/tv/src/settings/settings.ts` is the file's entry; main imports only its types, and the `import()`.
- **The first open** (`apps/tv/src/lazy/lazy-file.ts`): a loading screen goes on the navigator. Its first 300 ms paint the screen under it (a load from the TV's own storage takes a few tens of ms, so the usual open shows nothing but Settings); then a spinner; a failed load (or one still on its way after 15 s) says "Couldn't open this screen." with "Try again". Back cancels the opening; a load still on its way keeps what it gives. Later opens are at once. The guide's "Guide channel" opens the mapping picker (in settings.js) the same way.
- **CSS is not split:** app.css keeps every rule, the settings' too. The loading screen has its own rules (`lazy.css`), because `pnpm dev` loads the settings' CSS with their file.
- **Steps 36, 38 and 40's screens** (channel management, the complete settings, diagnostics and the legal pages) go into settings.js.

## Consequences
- main.js lost 61.5 KB on both platforms: 426.1 KB on Tizen, 413.4 KB on webOS (step 35e's build). settings.js is 66.1 KB.
- The first open of Settings on a TV waits for the file (unmeasured on a TV until step 21's session; the harness opens it on Chromium 53, 56 and 68).
- A packaged app holds two script files: the webOS `.ipk` packages the folder (settings.js checked in it); the Tizen `.wgt` packages the folder the same way.
- A new lazy file needs `APP_LAZY` and the budget lines; a shape the loader can't load fails the build until the loader learns it.
- `pnpm dev` keeps native `import()` (Vite): the split is the TV build's only.

## Several lazy files (RELAY step 61d, 2026-11-28)
- **`ar.js`**, the Arabic catalog ([ADR-011](ADR-011-i18n-runtime-and-digits.md)'s "Catalogs on demand"), is the second lazy file. It loads before the first Arabic screen paints, not behind a loading screen: the screens wait behind their own spinner, and a failure shows English.
- **`APP_LAZY` lists each file with the modules only it may hold** (`settings.js`: `apps/tv/src/settings/` and the legal text; `ar.js`: `apps/tv/src/i18n/ar.ts`). `lazyProblems` compares the files as a set (Rollup's order isn't ours) and names a module found in main.js or in another lazy file.
- **The loader and `checkChunks` were already ready:** each file needs only main.js, and the loader is keyed by id, so two files can load at once (a build test loads two at the same time). A shared chunk between two lazy files still fails the build.
- **Packages:** the `.ipk` and the `.wgt` package the folder, so `ar.js` is in them beside settings.js (checked in the `.ipk`'s `data.tar.gz`).
- **Not moved (yet):** the pairing screen (`apps/tv/src/pairing/`) is 10.7 KB minified, and moving it needs a façade in main and a second loading screen on onboarding's and the live navigators; it is the next lever when main.js comes within 30 KB of its budget again (RELAY step 61d's refinement).

## The start's screens (RELAY step 81c1, 2026-12-06)
- **`startup.js`** holds the screens that run only before the live screen: "Looking for your backup" and "Welcome back" (`apps/tv/src/backup/backup-start.ts` and `BackupStartApp.tsx`, left where they were) and, from step 81c2, the "Who's watching?" picker (`apps/tv/src/startup/`). main.js keeps `apps/tv/src/lazy/startup-file.ts`'s `import()`.
- **No loading screen:** the start's spinner stays up while it loads. If it fails to load, the start goes on without it: a start with no profile goes to onboarding (as a TV with no device ID does), and a start after Settings' "Restore it" goes to the live screen as after "Continue".
- **Why now:** main.js had 0.4 KB left (499.6 of 500 KB on Tizen) with step 81's viewers still to add to it. The pairing screen can't be the lever any more: since steps 73-79 licence.js and remote.js reach its QR drawing and its checks, which must stay in main. The start's screens were 6.2 KB minified; main.js went to 494.7 KB on Tizen (482.7 on webOS), and startup.js is 5.2 KB.
- **The picker (step 81c2):** main asks only when the start goes to the live screen and the raw `viewers` list has more than one entry (main reads no viewer: their readers stay out of main.js); startup.js reads them with `viewersOf` and asks nothing when only one is readable. Main applies the profile's appearance (Larger text) before it loads, and starts again with the picked viewer's view, so every read main makes at the start (player memory, progress, reminders) is that viewer's. If the file fails to load, the start goes on as the viewer stored. main.js went to 495.2 KB on Tizen (483.1 on webOS) for the engine's `viewer()` and `setViewer()`, and startup.js to 10.9 KB.
- **Copies, not a shared chunk:** the picker needs `packages/data`'s `viewers.ts`, which imports `parental.ts`, which settings.js holds too. Rollup would put a module two lazy files import into a shared chunk, which the build refuses (each lazy file needs only main.js). So startup.js imports the package's own subpath `@lablo/data/viewers`, and the build's `LAZY_COPIES` (`tools/build/src/bundle.ts`) gives it its own copies, `viewers.startup.ts` and `parental.startup.ts` (the second named as the first copy's import), both in startup.js's `APP_LAZY` line. A copy costs bytes in both files, so it suits small modules only.
