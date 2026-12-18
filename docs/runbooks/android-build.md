# Runbook: the Android build

How `pnpm build:android` builds Lablo for Android TV (and later phones and tablets): the web bundle, the shell around it, and the release key. The shell's design is [ADR-020](../adr/ADR-020-android-shell.md); the plan is [PLAN-3](../PLAN-3.md) (step 101a). The TV builds are in [tv-build.md](tv-build.md).

## Commands

| Command | What it does |
|---|---|
| `pnpm build:android` | `build-tv.ts --platform android` for the app, its test copy and the lab: `dist/tv/android`, `dist/tv-dev/android`, `dist/tv-lab/android`, each through the same gates and budgets as the TVs' builds, then Gradle in `platforms/android` for each (below). `--skip-package` builds the pages only, with no JDK or SDK. The other `build-tv` options work too (`--target`, `--lab-server`, `--lab-version`, `--out`). |
| `pnpm build:tv --platform android` | The same thing, with whatever `--target` you give (default all four). `pnpm build:tv` alone still builds only Tizen and webOS. |
| `pnpm android:dns serve` / `check <serial>` | The emulator's DNS guard, so it never reaches lablo.net (ADR-020, decision 6). |

## The page

- **Engine: Chromium 66**, Android 9's WebView (66.0.3359 on the API 28 TV image). Babel targets `chrome 66` for Android only (`ANDROID_TARGETS` and `engineFor` in `tools/build/src/bundle.ts`); the TVs stay at 68.
- **Four core-js polyfills stay out on Android** (`WEBVIEW_66_NATIVE`): `es.promise`, `es.promise.finally`, `web.url` and `web.url-search-params`. core-js asks for them on 66 and not on 68: it replaces V8 6.6's whole `Promise` for one bug in resolving a custom thenable (the app has none), and `URL` for edge cases of its own check. With them, main.js and nearly every worker would carry both. `bundle.test.ts` asks core-js-compat for the list between 66 and 68 and fails when it changes, so a new entry gets a decision.
- **The gates:** the ES2019 syntax gate is the same (66 runs ES2019 syntax). The CSS gate stands for Chromium 66 for every platform (one app.css), which adds three rules: two-value `overflow`, unprefixed `cursor: grab`, and `resolution` in `dppx` or `x`.
- **Budgets:** the TVs' (main.js ≤ 500 KB of its own code, each lazy file ≤ 200 KB, each worker ≤ 150 KB). On 2026-12-18 Android's main.js was 482.1 KB.
- **index.html** has `<meta name="viewport" content="width=1920">` (Android's only), so the page is 1920 CSS px wide on a 960 × 540 dp TV.
- **Content policy:** the TVs' policy, with `'self'` alone for the app's files (the page is `https://appassets.androidplatform.net/assets/web/`), no `<object>` and no `rtsp:`. `http:` stays for the debug builds; a store build's WebView never loads http from the page.
- **Foreign markers:** Android's bundle may hold neither TV's adapter (`tvinputdevice`, `PalmSystem`…), and the TVs' bundles may not hold Android's bridge (`LabloShell`, `__labloShellEvent`). Since step 101c Android's build runs `platform-android`, so the desktop's adapter (`Desktop browser`) is foreign there too.
- **App id** (`__APP_ID__`, the backup salt's): the shell's `applicationId`, `net.lablo.player` (`appIdFor('android')`). It is fixed for good at the first Play upload.

## The package step

`tools/build/src/android-package.ts` copies the staged page into `platforms/android/app/src/main/assets/web/` (gitignored; it holds the last build's page), then runs Gradle from `platforms/android` (`gradlew.bat` can't take a `-p` path with spaces). It passes the app's version and Play's `versionCode`: major × 1,000,000 + minor × 10,000 + patch (1.1.0 → 1010000), which needs minor ≤ 99 and patch ≤ 9,999.

| Target | Gradle | Files in `dist/packages` |
|---|---|---|
| app | `bundleRelease`, `assembleRelease` | `lablo-android-<version>.aab` and `.apk`, or `-unsigned` without the key |
| dev (the test copy) | `assembleDebug` | `lablo-android-<version>-test.apk` |
| lab | `assembleDebug` | `lablo-android-<version>-lab.apk` |

It needs **a JDK 17 and the Android SDK** in `JAVA_HOME` and `ANDROID_SDK_ROOT` (or `ANDROID_HOME`). On the owner's PC everything is on D: (`D:/tools/android/`); `artifacts/672-android/env.sh` sets every path, so source it first in Git Bash. Without them the step skips and says why.

**Debug and release builds differ in the shell** (`MainActivity.kt`): only a debug build (the test copy and the lab, package `net.lablo.player.dev`) allows mixed content (tests reach the mock provider and the local API over http), opens WebView DevTools, and takes the proof's intent extras (`page`, `video`, `play`). A release build keeps WebView's defaults and always opens `web/index.html`. The probe page lives in the debug source set (`app/src/debug/assets/probe/`), so a release build doesn't carry it.

## The release key

The release key signs only on the owner's PC. It is never in a repository and never in CI.

- Gradle reads four environment variables: `LABLO_ANDROID_KEYSTORE` (the keystore's path), `LABLO_ANDROID_KEYSTORE_PASSWORD`, `LABLO_ANDROID_KEY_ALIAS` and `LABLO_ANDROID_KEY_PASSWORD`. Set them in the shell you build from, for that build only.
- `pnpm build:android` refuses to sign when `CI` is set, when the keystore is inside a git work tree, or when a variable is missing. Without `LABLO_ANDROID_KEYSTORE` the release files are unsigned; that proves the build and nothing installs them.
- Keep the keystore and its passwords backed up outside every repository: a lost key can't publish an update. (Play App Signing keeps Google's own key; this one is the upload key.)

## On the emulator

The walk CI's `android-emulator` job runs (RELAY step 101b), by hand. Each long-running line goes in its own terminal (or background task):

```bash
source artifacts/672-android/env.sh
pnpm build:android:test                      # the test copy alone: dist/packages/lablo-android-<v>-test.apk
pnpm mock                                    # the provider the walk sets up against, on :8080
pnpm android:dns serve                       # the DNS guard on 127.0.0.1:53, before the emulator
emulator -avd lablo-tv28 -no-window -gpu host -no-audio -no-snapshot-save -dns-server 127.0.0.1
pnpm android:dns check emulator-5554 --control example.com --wait 180   # waits for the device's network first
pnpm android:walk emulator-5554 dist/packages/lablo-android-1.1.0-test.apk
```

`android:walk` installs the copy, clears its data, runs `adb reverse tcp:8080`, opens `web/index.html?intro=on&keyboard=native` (the system keyboard, so it types the link as characters; a TV types with the app's own since 101c), forwards the WebView's DevTools socket (`webview_devtools_remote_<pid>`), and walks setup by the remote's keys to the live screen: the steps are the old-engine onboarding walk's (`tools/engines/src/onboarding.ts`), cut after "Start watching". It fails on a step that doesn't land, an engine other than WebView 66, a screen cut or scrolling, the done screen's live count against the mock's `/__lab/source`, or a page error (WebView's own video poster, refused by the content policy, is the one allowed until 101e). It writes `report.json`, the screens (`adb exec-out screencap`: WebView 66's DevTools never answers `Page.captureScreenshot`) and the app's logcat to `artifacts/android/`.

**The network route (step 101d, ADR-020 decision 3).** After setup the walk checks two things. First, setup's lists and guide came through the shell's route: the test copy logs each request it answers under the `LabloNet` tag (`net GET <address>`, a debug build only), and the walk reads that from the app's own process. A debug build allows mixed content, so the page could have fetched the mock itself. Second, `routeCases`: 22 requests a provider's list, panel or guide can meet, each with one mock fault (`?mock_fault=`): the three as they come, a 304 refresh by ETag, 401/403/404/509, 302/301/307/308 redirects (relative ones too), gzip by encoding and a raw gzip file, a BOM with CRLF, invalid UTF-8, broken M3U entries, quirky JSON, a body cut short, a connection dropped before the answer and mid-body, slow headers. The page asks each through the route and Node asks it directly, as a TV's own fetch would. The two must agree on having an answer, the status (the route's `X-Lablo-Status`), the last address and the bytes (length and FNV-1a). The data engine above them is the same code, so equal answers give the same results as on webOS. `report.json` lists them under `route`.

**Two harness flakes seen on a local emulator (leg 677), not the app:** WebView logs "Cannot start http server for devtools" in a process whose DevTools then works, or never answers. The walk opens the app once more when `/json/version`, the page's socket or its first commands fail after that line. The other: `screencap` came back as 0 bytes once. A freshly booted emulator passed the whole walk on its first run.

CI runs the same on the API 28 TV image under KVM with `-gpu swiftshader_indirect`, on the test copy the `android` job built (artifact `android-test-apk`: one Gradle build per run; `ANDROID_AVD_HOME` is pinned because the runner's avdmanager and emulator look in different folders); the guard binds port 53 after `sysctl net.ipv4.ip_unprivileged_port_start=53` and forwards to systemd-resolved's 127.0.0.53. A failed run uploads `android-emulator-report` (the walk's folder and the guard's, the mock's and the emulator's logs).

By hand, `adb shell am start -n net.lablo.player.dev/net.lablo.player.MainActivity` opens the copy (no `-W`: it can hang). A debug build opens another page or query with `--es page "'web/index.html?api=http://127.0.0.1:3100'"` after `adb reverse tcp:3100 tcp:3100`, so the test copy reaches the local API.

## Kotlin tests and Android lint

From `platforms/android` (`.\gradlew.bat` on Windows, `./gradlew` in CI): `:app:testDebugUnitTest :app:lintDebug :app:lintRelease`. The tests run on the JVM (`app/src/test`): the network route's rules (`NetRules.kt`), and since 101d the route itself (`NetRoute.kt`, OkHttp) against a local JDK `HttpServer`: headers each way, a 304, redirects, errors and the route's own failures, HEAD, gzip, a body cut short, and a slow body streamed rather than buffered. OkHttp is pinned at 5.4.0, the last to compile against android-36: 5.5 asks for compileSdk 37, which is a move of its own. Lint treats every warning as an error. Its baseline, `app/lint-baseline.xml`, holds only what later steps fix: GestureBackNavigation (101c), MissingOnRenderProcessGone (101h), MissingTvBanner and MissingApplicationIcon (101i). A step deletes its entries; nothing new goes in (`:app:updateLintBaseline` rewrites it, so read the diff). Off: the checks that compare with versions published since (`GradleDependency`, `NewerVersionAvailable`, `AndroidGradlePluginVersion`, `OldTargetApi`), which would fail an unchanged commit.
