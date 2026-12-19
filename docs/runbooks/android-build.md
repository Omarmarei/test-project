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

`android:walk` installs the copy, clears its data, runs `adb reverse tcp:8080`, opens `web/index.html?intro=on&keyboard=native` (the system keyboard, so it types the link as characters; a TV types with the app's own since 101c), forwards the WebView's DevTools socket (`webview_devtools_remote_<pid>`), and walks setup by the remote's keys to the live screen: the steps are the old-engine onboarding walk's (`tools/engines/src/onboarding.ts`), cut after "Start watching". It fails on a step that doesn't land, an engine other than WebView 66, a screen cut or scrolling, the done screen's live count against the mock's `/__lab/source`, or any page error (since 101e none is allowed: Android has no `<video>`, so WebView's own poster no longer comes). It writes `report.json`, the screens (`adb exec-out screencap`: WebView 66's DevTools never answers `Page.captureScreenshot`) and the app's logcat to `artifacts/android/`.

**The network route (step 101d, ADR-020 decision 3).** After setup the walk checks two things. First, setup's lists and guide came through the shell's route: the test copy logs each request it answers under the `LabloNet` tag (`net GET <address>`, a debug build only), and the walk reads that from the app's own process. A debug build allows mixed content, so the page could have fetched the mock itself. Second, `routeCases`: 22 requests a provider's list, panel or guide can meet, each with one mock fault (`?mock_fault=`): the three as they come, a 304 refresh by ETag, 401/403/404/509, 302/301/307/308 redirects (relative ones too), gzip by encoding and a raw gzip file, a BOM with CRLF, invalid UTF-8, broken M3U entries, quirky JSON, a body cut short, a connection dropped before the answer and mid-body, slow headers. The page asks each through the route and Node asks it directly, as a TV's own fetch would. The two must agree on having an answer, the status (the route's `X-Lablo-Status`), the last address and the bytes (length and FNV-1a). The data engine above them is the same code, so equal answers give the same results as on webOS. `report.json` lists them under `route`.

**The player (step 101e, ADR-020 decisions 1 and 4).** Last, on the live screen setup ended on (`runPlayerChecks`): OK opens the channel in full screen, and the page's player must say `playing` while the shell logs a first frame (`LabloPlayer`, `first frame token=N`, a debug build only); DOWN zaps three times, each load needing a first frame of its own; then the walk switches the mock to its `provider-errors` scenario and presses the digit 3, whose stream answers 404, and waits for a new play that fails with `PRV-HTTP-404`. All along it samples the mock's `GET /__mock/connections` every 100 ms: the provider may never see two of the app's streams open at once (providers count connections, and a zap must close the last stream before it opens the next), and once the card shows every stream must close within 5 s. The scenario goes off again whatever happens. The screens are `android-player.png` (full screen) and `android-player-failed.png` (the card); `report.json` lists the steps under `player`. The mock must serve the generated media (`pnpm mock:media`; its banner reads `Media: files`): Media3 refuses the placeholder bytes as `ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED`. CI's `android-emulator` job restores main's copy of `.cache/media`, as the `media` job does, and installs ffmpeg and encodes only on a miss.

The page's `data-playing` is the channel's place in the list, not its number (on the mock the digit 3 plays place 4): a tune shows as `data-plays` going up.

**The player by hand.** After a walk (which force-stops the app): `adb reverse tcp:8080 tcp:8080`, then `adb shell am start -n net.lablo.player.dev/net.lablo.player.MainActivity`. The app starts by playing the last channel in the live list's preview; OK takes it full screen with no new load. In full screen the first BACK hides the bar, and DOWN zaps. `curl http://127.0.0.1:8080/__mock/connections` shows the provider's open streams (`{"lablo":1}`); `curl -X PUT -H 'content-type: application/json' -d '{"name":"provider-errors"}' http://127.0.0.1:8080/__mock/scenario` makes channels 1–4 answer 401/403/404/509 (the M3U list comes cut short and the panel's JSON quirky too), and `{"name":null}` switches it off. `adb logcat LabloPlayer:I '*:S'` (debug builds; store builds log nothing, Media3's own log off too) shows each step: `load token=N container=ts live=true`, `first frame token=N`, `error token=N ERROR_CODE_IO_BAD_HTTP_STATUS 404`, `stopped seq=N open=0` (the number of the player's calls still open when the stop answered: the stop cancels them and waits up to 2 s), and `shell error <exception>` when a step threw (the page hears `SHELL_ERROR`).

**Tracks, subtitles, fit, stats, buffers and leaving the app (step 101f).** The bridge answers `LabloShell.playerTracks()` (the audio and text tracks, ids `group:track`) and `LabloShell.playerStats()` (size, declared bitrate, codecs by AVPlay's names, channels, frames shown and dropped, read at the shell's 200 ms tick) from the DevTools console. Film 206 (`multi-audio`: ara/eng/spa sound, SRT in ara and eng, "English (PGS)" and "English (DVB)") checks the subtitles: SUBTITLES opens the text list; an SRT track's cues come up to the page (`[data-testid=subtitle-cue]`), a picture track's the shell draws itself and logs `picture cues n=N` at each change. The info bar's Picture button logs `fit contain|cover|fill` (Fit, Zoom, Stretch, 4:3) and the setting is saved: cycle back to Fit after a check. The load line carries `start=<ms> buffer=<play>/<resume>` (Fast start `5000/-1`, Stable `10000/15000`; -1 is Media3's own). HOME (`adb shell input keyevent KEYCODE_HOME`) logs `stopped` and leaves the provider no stream; the launcher's intent again logs the same token's `load` (live at `start=0`, a film where it was) and a new `first frame`. Read the provider only after that line: the page still says `playing` for a moment after the launch. A by-hand run that ended in a film relaunches into it, where digits don't tune: `am force-stop` first.

**Two harness flakes seen on a local emulator (leg 677), not the app:** WebView logs "Cannot start http server for devtools" in a process whose DevTools then works, or never answers. The walk opens the app once more when `/json/version`, the page's socket or its first commands fail after that line. The other: `screencap` came back as 0 bytes once. A freshly booted emulator passed the whole walk on its first run. In leg 679 the emulator itself exited (code 21, after gfxstream `glTexImage2D` errors in its log) during a second walk in one boot: every route check then read "no answer". Start it again.

**Typing the link on CI's emulator.** The field can lose characters typed straight after OK while it opens for editing: on PR #100 the first one never showed, on PR #103 it showed and was lost as the rest came (`27.0.0.1:8080/…`). The walk types the first character alone until the field shows it, then the rest, then waits for the whole link in the field; when the field holds something else it empties it with Backspace and types it again, up to 3 times (`typeWhenReady`). The route and player checks run only once setup reached the live screen, so a setup that stopped short reports only its own step.

CI runs the same on the API 28 TV image under KVM with `-gpu swiftshader_indirect`, on the test copy the `android` job built (artifact `android-test-apk`: one Gradle build per run; `ANDROID_AVD_HOME` is pinned because the runner's avdmanager and emulator look in different folders); the guard binds port 53 after `sysctl net.ipv4.ip_unprivileged_port_start=53` and forwards to systemd-resolved's 127.0.0.53. A failed run uploads `android-emulator-report` (the walk's folder and the guard's, the mock's and the emulator's logs).

By hand, `adb shell am start -n net.lablo.player.dev/net.lablo.player.MainActivity` opens the copy (no `-W`: it can hang). A debug build opens another page or query with `--es page "'web/index.html?api=http://127.0.0.1:3100'"` after `adb reverse tcp:3100 tcp:3100`, so the test copy reaches the local API.

## Kotlin tests and Android lint

From `platforms/android` (`.\gradlew.bat` on Windows, `./gradlew` in CI): `:app:testDebugUnitTest :app:lintDebug :app:lintRelease`. The tests run on the JVM (`app/src/test`): the network route's rules (`NetRules.kt`), and since 101d the route itself (`NetRoute.kt`, OkHttp) against a local JDK `HttpServer`: headers each way, a 304, redirects, errors and the route's own failures, HEAD, gzip, a body cut short, and a slow body streamed rather than buffered. Since 101e also the player's rules (`PlayerRules.kt`: its events' JSON, HLS by type, no Media3 retry on live or after an HTTP status, the picture's place) and its connections (`CallTracker.kt` against a local socket server: a cancel closes a live stream's socket while it is read, and a call's end leaves no idle connection). The player is Media3 1.11.1 (ExoPlayer, HLS, the OkHttp data source). OkHttp is pinned at 5.4.0, the last to compile against android-36: 5.5 asks for compileSdk 37, which is a move of its own. Lint treats every warning as an error. Its baseline, `app/lint-baseline.xml`, holds only what later steps fix: GestureBackNavigation (101c), MissingOnRenderProcessGone (101h), MissingTvBanner and MissingApplicationIcon (101i). A step deletes its entries; nothing new goes in (`:app:updateLintBaseline` rewrites it, so read the diff). Off: the checks that compare with versions published since (`GradleDependency`, `NewerVersionAvailable`, `AndroidGradlePluginVersion`, `OldTargetApi`), which would fail an unchanged commit.
